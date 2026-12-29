'use client';
import { useEffect, useRef, useState } from 'react';
import { BookOpen, BookOpenText, Check, ChevronRight, CircleDot, Dumbbell, Footprints, GlassWater, Hand, Languages, NotebookPen, Plus, Sparkles, PersonStanding, Timer, Wallet } from 'lucide-react';
import { doneThisWeek, habitTarget, isDone, isScheduled, MILESTONES, parseHabit, type Habit } from '@lifeos/shared';
import { Burst } from '@/components/Burst';
import { Roll } from '@/components/Roll';
import { reduced, useHold } from '@/lib/motion';
import type { HabitsView } from './HabitsApp';

const DAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const fmt = (n: number) => String(Math.round(n * 100) / 100);

function habitIcon(h: Habit) {
  const props = { size: 21, strokeWidth: 1.8, 'aria-hidden': true as const };
  const name = h.name.toLowerCase();
  if (/water|hydrat/.test(name)) return <GlassWater {...props} />;
  if (/stretch|yoga|pilates/.test(name)) return <PersonStanding {...props} />;
  if (/gym|workout|strength/.test(name)) return <Dumbbell {...props} />;
  if (/walk|run|steps/.test(name)) return <Footprints {...props} />;
  if (/skin|wash/.test(name)) return <Sparkles {...props} />;
  if (/korean|language/.test(name)) return <Languages {...props} />;
  if (/read|book/.test(name)) return <BookOpen {...props} />;
  if (/journal|write/.test(name)) return <NotebookPen {...props} />;
  if (/focus|meditat/.test(name)) return <Timer {...props} />;
  switch (h.attribute) {
    case 'intelligence': return <BookOpenText {...props} />;
    case 'creativity': return <Sparkles {...props} />;
    case 'financial': return <Wallet {...props} />;
    case 'vitality': return <Hand {...props} />;
    default: return <CircleDot {...props} />;
  }
}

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
  const daily = habits.filter((h) => h.schedule !== 'weekly' && isScheduled(h, today));
  const doneCount = daily.filter((h) => isDone(h, value(h.id, today))).length;
  const weekly = habits.filter((h) => h.schedule === 'weekly');
  const other = habits.filter((h) => h.schedule !== 'weekly' && !isScheduled(h, today));

  return (
    <section className="today-box" aria-label="Today">
      <div className="journal-today-head">
        <div><h2>Today&apos;s habits</h2><span className="sub">One check-in at a time.</span></div>
        <div className="journal-completion"><strong>{doneCount}<span> / {daily.length}</span></strong><span className="sub">daily habits</span></div>
      </div>
      {daily.length > 0 && <div className="journal-progress" aria-label={`${doneCount} of ${daily.length} daily habits complete`}><i style={{width: `${doneCount / daily.length * 100}%`}} /></div>}
      {daily.length > 0 && <div className="tiles">{daily.map((h) => <Tile key={h.id} h={h} {...p} />)}</div>}
      {weekly.length > 0 && <><h3 className="journal-section-title">Flexible this week</h3><div className="tiles">{weekly.map((h) => <Tile key={h.id} h={h} {...p} />)}</div></>}
      {other.length > 0 && <><h3 className="journal-section-title">Not scheduled today</h3><div className="tiles">{other.map((h) => <Tile key={h.id} h={h} {...p} />)}</div></>}
      {!habits.length && <div className="empty">No habits yet. Add one below, for example <span className="m">Gym 3x a week</span> or <span className="m">Read 20 pages on weekdays</span>.</div>}
      <form className="add-habit" onSubmit={p.onAdd}>
        <Plus aria-hidden size={18} strokeWidth={1.8} />
        <label style={{ flex: 1, display: 'flex' }}>
          <span className="sr-only">New habit</span>
          <input value={p.draft} onChange={(e) => p.setDraft(e.target.value)} placeholder="Add a habit, e.g. Read 20 pages" title="Try Stretch every day, Gym 3x a week, Read 20 pages, or Skincare AM: cleanse, spf PM: cleanse" />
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

  const bottles = h.kind === 'amount' && /bottles?/.test(h.unit ?? '') && Number.isInteger(h.target) && h.target > 0 && h.target <= 8 && Number.isInteger(v);
  return (
    <div className={`tile journal-habit-row${h.kind === 'steps' ? ' routine-row' : h.kind === 'amount' ? ' amount-row' : ''}${resting || offToday ? ' dim' : ''}`} aria-current={selectedId === h.id}
      style={{ '--habit-color': color } as React.CSSProperties}>
      {burst > 0 && <Burst key={burst} color={color} />}
      <button className="journal-habit-name" onClick={() => actions.open(h.id)} aria-label={`Edit ${h.name}`}>
        <span className="habit-symbol">{habitIcon(h)}</span>
        <span className="habit-copy"><span className="name">{h.name}</span><span className="habit-meta">{meta}</span></span>
      </button>
      <span className="journal-streak" title={`${s.count} ${s.unit}${s.count === 1 ? '' : 's'} streak`}><Roll value={s.count} /> {s.unit === 'week' ? 'wk' : 'd'}<span className="streak-caption"> streak</span></span>
      <button className="tick journal-tick" aria-label={`${done ? 'Undo' : 'Done'}: ${h.name}`} aria-pressed={done}
        onClick={() => actions.toggle(h, today)}>{done && <Check size={16} strokeWidth={2.2} aria-hidden />}</button>
      {h.kind === 'amount' && (
        <div className="journal-amount">
          <div className="journal-meter">
            {bottles ? <div className="journal-bottles" aria-hidden>{Array.from({length: h.target}, (_, i) => <svg key={i} viewBox="0 0 18 28" className={i < v ? 'filled' : ''}><path d="M7 2h4v5l3 4v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V11l3-4z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round"/><path d="M6 13h6v10H6z" fill="currentColor" opacity={i < v ? 0.88 : 0.08}/></svg>)}</div> : <div className="journal-amount-bar" aria-hidden><i style={{width:`${fill * 100}%`}} /></div>}
            <span className="journal-value"><Roll value={v} text={fmt(v)} /> / {fmt(h.target)} <span>{h.unit}</span></span>
          </div>
          <div className="stepper" role="group" aria-label={`${h.name} amount`} onClick={stop}>
            <button aria-label={`Less ${h.name}`} {...less}>−</button>
            <button aria-label={`More ${h.name}`} {...more}>+</button>
          </div>
        </div>
      )}
      {weekly && h.kind === 'check' && <div className="journal-weekly-meter" aria-label={`${thisWeek} of ${h.timesPerWeek} weekly check-ins`}>
        {Array.from({ length: h.timesPerWeek ?? 0 }, (_, i) => <i key={i} data-filled={i < thisWeek} />)}
      </div>}
      {h.kind === 'steps' && (
        <div className="journal-steps" onClick={stop}>
          {[...new Set(h.steps!.map((x) => x.group))].map((group) => (
            <div key={group} role="group" aria-label={`${h.name} ${group}`} className="journal-step-group">
              <span className="habit-meta">{group}</span>
              {h.steps!.map((st, i) => st.group !== group ? null : (
                <button key={i} className="step-chip" aria-pressed={steps[i]} onClick={() => actions.toggleStep(h, i)}>
                  {steps[i] && <Check size={12} strokeWidth={2} aria-hidden />} {st.name}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
      <button className="journal-edit" aria-label={`Open settings for ${h.name}`} onClick={() => actions.open(h.id)}><ChevronRight size={16} strokeWidth={1.8} /></button>
    </div>
  );
}
