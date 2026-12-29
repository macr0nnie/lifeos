'use client';
import Link from 'next/link';
import { CalendarClock, Gift, Hourglass, Popcorn, Wallet } from 'lucide-react';
import {
  addDays, clock, daysUntil, formatMoney, monthRange, isOpen, toMinutes,
  type CalendarEvent, type EventPatch, type TaskPatch, type Envelope, type WishAlert, type XpTotals, type WishItem, type Habit, type Transaction, type Training, type IsoDate, type GoalArea, type Preferences, type Project, type Task, type Workout, type YearGoal,
} from '@lifeos/shared';
import { CardHead } from '@/components/CardHead';
import type { HabitsData } from './habits/HabitsApp';
import type { HealthData } from './HomeApp';
import { KIND_LABEL, progressText, type DowntimeData } from './downtime/media';
import { Water } from './Flask';
import { GOAL_VIEWS, type GoalsData } from './Goals';
import { Habits } from './HabitGraph';
import { Mood } from './Mood';
import { Plan } from './Plan';
import { Sleep } from './Sleep';
import { Todo } from './Todo';
import { TrainingRings } from './TrainingRings';
import { Week } from './Week';
import { Xp } from './Xp';

export interface Home {
  today: IsoDate;
  tasks: Task[];
  projects: Project[];
  habits: Habit[];
  days: HabitsData['days'];
  rest: Set<IsoDate>;
  habitsLoaded: boolean;
  prefs: Preferences;
  xp: XpTotals | null;
  weekPriorities: string[] | null;
  events: CalendarEvent[] | null;
  money: { envelopes: Envelope[]; transactions: Transaction[]; wish: WishItem[] } | null;
  wishAlerts: WishAlert[];
  health: HealthData | null;
  downtime: DowntimeData | null;
  value: (h: Habit, date?: IsoDate) => number;
  complete: (t: Task) => Promise<void>;
  toggleHabit: (h: Habit, date?: IsoDate) => Promise<void>;
  toggleStep: (h: Habit, index: number) => Promise<void>;
  setAmount: (h: Habit, value: number) => Promise<void>;
  addMood: (energy: number, pleasant: number) => Promise<void>;
  /** Last night: the minute of the day you woke up, and how long you slept. */
  setNight: (wake: number, minutes: number) => Promise<void>;
  logWorkout: (t: Training) => Promise<void>;
  removeWorkout: (w: Workout) => void;
  linkWater: (habitId: string | null) => Promise<void>;
  createWater: () => Promise<void>;
  setBottle: (ml: number) => Promise<void>;
  addTask: (text: string) => Promise<boolean>;
  moveEvent: (e: CalendarEvent, start: number, end: number) => Promise<void>;
  editEvent: (e: CalendarEvent, patch: EventPatch) => Promise<void>;
  editTask: (t: Task, patch: TaskPatch, verb?: string) => Promise<void>;
  removeEvent: (e: CalendarEvent) => void;
  removeTask: (t: Task) => void;
  addEvent: (title: string, start: number, end: number) => Promise<void>;
  goals: GoalsData | null;
  saveGoal: (area: GoalArea, title: string, target: number | null) => Promise<void>;
  removeGoal: (goal: YearGoal) => void;
}

const SHOWN = 6;

