'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AlignLeft, Check, ChevronLeft, ChevronRight, Clock, ExternalLink, Pencil } from 'lucide-react';
import {
  addDays, occursOn, type CalendarEvent, byBoardOrder, clock, clockHour, dayOfYear, GYM_FOCUS, isOpen, isoWeek, overlapColumns, isSlipped, localToday, routineDueIn, toMinutes, weekOf, type IsoDate, type LearningItem, type Milestone, type Project, type Routine, type Task, type TaskPatch, type TaskStatus, type Training,
} from '@lifeos/shared';
import { useCalendarSettings } from '@/lib/calendar-settings';
import { api } from '@/lib/client-api';
import { altArrow, startDrag } from '@/lib/drag';
import { InlineTitle } from '@/components/InlineTitle';
import { flipFrom, reduced } from '@/lib/motion';
import { NewCard, type CardFields } from './NewCard';
import { formatDay, QuickAdd } from './QuickAdd';
import { useKept } from '@/lib/kept';

export type View = 'day' | 'week' | 'board' | 'routines' | 'someday' | 'done';

export interface TaskActions {
  addCard: (card: CardFields) => Promise<boolean>;
  open: (id: string) => void;
  update: (id: string, patch: TaskPatch) => void;
  toggle: (id: string) => Promise<void>;
  move: (id: string, status: TaskStatus) => Promise<void>;
  reorder: (id: string, status: TaskStatus, beforeId: string | null) => void;
  remove: (id: string) => void;
}
export interface Actions extends TaskActions {
  add: (text: string, time?: string, day?: IsoDate) => Promise<boolean>;
  routineDone: (id: string) => Promise<void>;
  studied: (course: LearningItem) => Promise<void>;
  trained: (focus: Training) => Promise<void>;
}
export interface StudyDay { itemId: string; date: IsoDate }

interface ViewProps { tasks: Task[]; projects: Project[]; routines: Routine[]; today: IsoDate; selectedId: string | null; freshId?: string | null; actions: Actions }

export const doneOn = (t: Task) => (t.completedAt ? localToday(new Date(t.completedAt)) : null);
const byTime = (a: Task, b: Task) => (a.dueTime ?? '99').localeCompare(b.dueTime ?? '99');
const projectColor = (projects: Project[], id: string | null) => {
  const p = projects.find((x) => x.id === id);
  return p ? `var(--${p.color})` : 'var(--overlay1)';
};

export function viewCounts(tasks: Task[], routines: Routine[], today: IsoDate): Record<View, number> {
  const open = tasks.filter(isOpen);
  const week = weekOf(today);
  return {
    day: open.filter((t) => t.dueDate === today).length,
    week: open.filter((t) => t.dueDate && t.dueDate >= week[0]! && t.dueDate <= week[6]!).length,
    board: open.length,
    routines: routines.filter((r) => routineDueIn(r, today) <= 0).length,
    someday: open.filter((t) => !t.dueDate).length,
    done: tasks.length - open.length,
  };
}

