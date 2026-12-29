import { Body, Controller, Delete, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { and, eq, gte, lte, lt, isNull, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { schema, type Db } from '@lifeos/db';
import { InboxCreate, ResetSave, weekday, addDays, reviewWeeks, REVIEW_KINDS, summarizeReview, type WeeklyLifeReview, type WeeklyReset } from '@lifeos/shared';
import { DB } from '../config';
import { ZodPipe } from '../common/zod.pipe';
import { track } from '../common/sync';
import { CurrentUser } from '../auth/session.guard';
import type { SessionUser } from '../auth/session.service';

const { inboxItems, weeklyResets } = schema;
const ITEM = { id: inboxItems.id, text: inboxItems.text, createdAt: inboxItems.createdAt };
const ReviewQuery = new ZodPipe(z.object({
  today: z.iso.date(),
  timeZone: z.string().max(100).refine((zone) => {
    try { new Intl.DateTimeFormat('en-US', { timeZone: zone }); return true; } catch { return false; }
  }, 'Invalid time zone'),
}));
const Monday = new ZodPipe(z.iso.date().refine((d) => weekday(d) === 0, 'Weeks start on a Monday'));

@Controller()
export class ResetController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Get('inbox')
  async inbox(@CurrentUser() u: SessionUser) {
    return { items: await this.db.select(ITEM).from(inboxItems).where(eq(inboxItems.userId, u.id)).orderBy(inboxItems.createdAt) };
  }

  @Post('inbox')
  catch(@CurrentUser() u: SessionUser, @Body(new ZodPipe(InboxCreate)) body: z.infer<typeof InboxCreate>) {
    return this.db.transaction(async (tx) => {
      const [row] = await tx.insert(inboxItems).values({ ...body, userId: u.id }).onConflictDoNothing().returning(ITEM);
      if (!row) {
        const [same] = await tx.select(ITEM).from(inboxItems).where(and(eq(inboxItems.id, body.id), eq(inboxItems.userId, u.id)));
        if (!same) throw new NotFoundException({ code: 'not_found', message: 'Inbox item not found' });
        return same;
      }
      await track(tx, u.id, 'inbox_item', row.id, row);
      return row;
    });
  }

  @Delete('inbox/:id') @HttpCode(204)
  async letGo(@CurrentUser() u: SessionUser, @Param('id', new ParseUUIDPipe()) id: string) {
    await this.db.transaction(async (tx) => {
      const gone = await tx.delete(inboxItems).where(and(eq(inboxItems.id, id), eq(inboxItems.userId, u.id))).returning({ id: inboxItems.id });
      if (gone.length) await track(tx, u.id, 'inbox_item', id, null, 'delete');
    });
  }

  @Get('weekly-life-review')
  async review(@CurrentUser() u: SessionUser, @Query(ReviewQuery) q: { today: string; timeZone: string }): Promise<WeeklyLifeReview> {
    const { current, previous } = reviewWeeks(q.today);
    const end = addDays(current, 6);
    const { dailyMetrics: m, workouts: w, studyDays: s, tasks: t, projects: p, userPreferences: prefs } = schema;
    // UTC timestamps may lie on either side of the local calendar date.
    const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: q.timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
    const localDate = (stamp: Date) => {
      const parts = Object.fromEntries(formatter.formatToParts(stamp).map((part) => [part.type, part.value]));
      return `${parts.year}-${parts.month}-${parts.day}`;
    };
    const [metrics, workouts, studies, done, [preference]] = await Promise.all([
      this.db.select({ date: m.date, kind: m.kind, value: m.value }).from(m).where(and(eq(m.userId, u.id), gte(m.date, previous), lte(m.date, end), inArray(m.kind, REVIEW_KINDS))),
      this.db.select({ date: w.date, kind: w.kind }).from(w).where(and(eq(w.userId, u.id), gte(w.date, previous), lte(w.date, end))),
      this.db.select({ date: s.date }).from(s).where(and(eq(s.userId, u.id), gte(s.date, previous), lte(s.date, end))),
      this.db.select({ completed: t.completedAt, projectId: p.id, projectName: p.name }).from(t).innerJoin(p, and(eq(t.projectId, p.id), eq(p.userId, u.id)))
        .where(and(eq(t.userId, u.id), eq(t.status, 'done'), isNull(t.deletedAt), gte(t.completedAt, new Date(`${addDays(previous, -1)}T00:00:00Z`)), lt(t.completedAt, new Date(`${addDays(end, 2)}T00:00:00Z`)))),
      this.db.select({ studyDaysGoal: prefs.studyDaysGoal }).from(prefs).where(eq(prefs.userId, u.id)),
    ]);
    const input = { metrics, workouts, studyDates: studies.map((s) => s.date), studyDaysGoal: preference?.studyDaysGoal ?? 4,
      tasks: done.flatMap(({ completed, ...task }) => completed ? [{ ...task, date: localDate(completed) }] : []) };
    return { current: summarizeReview(input, current), previous: summarizeReview(input, previous) };
  }

  @Get('resets/:weekStart')
  async reset(@CurrentUser() u: SessionUser, @Param('weekStart', Monday) weekStart: string): Promise<WeeklyReset> {
    const [row] = await this.db.select().from(weeklyResets).where(and(eq(weeklyResets.userId, u.id), eq(weeklyResets.weekStart, weekStart)));
    return { weekStart, priorities: row?.priorities ?? [], finishedAt: row?.finishedAt?.toISOString() ?? null };
  }

  @Put('resets/:weekStart')
  async save(@CurrentUser() u: SessionUser, @Param('weekStart', Monday) weekStart: string, @Body(new ZodPipe(ResetSave)) body: z.infer<typeof ResetSave>): Promise<WeeklyReset> {
    const values = { priorities: body.priorities.filter(Boolean), finishedAt: body.finished ? new Date() : null, updatedAt: new Date() };
    const [row] = await this.db.insert(weeklyResets).values({ userId: u.id, weekStart, ...values })
      .onConflictDoUpdate({ target: [weeklyResets.userId, weeklyResets.weekStart], set: values }).returning();
    return { weekStart, priorities: row!.priorities, finishedAt: row!.finishedAt?.toISOString() ?? null };
  }
}
