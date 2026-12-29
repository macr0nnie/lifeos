'use client';
import { useEffect, useRef, useState } from 'react';
import { Check, ChevronRight, ListChecks, Plus, Flame, PersonStanding, GlassWater, BookOpen, Sparkles, Footprints, Languages, Dumbbell, NotebookPen, CalendarCheck, Timer, Pill, Moon, Coffee, Heart, CircleGauge } from 'lucide-react';
import { doneThisWeek, habitTarget, isDone, isScheduled, MILESTONES, parseHabit, type Habit } from '@lifeos/shared';
import { Burst } from '@/components/Burst';
import { Roll } from '@/components/Roll';
import { reduced, useHold } from '@/lib/motion';
import type { HabitsView } from './HabitsApp';

const DAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const fmt = (n: number) => String(Math.round(n * 100) / 100);

// Match semantic intent, never the completion status. Unknown names get a neutral habit icon.
function habitIcon(h: Habit) {
  const name = h.name.toLowerCase();
  if (/stretch|yoga|mobility|pilates/.test(name)) return PersonStanding;
  if (/water|hydrat|bottle/.test(name)) return GlassWater;
  if (/read|book|pages/.test(name)) return BookOpen;
  if (/skin|cleanser|spf|routine.*beauty/.test(name)) return Sparkles;
  if (/walk|steps|hike|run|jog/.test(name)) return Footprints;
  if (/korean|language|spanish|french|japanese|duolingo/.test(name)) return Languages;
  if (/gym|workout|weights|lift|exercise|strength/.test(name)) return Dumbbell;
  if (/journal|write|diary|gratitude/.test(name)) return NotebookPen;
  if (/sleep|bedtime|wind down/.test(name)) return Moon;
  if (/medic|vitamin|supplement/.test(name)) return Pill;
  if (/coffee|tea/.test(name)) return Coffee;
  if (/meditat|focus|study|pomodoro/.test(name)) return Timer;
  if (/health|mindful|self care/.test(name)) return Heart;
  return h.kind === 'steps' ? ListChecks : h.kind === 'amount' ? CircleGauge : CalendarCheck;
}

// Keep the reading/tab order: expand the card immediately before a wide routine
// when a compact two-column mobile run would otherwise leave an empty slot.
function mobileWideIds(habits: Habit[]) {
  const wide = new Set<string>();
  let run: Habit[] = [];
  const finish = () => { if (run.length % 2) wide.add(run[run.length - 1]!.id); run = []; };
  for (const h of habits) {
    if (h.kind === 'steps') { finish(); wide.add(h.id); }
    else run.push(h);
  }
  finish();
  return wide;
}

export function scheduleLabel(h: Habit) {
  if (h.schedule === 'weekly') return `${h.timesPerWeek}× a week`;
  if (h.schedule === 'daily') return 'Every day';
  const w = h.weekdays ?? [];
  return w.length === 5 && w.every((d) => d < 5) ? 'Weekdays' : w.map((d) => DAY[d]).join(', ');
}

interface Props extends HabitsView { draft: string; setDraft: (v: string) => void; onAdd: (e: React.FormEvent) => void }

export function Tiles(p: Props) {
  const { habits } = p;
  const mobileWide = mobileWideIds(habits);
  const parsed = parseHabit(p.draft);
  const chips = p.draft.trim()
    ? [parsed.schedule === 'weekly' && `${parsed.timesPerWeek}× a week${parsed.capped ? ' is the most' : ''}`, parsed.schedule === 'weekdays' && parsed.weekdays!.map((d) => DAY[d]).join(', '),
       parsed.kind === 'amount' && `Goal ${parsed.target} ${parsed.unit}`, parsed.kind === 'steps' && `${parsed.steps!.length} steps`].filter(Boolean)
    : [];


  return (
    <section className="today-box" aria-label="Today">
      <div className="head"><div><h2>Your rituals</h2></div><span className="ritual-total"><ListChecks size={16} aria-hidden /> {habits.length} habits</span></div>
      {habits.length > 0 && <div className="tiles">{habits.map((h) => <Tile key={h.id} h={h} mobileWide={mobileWide.has(h.id)} {...p} />)}</div>}
      {!habits.length && <div className="empty">No habits yet. Add one below, for example <span className="m">Gym 3x a week</span> or <span className="m">Read 20 pages on weekdays</span>.</div>}
      <form className="add-habit" onSubmit={p.onAdd}>
        <span className="ritual-add-icon" aria-hidden><Plus size={20} /></span>
        <label style={{ flex: 1, display: 'flex' }}>
          <span className="sr-only">New habit</span>
          <input value={p.draft} onChange={(e) => p.setDraft(e.target.value)} placeholder="New habit, e.g. Read 20 pages" />
        </label>
        {chips.map((c) => <span key={c as string} className="chip pop">{c}</span>)}
        <button type="submit" className="btn p" >Add</button>
      </form>
    </section>
  );
}

function Tile({ h, mobileWide, today, rest, value, stepsDone, history, streaks, selectedId, actions }: { h: Habit; mobileWide: boolean } & HabitsView) {
  const Icon = habitIcon(h);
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
    <div className={`tile kind-${h.kind}${h.kind === 'steps' ? ' wide' : ''}${mobileWide ? ' mobile-wide' : ''}${resting || offToday ? ' dim' : ''}`} aria-current={selectedId === h.id} onClick={() => actions.open(h.id)}
      style={{ '--ritual-color': color } as React.CSSProperties}>
      {burst > 0 && <Burst key={burst} color={color} />}
      <div className="body">
        <div className="ritual-tile-top">
          <span className="ritual-symbol" aria-hidden><Icon size={21} strokeWidth={1.8} /></span>
          <div className="ritual-title"><button className="ritual-name" onClick={(e) => {stop(e); actions.open(h.id);}}>{h.name}<ChevronRight size={16} aria-hidden /></button><span className="ritual-meta">{meta}</span></div>
          <button className="tick" aria-label={`${done ? 'Undo' : 'Done'}: ${h.name}`} aria-pressed={done} style={{ borderColor: color, background: done ? color : 'transparent' }}
            onClick={(e) => { stop(e); actions.toggle(h, today); }}>
            {done && <Check size={18} strokeWidth={2.5} />}
          </button>
        </div>
        <div className="ritual-meter" aria-hidden="true"><i style={{ width: `${fill * 100}%` }} /></div>
        <div className="ritual-status"><span>{done ? 'Complete' : offToday ? 'Off day' : resting ? 'Rest day' : weekly ? 'This week' : v > 0 ? 'In progress' : 'Not started'}</span><span className="ritual-streak" title={`${s.count} ${s.unit}${s.count === 1 ? '' : 's'} streak`}><Flame size={14} aria-hidden /><Roll value={s.count} /> {s.unit === 'week' ? 'wk' : 'd'}</span></div>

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