// Completing: the check draws in and the title strikes through, the row folds away after 0.7 s, then the task is saved as done.
export function TaskLine({ task, projects, today, selectedId, freshId, actions, slipped }: { task: Task; slipped?: boolean; actions: TaskActions } & Omit<ViewProps, 'tasks' | 'routines' | 'actions'>) {
  const [finishing, setFinishing] = useState<'' | 'ticked' | 'folding'>('');
  const done = task.status === 'done' || finishing !== '';
  function tick() {
    if (task.status === 'done') return void actions.toggle(task.id);
    if (finishing) return;
    if (reduced()) return void actions.toggle(task.id);
    setFinishing('ticked');
    setTimeout(() => setFinishing('folding'), 700);
    setTimeout(() => void actions.toggle(task.id).finally(() => setFinishing('')), 980);
  }
  return (
    <div className={`ln${done ? ' done' : ''}${finishing ? ` ${finishing}` : ''}${freshId === task.id ? ' fresh' : ''}`} data-task={task.id} data-item={task.id} aria-current={selectedId === task.id} onClick={() => actions.open(task.id)}
      onPointerDown={(e) => { if (!done) startDrag(e, { zone: '.hours', onDrop: dropOnHours(task.id, actions) }); }}>
      <button className="check" aria-label={`${done ? 'Reopen' : 'Complete'} ${task.title}`} aria-pressed={done} data-p={task.priority} data-slip={slipped || undefined}
        onClick={(e) => { e.stopPropagation(); tick(); }}>
        {done && <Check size={12} strokeWidth={3} className={finishing ? 'draw' : undefined} />}
      </button>
      <span className="title"><InlineTitle value={task.title} label={`Rename ${task.title}`} onSave={(title) => actions.update(task.id, { title })} /></span>
      {slipped && task.dueDate && <span className="meta" style={{ color: 'var(--peach)' }}>↺ from {formatDay(task.dueDate, today)}</span>}
      {!slipped && task.dueDate && task.dueDate !== today && <span className="meta">{formatDay(task.dueDate, today)}</span>}
      {task.source === 'coursera' && <span className="meta">Coursera</span>}
      {task.dueTime && <span className="meta">{clock(task.dueTime)}</span>}
      {task.repeatUnit && <span className="meta" title="Repeats">↻</span>}
      <i className="dot" style={{ background: projectColor(projects, task.projectId) }} title={projects.find((p) => p.id === task.projectId)?.name ?? 'No project'} />
      {!done && (
        <div className="acts">
          {slipped
            ? <button className="btn g sm" onClick={(e) => { e.stopPropagation(); actions.update(task.id, { dueDate: today }); }}>Today</button>
            : <button className="btn g sm icon" aria-label={`Move ${task.title} to tomorrow`} onClick={(e) => { e.stopPropagation(); actions.update(task.id, { dueDate: addDays(today, 1) }); }}><Clock size={14} /></button>}
        </div>
      )}
      <button className="btn g sm icon" aria-label={`Open ${task.title}`} onClick={(e) => { e.stopPropagation(); actions.open(task.id); }}><ChevronRight size={14} /></button>
    </div>
  );
}

// Shown until the week's goal is met. It starts at the focus trained longest ago; another can be picked before ticking.
interface Gym { done: number; goal: number; focus: Training[] }
function GymLine({ gym, trained }: { gym: Gym; trained: Actions['trained'] }) {
  const [picked, setPicked] = useState<Training | null>(null);
  const focus = picked ?? gym.focus[0]!;
  return (
    <div className="ln">
      <button className="check" data-routine aria-label={`Trained today: ${focus}`} onClick={() => void trained(focus)} />
      <span className="title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>Gym <select className="field" style={{ height: 26, padding: '0 6px' }} aria-label="What to train" value={focus} onChange={(e) => setPicked(e.target.value as Training)}>{GYM_FOCUS.map((f) => <option key={f}>{f}</option>)}</select></span>
      <span className="meta" style={{ color: 'var(--teal)' }}>{gym.done} of {gym.goal} this week</span>
    </div>
  );
}

