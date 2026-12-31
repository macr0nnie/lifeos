import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, eq, gte, isNull, like, lte } from 'drizzle-orm';
import { schema, type Db } from '@lifeos/db';
import {
  addDays, canEditDay, daysBetween, HABIT_XP, habitProblems, isDone, MILESTONES, streak, weekday,
  type Habit, type HabitCreate, type HabitPatch, type IsoDate,
} from '@lifeos/shared';
import { payXp } from '../common/xp';
import { DB } from '../config';

const { habits, habitDays, restDays, workouts, xpLedger, syncChanges } = schema;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

const HABIT_COLUMNS = {
  id: habits.id, name: habits.name, color: habits.color, kind: habits.kind, target: habits.target, unit: habits.unit, step: habits.step,
  steps: habits.steps, schedule: habits.schedule, weekdays: habits.weekdays, timesPerWeek: habits.timesPerWeek, attribute: habits.attribute, onHealth: habits.onHealth, autoFrom: habits.autoFrom,
  startDate: habits.startDate, archivedAt: habits.archivedAt,
};
const DAY_COLUMNS = { habitId: habitDays.habitId, date: habitDays.date, value: habitDays.value, stepsDone: habitDays.stepsDone };
type HabitRow = Omit<Habit, 'archivedAt'> & { archivedAt: Date | null };
// Enough history for the month tracker and for streaks up to about a year.
// shortcut: streaks longer than HISTORY_DAYS show as HISTORY_DAYS on the page; page through older days if one gets that long.
const HISTORY_DAYS = 400;

const track = (tx: Tx, userId: string, entity: string, entityId: string, payload: unknown, op: 'upsert' | 'delete' = 'upsert') =>
  tx.insert(syncChanges).values({ userId, entity, entityId, op, payload });

