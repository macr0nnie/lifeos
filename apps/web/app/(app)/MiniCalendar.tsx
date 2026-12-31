'use client';
import { useId, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { addDays, addMonths, clock, isOpen, monthRange, occursOn, weekOf, type IsoDate } from '@lifeos/shared';
import { useCalendarSettings } from '@/lib/calendar-settings';
import { sendDraft } from '@/lib/draft';
import type { Home, Widget } from './Widgets';

const ROWS = 5;
const show = (d: IsoDate, options: Intl.DateTimeFormatOptions) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, options);

interface Plan { key: string; title: string; time: string | null; color: string; href: string }
function plansOn(home: Home, date: IsoDate): Plan[] {
  return [
    ...(home.events ?? []).filter((e) => occursOn(e, date)).map((e) => ({ key: e.id, title: e.title, time: e.startTime, color: e.showCountdown ? 'pink' : e.sourceFile ? 'yellow' : 'blue', href: `/calendar?open=${e.id}&date=${date}` })),
    ...home.tasks.filter((t) => isOpen(t) && t.dueDate === date).map((t) => ({ key: t.id, title: t.title, time: t.dueTime, color: home.projects.find((p) => p.id === t.projectId)?.color ?? 'mauve', href: `/tasks?open=${t.id}` })),
  ].sort((a, b) => (a.time ?? '').localeCompare(b.time ?? ''));
}

/** A month with a dot for every plan, and the picked day beside it. Free rows show what comes after that day. */
export function MiniCalendar({ home }: { home: Home }) {
  const heading = useId();
  const { today } = home;
  const { weekStart } = useCalendarSettings().settings;
  const [picked, setPicked] = useState(today);
  const [month, setMonth] = useState(monthRange(today).first);
  const [draft, setDraft] = useState('');
  const start = weekOf(month, weekStart)[0]!;
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const plans = plansOn(home, picked);
  const later: (Plan & { date: IsoDate })[] = [];
  for (let n = 1; later.length < ROWS - plans.length && n <= 90; n++) later.push(...plansOn(home, addDays(picked, n)).map((p) => ({ ...p, date: addDays(picked, n) })));
  const thisMonth = monthRange(today).first;
  const name = picked === today ? 'Today' : show(picked, { weekday: 'long', month: 'short', day: 'numeric' });
  return (
    <section className="card widget cal-widget" aria-labelledby={heading}>
      <div className="cal-month">
        <div className="w-head">
          <h2 id={heading} className="sr-only">Calendar</h2>
          <b className="w-name" aria-live="polite">{show(month, { month: 'long', year: 'numeric' })}</b>
          <Link href="/calendar">Calendar →</Link>
          <button className="btn g icon" aria-label="Month before" disabled={month <= thisMonth} onClick={() => setMonth(addMonths(month, -1))}><ChevronLeft size={17} /></button>
          <button className="btn g icon" aria-label="Month after" disabled={month >= addMonths(thisMonth, 11)} onClick={() => setMonth(addMonths(month, 1))}><ChevronRight size={17} /></button>
        </div>
        <div className="cal-days">
          {days.slice(0, 7).map((d) => <span key={d} aria-hidden>{show(d, { weekday: 'narrow' })}</span>)}
          {days.map((d) => {
            const list = plansOn(home, d);
            return (
              <button key={d} aria-pressed={d === picked} aria-current={d === today ? 'date' : undefined} data-out={d.slice(0, 7) !== month.slice(0, 7) || undefined}
                aria-label={`${show(d, { weekday: 'long', month: 'long', day: 'numeric' })}, ${list.length} planned`} onClick={() => setPicked(d)}>
                <b>{Number(d.slice(8))}</b><span>{list.slice(0, 3).map((p) => <i key={p.key} style={{ background: `var(--${p.color})` }} />)}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="cal-day">
        <div className="w-head"><b className="w-name">{name}</b><span className="sub">{plans.length ? `${plans.length} planned` : 'nothing planned'}</span></div>
        <div className="cal-plans">
          {plans.slice(0, ROWS).map((p) => <Link key={p.key} href={p.href} style={{ '--c': `var(--${p.color})` } as React.CSSProperties}><b className="cut">{p.title}</b><span>{p.time ? clock(p.time) : 'any time'}</span></Link>)}
          {plans.length > ROWS && <Link className="sub" href="/calendar">{plans.length - ROWS} more</Link>}
          {later.slice(0, ROWS - plans.length).map((p) => <Link key={`${p.date}${p.key}`} href={p.href} data-later style={{ '--c': `var(--${p.color})` } as React.CSSProperties}><b className="cut">{p.title}</b><span>{show(p.date, { weekday: 'short', month: 'short', day: 'numeric' })}</span></Link>)}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); if (draft.trim()) void sendDraft(draft.trim(), setDraft, (text) => home.addTask(text, picked)); }}>
          <input aria-label={`Add a task for ${picked === today ? 'today' : name}`} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Add a task to this day" />
        </form>
      </div>
    </section>
  );
}

export const calendar: Widget = { topic: 'Today', about: 'The month, and the plans of the day you pick', styles: [{ id: 'month', name: 'Month', View: MiniCalendar }] };
