'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AlignLeft, Check, ChevronLeft, ChevronRight, Clock, ExternalLink, Pencil } from 'lucide-react';
import {
  addDays, occursOn, type CalendarEvent, byBoardOrder, clock, clockHour, dayOfYear, GYM_FOCUS, isOpen, isoWeek, overlapColumns, isSlipped, taskXp, localToday, routineDueIn, toMinutes, weekOf, type IsoDate, type LearningItem, type Milestone, type Project, type Routine, type Task, type TaskPatch, type TaskStatus, type Training,
} from '@lifeos/shared';
import { showDate } from '@/lib/dates';
import { useCalendarSettings } from '@/lib/calendar-settings';
import { api } from '@/lib/client-api';
import { altArrow, startDrag } from '@/lib/drag';
import { PageWidgets } from '../PageWidgets';
import { useCustomizing } from '../layouts';
import { InlineTitle } from '@/components/InlineTitle';
import { MoveButton, WriteButton } from './touch';
import { flipFrom, reduced } from '@/lib/motion';
import { NewCard, type CardFields } from './NewCard';
import { formatDay, QuickAdd } from './QuickAdd';
import { useKept } from '@/lib/kept';

export type View = 'day' | 'week' | 'board' | 'routines' | 'someday' | 'done';

export interface TaskActions {
  addCard: (card: CardFields) => Promise<boolean>;
  open: (id: string) => void;
  update: (id: string, patch: TaskPatch) => void;
  bringTo: (tasks: Task[], day: IsoDate) => void;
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
const lateFrom = (d: IsoDate, today: IsoDate) => `from ${d === addDays(today, -1) ? 'yesterday' : formatDay(d, today)}`;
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
export function TaskLine({ task, projects, today, selectedId, freshId, actions, slipped, day = today }: { task: Task; slipped?: boolean; day?: IsoDate; actions: TaskActions } & Omit<ViewProps, 'tasks' | 'routines' | 'actions'>) {
  const [finishing, setFinishing] = useState<'' | 'ticked' | 'folding'>('');
  const done = task.status === 'done' || finishing !== '';
  const project = projects.find((p) => p.id === task.projectId);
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
      onPointerDown={(e) => { if (!done) startDrag(e, { zone: '.hours', onDrop: dropOnHours(task.id, day, actions) }); }}>
      <button className="check" aria-label={`${done ? 'Reopen' : 'Complete'} ${task.title}`} aria-pressed={done} data-p={task.priority} data-slip={slipped || undefined}
        onClick={(e) => { e.stopPropagation(); tick(); }}>
        {done && <Check size={12} strokeWidth={3} className={finishing ? 'draw' : undefined} />}
      </button>
      <span className="title"><InlineTitle opens value={task.title} label={`Rename ${task.title}`} onSave={(title) => actions.update(task.id, { title })} /></span>
      {slipped && task.dueDate && <span className="meta" style={{ color: 'var(--peach-text)' }}>{lateFrom(task.dueDate, today)}</span>}
      {!slipped && task.dueDate && task.dueDate !== day && <span className="meta">{formatDay(task.dueDate, today)}</span>}
      {task.source === 'coursera' && <span className="meta">Coursera</span>}
      {task.dueTime && <span className="meta">{clock(task.dueTime)}</span>}
      {task.repeatUnit && <span className="meta" title="Repeats">↻</span>}
      {project && <span className="ln-project" title={project.name}><i className="dot" style={{ background: `var(--${project.color})` }} /><span>{project.name}</span></span>}
      {!done && <MoveButton task={task} today={today} actions={actions} />}
      <div className="acts">
        {!done && (slipped
            ? <button className="btn g sm" onClick={(e) => { e.stopPropagation(); actions.update(task.id, { dueDate: today }); }}>Today</button>
            : <button className="btn g sm icon" aria-label={`Move ${task.title} to tomorrow`} onClick={(e) => { e.stopPropagation(); actions.update(task.id, { dueDate: addDays(today, 1) }); }}><Clock size={14} /></button>)}
        <button className="btn g sm icon" aria-label={`Open ${task.title}`} onClick={(e) => { e.stopPropagation(); actions.open(task.id); }}><ChevronRight size={14} /></button>
      </div>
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
      <span className="meta" style={{ color: 'var(--teal-text)' }}>{gym.done} of {gym.goal} this week</span>
    </div>
  );
}

