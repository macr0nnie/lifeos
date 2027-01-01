import { z } from 'zod';
import { Id } from './ids';
import { addDays, daysBetween, weekday, type IsoDate } from './dates';
import { DAY, NEXT_DAY } from './routines';

export const HABIT_KINDS = ['check', 'amount', 'steps'] as const;
export const HABIT_SCHEDULES = ['daily', 'weekdays', 'weekly'] as const; // weekly = any N days a week
export const ATTRIBUTES = ['vitality', 'discipline', 'intelligence', 'creativity', 'financial', 'exploration'] as const;

export type HabitKind = (typeof HABIT_KINDS)[number];
export type HabitSchedule = (typeof HABIT_SCHEDULES)[number];
export interface HabitStep { group: string; name: string }

export interface Habit {
  id: string;
  name: string;
  color: string;
  kind: HabitKind;
  target: number; // amount habits only; check = 1, steps = number of steps
  unit: string | null;
  step: number | null; // how much one + adds
  steps: HabitStep[] | null;
  schedule: HabitSchedule;
  weekdays: number[] | null; // 0 = Monday
  timesPerWeek: number | null;
  attribute: string;
  onHealth: boolean;
  autoFrom: 'gym' | null;
  startDate: IsoDate;
  archivedAt: string | null;
}

export interface HabitDay { habitId: string; date: IsoDate; value: number; stepsDone: boolean[] | null }

const IsoDateSchema = z.iso.date();
const Step = z.object({ group: z.string().trim().min(1).max(20), name: z.string().trim().min(1).max(60) });

const HabitFields = z.object({
  name: z.string().trim().min(1).max(120),
  color: z.string().regex(/^[a-z0-9]+$/),
  kind: z.enum(HABIT_KINDS),
  target: z.number().positive('The amount must be more than 0').max(100_000),
  unit: z.string().trim().min(1).max(30).nullable(),
  step: z.number().positive().max(10_000).nullable(),
  steps: z.array(Step).min(1).max(20).nullable(),
  schedule: z.enum(HABIT_SCHEDULES),
  weekdays: z.array(z.number().int().min(0).max(6)).min(1).max(7).nullable(),
  timesPerWeek: z.number().int().min(1).max(7).nullable(),
  attribute: z.enum(ATTRIBUTES),
  onHealth: z.boolean(),
  autoFrom: z.enum(['gym']).nullable(),
});

type Shape = Partial<Pick<Habit, 'kind' | 'unit' | 'step' | 'steps' | 'schedule' | 'weekdays' | 'timesPerWeek' | 'autoFrom'>>;
const shapeIssues = (h: Shape) =>
  [
    h.kind === 'amount' && (!h.unit || !h.step) && 'Amount habits need a unit and a step',
    h.autoFrom && h.kind !== 'check' && 'Only simple tick habits can follow gym sessions',
    h.kind === 'steps' && !h.steps?.length && 'Step habits need at least one step',
    h.schedule === 'weekdays' && !h.weekdays?.length && 'Pick at least one weekday',
    h.schedule === 'weekly' && !h.timesPerWeek && 'Say how many times a week',
  ].filter((x): x is string => !!x);

export const HabitCreate = HabitFields.partial()
  .extend({ id: Id, name: HabitFields.shape.name, kind: HabitFields.shape.kind, schedule: HabitFields.shape.schedule, startDate: IsoDateSchema })
  .superRefine((h, ctx) => shapeIssues(h).forEach((message) => ctx.addIssue({ code: 'custom', message })));
// The server re-checks the merged habit with habitProblems, since a patch may change only one field.
export const HabitPatch = HabitFields.omit({ kind: true }).partial().extend({ archived: z.boolean().optional(), startDate: IsoDateSchema.optional() });
export const HabitDaySet = z.object({ value: z.number().min(0).max(100_000), stepsDone: z.array(z.boolean()).max(20).nullable().optional(), today: IsoDateSchema });
export const RestDaySet = z.object({ today: IsoDateSchema });
export type HabitCreate = z.infer<typeof HabitCreate>;
export type HabitPatch = z.infer<typeof HabitPatch>;
export const habitProblems = (h: Shape) => shapeIssues(h);

export const SAVERS_PER_MONTH = 2;
export const HABIT_XP = 5;
export const MILESTONES = [
  { streak: 7, xp: 20 },
  { streak: 30, xp: 50 },
  { streak: 100, xp: 150 },
] as const;

