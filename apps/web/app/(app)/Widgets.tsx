'use client';
import Link from 'next/link';
import { CalendarClock, Gift, Popcorn, Wallet } from 'lucide-react';
import {
  addDays, clock, formatMoney, monthRange, isOpen, toMinutes,
  type CalendarEvent, type EventPatch, type TaskPatch, type Envelope, type WishAlert, type XpTotals, type WishItem, type Habit, type Transaction, type IsoDate, type GoalArea, type Preferences, type Project, type Task, type Workout, type YearGoal,
} from '@lifeos/shared';
import { CardHead } from '@/components/CardHead';
import type { HabitsData } from './habits/HabitsApp';
import type { HealthData } from './HomeApp';
import { KIND_LABEL, progressText, type DowntimeData } from './downtime/media';
import { Water } from './Flask';
import { Countdowns } from './Countdowns';
import { Goals, type GoalsData } from './Goals';
import { Habits } from './HabitGraph';
import { MiniCalendar } from './MiniCalendar';
import { Mood } from './Mood';
import { Rem, Screen, Stages } from './Nights';
import { Plan } from './Plan';
import { Sleep } from './Sleep';
import { Todo } from './Todo';
import { TrainingRings } from './TrainingRings';
import { Week } from './Week';
import { Xp } from './Xp';

export interface Home {
  today: IsoDate;
  /** On a phone the daily cards are small. */
  phone: boolean;
  /** The greeting, shown inside the plan when that comes first. */
  head: React.ReactNode;
  /** The day picked in the sleep and screen time charts. */
  picked: IsoDate;
  pick: (d: IsoDate) => void;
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
  complete: (t: Task) => Promise<unknown>;
  toggleHabit: (h: Habit, date?: IsoDate) => Promise<unknown>;
  toggleStep: (h: Habit, index: number) => Promise<unknown>;
  setAmount: (h: Habit, value: number) => Promise<unknown>;
  addMood: (energy: number, pleasant: number) => Promise<unknown>;
  /** Last night: the minute of the day you woke up, and how long you slept. */
  setNight: (wake: number, minutes: number) => Promise<unknown>;
  logWorkout: (kind: Workout['kind']) => Promise<unknown>;
  removeWorkout: (w: Workout) => void;
  linkWater: (habitId: string | null) => Promise<unknown>;
  createWater: () => Promise<unknown>;
  setBottle: (ml: number) => Promise<unknown>;
  addTask: (text: string, day?: IsoDate) => Promise<boolean>;
  moveEvent: (e: CalendarEvent, start: number, end: number) => Promise<unknown>;
  editEvent: (e: CalendarEvent, patch: EventPatch) => Promise<unknown>;
  editTask: (t: Task, patch: TaskPatch, verb?: string) => Promise<unknown>;
  removeEvent: (e: CalendarEvent) => void;
  removeTask: (t: Task) => void;
  addEvent: (title: string, start: number, end: number) => Promise<unknown>;
  goals: GoalsData | null;
  saveGoal: (area: GoalArea, title: string, target: number | null) => Promise<unknown>;
  removeGoal: (goal: YearGoal) => void;
}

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

const SPENT_COLORS = ['red', 'blue', 'mauve', 'green'];

function Budget({ home }: { home: Home }) {
  const m = home.money;
  const { first, last } = monthRange(home.today);
  const spend = (m?.transactions ?? []).filter((t) => t.amountCents > 0 && t.date >= first && t.date <= last);
  const budget = (m?.envelopes ?? []).reduce((s, e) => s + e.limitCents, 0);
  const spent = spend.reduce((s, t) => s + t.amountCents, 0);
  const parts = (m?.envelopes ?? []).map((e) => ({ name: e.name, cents: spend.filter((t) => t.envelopeId === e.id).reduce((a, t) => a + t.amountCents, 0) })).filter((p) => p.cents > 0).sort((a, b) => b.cents - a.cents);
  const shown = parts.slice(0, 3);
  const rest = spent - shown.reduce((sum, p) => sum + p.cents, 0);
  const all = [...shown, ...(rest > 0 ? [{ name: 'Other', cents: rest }] : [])];
  return (
    <section className="card widget" aria-labelledby="h-budget">
      <CardHead id="h-budget" icon={Wallet} color="red" title="Budget" note={new Date(`${home.today}T12:00:00`).toLocaleDateString(undefined, { month: 'long' })}><Link href="/money">Money →</Link></CardHead>
      {m && budget > 0 && (
        <>
          <div className="big-line"><b>{formatMoney(Math.abs(budget - spent))}</b><span className="sub">{spent > budget ? 'over' : 'left of'} {formatMoney(budget)}</span></div>
          <span className="spent-bar" aria-hidden>{all.map((p, i) => <i key={p.name} style={{ width: `${(p.cents / Math.max(spent, budget)) * 100}%`, background: `var(--${SPENT_COLORS[i]})` }} />)}</span>
          <div className="facts">{all.map((p, i) => <span key={p.name} style={{ '--c': `var(--${SPENT_COLORS[i]})` } as React.CSSProperties}><i /><span className="cut">{p.name}</span><b className="m">{formatMoney(p.cents)}</b></span>)}{!all.length && <span>Nothing spent yet</span>}</div>
        </>
      )}
      {m && !budget && <div className="empty">No budget yet. <Link href="/money">Set up envelopes</Link></div>}
    </section>
  );
}

