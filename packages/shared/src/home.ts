import { z } from 'zod';
import { CalendarSettings, CalendarSettingsPatch } from './calendar';
import { Id } from './ids';
import type { IsoDate } from './dates';
import { APP_DEFAULTS, AppSettings, AppSettingsPatch } from './settings';
import { isOpen, type Priority, type Task } from './tasks';

const RANK: Record<Priority, number> = { urgent: 0, high: 1, normal: 2, low: 3 };

// Home's "Next up": open tasks due today or earlier, overdue first, then urgent, high, and by due time.
export function priorities(tasks: Task[], today: IsoDate): Task[] {
  return tasks
    .filter((t) => isOpen(t) && t.dueDate != null && t.dueDate <= today)
    .sort((a, b) =>
      Number(b.dueDate! < today) - Number(a.dueDate! < today)
      || RANK[a.priority] - RANK[b.priority]
      || (a.dueTime ?? '99').localeCompare(b.dueTime ?? '99'));
}

export const greeting = (hour: number) => (hour < 5 ? 'Good night' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening');

export const BREAKPOINTS = ['desktop', 'tablet', 'phone'] as const;
export type Breakpoint = (typeof BREAKPOINTS)[number];
// Viewport widths, as in the mockup: desktop ≥ 1100 px, tablet 700–1099 px, phone below.
export const breakpointFor = (width: number): Breakpoint => (width >= 1100 ? 'desktop' : width >= 700 ? 'tablet' : 'phone');

// Only widgets whose module exists; the rest of the spec's registry joins as its modules ship.
export const WIDGETS = [
  { id: 'plan', title: "Today's plan", minSpan: 6, maxSpan: 12, defaultSpan: 12 },
  { id: 'habits', title: 'Habits', minSpan: 3, maxSpan: 12, defaultSpan: 6 },
  { id: 'water', title: 'Water', minSpan: 3, maxSpan: 6, defaultSpan: 3 },
  { id: 'priorities', title: 'To-do', minSpan: 3, maxSpan: 12, defaultSpan: 3 },
  { id: 'mood', title: 'Mood', minSpan: 3, maxSpan: 6, defaultSpan: 3 },
  { id: 'sleep', title: 'Sleep', minSpan: 3, maxSpan: 12, defaultSpan: 3 },
  { id: 'training', title: 'Training', minSpan: 3, maxSpan: 6, defaultSpan: 3 },
  { id: 'week', title: 'This week', minSpan: 3, maxSpan: 12, defaultSpan: 3 },
  { id: 'xp', title: 'XP', minSpan: 3, maxSpan: 12, defaultSpan: 3 },
  { id: 'goalMoney', title: 'Make more money', minSpan: 3, maxSpan: 6, defaultSpan: 3 },
  { id: 'goalCareer', title: 'Learn for my career', minSpan: 3, maxSpan: 6, defaultSpan: 3 },
  { id: 'goalProjects', title: 'Finish my projects', minSpan: 3, maxSpan: 6, defaultSpan: 3 },
  { id: 'goalContent', title: 'Become a creator', minSpan: 3, maxSpan: 6, defaultSpan: 3 },
  { id: 'upcoming', title: 'Upcoming', minSpan: 3, maxSpan: 12, defaultSpan: 3 },
  { id: 'countdowns', title: 'Countdowns', minSpan: 3, maxSpan: 12, defaultSpan: 3 },
  { id: 'budget', title: 'Budget', minSpan: 3, maxSpan: 12, defaultSpan: 3 },
  { id: 'wishList', title: 'Wish list', minSpan: 3, maxSpan: 12, defaultSpan: 3 },
  { id: 'reading', title: 'Reading & watching', minSpan: 3, maxSpan: 12, defaultSpan: 3 },
] as const;
export type WidgetId = (typeof WIDGETS)[number]['id'];

export const HomeLayout = z.object({
  v: z.literal(1),
  items: z.array(z.object({
    id: z.string().min(1).max(40), // unknown ids are kept, so an older client can't drop a newer widget
    span: z.number().int().min(2).max(12),
    hidden: z.boolean().default(false),
  })).max(50),
}).refine((l) => new Set(l.items.map((i) => i.id)).size === l.items.length, 'Each widget can appear once');
export type HomeLayout = z.infer<typeof HomeLayout>;
export const HomeLayoutSave = z.object({ layout: HomeLayout, baseVersion: z.number().int().min(0) });

// The page each card belongs to. The year goals, XP and wish list are extras: new people add them themselves.
const WIDGET_PAGE: Partial<Record<WidgetId, string>> = {
  plan: 'calendar', priorities: 'tasks', habits: 'habits', water: 'health', week: 'reset', sleep: 'health', budget: 'money', mood: 'health', upcoming: 'calendar', reading: 'downtime',
};

export function defaultLayout({ pages, plain }: Pick<AppSettings, 'pages' | 'plain'> = APP_DEFAULTS): HomeLayout {
  const shown = (page?: string) => !pages || (page ? (pages as string[]).includes(page) : !plain);
  const items = WIDGETS.map((w) => ({ id: w.id as string, span: w.defaultSpan as number, hidden: !shown(WIDGET_PAGE[w.id]) }));
  if (!pages) return { v: 1, items };
  if (items.every((i) => i.hidden)) items.find((i) => i.id === 'priorities')!.hidden = false;
  // Fewer cards leave holes, so the cards of a row share what is left of it.
  let row: typeof items = [];
  const width = () => row.reduce((sum, i) => sum + i.span, 0);
  const fill = () => { for (let n = 0; row.length && width() < 12; n++) row[n % row.length]!.span++; row = []; };
  for (const i of items.filter((x) => !x.hidden)) {
    if (width() + i.span > 12) fill();
    row.push(i);
  }
  fill();
  return { v: 1, items };
}

// Clamps known widgets to their allowed width and adds any widget the layout doesn't know yet, hidden.
export function normalizeLayout(layout: HomeLayout): HomeLayout {
  const items = layout.items.map((i) => {
    const w = WIDGETS.find((x) => x.id === i.id);
    return w ? { ...i, span: Math.min(w.maxSpan, Math.max(w.minSpan, i.span)) } : i;
  });
  const missing = WIDGETS.filter((w) => !items.some((i) => i.id === w.id)).map((w) => ({ id: w.id, span: w.defaultSpan, hidden: true }));
  return { v: 1, items: [...items, ...missing] };
}

/** A saved width (of 12) as quarters of the screen, the steps Home's grid works in. */
export const quarters = (span: number) => Math.min(4, Math.max(1, Math.round(span / 3)));

/** How many of `columns` each widget takes, in order. A row that would end in a gap is stretched to the edge. */
export function rowSpans(spans: number[], columns: number): number[] {
  const out = spans.map((s) => (quarters(s) === 4 ? columns : Math.min(columns, quarters(s))));
  let start = 0;
  let used = 0;
  const stretch = (end: number) => { for (let i = end - 1; used < columns; i = i > start ? i - 1 : end - 1, used++) out[i]!++; };
  out.forEach((n, i) => {
    if (used + n > columns) { stretch(i); [start, used] = [i, 0]; }
    used += n;
  });
  if (used) stretch(out.length);
  return out;
}

export const Preferences = z.object({ waterHabitId: Id.nullable(), waterBottleMl: z.number().int().min(100).max(3000), calendar: CalendarSettings, app: AppSettings });
export const PreferencesPatch = Preferences.partial().extend({ calendar: CalendarSettingsPatch.optional(), app: AppSettingsPatch.optional() });
export type Preferences = z.infer<typeof Preferences>;

// A goal per area for the year. Progress comes from each area's own page; the target is the yearly number.
export const GOAL_AREAS = ['money', 'career', 'projects', 'content'] as const;
export type GoalArea = (typeof GOAL_AREAS)[number];
export interface YearGoal { area: GoalArea; year: number; title: string; target: number | null }
export const YearGoalSave = z.object({ title: z.string().trim().min(1).max(120), target: z.number().int().min(1).max(100_000_000).nullable() });

// December plans the coming year; the rest of the year shows the current one.
export const goalYear = (today: string) => Number(today.slice(0, 4)) + (today.slice(5, 7) === '12' ? 1 : 0);

export interface GoalSources {
  savedCents: number; // money: saved across savings goals
  studyDates: string[]; // career: days with study logged
  milestones: { doneAt: string | null }[]; // projects
  published: (string | null)[]; // content: publishedOn dates
}

// Share of the goal reached (0–1) and how it compares with the share of the year gone.
export function goalProgress(area: GoalArea, target: number | null, year: number, today: string, s: GoalSources) {
  const inYear = (d: string | null) => !!d && d.startsWith(String(year));
  const done =
    area === 'money' ? s.savedCents / 100
    : area === 'career' ? new Set(s.studyDates.filter(inYear)).size
    : area === 'projects' ? s.milestones.filter((m) => m.doneAt).length
    : s.published.filter(inYear).length;
  const goal = area === 'projects' ? s.milestones.length : target;
  const share = goal ? Math.min(1, done / goal) : 0;
  const started = Number(today.slice(0, 4)) >= year;
  const gone = !started ? 0 : Number(today.slice(0, 4)) > year ? 1 : (Date.parse(today) - Date.parse(`${year}-01-01`)) / (365 * 864e5);
  const status = share >= 1 ? 'Done' : share === 0 ? 'Not started' : share + 0.02 >= gone ? 'On track' : 'Behind';
  return { done, goal, share, status } as const;
}
