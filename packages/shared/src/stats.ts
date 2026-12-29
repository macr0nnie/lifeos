import { addDays, addMonths, daysBetween, localToday, type IsoDate } from './dates';
import { isDone, type Habit } from './habits';
import { monthRange, type Envelope, type Transaction } from './money';
import type { Task } from './tasks';

export interface WeekSources {
  tasks: Pick<Task, 'completedAt'>[];
  habits: Pick<Habit, 'id' | 'kind' | 'target' | 'steps'>[];
  habitDays: { habitId: string; date: IsoDate; value: number }[];
  studyDays: { date: IsoDate }[];
  workouts: { date: IsoDate }[];
  transactions: Pick<Transaction, 'date' | 'amountCents'>[];
}
const finishedOn = (t: Pick<Task, 'completedAt'>) => (t.completedAt ? localToday(new Date(t.completedAt)) : null);

// The days from `from` to `to`, next to the same days a week earlier, so half a week is never compared with a whole one.
export function weekCompare(s: WeekSources, from: IsoDate, to: IsoDate) {
  const habit = new Map(s.habits.map((h) => [h.id, h]));
  const ticks = s.habitDays.filter((d) => habit.has(d.habitId) && isDone(habit.get(d.habitId)!, d.value));
  const count = (a: IsoDate, b: IsoDate) => {
    const inside = (d: IsoDate | null) => d != null && d >= a && d <= b;
    return {
      tasks: s.tasks.filter((t) => inside(finishedOn(t))).length,
      habits: ticks.filter((d) => inside(d.date)).length,
      study: new Set(s.studyDays.map((d) => d.date).filter(inside)).size,
      workouts: s.workouts.filter((w) => inside(w.date)).length,
      spentCents: s.transactions.filter((t) => t.amountCents > 0 && inside(t.date)).reduce((sum, t) => sum + t.amountCents, 0),
    };
  };
  return { now: count(from, to), before: count(addDays(from, -7), addDays(to, -7)) };
}

// The share of income that was not spent; null without income. Below zero when more went out than came in.
export const savingsRate = (incomeCents: number, spentCents: number) => (incomeCents > 0 ? (incomeCents - spentCents) / incomeCents : null);

// Spending per envelope up to `at`, next to the same days of the month before. A finished month is compared with the whole one.
export function monthCompare(transactions: Pick<Transaction, 'date' | 'amountCents' | 'envelopeId'>[], envelopes: Pick<Envelope, 'id'>[], at: IsoDate) {
  const { first, last } = monthRange(at);
  const start = addMonths(first, -1);
  const until = at === last ? addDays(first, -1) : addMonths(at, -1);
  const add = (from: IsoDate, to: IsoDate) => {
    const list = transactions.filter((t) => t.date >= from && t.date <= to);
    const spending = list.filter((t) => t.amountCents > 0);
    const sum = (ts: typeof list) => ts.reduce((s, t) => s + t.amountCents, 0);
    return {
      rate: savingsRate(-sum(list.filter((t) => t.amountCents < 0)), sum(spending)),
      spent: sum(spending),
      in: (id: string | null) => sum(spending.filter((t) => (envelopes.some((e) => e.id === t.envelopeId) ? t.envelopeId : null) === id)),
    };
  };
  const now = add(first, at);
  const before = add(start, until);
  const changes = [...envelopes.map((e) => e.id), null]
    .map((id) => ({ id, now: now.in(id), before: before.in(id) }))
    .filter((c) => c.now !== c.before)
    .sort((a, b) => b.now - b.before - (a.now - a.before));
  return { rate: now.rate, lastRate: add(start, addDays(first, -1)).rate, spentBefore: before.spent, until, changes };
}

export const QUIET_DAYS = 14;

// Tasks finished in each of the last four weeks, oldest first, and how long an unfinished project has stood still.
// Done tasks are kept for 30 days, so four weeks is as far as this can look.
export function projectPace(tasks: Pick<Task, 'projectId' | 'status' | 'completedAt' | 'createdAt'>[], milestones: { projectId: string; doneAt: string | null }[], projectId: string, today: IsoDate) {
  const mine = tasks.filter((t) => t.projectId === projectId);
  const ages = mine.flatMap((t) => { const d = finishedOn(t); return d ? [daysBetween(d, today)] : []; });
  const weeks = [3, 2, 1, 0].map((w) => ages.filter((a) => Math.floor(a / 7) === w).length);
  const open = mine.filter((t) => t.status !== 'done');
  const moved = [...ages, ...milestones.flatMap((m) => (m.projectId === projectId && m.doneAt ? [daysBetween(localToday(new Date(m.doneAt)), today)] : []))];
  // With nothing finished yet, the wait counts from the oldest open task, so a new project isn't called quiet.
  const still = moved.length ? Math.min(...moved) : Math.max(0, ...open.map((t) => daysBetween(localToday(new Date(t.createdAt)), today)));
  return { weeks, open: open.length, quietDays: open.length && still >= QUIET_DAYS ? still : null };
}
