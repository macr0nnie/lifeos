'use client';
import { useEffect, useRef, useState } from 'react';
import { Check, Sprout } from 'lucide-react';
import { DAY_NAMES, doneThisWeek, habitTarget, isDone, isScheduled, MILESTONES, parseHabit, type Habit, type Streak } from '@lifeos/shared';
import { Burst } from '@/components/Burst';
import { Empty } from '@/components/Empty';
import { CardHead } from '@/components/CardHead';
import { Roll } from '@/components/Roll';
import { HABIT_IDEAS } from '@/lib/habit-ideas';
import { useAppSettings } from '@/lib/app-settings';
import { reduced, useHold } from '@/lib/motion';
import type { HabitActions, HabitsView } from './HabitsApp';

const DAY = DAY_NAMES.map((d) => d.slice(0, 3));
const stop = (e: React.SyntheticEvent) => e.stopPropagation();
const fmt = (n: number) => String(Math.round(n * 100) / 100);

export function scheduleLabel(h: Habit) {
  if (h.schedule === 'weekly') return `${h.timesPerWeek}× a week`;
  if (h.schedule === 'daily') return 'Every day';
  const w = h.weekdays ?? [];
  return w.length === 5 && w.every((d) => d < 5) ? 'Weekdays' : w.map((d) => DAY[d]).join(', ');
}

export interface Props extends HabitsView { draft: string; setDraft: (v: string) => void; onAdd: (e: React.FormEvent) => void; onIdea: (idea: (typeof HABIT_IDEAS)[number]) => void }

export function Tiles(p: Props) {
  const { habits, today, value } = p;
  const doneCount = habits.filter((h) => isDone(h, value(h.id, today))).length;

  return (
    <section className="today-box" aria-label="Today">
      <div className="head"><CardHead id="h-today" icon={Sprout} color="green" title="Today" note={habits.length > 0 && `${doneCount} of ${habits.length} done`} /></div>
      {habits.length > 0 && <div className="tiles">{habits.map((h) => <Tile key={h.id} h={h} {...p} />)}</div>}
      <Starters {...p} />
      <AddHabit {...p} />
    </section>
  );
}

/** What stands in for the list while there are few habits. */
export function Starters({ habits, onIdea }: Props) {
  const { app } = useAppSettings();
  const ideas = app.plain && habits.length < 3 ? HABIT_IDEAS.filter((i) => !habits.some((h) => h.name === i.name)) : [];
  return (
    <>
      {!habits.length && <div className="empty"><Empty start="Add a habit" field="new-habit">Habits you want to keep are ticked here each day. Write one the way you say it, for example <span className="m">Gym 3x a week</span>.</Empty></div>}
      {ideas.length > 0 && <div className="pills habit-ideas" role="group" aria-label="Ready-made habits"><span className="sub">Tap to add</span>{ideas.map((i) => <button key={i.name} className="pill" onClick={() => onIdea(i)}>{i.name}</button>)}</div>}
    </>
  );
}

export function AddHabit(p: Props) {
  const parsed = parseHabit(p.draft);
  const chips = p.draft.trim()
    ? [parsed.schedule === 'weekly' && `${parsed.timesPerWeek}× a week${parsed.capped ? ' is the most' : ''}`, parsed.schedule === 'weekdays' && parsed.weekdays!.map((d) => DAY[d]).join(', '),
       parsed.kind === 'amount' && `Goal ${parsed.target} ${parsed.unit}`, parsed.kind === 'steps' && `${parsed.steps!.length} steps`].filter(Boolean)
    : [];
  return (
    <form className="add-habit" onSubmit={p.onAdd}>
      <span aria-hidden style={{ width: 26, height: 26, borderRadius: '50%', border: '2px dashed var(--overlay1)', flexShrink: 0 }} />
      <label style={{ flex: 1, display: 'flex' }}>
        <span className="sr-only">New habit</span>
        <input id="new-habit" enterKeyHint="done" value={p.draft} onChange={(e) => p.setDraft(e.target.value)} placeholder="New habit, e.g. Stretch every day · Gym 3x a week · Read 20 pages · Skincare AM: cleanse, spf PM: cleanse" />
      </label>
      {chips.map((c) => <span key={c as string} className="chip pop">{c}</span>)}
      <button type="submit" className="btn p">Add</button>
    </form>
  );
}