@Injectable()
export class HabitsService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async list(userId: string, today: IsoDate) {
    const since = addDays(today, -HISTORY_DAYS);
    const [habitRows, days, rest] = await Promise.all([
      this.db.select(HABIT_COLUMNS).from(habits).where(and(eq(habits.userId, userId), isNull(habits.deletedAt))).orderBy(habits.createdAt),
      this.db.select(DAY_COLUMNS).from(habitDays).where(and(eq(habitDays.userId, userId), gte(habitDays.date, since))),
      this.db.select({ date: restDays.date }).from(restDays).where(and(eq(restDays.userId, userId), gte(restDays.date, since))),
    ]);
    return { habits: habitRows, days, restDays: rest.map((r) => r.date) };
  }

  async create(userId: string, input: HabitCreate): Promise<HabitRow> {
    const target = input.kind === 'steps' ? input.steps!.length : input.kind === 'check' ? 1 : input.target!;
    return this.db.transaction(async (tx) => {
      const [row] = await tx.insert(habits).values({ color: 'green', ...input, target, userId }).onConflictDoNothing().returning(HABIT_COLUMNS);
      if (!row) return this.get(tx, userId, input.id); // the same id sent twice
      await track(tx, userId, 'habit', row.id, row);
      if (row.autoFrom) await this.catchUpGym(tx, userId, row);
      return row;
    });
  }

  update(userId: string, id: string, patch: HabitPatch): Promise<HabitRow> {
    return this.db.transaction(async (tx) => {
      const current = await this.get(tx, userId, id);
      const { archived, ...fields } = patch;
      const merged = { ...current, ...fields };
      const problems = habitProblems(merged);
      if (problems.length) throw new BadRequestException({ code: 'bad_request', message: problems[0] });
      if (merged.kind === 'steps') fields.target = merged.steps!.length;
      const archivedAt = archived === undefined ? undefined : archived ? new Date() : null;
      const [row] = await tx.update(habits).set({ ...fields, archivedAt, updatedAt: new Date() }).where(eq(habits.id, id)).returning(HABIT_COLUMNS);
      await track(tx, userId, 'habit', id, row);
      if (row!.autoFrom && (!current.autoFrom || row!.startDate < current.startDate)) await this.catchUpGym(tx, userId, row!);
      return row!;
    });
  }

  async remove(userId: string, id: string) {
    await this.db.transaction(async (tx) => {
      await this.get(tx, userId, id);
      await tx.update(habits).set({ deletedAt: new Date() }).where(eq(habits.id, id));
      await track(tx, userId, 'habit', id, null, 'delete');
    });
  }

  // Sets one day's value and pays XP: 5 the first time a day is done, and a one-off bonus at 7, 30 and 100.
  setDay(userId: string, id: string, date: IsoDate, value: number, stepsDone: boolean[] | null | undefined, today: IsoDate) {
    checkClientDate(today);
    if (!canEditDay(date, today)) throw new BadRequestException({ code: 'bad_request', message: 'Only today and the 7 days before it can be changed' });
    return this.db.transaction((tx) => this.writeDay(tx, userId, id, date, value, stepsDone, today));
  }

  // Mobile edits compare the prior day under the same habit row lock as all web edits.
  async syncDay(tx: Tx, userId: string, id: string, date: IsoDate, value: number, stepsDone: boolean[] | null | undefined, today: IsoDate, expectedValue: number, expectedStepsDone?: boolean[] | null) {
    // Use today's actual date on receipt; an edit older than the product's permitted window remains a conflict.
    const server = serverToday(today);
    if (!canEditDay(date, server)) throw new ConflictException('That offline habit day is outside the 7-day editing window');
    const habit = await this.get(tx, userId, id);
    if (habit.archivedAt || habit.autoFrom) throw new ConflictException('This habit is archived or automatic');
    const [old] = await tx.select(DAY_COLUMNS).from(habitDays).where(and(eq(habitDays.habitId,id),eq(habitDays.userId,userId),eq(habitDays.date,date)));
    const current = old ?? { habitId: id, date, value: 0, stepsDone: null };
    const sameSteps = (a?: boolean[] | null, b?: boolean[] | null) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
    if (current.value === value && sameSteps(current.stepsDone, stepsDone)) return { day: current, xp: 0 };
    if (current.value !== expectedValue || !sameSteps(current.stepsDone, expectedStepsDone)) throw new ConflictException({ message: 'Habit changed on another device', details: current });
    return this.writeDay(tx, userId, id, date, value, stepsDone, server);
  }

  // A gym session was logged or removed: the habits that follow it change with it, for the days that can still be edited.
  async followGym(tx: Tx, userId: string, date: IsoDate) {
    const today = serverToday(date);
    if (!canEditDay(date, today)) return;
    const [session] = await tx.select({ id: workouts.id }).from(workouts).where(and(eq(workouts.userId, userId), eq(workouts.date, date), eq(workouts.kind, 'gym'))).limit(1);
    const followers = await tx.select({ id: habits.id }).from(habits)
      .where(and(eq(habits.userId, userId), eq(habits.autoFrom, 'gym'), lte(habits.startDate, date), isNull(habits.archivedAt), isNull(habits.deletedAt)));
    for (const h of followers) await this.writeDay(tx, userId, h.id, date, session ? 1 : 0, null, today);
  }

  // Turning the link on, or starting earlier, counts the sessions already logged in the days that can still be edited.
  private async catchUpGym(tx: Tx, userId: string, habit: HabitRow) {
    const rows = await tx.selectDistinct({ date: workouts.date }).from(workouts).where(and(eq(workouts.userId, userId), eq(workouts.kind, 'gym'), gte(workouts.date, habit.startDate)));
    for (const { date } of rows) {
      const today = serverToday(date);
      if (canEditDay(date, today)) await this.writeDay(tx, userId, habit.id, date, 1, null, today);
    }
  }

  private async writeDay(tx: Tx, userId: string, id: string, date: IsoDate, value: number, stepsDone: boolean[] | null | undefined, today: IsoDate) {
    const habit = await this.get(tx, userId, id);
    if (date < habit.startDate) throw new BadRequestException({ code: 'bad_request', message: 'That day is before the habit started' });
    const values = { value, stepsDone: stepsDone ?? null, updatedAt: new Date() };
    const [day] = await tx.insert(habitDays).values({ habitId: id, userId, date, ...values })
      .onConflictDoUpdate({ target: [habitDays.habitId, habitDays.date], set: values }).returning(DAY_COLUMNS);
    await track(tx, userId, 'habit_day', id, day);

    let xp = 0;
    if (isDone(habit, value) && (await this.weeklyRoom(tx, userId, habit, date))) {
      xp += await payXp(tx, userId, habit.attribute, HABIT_XP, `habit_day:${id}:${date}`);
    }
    const history = await this.history(tx, userId, id, today);
    const { count } = streak({ ...habit, archivedAt: null }, history, today);
    for (const m of MILESTONES) if (count >= m.streak) xp += await payXp(tx, userId, habit.attribute, m.xp, `habit_streak:${id}:${m.streak}`);
    return { day: day!, xp };
  }

  async setRest(userId: string, date: IsoDate, today: IsoDate, rest: boolean) {
    checkClientDate(today);
    if (daysBetween(date, today) > 7 || daysBetween(today, date) > 365) {
      throw new BadRequestException({ code: 'bad_request', message: 'Rest days can be up to a year ahead, or in the last 7 days' });
    }
    if (rest) await this.db.insert(restDays).values({ userId, date }).onConflictDoNothing();
    else await this.db.delete(restDays).where(and(eq(restDays.userId, userId), eq(restDays.date, date)));
    return { date, rest };
  }

  // Unticking never takes XP back, so "N times a week" habits are paid at most N days a week.
  private async weeklyRoom(tx: Tx, userId: string, habit: HabitRow, date: IsoDate) {
    if (habit.schedule !== 'weekly') return true;
    const monday = addDays(date, -weekday(date));
    const rows = await tx.select({ key: xpLedger.sourceKey }).from(xpLedger)
      .where(and(eq(xpLedger.userId, userId), like(xpLedger.sourceKey, `habit_day:${habit.id}:%`)));
    const paidThisWeek = rows.filter((r) => { const d = r.key.slice(-10); return d >= monday && d <= addDays(monday, 6) && d !== date; }).length;
    return paidThisWeek < (habit.timesPerWeek ?? 1);
  }

  private async history(tx: Tx, userId: string, habitId: string, today: IsoDate) {
    const since = addDays(today, -HISTORY_DAYS);
    const [days, rest] = await Promise.all([
      tx.select({ date: habitDays.date, value: habitDays.value }).from(habitDays).where(and(eq(habitDays.habitId, habitId), gte(habitDays.date, since))),
      tx.select({ date: restDays.date }).from(restDays).where(and(eq(restDays.userId, userId), gte(restDays.date, since))),
    ]);
    return { values: new Map(days.map((d) => [d.date, d.value])), rest: new Set(rest.map((r) => r.date)) };
  }

  // Locks the habit row, so two quick taps on the same habit are handled one after the other.
  private async get(tx: Tx, userId: string, id: string): Promise<HabitRow> {
    const [row] = await tx.select(HABIT_COLUMNS).from(habits).where(and(eq(habits.id, id), eq(habits.userId, userId), isNull(habits.deletedAt))).for('update');
    if (!row) throw new NotFoundException('Habit not found');
    return row as HabitRow;
  }
}

// The server's date, or the logged day when the owner's time zone is already one day ahead.
function serverToday(date: IsoDate): IsoDate {
  const server = new Date().toISOString().slice(0, 10);
  return daysBetween(server, date) === 1 ? date : server;
}

// "Today" comes from the browser (its time zone), but it has to be within a day of the server's date.
function checkClientDate(today: IsoDate) {
  const server = new Date().toISOString().slice(0, 10);
  if (Math.abs(daysBetween(server, today)) > 1) throw new BadRequestException({ code: 'bad_request', message: 'Your device date looks wrong' });
}

