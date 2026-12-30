'use client';
import { useRef, useState } from 'react';
import Link from 'next/link';
import { InlineTitle } from '@/components/InlineTitle';
import { useProjectPicks } from '@/components/projectPicks';
import { useAppSettings } from '@/lib/app-settings';
import { reviewName } from '@/lib/nav';
import { sendDraft } from '@/lib/draft';
import { Keys } from '@/components/Keys';
import { Plan } from './Plan';
import { GOAL_VIEWS, type GoalsData } from './Goals';
import { Xp } from './Xp';
import { BedDouble, CalendarClock, Check, Droplet, Gift, Hourglass, Popcorn, Plus, Repeat, Settings2, Smile, SquareCheck, Target, Wallet, X } from 'lucide-react';
import {
  addDays, clock, daysUntil, formatDuration, formatMoney, habitTarget, monthRange, weekOf, isDone, isOpen, isScheduled, priorities, streak, toMinutes, type CalendarEvent, type EventPatch, type TaskPatch, type Envelope, type Metric, type MoodCheckin, type WishAlert, type XpTotals, type WishItem, type Habit, type Transaction, type IsoDate, type GoalArea, type Preferences, type Project, type Task,
} from '@lifeos/shared';
import type { HabitsData } from './habits/HabitsApp';
import { scheduleLabel } from './habits/Tiles';
import { doneOn } from './tasks/views';
import { KIND_LABEL, progressText, type DowntimeData } from './downtime/media';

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
  health: { moods: MoodCheckin[]; metrics: Metric[] } | null;
  downtime: DowntimeData | null;
  value: (h: Habit) => number;
  complete: (t: Task) => Promise<void>;
  toggleHabit: (h: Habit) => Promise<void>;
  setAmount: (h: Habit, value: number) => Promise<void>;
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
}

const SHOWN = 6;
const fmt = (n: number) => String(Math.round(n * 100) / 100);
const dayLabel = (d: IsoDate) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
const todays = (home: Home) => home.habits.filter((h) => isScheduled(h, home.today));
const streakOf = (home: Home, h: Habit) =>
  streak(h, { values: new Map(home.days.filter((d) => d.habitId === h.id).map((d) => [d.date, d.value])), rest: home.rest }, home.today);

// Card header: a tinted icon, the title, a short note and a link.
function Head({ id, icon: Icon, color, title, note, href, link }: { id: string; icon: typeof Check; color: string; title: string; note?: string; href?: string; link?: string }) {
  return (
    <div className="w-head">
      <span className="w-icon" style={{ color: `var(--${color})`, background: `color-mix(in srgb, var(--${color}) 16%, var(--base))` }} aria-hidden><Icon size={15} /></span>
      <h2 id={id}>{title}</h2>
      <span className="sub">{note}</span>
      {href && <Link href={href}>{link}</Link>}
    </div>
  );
}