/** Everything a habit shows about today, for every look. */
export function useHabitToday(h: Habit, { today, rest, value, stepsDone, history, streaks }: HabitsView) {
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

  return { color, v, done, s, weekly, resting, offToday, steps, fill, meta, burst };
}

export function Tick({ h, done, color, onClick }: { h: Habit; done: boolean; color: string; onClick: (e: React.MouseEvent) => void }) {
  return (
    <button className="tick" aria-label={`${done ? 'Undo' : 'Done'}: ${h.name}`} aria-pressed={done} style={{ borderColor: color, background: done ? color : 'transparent' }} onClick={onClick}>
      {done && <Check size={13} strokeWidth={3} />}
    </button>
  );
}

export function StreakCount({ s }: { s: Streak }) {
  return <span className="m" style={{ fontSize: 12 }} title={`${s.count} ${s.unit}${s.count === 1 ? '' : 's'} streak`}><Roll value={s.count} /> {s.unit === 'week' ? 'wk' : 'd'}</span>;
}

export function Amount({ h, v, actions }: { h: Habit; v: number; actions: HabitActions }) {
  const less = useHold(() => actions.bump(h, -1));
  const more = useHold(() => actions.bump(h, 1));
  return (
    <div className="stepper" role="group" aria-label={`${h.name} amount`} onClick={stop}>
      <button aria-label={`Less ${h.name}`} {...less}>−</button>
      <span className="m"><Roll value={v} text={fmt(v)} /> of {fmt(h.target)} {h.unit}</span>
      <button aria-label={`More ${h.name}`} {...more}>+</button>
    </div>
  );
}

export function Steps({ h, steps, color, actions }: { h: Habit; steps: boolean[]; color: string; actions: HabitActions }) {
  return (
    <div className="tile-steps" onClick={stop}>
      {[...new Set(h.steps!.map((x) => x.group))].map((group) => (
        <div key={group} role="group" aria-label={`${h.name} ${group}`}>
          <span className="m sub">{group}</span>
          {h.steps!.map((st, i) => st.group !== group ? null : (
            <button key={i} className="step-chip" aria-pressed={steps[i]} onClick={() => actions.toggleStep(h, i)}
              style={steps[i] ? { background: `color-mix(in srgb, ${color} 30%, transparent)`, borderColor: color, color: 'var(--text)' } : undefined}>
              {st.name}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}

function Tile({ h, ...view }: { h: Habit } & HabitsView) {
  const { today, selectedId, actions } = view;
  const { color, v, done, s, resting, offToday, steps, fill, meta, burst } = useHabitToday(h, view);

  return (
    <div className={`tile${h.kind === 'steps' ? ' wide' : ''}${resting || offToday ? ' dim' : ''}`} aria-current={selectedId === h.id} onClick={() => actions.open(h.id)}
      data-done={done || undefined}>
      <i className="fill" aria-hidden style={{ transform: `scaleY(${fill})`, background: `color-mix(in srgb, ${color} 24%, transparent)` }} />
      {burst > 0 && <Burst key={burst} color={color} />}
      <div className="body">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Tick h={h} done={done} color={color} onClick={(e) => { stop(e); actions.toggle(h, today); }} />
          <StreakCount s={s} />
        </div>
        <button className="name" aria-label={`Open ${h.name} details`} style={{ color: done ? 'var(--muted)' : undefined }}>{h.name}</button>
        <span className="sub" style={{ fontSize: 11 }}>{meta}</span>
        {h.kind === 'amount' && <Amount h={h} v={v} actions={actions} />}
        {h.kind === 'steps' && <Steps h={h} steps={steps} color={color} actions={actions} />}
      </div>
    </div>
  );
}