export const round2 = (n: number) => Math.round(n * 100) / 100;
export const habitTarget = (h: Pick<Habit, 'kind' | 'target' | 'steps'>) => (h.kind === 'steps' ? (h.steps?.length ?? 1) : h.kind === 'check' ? 1 : h.target);
// Rounded so 0.7 + 0.1 still reaches 0.8.
export const isDone = (h: Pick<Habit, 'kind' | 'target' | 'steps'>, value: number) => value > 0 && round2(value) >= round2(habitTarget(h));
export const isScheduled = (h: Pick<Habit, 'schedule' | 'weekdays' | 'startDate'>, d: IsoDate) =>
  d >= h.startDate && (h.schedule !== 'weekdays' || !!h.weekdays?.includes(weekday(d)));
// Today and the 7 days before it can be changed; older days are locked.
export const canEditDay = (d: IsoDate, today: IsoDate) => d <= today && daysBetween(d, today) <= 7;

export interface HabitHistory { values: Map<IsoDate, number>; rest: Set<IsoDate> }

interface Unit { date: IsoDate; month: string; state: 'done' | 'miss' | 'skip' }

// Days (or weeks, for "N times a week") from the start date to today, oldest first.
function units(h: Habit, { values, rest }: HabitHistory, today: IsoDate): Unit[] {
  const done = (d: IsoDate) => isDone(h, values.get(d) ?? 0);
  const out: Unit[] = [];
  if (h.schedule !== 'weekly') {
    for (let d = h.startDate; d <= today; d = addDays(d, 1)) {
      const state = done(d) ? 'done' : !isScheduled(h, d) || rest.has(d) || d === today ? 'skip' : 'miss';
      out.push({ date: d, month: d.slice(0, 7), state });
    }
    return out;
  }
  for (let ws = addDays(h.startDate, -weekday(h.startDate)); ws <= today; ws = addDays(ws, 7)) {
    const end = addDays(ws, 6);
    let free = 0;
    let doneCount = 0;
    for (let d = ws; d <= end; d = addDays(d, 1)) {
      if (d >= h.startDate && !rest.has(d)) free++;
      if (d <= today && done(d)) doneCount++;
    }
    const need = Math.min(h.timesPerWeek ?? 1, free);
    const current = end >= today;
    const state = need <= 0 ? 'skip' : doneCount >= need ? 'done' : current ? 'skip' : 'miss';
    out.push({ date: end, month: end.slice(0, 7), state });
  }
  return out;
}

export interface Streak { count: number; best: number; saversLeft: number; bridged: Set<IsoDate>; unit: 'day' | 'week' }

// Forgiving streaks: a miss is bridged by one of 2 savers in its month. A saver holds the streak but adds nothing,
// and today (or this week) only ever adds. Savers left before the oldest done day are not spent.
export function streak(h: Habit, history: HabitHistory, today: IsoDate): Streak {
  const list = units(h, history, today);
  let count = 0;
  const used = new Map<string, number>();
  const bridged: Unit[] = [];
  let pending: Unit[] = [];
  for (let i = list.length - 1; i >= 0; i--) {
    const u = list[i]!;
    if (u.state === 'skip') continue;
    if (u.state === 'done') {
      count++;
      bridged.push(...pending);
      pending = [];
      continue;
    }
    if ((used.get(u.month) ?? 0) >= SAVERS_PER_MONTH) break;
    used.set(u.month, (used.get(u.month) ?? 0) + 1);
    pending.push(u);
  }
  const spentThisMonth = bridged.filter((u) => u.month === today.slice(0, 7)).length;
  return { count, best: Math.max(count, bestRun(list)), saversLeft: SAVERS_PER_MONTH - spentThisMonth, bridged: new Set(bridged.map((u) => u.date)), unit: h.schedule === 'weekly' ? 'week' : 'day' };
}

function bestRun(list: Unit[]): number {
  let best = 0;
  let count = 0;
  let used = new Map<string, number>();
  for (const u of list) {
    if (u.state === 'done') best = Math.max(best, ++count);
    else if (u.state === 'miss') {
      if ((used.get(u.month) ?? 0) < SAVERS_PER_MONTH) used.set(u.month, (used.get(u.month) ?? 0) + 1);
      else {
        count = 0;
        used = new Map();
      }
    }
  }
  return best;
}

export const nextMilestone = (count: number) => MILESTONES.find((m) => m.streak > count) ?? null;

export type DayState = 'done' | 'part' | 'saver' | 'rest' | 'missed' | 'open' | 'off' | 'before' | 'future';