export function DayView({ toStudy, gym, ...p }: ViewProps & { toStudy: LearningItem[]; gym: Gym | null }) {
  const [showDone, setShowDone] = useState(false);
  const { tasks, routines, today, actions } = p;
  const slipped = tasks.filter((t) => isSlipped(t, today));
  const todo = tasks.filter((t) => isOpen(t) && t.dueDate === today).sort(byTime);
  const doneToday = tasks.filter((t) => !isOpen(t) && doneOn(t) === today);
  const dueRoutines = routines.filter((r) => routineDueIn(r, today) <= 0);
  const minutes = todo.reduce((sum, t) => sum + (t.estimateMinutes ?? 0), 0);
  const d = new Date(`${today}T12:00:00`);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  // The to-dos still work when the calendar can't be read.
  useEffect(() => { api<{ events: CalendarEvent[] }>(`/calendar/events?from=${today}&to=${today}`).then((r) => setEvents(r.events), () => undefined); }, [today]);
  const allDay = events.filter((e) => !e.startTime && occursOn(e, today));

  return (
    <section className="paper" aria-label="Day page">
      <div className="paper-head">
        <span className="m big-date">{d.getDate()}</span>
        <div style={{ flex: 1 }}>
          <b style={{ fontSize: 17 }}>{d.toLocaleDateString(undefined, { weekday: 'long' })}</b>
          <div className="sub" style={{ fontSize: 12.5 }}>{d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })} · week {isoWeek(today)} · day {dayOfYear(today)}</div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div className="m" style={{ fontSize: 13 }}>{todo.length} to do · {doneToday.length} done</div>
          {minutes > 0 && <div className="sub" style={{ fontSize: 11.5 }}>about {Math.round(minutes / 6) / 10} h of work</div>}
        </div>
      </div>
      <div className="day-grid">
        <Hours {...p} events={events.filter((e) => e.startTime)} tasks={tasks.filter((t) => t.dueDate === today && t.dueTime)} />
        {/* Like paper: click anywhere below the list to write on it. */}
        <div className="day-list" onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.querySelector<HTMLElement>('.add-line input')?.focus(); }}>
          <div style={{ display: 'flex', alignItems: 'center', height: 32, padding: '0 12px' }}>
            <span className="lab" style={{ flex: 1 }}>To do today</span>
            {slipped.length > 0 && (
              <button className="btn g sm" style={{ color: 'var(--peach)' }} onClick={() => slipped.forEach((t) => actions.update(t.id, { dueDate: today }))}>
                Bring {slipped.length} slipped here
              </button>
            )}
          </div>
          {allDay.length > 0 && <div className="pills day-events" aria-label="All day" role="group">{allDay.map((e) => <Link key={e.id} className="chip" href={eventLink(e)}>{e.title}</Link>)}</div>}
          {slipped.map((t) => <TaskLine key={t.id} task={t} slipped {...p} />)}
          {dueRoutines.map((r) => (
            <div key={r.id} className="ln">
              <button className="check" data-routine aria-label={`Done: ${r.name}`} onClick={() => void actions.routineDone(r.id)} />
              <span className="title">{r.name}</span>
              <span className="meta" style={{ color: 'var(--teal)' }}>↻ routine</span>
            </div>
          ))}
          {gym && <GymLine gym={gym} trained={actions.trained} />}
          {toStudy.map((c) => (
            <div key={c.id} className="ln">
              <button className="check" data-routine aria-label={`Studied today: ${c.title}`} onClick={() => void actions.studied(c)} />
              <span className="title">{c.title}{c.url && <a style={{ marginLeft: 6 }} href={c.url} target="_blank" rel="noreferrer noopener" aria-label={`Open ${c.title}`}><ExternalLink size={12} /></a>}</span>
              <span className="meta" style={{ color: 'var(--teal)' }}>{c.provider ?? 'course'} · study</span>
            </div>
          ))}
          {todo.map((t) => <TaskLine key={t.id} task={t} {...p} />)}
          <QuickAdd line today={today} projects={p.projects} onAdd={actions.add} />
          {showDone && doneToday.map((t) => <TaskLine key={t.id} task={t} {...p} />)}
          {doneToday.length > 0 && (
            <button className="btn g sm" style={{ margin: '8px 10px 0' }} onClick={() => setShowDone(!showDone)}>
              <Check size={14} /> {showDone ? 'Hide' : 'Show'} {doneToday.length} done today
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

const HOUR_PX = 32;

const eventLink = (e: CalendarEvent) => `/calendar?open=${e.id}&date=${e.date}`;

function layoutBlocks(tasks: Task[], events: CalendarEvent[], today: IsoDate, from: number, to: number) {
  type Block = { start: number; end: number } & ({ task: Task; event?: undefined } | { event: CalendarEvent; task?: undefined });
  const timed = ([
    ...tasks.map((task) => { const start = toMinutes(task.dueTime!); return { task, start, end: start + Math.max(30, task.estimateMinutes ?? 30) }; }),
    // An event that crosses midnight shows only today's part.
    ...events.map((event) => ({ event, start: event.date === today ? toMinutes(event.startTime!) : from * 60, end: event.endDate && event.endDate > today ? to * 60 : toMinutes(event.endTime!) })),
  ] as Block[]).map((b): Block => (b.event ? { ...b, start: Math.max(b.start, from * 60), end: Math.min(b.end, to * 60) } : b)).filter((b) => b.start >= from * 60 && b.start < to * 60 && b.end > b.start);
  const columns = overlapColumns(timed);
  return timed.map((b, i) => ({ block: b, top: ((b.start - from * 60) / 60) * HOUR_PX, height: Math.max(16, ((b.end - b.start) / 60) * HOUR_PX - 2), ...columns[i]! }));
}

// Snap a pointer position on the hour grid to a 15-minute time.
const timeAt = (grid: HTMLElement, y: number, offset = 0) => {
  const m = Math.round((Number(grid.dataset.from) * 60 + ((y - grid.getBoundingClientRect().top) / HOUR_PX) * 60 - offset) / 15) * 15;
  const t = Math.min(Number(grid.dataset.to) * 60 - 15, Math.max(0, m));
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};
const shift = (time: string, by: number) => {
  const [h, m] = time.split(':').map(Number);
  const t = Math.min(23 * 60 + 45, Math.max(0, h! * 60 + m! + by));
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};
export const dropOnHours = (id: string, actions: TaskActions) => (target: HTMLElement | null, e: PointerEvent) => {
  if (target) actions.update(id, { dueTime: timeAt(target, e.clientY) });
};

// Today's timed tasks on an hour grid: drag a block to move it, its bottom edge to change its length, or Alt+arrows. Click an empty hour to write a task there.
function Hours({ tasks, events, projects, today, actions }: ViewProps & { events: CalendarEvent[] }) {
  const [draftAt, setDraftAt] = useState<string | null>(null);
  const [stretch, setStretch] = useState<{ id: string; height: number } | null>(null);
  const { dayStart: from, dayEnd: to } = useCalendarSettings().settings;
  const gridHeight = (to - from) * HOUR_PX;
  const draftY = draftAt ? (toMinutes(draftAt) / 60 - from) * HOUR_PX : 0;
  const now = new Date();
  const nowY = (now.getHours() - from + now.getMinutes() / 60) * HOUR_PX;
  return (
    <div className="hours" data-from={from} data-to={to} style={{ height: gridHeight }} aria-label="Today's schedule" title="Click an hour to add a to-do there"
      onClick={(e) => { if (!(e.target as HTMLElement).closest('.block, .hour-draft')) setDraftAt(timeAt(e.currentTarget, e.clientY)); }}>
      {Array.from({ length: to - from }, (_, i) => (
        <div key={i} className="hr" style={{ top: i * HOUR_PX }}><span>{clockHour(from + i)}</span></div>
      ))}
      {layoutBlocks(tasks, events, today, from, to).map(({ block, top, height, col, cols }) => {
        const place = { left: `calc(44px + (100% - 52px) * ${col / cols})`, right: 'auto', width: `calc((100% - 52px) / ${cols} - 2px)` };
        if (block.event) return <Link key={block.event.id} className="block event" href={eventLink(block.event)} title={`${block.event.title}, in your calendar`} style={{ top, height, ...place }}>{block.event.title}</Link>;
        const t = block.task;
        const color = projectColor(projects, t.projectId);
        const length = Math.max(30, t.estimateMinutes ?? 30);
        return (
          <button key={t.id} className="block" data-item={t.id} onClick={() => actions.open(t.id)} title={t.title}
            aria-label={`${t.title}, ${clock(t.dueTime!)}, ${length} minutes`} aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown Shift+Alt+ArrowUp Shift+Alt+ArrowDown"
            onPointerDown={(e) => {
              const offset = ((e.clientY - e.currentTarget.getBoundingClientRect().top) / HOUR_PX) * 60;
              startDrag(e, { zone: '.hours', onDrop: (g, up) => { if (g) actions.update(t.id, { dueTime: timeAt(g, up.clientY, offset) }); } });
            }}
            onKeyDown={(e) => {
              const dir = altArrow(e);
              if (dir !== 'up' && dir !== 'down') return;
              e.preventDefault();
              const by = dir === 'up' ? -15 : 15;
              actions.update(t.id, e.shiftKey ? { estimateMinutes: Math.max(15, length + by) } : { dueTime: shift(t.dueTime!, by) });
            }}
            style={{
              top, height: stretch?.id === t.id ? stretch.height : height, ...place,
              background: `color-mix(in srgb, ${color} 22%, var(--mantle))`, borderLeft: `3px solid ${color}`, textDecoration: t.status === 'done' ? 'line-through' : undefined,
            }}>
            {t.title}
            <span className="stretch" aria-hidden onPointerDown={(e) => {
              e.stopPropagation();
              const block = e.currentTarget.parentElement!;
              const minutes = (m: PointerEvent) => Math.max(15, Math.round(((m.clientY - block.getBoundingClientRect().top) / HOUR_PX) * 4) * 15);
              startDrag(e, {
                zone: '.hours', follow: false,
                onMove: (_g, m) => setStretch({ id: t.id, height: (minutes(m) / 60) * HOUR_PX - 2 }),
                onDrop: (_g, m) => { setStretch(null); actions.update(t.id, { estimateMinutes: minutes(m) }); },
              });
            }} />
          </button>
        );
      })}
      {draftAt && (
        // Late in the day it grows upwards, so the edge of the page never cuts it off.
        <div className="hour-draft" title="" style={draftY > gridHeight / 2 ? { bottom: gridHeight - draftY - HOUR_PX } : { top: draftY }}>
          <QuickAdd line time={draftAt} today={today} projects={projects} onAdd={actions.add} onClose={() => setDraftAt(null)} />
        </div>
      )}
      {nowY >= 0 && nowY <= HOUR_PX * (to - from) && <div className="now" style={{ top: nowY - 4 }} aria-hidden />}
    </div>
  );
}

const EDGE_PX = 36;
const EDGE_MS = 700;

// Drag a task left or right to another day, or Alt+left/right. Holding it at a side edge goes on to the next days, then the next week.
export function WeekView({ tasks, projects, today, selectedId, freshId, actions }: ViewProps) {
  const [offset, setOffset] = useKept('tasks.week', 0); // weeks from this one
  const [dragged, setDragged] = useState<{ id: string; column: number; at: React.CSSProperties } | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const moved = useRef<string | null>(null);
  const days = weekOf(addDays(today, offset * 7));
  // On a phone the days scroll sideways: start at today.
  useLayoutEffect(() => {
    const now = grid.current?.querySelector<HTMLElement>('.today');
    if (now) grid.current!.scrollLeft = now.offsetLeft - grid.current!.offsetLeft;
  }, []);
  // The task is drawn again under its new day, so give it the keyboard focus back.
  useLayoutEffect(() => {
    if (moved.current) document.querySelector<HTMLElement>(`.week-cols [data-item="${moved.current}"] .title`)?.focus();
    moved.current = null;
  });

  function drag(e: React.PointerEvent<HTMLElement>, t: Task, column: number) {
    const { left, top, width } = e.currentTarget.getBoundingClientRect();
    let side = 0;
    let timer: ReturnType<typeof setInterval> | undefined;
    let last: PointerEvent;
    const turn = () => {
      const g = grid.current!;
      const from = g.scrollLeft;
      g.scrollLeft += side * (g.scrollWidth / 7);
      if (Math.abs(g.scrollLeft - from) < 1) {
        setOffset((o) => o + side);
        g.scrollLeft = side > 0 ? 0 : g.scrollWidth;
      }
      window.dispatchEvent(new PointerEvent('pointermove', last)); // another day is under the pointer now
    };
    startDrag(e, {
      zone: '.week-cols > div',
      onMove: (_day, m) => {
        last = m;
        // Fixed in place and kept in its column, so it stays under the pointer when the week changes.
        setDragged((d) => d ?? { id: t.id, column, at: { position: 'fixed', left, top, width } });
        const g = grid.current!.getBoundingClientRect();
        const now = m.clientX > g.right - EDGE_PX ? 1 : m.clientX < g.left + EDGE_PX ? -1 : 0;
        if (now === side) return;
        side = now;
        clearInterval(timer);
        if (side) timer = setInterval(turn, EDGE_MS);
      },
      onEnd: () => { clearInterval(timer); setDragged(null); },
      onDrop: (target) => { const day = target?.dataset.day; if (day && day !== t.dueDate) actions.update(t.id, { dueDate: day }); },
    });
  }

  const week = tasks.filter((t) => t.dueDate && t.dueDate >= days[0]! && t.dueDate <= days[6]!);
  const open = week.filter(isOpen).length;
  return (
    <section className="paper" aria-label="Week">
      <div className="paper-head week-head">
        <span className="m big-date">{isoWeek(days[0]!)}</span>
        <div style={{ flex: 1 }}>
          <b style={{ fontSize: 17 }}>{offset === 0 ? 'This week' : offset === 1 ? 'Next week' : offset === -1 ? 'Last week' : offset > 0 ? `In ${offset} weeks` : `${-offset} weeks ago`}</b>
          <div className="sub" style={{ fontSize: 12.5 }}>week {isoWeek(days[0]!)} · {formatRange(days[0]!, days[6]!)}</div>
          {days[0]! < addDays(today, -30) && <div className="sub" style={{ fontSize: 11.5 }}>Only tasks finished in the last 30 days are shown.</div>}
        </div>
        <span className="m" style={{ fontSize: 13 }}>{open} to do · {week.length - open} done</span>
        <div className="week-nav">
          <button className="btn g i" aria-label="Previous week" onClick={() => setOffset(offset - 1)}><ChevronLeft size={16} /></button>
          <button className="btn g sm" disabled={!offset} onClick={() => setOffset(0)}>This week</button>
          <button className="btn g i" aria-label="Next week" onClick={() => setOffset(offset + 1)}><ChevronRight size={16} /></button>
        </div>
      </div>
      <div className="week-cols" ref={grid}>
        {days.map((day, i) => (
          // Like the Day page: click anywhere below the list to write on it.
          <div key={i} data-day={day} className={day === today ? 'today' : undefined} onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.querySelector<HTMLElement>('.add-line input')?.focus(); }}>
            <div className="week-day">
              <span className="m">{Number(day.slice(8))}</span>
              <span className="lab">{new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short' })}</span>
            </div>
            {tasks.filter((t) => t.dueDate === day || (dragged?.id === t.id && dragged.column === i)).sort(byTime).map((t) => {
              const done = !isOpen(t);
              const project = projects.find((p) => p.id === t.projectId);
              return (
                <div key={t.id} className={`ln${done ? ' done' : ''}${freshId === t.id ? ' fresh' : ''}`} style={dragged?.id === t.id ? dragged.at : undefined} data-task={t.id} data-item={t.id} aria-current={selectedId === t.id}
                  onClick={() => actions.open(t.id)} onPointerDown={(e) => { if (!done) drag(e, t, i); }}>
                  <button className="check" aria-label={`${done ? 'Reopen' : 'Complete'} ${t.title}`} aria-pressed={done} data-p={t.priority} data-slip={isSlipped(t, today) || undefined}
                    onClick={(e) => { e.stopPropagation(); void actions.toggle(t.id); }}>
                    {done && <Check size={12} strokeWidth={3} />}
                  </button>
                  <div className="week-task">
                    <button className="plain title" aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight"
                      onKeyDown={(e) => {
                        const dir = altArrow(e);
                        if (done || (dir !== 'left' && dir !== 'right')) return;
                        e.preventDefault();
                        const by = dir === 'left' ? -1 : 1;
                        moved.current = t.id;
                        if (!days[i + by]) setOffset(offset + by);
                        actions.update(t.id, { dueDate: addDays(day, by) });
                      }}>{t.title}</button>
                    {(t.dueTime || t.repeatUnit) && <span className="meta">{t.dueTime && clock(t.dueTime)}{t.repeatUnit && <span title="Repeats"> ↻</span>}</span>}
                    {project && <span className="meta"><i className="dot" style={{ background: `var(--${project.color})` }} />#{project.name}</span>}
                  </div>
                </div>
              );
            })}
            <QuickAdd line day={day} today={today} projects={projects} onAdd={(text) => actions.add(text, undefined, day)} />
          </div>
        ))}
      </div>
    </section>
  );
}

const COLUMNS: { status: TaskStatus; name: string }[] = [
  { status: 'todo', name: 'To do' }, { status: 'doing', name: 'Doing' }, { status: 'waiting', name: 'Waiting' }, { status: 'done', name: 'Done' },
];

interface BoardProps extends Pick<ViewProps, 'tasks' | 'projects' | 'today' | 'selectedId'> {
  actions: TaskActions;
  project?: Project; // set on a project's own board, which shows only its cards
  milestones?: Milestone[];
}

export function BoardView({ tasks, projects, today, selectedId, actions, project, milestones = [] }: BoardProps) {
  const [filter, setProjectId] = useKept<string | null>('tasks.board', null);
  const projectId = project?.id ?? projects.find((p) => p.id === filter)?.id ?? null; // it may have been deleted on another device
  const dropped = useRef<{ id: string; x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    const d = dropped.current;
    if (!d) return;
    dropped.current = null;
    flipFrom(document.querySelector(`[data-id="${d.id}"]`), d, true);
  });
  const shown = tasks.filter((t) => !projectId || t.projectId === projectId);
  const column = (status: TaskStatus) => shown.filter((t) => t.status === status).sort(byBoardOrder);

  // Drop above the first card whose middle is below the pointer.
  const drop = (id: string) => (target: HTMLElement | null, e: PointerEvent) => {
    const status = target?.dataset.status as TaskStatus | undefined;
    if (!status) return;
    const cards = [...target!.querySelectorAll<HTMLElement>('.kc')].filter((c) => c.dataset.id !== id);
    const before = cards.find((c) => { const r = c.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; });
    dropped.current = { id, x: e.clientX, y: e.clientY };
    actions.reorder(id, status, before?.dataset.id ?? null);
  };
  const keyMove = (t: Task, e: React.KeyboardEvent) => {
    const dir = altArrow(e);
    if (!dir) return;
    e.preventDefault();
    const cards = column(t.status);
    const i = cards.indexOf(t);
    if (dir === 'up' && i > 0) actions.reorder(t.id, t.status, cards[i - 1]!.id);
    if (dir === 'down' && i < cards.length - 1) actions.reorder(t.id, t.status, cards[i + 2]?.id ?? null);
    const c = COLUMNS.findIndex((x) => x.status === t.status) + (dir === 'left' ? -1 : dir === 'right' ? 1 : 0);
    if (c !== COLUMNS.findIndex((x) => x.status === t.status) && COLUMNS[c]) actions.reorder(t.id, COLUMNS[c]!.status, null);
  };

  return (
    <>
      {!project && projects.length > 0 && (
        <div className="pills" aria-label="Filter by project">
          <button className="pill" aria-pressed={!projectId} onClick={() => setProjectId(null)}>All projects</button>
          {projects.map((p) => (
            <button key={p.id} className="pill" aria-pressed={projectId === p.id} onClick={() => setProjectId(p.id)}>
              <i className="dot" style={{ background: `var(--${p.color})` }} />{p.name}
            </button>
          ))}
        </div>
      )}
      <div className="board">
        {COLUMNS.map((c) => {
          const cards = column(c.status);
          return (
            <section key={c.status} aria-label={c.name} className="column" data-status={c.status}>
              <div className="column-body">
                <h3>{c.name}</h3>
                {c.status !== 'done' && <NewCard status={c.status} column={c.name} today={today} projects={projects} projectId={projectId} project={project} milestones={milestones} onAdd={actions.addCard} />}
                {cards.map((t) => (
                  <div key={t.id} data-id={t.id} data-item={t.id} className={`kc${t.status === 'done' ? ' done' : ''}`} aria-current={selectedId === t.id}
                    onPointerDown={(e) => startDrag(e, { zone: '.column', onDrop: drop(t.id) })} onClick={() => actions.open(t.id)}>
                    {(t.priority === 'high' || t.priority === 'urgent') && <span className="kc-label" data-priority={t.priority}>{t.priority === 'urgent' ? 'Urgent' : 'High'}</span>}
                    <InlineTitle className="t" value={t.title} label={`Rename ${t.title}`} onSave={(title) => actions.update(t.id, { title })} />
                    <CardFacts task={t} today={today} place={project ? milestones.length > 1 && milestones.find((m) => m.id === t.milestoneId)?.name : projects.find((p) => p.id === t.projectId)?.name} />
                    <button className="btn g sm icon kc-open" aria-label={`Open ${t.title}`} aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight"
                      onClick={(e) => { e.stopPropagation(); actions.open(t.id); }} onKeyDown={(e) => keyMove(t, e)}><Pencil size={13} /></button>
                  </div>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}

// The place is the project, or the milestone on a project's own board once it has more than one.
function CardFacts({ task: t, today, place }: { task: Task; today: IsoDate; place?: string | false }) {
  const slipped = isSlipped(t, today);
  if (!t.dueDate && !t.notes && !place && !t.github) return null;
  return (
    <span className="kc-facts">
      {t.dueDate && <span data-slipped={slipped || undefined}><Clock size={12} aria-hidden /> {slipped ? 'slipped' : formatDay(t.dueDate, today)}</span>}
      {t.notes && <AlignLeft size={13} role="img" aria-label="Has notes" />}
      {place && <span>{place}</span>}
      {t.github && <span title="GitHub issue">#{t.github.number}</span>}
    </span>
  );
}

export function ListView(p: ViewProps & { which: 'someday' | 'done' }) {
  const items = p.which === 'someday'
    ? p.tasks.filter((t) => isOpen(t) && !t.dueDate)
    : p.tasks.filter((t) => !isOpen(t)).sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''));
  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'baseline', padding: '0 16px 6px' }}>
        <h2 style={{ margin: 0, fontSize: 15 }}>{p.which === 'someday' ? 'Someday' : 'Done'}</h2>
        <span className="sub" style={{ fontSize: 12.5 }}>{p.which === 'someday' ? 'No date yet. Give one a day when you are ready.' : 'The last 30 days.'}</span>
      </div>
      {items.map((t) => <TaskLine key={t.id} task={t} {...p} />)}
      {!items.length && <div className="empty">All clear.</div>}
    </section>
  );
}

function formatRange(from: IsoDate, to: IsoDate) {
  const f = (d: IsoDate, opts: Intl.DateTimeFormatOptions) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, opts);
  return `${f(from, { day: 'numeric', month: 'short' })} – ${f(to, { day: 'numeric', month: 'short' })}`;
}
