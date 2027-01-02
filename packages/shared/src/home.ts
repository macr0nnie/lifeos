import { z } from 'zod';
import { CalendarSettings, CalendarSettingsPatch } from './calendar';
import { Id } from './ids';
import type { IsoDate } from './dates';
import { PAGE_WIDGETS, type WidgetPage } from './page-widgets';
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

// Only widgets whose module exists. Widths are twelfths of a row; the order is the first Home's. An `optional` one is only in the library until someone adds it.
export const WIDGETS = [
  { id: 'plan', title: "Today's plan", minSpan: 6, maxSpan: 12, defaultSpan: 12 },
  { id: 'habits', title: 'Habits', minSpan: 5, maxSpan: 12, defaultSpan: 7 },
  { id: 'priorities', title: 'To-do', minSpan: 4, maxSpan: 12, defaultSpan: 5 },
  { id: 'water', title: 'Water', minSpan: 3, maxSpan: 6, defaultSpan: 3 },
  { id: 'mood', title: 'Mood', minSpan: 3, maxSpan: 6, defaultSpan: 3 },
  { id: 'sleep', title: 'Sleep', minSpan: 3, maxSpan: 6, defaultSpan: 3 },
  { id: 'training', title: 'Training', minSpan: 3, maxSpan: 6, defaultSpan: 3 },
  { id: 'goals', title: 'Goals', minSpan: 4, maxSpan: 12, defaultSpan: 7 },
  { id: 'week', title: 'This week', minSpan: 4, maxSpan: 12, defaultSpan: 5 },
  { id: 'xp', title: 'XP', minSpan: 6, maxSpan: 12, defaultSpan: 12 },
  { id: 'budget', title: 'Budget', minSpan: 3, maxSpan: 12, defaultSpan: 3 },
  { id: 'wishList', title: 'Wish list', minSpan: 3, maxSpan: 12, defaultSpan: 4 },
  { id: 'reading', title: 'Reading and watching', minSpan: 4, maxSpan: 12, defaultSpan: 5 },
  { id: 'calendar', title: 'Calendar', minSpan: 6, maxSpan: 12, defaultSpan: 7 },
  { id: 'countdowns', title: 'Countdowns', minSpan: 4, maxSpan: 12, defaultSpan: 5 },
  { id: 'stages', title: 'Sleep stages', minSpan: 3, maxSpan: 6, defaultSpan: 4 },
  { id: 'rem', title: 'REM sleep', minSpan: 3, maxSpan: 6, defaultSpan: 4 },
  { id: 'screen', title: 'Screen time', minSpan: 3, maxSpan: 6, defaultSpan: 4 },
  { id: 'upcoming', title: 'Upcoming', minSpan: 3, maxSpan: 12, defaultSpan: 12, optional: true },
  { id: 'groceries', title: 'Groceries', minSpan: 3, maxSpan: 6, defaultSpan: 6, optional: true },
  { id: 'quickNote', title: 'Quick note', minSpan: 3, maxSpan: 6, defaultSpan: 6, optional: true },
  { id: 'healthGoals', title: 'Health goals', minSpan: 4, maxSpan: 12, defaultSpan: 12, optional: true },
  { id: 'milestones', title: 'Milestones', minSpan: 6, maxSpan: 12, defaultSpan: 12, optional: true },
  { id: 'commits', title: 'Commits', minSpan: 3, maxSpan: 12, defaultSpan: 6, optional: true },
] as const;
export type WidgetId = (typeof WIDGETS)[number]['id'];

export const MAX_WIDGETS = 50;
export const HomeLayout = z.object({
  v: z.literal(2),
  items: z.array(z.object({
    id: z.string().min(1).max(40), // a widget's id, `health.sleep` for a part of another page, or `water:2` for its second copy; unknown ids are kept, so an older client can't drop a newer widget
    span: z.number().int().min(1).max(12),
    hidden: z.boolean().default(false),
    style: z.string().min(1).max(40).optional(), // none means the widget's default
    under: z.boolean().optional(), // in the same column as the widget before it, below it
  })).max(MAX_WIDGETS),
}).refine((l) => new Set(l.items.map((i) => i.id)).size === l.items.length, 'Each id can appear once');
export type HomeLayout = z.infer<typeof HomeLayout>;

export interface WidgetDef { id: string; title: string; minSpan: number; maxSpan: number; defaultSpan: number; optional?: boolean; under?: boolean; tabletSpan?: number; lastOnPhone?: boolean }

/** The parts of a page, with the ids they have in a layout, such as `health.sleep`. */
export const partsOf = (page: WidgetPage): WidgetDef[] => PAGE_WIDGETS[page].map((w) => ({ ...w, id: `${page}.${w.id}` }));
const ALL: WidgetDef[] = [...WIDGETS, ...(Object.keys(PAGE_WIDGETS) as WidgetPage[]).flatMap(partsOf)];

