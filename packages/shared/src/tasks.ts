import { z } from 'zod';
import type { ProjectGithub, TaskGithub } from './github';
import type { ProjectSection } from './projects';
import { Id } from './ids';
import { addDays, addMonths, nextWeekday, weekday, type IsoDate } from './dates';

export const TASK_STATUSES = ['todo', 'doing', 'waiting', 'done'] as const;
export const PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;
export const REPEAT_UNITS = ['day', 'week', 'month'] as const;

export const TRACKING = ['list', 'board'] as const; // how a project shows its tasks

export type Tracking = (typeof TRACKING)[number];
export type TaskStatus = (typeof TASK_STATUSES)[number];
export type Priority = (typeof PRIORITIES)[number];
export type RepeatUnit = (typeof REPEAT_UNITS)[number];
export interface Repeat { every: number; unit: RepeatUnit }

export interface Task {
  id: string;
  title: string;
  notes: string | null;
  status: TaskStatus;
  priority: Priority;
  projectId: string | null;
  milestoneId: string | null;
  dueDate: IsoDate | null;
  dueTime: string | null;
  estimateMinutes: number | null;
  repeatEvery: number | null;
  repeatUnit: RepeatUnit | null;
  completedAt: string | null;
  sortOrder: number | null;
  source: 'coursera' | null; // null: typed here
  github: TaskGithub | null; // the issue it belongs to
  createdAt: string;
}
export interface Project { id: string; name: string; color: string; tracking: Tracking; sections?: ProjectSection[] | null; notesIn: 'vault' | 'drive'; notesFolder?: string | null; github?: ProjectGithub | null; kind?: string | null; goal?: string | null; shelved?: boolean; archivedAt?: string | null }

const IsoDateSchema = z.iso.date();
const Time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

const REPEAT_RANGE = 'A repeat can be every 1 to 365 days, weeks or months';

const TaskFields = z.object({
  title: z.string().trim().min(1).max(300),
  notes: z.string().max(20_000).nullable(),
  status: z.enum(['todo', 'doing', 'waiting']), // 'done' only through /complete, which pays XP
  priority: z.enum(PRIORITIES),
  projectId: Id.nullable(),
  milestoneId: Id.nullable(),
  dueDate: IsoDateSchema.nullable(),
  dueTime: Time.nullable(),
  estimateMinutes: z.number().int().min(1).max(1440).nullable(),
  repeatEvery: z.number().int().min(1, REPEAT_RANGE).max(365, REPEAT_RANGE).nullable(),
  repeatUnit: z.enum(REPEAT_UNITS).nullable(),
  sortOrder: z.number().finite().nullable(),
});

// Board order: cards placed by hand first, in their order; the rest keep the list order.
export const byBoardOrder = (a: Pick<Task, 'sortOrder'>, b: Pick<Task, 'sortOrder'>) => (a.sortOrder ?? 1e12) - (b.sortOrder ?? 1e12);

const repeatPaired = (v: { repeatEvery?: number | null; repeatUnit?: string | null }) => (v.repeatEvery == null) === (v.repeatUnit == null);

export const TaskCreate = TaskFields.partial().extend({ id: Id, title: TaskFields.shape.title }).refine(repeatPaired, 'repeatEvery and repeatUnit go together');
export const TaskPatch = TaskFields.partial().refine(repeatPaired, 'repeatEvery and repeatUnit go together');
export const TaskComplete = z.object({ today: IsoDateSchema });
export type TaskCreate = z.infer<typeof TaskCreate>;
export type TaskPatch = z.infer<typeof TaskPatch>;

// Catppuccin's accent colours, by their own names.
export const PROJECT_COLORS = ['rosewater', 'flamingo', 'pink', 'mauve', 'red', 'maroon', 'peach', 'yellow', 'green', 'teal', 'sky', 'sapphire', 'blue', 'lavender'] as const;

export const ProjectCreate = z.object({ id: Id, name: z.string().trim().min(1).max(60), color: z.string().regex(/^[a-z]+$/).default('mauve') });

export const isOpen = (t: Task) => t.status !== 'done';
export const isSlipped = (t: Task, today: IsoDate) => isOpen(t) && t.dueDate != null && t.dueDate < today;

// XP rule version 1: priority base, plus 5 for each full half hour of estimate (at most +15).
export const XP_RULE_VERSION = 1;
const XP_BASE: Record<Priority, number> = { low: 5, normal: 10, high: 15, urgent: 20 };
export const taskXp = (t: Pick<Task, 'priority' | 'estimateMinutes'>) => XP_BASE[t.priority] + Math.min(15, 5 * Math.floor((t.estimateMinutes ?? 0) / 30));

