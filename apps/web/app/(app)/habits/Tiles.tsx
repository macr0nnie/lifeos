'use client';
import { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { doneThisWeek, habitTarget, isDone, isScheduled, MILESTONES, parseHabit, type Habit } from '@lifeos/shared';
import { Burst } from '@/components/Burst';
import { Roll } from '@/components/Roll';
import { reduced, useHold } from '@/lib/motion';
import type { HabitsView } from './HabitsApp';

const DAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const fmt = (n: number) => String(Math.round(n * 100) / 100);

export function scheduleLabel(h: Habit) {
  if (h.schedule === 'weekly') return `${h.timesPerWeek}× a week`;
  if (h.schedule === 'daily') return 'Every day';
  const w = h.weekdays ?? [];
  return w.length === 5 && w.every((d) => d < 5) ? 'Weekdays' : w.map((d) => DAY[d]).join(', ');
}

interface Props extends HabitsView { draft: string; setDraft: (v: string) => void; onAdd: (e: React.FormEvent) => void }

export function Tiles(p: Props) {
  const { habits, today, value } = p;
  const parsed = parseHabit(p.draft);
  const chips = p.draft.trim()
    ? [parsed.schedule === 'weekly' && `${parsed.timesPerWeek}× a week${parsed.capped ? ' is the most' : ''}`, parsed.schedule === 'weekdays' && parsed.weekdays!.map((d) => DAY[d]).join(', '),
       parsed.kind === 'amount' && `Goal ${parsed.target} ${parsed.unit}`, parsed.kind === 'steps' && `${parsed.steps!.length} steps`].filter(Boolean)
    : [];
  const doneCount = habits.filter((h) => isDone(h, value(h.id, today))).length;

  return (
    <section className="today-box" aria-label="Today">
      <div className="head"><span className="lab" style={{ flex: 1 }}>Today</span><span className="m sub" style={{ fontSize: 11.5 }}>{doneCount} of {habits.length} done</span></div>
      {habits.length > 0 && <div className="tiles">{habits.map((h) => <Tile key={h.id} h={h} {...p} />)}</div>}
      {!habits.length && <div className="empty">No habits yet. Add one below, for example <span className="m">Gym 3x a week</span> or <span className="m">Read 20 pages on weekdays</span>.</div>}
      <form className="add-habit" onSubmit={p.onAdd}>
        <span aria-hidden style={{ width: 26, height: 26, borderRadius: '50%', border: '2px dashed var(--overlay1)', flexShrink: 0 }} />
        <label style={{ flex: 1, display: 'flex' }}>
          <span className="sr-only">New habit</span>
          <input enterKeyHint="done" value={p.draft} onChange={(e) => p.setDraft(e.target.value)} placeholder="New habit, e.g. Stretch every day · Gym 3x a week · Read 20 pages · Skincare AM: cleanse, spf PM: cleanse" />
        </label>
        {chips.map((c) => <span key={c as string} className="chip pop">{c}</span>)}
        <button type="submit" className="btn p">Add</button>
      </form>
    </section>
  );
}

/** Mouse keeps immediate hold-to-repeat. A touch starts on release, or after a deliberate
 * hold, so scrolling from a button does not accidentally log water. */
function useHabitStep(fn: () => void) {
  const desktop = useHold(fn);
  const latest = useRef(fn);
  useEffect(() => { latest.current = fn; });
  const touch = useRef({ active: false, held: false, wait: undefined as ReturnType<typeof setTimeout> | undefined, every: undefined as ReturnType<typeof setInterval> | undefined });
  const stop = () => { clearTimeout(touch.current.wait); clearInterval(touch.current.every); };
  useEffect(() => stop, []);
  return {
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      stop();
      const t = touch.current;
      t.active = e.pointerType === 'touch'; t.held = false;
      if (!t.active) { desktop.onPointerDown(e); return; }
      if (!e.isPrimary) { t.active = false; return; }
      t.wait = setTimeout(() => {
        t.held = true; latest.current();
        t.every = setInterval(() => latest.current(), 110);
      }, 400);
    },
    onPointerUp: () => { stop(); desktop.onPointerUp(); },
    onPointerLeave: () => { stop(); desktop.onPointerLeave(); },
    onPointerCancel: () => { stop(); touch.current.active = false; desktop.onPointerCancel(); },
    onClick: (e: React.MouseEvent<HTMLButtonElement>) => {
      const t = touch.current;
      if (!t.active) { desktop.onClick(e); return; }
      t.active = false;
      if (!t.held || e.detail === 0) latest.current();
    },
  };
}

