import { z } from 'zod';
import { Id } from './ids';
import type { IsoDate } from './dates';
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
  { id: 'welcome', title: 'Welcome', minSpan: 6, maxSpan: 12, defaultSpan: 12 },
  { id: 'week', title: 'This week', minSpan: 4, maxSpan: 12, defaultSpan: 12 },
  { id: 'priorities', title: 'Next up', minSpan: 4, maxSpan: 12, defaultSpan: 5 },
  { id: 'habits', title: 'Habits', minSpan: 4, maxSpan: 12, defaultSpan: 4 },
  { id: 'water', title: 'Water', minSpan: 3, maxSpan: 6, defaultSpan: 3 },
  { id: 'upcoming', title: 'Upcoming', minSpan: 3, maxSpan: 12, defaultSpan: 4 },
  { id: 'countdowns', title: 'Countdowns', minSpan: 3, maxSpan: 12, defaultSpan: 4 },
  { id: 'budget', title: 'Budget', minSpan: 3, maxSpan: 12, defaultSpan: 4 },
  { id: 'mood', title: 'Mood', minSpan: 3, maxSpan: 12, defaultSpan: 6 },
  { id: 'sleep', title: 'Sleep', minSpan: 3, maxSpan: 12, defaultSpan: 6 },
  { id: 'wishList', title: 'Wish list', minSpan: 4, maxSpan: 12, defaultSpan: 12 },
  { id: 'reading', title: 'Reading & watching', minSpan: 4, maxSpan: 12, defaultSpan: 6 },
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

export const defaultLayout = (): HomeLayout => ({ v: 1, items: WIDGETS.map((w) => ({ id: w.id, span: w.defaultSpan, hidden: false })) });

// Clamps known widgets to their allowed width and adds any widget the layout doesn't know yet, hidden.
export function normalizeLayout(layout: HomeLayout): HomeLayout {
  const items = layout.items.map((i) => {
    const w = WIDGETS.find((x) => x.id === i.id);
    return w ? { ...i, span: Math.min(w.maxSpan, Math.max(w.minSpan, i.span)) } : i;
  });
  const missing = WIDGETS.filter((w) => !items.some((i) => i.id === w.id)).map((w) => ({ id: w.id, span: w.defaultSpan, hidden: true }));
  return { v: 1, items: [...items, ...missing] };
}

export const GRID_COLUMNS: Record<Breakpoint, number> = { desktop: 12, tablet: 6, phone: 1 };
// Tablet halves the desktop width (rounded up, at least 3 of 6 columns); phone is always full width.
export const spanAt = (span: number, bp: Breakpoint) => (bp === 'phone' ? 1 : bp === 'tablet' ? Math.min(6, Math.max(3, Math.ceil(span / 2))) : span);

export const Preferences = z.object({ waterHabitId: Id.nullable(), waterBottleMl: z.number().int().min(100).max(3000) });
export const PreferencesPatch = Preferences.partial();
export type Preferences = z.infer<typeof Preferences>;