/** The widget an item of a layout shows; copies share one. */
export const widgetOf = (itemId: string) => ALL.find((w) => w.id === itemId.split(':')[0]);
/** Whether an item is one of Home's widgets, which can be on any page. */
export const isHomeWidget = (itemId: string) => WIDGETS.some((w) => w.id === itemId.split(':')[0]);

/** Whose layout it is: `home`, a page of PAGE_WIDGETS, or one thing on such a page, as in `project:<id>`. */
export const LayoutPage = z.string().max(80).regex(/^[a-zA-Z]+(:[0-9a-f-]{36})?$/).refine((p) => p === 'home' || p.split(':')[0]! in PAGE_WIDGETS, 'Unknown page');
export const partPage = (page: string) => page.split(':')[0] as WidgetPage;

/** Shows the widget where it was if it is hidden, else adds a copy at the end. */
export function addWidget(items: HomeLayout['items'], id: string, style: string): { items: HomeLayout['items']; added: string } {
  const hidden = items.find((i) => i.id === id && i.hidden);
  // Last, because where it was may now be the middle of a column.
  if (hidden) return { items: [...items.filter((i) => i !== hidden), { ...hidden, hidden: false, style }], added: id };
  let n = 2;
  while (items.some((i) => i.id === `${id}:${n}`)) n++;
  const added = items.some((i) => i.id === id) ? `${id}:${n}` : id;
  return { items: [...items, { id: added, span: widgetOf(id)!.defaultSpan, hidden: false, style }], added };
}
/** A saved layout of a page other than Home. */
export interface PageLayoutRow { page: string; breakpoint: Breakpoint; layout: HomeLayout; version: number }
export const HomeLayoutSave = z.object({ layout: HomeLayout, baseVersion: z.number().int().min(0) });

// The page each card belongs to. The year goals, XP and wish list are extras: new people add them themselves.
const WIDGET_PAGE: Partial<Record<WidgetId, string>> = {
  plan: 'calendar', priorities: 'tasks', habits: 'habits', water: 'health', week: 'reset', sleep: 'health', budget: 'money', mood: 'health', calendar: 'calendar', reading: 'downtime', stages: 'health', rem: 'health', screen: 'health',
};

export function defaultLayout({ pages, plain }: Pick<AppSettings, 'pages' | 'plain'> = APP_DEFAULTS): HomeLayout {
  const shown = (page?: string) => !pages || (page ? (pages as string[]).includes(page) : !plain);
  const items = WIDGETS.map((w) => ({ id: w.id as string, span: w.defaultSpan as number, hidden: 'optional' in w || !shown(WIDGET_PAGE[w.id]) }));
  if (!pages) return { v: 2, items };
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
  return { v: 2, items };
}

/** Where a page starts: its own parts, as they were designed. */
export function pageLayout(page: string, breakpoint: Breakpoint): HomeLayout {
  const parts = partsOf(partPage(page));
  const ordered = breakpoint === 'phone' ? [...parts.filter((w) => !w.lastOnPhone), ...parts.filter((w) => w.lastOnPhone)] : parts;
  return { v: 2, items: ordered.map((w) => ({ id: w.id, span: (breakpoint === 'tablet' && w.tabletSpan) || w.defaultSpan, hidden: !!w.optional, ...(w.under && { under: true }) })) };
}

// Clamps known widgets to their allowed width and adds any widget the layout doesn't know yet: hidden on Home, where new ones wait in the library.
export function normalizeLayout(layout: HomeLayout, page = 'home'): HomeLayout {
  const items = layout.items.map((i) => {
    const w = widgetOf(i.id);
    return w ? { ...i, span: Math.min(w.maxSpan, Math.max(w.minSpan, i.span)) } : i;
  });
  const own: readonly WidgetDef[] = page === 'home' ? WIDGETS : partsOf(partPage(page));
  const missing = own.filter((w) => !items.some((i) => i.id === w.id)).map((w) => ({ id: w.id, span: w.defaultSpan, hidden: page === 'home' || !!w.optional }));
  return { v: 2, items: [...items, ...missing] };
}

/** A layout saved before the 2026-12 redesign held other widgets in other sizes, so Home starts again from the first one. */
export const currentLayout = (saved: unknown): HomeLayout | null => HomeLayout.safeParse(saved).data ?? null;

/** On a laptop, quarters of a row are too narrow, so they become halves. */
export const laptopSpan = (span: number) => (span <= 3 ? 6 : span);

/**
 * How many of `columns` each widget takes, in order, and whether it starts or ends its row. A row that would end in a gap
 * is stretched to the edge. While customizing, a gap of at least `slot` columns stays open: `gap` after the row's last widget.
 */
