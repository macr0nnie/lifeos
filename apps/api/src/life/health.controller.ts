import { BadRequestException, Body, Controller, ConflictException, Delete, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { and, eq, gte, inArray, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { schema, type Db } from '@lifeos/db';
import { addDays, METRICS, metricMax, metricMin, MetricSet, MoodCreate, WorkoutCreate, WorkoutPatch, WORKOUT_CHECKINS, historicalWorkoutCheckin, type MetricKind, type WorkoutCheckin } from '@lifeos/shared';
import { DB } from '../config';
import { ZodPipe } from '../common/zod.pipe';
import { payActivity } from '../common/xp';
import { CurrentUser } from '../auth/session.guard';
import type { SessionUser } from '../auth/session.service';
import { HabitsService } from '../habits/habits.service';

const { workouts: w, moodCheckins: m, dailyMetrics: dm } = schema;
const WORKOUT = { id: w.id, date: w.date, kind: w.kind, focus: w.focus, note: w.note };
const MOOD = { id: m.id, at: m.at, date: m.date, hour: m.hour, energy: m.energy, pleasant: m.pleasant, tags: m.tags };
const IdParam = new ParseUUIDPipe();
const TodayQuery = new ZodPipe(z.object({ today: z.iso.date() }));
const MetricParams = new ZodPipe(z.object({ date: z.iso.date(), kind: z.enum(METRICS) }));

@Controller('health-data')
export class HealthDataController {
  constructor(@Inject(DB) private readonly db: Db, private readonly habits: HabitsService) {}

  // The last 60 days of everything the Health page shows.
  @Get()
  async all(@CurrentUser() u: SessionUser, @Query(TodayQuery) q: { today: string }) {
    const since = addDays(q.today, -60);
    const [workouts, moods, metrics] = await Promise.all([
      this.db.select(WORKOUT).from(w).where(and(eq(w.userId, u.id), gte(w.date, since))).orderBy(w.date, w.createdAt),
      this.db.select(MOOD).from(m).where(and(eq(m.userId, u.id), gte(m.date, since))).orderBy(m.at),
      this.db.select({ date: dm.date, kind: dm.kind, value: dm.value }).from(dm).where(and(eq(dm.userId, u.id), gte(dm.date, since))).orderBy(dm.date),
    ]);
    return { workouts, moods, metrics };
  }

  @Post('workouts')
  async addWorkout(@CurrentUser() u: SessionUser, @Body(new ZodPipe(WorkoutCreate)) b: z.infer<typeof WorkoutCreate>) {
    return this.db.transaction(async (tx) => {
      const [row] = await tx.insert(w).values({ ...b, userId: u.id }).onConflictDoNothing().returning(WORKOUT);
      if (!row) throw new BadRequestException({ code: 'bad_request', message: 'Already logged' });
      await payActivity(tx, u.id, 'workout_day', row.date);
      if (row.kind === 'gym') await this.habits.followGym(tx, u.id, row.date);
      return row;
    });
  }

  // A check-in is an attendance category per date, not a prescribed training session.
  // Lock by owner, date and category so retries and simultaneous taps cannot duplicate it.
  @Put('checkins/:date/:category')
  async workoutCheckin(@CurrentUser() u: SessionUser,
    @Param(new ZodPipe(z.object({ date: z.iso.date(), category: z.enum(WORKOUT_CHECKINS) }))) p: { date: string; category: WorkoutCheckin },
    @Body(new ZodPipe(z.object({ done: z.boolean() }))) b: { done: boolean }) {
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${u.id + ':workout:' + p.date + ':' + p.category}, 0))`);
      const kinds = p.category === 'gym' ? ['gym' as const] : ['pilates' as const, 'yoga' as const];
      const where = and(eq(w.userId, u.id), eq(w.date, p.date), inArray(w.kind, kinds));
      const rows = await tx.select(WORKOUT).from(w).where(where);
      if (b.done) {
        if (rows.length) return { workouts: rows };
        const [row] = await tx.insert(w).values({ id: randomUUID(), userId: u.id, date: p.date,
          kind: p.category === 'gym' ? 'gym' : 'pilates', focus: null, note: null }).returning(WORKOUT);
        await payActivity(tx, u.id, 'workout_day', p.date);
        if (p.category === 'gym') await this.habits.followGym(tx, u.id, p.date);
        return { workouts: [row!] };
      }
      if (historicalWorkoutCheckin(rows)) throw new ConflictException('This day has detailed workout history. It is kept rather than erased by a check-in.');
      if (rows.length) {
        await tx.delete(w).where(where);
        if (p.category === 'gym') await this.habits.followGym(tx, u.id, p.date);
      }
      return { workouts: [] };
    });
  }

  @Patch('workouts/:id')
  async noteWorkout(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(WorkoutPatch)) b: z.infer<typeof WorkoutPatch>) {
    const [row] = await this.db.update(w).set(b).where(and(eq(w.id, id), eq(w.userId, u.id))).returning(WORKOUT);
    if (!row) throw new NotFoundException({ code: 'not_found', message: 'Session not found' });
    return row;
  }

  @Delete('workouts/:id') @HttpCode(204)
  async removeWorkout(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string) {
    await this.db.transaction(async (tx) => {
      const [row] = await tx.delete(w).where(and(eq(w.id, id), eq(w.userId, u.id))).returning(WORKOUT);
      if (row?.kind === 'gym') await this.habits.followGym(tx, u.id, row.date);
    });
  }

  @Post('moods')
  async addMood(@CurrentUser() u: SessionUser, @Body(new ZodPipe(MoodCreate)) b: z.infer<typeof MoodCreate>) {
    const [row] = await this.db.insert(m).values({ ...b, at: new Date(b.at), userId: u.id }).onConflictDoNothing().returning(MOOD);
    if (!row) throw new BadRequestException({ code: 'bad_request', message: 'Already logged' });
    return row;
  }

  @Delete('moods/:id') @HttpCode(204)
  async removeMood(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string) {
    await this.db.delete(m).where(and(eq(m.id, id), eq(m.userId, u.id)));
  }

  // One number per day and kind, typed in; Google Health never replaces it. Null clears it.
  @Put('metrics/:date/:kind')
  async setMetric(@CurrentUser() u: SessionUser, @Param(MetricParams) p: { date: string; kind: MetricKind }, @Body(new ZodPipe(MetricSet)) b: z.infer<typeof MetricSet>) {
    if (b.value == null) {
      await this.db.delete(dm).where(and(eq(dm.userId, u.id), eq(dm.date, p.date), eq(dm.kind, p.kind)));
      return { date: p.date, kind: p.kind, value: null };
    }
    if (b.value < metricMin(p.kind) || b.value > metricMax(p.kind)) throw new BadRequestException({ code: 'bad_request', message: 'That number is too large' });
    const values = { value: b.value, source: 'typed' as const, updatedAt: new Date() };
    await this.db.insert(dm).values({ userId: u.id, date: p.date, kind: p.kind, ...values }).onConflictDoUpdate({ target: [dm.userId, dm.date, dm.kind], set: values });
    return { date: p.date, kind: p.kind, value: b.value };
  }
}
