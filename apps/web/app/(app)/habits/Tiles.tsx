'use client';
import { useEffect, useRef, useState } from 'react';
import { Activity, BookOpen, CalendarCheck, Check, ChevronRight, Coins, Compass, Droplets, Dumbbell, Footprints, Languages, ListChecks, Minus, NotebookPen, PersonStanding, Plus, Repeat } from 'lucide-react';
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
  const checks = habits.filter(h => h.kind === 'check');
  const tracked = habits.filter(h => h.kind !== 'check');
  return (
    <section className="today-box" aria-label="Today">
      <div className="head"><h2>Today&apos;s rhythm</h2><div className="habit-day-count"><b>{doneCount}</b> of {habits.length} done <progress aria-label="Habits completed today" value={doneCount} max={Math.max(1,habits.length)}/></div></div>
      <form className="add-habit" onSubmit={p.onAdd}>
        <Plus size={19} aria-hidden/>
        <label><span className="sr-only">New habit</span><input enterKeyHint="done" value={p.draft} onChange={(e) => p.setDraft(e.target.value)} placeholder="Add a habit, e.g. Read 20 pages" /></label>
        <button type="submit" className="btn p">Add</button>
        {chips.length > 0 && <div className="habit-add-chips">{chips.map((c) => <span key={c as string} className="chip pop">{c}</span>)}</div>}
      </form>
      {!habits.length && <p className="sub">No habits yet. Try “Gym 3x a week” or “Skincare AM: cleanse, spf PM: cleanse”.</p>}
      {!!habits.length && <div className="habit-workspace" data-single={!checks.length || !tracked.length || undefined}>
        {!!checks.length && <section className="habit-list" aria-label="Daily and weekly check-ins"><h3>Check in <span className="sub">{checks.filter(h=>isDone(h,value(h.id,today))).length} of {checks.length}</span></h3>{checks.map(h => <Tile key={h.id} h={h} {...p} />)}</section>}
        {!!tracked.length && <section className="habit-list" aria-label="Amounts and routines"><h3>Track progress <span className="sub">{tracked.filter(h=>isDone(h,value(h.id,today))).length} of {tracked.length}</span></h3>{tracked.map(h => <Tile key={h.id} h={h} {...p} />)}</section>}
      </div>}
    </section>
  );
}

/** A touch changes an amount on release (or deliberate hold); a vertical scroll doesn't count. */
function useHabitStep(fn: () => void) {
  const desktop = useHold(fn);
  const latest = useRef(fn);
  useEffect(() => { latest.current = fn; });
  const touch = useRef({ active: false, held: false, wait: undefined as ReturnType<typeof setTimeout> | undefined, every: undefined as ReturnType<typeof setInterval> | undefined });
  const stop = () => { clearTimeout(touch.current.wait); clearInterval(touch.current.every); };
  useEffect(() => stop, []);
  return {
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      stop(); const t=touch.current; t.active=e.pointerType==='touch'; t.held=false;
      if(!t.active){desktop.onPointerDown(e);return;}
      if(!e.isPrimary){t.active=false;return;}
      t.wait=setTimeout(()=>{t.held=true;latest.current();t.every=setInterval(()=>latest.current(),110);},400);
    },
    onPointerUp: () => {stop();desktop.onPointerUp();}, onPointerLeave: () => {stop();desktop.onPointerLeave();},
    onPointerCancel: () => {stop();touch.current.active=false;desktop.onPointerCancel();},
    onClick: (e: React.MouseEvent<HTMLButtonElement>) => {const t=touch.current;if(!t.active){desktop.onClick(e);return;}t.active=false;if(!t.held||e.detail===0)latest.current();},
  };
}

/** Meaningful icons from the habit's stored type, unit, schedule or attribute; decoration only. */
function HabitIcon({h}:{h:Habit}) {
  const unit=(h.unit??'').toLowerCase(),name=h.name.toLowerCase();
  // Common explicit title words choose a decorative icon; unfamiliar titles use stored metadata.
  const Icon=h.kind==='steps'?ListChecks : h.kind==='amount'&&/bottle|water|ml|lit(er|re)|oz/.test(unit)?Droplets : h.kind==='amount'&&/page|chapter/.test(unit)?BookOpen : /\b(stretch|stretching|yoga|mobility)\b/.test(name)?PersonStanding : /\b(walk|walking|run|running|jog|hike)\b/.test(name)?Footprints : /\b(gym|lift|lifting|workout|strength|pilates)\b/.test(name)?Dumbbell : /\b(language|korean|japanese|spanish|french|german|mandarin|hindi|telugu)\b/.test(name)?Languages : h.schedule==='weekly'?CalendarCheck : h.attribute==='intelligence'?BookOpen : h.attribute==='creativity'?NotebookPen : h.attribute==='financial'?Coins : h.attribute==='exploration'?Compass : h.attribute==='discipline'?Repeat : Activity;
  return <Icon size={20} strokeWidth={1.8} aria-hidden/>;
}