// The due date of the next copy of a repeating task. Missed copies are not created: it moves on to after today.
export function nextDue(due: IsoDate, repeat: Repeat, today: IsoDate): IsoDate {
  // shortcut: monthly repeats step from the last due date, so a 31st drifts to the 28th after February; store the original day if that matters.
  const step = (d: IsoDate) => (repeat.unit === 'month' ? addMonths(d, repeat.every) : addDays(d, repeat.every * (repeat.unit === 'week' ? 7 : 1)));
  let next = step(due);
  while (next <= today) next = step(next);
  return next;
}

// The quick-pick dates in the task editor.
export function whenChoices(today: IsoDate): { label: string; date: IsoDate | null }[] {
  return [
    { label: 'Today', date: today },
    { label: 'Tomorrow', date: addDays(today, 1) },
    { label: 'This weekend', date: weekday(today) >= 5 ? today : nextWeekday(today, 5) },
    { label: 'Next week', date: addDays(today, 7 - weekday(today)) },
    { label: 'Someday', date: null },
  ];
}

// A project's name as a #word: "Moss Hollow" is #MossHollow.
export const projectTag = (name: string) => name.replace(/[^\p{L}\p{M}\p{N}]+/gu, '');

/** Projects a typed #word could mean, the closest first: the exact name, then names that start with it, then names that contain it. */
export function matchProjects<P extends { name: string }>(projects: P[], word: string): P[] {
  const key = projectTag(word).toLowerCase();
  const rank = (p: P) => { const tag = projectTag(p.name).toLowerCase(); return !tag || !tag.includes(key) ? 3 : tag === key ? 0 : tag.startsWith(key) ? 1 : 2; };
  return projects.filter((p) => rank(p) < 3).sort((a, b) => rank(a) - rank(b));
}

/** The one a finished #word stands for. A name that only contains it is not enough. */
export function findProject<P extends { name: string }>(projects: P[], word: string): P | undefined {
  const best = matchProjects(projects, word)[0];
  return best && projectTag(best.name).toLowerCase().startsWith(projectTag(word).toLowerCase()) ? best : undefined;
}

export interface QuickAdd {
  title: string;
  dueDate?: IsoDate;
  dueTime?: string;
  project?: string;
  priority?: Priority;
  repeat?: Repeat;
}

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const DAY_WORD = /\b(mon|tues?|wed|thu(?:rs?)?|fri|sat|sun)(?:day|nesday|urday)?\b/i;

// A task repeats on one day at most, so "every tue and fri" is not read as every Tuesday.
const EVERY_DAY = new RegExp(`\\severy\\s+(${DAY_WORD.source}|weekend)(?=\\s)(?!(?:\\s+and)?\\s+${DAY_WORD.source})`, 'i');

// "2027-01-15", "jan 15", "15 january 2027", each with the places of its year, month and day.
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH_WORD = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const DAY_NUMBER = '(\\d{1,2})(?:st|nd|rd|th)?';
const YEAR = '(?:,?\\s+(20\\d\\d))?';
const DATES: [RegExp, number, number, number][] = [
  [/\s(?:on\s+)?(20\d\d)-(\d{2})-(\d{2})(?=\s)/, 1, 2, 3],
  [new RegExp(`\\s(?:on\\s+)?${MONTH_WORD}\\s+${DAY_NUMBER}${YEAR}(?=\\s)`, 'i'), 3, 1, 2],
  [new RegExp(`\\s(?:on\\s+)?${DAY_NUMBER}\\s+${MONTH_WORD}${YEAR}(?=\\s)`, 'i'), 3, 2, 1],
];
/** Undefined for a day that isn't there, such as Feb 30. Without a year it is the next time that day comes. */
function calendarDay(today: IsoDate, year: string | undefined, month: string, day: string): IsoDate | undefined {
  const mm = /^\d+$/.test(month) ? month : String(MONTHS.indexOf(month.slice(0, 3).toLowerCase()) + 1).padStart(2, '0');
  const first = Number(year ?? today.slice(0, 4));
  // Feb 29 can be up to 8 years away.
  return Array.from({ length: year ? 1 : 9 }, (_, i) => `${first + i}-${mm}-${day.padStart(2, '0')}`)
    .find((d) => z.iso.date().safeParse(d).success && (year || d >= today));
}

