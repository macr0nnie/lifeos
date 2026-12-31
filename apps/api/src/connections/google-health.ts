import { and, eq, gte } from 'drizzle-orm';
import { schema, type Db } from '@lifeos/db';
import { addDays, HealthStepsReply, HealthPointsReply, healthMetrics, metricMax } from '@lifeos/shared';
import { pages, sameRows, whileConnected } from './google';

const { connections: cn, dailyMetrics: dm } = schema;
const API = 'https://health.googleapis.com/v4/users/me';
const DAYS = 30;
/** Reads one address, or posts `body` to it. */
export type HealthCall = (url: string, body?: object) => Promise<unknown>;

const civil = (date: string) => { const [year, month, day] = date.split('-').map(Number); return { date: { year, month, day } }; };

export const googleMetricsOf = (userId: string) => and(eq(dm.userId, userId), eq(dm.source, 'google'));

// The last 30 days of steps, sleep and resting heart rate. A number typed in LifeOS wins over Google's.
export async function syncHealth(db: Db, row: typeof cn.$inferSelect, call: HealthCall) {
  await call(`${API}/identity`); // says so when the account has no Google Health yet
  const utcDay = new Date().toISOString().slice(0, 10);
  const from = addDays(utcDay, -DAYS);
  // shortcut: the range ends with the UTC day, so east of UTC the first hours of a day arrive late; pass the browser's day if that matters.
  const steps = HealthStepsReply.parse(await call(`${API}/dataTypes/steps/dataPoints:dailyRollUp`, { range: { start: civil(from), end: civil(addDays(utcDay, 1)) }, windowSizeDays: 1 }));
  const points = async (type: string, filter: string) => (await pages(async (page) => HealthPointsReply.parse(
    await call(`${API}/dataTypes/${type}/dataPoints:reconcile?${new URLSearchParams({ filter: `${filter} >= "${from}"`, ...page })}`),
  ))).flatMap((r) => r.dataPoints);
  const sleep = await points('sleep', 'sleep.interval.civil_end_time');
  const heart = await points('daily-resting-heart-rate', 'daily_resting_heart_rate.date');
  const found = healthMetrics(steps, [...sleep, ...heart]).filter((m) => m.value > 0 && m.value <= metricMax(m.kind));
  return whileConnected(db, row, async (tx) => {
    const columns = { date: dm.date, kind: dm.kind, value: dm.value };
    const before = await tx.delete(dm).where(and(googleMetricsOf(row.userId), gte(dm.date, from))).returning(columns);
    const after = !found.length ? [] : await tx.insert(dm).values(found.map((m) => ({ ...m, userId: row.userId, source: 'google' as const }))).onConflictDoNothing().returning(columns);
    return !sameRows(before, after);
  });
}
