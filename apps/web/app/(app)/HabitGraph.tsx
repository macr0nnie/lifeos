'use client';
import Link from 'next/link';
import { Repeat } from 'lucide-react';
import {
  addDays, canEditDay, dayState, doneThisWeek, habitTarget, isDone, isScheduled, MILESTONES, nextMilestone, streak, weekday,
  type DayState, type Habit, type HabitHistory, type IsoDate, type Streak,
} from '@lifeos/shared';
import { CardHead } from '@/components/CardHead';
import { Roll } from '@/components/Roll';
import { useKept } from '@/lib/kept';
import { sparks } from '@/lib/motion';
import { scheduleLabel } from './habits/Tiles';
import { Ring } from './Ring';
import type { Home } from './Widgets';

const DAYS = 31;
const SHOWN = 8;
const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const WORD: Record<DayState, string> = { done: 'done', part: 'partly done', saver: 'missed, saver used', rest: 'rest day', missed: 'missed', open: 'not done', off: 'not scheduled', before: 'before this habit', future: 'not yet' };
const fmt = (n: number) => String(Math.round(n * 100) / 100);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export const historyOf = (home: Home, h: Habit): HabitHistory => ({ values: new Map(home.days.filter((d) => d.habitId === h.id).map((d) => [d.date, d.value])), rest: home.rest });

interface Row { h: Habit; s: Streak; done: boolean; part: number; states: DayState[]; fills: number[]; thisWeek: number }

function rowOf(home: Home, h: Habit, days: IsoDate[]): Row {
  const history = historyOf(home, h);
  const s = streak(h, history, home.today);
  const fill = (d: IsoDate) => Math.min(1, (history.values.get(d) ?? 0) / habitTarget(h));
  const states = days.map((d) => dayState(h, d, history, s.bridged, home.today));
  return { h, s, done: isDone(h, home.value(h)), part: fill(home.today), states, fills: days.map(fill), thisWeek: doneThisWeek(h, history.values, home.today) };
}

const Flame = () => (
  <svg className="hg-flame" viewBox="0 0 18 20" aria-hidden>
    <path d="M9 1c1 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-4 2.5-6C7 7 9 5 9 1z" /><path d="M9 10c.5 2 3 2.500 3 5a3 3 0 0 1-6 0c0-2 2.500-3 3-5z" />
  </svg>
);

/** Every habit with its last month: tick today, tap one of the last days to fix it, pick a row to see how it goes. */
export function Habits({ home }: { home: Home }) {
  const { today } = home;
  const [picked, setPicked] = useKept<string | null>('home.habit', null);
  const all = home.habits.filter((h) => h.id !== home.prefs.waterHabitId);
  const days = Array.from({ length: DAYS }, (_, n) => addDays(today, -n)); // today first; the cells run right to left
  const rows = all.slice(0, SHOWN).map((h) => rowOf(home, h, days));
  const current = rows.find((r) => r.h.id === picked) ?? rows[0];
  const due = all.filter((h) => isScheduled(h, today));
  const note = due.length ? `${due.filter((h) => isDone(h, home.value(h))).length} of ${due.length} today` : '';
  const shareOn = (n: number) => {
    const counted = rows.filter((r) => (r.h.schedule === 'weekly' ? r.states[n] === 'done' : ['done', 'part', 'missed', 'saver', 'open'].includes(r.states[n]!)));
    return counted.length ? counted.reduce((sum, r) => sum + r.fills[n]!, 0) / counted.length : 0;
  };
  const toggle = (e: React.MouseEvent, r: Row, d: IsoDate) => {
    const doing = !isDone(r.h, home.value(r.h, d));
    if (doing) sparks(e.currentTarget, `var(--${r.h.color})`, MILESTONES.some((m) => m.streak === r.s.count + 1) ? 26 : 9);
    setPicked(r.h.id);
    void home.toggleHabit(r.h, d);
  };
  if (home.phone && rows.length) {
    const open = rows.find((r) => r.h.id === picked && r.h.kind !== 'check');
    return (
      <section className="card widget" aria-labelledby="h-habits">
        <CardHead id="h-habits" icon={Repeat} color="mauve" title="Habits" note={note}><Link href="/habits">Habits →</Link></CardHead>
        <div className="hg-circles">
          {rows.map((r) => (
            <button key={r.h.id} className="hg-circle" data-on={r.done || undefined} aria-pressed={r.done} aria-label={`${r.done ? 'Undo' : 'Done'}: ${r.h.name}`} style={{ '--c': `var(--${r.h.color})` } as React.CSSProperties} onClick={(e) => toggle(e, r, today)}>
              <Ring part={r.part} color="var(--c)" size={48}><path className="hg-check" d="M11.250 18.500l4.500 4.500 9-10" /></Ring>
              <span>{r.h.name}</span>
            </button>
          ))}
        </div>
        {open && <div className="hg-detail" style={{ '--c': `var(--${open.h.color})` } as React.CSSProperties}><Parts home={home} h={open.h} /></div>}
        {all.length > SHOWN && <Link href="/habits" className="sub">{all.length - SHOWN} more in Habits</Link>}
      </section>
    );
  }
  return (
    <section className="card widget" aria-labelledby="h-habits">
      <CardHead id="h-habits" icon={Repeat} color="mauve" title="Habits" note={note}><Link href="/habits">Habits →</Link></CardHead>
      {rows.length > 0 && (
        <div className="hg">
          <div className="hg-row hg-top" aria-hidden>
            <span className="sub">Each day</span>
            <div className="hg-cells">{days.map((d, n) => <span key={d} className="hg-cell" data-today={!n || undefined} style={{ '--v': Math.max(0.08, shareOn(n)) } as React.CSSProperties}><u />{Number(d.slice(8))}</span>)}</div>
            <span className="sub hg-end">streak</span>
          </div>
          {rows.map((r) => (
            <div key={r.h.id} className="hg-row" data-on={r.done || undefined} data-picked={r === current || undefined} style={{ '--c': `var(--${r.h.color})` } as React.CSSProperties}>
              <button className="hg-tick" aria-pressed={r.done} aria-label={`${r.done ? 'Undo' : 'Done'}: ${r.h.name}`} onClick={(e) => toggle(e, r, today)}>
                <Ring part={r.part} color="var(--c)" size={34}><path className="hg-check" d="M11.250 18.500l4.500 4.500 9-10" /></Ring>
              </button>
              <button className="hg-name" aria-expanded={r === current} aria-controls="hg-detail" onClick={() => setPicked(r.h.id)}>
                <b>{r.h.name}</b><span>{r.h.schedule === 'weekly' ? `${r.thisWeek} of ${r.h.timesPerWeek} this week` : r.h.kind === 'amount' ? `${fmt(r.h.target)} ${r.h.unit}` : scheduleLabel(r.h)}</span>
              </button>
              <div className="hg-cells">
                {days.map((d, n) => {
                  const look = { className: 'hg-cell', 'data-state': r.states[n], 'data-today': !n || undefined, style: { '--v': r.fills[n] } as React.CSSProperties };
                  if (!canEditDay(d, today) || r.states[n] === 'before') return <span key={d} {...look}><i /></span>;
                  const name = new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
                  return <button key={d} {...look} aria-label={`${r.h.name}, ${name}: ${WORD[r.states[n]!]}`} title={`${name}: ${WORD[r.states[n]!]}`} onClick={(e) => toggle(e, r, d)}><i /></button>;
                })}
              </div>
              <span className="hg-end hg-streak m" title={`${plural(r.s.count, r.s.unit)} streak`}><Flame /><Roll value={r.s.count} text={`${r.s.count}${r.s.unit === 'week' ? 'w' : ''}`} /></span>
            </div>
          ))}
        </div>
      )}
      {all.length > SHOWN && <Link href="/habits" className="sub">{all.length - SHOWN} more in Habits</Link>}
      {current && <Detail home={home} row={current} days={days} />}
      {!home.habitsLoaded && <div className="empty">Couldn&apos;t load habits. Reload to try again.</div>}
      {home.habitsLoaded && !all.length && <div className="empty">No habits yet. <Link href="/habits">Add one</Link></div>}
    </section>
  );
}

