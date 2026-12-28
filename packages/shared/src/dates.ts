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

export function weekOf(d: IsoDate, startsOn = 0): IsoDate[] {
  const first = addDays(d, -((weekday(d) - startsOn + 7) % 7));
  return Array.from({ length: 7 }, (_, i) => addDays(first, i));
}

// The next date with this weekday, counting today.
export const nextWeekday = (from: IsoDate, wd: number) => addDays(from, (wd - weekday(from) + 7) % 7);

// ISO-8601 week number (weeks start Monday; week 1 holds the year's first Thursday).
export function isoWeek(d: IsoDate): number {
  const thursday = addDays(d, 3 - weekday(d));
  return Math.floor(daysBetween(`${thursday.slice(0, 4)}-01-01`, thursday) / 7) + 1;
}

export const dayOfYear = (d: IsoDate) => daysBetween(`${d.slice(0, 4)}-01-01`, d) + 1;