function WishListCard({ home }: { home: Home }) {
  const alertFor = (id: string) => home.wishAlerts.find((a) => a.itemId === id)?.message;
  const items = (home.money?.wish ?? []).filter((w) => w.status === 'wanted').sort((a, b) => Number(!!alertFor(b.id)) - Number(!!alertFor(a.id)));
  return (
    <section className="card widget" aria-labelledby="h-wish">
      <CardHead id="h-wish" icon={Gift} color="green" title="Wish list" note={items.length ? `${items.length} wanted` : ''}><Link href="/money">Money →</Link></CardHead>
      <div className="wishes">
        {items.slice(0, 3).map((w) => (
          <Link key={w.id} className="w-row" href={`/money?open=${w.id}`}>
            <span className="w-title">{w.title}{alertFor(w.id) ? <span className="sub wish-alert">{alertFor(w.id)!.replace(`${w.title}: `, '')}</span> : w.targetCents != null && <span className="sub">{w.priceCents != null && w.priceCents <= w.targetCents ? 'at your price' : `waiting for ${formatMoney(w.targetCents, w.currency)}`}</span>}</span>
            <b className="m">{w.priceCents != null ? formatMoney(w.priceCents, w.currency) : ''}</b>
          </Link>
        ))}
      </div>
      {home.money && !items.length && <div className="empty">Add something you want. <Link href="/money">Wish list</Link></div>}
    </section>
  );
}

const COVER_COLORS = ['mauve', 'peach', 'blue', 'red'];

function Reading({ home }: { home: Home }) {
  const books = home.downtime?.bookorbit?.books ?? [];
  const items = home.downtime?.items ?? [];
  const watching = items.filter((m) => m.status === 'current');
  const all = [
    ...watching.map((m) => ({ key: m.id, title: m.title, href: `/downtime?open=${m.id}`, cover: m.coverUrl, note: progressText(m) || KIND_LABEL[m.kind].toLowerCase(), part: m.total ? m.progress / m.total : null })),
    ...books.map((b) => ({ key: `b${b.bookId}`, title: b.title, href: '/downtime', cover: null, note: b.progress != null ? `${Math.round(b.progress)}%` : 'book', part: b.progress != null ? b.progress / 100 : null })),
  ];
  const next = items.filter((m) => m.status === 'planning').map((m) => ({ key: m.id, title: m.title, href: `/downtime?open=${m.id}`, cover: m.coverUrl, note: 'up next', part: null }));
  return (
    <section className="card widget" aria-labelledby="h-reading">
      <CardHead id="h-reading" icon={Popcorn} color="teal" title="Reading and watching" note={all.length ? `${all.length} on the go` : ''}><Link href="/downtime">Downtime →</Link></CardHead>
      <div className="covers">
        {[...all, ...next].slice(0, 4).map((x, i) => (
          <Link key={x.key} href={x.href} title={x.title} aria-label={`${x.title}, ${x.note}`}>
            {/* The title stays readable when there is no picture, or it can't load. */}
            <span className="cover" style={{ '--c': `var(--${COVER_COLORS[i]})` } as React.CSSProperties}><b>{x.title}</b>{x.cover && <img src={x.cover} alt="" referrerPolicy="no-referrer" loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}</span>
            {x.part !== null && <span className="goal-bar"><i style={{ width: `${Math.min(100, x.part * 100)}%` }} /></span>}
            <span className="sub">{x.note}</span>
          </Link>
        ))}
      </div>
      {home.downtime?.bookorbit?.status === 'error' && <span className="sub" style={{ fontSize: 12 }}>BookOrbit sync failed. <Link href="/settings/connections">Connections</Link></span>}
      {home.downtime && !all.length && !next.length && <div className="empty">Nothing on the go. <Link href="/downtime">Downtime</Link></div>}
    </section>
  );
}

export const WIDGET_VIEWS: Record<string, ((p: { home: Home }) => React.ReactNode) | undefined> = {
  plan: Plan, habits: Habits, priorities: Todo, water: Water, mood: Mood, sleep: Sleep, training: TrainingRings, calendar: MiniCalendar, countdowns: Countdowns, goals: Goals, week: Week, xp: Xp,
  stages: Stages, rem: Rem, screen: Screen, budget: Budget, wishList: WishListCard, reading: Reading, upcoming: Upcoming,
};
