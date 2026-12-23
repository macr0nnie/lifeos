'use client';
import Link from 'next/link';
import { BedDouble, Popcorn, CalendarClock, Check, Droplet, Gift, Hourglass, Plus, Repeat, Smile, SquareCheck, Target, Wallet } from 'lucide-react';
import {
  addDays, daysUntil, formatDuration, formatMoney, greeting, monthRange, isDone, isOpen, isScheduled, priorities, streak, toMinutes, type CalendarEvent, type Envelope, type Metric, type MoodCheckin, type WishAlert, type WishItem, type Habit, type Transaction, type IsoDate, type Preferences, type Project, type Task,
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
  xp: number | null;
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
}

const SHOWN = 6;
const fmt = (n: number) => String(Math.round(n * 100) / 100);
const dayLabel = (d: IsoDate) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
const todays = (home: Home) => home.habits.filter((h) => isScheduled(h, home.today));
const streakOf = (home: Home, h: Habit) =>
  streak(h, { values: new Map(home.days.filter((d) => d.habitId === h.id).map((d) => [d.date, d.value])), rest: home.rest }, home.today);

function Welcome({ home }: { home: Home }) {
  const next = priorities(home.tasks, home.today);
  const top = next.slice(0, 3);
  const doneToday = home.tasks.filter((t) => doneOn(t) === home.today).length;
  const habits = todays(home);
  const habitsDone = habits.filter((h) => isDone(h, home.value(h))).length;
  return (
    <section className="hero" aria-labelledby="h-welcome">
      <div style={{ flex: 1, minWidth: 0 }}>
        <span className="sub">{greeting(new Date().getHours())}</span>
        <h1 id="h-welcome">
          {top.length ? `${top.length === 1 ? 'One thing matters' : `${['', '', 'Two', 'Three'][top.length]} things matter`} today.` : 'Nothing due today.'}
        </h1>
        {top.length > 0 && (
          <ol className="top3">
            {top.map((t, i) => <li key={t.id}><span className="m sub">{String(i + 1).padStart(2, '0')}</span>{t.title}</li>)}
          </ol>
        )}
      </div>
      <dl className="stats-box">
        <div><dt>Tasks</dt><dd className="m">{doneToday}<span className="sub">/{doneToday + next.length}</span></dd></div>
        <div><dt>Habits</dt><dd className="m">{habitsDone}<span className="sub">/{habits.length}</span></dd></div>
        <div><dt>XP today</dt><dd className="m">{home.xp == null ? '–' : `+${home.xp}`}</dd></div>
      </dl>
    </section>
  );
}

function NextUp({ home }: { home: Home }) {
  const next = priorities(home.tasks, home.today);
  return (
    <section className="card widget" aria-labelledby="h-next">
      <div className="w-head">
        <SquareCheck size={16} aria-hidden />
        <h2 id="h-next">Next up</h2>
        <span className="sub">{next.length ? `${next.length} open` : ''}</span>
        <Link href="/tasks">Tasks →</Link>
      </div>
      {next.slice(0, SHOWN).map((t) => {
        const late = t.dueDate! < home.today;
        const project = home.projects.find((p) => p.id === t.projectId);
        return (
          <div key={t.id} className="w-row">
            <button className="check" aria-label={`Complete ${t.title}`} data-p={t.priority} onClick={() => void home.complete(t)} />
            <span className="w-title">{t.title}</span>
            {project && <span className="sub w-extra"><i className="dot" style={{ display: 'inline-block', background: `var(--${project.color})`, marginRight: 6 }} />{project.name}</span>}
            <span className="meta" style={late ? { color: 'var(--peach)' } : undefined}>{late ? `from ${dayLabel(t.dueDate!)}` : (t.dueTime ?? 'today')}</span>
          </div>
        );
      })}
      {next.length > SHOWN && <Link href="/tasks" className="sub" style={{ fontSize: 12.5 }}>{next.length - SHOWN} more in Tasks</Link>}
      {!next.length && <div className="empty">Nothing due today. <Link href="/tasks">Add one?</Link></div>}
    </section>
  );
}

