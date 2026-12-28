import { z } from 'zod';
import { Id } from './ids';
import { addDays, addMonths, daysBetween, localToday, weekday, type IsoDate } from './dates';

// Drawings an area can have; the web app maps each name to an icon.
export const AREA_ICONS = [
  'house', 'kitchen', 'fridge', 'bath', 'bed', 'sofa', 'laundry', 'plant', 'pet', 'car',
  'computer', 'phone', 'career', 'paperwork', 'money', 'study', 'creative', 'health', 'fitness', 'games',
] as const;
export type AreaIcon = (typeof AREA_ICONS)[number];
export interface RoutineArea { id: string; name: string; icon: AreaIcon }

// Comes back `everyDays` after it was last done, unless it is fixed to weekdays (0 = Monday) or to a day of the month.
export interface Routine {
  id: string;
  name: string;
  areaId: string | null;
  everyDays: number;
  weekdays: number[] | null;
  monthDay: number | null;
  movedTo: IsoDate | null; // a snooze, skip or drag; cleared when done
  lastDoneOn: IsoDate | null;
  createdAt: string;
}

const Day = z.iso.date();
const Fields = z.object({
  name: z.string().trim().min(1).max(120),
  areaId: Id.nullable(),
  everyDays: z.number().int().min(1).max(365),
  weekdays: z.array(z.number().int().min(0).max(6)).min(1).max(7).nullable(),
  monthDay: z.number().int().min(1).max(31).nullable(),
  movedTo: Day.nullable(),
});
const oneSchedule = (r: { weekdays?: number[] | null; monthDay?: number | null }) => !(r.weekdays && r.monthDay);
export const RoutineCreate = Fields.partial().extend({ id: Id, name: Fields.shape.name, everyDays: Fields.shape.everyDays }).refine(oneSchedule, 'Pick weekdays or a day of the month, not both');
export const RoutinePatch = Fields.partial().refine(oneSchedule, 'Pick weekdays or a day of the month, not both');
export const RoutineDone = z.object({ today: Day });
export const RoutineUndoDone = z.object({ day: Day, movedTo: Day.nullable() });
export type RoutineCreate = z.infer<typeof RoutineCreate>;
export type RoutinePatch = z.infer<typeof RoutinePatch>;

export const AreaCreate = z.object({ id: Id, name: z.string().trim().min(1).max(40), icon: z.enum(AREA_ICONS).default('house') });
export const AreaPatch = z.object({ name: AreaCreate.shape.name, icon: z.enum(AREA_ICONS) }).partial();
export type AreaCreate = z.infer<typeof AreaCreate>;
export type AreaPatch = z.infer<typeof AreaPatch>;

// The first time it comes round after `day`.
function nextAfter(r: Routine, day: IsoDate): IsoDate {
  if (r.weekdays?.length) {
    let next = addDays(day, 1);
    while (!r.weekdays.includes(weekday(next))) next = addDays(next, 1);
    return next;
  }
  if (r.monthDay) {
    // Day 31 means the last day in a shorter month.
    const inMonth = (n: number) => {
      const first = addMonths(`${day.slice(0, 7)}-01`, n);
      return addDays(first, Math.min(r.monthDay!, daysBetween(first, addMonths(first, 1))) - 1);
    };
    return inMonth(0) > day ? inMonth(0) : inMonth(1);
  }
  return addDays(day, r.everyDays);
}
const isFixed = (r: Routine) => !!(r.weekdays?.length || r.monthDay);

export function routineDueOn(r: Routine): IsoDate {
  if (r.movedTo) return r.movedTo;
  if (r.lastDoneOn) return nextAfter(r, r.lastDoneOn);
  const added = localToday(new Date(r.createdAt));
  return isFixed(r) ? nextAfter(r, addDays(added, -1)) : added;
}

// Days until a routine is due again; 0 or less means due now.
export const routineDueIn = (r: Routine, today: IsoDate) => daysBetween(today, routineDueOn(r));