function Todo({ home }: { home: Home }) {
  const open = priorities(home.tasks, home.today);
  const [draft, setDraft] = useState('');
  const { inputProps, picks } = useProjectPicks(draft, setDraft, home.projects);
  const input = useRef<HTMLInputElement>(null);
  const on = (act: (t: Task) => void) => (item: HTMLElement | null) => { const t = open.find((x) => `task:${x.id}` === item?.dataset.item); if (t) act(t); };
  return (
    <section className="card widget" aria-labelledby="h-next">
      <Keys on={{
        n: () => input.current?.focus(),
        Escape: () => input.current?.blur(),
        x: on((t) => void home.complete(t)),
        s: on((t) => void home.editTask(t, { dueDate: addDays(home.today, 1) }, 'Move')),
        Delete: on(home.removeTask),
      }} />
      <Head id="h-next" icon={SquareCheck} color="green" title="To-do" note={open.length ? `${open.length} open` : ''} href="/tasks" link="Tasks →" />
      {open.slice(0, SHOWN + 2).map((t) => {
        const late = t.dueDate! < home.today;
        const project = home.projects.find((p) => p.id === t.projectId);
        return (
          <div key={t.id} className="w-row todo-row" data-item={`task:${t.id}`}>
            <button className="check" aria-label={`Complete ${t.title}`} data-p={t.priority} onClick={() => void home.complete(t)} />
            <span className="w-title"><InlineTitle value={t.title} label={`Rename ${t.title}`} onSave={(title) => void home.editTask(t, { title })} /></span>
            {project && <span className="tag" style={{ color: `var(--${project.color})`, background: `color-mix(in srgb, var(--${project.color}) 16%, var(--base))` }}>{project.name}</span>}
            <button className="item-x" aria-label={`Delete ${t.title}`} title="Delete (Del)" onClick={() => home.removeTask(t)}><X size={13} /></button>
            <Link className="meta" href={`/tasks?open=${t.id}`} aria-label={`Open ${t.title}`} style={late ? { color: 'var(--peach)' } : undefined}>{late ? dayLabel(t.dueDate!) : (t.dueTime ? clock(t.dueTime) : 'today')}</Link>
          </div>
        );
      })}
      {open.length > SHOWN + 2 && <Link href="/tasks" className="sub" style={{ fontSize: 12.5 }}>{open.length - SHOWN - 2} more in Tasks</Link>}
      {!open.length && <div className="empty">Nothing due today.</div>}
      <form className="add-row" onSubmit={(e) => { e.preventDefault(); if (draft.trim()) void sendDraft(draft.trim(), setDraft, home.addTask); }}>
        <Plus size={15} aria-hidden />
        <label style={{ flex: 1, display: 'flex' }}><span className="sr-only">Add a task</span><input ref={input} {...inputProps} placeholder="Add a task" /></label>
      </form>
      {picks}
    </section>
  );
}

// A ring per habit: full when done today, partly full for amounts and steps.
function Habits({ home }: { home: Home }) {
  const habits = todays(home).filter((h) => h.id !== home.prefs.waterHabitId);
  const done = habits.filter((h) => isDone(h, home.value(h))).length;
  return (
    <section className="card widget" aria-labelledby="h-habits">
      <Head id="h-habits" icon={Repeat} color="mauve" title="Habits" note={habits.length ? `${done} of ${habits.length}` : ''} href="/habits" link="Habits →" />
      {habits.slice(0, SHOWN).map((h) => {
        const v = home.value(h);
        const isOn = isDone(h, v);
        const s = streakOf(home, h);
        const part = isOn ? 1 : Math.min(1, v / Math.max(1, habitTarget(h)));
        return (
          <button key={h.id} className="habit-pill" aria-pressed={isOn} aria-label={`${isOn ? 'Undo' : 'Done'}: ${h.name}`} data-on={isOn || undefined}
            style={{ '--c': `var(--${h.color})` } as React.CSSProperties} onClick={() => void home.toggleHabit(h)}>
            <svg width="30" height="30" viewBox="0 0 36 36" aria-hidden><circle cx="18" cy="18" r="15" fill="none" stroke="var(--surface1)" strokeWidth="4" /><circle cx="18" cy="18" r="15" fill="none" stroke="var(--c)" strokeWidth="4" strokeLinecap="round" strokeDasharray={`${(94.2 * part).toFixed(1)} 94.2`} transform="rotate(-90 18 18)" /></svg>
            <span><b>{h.name}</b><span className="sub">{s.count ? `${s.count}-${s.unit === 'week' ? 'week' : 'day'} streak` : h.kind === 'amount' ? `${fmt(v)} / ${fmt(h.target)} ${h.unit}` : scheduleLabel(h)}</span></span>
          </button>
        );
      })}
      {!home.habitsLoaded && <div className="empty">Couldn&apos;t load habits. Reload to try again.</div>}
      {home.habitsLoaded && !habits.length && <div className="empty">No habits for today. <Link href="/habits">Add one</Link></div>}
    </section>
  );
}

