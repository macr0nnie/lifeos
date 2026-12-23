'use client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { LayoutGrid } from 'lucide-react';
import {
  addDays, BREAKPOINTS, breakpointFor, GRID_COLUMNS, goalYear, greeting, toTime, habitTarget, isDone, isOpen, parseQuickAdd, spanAt, weekday,
  type Breakpoint, type Habit, type HomeLayout, type Preferences, type Project, type Task, type WeeklyReset, type CalendarEvent, type Envelope, type Transaction, type Metric, type MoodCheckin, type WishAlert, type WishItem, type SavingsGoal, type YearGoal, type Milestone, type ContentPiece,
} from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { record } from '@/lib/undo';
import type { HabitsData } from './habits/HabitsApp';
import { Customize } from './Customize';
import { WIDGET_VIEWS, type Home } from './Widgets';
import type { GoalsData } from './Goals';
import type { DowntimeData } from './downtime/media';
import { useToday } from '@/lib/today';
import { Toast } from '@/components/Toast';

export interface SavedLayout { layout: HomeLayout; version: number }
export type Layouts = Record<Breakpoint, SavedLayout>;

const onResize = (cb: () => void) => {
  window.addEventListener('resize', cb);
  return () => window.removeEventListener('resize', cb);
};

interface Props { initialTasks: Task[]; projects: Project[]; habitsData: HabitsData | null; initialLayouts: Layouts; initialPrefs: Preferences }