export function rowSpans(spans: number[], columns: number, slot = Infinity): { span: number; first: boolean; last: boolean; gap: number }[] {
  const out = spans.map((s) => ({ span: columns === 12 ? s : Math.min(columns, s >= 5 ? 2 : 1), first: false, last: false, gap: 0 }));
  let row: typeof out = [];
  const used = () => row.reduce((sum, w) => sum + w.span, 0);
  const end = () => {
    if (!row.length) return;
    const gap = columns - used();
    if (gap >= slot) row.at(-1)!.gap = gap;
    else for (let i = row.length - 1; used() < columns; i = i ? i - 1 : row.length - 1) row[i]!.span++;
    row[0]!.first = true;
    row.at(-1)!.last = true;
    row = [];
  };
  for (const w of out) {
    if (used() + w.span > columns) end();
    row.push(w);
  }
  end();
  return out;
}

type Items = HomeLayout['items'];
type Side = 'before' | 'after' | 'above' | 'below';

/** The widgets that show, by column: each list is one column, from top to bottom. The first one holds its width. */
export function columnsOf(items: Items): Items[] {
  const out: Items[] = [];
  for (const i of items) if (!i.hidden) { if (i.under && out.length) out.at(-1)!.push(i); else out.push([i]); }
  return out;
}
/** The widths a column can have: wide enough for every widget in it. */
export function widthRange(column: Items) {
  const known = column.flatMap((i) => widgetOf(i.id) ?? []);
  const min = Math.max(1, ...known.map((w) => w.minSpan));
  return { min, max: Math.max(min, Math.min(12, ...known.map((w) => w.maxSpan))) };
}
const fit = (column: Items, span: number) => { const { min, max } = widthRange(column); return Math.min(max, Math.max(min, span)); };

/** Takes a widget out of its column, which the one below it then starts. */
function lift(items: Items, item: Items[number]): Items {
  const column = columnsOf(items).find((c) => c.includes(item));
  const next = column?.[0] === item ? column[1] : undefined;
  return items.filter((i) => i !== item).map((i) => (i === next ? { ...i, under: false, span: item.span } : i));
}

/** Moves a widget beside a column, above or below another widget, or to the end. In an empty slot it takes the slot's width, as far as it can. */
export function placeWidget(items: Items, id: string, beside: string | null, side: Side = 'after', span?: number): Items {
  const item = items.find((i) => i.id === id);
  if (!item || beside === id) return items;
  const rest = lift(items, item);
  const column = columnsOf(rest).find((c) => c.some((i) => i.id === beside));
  const alone = { ...item, under: false, ...(span && { span: fit([item], span) }) };
  if (!column) return [...rest, alone];
  const target = column.find((i) => i.id === beside)!;
  const put = (at: number, ...these: Items) => [...rest.slice(0, at), ...these, ...rest.slice(at)];
  if (side === 'before') return put(rest.indexOf(column[0]!), alone);
  if (side === 'after') return put(rest.indexOf(column.at(-1)!) + 1, alone);
  const width = fit([...column, item], column[0]!.span);
  const starts = side === 'above' && target === column[0];
  return put(rest.indexOf(target) + (side === 'below' ? 1 : 0), { ...item, under: !starts, span: width })
    .map((i) => (i === column[0] ? { ...i, span: width, under: starts } : i));
}

/** A copy goes away; the widget itself only hides, so it keeps its width and style. */
export function removeWidget(items: Items, id: string): Items {
  const item = items.find((i) => i.id === id);
  if (!item) return items;
  const rest = lift(items, item);
  return id.includes(':') ? rest : [...rest, { ...item, hidden: true, under: false }];
}

/** Changes a column's width. The one beside it gives or takes the difference if it can, so the row stays full. `size` is what a width becomes on this screen. */
export function resizeWidget(items: Items, id: string, span: number, size = (s: number) => s): Items {
  const columns = columnsOf(items);
  const at = columns.findIndex((c) => c.some((i) => i.id === id));
  if (at < 0) return items;
  const { first, last, gap } = rowSpans(columns.map((c) => size(c[0]!.span)), 12, 1)[at]!;
  const column = columns[at]!;
  const grows = size(span) - size(column[0]!.span);
  const beside = !last ? columns[at + 1] : grows > 0 && !gap && !first ? columns[at - 1] : undefined;
  const left = beside && size(beside[0]!.span) - grows;
  const trade = beside && left! > 0 && fit(beside, left!) === left && size(left) === left;
  return items.map((i) => (i === column[0] ? { ...i, span: fit(column, span) } : trade && i === beside[0] ? { ...i, span: left! } : i));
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