// "Add" goes through the Habits endpoint, so streaks and XP come from Habits.
function Water({ home }: { home: Home }) {
  const habit = home.habits.find((h) => h.id === home.prefs.waterHabitId);
  const amounts = home.habits.filter((h) => h.kind === 'amount');
  const [settings, setSettings] = useState(false);
  const s = habit ? streakOf(home, habit) : null;
  return (
    <section className="card widget" aria-labelledby="h-water">
      <Head id="h-water" icon={Droplet} color="sky" title="Water" note={s?.count ? `${s.count}-day streak` : ''} href={habit ? `/habits?open=${habit.id}` : '/habits'} link="Habit →" />
      {habit && (
        <button className="btn g sm icon water-gear" aria-label="Water settings" aria-expanded={settings} onClick={() => setSettings(!settings)}><Settings2 size={14} /></button>
      )}
      {habit && settings && (
        <div className="water-settings">
          <label>Bottle size
            <input className="field m" type="number" min={100} max={3000} step={50} defaultValue={home.prefs.waterBottleMl}
              onBlur={(e) => { const n = Number(e.target.value); if (n >= 100 && n <= 3000 && n !== home.prefs.waterBottleMl) void home.setBottle(Math.round(n)); }} /> ml
          </label>
          <button className="btn g sm" onClick={() => void home.linkWater(null)}>Use another habit</button>
        </div>
      )}
      {habit ? <Glass home={home} habit={habit} /> : (
        <>
          <span className="sub">Link a water habit. Adding water ticks it, with its streak and XP.</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {amounts.map((h) => <button key={h.id} className="btn sm" onClick={() => void home.linkWater(h.id)}>Use {h.name}</button>)}
            <button className="btn p sm" onClick={() => void home.createWater()}>Create Water, 2 bottles a day</button>
          </div>
        </>
      )}
    </section>
  );
}

// Whole bottles. Each day starts empty at local midnight; past days stay in the habit's history.
function Glass({ home, habit }: { home: Home; habit: Habit }) {
  const v = home.value(habit);
  const litres = fmt((v * home.prefs.waterBottleMl) / 1000);
  return (
    <>
      <div className="glass" role="meter" aria-label="Water today" aria-valuemin={0} aria-valuemax={habit.target} aria-valuenow={v}>
        <i style={{ height: `${Math.min(100, (v / habit.target) * 80)}%` }}>
          <svg className="wave" aria-hidden viewBox="0 0 200 20" preserveAspectRatio="none"><path d="M0 10 Q 25 0 50 10 T 100 10 T 150 10 T 200 10 V 20 H 0 Z" /></svg>
        </i>
      </div>
      <span className="glass-pill"><Droplet size={13} aria-hidden /><b className="m">{litres} L</b><span className="sub">· {fmt(v)} of {fmt(habit.target)} bottles</span></span>
      <button className="btn p water-add" onClick={() => void home.setAmount(habit, v + 1)}>Add a full bottle</button>
    </>
  );
}

function Week({ home }: { home: Home }) {
  const { app } = useAppSettings();
  const list = home.weekPriorities ?? [];
  const days = weekOf(home.today);
  const done = days.map((d) => home.tasks.filter((t) => doneOn(t) === d).length);
  const most = Math.max(1, ...done);
  return (
    <section className="card widget" aria-labelledby="h-week">
      <Head id="h-week" icon={Target} color="peach" title="This week" href="/reset" link={`${reviewName(app)} →`} />
      {list.length > 0 && <ol className="week-prios">{list.map((p, i) => <li key={i}><span className="m sub">{i + 1}</span>{p}</li>)}</ol>}
      {home.weekPriorities && !list.length && <div className="empty">No priorities yet. <Link href="/reset">Pick them in {reviewName(app)}</Link></div>}
      <div className="day-bars" role="img" aria-label={`Tasks done this week: ${done.join(', ')}`}>
        {days.map((d, i) => <span key={d} data-today={d === home.today || undefined}><i style={{ height: `${Math.max(6, (done[i]! / most) * 100)}%` }} /><span className="sub">{new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: 'narrow' })}</span></span>)}
      </div>
    </section>
  );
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
      <Head id="h-upcoming" icon={CalendarClock} color="blue" title="Upcoming" note="next 24 hours" href="/calendar" link="Calendar →" />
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
      <Head id="h-countdowns" icon={Hourglass} color="yellow" title="Countdowns" href="/calendar" link="Add" />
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
      <Head id="h-budget" icon={Wallet} color="red" title="Budget" note={new Date(`${home.today}T12:00:00`).toLocaleDateString(undefined, { month: 'long' })} href="/money" link="Money →" />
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