export function DayView({ toStudy, gym, ...p }: ViewProps & { toStudy: LearningItem[]; gym: Gym | null }) {
  const { tasks, projects, routines, today, actions } = p;
  const { customizing } = useCustomizing();
  const [picked, setPicked] = useState<IsoDate | null>(null);
  const day = picked ?? today;
  const isToday = day === today;
  const slipped = isToday ? tasks.filter((t) => isSlipped(t, today)) : [];
  const todo = tasks.filter((t) => isOpen(t) && t.dueDate === day).sort(byTime);
  const done = tasks.filter((t) => !isOpen(t) && doneOn(t) === day);
  const undated = tasks.filter((t) => isOpen(t) && !t.dueDate);
  const dueRoutines = isToday ? routines.filter((r) => routineDueIn(r, today) <= 0) : [];
  const due = isToday ? dueRoutines.length + toStudy.length + (gym ? 1 : 0) : 0;
  const minutes = todo.reduce((sum, t) => sum + (t.estimateMinutes ?? 0), 0);
  const name = isToday ? 'today' : showDate(day, { weekday: 'long' });
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  // The to-dos still work when the calendar can't be read.
  useEffect(() => {
    let current = true;
    api<{ events: CalendarEvent[] }>(`/calendar/events?from=${day}&to=${day}`).then((r) => { if (current) setEvents(r.events); }, () => { if (current) setEvents([]); });
    return () => { current = false; };
  }, [day]);
  const allDay = events.filter((e) => !e.startTime && occursOn(e, day));

  const board = (
    <PageWidgets page="tasksDay" title="Tasks, Day" look="paper" parts={{
      hours: <Hours {...p} day={day} events={events.filter((e) => e.startTime)} tasks={tasks.filter((t) => t.dueDate === day && t.dueTime)} />,
      list: (
        // Like paper: click anywhere below the list to write on it.
        <div className="day-list" onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.querySelector<HTMLElement>('.add-line input')?.focus(); }}>
          <div className="lines-head">
            <h2>To do {name}</h2>
            {slipped.length > 0 && (
              <button className="plain" style={{ color: 'var(--peach-text)' }} onClick={() => actions.bringTo(slipped, today)}>
                Bring {slipped.length} to today
              </button>
            )}
          </div>
          {allDay.length > 0 && <div className="pills day-events" aria-label="All day" role="group">{allDay.map((e) => <Link key={e.id} className="chip" href={eventLink(e)}>{e.title}</Link>)}</div>}
          {slipped.map((t) => <TaskLine key={t.id} task={t} slipped {...p} />)}
          {todo.map((t) => <TaskLine key={t.id} task={t} day={day} {...p} />)}
          <QuickAdd key={day} line today={today} day={isToday ? undefined : day} projects={projects} onAdd={(text) => actions.add(text, undefined, day)} />
          {done.length > 0 && (
            <section aria-label={`Done ${name}`}>
              <div className="lines-head"><h2>Done {name}</h2><span className="sub">{done.reduce((xp, t) => xp + taskXp(t), 0)} XP</span></div>
              {done.map((t) => <TaskLine key={t.id} task={t} day={day} {...p} />)}
            </section>
          )}
        </div>
      ),
      routines: due > 0 && (
            <section aria-label="Routines">
              <div className="lines-head"><h2>Routines</h2><span className="sub">{due} due</span></div>
              {dueRoutines.map((r) => {
                const late = -routineDueIn(r, today);
                return (
                  <div key={r.id} className="ln">
                    <button className="check" data-routine aria-label={`Done: ${r.name}`} onClick={() => void actions.routineDone(r.id)} />
                    <span className="title">{r.name}</span>
                    <span className="meta">{late === 0 ? 'due today' : late === 1 ? 'due yesterday' : `${late} days late`}</span>
                  </div>
                );
              })}
              {gym && <GymLine gym={gym} trained={actions.trained} />}
              {toStudy.map((c) => (
                <div key={c.id} className="ln">
                  <button className="check" data-routine aria-label={`Studied today: ${c.title}`} onClick={() => void actions.studied(c)} />
                  <span className="title">{c.title}{c.url && <a style={{ marginLeft: 6 }} href={c.url} target="_blank" rel="noreferrer noopener" aria-label={`Open ${c.title}`}><ExternalLink size={12} /></a>}</span>
                  <span className="meta">study</span>
                </div>
              ))}
            </section>
          ),
      undated: (
          <section className="day-undated" aria-label="No date yet">
            <div className="lines-head"><h2>No date yet</h2><span className="sub">{undated.length}</span></div>
            {undated.slice(0, UNDATED).map((t) => (
              <div key={t.id} className="ln" data-item={t.id} aria-current={p.selectedId === t.id} onClick={() => actions.open(t.id)} onPointerDown={(e) => startDrag(e, { zone: '.hours', onDrop: dropOnHours(t.id, day, actions) })}>
                <i className="dot" style={{ background: projectColor(projects, t.projectId) }} title={projects.find((x) => x.id === t.projectId)?.name ?? 'No project'} />
                <button className="plain title">{t.title}</button>
                <button className="btn sm" aria-label={`Do ${t.title} ${name}`} onClick={(e) => { e.stopPropagation(); actions.update(t.id, { dueDate: day }); }}>{isToday ? 'Today' : showDate(day, { weekday: 'short' })}</button>
              </div>
            ))}
            {undated.length > UNDATED && <div className="ln sub">{undated.length - UNDATED} more in Someday</div>}
            {!undated.length && <div className="ln sub">Everything has a day.</div>}
          </section>
      ),
    }} />
  );
  if (customizing) return board;
  return (
    <section className="paper" aria-label="Day page">
      <div className="paper-head">
        <span className="m big-date">{Number(day.slice(8))}</span>
        <div style={{ flex: 1 }}>
          <b>{showDate(day, { weekday: 'long' })}</b>
          <div className="sub">{showDate(day, { month: 'long', year: 'numeric' })}, week {isoWeek(day)}, day {dayOfYear(day)}</div>
        </div>
        {!isToday && <button className="btn" onClick={() => setPicked(null)}>Today</button>}
        <div className="day-count">
          <div className="m">{todo.length} to do, {done.length} done</div>
          {minutes > 0 && <div className="sub">about {Math.round(minutes / 6) / 10} h of work</div>}
        </div>
        <DayStrip day={day} today={today} tasks={tasks} projects={projects} pick={(d) => setPicked(d === today ? null : d)} />
      </div>
      {board}
      <WriteButton today={today} day={isToday ? undefined : day} projects={projects} onAdd={(text) => actions.add(text, undefined, day)} />
    </section>
  );
}

