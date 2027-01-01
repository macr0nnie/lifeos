'use client';
import { Fragment, useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { LayoutGrid } from 'lucide-react';
import {
  addDays, BREAKPOINTS, breakpointFor, clock, dayCheckins, goalYear, greeting, toTime, habitTarget, isDone, isOpen, laptopSpan, LEVEL_XP, monthRange, parseEvent, parseQuickAdd, rowSpans, slotTimes, trainingLabel, weekday, widgetOf,
  type Breakpoint, type Habit, type HomeLayout, type Preferences, type Project, type Task, type TaskPatch, type EventPatch, type WeeklyReset, type CalendarEvent, type Envelope, type Transaction, type IsoDate, type Metric, type MoodCheckin, type Workout, type WishAlert, type XpTotals, type WishItem, type SavingsGoal, type YearGoal, type Milestone, type ContentPiece,
} from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { saver } from '@/lib/save';
import { created, record, removeLater } from '@/lib/undo';
import { projectFor, unfinish } from '@/lib/tasks';
import type { HabitsData } from './habits/HabitsApp';
import { Customize } from './Customize';
import { WidgetGuard } from './WidgetGuard';
import { viewOf, type Home } from './Widgets';
import { Ring } from './Ring';
import type { GoalsData } from './Goals';
import { Roll } from '@/components/Roll';
import { Skeleton } from '@/components/Skeleton';
import { flyTo } from '@/lib/motion';
import type { DowntimeData } from './downtime/media';
import { useToday } from '@/lib/today';
import { KeysOff } from '@/components/Keys';
import { Toast, type Notice } from '@/components/Toast';

export interface SavedLayout { layout: HomeLayout; version: number }
export interface HealthData { workouts: Workout[]; moods: MoodCheckin[]; metrics: Metric[] }
export type Layouts = Record<Breakpoint, SavedLayout>;

const onResize = (cb: () => void) => {
  window.addEventListener('resize', cb);
  return () => window.removeEventListener('resize', cb);
};

const loadXp = () => {
  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  return api<XpTotals>(`/xp?since=${encodeURIComponent(midnight.toISOString())}`).catch(() => null);
};

interface Props { initialTasks: Task[]; projects: Project[]; habitsData: HabitsData | null; initialLayouts: Layouts; initialPrefs: Preferences }

export function HomeApp({ initialTasks, projects: initialProjects, habitsData, initialLayouts, initialPrefs }: Props) {
  const today = useToday();
  const bp = useSyncExternalStore(onResize, () => breakpointFor(window.innerWidth), () => null);
  const customize = useSearchParams().get('customize') as Breakpoint | null;
  const router = useRouter();
  const [tasks, setTasks] = useState(initialTasks);
  const [projects, setProjects] = useState(initialProjects);
  const [habits, setHabits] = useState(() => (habitsData?.habits ?? []).filter((h) => !h.archivedAt));
  const [days, setDays] = useState(habitsData?.days ?? []);
  const [prefs, setPrefs] = useState(initialPrefs);
  const [layouts, setLayouts] = useState(initialLayouts);
  const [xp, setXp] = useState<XpTotals | null>(null);
  const [weekPriorities, setWeekPriorities] = useState<string[] | null>(null);
  const [events, setEvents] = useState<CalendarEvent[] | null>(null);
  const [money, setMoney] = useState<{ envelopes: Envelope[]; transactions: Transaction[]; wish: WishItem[] } | null>(null);
  const [wishAlerts, setWishAlerts] = useState<WishAlert[]>([]);
  const [downtime, setDowntime] = useState<DowntimeData | null>(null);
  const [health, setHealth] = useState<HealthData | null>(null);
  const [goals, setGoals] = useState<GoalsData | null>(null);
  const [pickedDay, setPickedDay] = useState<IsoDate | null>(null);
  const [notice, setNotice] = useState<Notice>('');
  const xpChip = useRef<HTMLDivElement>(null);
  const lastPress = useRef({ x: 0, y: 0 });
  const saving = useRef<Promise<unknown>>(Promise.resolve());

  // Where you last pressed, so the XP you earn can fly from there.
  useEffect(() => {
    const press = (e: Event) => {
      const at = e.target instanceof Element ? e.target.getBoundingClientRect() : null;
      lastPress.current = e instanceof PointerEvent ? { x: e.clientX, y: e.clientY } : at ? { x: at.x + at.width / 2, y: at.y + at.height / 2 } : lastPress.current;
    };
    const kinds = ['pointerdown', 'keydown'];
    kinds.forEach((k) => window.addEventListener(k, press, true));
    return () => kinds.forEach((k) => window.removeEventListener(k, press, true));
  }, []);

  // Reloads when the day changes, so XP and the week's lists follow the new date.
  useEffect(() => {
    if (!today) return;
    void loadXp().then(setXp);
    const day = today;
    api<WeeklyReset>(`/resets/${addDays(day, -weekday(day))}`).then((r) => setWeekPriorities(r.priorities), () => setWeekPriorities(null));
    api<{ events: CalendarEvent[] }>(`/calendar/events?from=${addDays(monthRange(day).first, -6)}&to=${addDays(day, 366)}`).then((r) => setEvents(r.events), () => setEvents(null));
    const money = api<{ envelopes: Envelope[]; transactions: Transaction[]; wish: WishItem[]; goals: SavingsGoal[] }>(`/money?today=${day}`);
    money.then(setMoney, () => setMoney(null));
    // The 2027 goals count progress from Money, Learning, Projects and Content.
    Promise.all([
      api<YearGoal[]>(`/year-goals?year=${goalYear(day)}`),
      money,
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
    api<HealthData>(`/health-data?today=${day}`).then(setHealth, () => setHealth(null));
    api<DowntimeData>('/downtime').then(setDowntime, () => setDowntime(null));
  }, [today]);

  if (!today || !bp) return <Skeleton />;

  const run = saver(setNotice);
  const gained = (n: number) => {
    if (!n) return;
    flyTo(lastPress.current, xpChip.current, 'var(--yellow)');
    void loadXp().then(setXp);
  };
  const dayRow = (h: Habit, date: IsoDate) => days.find((d) => d.habitId === h.id && d.date === date);
  const value = (h: Habit, date = today) => dayRow(h, date)?.value ?? 0;

  const setDay = (h: Habit, date: IsoDate, v: number, stepsDone: boolean[] | null = null, say: string | false = false) => {
    const was = [value(h, date), dayRow(h, date)?.stepsDone ?? null] as const;
    record(`${h.name}${date === today ? ' today' : ''}`, () => writeDay(h, date, ...was), () => writeDay(h, date, v, stepsDone), { id: say ? h.id : undefined, say });
    return writeDay(h, date, v, stepsDone);
  };
  // Shown at once, so quick taps add up; saved one after another, so the last tap is the one that stays.
  const writeDay = (h: Habit, date: IsoDate, v: number, stepsDone: boolean[] | null) => {
    const show = (value: number, steps: boolean[] | null) => setDays((ds) => [...ds.filter((d) => !(d.habitId === h.id && d.date === date)), { habitId: h.id, date, value, stepsDone: steps }]);
    const was = [value(h, date), dayRow(h, date)?.stepsDone ?? null] as const;
    show(v, stepsDone);
    const save = saving.current.then(async () => {
      const saved = await run(async () => {
        const res = await api<{ xp: number }>(`/habits/${h.id}/days/${date}`, { method: 'PUT', body: { value: v, stepsDone, today } });
        gained(res.xp);
        if (res.xp) setNotice(`${h.name} · +${res.xp} XP`);
      });
      if (!saved) show(...was);
    });
    saving.current = save;
    return save;
  };
  const patchHealth = (f: (h: HealthData) => Partial<HealthData>) => setHealth((h) => h && { ...h, ...f(h) });
  const moodInList = (m: MoodCheckin) => [
    () => patchHealth((h) => ({ moods: h.moods.filter((x) => x.id !== m.id) })), () => patchHealth((h) => ({ moods: [...h.moods.filter((x) => x.id !== m.id), m] })), () => api(`/health-data/moods/${m.id}`, { method: 'DELETE' }),
  ] as const;
  // Gym sessions tick the habits that follow them on the server, so those are read again.
  const loadHabits = async () => {
    const fresh = await api<HabitsData>(`/habits?today=${today}`);
    setHabits(fresh.habits.filter((h) => !h.archivedAt));
    setDays(fresh.days);
  };
  const followGym = async (w: Workout) => { if (w.kind === 'gym') await loadHabits(); };
  const workoutInList = (w: Workout) => [
    () => patchHealth((h) => ({ workouts: h.workouts.filter((x) => x.id !== w.id) })), () => patchHealth((h) => ({ workouts: [...h.workouts.filter((x) => x.id !== w.id), w] })),
    async () => { await api(`/health-data/workouts/${w.id}`, { method: 'DELETE' }); await followGym(w).catch(() => undefined); },
  ] as const;

  const putTask = (row: Task) => setTasks((ts) => ts.map((t) => (t.id === row.id ? row : t)));
  const old = <T extends object>(item: T, patch: object) => Object.fromEntries(Object.keys(patch).map((k) => [k, item[k as keyof T] ?? null]));
  const editTask = (t: Task, patch: TaskPatch, verb = 'Edit') => run(async () => {
    const save = async (body: object) => putTask(await api<Task>(`/tasks/${t.id}`, { method: 'PATCH', body }));
    await save(patch);
    record(`${verb} ${t.title}`, () => save(old(t, patch)), () => save(patch), { id: t.id });
  });
  const editEvent = (ev: CalendarEvent, patch: EventPatch, verb = 'Edit') => run(async () => {
    const save = async (body: object) => {
      const row = await api<CalendarEvent>(`/calendar/events/${ev.id}`, { method: 'PATCH', body });
      setEvents((es) => es && es.map((e) => (e.id === ev.id ? row : e)));
    };
    await save(patch);
    record(`${verb} ${ev.title}`, () => save(old(ev, patch)), () => save(patch), { id: ev.id });
  });
  // Hide, restore and delete on the server, for lib/undo.
  const taskInList = (t: Task) => [
    () => setTasks((ts) => ts.filter((x) => x.id !== t.id)), () => setTasks((ts) => [...ts.filter((x) => x.id !== t.id), t]), () => api(`/tasks/${t.id}`, { method: 'DELETE' }),
  ] as const;
  const eventInList = (e: CalendarEvent) => [
    () => setEvents((es) => es && es.filter((x) => x.id !== e.id)), () => setEvents((es) => [...(es ?? []).filter((x) => x.id !== e.id), e]), () => api(`/calendar/events/${e.id}`, { method: 'DELETE' }),
  ] as const;
  const finish = async (task: Task) => {
    const res = await api<{ task: Task; xp: number; next: Task | null }>(`/tasks/${task.id}/complete`, { method: 'POST', body: { today } });
    setTasks((ts) => [...ts.map((t) => (t.id === task.id ? res.task : t)), ...(res.next ? [res.next] : [])]);
    gained(res.xp);
    return res;
  };

  const slipped = tasks.filter((t) => isOpen(t) && t.dueDate && t.dueDate < today);
  const home: Home = {
    today, say: setNotice, head: null, picked: pickedDay ?? today, pick: setPickedDay, tasks, projects, habits, days, rest: new Set(habitsData?.restDays ?? []), habitsLoaded: !!habitsData, prefs, xp, weekPriorities, events, money, wishAlerts, health, downtime, value,
    complete: (task) => run(async () => {
      const { next: repeat, xp: won } = await finish(task);
      let next = repeat;
      record(`Finish ${task.title}`, async () => {
        const row = await unfinish(task, next);
        setTasks((ts) => ts.filter((t) => t.id !== next?.id).map((t) => (t.id === row.id ? row : t)));
      }, async () => { next = (await finish(task)).next; }, { id: task.id, say: won ? `Done: ${task.title} · +${won} XP` : undefined });
    }),
    toggleHabit: (h, date = today) => {
      const done = isDone(h, value(h, date));
      return setDay(h, date, done ? 0 : habitTarget(h), h.kind === 'steps' ? h.steps!.map(() => !done) : null);
    },
    setAmount: (h, v) => {
      const next = Math.max(0, Math.round(v * 100) / 100);
      return setDay(h, today, next, null, `${h.name}: ${next} of ${h.target} ${h.unit}`);
    },
    toggleStep: (h, index) => {
      const steps = h.steps!.map((_, i) => (dayRow(h, today)?.stepsDone?.[i] ?? false) !== (i === index));
      return setDay(h, today, steps.filter(Boolean).length, steps);
    },
    addMood: (energy, pleasant) => run(async () => {
      const now = new Date();
      const row = await api<MoodCheckin>('/health-data/moods', { method: 'POST', body: { id: crypto.randomUUID(), at: now.toISOString(), date: today, hour: now.getHours(), energy, pleasant, tags: [] } });
      patchHealth((h) => ({ moods: [...h.moods, row] }));
      created('mood check-in', row.id, ...moodInList(row));
    }),
    setNight: (wake, minutes) => {
      const at = (kind: Metric['kind']) => health?.metrics.find((m) => m.kind === kind && m.date === today)?.value ?? null;
      const write = (values: [Metric['kind'], number | null][]) => run(async () => {
        await Promise.all(values.map(([kind, value]) => api(`/health-data/metrics/${today}/${kind}`, { method: 'PUT', body: { value } })));
        const kinds = values.map(([kind]) => kind);
        patchHealth((h) => ({ metrics: [...h.metrics.filter((m) => m.date !== today || !kinds.includes(m.kind)), ...values.flatMap(([kind, value]) => (value === null ? [] : [{ date: today, kind, value }]))] }));
      });
      const [was, next] = [[['sleep_minutes', at('sleep_minutes')], ['wake_minutes', at('wake_minutes')]], [['sleep_minutes', minutes], ['wake_minutes', wake]]] as [Metric['kind'], number | null][][];
      const saved = write(next!);
      record('last night', () => write(was!), () => write(next!), { say: 'Saved last night', saved });
      return saved;
    },
    logWorkout: (kind) => run(async () => {
      const row = await api<Workout>('/health-data/workouts', { method: 'POST', body: { id: crypto.randomUUID(), date: today, kind, focus: null, note: null } });
      patchHealth((h) => ({ workouts: [...h.workouts, row] }));
      created(trainingLabel(row), row.id, ...workoutInList(row));
      flyTo(lastPress.current, xpChip.current, 'var(--yellow)');
      await Promise.all([loadXp().then(setXp), followGym(row)]);
    }),
    removeWorkout: (w) => removeLater(trainingLabel(w), ...workoutInList(w), w.id),
    setCheckin: (category, date, done) => run(async () => {
      const day = await api<{ workouts: Workout[] }>(`/health-data/checkins/${date}/${category}`, { method: 'PUT', body: { done } });
      patchHealth((h) => { const was = dayCheckins(h.workouts, date).rows; return { workouts: [...h.workouts.filter((w) => !was.includes(w)), ...day.workouts] }; });
      await Promise.all([loadXp().then(setXp), loadHabits()]);
    }),
    loadHealth: () => run(async () => setHealth(await api<HealthData>(`/health-data?today=${today}`))),
    setBottle: (ml) => run(async () => setPrefs(await api<Preferences>('/preferences', { method: 'PUT', body: { waterBottleMl: ml } }))),
    linkWater: (habitId) => run(async () => setPrefs(await api<Preferences>('/preferences', { method: 'PUT', body: { waterHabitId: habitId } }))),
    createWater: () => run(async () => {
      const body = { id: crypto.randomUUID(), name: 'Water', kind: 'amount', target: 2, unit: 'bottles', step: 1, schedule: 'daily', startDate: today, color: 'sky', attribute: 'vitality' };
      const habit = await api<Habit>('/habits', { method: 'POST', body });
      setHabits((hs) => [...hs, habit]);
      setPrefs(await api<Preferences>('/preferences', { method: 'PUT', body: { waterHabitId: habit.id } }));
    }),
    moveEvent: (e, start, end) => editEvent(e, { startTime: toTime(start), endTime: toTime(end % (24 * 60)), endDate: end >= 24 * 60 ? addDays(today, 1) : null }, 'Move'),
    editEvent,
    editTask,
    removeEvent: (e) => removeLater(e.title, ...eventInList(e), e.id),
    removeTask: (t) => removeLater(t.title, ...taskInList(t), t.id),
    goals,
    saveGoal: (area, title, target) => run(async () => {
      const row = await api<YearGoal>(`/year-goals/${goalYear(today)}/${area}`, { method: 'PUT', body: { title, target } });
      setGoals((g) => g && { ...g, goals: [...g.goals.filter((x) => x.area !== area), row] });
    }),
    removeGoal: (goal) => removeLater(goal.title,
      () => setGoals((g) => g && { ...g, goals: g.goals.filter((x) => x.area !== goal.area) }),
      () => setGoals((g) => g && { ...g, goals: [...g.goals.filter((x) => x.area !== goal.area), goal] }),
      () => api(`/year-goals/${goal.year}/${goal.area}`, { method: 'DELETE' })),
    addEvent: (text, start, end) => run(async () => {
      const { title, ...slot } = parseEvent(text, today, { date: today, start, end });
      if (!title) return setNotice('Give the event a name too, like “Dentist fri 3pm”');
      const row = await api<CalendarEvent>('/calendar/events', { method: 'POST', body: { id: crypto.randomUUID(), title, ...slotTimes(slot) } });
      setEvents((es) => [...(es ?? []), row]);
      created(row.title, row.id, ...eventInList(row));
      if (row.date !== today || !row.startTime) setNotice(`${row.title} · ${new Date(`${row.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}${row.startTime ? ` · ${clock(row.startTime)}` : ' · all day'}`);
    }),
    addTask: (text, day = today) => run(async () => {
      const p = parseQuickAdd(text, today);
      const project = p.project ? await projectFor(p.project, projects) : null;
      if (project) setProjects((ps) => (ps.some((x) => x.id === project.id) ? ps : [...ps, project]));
      const row = await api<Task>('/tasks', { method: 'POST', body: { id: crypto.randomUUID(), title: p.title || text, dueDate: p.dueDate ?? day, dueTime: p.dueTime ?? null, priority: p.priority ?? 'normal', projectId: project?.id ?? null, repeatEvery: p.repeat?.every ?? null, repeatUnit: p.repeat?.unit ?? null } });
      setTasks((ts) => [...ts, row]);
      created(row.title, row.id, ...taskInList(row));
    }),
  };
  const bringToToday = () => run(async () => {
    const setDates = (date: (t: Task) => string | null) => Promise.all(slipped.map(async (t) => putTask(await api<Task>(`/tasks/${t.id}`, { method: 'PATCH', body: { dueDate: date(t) } }))));
    await setDates(() => today);
    record(`Move ${slipped.length} to today`, () => setDates((t) => t.dueDate), () => setDates(() => today));
  });

  if (customize && BREAKPOINTS.includes(customize)) {
    return (
      <Customize home={home} bp={customize} layouts={layouts} notice={notice} setNotice={setNotice}
        onSwitch={(b) => router.replace(`/?customize=${b}`)} onSaved={setLayouts} onExit={() => router.replace('/')} />
    );
  }

  const head = (
    <header className="home-head">
      <div>
        <h1>{greeting(new Date().getHours())}</h1>
        <span>{new Date(`${today}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</span>
      </div>
      {slipped.length > 0 && (
        <div className="slipped"><span>{slipped.length} {slipped.length === 1 ? 'task' : 'tasks'} left from earlier days</span><button className="btn p" onClick={() => void bringToToday()}>Bring to today</button></div>
      )}
      {/* Its room is kept while it loads, so the page below doesn't jump. */}
      <div className="xp-chip" ref={xpChip} title={`The ring fills at ${LEVEL_XP} XP`} style={xp ? undefined : { visibility: 'hidden' }}>
        <Ring part={Math.min(1, (xp?.today ?? 0) / LEVEL_XP)} color="var(--yellow)" size={34} />
        <span><Roll value={xp?.today ?? 0} /> XP today</span>
      </div>
      <Link href={`/?customize=${bp}`} className="btn g" aria-label="Customize" title="Customize"><LayoutGrid size={16} /></Link>
    </header>
  );
  const { layout } = layouts[bp];
  const shown = layout.items.filter((i) => !i.hidden);
  const planFirst = !!shown[0] && widgetOf(shown[0].id)?.id === 'plan';
  return (
    <div className="page home">
      {!planFirst && head}
      <WidgetGrid layout={layout} render={(item) => {
        const View = viewOf(item);
        if (!View) return null;
        const widget = widgetOf(item.id);
        const copy = shown.find((i) => widgetOf(i.id) === widget) !== item;
        const props = planFirst && item === shown[0] ? { ...home, head } : home;
        return <OpenOnClick><KeysOff value={copy}><WidgetGuard>{widget && TAPPED.has(widget.id) ? <View home={props} /> : <Later View={View} home={props} />}</WidgetGuard></KeysOff></OpenOnClick>;
      }} />
      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}

// These answer a tap at once. The others are drawn after them, so a tick never waits for the whole page.
const TAPPED = new Set(['plan', 'habits', 'priorities', 'water', 'mood', 'sleep', 'training']);
function Later({ View, home }: { View: React.ComponentType<{ home: Home }>; home: Home }) {
  const later = useDeferredValue(home);
  return useMemo(() => <View home={later} />, [View, later]);
}

// A click on an empty part of a card follows the row's own link, else the card's. Buttons, fields and the timeline keep their own clicks.
function OpenOnClick({ children }: { children: React.ReactNode }) {
  const typing = useRef(false);
  return (
    <div className="w-open"
      // Clicking away from a field only finishes typing.
      onPointerDown={() => { typing.current = !!document.activeElement?.matches('input'); }}
      onClick={(e) => {
        const at = e.target as HTMLElement;
        if (typing.current || at.closest('a, button, input, label, form, .plan-scroll, .water-settings, .picks, .home-head, .night, dialog') || getSelection()?.toString()) return;
        const link = at.closest('.w-row')?.querySelector('a') ?? e.currentTarget.querySelector<HTMLAnchorElement>('.w-head a');
        link?.click();
      }}>
      {children}
    </div>
  );
}

/** The empty places while customizing. `room` is the number of columns the board is drawn with. */
interface Slots { room: 'two' | 'laptop' | 'wide'; draw: (after: string, columns: number) => React.ReactNode }

// A row of widgets is one sheet, divided by thin gaps. Every width shares one page: the CSS picks the columns by the room there is.
export function WidgetGrid({ layout, render, slots }: { layout: HomeLayout; render: (item: HomeLayout['items'][number]) => React.ReactNode; slots?: Slots }) {
  const shown = layout.items.filter((i) => !i.hidden).flatMap((i) => { const content = render(i); return content ? [{ ...i, content }] : []; });
  const spans = shown.map((i) => i.span);
  const small = shown.some((i) => i.style === 'small'); // two in a row on a phone
  // A slot is as wide as the narrowest widget there.
  const wide = { two: rowSpans(spans, 2, slots && 1), laptop: rowSpans(spans.map(laptopSpan), 12, slots && 4), wide: rowSpans(spans, 12, slots && 3) };
  const sizes = { ...(small && { phone: rowSpans(shown.map((i) => (i.style === 'small' ? 1 : 12)), 2) }), ...wide };
  const place = (n: number) => Object.fromEntries(Object.entries(sizes).flatMap(([size, rows]) => {
    const { span, first, last } = rows[n]!;
    const [left, right] = [first, last].map((end) => (end ? 'var(--round)' : '0'));
    return [[`--${size}`, span], [`--${size}-round`, `${left} ${right} ${right} ${left}`]];
  })) as React.CSSProperties;
  return (
    <div className="widgets-room">
      <div className="widgets" data-small={small || undefined}>
        {shown.map((i, n) => {
          const gap = slots ? wide[slots.room][n]!.gap : 0;
          return (
            <Fragment key={i.id}>
              <div data-widget={i.id} style={place(n)}>{i.content}</div>
              {gap > 0 && <div className="slot-cell" style={{ '--two': 1, '--laptop': gap, '--wide': gap } as React.CSSProperties}>{slots!.draw(i.id, gap)}</div>}
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}