function Mood({ home }: { home: Home }) {
  const today = (home.health?.moods ?? []).filter((m) => m.date === home.today);
  const avg = (k: 'energy' | 'pleasant') => (today.reduce((s, m) => s + m[k], 0) / today.length).toFixed(1);
  const tags = [...new Set(today.flatMap((m) => m.tags))];
  return (
    <section className="card widget" aria-labelledby="h-mood">
      <Head id="h-mood" icon={Smile} color="yellow" title="Mood" note={today.length ? `${today.length} check-in${today.length > 1 ? 's' : ''} today` : ''} href="/health" link="Check in →" />
      {today.length > 0 && (
        <>
          <div><span className="m" style={{ fontSize: 22, fontWeight: 600 }}>{avg('energy')}</span> <span className="sub">energy</span> · <span className="m" style={{ fontSize: 22, fontWeight: 600 }}>{avg('pleasant')}</span> <span className="sub">pleasant, out of 5</span></div>
          {tags.length > 0 && <span className="sub" style={{ fontSize: 12.5 }}>{tags.join(', ')}</span>}
        </>
      )}
      {home.health && !today.length && <div className="empty">How do you feel right now? <Link href="/health">Add a check-in</Link></div>}
    </section>
  );
}

function Sleep({ home }: { home: Home }) {
  const nights = Array.from({ length: 7 }, (_, i) => addDays(home.today, i - 6));
  const sleep = (home.health?.metrics ?? []).filter((m) => m.kind === 'sleep_minutes');
  const at = (d: IsoDate) => sleep.find((m) => m.date === d)?.value ?? 0;
  const logged = nights.map(at).filter(Boolean);
  const last = at(home.today);
  const avg = logged.length ? Math.round(logged.reduce((a, b) => a + b, 0) / logged.length) : 0;
  return (
    <section className="card widget" aria-labelledby="h-sleep">
      <Head id="h-sleep" icon={BedDouble} color="lavender" title="Sleep" note="7 nights" href="/health" link="Health →" />
      {logged.length > 0 && (
        <>
          <div><span className="m" style={{ fontSize: 24, fontWeight: 600 }}>{last ? formatDuration(last) : '–'}</span> <span className="sub">last night · avg {formatDuration(avg)}</span></div>
          <div className="day-bars" role="img" aria-label={`Sleep, last 7 nights: ${nights.map((d) => (at(d) ? formatDuration(at(d)) : 'none')).join(', ')}`}>
            {nights.map((d) => <span key={d} data-today={d === home.today || undefined}><i style={{ height: `${Math.max(6, (at(d) / 600) * 100)}%`, background: 'var(--lavender)' }} /><span className="sub">{new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: 'narrow' })}</span></span>)}
          </div>
        </>
      )}
      {home.health && !logged.length && <div className="empty">No sleep logged this week. <Link href="/health">Log last night</Link></div>}
    </section>
  );
}

function WishListCard({ home }: { home: Home }) {
  const items = (home.money?.wish ?? []).filter((w) => w.status === 'wanted');
  return (
    <section className="card widget" aria-labelledby="h-wish">
      <Head id="h-wish" icon={Gift} color="green" title="Wish list" note={items.length ? `${items.length} wanted` : ''} href="/money" link="Money →" />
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
      <Head id="h-reading" icon={Popcorn} color="teal" title="Reading & watching" note={books.length + now.length ? `${books.length + now.length} on the go` : ''} href="/downtime" link="Downtime →" />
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

export const WIDGET_VIEWS: Record<string, ((p: { home: Home }) => React.ReactNode) | undefined> = { ...GOAL_VIEWS, plan: Plan, week: Week, upcoming: Upcoming, countdowns: Countdowns, budget: Budget, mood: Mood, sleep: Sleep, wishList: WishListCard, reading: Reading, priorities: Todo, habits: Habits, water: Water, xp: Xp };