// The first day named in a text padded with spaces ("fri", "tomorrow", "in 3 days"), and the text without it.
export function takeDate(text: string, today: IsoDate): { date?: IsoDate; rest: string } {
  let t = text;
  let date: IsoDate | undefined;
  const take = (re: RegExp, use: (m: RegExpMatchArray) => void, real = (_: RegExpMatchArray) => true) => {
    const m = t.match(re);
    if (!m || !real(m)) return;
    use(m);
    t = t.replace(m[0], ' ');
  };
  take(/\s(today|tonight)(?=\s)/i, () => (date = today));
  if (!date) take(/\s(tomorrow|tmrw)(?=\s)/i, () => (date = addDays(today, 1)));
  if (!date) take(/\snext week(?=\s)/i, () => (date = addDays(today, 7 - weekday(today))));
  if (!date) take(/\s(this )?weekend(?=\s)/i, () => (date = weekday(today) >= 5 ? today : nextWeekday(today, 5)));
  if (!date) take(/\sin (\d+) days?(?=\s)/i, (m) => (date = addDays(today, Number(m[1]))));
  for (const [re, year, month, day] of DATES) {
    if (!date) take(re, (m) => (date = calendarDay(today, m[year], m[month]!, m[day]!)), (m) => !!calendarDay(today, m[year], m[month]!, m[day]!));
  }
  if (!date) take(new RegExp(`\\s${DAY_WORD.source}(?=\\s)`, 'i'), (m) => (date = nextWeekday(today, DAYS.indexOf(m[1]!.slice(0, 3).toLowerCase()))));
  return { date, rest: t };
}

// Plain word rules, no guessing: "call mum fri at 5pm #home !high every week".
// `on` is the day a time or repeat without a date belongs to.
export function parseQuickAdd(text: string, today: IsoDate, on = today): QuickAdd {
  const out: QuickAdd = { title: '' };
  let t = ` ${text} `;
  const take = (re: RegExp, use: (m: RegExpMatchArray) => void) => {
    const m = t.match(re);
    if (!m) return;
    use(m);
    t = t.replace(m[0], ' ');
  };

  take(/\severy\s+(\d+\s+)?(day|week|month)s?(?=\s)/i, (m) => (out.repeat = { every: m[1] ? Number(m[1]) : 1, unit: m[2]!.toLowerCase() as RepeatUnit }));
  if (!out.repeat) take(EVERY_DAY, (m) => {
    out.repeat = { every: 1, unit: 'week' };
    out.dueDate = takeDate(` ${m[1]} `, today).date;
  });
  if (!out.dueDate) {
    const day = takeDate(t, today);
    if (day.date) out.dueDate = day.date;
    t = day.rest;
  }
  // "at 5", "at 17:30" or "5pm", and only a time that exists; "at 9:75" stays in the title.
  take(/\s(?:at ([01]?\d|2[0-3])(?::([0-5]\d))?\s*(am|pm)?|(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(am|pm))(?=\s)/i, (m) => {
    let h = Number(m[1] ?? m[4]);
    const half = (m[3] ?? m[6])?.toLowerCase();
    if (half === 'pm' && h < 12) h += 12;
    if (half === 'am' && h === 12) h = 0;
    out.dueTime = `${String(h).padStart(2, '0')}:${m[2] ?? m[5] ?? '00'}`;
  });
  take(/\s#([\p{L}\p{M}\p{N}_-]+)/u, (m) => (out.project = m[1]));
  take(/\s!(low|high|urgent)\b/i, (m) => (out.priority = m[1]!.toLowerCase() as Priority));

  out.title = t.trim().replace(/\s+/g, ' ');
  if (out.dueTime && !out.dueDate) out.dueDate = on;
  if (out.repeat && !out.dueDate) out.dueDate = on;
  return out;
}

// Side-by-side columns for time blocks that overlap (minutes from midnight); each takes the first free column.
export function overlapColumns(blocks: { start: number; end: number }[]): { col: number; cols: number }[] {
  const order = blocks.map((b, i) => ({ ...b, i, col: 0, cols: 1 })).sort((a, b) => a.start - b.start);
  let group: typeof order = [];
  const close = () => group.forEach((b) => (b.cols = Math.max(...group.map((g) => g.col)) + 1));
  for (const b of order) {
    if (group.length && b.start >= Math.max(...group.map((g) => g.end))) {
      close();
      group = [];
    }
    const taken = group.filter((g) => g.end > b.start).map((g) => g.col);
    while (taken.includes(b.col)) b.col++;
    group.push(b);
  }
  close();
  return order.sort((a, b) => a.i - b.i).map(({ col, cols }) => ({ col, cols }));
}
