'use client';
import { useState, useSyncExternalStore, type CSSProperties } from 'react';
import { CalendarDays } from 'lucide-react';
import { addDays, canEditDay, dayState, doneThisWeek, isDone, isScheduled, weekday, type DayState, type Habit, type IsoDate } from '@lifeos/shared';
import type { HabitsView } from './HabitsApp';

const DOT: Record<DayState, (color: string) => CSSProperties> = {
  done: (c) => ({ background: c }),
  part: (c) => ({ border: `2px solid ${c}`, background: `color-mix(in srgb, ${c} 35%, transparent)` }),
  saver: () => ({ border: '2px dashed var(--peach)' }),
  rest: () => ({ width: 10, height: 3, borderRadius: 2, background: 'var(--muted)' }),
  missed: () => ({ border: '2px solid var(--overlay0)' }),
  open: () => ({ border: '1.5px solid var(--surface2)' }),
  off: () => ({ width: 6, height: 2, borderRadius: 1, background: 'var(--surface1)' }),
  before: () => ({ width: 6, height: 2, borderRadius: 1, background: 'var(--surface1)' }),
  future: () => ({ width: 4, height: 4, background: 'var(--surface1)' }),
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

const phoneQuery='(max-width: 699px)';
const listenPhone=(notify:()=>void)=>{const mq=window.matchMedia(phoneQuery);mq.addEventListener('change',notify);return()=>mq.removeEventListener('change',notify);};
const isPhone=()=>window.matchMedia(phoneQuery).matches;
const longMonth=(d:IsoDate)=>new Date(`${d}T12:00:00`).toLocaleDateString(undefined,{month:'long'});

export function Tracker(view: HabitsView) {
  const {habits,today,history,streaks,actions}=view;
  const mobile=useSyncExternalStore(listenPhone,isPhone,()=>false);
  const [range,setRange]=useState<'auto'|'recent'|'month'>('auto');
  const recent=range==='recent'||(range==='auto'&&mobile);
  const days=recent?Array.from({length:7},(_,i)=>addDays(today,i-6)):monthDays(today);
  const month=longMonth(today);
  return <section className="habit-history" aria-label={`${month} tracker`}>
    <div className="habit-history-head">
      <div className="habit-history-title"><CalendarDays size={21} aria-hidden/><div><h2>{month} history</h2><p className="sub">Edit the last 7 days. Older days are locked.</p></div></div>
      <div className="habit-history-range" role="group" aria-label="History range"><button className="btn g sm" aria-pressed={recent} onClick={()=>setRange('recent')}>Last 7 days</button><button className="btn g sm" aria-pressed={!recent} onClick={()=>setRange('month')}>Full month</button></div>
    </div>
    <div className="legend">{(['done','part','saver','rest'] as const).map(s=><span key={s}><i style={{display:'block',width:10,height:10,borderRadius:'50%',...DOT[s]('var(--green)')}}/>{s}</span>)}</div>
    <div className="tracker" data-recent={recent||undefined} style={{'--tracker-days':days.length} as CSSProperties} role="table" aria-label={`Habit history for ${month}`}>
      <div className="row head" role="row"><span className="lab habit-history-label" role="columnheader">Habit</span>
        {days.map(d=><span key={d} role="columnheader" className={`num${weekday(d)===0?' monday':''}`} style={d===today?{color:'var(--acc)',fontWeight:700}:undefined} title={`${longMonth(d)} ${Number(d.slice(8))}`}>{recent&&<small>{'MTWTFSS'[weekday(d)]}</small>}{Number(d.slice(8))}</span>)}
        {!recent&&<span className="lab habit-history-month" role="columnheader">Month</span>}
      </div>
      {habits.map(h=>{const color=`var(--${h.color})`,hist=history(h.id),bridged=streaks.get(h.id)!.bridged;return <div key={h.id} className="row" role="row">
        <button role="rowheader" className="name" onClick={()=>actions.open(h.id)}><i style={{background:color}}/><span>{h.name}{recent&&<small>{monthScore(h,view)}</small>}</span></button>
        {days.map(d=>{const state=dayState(h,d,hist,bridged,today),editable=canEditDay(d,today)&&d>=h.startDate;return <button key={d} role="cell" className={`cell${editable?' edit':''}${weekday(d)===0?' monday':''}${d===today?' today':''}`} aria-label={`${h.name}, ${Number(d.slice(8))} ${longMonth(d)}, ${WORD[state]}${editable||d>today?'':', locked'}`} disabled={!editable} onClick={()=>actions.toggle(h,d)}><i style={DOT[state](color)}/></button>;})}
        {!recent&&<span className="month" role="cell">{monthScore(h,view)}</span>}
      </div>;})}
    </div>
  </section>;
}