function Tile({ h, today, rest, value, stepsDone, history, streaks, selectedId, actions }: { h: Habit } & HabitsView) {
  const color = `var(--${h.color})`;
  const v=value(h.id,today),done=isDone(h,v),s=streaks.get(h.id)!;
  const weekly=h.schedule==='weekly';
  const thisWeek=weekly?doneThisWeek(h,history(h.id).values,today):0;
  const resting=rest.has(today)&&!weekly,offToday=!isScheduled(h,today);
  const steps=h.kind==='steps'?(stepsDone(h.id,today)??h.steps!.map(()=>false)):[];
  const fill=h.kind==='steps'?steps.filter(Boolean).length/steps.length:weekly?Math.min(1,thisWeek/(h.timesPerWeek??1)):Math.min(1,v/habitTarget(h));
  const stop=(e:React.SyntheticEvent)=>e.stopPropagation();
  const less=useHabitStep(()=>actions.bump(h,-1)),more=useHabitStep(()=>actions.bump(h,1));
  const [burst,setBurst]=useState(0),lastCount=useRef(s.count);
  useEffect(()=>{const grew=s.count>lastCount.current;lastCount.current=s.count;if(!grew||!MILESTONES.some(m=>m.streak===s.count)||reduced())return;setBurst(Date.now());const t=setTimeout(()=>setBurst(0),600);return()=>clearTimeout(t);},[s.count]);
  const meta=weekly?`${thisWeek} of ${h.timesPerWeek} this week`:resting?'Resting, streak is safe':offToday?'Not scheduled today':scheduleLabel(h);
  return <article className="habit-entry" data-kind={h.kind} data-done={done||undefined} data-rest={resting||offToday||undefined} aria-current={selectedId===h.id} style={{'--habit-color':color} as React.CSSProperties}>
    {burst>0&&<Burst key={burst} color={color}/>}
    <div className="habit-entry-top">
      <button className="habit-open" type="button" aria-label={`Open ${h.name} details`} aria-expanded={selectedId===h.id} onClick={()=>actions.open(h.id)}>
        <span className="habit-icon"><HabitIcon h={h}/></span>
        <span className="habit-entry-copy"><b>{h.name}</b><span className="sub">{meta}</span></span><ChevronRight className="habit-chevron" size={15} aria-hidden/>
      </button>
      <span className="habit-streak" title={`${s.count} ${s.unit}${s.count===1?'':'s'} streak`}><Roll value={s.count}/> {s.unit==='week'?'wk':'d'}<span className="sub"> streak</span></span>
      <button className="habit-tick" type="button" aria-label={`${done?'Undo':'Done'}: ${h.name}`} aria-pressed={done} onClick={e=>{stop(e);actions.toggle(h,today);}}>{done?<Check size={20} strokeWidth={2.6}/>:<span aria-hidden/>}</button>
    </div>
    {weekly&&<div className="habit-week-steps" aria-label={`${thisWeek} of ${h.timesPerWeek} sessions this week`}>{Array.from({length:h.timesPerWeek??0},(_,i)=><span key={i} data-done={i<thisWeek||undefined}/>)}</div>}
    {h.kind==='amount'&&<div className="habit-amount">
      <div className="stepper" role="group" aria-label={`${h.name} amount`} onClick={stop}>
        <span className="habit-quantity"><b><Roll value={v} text={fmt(v)}/></b><span> / {fmt(h.target)} {h.unit}</span></span>
        <button type="button" aria-label={`Less ${h.name}`} {...less}><Minus size={17}/></button><button type="button" aria-label={`More ${h.name}`} {...more}><Plus size={17}/></button>
      </div><progress className="habit-meter" aria-label={`${h.name} progress`} value={Math.max(0,Math.min(1,fill))} max={1}/>
    </div>}
    {h.kind==='steps'&&<div className="habit-routine" onClick={stop}>
      <div className="habit-routine-progress"><span className="sub">{steps.filter(Boolean).length} of {steps.length} steps</span><progress className="habit-meter" aria-label={`${h.name} progress`} value={Math.max(0,Math.min(1,fill))} max={1}/></div>
      {[...new Set(h.steps!.map(x=>x.group))].map(group=><div key={group} role="group" aria-label={`${h.name} ${group}`} className="habit-step-group"><span className="sub">{group}</span>{h.steps!.map((st,i)=>st.group!==group?null:<button type="button" key={i} className="step-chip" aria-pressed={steps[i]} onClick={()=>actions.toggleStep(h,i)}>{steps[i]?<Check size={14} aria-hidden/>:<span className="step-marker" aria-hidden/>}{st.name}</button>)}</div>)}
    </div>}
  </article>;
}