// Events and task blocks in the next 24 hours.
function Upcoming({ home }: { home: Home }) {
  const now = new Date();
  const at = (d: IsoDate, time: string) => (d === home.today ? 0 : 1440) + toMinutes(time);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const tomorrow = addDays(home.today, 1);
  const soon = (d: IsoDate | null, time: string | null, end: string | null, endDay = d) => !!d && !!time && (d === home.today || d === tomorrow) && at(endDay!, end ?? time) > nowMin && at(d, time) < nowMin + 1440;
  const items = [
    ...(home.events ?? []).filter((e) => soon(e.date, e.startTime, e.endTime, e.endDate ?? e.date)).map((e) => ({ key: e.id, title: e.title, date: e.date, time: e.startTime!, task: false })),
    ...home.tasks.filter((t) => isOpen(t) && soon(t.dueDate, t.dueTime, null)).map((t) => ({ key: t.id, title: t.title, date: t.dueDate!, time: t.dueTime!, task: true })),
  ].sort((a, b) => at(a.date, a.time) - at(b.date, b.time)).slice(0, 5);
  return (
    <section className="card widget" aria-labelledby="h-upcoming">
      <CardHead id="h-upcoming" icon={CalendarClock} color="blue" title="Upcoming" note="next 24 hours"><Link href="/calendar">Calendar →</Link></CardHead>
      {items.map((i) => (
        <Link key={i.key} className="w-row" href={i.task ? `/tasks?open=${i.key}` : `/calendar?open=${i.key}&date=${i.date}`}>
          <span className="meta" style={{ width: 100 }}>{i.date === home.today ? clock(i.time) : `tmrw ${clock(i.time)}`}</span>
          <span className="w-title">{i.title}</span>
          {i.task && <span className="sub w-extra">task</span>}
        </Link>
      ))}
      {home.events && !items.length && <div className="empty">Nothing scheduled. <Link href="/calendar">Open Calendar</Link></div>}
    </section>
  );
}

