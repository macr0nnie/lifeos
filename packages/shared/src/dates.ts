// Calendar dates are 'YYYY-MM-DD' strings in the user's own time zone; the math runs in UTC so DST never shifts a day.
export type IsoDate = string;

const toUtc = (d: IsoDate) => new Date(`${d}T00:00:00Z`);
const fromUtc = (d: Date): IsoDate => d.toISOString().slice(0, 10);

export function localToday(now = new Date()): IsoDate {
  return fromUtc(new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())));
}

export function addDays(d: IsoDate, n: number): IsoDate {
  const x = toUtc(d);
  x.setUTCDate(x.getUTCDate() + n);
  return fromUtc(x);
}

// Keeps the day of the month, clamped to the month's last day (Jan 31 + 1 month = Feb 28).
export function addMonths(d: IsoDate, n: number): IsoDate {
  const x = toUtc(d);
  const day = x.getUTCDate();
  x.setUTCDate(1);
  x.setUTCMonth(x.getUTCMonth() + n);
  const last = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate();
  x.setUTCDate(Math.min(day, last));
  return fromUtc(x);
}

// 0 = Monday … 6 = Sunday.
export const weekday = (d: IsoDate) => (toUtc(d).getUTCDay() + 6) % 7;

export const daysBetween = (from: IsoDate, to: IsoDate) => Math.round((toUtc(to).getTime() - toUtc(from).getTime()) / 86_400_000);

export function weekOf(d: IsoDate): IsoDate[] {
  const monday = addDays(d, -weekday(d));
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

// The next date with this weekday, counting today.
export const nextWeekday = (from: IsoDate, wd: number) => addDays(from, (wd - weekday(from) + 7) % 7);
