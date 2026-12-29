import { BadRequestException, Body, Controller, Inject, Put } from '@nestjs/common';
import { ne } from 'drizzle-orm';
import { z } from 'zod';
import { schema, type Db } from '@lifeos/db';
import { addDays, metricMax, metricMin } from '@lifeos/shared';
import { DB } from '../config';
import { CurrentUser } from '../auth/session.guard';
import type { SessionUser } from '../auth/session.service';
import { ZodPipe } from '../common/zod.pipe';

const kinds = ['steps', 'sleep_minutes', 'resting_hr', 'sleep_deep_minutes', 'sleep_light_minutes', 'sleep_rem_minutes', 'sleep_awake_minutes', 'bedtime_minutes', 'wake_minutes', 'hrv_ms', 'respiratory_rate', 'spo2_percent', 'skin_temp_delta_centi', 'exercise_minutes', 'distance_meters', 'workout_count'] as const;
const Entry = z.strictObject({ date: z.iso.date(), kind: z.enum(kinds), value: z.number().int().min(-3000).max(200_000) })
  .refine((m) => m.value >= metricMin(m.kind) && m.value <= metricMax(m.kind) && (m.kind !== 'resting_hr' || m.value > 0), 'Metric out of range');
const BodySchema = z.strictObject({ timeZone: z.string().min(1).max(100), metrics: z.array(Entry).max(480) })
  .refine(({ metrics }) => new Set(metrics.map((m) => `${m.date}/${m.kind}`)).size === metrics.length, 'Duplicate day and kind');
type Entry = z.infer<typeof Entry>;
const dbMetrics = schema.dailyMetrics;

// This endpoint only accepts daily aggregates. Manual entries always win, including concurrent edits.
@Controller('mobile/health')
export class MobileHealthController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Put()
  async ingest(@CurrentUser() u: SessionUser, @Body(new ZodPipe(BodySchema)) body: z.infer<typeof BodySchema>) {
    let today: string;
    try {
      if (!/^[A-Za-z][A-Za-z0-9_+\-/]*$/.test(body.timeZone)) throw new Error('invalid zone');
      const parts = new Intl.DateTimeFormat('en-US', { timeZone: body.timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts();
      const p = (key: string) => parts.find((x) => x.type === key)!.value;
      today = `${p('year')}-${p('month')}-${p('day')}`;
    } catch {
      throw new BadRequestException({ code: 'bad_request', message: 'Invalid local time zone' });
    }
    const earliest = addDays(today, -29);
    if (body.metrics.some((m) => m.date > today || m.date < earliest)) {
      throw new BadRequestException({ code: 'bad_request', message: 'Health dates must be within the last 30 local days' });
    }
    return this.db.transaction(async (tx) => {
      const applied: Entry[] = [];
      const skipped: (Entry & { reason: 'manual_override' })[] = [];
      for (const m of [...body.metrics].sort((a, b) => `${a.date}/${a.kind}`.localeCompare(`${b.date}/${b.kind}`))) {
        const values = { value: m.value, source: 'phone' as const, updatedAt: new Date() };
        const rows = await tx.insert(dbMetrics).values({ userId: u.id, date: m.date, kind: m.kind, ...values })
          .onConflictDoUpdate({ target: [dbMetrics.userId, dbMetrics.date, dbMetrics.kind], set: values, setWhere: ne(dbMetrics.source, 'typed') })
          .returning({ date: dbMetrics.date, kind: dbMetrics.kind, value: dbMetrics.value });
        if (rows.length) applied.push(m); else skipped.push({ ...m, reason: 'manual_override' });
      }
      return { applied, skipped };
    });
  }
}