const UNDATED = 9;

/** The week around the shown day. Click a day to open it. */
function DayStrip({ day, today, tasks, projects, pick }: { day: IsoDate; today: IsoDate; tasks: Task[]; projects: Project[]; pick: (d: IsoDate) => void }) {
  return (
    <div className="day-strip" role="group" aria-label="Days of the week">
      <button className="btn g icon" aria-label="Week before" onClick={() => pick(addDays(day, -7))}><ChevronLeft size={16} /></button>
      {weekOf(day).map((d) => {
        const open = tasks.filter((t) => isOpen(t) && t.dueDate === d);
        return (
          <button key={d} aria-pressed={d === day} data-today={d === today || undefined} aria-label={`${showDate(d, { weekday: 'long', month: 'long', day: 'numeric' })}, ${open.length} to do`} onClick={() => pick(d)}>
            {showDate(d, { weekday: 'short' })}<b className="m">{Number(d.slice(8))}</b>
            <span>{open.slice(0, 5).map((t) => <i key={t.id} style={{ background: projectColor(projects, t.projectId) }} />)}</span>
          </button>
        );
      })}
      <button className="btn g icon" aria-label="Week after" onClick={() => pick(addDays(day, 7))}><ChevronRight size={16} /></button>
    </div>
  );
}