function Habits({ home }: { home: Home }) {
  const habits = todays(home);
  const done = habits.filter((h) => isDone(h, home.value(h))).length;
  return (
    <section className="card widget" aria-labelledby="h-habits">
      <div className="w-head">
        <Repeat size={16} aria-hidden />
        <h2 id="h-habits">Habits</h2>
        <span className="sub">{habits.length ? `${habits.length - done} left today` : ''}</span>
        <Link href="/habits">Habits →</Link>
      </div>
      {habits.slice(0, SHOWN).map((h) => {
        const v = home.value(h);
        const isOn = isDone(h, v);
        const s = streakOf(home, h);
        const color = `var(--${h.color})`;
        return (
          <div key={h.id} className="w-row">
            <button className="tick" aria-label={`${isOn ? 'Undo' : 'Done'}: ${h.name}`} aria-pressed={isOn} style={{ borderColor: color, background: isOn ? color : 'transparent' }}
              onClick={() => void home.toggleHabit(h)}>
              {isOn && <Check size={13} strokeWidth={3} />}
            </button>
            <span className="w-title" style={isOn ? { color: 'var(--muted)' } : undefined}>{h.name}</span>
            <span className="sub w-extra">{h.kind === 'amount' ? `${fmt(v)} / ${fmt(h.target)} ${h.unit}` : scheduleLabel(h)}</span>
            <span className="meta">{s.count} {s.unit === 'week' ? 'wk' : 'd'}</span>
          </div>
        );
      })}
      {habits.length > SHOWN && <Link href="/habits" className="sub" style={{ fontSize: 12.5 }}>{habits.length - SHOWN} more in Habits</Link>}
      {!home.habitsLoaded && <div className="empty">Couldn&apos;t load habits. Reload to try again.</div>}
      {home.habitsLoaded && !habits.length && <div className="empty">No habits for today. <Link href="/habits">Add one</Link></div>}
    </section>
  );
}

// "Add" goes through the Habits endpoint, so streaks and XP come from Habits.
function Water({ home }: { home: Home }) {
  const habit = home.habits.find((h) => h.id === home.prefs.waterHabitId);
  const amounts = home.habits.filter((h) => h.kind === 'amount');
  return (
    <section className="card widget" aria-labelledby="h-water">
      <div className="w-head">
        <Droplet size={16} aria-hidden />
        <h2 id="h-water">Water</h2>
        <span className="sub" />
        {habit && <button className="btn g sm" onClick={() => void home.linkWater(null)}>Change</button>}
      </div>
      {habit ? <WaterAmount home={home} habit={habit} /> : (
        <>
          <span className="sub">Link a water habit. Adding water ticks it, with its streak and XP.</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {amounts.map((h) => <button key={h.id} className="btn sm" onClick={() => void home.linkWater(h.id)}>Use {h.name}</button>)}
            <button className="btn p sm" onClick={() => void home.createWater()}>Create Water, 4 bottles a day</button>
          </div>
        </>
      )}
    </section>
  );
}

