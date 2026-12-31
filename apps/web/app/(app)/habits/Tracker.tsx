'use client';
import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import { canEditDay, dayState, doneThisWeek, isDone, isScheduled, weekday, type DayState, type Habit, type IsoDate } from '@lifeos/shared';
import { showDate } from '@/lib/dates';
import type { HabitsView } from './HabitsApp';

const DOT: Record<DayState, (color: string) => CSSProperties> = {
  done: (c) => ({ background: c }),
  part: (c) => ({ background: `linear-gradient(color-mix(in srgb, ${c} 20%, var(--surface0)) 50%, ${c} 50%)` }),
  saver: () => ({ border: '2px dashed var(--peach)' }),
  rest: () => ({ width: 10, height: 3, borderRadius: 2, background: 'var(--muted)' }),
  missed: (c) => ({ background: `color-mix(in srgb, ${c} 20%, var(--surface0))` }),
  open: () => ({ background: 'var(--surface0)', boxShadow: 'inset 0 0 0 2px var(--surface2)' }),
  off: () => ({ width: 5, height: 5, borderRadius: '50%', background: 'var(--surface1)' }),
  before: () => ({ width: 5, height: 5, borderRadius: '50%', background: 'var(--surface1)' }),
  future: () => ({ width: 5, height: 5, borderRadius: '50%', background: 'var(--surface1)' }),
};
const WORD: Record<DayState, string> = {
  done: 'done', part: 'partly done', saver: 'missed, saver used', rest: 'rest day', missed: 'missed', open: 'not done', off: 'not scheduled', before: 'before this habit', future: 'not yet',
};

export function monthDays(today: IsoDate): IsoDate[] {
  const [y, m] = today.split('-').map(Number);
  const count = new Date(Date.UTC(y!, m!, 0)).getUTCDate();
  return Array.from({ length: count }, (_, i) => `${today.slice(0, 8)}${String(i + 1).padStart(2, '0')}`);
}

// "21 / 23": days done out of the days that counted so far this month (today only once it is done).
export function monthScore(h: Habit, view: HabitsView) {
  const { today, value, rest, history } = view;
  if (h.schedule === 'weekly') return `${doneThisWeek(h, history(h.id).values, today)} / ${h.timesPerWeek} wk`;
  let done = 0;
  let due = 0;
  for (const d of monthDays(today)) {
    if (d > today || !isScheduled(h, d) || rest.has(d)) continue;
    const ok = isDone(h, value(h.id, d));
    if (d === today && !ok) continue;
    due++;
    if (ok) done++;
  }
  return `${done} / ${due}`;
}

export function Tracker(view: HabitsView) {
  const { habits, today, history, streaks, actions } = view;
  const days = monthDays(today);
  const month = showDate(today, { month: 'long' });
  const grid = useRef<HTMLDivElement>(null);
  // On a phone the month scrolls sideways: start with today near the right edge.
  useLayoutEffect(() => {
    const box = grid.current!;
    box.scrollLeft = box.querySelector<HTMLElement>('.today')!.offsetLeft + 40 - box.clientWidth;
  }, []);

  return (
    <section className="paper" aria-label={`${month} tracker`}>
      <div className="paper-head">
        <span className="m big-date">{Number(today.slice(8))}</span>
        <div style={{ flex: 1 }}>
          <b>{month}</b>
          <div className="sub">Tap any of the last 7 days to fix it. Older days are locked.</div>
        </div>
        <div className="legend">
          {(['done', 'part', 'saver', 'rest'] as const).map((s) => (
            <span key={s}><i style={{ ...DOT[s]('var(--green)') }} />{s}</span>
          ))}
        </div>
      </div>
      <div ref={grid} className="tracker" role="table" aria-label={`Habit history for ${month}`}>
        <div className="row head" role="row">
          <span className="lab" role="columnheader" style={{ width: 170, flexShrink: 0 }}>Habit</span>
          {days.map((d) => (
            <span key={d} role="columnheader" className={`num${weekday(d) === 0 ? ' monday' : ''}${d === today ? ' today' : ''}`} style={d === today ? { color: 'var(--mauve-text)', fontWeight: 700 } : undefined}>{Number(d.slice(8))}</span>
          ))}
          <span className="lab" role="columnheader" style={{ width: 72, flexShrink: 0, textAlign: 'right' }}>Month</span>
        </div>
        {habits.map((h) => {
          const color = `var(--${h.color})`;
          const hist = history(h.id);
          const bridged = streaks.get(h.id)!.bridged;
          return (
            <div key={h.id} className="row" role="row">
              <button role="rowheader" className="name" onClick={() => actions.open(h.id)}>
                <i style={{ width: 3, height: 16, borderRadius: 2, background: color, flexShrink: 0 }} /><span>{h.name}</span>
              </button>
              {days.map((d) => {
                const state = dayState(h, d, hist, bridged, today);
                const editable = canEditDay(d, today) && d >= h.startDate;
                return (
                  <button key={d} role="cell" className={`day-mark${editable ? ' edit' : ''}${weekday(d) === 0 ? ' monday' : ''}${d === today ? ' today' : ''}`}
                    aria-label={`${h.name}, ${Number(d.slice(8))} ${month}, ${WORD[state]}${editable || d > today ? '' : ', locked'}`}
                    disabled={!editable} onClick={() => actions.toggle(h, d)}>
                    <i style={DOT[state](color)} />
                  </button>
                );
              })}
              <span className="month" role="cell">{monthScore(h, view)}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