function Tile({ h, today, rest, value, stepsDone, history, streaks, selectedId, actions }: { h: Habit } & HabitsView) {
  const color = `var(--${h.color})`;
  const v = value(h.id, today);
  const done = isDone(h, v);
  const s = streaks.get(h.id)!;
  const weekly = h.schedule === 'weekly';
  const thisWeek = weekly ? doneThisWeek(h, history(h.id).values, today) : 0;
  const resting = rest.has(today) && !weekly;
  const offToday = !isScheduled(h, today);
  const steps = h.kind === 'steps' ? (stepsDone(h.id, today) ?? h.steps!.map(() => false)) : [];
  const fill = h.kind === 'steps' ? steps.filter(Boolean).length / steps.length : weekly ? Math.min(1, thisWeek / (h.timesPerWeek ?? 1)) : Math.min(1, v / habitTarget(h));
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  const less = useHabitStep(() => actions.bump(h, -1));
  const more = useHabitStep(() => actions.bump(h, 1));
  // A small burst of dots in the habit's colour when a tick reaches 7, 30 or 100.
  const [burst, setBurst] = useState(0);
  const lastCount = useRef(s.count);
  useEffect(() => {
    const grew = s.count > lastCount.current;
    lastCount.current = s.count;
    if (!grew || !MILESTONES.some((m) => m.streak === s.count) || reduced()) return;
    setBurst(Date.now());
    const t = setTimeout(() => setBurst(0), 600);
    return () => clearTimeout(t);
  }, [s.count]);

  const meta = weekly ? `${thisWeek} of ${h.timesPerWeek} this week` : resting ? 'Resting, streak is safe' : offToday ? 'Not scheduled today' : scheduleLabel(h);

  return (
    <div className={`tile${h.kind === 'steps' ? ' wide' : ''}${resting || offToday ? ' dim' : ''}`} aria-current={selectedId === h.id} onClick={() => actions.open(h.id)}
      style={{ borderColor: selectedId === h.id ? undefined : done ? color : undefined }}>
      <i className="fill" aria-hidden style={{ transform: `scaleY(${fill})`, background: `color-mix(in srgb, ${color} 24%, transparent)` }} />
      {burst > 0 && <Burst key={burst} color={color} />}
      <div className="body">
        <div className="tile-controls" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <button className="tick" aria-label={`${done ? 'Undo' : 'Done'}: ${h.name}`} aria-pressed={done} style={{ borderColor: color, background: done ? color : 'transparent' }}
            onClick={(e) => { stop(e); actions.toggle(h, today); }}>
            {done && <Check size={13} strokeWidth={3} />}
          </button>
          <span className="m" style={{ fontSize: 12, color: s.count ? 'var(--text)' : 'var(--muted)' }} title={`${s.count} ${s.unit}${s.count === 1 ? '' : 's'} streak`}>
            <Roll value={s.count} /> {s.unit === 'week' ? 'wk' : 'd'}
          </span>
        </div>
        <button type="button" className="plain name" aria-label={`Open ${h.name} details`} aria-expanded={selectedId === h.id} style={{ color: done ? 'var(--muted)' : undefined }} onClick={(e) => { stop(e); actions.open(h.id); }}>{h.name}</button>
        <span className="sub tile-meta" style={{ fontSize: 11 }}>{meta}</span>

        {h.kind === 'amount' && (
          <div className="stepper" role="group" aria-label={`${h.name} amount`} onClick={stop}>
            <button aria-label={`Less ${h.name}`} {...less}>−</button>
            <span className="m" style={{ flex: 1, textAlign: 'center', fontSize: 12 }}><Roll value={v} text={fmt(v)} /> / {fmt(h.target)} {h.unit}</span>
            <button aria-label={`More ${h.name}`} {...more}>+</button>
          </div>
        )}

        {h.kind === 'steps' && (
          <div className="tile-steps" style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }} onClick={stop}>
            {[...new Set(h.steps!.map((x) => x.group))].map((group) => (
              <div key={group} role="group" aria-label={`${h.name} ${group}`} style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
                <span className="m sub" style={{ width: 24, fontSize: 11 }}>{group}</span>
                {h.steps!.map((st, i) => st.group !== group ? null : (
                  <button key={i} className="step-chip" aria-pressed={steps[i]} onClick={() => actions.toggleStep(h, i)}
                    style={steps[i] ? { background: `color-mix(in srgb, ${color} 30%, transparent)`, borderColor: color, color: 'var(--text)' } : undefined}>
                    {st.name}
                  </button>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