// Counts whole bottles. Each day starts at 0 at local midnight; past days stay in the habit's history.
function WaterAmount({ home, habit }: { home: Home; habit: Habit }) {
  const v = home.value(habit);
  const s = streakOf(home, habit);
  const ml = home.prefs.waterBottleMl;
  const litres = (bottles: number) => fmt((bottles * ml) / 1000);
  const fill = (n: number) => `${Math.min(100, (n / habit.target) * 100)}%`;
  const week = Array.from({ length: 7 }, (_, i) => addDays(home.today, i - 6)).map((d) => ({
    d, v: home.days.find((x) => x.habitId === habit.id && x.date === d)?.value ?? 0,
  }));
  return (
    <>
      <div className="water">
        <div className="water-bottle" role="meter" aria-label="Water today" aria-valuemin={0} aria-valuemax={habit.target} aria-valuenow={v}><i style={{ height: fill(v) }} /></div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div><span className="m water-big">{fmt(v)}</span><span className="m sub" style={{ fontSize: 18 }}> / {fmt(habit.target)}</span></div>
          <div className="sub">bottles today · {litres(v)} of {litres(habit.target)} L</div>
          <div className="sub m" style={{ fontSize: 12 }}>{s.count}-day streak</div>
        </div>
      </div>
      <div className="water-week" role="img" aria-label={`Last 7 days: ${week.map((w) => fmt(w.v)).join(', ')} bottles`}>
        {week.map((w) => (
          <span key={w.d} data-today={w.d === home.today || undefined}>
            <i><b style={{ height: fill(w.v) }} /></i>
            <span className="sub">{new Date(`${w.d}T12:00:00`).toLocaleDateString(undefined, { weekday: 'narrow' })}</span>
          </span>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 6 }}>
        <button className="btn i" aria-label="Remove one bottle" disabled={v <= 0} onClick={() => void home.setAmount(habit, Math.max(0, v - 1))}>−</button>
        <button className="btn p" style={{ flex: 1 }} onClick={() => void home.setAmount(habit, v + 1)}><Plus size={14} /> Add one full bottle</button>
      </div>
      <label className="sub" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, whiteSpace: 'nowrap' }}>
        <span>Bottle size</span>
        <input className="field m" style={{ width: 72, height: 28 }} type="number" min={100} max={3000} step={50} defaultValue={ml}
          onBlur={(e) => { const n = Number(e.target.value); if (n >= 100 && n <= 3000 && n !== ml) void home.setBottle(Math.round(n)); }} />
        ml
      </label>
    </>
  );
}

function Week({ home }: { home: Home }) {
  const list = home.weekPriorities ?? [];
  return (
    <section className="card widget" aria-labelledby="h-week">
      <div className="w-head">
        <Target size={16} aria-hidden />
        <h2 id="h-week">This week</h2>
        <span className="sub" />
        <Link href="/reset">Reset →</Link>
      </div>
      {list.length > 0 && <ol className="week-prios">{list.map((p, i) => <li key={i}><span className="m sub">{i + 1}</span>{p}</li>)}</ol>}
      {home.weekPriorities && !list.length && <div className="empty">No priorities for this week yet. <Link href="/reset">Pick them in Reset</Link></div>}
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
      <div className="w-head"><CalendarClock size={16} aria-hidden /><h2 id="h-upcoming">Upcoming</h2><span className="sub">next 24 hours</span><Link href="/calendar">Calendar →</Link></div>
      {items.map((i) => (
        <div key={i.key} className="w-row">
          <span className="meta" style={{ width: 70 }}>{i.date === home.today ? i.time : `tmrw ${i.time}`}</span>
          <span className="w-title">{i.title}</span>
          {i.task && <span className="sub w-extra">task</span>}
        </div>
      ))}
      {home.events && !items.length && <div className="empty">Nothing scheduled. <Link href="/calendar">Open Calendar</Link></div>}
    </section>
  );
}