const HOUR_PX = 40;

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
export const dropOnHours = (id: string, day: IsoDate, actions: TaskActions) => (target: HTMLElement | null, e: PointerEvent) => {
  if (target) actions.update(id, { dueDate: day, dueTime: timeAt(target, e.clientY) });
};

// Today's timed tasks on an hour grid: drag a block to move it, its bottom edge to change its length, or Alt+arrows. Click an empty hour to write a task there.
function Hours({ tasks, events, projects, today, day, actions }: ViewProps & { day: IsoDate; events: CalendarEvent[] }) {
  const [draftAt, setDraftAt] = useState<string | null>(null);
  const [stretch, setStretch] = useState<{ id: string; height: number } | null>(null);
  const { dayStart: from, dayEnd: to } = useCalendarSettings().settings;
  const gridHeight = (to - from) * HOUR_PX;
  const draftY = draftAt ? (toMinutes(draftAt) / 60 - from) * HOUR_PX : 0;
  const now = new Date();
  const nowY = (now.getHours() - from + now.getMinutes() / 60) * HOUR_PX;
  return (
    <div className="hours" data-from={from} data-to={to} style={{ height: gridHeight }} aria-label={day === today ? "Today's schedule" : `Schedule for ${showDate(day, { weekday: 'long' })}`} title="Click an hour to add a to-do there"
      onClick={(e) => { if (!(e.target as HTMLElement).closest('.block, .hour-draft')) setDraftAt(timeAt(e.currentTarget, e.clientY)); }}>
      {Array.from({ length: to - from }, (_, i) => (
        <div key={i} className="hr" style={{ top: i * HOUR_PX }}><span>{clockHour(from + i)}</span></div>
      ))}
      {layoutBlocks(tasks, events, day, from, to).map(({ block, top, height, col, cols }) => {
        const place = { left: `calc(72px + (100% - 88px) * ${col / cols})`, right: 'auto', width: `calc((100% - 88px) / ${cols} - 3px)` };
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
              background: `color-mix(in srgb, ${color} 24%, var(--base))`, borderLeft: `4px solid ${color}`, textDecoration: t.status === 'done' ? 'line-through' : undefined,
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
          <QuickAdd line time={draftAt} today={today} day={day === today ? undefined : day} projects={projects} onAdd={(text, time) => actions.add(text, time, day)} onClose={() => setDraftAt(null)} />
        </div>
      )}
      {day === today && nowY >= 0 && nowY <= HOUR_PX * (to - from) && <div className="now" style={{ top: nowY }} aria-hidden><SunMoon day={now.getHours() >= 7 && now.getHours() < 18} /></div>}
    </div>
  );
}

const SunMoon = ({ day }: { day: boolean }) => (
  <svg viewBox="0 0 26 26" width="26" height="26">
    <circle cx="13" cy="13" r="12" fill="var(--mantle)" />
    {day ? <><circle cx="13" cy="13" r="6" fill="var(--peach)" /><path d="M13 1.500v3M13 21.500v3M1.500 13h3M21.500 13h3M5 5l2 2M19 19l2 2M5 21l2-2M19 7l2-2" stroke="var(--peach)" strokeWidth="2.2" strokeLinecap="round" /></>
      : <path d="M21 16A9.500 9.500 0 1 1 11 4a7.500 7.500 0 0 0 10 12z" fill="var(--yellow)" />}
  </svg>
);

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
      zone: '.week-cols > div, .week-undated',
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
      onDrop: (target) => { const day = target?.dataset.day; if (target && (day || null) !== t.dueDate) actions.update(t.id, { dueDate: day || null }); },
    });
  }

  const week = tasks.filter((t) => t.dueDate && t.dueDate >= days[0]! && t.dueDate <= days[6]!);
  const open = week.filter(isOpen).length;
  const undated = tasks.filter((t) => isOpen(t) && !t.dueDate);
  return (
    <section className="paper" aria-label="Week">
      <div className="paper-head week-head">
        <span className="m big-date">{isoWeek(days[0]!)}</span>
        <div style={{ flex: 1 }}>
          <b>{offset === 0 ? 'This week' : offset === 1 ? 'Next week' : offset === -1 ? 'Last week' : offset > 0 ? `In ${offset} weeks` : `${-offset} weeks ago`}</b>
          <div className="sub">week {isoWeek(days[0]!)}, {formatRange(days[0]!, days[6]!)}</div>
          {days[0]! < addDays(today, -30) && <div className="sub" style={{ fontSize: 11.5 }}>Only tasks finished in the last 30 days are shown.</div>}
        </div>
        <span className="m day-count">{open} to do, {week.length - open} done</span>
        <div className="week-nav">
          <button className="btn g i" aria-label="Previous week" onClick={() => setOffset(offset - 1)}><ChevronLeft size={16} /></button>
          {offset !== 0 && <button className="btn" onClick={() => setOffset(0)}>This week</button>}
          <button className="btn g i" aria-label="Next week" onClick={() => setOffset(offset + 1)}><ChevronRight size={16} /></button>
        </div>
      </div>
      <div className="week-cols" ref={grid}>
        {days.map((day, i) => (
          // Like the Day page: click anywhere below the list to write on it.
          <div key={i} data-day={day} className={day === today ? 'today' : undefined} onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.querySelector<HTMLElement>('.add-line input')?.focus(); }}>
            <div className="week-day">
              <span className="m">{Number(day.slice(8))}</span>
              <span>{showDate(day, { weekday: 'long' })}</span>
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
                    {project && <span className="meta"><i className="dot" style={{ background: `var(--${project.color})` }} />{project.name}</span>}
                  </div>
                </div>
              );
            })}
            <QuickAdd line day={day} today={today} projects={projects} onAdd={(text) => actions.add(text, undefined, day)} />
          </div>
        ))}
      </div>
      <section className="week-undated" data-day="" aria-label="No date yet">
        <div className="lines-head"><h2>No date yet</h2><span className="sub">{undated.length ? 'pick a day for one' : 'everything has a day'}</span></div>
        <div>
          {undated.map((t) => (
            <div key={t.id} className="ln" data-item={t.id} aria-current={selectedId === t.id} onClick={() => actions.open(t.id)}
              onPointerDown={(e) => startDrag(e, { zone: '.week-cols > div', onDrop: (target) => { if (target?.dataset.day) actions.update(t.id, { dueDate: target.dataset.day }); } })}>
              <button className="check" aria-label={`Complete ${t.title}`} data-p={t.priority} onClick={(e) => { e.stopPropagation(); void actions.toggle(t.id); }} />
              <button className="plain title">{t.title}</button>
              <MoveButton task={t} today={today} actions={actions} />
              <i className="dot" style={{ background: projectColor(projects, t.projectId) }} title={projects.find((p) => p.id === t.projectId)?.name ?? 'No project'} />
            </div>
          ))}
        </div>
      </section>
      <WriteButton today={today} projects={projects} onAdd={(text) => actions.add(text, undefined, today)} />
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

  // Drop above the first card whose middle is below the pointer. To do can have two columns of cards, so a card further right counts too.
  const drop = (id: string) => (target: HTMLElement | null, e: PointerEvent) => {
    const status = target?.dataset.status as TaskStatus | undefined;
    if (!status) return;
    const cards = [...target!.querySelectorAll<HTMLElement>('.kc')].filter((c) => c.dataset.id !== id);
    const x = Math.max(e.clientX, cards[0]?.getBoundingClientRect().left ?? 0);
    const before = cards.find((c) => { const r = c.getBoundingClientRect(); return r.left > x || (r.right >= x && e.clientY < r.top + r.height / 2); });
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
        <div className="project-chips" role="group" aria-label="Filter by project">
          <button aria-pressed={!projectId} onClick={() => setProjectId(null)}>All projects<span className="m">{tasks.filter(isOpen).length}</span></button>
          {projects.map((p) => (
            <button key={p.id} style={{ '--c': `var(--${p.color})` } as React.CSSProperties} aria-pressed={projectId === p.id} onClick={() => setProjectId(p.id)}>{p.name}<span className="m">{tasks.filter((t) => isOpen(t) && t.projectId === p.id).length}</span></button>
          ))}
        </div>
      )}
      <div className="board">
        {COLUMNS.map((c) => {
          const cards = column(c.status);
          return (
            <section key={c.status} aria-label={c.name} className="column" data-status={c.status}>
              <div className="column-body">
                <h3>{c.name}<span className="sub">{cards.length}</span></h3>
                {c.status !== 'done' && <NewCard status={c.status} column={c.name} today={today} projects={projects} projectId={projectId} project={project} milestones={milestones} onAdd={actions.addCard} />}
                <div className="cards">{cards.map((t) => (
                  <div key={t.id} style={{ '--c': projectColor(projects, t.projectId) } as React.CSSProperties} data-id={t.id} data-item={t.id} className={`kc${t.status === 'done' ? ' done' : ''}`} aria-current={selectedId === t.id}
                    onPointerDown={(e) => startDrag(e, { zone: '.column', onDrop: drop(t.id) })} onClick={() => actions.open(t.id)}>
                    {(t.priority === 'high' || t.priority === 'urgent') && <span className="kc-label" data-priority={t.priority}>{t.priority === 'urgent' ? 'Urgent' : 'High'}</span>}
                    <InlineTitle opens className="t" value={t.title} label={`Rename ${t.title}`} onSave={(title) => actions.update(t.id, { title })} />
                    <CardFacts task={t} today={today} place={project ? milestones.length > 1 && milestones.find((m) => m.id === t.milestoneId)?.name : projects.find((p) => p.id === t.projectId)?.name} />
                    <button className="btn g sm icon kc-open" aria-label={`Open ${t.title}`} aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight"
                      onClick={(e) => { e.stopPropagation(); actions.open(t.id); }} onKeyDown={(e) => keyMove(t, e)}><Pencil size={13} /></button>
                  </div>
                ))}</div>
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
      {place && <span>{place}</span>}
      {t.notes && <AlignLeft size={13} role="img" aria-label="Has notes" />}
      {t.github && <span title="GitHub issue">#{t.github.number}</span>}
      {t.dueDate && <span data-slipped={slipped || undefined} className="kc-day">{slipped ? lateFrom(t.dueDate, today) : formatDay(t.dueDate, today)}</span>}
    </span>
  );
}

export function ListView(p: ViewProps & { which: 'someday' | 'done' }) {
  const { tasks, projects, today } = p;
  const groups: { name: string; note: string; items: Task[] }[] = [];
  if (p.which === 'someday') {
    const items = tasks.filter((t) => isOpen(t) && !t.dueDate);
    for (const project of [...projects, null]) {
      const own = items.filter((t) => t.projectId === (project?.id ?? null));
      if (own.length) groups.push({ name: project?.name ?? 'No project', note: `${own.length}`, items: own });
    }
  } else {
    const items = tasks.filter((t) => !isOpen(t)).sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''));
    const yesterday = addDays(today, -1);
    for (const [name, is] of [['Today', (d) => d === today], ['Yesterday', (d) => d === yesterday], ['Earlier', (d) => !d || d < yesterday]] as [string, (d: IsoDate | null) => boolean][]) {
      const own = items.filter((t) => is(doneOn(t)));
      if (own.length) groups.push({ name, note: `${own.reduce((xp, t) => xp + taskXp(t), 0)} XP`, items: own });
    }
  }
  return (
    <section aria-label={p.which === 'someday' ? 'Someday' : 'Done'} className="task-lists sheet">
      {groups.map((g) => (
        <section key={g.name} aria-label={g.name}>
          <div className="lines-head"><h2>{g.name}</h2><span className="sub">{g.note}</span></div>
          {g.items.map((t) => <TaskLine key={t.id} task={t} {...p} />)}
        </section>
      ))}
      {!groups.length && <div className="empty">{p.which === 'someday' ? 'Nothing here. Tasks with no date wait on this page.' : 'Nothing finished in the last 30 days.'}</div>}
    </section>
  );
}

function formatRange(from: IsoDate, to: IsoDate) {
  const f = showDate;
  return `${f(from, { day: 'numeric', month: 'short' })} – ${f(to, { day: 'numeric', month: 'short' })}`;
}