// Skipping moves it to the time after the one that is waiting.
export function skipTo(r: Routine, today: IsoDate): IsoDate {
  const due = routineDueOn(r);
  return nextAfter(r, due > today ? due : today);
}

// Bins done on Monday for Tuesday count as Tuesday's, so a fixed day finished early moves on to the next one.
export const movedToWhenDone = (r: Routine, today: IsoDate) => (isFixed(r) && routineDueOn(r) > today ? skipTo(r, today) : null);

// 1 on the day it is due, 2 once it is a whole round late, so weekly and yearly routines can be ranked together.
export const neglect = (r: Routine, today: IsoDate) =>
  Math.max(0, 1 - routineDueIn(r, today) / (r.weekdays?.length ? 7 / r.weekdays.length : r.monthDay ? 30 : r.everyDays));

export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
export const UNIT_DAYS = { days: 1, weeks: 7, months: 30 } as const;
export type EveryUnit = keyof typeof UNIT_DAYS;
export function splitEvery(days: number): { n: number; unit: EveryUnit } {
  const unit = days % 30 === 0 ? 'months' : days % 7 === 0 ? 'weeks' : 'days';
  return { n: days / UNIT_DAYS[unit], unit };
}
export function howOften(r: Pick<Routine, 'everyDays' | 'weekdays' | 'monthDay'>): string {
  if (r.weekdays?.length) return `every ${[...r.weekdays].sort().map((d) => (r.weekdays!.length === 1 ? DAY_NAMES[d] : DAY_NAMES[d]!.slice(0, 3))).join(', ')}`;
  if (r.monthDay) return `on the ${ordinal(r.monthDay)} of the month`;
  const { n, unit } = splitEvery(r.everyDays);
  return n === 1 ? `every ${unit.slice(0, -1)}` : `every ${n} ${unit}`;
}

export const DAY = '(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?s?';
export const NEXT_DAY = `(?:\\s*,\\s*|\\s+and\\s+|\\s+)${DAY}`;
const EVERY_DAYS = new RegExp(`\\severy\\s+(${DAY}(?:${NEXT_DAY})*)(?=\\s)`, 'i');

// Plain word rules: "laundry every 2 weeks #home", "bins every tue and fri", "pay rent on the 1st". Weekly when nothing is said.
export function parseRoutine(text: string) {
  const out: { name: string; everyDays: number; weekdays: number[] | null; monthDay: number | null; area?: string; timed: boolean } =
    { name: '', everyDays: 7, weekdays: null, monthDay: null, timed: false };
  let t = ` ${text} `;
  const take = (re: RegExp, use: (m: RegExpMatchArray) => void) => {
    const m = t.match(re);
    if (!m) return;
    use(m);
    t = t.replace(m[0], ' ');
  };
  const timed = (re: RegExp, use: (m: RegExpMatchArray) => void) => { if (!out.timed) take(re, (m) => { use(m); out.timed = true; }); };
  timed(/\severy\s+(\d+\s+)?(day|week|month)s?(?=\s)/i, (m) => (out.everyDays = Number(m[1] ?? 1) * UNIT_DAYS[`${m[2]!.toLowerCase()}s` as EveryUnit]));
  timed(EVERY_DAYS, (m) => {
    const found = m[1]!.toLowerCase().match(/[a-z]{3,}/g)!.map((w) => DAY_NAMES.findIndex((d) => d.toLowerCase().startsWith(w.slice(0, 3))));
    out.weekdays = [...new Set(found.filter((d) => d >= 0))].sort();
  });
  timed(/\s(?:on|every) the (\d{1,2})(?:st|nd|rd|th)(?: of (?:the|each|every) month)?(?=\s)/i, (m) => (out.monthDay = Number(m[1])));
  take(/\s#([\p{L}\p{M}\p{N}_-]+)/u, (m) => (out.area = m[1]));
  out.name = t.trim().replace(/\s+/g, ' ');
  return out;
}