function Countdowns({ home }: { home: Home }) {
  const list = (home.events ?? []).filter((e) => e.showCountdown && (e.endDate ?? e.date) >= home.today).slice(0, 5);
  return (
    <section className="card widget" aria-labelledby="h-countdowns">
      <div className="w-head"><Hourglass size={16} aria-hidden /><h2 id="h-countdowns">Countdowns</h2><span className="sub" /><Link href="/calendar">Add</Link></div>
      {list.map((e) => {
        const n = daysUntil(home.today, e.date);
        return (
          <div key={e.id} className="w-row">
            <span className="m" style={{ fontSize: 22, fontWeight: 600, width: 48 }}>{Math.max(0, n)}</span>
            <span className="w-title">{e.title}<br /><span className="sub" style={{ fontSize: 12, fontWeight: 400 }}>{n <= 0 ? 'happening now' : n === 1 ? 'tomorrow' : `days · ${new Date(`${e.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}`}</span></span>
          </div>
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
      <div className="w-head"><Wallet size={16} aria-hidden /><h2 id="h-budget">Budget</h2><span className="sub">{new Date(`${home.today}T12:00:00`).toLocaleDateString(undefined, { month: 'long' })}</span><Link href="/money">Money →</Link></div>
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
      <div className="w-head"><Smile size={16} aria-hidden /><h2 id="h-mood">Mood</h2><span className="sub">{today.length ? `${today.length} check-in${today.length > 1 ? 's' : ''} today` : ''}</span><Link href="/health">Check in →</Link></div>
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
  const sleep = (home.health?.metrics ?? []).filter((m) => m.kind === 'sleep_minutes' && m.date > addDays(home.today, -7));
  const last = sleep.find((m) => m.date === home.today);
  const avg = sleep.length ? Math.round(sleep.reduce((s, m) => s + m.value, 0) / sleep.length) : null;
  return (
    <section className="card widget" aria-labelledby="h-sleep">
      <div className="w-head"><BedDouble size={16} aria-hidden /><h2 id="h-sleep">Sleep</h2><span className="sub">7 nights</span><Link href="/health">Health →</Link></div>
      {sleep.length > 0 && <div><span className="m" style={{ fontSize: 22, fontWeight: 600 }}>{last ? formatDuration(last.value) : '–'}</span> <span className="sub">last night · avg {formatDuration(avg!)}</span></div>}
      {home.health && !sleep.length && <div className="empty">No sleep logged this week. <Link href="/health">Log last night</Link></div>}
    </section>
  );
}

function WishListCard({ home }: { home: Home }) {
  const items = (home.money?.wish ?? []).filter((w) => w.status === 'wanted');
  return (
    <section className="card widget" aria-labelledby="h-wish">
      <div className="w-head"><Gift size={16} aria-hidden /><h2 id="h-wish">Wish list</h2><span className="sub">{items.length ? `${items.length} wanted` : ''}</span><Link href="/money">Money →</Link></div>
      {home.wishAlerts.slice(0, 1).map((a) => <div key={a.id} className="w-row" style={{ background: 'color-mix(in srgb, var(--yellow) 14%, transparent)', borderRadius: 6, padding: '4px 8px' }}><span className="w-title" style={{ whiteSpace: 'normal' }}>{a.message}</span></div>)}
      {items.slice(0, 3).map((w) => (
        <div key={w.id} className="w-row">
          <span className="w-title">{w.title}</span>
          {w.targetCents != null && <span className="sub w-extra">target {formatMoney(w.targetCents, w.currency)}</span>}
          <span className="meta">{w.priceCents != null ? formatMoney(w.priceCents, w.currency) : '–'}</span>
        </div>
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
      <div className="w-head"><Popcorn size={16} aria-hidden /><h2 id="h-reading">Reading & watching</h2><span className="sub">{books.length + now.length ? `${books.length + now.length} on the go` : ''}</span><Link href="/downtime">Downtime →</Link></div>
      {books.slice(0, 3).map((b) => (
        <div key={b.bookId} className="w-row"><span className="w-title">{b.title}</span><span className="sub w-extra">book</span><span className="meta">{b.progress != null ? `${Math.round(b.progress)}%` : ''}</span></div>
      ))}
      {now.slice(0, SHOWN - Math.min(3, books.length)).map((m) => (
        <div key={m.id} className="w-row"><span className="w-title">{m.title}</span><span className="sub w-extra">{KIND_LABEL[m.kind].toLowerCase()}</span><span className="meta">{progressText(m)}</span></div>
      ))}
      {home.downtime?.bookorbit?.status === 'error' && <span className="sub" style={{ fontSize: 12 }}>BookOrbit sync failed. <Link href="/settings/connections">Connections</Link></span>}
      {home.downtime && !books.length && !now.length && <div className="empty">Nothing on the go. <Link href="/downtime">Downtime</Link></div>}
    </section>
  );
}

export const WIDGET_VIEWS: Record<string, ((p: { home: Home }) => React.ReactNode) | undefined> = { welcome: Welcome, week: Week, upcoming: Upcoming, countdowns: Countdowns, budget: Budget, mood: Mood, sleep: Sleep, wishList: WishListCard, reading: Reading, priorities: NextUp, habits: Habits, water: Water };
