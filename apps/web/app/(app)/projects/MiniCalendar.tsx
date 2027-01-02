'use client';
import { ChevronLeft, ChevronRight, Flag } from 'lucide-react';
import { addDays, addMonths, isOpen, weekOf, type IsoDate, type Milestone, type Project, type ProjectTable, type TableRow, type Task } from '@lifeos/shared';
import { useCalendarSettings } from '@/lib/calendar-settings';
import { useKept } from '@/lib/kept';
import { formatDay } from '../tasks/QuickAdd';

interface Props {
  big?: boolean; // the days hold what is on them by name
  children?: React.ReactNode; // below the list
  milestonesListed?: boolean; // they have their own list next to it
  tasks: Task[];
  milestones: Milestone[];
  tables: ProjectTable[];
  rows: TableRow[];
  projects: Project[];
  today: IsoDate;
  openTask: (t: Task) => void;
  openMilestone: (m: Milestone) => void;
  openRow: (r: TableRow) => void;
}

const COMING_UP = 5;
const show = (d: IsoDate, o: Intl.DateTimeFormatOptions) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, o);

/** A month with a dot on each day that has a to-do, milestone or date in a table, and what is on the picked day. With none picked, what is next. */
export function MiniCalendar({ big, children, milestonesListed, tasks, milestones, tables, rows, projects, today, openTask, openMilestone, openRow }: Props) {
  const { settings } = useCalendarSettings();
  const [month, setMonth] = useKept('projects.month', `${today.slice(0, 8)}01`);
  const [picked, setDay] = useKept<IsoDate | null>('projects.day', null);
  const day = big ? null : picked;
  const color = (id: string | null) => `var(--${projects.find((p) => p.id === id)?.color ?? 'overlay1'})`;
  const items = [
    ...milestones.filter((m) => m.dueDate && !m.doneAt).map((m) => ({ id: m.id, date: m.dueDate!, title: m.name, color: color(m.projectId), milestone: true, open: () => openMilestone(m) })),
    ...tasks.filter((t) => t.dueDate && isOpen(t)).map((t) => ({ id: t.id, date: t.dueDate!, title: t.title, color: color(t.projectId), milestone: false, open: () => openTask(t) })),
    // Every date in a table, such as an application's deadline or next step.
    ...tables.flatMap((t) => rows.filter((r) => r.tableId === t.id).flatMap((r) => t.columns.filter((c) => c.type === 'date' && r.cells[c.id]).map((c) => (
      { id: `${r.id}${c.id}`, date: String(r.cells[c.id]), title: `${r.cells[t.columns[0]!.id] ?? 'Untitled'} · ${c.name}`, color: color(t.projectId), milestone: false, open: () => openRow(r) })))),
  ].sort((a, b) => a.date.localeCompare(b.date));
  const listed = day ? items.filter((i) => i.date === day) : items.filter((i) => i.date >= today && !(milestonesListed && i.milestone)).slice(0, COMING_UP);
  const first = weekOf(month, settings.weekStart)[0]!;
  const last = addDays(addMonths(month, 1), -1);
  const days: IsoDate[] = [];
  for (let d = first; d <= last || days.length % 7; d = addDays(d, 1)) days.push(d);

  return (
    <section className="card mini-cal" data-big={big || undefined} aria-label="Project calendar">
      <div>
        <div className="ms-head">
          <h3>{show(month, { month: 'long', year: 'numeric' })}</h3>
          <span>
            <button className="btn g sm icon" aria-label="Previous month" onClick={() => setMonth(addMonths(month, -1))}><ChevronLeft size={15} /></button>
            <button className="btn g sm icon" aria-label="Next month" onClick={() => setMonth(addMonths(month, 1))}><ChevronRight size={15} /></button>
          </span>
        </div>
        {big ? (
          <div className="tcal-days">
            {days.slice(0, 7).map((d) => <b key={d} aria-hidden>{show(d, { weekday: 'short' })}</b>)}
            {days.map((d) => (
              <div key={d} role="group" className="tcal-day" data-outside={d.slice(0, 7) !== month.slice(0, 7) || undefined} aria-label={show(d, { day: 'numeric', month: 'long' })} aria-current={d === today ? 'date' : undefined}>
                <span>{Number(d.slice(8))}</span>
                {items.filter((i) => i.date === d).map((i) => <button key={i.id} className="tcal-row" title={i.title} aria-label={i.milestone ? `${i.title}, milestone` : undefined} style={{ background: `color-mix(in srgb, ${i.color} 26%, transparent)` }} onClick={i.open}>{i.milestone && <Flag size={12} aria-hidden />} {i.title}</button>)}
              </div>
            ))}
          </div>
        ) : <div className="mini-days">
          {days.slice(0, 7).map((d) => <span key={d} aria-hidden>{show(d, { weekday: 'narrow' })}</span>)}
          {days.map((d) => {
            const on = items.filter((i) => i.date === d);
            return (
              <button key={d} aria-label={`${show(d, { day: 'numeric', month: 'long' })}, ${on.length} due`} aria-pressed={day === d} aria-current={d === today ? 'date' : undefined}
                data-outside={d.slice(0, 7) !== month.slice(0, 7) || undefined} onClick={() => setDay(day === d ? null : d)}>
                {Number(d.slice(8))}
                <i>{on.slice(0, 3).map((i) => <b key={i.id} style={{ background: i.color }} />)}</i>
              </button>
            );
          })}
        </div>}
      </div>
      <div className="mini-list">
        <h3>{day ? show(day, { weekday: 'long', day: 'numeric', month: 'long' }) : 'Coming up'}</h3>
        {listed.map((i) => (
          <button key={i.id} className="ms" aria-label={i.milestone ? `${i.title}, milestone` : undefined} onClick={i.open}>
            {i.milestone ? <Flag size={13} aria-hidden style={{ color: i.color }} /> : <i className="dot" style={{ background: i.color }} />}
            <b>{i.title}</b>{!day && <span>{formatDay(i.date, today)}</span>}
          </button>
        ))}
        {!listed.length && <span className="sub" style={{ fontSize: 12.5 }}>{day ? 'Nothing due' : 'Nothing with a date yet'}</span>}
        {children}
      </div>
    </section>
  );
}
