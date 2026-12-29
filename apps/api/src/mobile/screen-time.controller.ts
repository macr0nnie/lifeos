import { BadRequestException, Body, Controller, Delete, Get, Header, Inject, Put, Query } from '@nestjs/common';
import { and, eq, gte, lte, lt, ne } from 'drizzle-orm';
import { z } from 'zod';
import { schema, type Db } from '@lifeos/db';
import { addDays } from '@lifeos/shared';
import { DB } from '../config';
import { CurrentUser } from '../auth/session.guard';
import type { SessionUser } from '../auth/session.service';
import { ZodPipe } from '../common/zod.pipe';

const App = z.strictObject({
  packageName: z.string().min(1).max(250).regex(/^[A-Za-z0-9_.]+$/),
  label: z.string().max(120).nullable(),
  category: z.enum(['game','audio','video','image','social','news','maps','productivity','accessibility']).nullable(),
  seconds: z.number().int().positive().max(90000),
});
const Day = z.strictObject({ date: z.iso.date(), apps: z.array(App).min(1).max(250) })
  .refine(x => new Set(x.apps.map(a => a.packageName)).size === x.apps.length && x.apps.reduce((n,a) => n + a.seconds, 0) <= 90000, 'Invalid daily totals');
const Payload = z.strictObject({ timeZone: z.string().max(100), observedAt: z.iso.datetime(), days: z.array(Day).max(7) })
  .refine(x => new Set(x.days.map(d => d.date)).size === x.days.length, 'Duplicate day');
const Today = z.object({ today: z.iso.date() });
const rows = schema.screenUsageDays;
const metrics = schema.dailyMetrics;

@Controller('mobile/screen-time')
export class MobileScreenTimeController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Put()
  async upload(@CurrentUser() user: SessionUser, @Body(new ZodPipe(Payload)) data: z.infer<typeof Payload>) {
    const observedAt = new Date(data.observedAt);
    const now = Date.now();
    let localToday: string;
    try {
      if (observedAt.getTime() > now + 5 * 60_000 || observedAt.getTime() < now - 30 * 86400000) throw new Error();
      const parts = new Intl.DateTimeFormat('en-US', { timeZone: data.timeZone, year:'numeric', month:'2-digit', day:'2-digit' }).formatToParts(observedAt);
      const part = (k:string) => parts.find(p=>p.type===k)!.value;
      localToday = [part('year'),part('month'),part('day')].join('-');
    } catch { throw new BadRequestException('Invalid observation time or time zone'); }
    if (data.days.some(d => d.date > localToday || d.date < addDays(localToday,-6))) throw new BadRequestException('Dates must be in the observation week');
    return this.db.transaction(async tx => {
      const applied: string[] = [];
      for (const d of [...data.days].sort((a,b)=>a.date.localeCompare(b.date))) {
        const totalSeconds = d.apps.reduce((n,a)=>n+a.seconds,0);
        const values = { observedAt, timeZone:data.timeZone, totalSeconds, apps:d.apps };
        const changed = await tx.insert(rows).values({userId:user.id, date:d.date, ...values})
          .onConflictDoUpdate({target:[rows.userId,rows.date],set:values,setWhere:lt(rows.observedAt,observedAt)}).returning({ date:rows.date });
        if (!changed.length) continue;
        const value = Math.round(totalSeconds/60);
        if (value <= 1440) {
          const metric = {value,source:'phone' as const,updatedAt:new Date()};
          await tx.insert(metrics).values({userId:user.id,date:d.date,kind:'screen_minutes',...metric})
            .onConflictDoUpdate({target:[metrics.userId,metrics.date,metrics.kind],set:metric,setWhere:ne(metrics.source,'typed')});
        }
        applied.push(d.date);
      }
      return {applied};
    });
  }
}

@Controller('screen-time')
export class ScreenTimeController {
  constructor(@Inject(DB) private readonly db: Db) {}
  @Get() @Header('Cache-Control','no-store')
  async list(@CurrentUser() user: SessionUser, @Query(new ZodPipe(Today)) {today}:z.infer<typeof Today>) {
    const since=addDays(today,-6);
    const [days,totals]=await Promise.all([
      this.db.select({date:rows.date,observedAt:rows.observedAt,totalSeconds:rows.totalSeconds,apps:rows.apps}).from(rows)
        .where(and(eq(rows.userId,user.id),gte(rows.date,since),lte(rows.date,today))).orderBy(rows.date),
      this.db.select({date:metrics.date,value:metrics.value,source:metrics.source}).from(metrics)
        .where(and(eq(metrics.userId,user.id),eq(metrics.kind,'screen_minutes'),gte(metrics.date,since),lte(metrics.date,today))).orderBy(metrics.date),
    ]);
    return {days, totals};
  }
  @Delete()
  async clear(@CurrentUser() user: SessionUser) {
    await this.db.transaction(async tx=>{
      await tx.delete(rows).where(eq(rows.userId,user.id));
      await tx.delete(metrics).where(and(eq(metrics.userId,user.id),eq(metrics.kind,'screen_minutes'),eq(metrics.source,'phone')));
    });
    return {ok:true};
  }
}