export function HomeApp({ initialTasks, projects, habitsData, initialLayouts, initialPrefs }: Props) {
  const today = useToday();
  const bp = useSyncExternalStore(onResize, () => breakpointFor(window.innerWidth), () => null);
  const customize = useSearchParams().get('customize') as Breakpoint | null;
  const router = useRouter();
  const [tasks, setTasks] = useState(initialTasks);
  const [habits, setHabits] = useState(() => (habitsData?.habits ?? []).filter((h) => !h.archivedAt));
  const [days, setDays] = useState(habitsData?.days ?? []);
  const [prefs, setPrefs] = useState(initialPrefs);
  const [layouts, setLayouts] = useState(initialLayouts);
  const [xp, setXp] = useState<number | null>(null);
  const [weekPriorities, setWeekPriorities] = useState<string[] | null>(null);
  const [events, setEvents] = useState<CalendarEvent[] | null>(null);
  const [money, setMoney] = useState<{ envelopes: Envelope[]; transactions: Transaction[]; wish: WishItem[] } | null>(null);
  const [wishAlerts, setWishAlerts] = useState<WishAlert[]>([]);
  const [downtime, setDowntime] = useState<DowntimeData | null>(null);
  const [health, setHealth] = useState<{ moods: MoodCheckin[]; metrics: Metric[] } | null>(null);
  const [goals, setGoals] = useState<GoalsData | null>(null);
  const [notice, setNotice] = useState('');

  // Reloads when the day changes, so XP and the week's lists follow the new date.
  useEffect(() => {
    if (!today) return;
    const midnight = new Date();
    midnight.setHours(0, 0, 0, 0);
    api<{ total: number }>(`/xp?since=${encodeURIComponent(midnight.toISOString())}`).then((r) => setXp(r.total), () => setXp(null));
    const day = today;
    api<WeeklyReset>(`/resets/${addDays(day, -weekday(day))}`).then((r) => setWeekPriorities(r.priorities), () => setWeekPriorities(null));
    api<{ events: CalendarEvent[] }>(`/calendar/events?from=${day}&to=${addDays(day, 366)}`).then((r) => setEvents(r.events), () => setEvents(null));
    api<{ envelopes: Envelope[]; transactions: Transaction[]; wish: WishItem[]; goals: SavingsGoal[] }>(`/money?today=${day}`).then(setMoney, () => setMoney(null));
    // The 2027 goals count progress from Money, Learning, Projects and Content.
    Promise.all([
      api<YearGoal[]>(`/year-goals?year=${goalYear(day)}`),
      api<{ goals: SavingsGoal[] }>(`/money?today=${day}`),
      api<{ days: { date: string }[] }>('/learning'),
      api<{ projects: Project[]; milestones: Milestone[] }>('/projects/all'),
      api<{ pieces: ContentPiece[] }>('/content'),
    ]).then(([g, m, l, p, c]) => {
      const active = new Set(p.projects.filter((x) => !x.archivedAt).map((x) => x.id));
      setGoals({ goals: g, sources: {
        savedCents: m.goals.reduce((sum, x) => sum + x.haveCents, 0),
        studyDates: l.days.map((d) => d.date),
        milestones: p.milestones.filter((x) => active.has(x.projectId)),
        published: c.pieces.map((x) => x.publishedOn),
      } });
    }, () => setGoals(null));
    api<{ alerts: WishAlert[] }>('/wish-alerts?unread=true').then((r) => setWishAlerts(r.alerts), () => undefined);
    api<{ moods: MoodCheckin[]; metrics: Metric[] }>(`/health-data?today=${day}`).then(setHealth, () => setHealth(null));
    api<DowntimeData>('/downtime').then(setDowntime, () => setDowntime(null));
  }, [today]);

  if (!today || !bp) return null;

  async function run(request: () => Promise<void>) {
    try {
      await request();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'That did not save');
    }
  }
  const gained = (n: number) => n && setXp((x) => (x ?? 0) + n);
  const value = (h: Habit) => days.find((d) => d.habitId === h.id && d.date === today)?.value ?? 0;

  const setDay = (h: Habit, v: number, stepsDone: boolean[] | null = null) => {
    const was = [value(h), days.find((d) => d.habitId === h.id && d.date === today)?.stepsDone ?? null] as const;
    record(`${h.name} today`, () => writeDay(h, was[0], was[1]), () => writeDay(h, v, stepsDone));
    return writeDay(h, v, stepsDone);
  };
  const writeDay = (h: Habit, v: number, stepsDone: boolean[] | null) => run(async () => {
    const res = await api<{ xp: number }>(`/habits/${h.id}/days/${today}`, { method: 'PUT', body: { value: v, stepsDone, today } });
    setDays((ds) => [...ds.filter((d) => !(d.habitId === h.id && d.date === today)), { habitId: h.id, date: today, value: v, stepsDone }]);
    gained(res.xp);
    if (res.xp) setNotice(`${h.name} · +${res.xp} XP`);
  });

  const home: Home = {
    today, tasks, projects, habits, days, rest: new Set(habitsData?.restDays ?? []), habitsLoaded: !!habitsData, prefs, xp, weekPriorities, events, money, wishAlerts, health, downtime, value,
    complete: (task) => run(async () => {
      const res = await api<{ task: Task; xp: number; next: Task | null }>(`/tasks/${task.id}/complete`, { method: 'POST', body: { today } });
      setTasks((ts) => [...ts.map((t) => (t.id === task.id ? res.task : t)), ...(res.next ? [res.next] : [])]);
      gained(res.xp);
      setNotice(res.xp ? `Done: ${task.title} · +${res.xp} XP` : `Done: ${task.title}`);
    }),
    toggleHabit: (h) => {
      const done = isDone(h, value(h));
      return setDay(h, done ? 0 : habitTarget(h), h.kind === 'steps' ? h.steps!.map(() => !done) : null);
    },
    setAmount: (h, v) => setDay(h, Math.max(0, Math.round(v * 100) / 100)),
    setBottle: (ml) => run(async () => setPrefs(await api<Preferences>('/preferences', { method: 'PUT', body: { waterBottleMl: ml } }))),
    linkWater: (habitId) => run(async () => setPrefs(await api<Preferences>('/preferences', { method: 'PUT', body: { waterHabitId: habitId } }))),
    createWater: () => run(async () => {
      const body = { id: crypto.randomUUID(), name: 'Water', kind: 'amount', target: 2, unit: 'bottles', step: 1, schedule: 'daily', startDate: today, color: 'sky', attribute: 'vitality' };
      const habit = await api<Habit>('/habits', { method: 'POST', body });
      setHabits((hs) => [...hs, habit]);
      setPrefs(await api<Preferences>('/preferences', { method: 'PUT', body: { waterHabitId: habit.id } }));
    }),
    moveEvent: (id, start, end) => run(async () => {
      const ev = events?.find((e) => e.id === id);
      if (!ev) return;
      const body = { startTime: toTime(start), endTime: toTime(end % (24 * 60)), endDate: end >= 24 * 60 ? addDays(today, 1) : null };
      const before = { startTime: ev.startTime, endTime: ev.endTime, endDate: ev.endDate };
      const save = async (b: typeof body | typeof before) => {
        const row = await api<CalendarEvent>(`/calendar/events/${id}`, { method: 'PATCH', body: b });
        setEvents((es) => es && es.map((e) => (e.id === id ? row : e)));
      };
      await save(body);
      record(`Move ${ev.title}`, () => save(before), () => save(body));
    }),
    moveTask: (id, start, length) => run(async () => {
      const t = tasks.find((x) => x.id === id);
      if (!t) return;
      const body = { dueTime: toTime(Math.min(start, 24 * 60 - 15)), estimateMinutes: Math.max(15, length) };
      const before = { dueTime: t.dueTime, estimateMinutes: t.estimateMinutes };
      const save = async (b: typeof body | typeof before) => {
        const row = await api<Task>(`/tasks/${id}`, { method: 'PATCH', body: b });
        setTasks((ts) => ts.map((x) => (x.id === id ? row : x)));
      };
      await save(body);
      record(`Move ${t.title}`, () => save(before), () => save(body));
    }),
    renameEvent: (id, title) => run(async () => {
      const row = await api<CalendarEvent>(`/calendar/events/${id}`, { method: 'PATCH', body: { title } });
      setEvents((es) => es && es.map((e) => (e.id === id ? row : e)));
    }),
    goals,
    saveGoal: (area, title, target) => run(async () => {
      const row = await api<YearGoal>(`/year-goals/${goalYear(today)}/${area}`, { method: 'PUT', body: { title, target } });
      setGoals((g) => g && { ...g, goals: [...g.goals.filter((x) => x.area !== area), row] });
    }),
    addEvent: async (start) => {
      try {
        const row = await api<CalendarEvent>('/calendar/events', { method: 'POST', body: { id: crypto.randomUUID(), title: 'New event', date: today, startTime: toTime(start), endTime: toTime(start + 60) } });
        setEvents((es) => [...(es ?? []), row]);
        return row.id;
      } catch (e) {
        setNotice(e instanceof Error ? e.message : 'That did not save');
        return null;
      }
    },
    rename: (task, title) => run(async () => {
      const row = await api<Task>(`/tasks/${task.id}`, { method: 'PATCH', body: { title } });
      setTasks((ts) => ts.map((t) => (t.id === row.id ? row : t)));
    }),
    addTask: (text) => run(async () => {
      const p = parseQuickAdd(text, today);
      const row = await api<Task>('/tasks', { method: 'POST', body: { id: crypto.randomUUID(), title: p.title || text, dueDate: p.dueDate ?? today, dueTime: p.dueTime ?? null, priority: p.priority ?? 'normal' } });
      setTasks((ts) => [...ts, row]);
    }),
  };
  const slipped = tasks.filter((t) => isOpen(t) && t.dueDate && t.dueDate < today);
  const bringToToday = () => run(async () => {
    const rows = await Promise.all(slipped.map((t) => api<Task>(`/tasks/${t.id}`, { method: 'PATCH', body: { dueDate: today } })));
    setTasks((ts) => ts.map((t) => rows.find((r) => r.id === t.id) ?? t));
    setNotice(`Moved ${rows.length} to today`);
  });

  if (customize && BREAKPOINTS.includes(customize)) {
    return (
      <Customize bp={customize} layouts={layouts} notice={notice} setNotice={setNotice}
        onSwitch={(b) => router.replace(`/?customize=${b}`)} onSaved={setLayouts} onExit={() => router.replace('/')} />
    );
  }

  return (
    <div className="page home">
      <header className="home-head">
        <div style={{ flex: 1, minWidth: 240 }}>
          <span className="sub">{new Date(`${today}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</span>
          <h1>{greeting(new Date().getHours())}</h1>
        </div>
        {slipped.length > 0 && (
          <div className="slipped"><span>{slipped.length} {slipped.length === 1 ? 'task' : 'tasks'} left from earlier days</span><button className="btn p sm" onClick={() => void bringToToday()}>Bring to today</button></div>
        )}
        <Link href={`/?customize=${bp}`} className="btn g sm"><LayoutGrid size={14} /> Customize</Link>
      </header>
      <WidgetGrid layout={layouts[bp].layout} bp={bp} render={(id) => { const View = WIDGET_VIEWS[id]; return View ? <View home={home} /> : null; }} />
      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}

export function WidgetGrid({ layout, bp, render }: { layout: HomeLayout; bp: Breakpoint; render: (id: string) => React.ReactNode }) {
  return (
    <div className="widgets" style={{ gridTemplateColumns: `repeat(${GRID_COLUMNS[bp]}, minmax(0, 1fr))` }}>
      {layout.items.filter((i) => !i.hidden).map((i) => {
        const content = render(i.id);
        return content && <div key={i.id} data-widget={i.id} style={{ gridColumn: `span ${spanAt(i.span, bp)}`, minWidth: 0 }}>{content}</div>;
      })}
    </div>
  );
}