// What one cell of the month tracker shows.
export function dayState(h: Habit, d: IsoDate, history: HabitHistory, bridged: Set<IsoDate>, today: IsoDate): DayState {
  const value = history.values.get(d) ?? 0;
  if (d > today) return 'future';
  if (d < h.startDate) return 'before';
  if (isDone(h, value)) return 'done';
  if (history.rest.has(d)) return 'rest';
  if (!isScheduled(h, d)) return 'off';
  if (bridged.has(d)) return 'saver';
  if (value > 0) return 'part';
  return h.schedule === 'weekly' || d === today ? 'open' : 'missed';
}

// Done this week, for "2 of 3 this week".
export function doneThisWeek(h: Habit, values: Map<IsoDate, number>, today: IsoDate): number {
  let n = 0;
  for (let d = addDays(today, -weekday(today)); d <= today; d = addDays(d, 1)) if (isDone(h, values.get(d) ?? 0)) n++;
  return n;
}

export interface HabitQuickAdd {
  name: string;
  kind: HabitKind;
  schedule: HabitSchedule;
  weekdays?: number[];
  timesPerWeek?: number;
  capped?: boolean; // more than 7 times a week was asked for
  target?: number;
  unit?: string;
  step?: number;
  steps?: HabitStep[];
}

const UNITS = 'pages|bottles|glasses|cups|minutes|min|km|miles|steps|reps|litres|l|g';
const DAY_NAMES = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
// Without "on" or "every", days count as a list ("mon and thu") or as the last word, where a lone "sun" or "sat" stays a word ("Get some sun").
const ON_DAYS = new RegExp(`\\s(?:on|every)\\s+(${DAY}(?:${NEXT_DAY})*),?(?=\\s)`, 'i');
const DAY_LIST = new RegExp(`\\s(${DAY}(?:${NEXT_DAY})+),?(?=\\s)`, 'i');
const LAST_DAY = new RegExp(`\\s(?!(?:sun|sat)\\s)(${DAY})\\s*$`, 'i');

// Plain word rules: "Gym 3x a week", "Read 20 pages on weekdays", "Skincare AM: cleanse, spf PM: cleanse, retinol".
export function parseHabit(text: string): HabitQuickAdd {
  let t = ` ${text} `;
  const out: HabitQuickAdd = { name: '', kind: 'check', schedule: 'daily' };

  const groups = [...t.matchAll(/\s(AM|PM|morning|evening|night):\s*([^:]+?)(?=\s(?:AM|PM|morning|evening|night):|\s*$)/gi)];
  if (groups.length) {
    out.kind = 'steps';
    out.steps = groups.flatMap((g) => g[2]!.split(',').map((s) => s.trim()).filter(Boolean).map((name) => ({ group: g[1]!.toUpperCase(), name: name[0]!.toUpperCase() + name.slice(1) })));
    t = t.slice(0, groups[0]!.index) + ' ';
  }
  const per = t.match(/\s(\d+)\s*(?:x|×|times)\s*(?:a|per)?\s*week\b/i);
  if (per) {
    out.schedule = 'weekly';
    out.timesPerWeek = Math.min(7, Math.max(1, Number(per[1])));
    if (Number(per[1]) > 7) out.capped = true;
    t = t.replace(per[0], ' ');
  }
  const wd = t.match(/\s(?:on )?weekdays\b/i);
  if (wd) {
    out.schedule = 'weekdays';
    out.weekdays = [0, 1, 2, 3, 4];
    t = t.replace(wd[0], ' ');
  }
  const named = wd || per ? null : (t.match(ON_DAYS) ?? t.match(DAY_LIST) ?? t.match(LAST_DAY));
  if (named && t.replace(named[0], ' ').trim()) {
    out.schedule = 'weekdays';
    out.weekdays = [...new Set(named[1]!.toLowerCase().match(/mon|tue|wed|thu|fri|sat|sun/g)!.map((d) => DAY_NAMES.indexOf(d)))].sort();
    t = t.replace(named[0], ' ');
  }
  t = t.replace(/\severy day\b/i, ' ');
  const amount = t.match(new RegExp(`\\s(\\d+(?:\\.\\d+)?)\\s*(${UNITS})\\b`, 'i'));
  if (amount && out.kind === 'check') {
    out.kind = 'amount';
    out.target = Number(amount[1]);
    out.unit = amount[2]!.toLowerCase();
    out.step = out.target >= 4 ? Math.round(out.target / 4) : 0.25;
  }
  const name = t.trim().replace(/\s+/g, ' ');
  out.name = name ? name[0]!.toUpperCase() + name.slice(1) : '';
  return out;
}