function Detail({ home, row: { h, s, fills, states, thisWeek }, days }: { home: Home; row: Row; days: IsoDate[] }) {
  const next = nextMilestone(s.count);
  // How often each weekday was done over the last month. Today still has time, so it is left out.
  const byWeekday = LETTERS.map((_, wd) => {
    const past = days.flatMap((d, n) => (n && weekday(d) === wd && ['done', 'part', 'missed', 'saver', 'open'].includes(states[n]!) ? [fills[n]!] : []));
    return past.length ? past.reduce((a, b) => a + b, 0) / past.length : 0;
  });
  return (
    <div className="w-foot hg-detail" id="hg-detail" style={{ '--c': `var(--${h.color})` } as React.CSSProperties}>
      <div className="hg-facts">
        <b>{next ? `${h.name}: ${plural(next.streak - s.count, `more ${s.unit}`)} to ${next.streak}` : `${h.name}: ${plural(s.count, s.unit)} in a row`}</b>
        <span className="sub">Best ever {plural(s.best, s.unit)}. {h.schedule === 'weekly' ? `${thisWeek} of ${h.timesPerWeek} this week.` : `${plural(s.saversLeft, 'streak saver')} left this month.`} Dashed days used one.</span>
      </div>
      <Parts home={home} h={h} />
      <div className="hg-week" role="img" aria-label={`How often you do it, last month: ${byWeekday.map((x, i) => `${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][i]} ${Math.round(x * 100)}%`).join(', ')}`}>
        {byWeekday.map((x, i) => <span key={i}><u style={{ height: 4 + x * 34, opacity: 0.35 + x * 0.65 }} />{LETTERS[i]}</span>)}
      </div>
    </div>
  );
}

/** How much of today's habit is done, for a habit with an amount or steps. */
function Parts({ home, h }: { home: Home; h: Habit }) {
  const v = home.value(h);
  const steps = home.days.find((d) => d.habitId === h.id && d.date === home.today)?.stepsDone ?? [];
  return (
    <>
      {h.kind === 'amount' && (
        <div className="hg-amount" role="group" aria-label={`${h.name} amount`}>
          <button className="btn i" aria-label={`Less ${h.name}`} disabled={!v} onClick={() => void home.setAmount(h, v - (h.step ?? 1))}>−</button>
          <span className="m"><Roll value={v} text={fmt(v)} /> / {fmt(h.target)} {h.unit}</span>
          <button className="btn i" aria-label={`More ${h.name}`} onClick={() => void home.setAmount(h, v + (h.step ?? 1))}>+</button>
        </div>
      )}
      {h.kind === 'steps' && (
        <div className="hg-steps" role="group" aria-label={`${h.name} steps`}>
          {h.steps!.map((x, i) => <button key={i} className="pop-chip" aria-pressed={!!steps[i]} onClick={() => void home.toggleStep(h, i)}>{x.name}</button>)}
        </div>
      )}
    </>
  );
}
