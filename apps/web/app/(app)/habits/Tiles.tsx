'use client';
import { useEffect, useRef, useState } from 'react';
import { Check, ChevronRight, CircleCheck, ListChecks, Gauge, Plus, Flame } from 'lucide-react';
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
  const { habits } = p;
  const parsed = parseHabit(p.draft);
  const chips = p.draft.trim()
    ? [parsed.schedule === 'weekly' && `${parsed.timesPerWeek}× a week${parsed.capped ? ' is the most' : ''}`, parsed.schedule === 'weekdays' && parsed.weekdays!.map((d) => DAY[d]).join(', '),
       parsed.kind === 'amount' && `Goal ${parsed.target} ${parsed.unit}`, parsed.kind === 'steps' && `${parsed.steps!.length} steps`].filter(Boolean)
    : [];


  return (
    <section className="today-box" aria-label="Today">
      <div className="head"><div><h2>Your rituals</h2><span className="sub">Make each check-in your own.</span></div><span className="ritual-total"><ListChecks size={16} aria-hidden /> {habits.length} habits</span></div>
      {habits.length > 0 && <div className="tiles">{habits.map((h) => <Tile key={h.id} h={h} {...p} />)}</div>}
      {!habits.length && <div className="empty">No habits yet. Add one below, for example <span className="m">Gym 3x a week</span> or <span className="m">Read 20 pages on weekdays</span>.</div>}
      <form className="add-habit" onSubmit={p.onAdd}>
        <span className="ritual-add-icon" aria-hidden><Plus size={20} /></span>
        <label style={{ flex: 1, display: 'flex' }}>
          <span className="sr-only">New habit</span>
          <input value={p.draft} onChange={(e) => p.setDraft(e.target.value)} placeholder="New habit, e.g. Stretch every day · Gym 3x a week · Read 20 pages · Skincare AM: cleanse, spf PM: cleanse" />
        </label>
        {chips.map((c) => <span key={c as string} className="chip pop">{c}</span>)}
        <button type="submit" className="btn p" >Add</button>
      </form>
    </section>
  );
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
  const less = useHold(() => actions.bump(h, -1));
  const more = useHold(() => actions.bump(h, 1));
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
      style={{ '--ritual-color': color } as React.CSSProperties}>
      {burst > 0 && <Burst key={burst} color={color} />}
      <div className="body">
        <div className="ritual-tile-top">
          <span className="ritual-symbol" aria-hidden>{h.kind === 'steps' ? <ListChecks size={20} /> : h.kind === 'amount' ? <Gauge size={20} /> : <CircleCheck size={20} />}</span>
          <button className="tick" aria-label={`${done ? 'Undo' : 'Done'}: ${h.name}`} aria-pressed={done} style={{ borderColor: color, background: done ? color : 'transparent' }}
            onClick={(e) => { stop(e); actions.toggle(h, today); }}>
            {done && <Check size={18} strokeWidth={2.5} />}
          </button>
        </div>
        <button className="ritual-name" onClick={(e) => {stop(e); actions.open(h.id);}}>{h.name}<ChevronRight size={16} aria-hidden /></button>
        <span className="ritual-meta">{meta}</span>
        <div className="ritual-meter" aria-hidden="true"><i style={{ width: `${fill * 100}%` }} /></div>
        <div className="ritual-status"><span>{done ? 'Complete' : offToday ? 'Off day' : resting ? 'Rest day' : weekly ? `${thisWeek}/${h.timesPerWeek} this week` : 'In progress'}</span><span className="ritual-streak" title={`${s.count} ${s.unit}${s.count === 1 ? '' : 's'} streak`}><Flame size={14} aria-hidden /><Roll value={s.count} /> {s.unit === 'week' ? 'wk' : 'd'}</span></div>

        {h.kind === 'amount' && (
          <div className="stepper" role="group" aria-label={`${h.name} amount`} onClick={stop}>
            <button aria-label={`Less ${h.name}`} {...less}>−</button>
            <span className="m" style={{ flex: 1, textAlign: 'center', fontSize: 12 }}><Roll value={v} text={fmt(v)} /> / {fmt(h.target)} {h.unit}</span>
            <button aria-label={`More ${h.name}`} {...more}>+</button>
          </div>
        )}

        {h.kind === 'steps' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }} onClick={stop}>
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

