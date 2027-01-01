'use client';
import { useId, useState } from 'react';
import Link from 'next/link';
import { Repeat } from 'lucide-react';
import { addDays, isDone, isScheduled, weekday } from '@lifeos/shared';
import { CardHead } from '@/components/CardHead';
import { sparks } from '@/lib/motion';
import { scheduleLabel } from './habits/Tiles';
import { Flame, Habits, LETTERS, Parts, rowOf, SHOWN, type Row } from './HabitGraph';
import { Ring } from './Ring';
import type { Home, Widget } from './Widgets';

/** The habits with their days since Monday, inside the usual card. */
function HabitCard({ home, children }: { home: Home; children: (rows: Row[]) => React.ReactNode }) {
  const heading = useId();
  const all = home.habits.filter((h) => h.id !== home.prefs.waterHabitId);
  const due = all.filter((h) => isScheduled(h, home.today));
  const days = Array.from({ length: weekday(home.today) + 1 }, (_, i) => addDays(home.today, i - weekday(home.today)));
  const rows = all.slice(0, SHOWN).map((h) => rowOf(home, h, days));
  return (
    <section className="card widget" aria-labelledby={heading}>
      <CardHead id={heading} icon={Repeat} color="mauve" title="Habits" note={due.length ? `${due.filter((h) => isDone(h, home.value(h))).length} of ${due.length} today` : ''}><Link href="/habits">Habits →</Link></CardHead>
      {rows.length > 0 && children(rows)}
      {all.length > SHOWN && <Link href="/habits" className="sub">{all.length - SHOWN} more in Habits</Link>}
      {!home.habitsLoaded && <div className="empty">Couldn&apos;t load habits. Reload to try again.</div>}
      {home.habitsLoaded && !all.length && <div className="empty">No habits yet. <Link href="/habits">Add one</Link></div>}
    </section>
  );
}

function Tick({ home, r, size = 34, onTick, children }: { home: Home; r: Row; size?: number; onTick?: () => void; children?: React.ReactNode }) {
  return (
    <button className="hs-tick" aria-pressed={r.done} aria-label={`${r.done ? 'Undo' : 'Done'}: ${r.h.name}`}
      onClick={(e) => { if (!r.done) sparks(e.currentTarget, `var(--${r.h.color})`, 9); onTick?.(); void home.toggleHabit(r.h); }}>
      <Ring part={r.part} color="var(--c)" size={size}><path className="hg-check" d="M11.250 18.500l4.500 4.500 9-10" /></Ring>
      {children}
    </button>
  );
}
const colour = (r: Row) => ({ '--c': `var(--${r.h.color})` }) as React.CSSProperties;
const count = (r: Row) => `${r.s.count}${r.s.unit === 'week' ? 'w' : ''}`;
const Name = ({ r }: { r: Row }) => <span className="hg-name"><b>{r.h.name}</b><span>{r.h.schedule === 'weekly' ? `${r.thisWeek} of ${r.h.timesPerWeek} this week` : scheduleLabel(r.h)}</span></span>;
const Streak = ({ r }: { r: Row }) => <span className="hg-streak m" title={`${count(r)} streak`}><Flame />{count(r)}</span>;
const Bar = ({ r }: { r: Row }) => <span className="goal-bar" aria-hidden><i style={{ width: `${r.part * 100}%` }} /></span>;

function Circles({ home }: { home: Home }) {
  const [picked, setPicked] = useState<string | null>(null);
  return (
    <HabitCard home={home}>
      {(rows) => {
        const open = rows.find((r) => r.h.id === picked && r.h.kind !== 'check');
        return (
          <>
            <div className="hs-circles">{rows.map((r) => <div key={r.h.id} data-on={r.done || undefined} style={colour(r)}><Tick home={home} r={r} size={56} onTick={() => setPicked(r.h.id)}><span>{r.h.name}</span></Tick></div>)}</div>
            {open && <div className="hs-parts" style={colour(open)}><Parts home={home} h={open.h} /></div>}
          </>
        );
      }}
    </HabitCard>
  );
}

function List({ home }: { home: Home }) {
  return (
    <HabitCard home={home}>
      {(rows) => (
        <ul className="hs-list">
          {rows.map((r) => (
            <li key={r.h.id} data-on={r.done || undefined} style={colour(r)}>
              <Name r={r} /><Streak r={r} /><Tick home={home} r={r} />
              {r.h.kind !== 'check' && <div className="hs-parts"><Bar r={r} /><Parts home={home} h={r.h} /></div>}
            </li>
          ))}
        </ul>
      )}
    </HabitCard>
  );
}

function WeekChart({ home }: { home: Home }) {
  return (
    <HabitCard home={home}>
      {(rows) => {
        const days = LETTERS.map((_, n) => {
          const counted = rows.filter((r) => (r.h.schedule === 'weekly' ? r.states[n] === 'done' : ['done', 'part', 'missed', 'saver', 'open'].includes(r.states[n]!)));
          return { all: counted.length, done: counted.filter((r) => r.states[n] === 'done').length };
        });
        const done = days.reduce((sum, d) => sum + d.done, 0);
        return (
          <div className="hs-week">
            <ul className="hs-list">{rows.map((r) => <li key={r.h.id} data-on={r.done || undefined} style={colour(r)}><Name r={r} /><Streak r={r} /><Tick home={home} r={r} /></li>)}</ul>
            <div className="hs-chart">
              <div className="big-line"><b>{done} of {days.reduce((sum, d) => sum + d.all, 0)}</b><span className="sub">check-ins since Monday</span></div>
              <div className="hs-bars">{days.map((d, n) => <span key={n} data-today={n === weekday(home.today) || undefined} title={d.all ? `${d.done} of ${d.all}` : undefined}><u><i style={{ height: d.all ? `${(d.done / d.all) * 100}%` : 0 }} /></u>{LETTERS[n]}</span>)}</div>
            </div>
          </div>
        );
      }}
    </HabitCard>
  );
}

function Cards({ home }: { home: Home }) {
  return (
    <HabitCard home={home}>
      {(rows) => (
        <ul className="hs-cards">
          {rows.map((r) => (
            <li key={r.h.id} data-on={r.done || undefined} style={colour(r)}>
              <div><Name r={r} /><Tick home={home} r={r} /></div>
              <Bar r={r} />
              <div><span className="sub">{r.done ? 'Complete' : r.part ? 'In progress' : 'Not started'}</span><Streak r={r} /></div>
              <Parts home={home} h={r.h} />
            </li>
          ))}
        </ul>
      )}
    </HabitCard>
  );
}

export const habits: Widget = {
  topic: 'Habits', about: 'Tick today, fix the last days, see your streaks', styles: [
    { id: 'graph', name: 'Graph', View: Habits },
    { id: 'circles', name: 'Circles', View: Circles, about: 'One big button for each habit' },
    { id: 'list', name: 'List', View: List, about: 'A row for each habit, with its amount or steps' },
    { id: 'week', name: 'List and week', View: WeekChart, about: 'Your habits beside how the week is going' },
    { id: 'cards', name: 'Cards', View: Cards, about: 'A small card for each habit' },
  ],
};