function Countdowns({ home }: { home: Home }) {
  const list = (home.events ?? []).filter((e) => e.showCountdown && (e.endDate ?? e.date) >= home.today).slice(0, 5);
  return (
    <section className="card widget" aria-labelledby="h-countdowns">
      <CardHead id="h-countdowns" icon={Hourglass} color="yellow" title="Countdowns"><Link href="/calendar">Add</Link></CardHead>
      {list.map((e) => {
        const n = daysUntil(home.today, e.date);
        return (
          <Link key={e.id} className="w-row" href={`/calendar?open=${e.id}&date=${e.date}`}>
            <span className="m" style={{ fontSize: 22, fontWeight: 600, width: 48 }}>{Math.max(0, n)}</span>
            <span className="w-title">{e.title}<br /><span className="sub" style={{ fontSize: 12, fontWeight: 400 }}>{n <= 0 ? 'happening now' : n === 1 ? 'tomorrow' : `days · ${new Date(`${e.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}`}</span></span>
          </Link>
        );
      })}
      {home.events && !list.length && <div className="empty">Add a countdown: tick “Count down to it on Home” on any event. <Link href="/calendar">Calendar</Link></div>}
    </section>
  );
}

function Budget({ home }: { home: Home }) {
  const m = home.money;
  const { first, last } = monthRange(home.today);
  const spend = (m?.transactions ?? []).filter((t) => t.amountCents > 0 && t.date >= first && t.date <= last);
  const budget = (m?.envelopes ?? []).reduce((s, e) => s + e.limitCents, 0);
  const spent = spend.reduce((s, t) => s + t.amountCents, 0);
  const byEnv = (m?.envelopes ?? []).map((e) => ({ e, s: spend.filter((t) => t.envelopeId === e.id).reduce((a, t) => a + t.amountCents, 0) })).sort((a, b) => b.s - a.s);
  return (
    <section className="card widget" aria-labelledby="h-budget">
      <CardHead id="h-budget" icon={Wallet} color="red" title="Budget" note={new Date(`${home.today}T12:00:00`).toLocaleDateString(undefined, { month: 'long' })}><Link href="/money">Money →</Link></CardHead>
      {m && budget > 0 && (
        <>
          <div><span className="m" style={{ fontSize: 26, fontWeight: 600 }}>{formatMoney(budget - spent)}</span> <span className="sub">left of {formatMoney(budget)}</span></div>
          <span className="env-bar" style={{ display: 'block', height: 8, borderRadius: 4, background: 'var(--surface0)' }}><i style={{ display: 'block', height: '100%', borderRadius: 4, width: `${Math.min(100, (spent / budget) * 100)}%`, background: spent > budget ? 'var(--red)' : 'var(--green)' }} /></span>
          {byEnv[0]?.s ? <span className="sub" style={{ fontSize: 12.5 }}>Most on {byEnv[0].e.name}: {formatMoney(byEnv[0].s)} of {formatMoney(byEnv[0].e.limitCents)}</span> : null}
        </>
      )}
      {m && !budget && <div className="empty">No budget yet. <Link href="/money">Set up envelopes</Link></div>}
    </section>
  );
}

function WishListCard({ home }: { home: Home }) {
  const items = (home.money?.wish ?? []).filter((w) => w.status === 'wanted');
  return (
    <section className="card widget" aria-labelledby="h-wish">
      <CardHead id="h-wish" icon={Gift} color="green" title="Wish list" note={items.length ? `${items.length} wanted` : ''}><Link href="/money">Money →</Link></CardHead>
      {home.wishAlerts.slice(0, 1).map((a) => <Link key={a.id} className="w-row" href={`/money?open=${a.itemId}`} style={{ background: 'color-mix(in srgb, var(--yellow) 14%, transparent)', borderRadius: 6, padding: '4px 8px' }}><span className="w-title" style={{ whiteSpace: 'normal' }}>{a.message}</span></Link>)}
      {items.slice(0, 3).map((w) => (
        <Link key={w.id} className="w-row" href={`/money?open=${w.id}`}>
          <span className="w-title">{w.title}</span>
          {w.targetCents != null && <span className="sub w-extra">target {formatMoney(w.targetCents, w.currency)}</span>}
          <span className="meta">{w.priceCents != null ? formatMoney(w.priceCents, w.currency) : '–'}</span>
        </Link>
      ))}
      {home.money && !items.length && <div className="empty">Add something you want. <Link href="/money">Wish list</Link></div>}
    </section>
  );
}

function Reading({ home }: { home: Home }) {
  const books = home.downtime?.bookorbit?.books ?? [];
  const now = (home.downtime?.items ?? []).filter((m) => m.status === 'current');
  return (
    <section className="card widget" aria-labelledby="h-reading">
      <CardHead id="h-reading" icon={Popcorn} color="teal" title="Reading & watching" note={books.length + now.length ? `${books.length + now.length} on the go` : ''}><Link href="/downtime">Downtime →</Link></CardHead>
      {books.slice(0, 3).map((b) => (
        <Link key={b.bookId} className="w-row" href="/downtime"><span className="w-title">{b.title}</span><span className="sub w-extra">book</span><span className="meta">{b.progress != null ? `${Math.round(b.progress)}%` : ''}</span></Link>
      ))}
      {now.slice(0, SHOWN - Math.min(3, books.length)).map((m) => (
        <Link key={m.id} className="w-row" href={`/downtime?open=${m.id}`}><span className="w-title">{m.title}</span><span className="sub w-extra">{KIND_LABEL[m.kind].toLowerCase()}</span><span className="meta">{progressText(m)}</span></Link>
      ))}
      {home.downtime?.bookorbit?.status === 'error' && <span className="sub" style={{ fontSize: 12 }}>BookOrbit sync failed. <Link href="/settings/connections">Connections</Link></span>}
      {home.downtime && !books.length && !now.length && <div className="empty">Nothing on the go. <Link href="/downtime">Downtime</Link></div>}
    </section>
  );
}

export const WIDGET_VIEWS: Record<string, ((p: { home: Home }) => React.ReactNode) | undefined> = { ...GOAL_VIEWS, plan: Plan, week: Week, upcoming: Upcoming, countdowns: Countdowns, budget: Budget, mood: Mood, sleep: Sleep, training: TrainingRings, wishList: WishListCard, reading: Reading, priorities: Todo, habits: Habits, water: Water, xp: Xp };
