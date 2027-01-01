import { addDays, type IsoDate, type Metric, type MetricKind } from '@lifeos/shared';
import { showDate } from '../../../lib/dates';

type Maybe = number | undefined;

export const metricOn = (metrics: Metric[], kind: MetricKind, date: IsoDate) => metrics.find((m) => m.kind === kind && m.date === date)?.value;
export const datesFor = (today: IsoDate, days = 7) => Array.from({ length: days }, (_, i) => addDays(today, i - days + 1));
export const known = (values: Maybe[]) => values.filter((v): v is number => v !== undefined);
export const mean = (values: Maybe[]) => { const xs = known(values); return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : undefined; };
export const dayName = (date: IsoDate, today: IsoDate) => (date === today ? 'Today' : showDate(date, { weekday: 'short', day: 'numeric', month: 'short' }));

/** The last 7 finished days next to the 7 before, or nothing when either week has fewer than 3 days with a number. */
export function weeklyChange(today: IsoDate, read: (date: IsoDate) => Maybe) {
  const values = datesFor(addDays(today, -1), 14).map(read);
  const [before, recent] = [values.slice(0, 7), values.slice(7)];
  return known(before).length >= 3 && known(recent).length >= 3 ? Math.round(mean(recent)! - mean(before)!) : undefined;
}

/** The newest number of a kind next to the average of the 7 days before it. */
export function recovery(metrics: Metric[], kind: MetricKind, today: IsoDate) {
  const latest = metrics.filter((m) => m.kind === kind && m.date <= today).sort((a, b) => b.date.localeCompare(a.date))[0];
  const before = latest ? datesFor(addDays(latest.date, -1)).map((d) => metricOn(metrics, kind, d)) : [];
  return { latest, change: latest && known(before).length >= 3 ? latest.value - Math.round(mean(before)!) : undefined };
}
