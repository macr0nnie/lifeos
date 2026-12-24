'use client';
import { useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronRight, Clock, Trash2 } from 'lucide-react';
import {
  addDays, byBoardOrder, dayOfYear, daysBetween, isOpen, isoWeek, overlapColumns, isSlipped, localToday, routineDueIn, toMinutes, weekOf, type IsoDate, type Project, type Routine, type Task, type TaskPatch, type TaskStatus,
} from '@lifeos/shared';
import { altArrow, startDrag } from '@/lib/drag';
import { InlineTitle } from '@/components/InlineTitle';
import { flipFrom, reduced } from '@/lib/motion';
import { formatDay, QuickAdd } from './QuickAdd';

export type View = 'day' | 'week' | 'board' | 'routines' | 'someday' | 'done';

export interface Actions {
  add: (text: string, time?: string) => Promise<void>;
  open: (id: string) => void;
  update: (id: string, patch: TaskPatch) => void;
  toggle: (id: string) => Promise<void>;
  move: (id: string, status: TaskStatus) => Promise<void>;
  reorder: (id: string, status: TaskStatus, beforeId: string | null) => void;
  remove: (id: string) => void;
  routineDone: (id: string) => Promise<void>;
  routineRemove: (id: string) => void;
}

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
function TaskLine({ task, projects, today, selectedId, freshId, actions, slipped }: { task: Task; slipped?: boolean } & Omit<ViewProps, 'tasks' | 'routines'>) {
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
      {task.dueTime && <span className="meta">{task.dueTime}</span>}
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

export function DayView(p: ViewProps) {
  const [showDone, setShowDone] = useState(false);
  const { tasks, routines, today, actions } = p;
  const slipped = tasks.filter((t) => isSlipped(t, today));
  const todo = tasks.filter((t) => isOpen(t) && t.dueDate === today).sort(byTime);
  const doneToday = tasks.filter((t) => !isOpen(t) && doneOn(t) === today);
  const dueRoutines = routines.filter((r) => routineDueIn(r, today) <= 0);
  const minutes = todo.reduce((sum, t) => sum + (t.estimateMinutes ?? 0), 0);
  const d = new Date(`${today}T12:00:00`);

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
        <Hours {...p} tasks={tasks.filter((t) => t.dueDate === today && t.dueTime)} />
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
          {slipped.map((t) => <TaskLine key={t.id} task={t} slipped {...p} />)}
          {dueRoutines.map((r) => (
            <div key={r.id} className="ln">
              <button className="check" data-routine aria-label={`Done: ${r.name}`} onClick={() => void actions.routineDone(r.id)} />
              <span className="title">{r.name}</span>
              <span className="meta" style={{ color: 'var(--teal)' }}>↻ routine</span>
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

const FIRST_HOUR = 8;
const LAST_HOUR = 22;
const HOUR_PX = 32;
const GRID_PX = 480; // .hours in tasks.css
const toY = (minutes: number) => ((minutes - FIRST_HOUR * 60) / 60) * HOUR_PX;

function layoutBlocks(tasks: Task[]) {
  const timed = tasks.map((task) => {
    const [h, m] = task.dueTime!.split(':').map(Number);
    const start = h! * 60 + m!;
    return { task, start, end: start + Math.max(30, task.estimateMinutes ?? 30) };
  }).filter((b) => b.start >= FIRST_HOUR * 60 && b.start <= LAST_HOUR * 60);
  const columns = overlapColumns(timed);
  return timed.map((b, i) => ({ task: b.task, top: toY(b.start), height: Math.max(16, ((b.end - b.start) / 60) * HOUR_PX - 2), ...columns[i]! }));
}

// Snap a pointer position on the hour grid to a 15-minute time.
const timeAt = (grid: HTMLElement, y: number, offset = 0) => {
  const m = Math.round((FIRST_HOUR * 60 + ((y - grid.getBoundingClientRect().top) / HOUR_PX) * 60 - offset) / 15) * 15;
  const t = Math.min(LAST_HOUR * 60 + 45, Math.max(0, m));
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};
const shift = (time: string, by: number) => {
  const [h, m] = time.split(':').map(Number);
  const t = Math.min(23 * 60 + 45, Math.max(0, h! * 60 + m! + by));
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};
export const dropOnHours = (id: string, actions: Actions) => (target: HTMLElement | null, e: PointerEvent) => {
  if (target) actions.update(id, { dueTime: timeAt(target, e.clientY) });
};

// Today's timed tasks on an hour grid: drag a block to move it, its bottom edge to change its length, or Alt+arrows. Click an empty hour to write a task there.
function Hours({ tasks, projects, today, actions }: ViewProps) {
  const [draftAt, setDraftAt] = useState<string | null>(null);
  const draftY = draftAt ? toY(toMinutes(draftAt)) : 0;
  const [stretch, setStretch] = useState<{ id: string; height: number } | null>(null);
  const now = new Date();
  const nowY = toY(now.getHours() * 60 + now.getMinutes());
  return (
    <div className="hours" aria-label="Today's schedule" title="Click an hour to add a to-do there"
      onClick={(e) => { if (!(e.target as HTMLElement).closest('.block, .hour-draft')) setDraftAt(timeAt(e.currentTarget, e.clientY)); }}>
      {Array.from({ length: LAST_HOUR - FIRST_HOUR + 1 }, (_, i) => (
        <div key={i} className="hr" style={{ top: i * HOUR_PX }}><span>{String(FIRST_HOUR + i).padStart(2, '0')}</span></div>
      ))}
      {layoutBlocks(tasks).map(({ task: t, top, height, col, cols }) => {
        const color = projectColor(projects, t.projectId);
        const length = Math.max(30, t.estimateMinutes ?? 30);
        return (
          <button key={t.id} className="block" data-item={t.id} onClick={() => actions.open(t.id)} title={t.title}
            aria-label={`${t.title}, ${t.dueTime}, ${length} minutes`} aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown Shift+Alt+ArrowUp Shift+Alt+ArrowDown"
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
              top, height: stretch?.id === t.id ? stretch.height : height, left: `calc(34px + (100% - 42px) * ${col / cols})`, right: 'auto', width: `calc((100% - 42px) / ${cols} - 2px)`,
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
        <div className="hour-draft" title="" style={draftY > GRID_PX / 2 ? { bottom: GRID_PX - draftY - HOUR_PX } : { top: draftY }}>
          <QuickAdd line time={draftAt} today={today} projects={projects} onAdd={actions.add} onClose={() => setDraftAt(null)} />
        </div>
      )}
      {nowY >= 0 && nowY <= HOUR_PX * (LAST_HOUR - FIRST_HOUR + 1) && <div className="now" style={{ top: nowY - 4 }} aria-hidden />}
    </div>
  );
}

export function WeekView({ tasks, projects, today, selectedId, actions }: ViewProps) {
  const days = weekOf(today);
  return (
    <section className="paper" aria-label="Week">
      <div className="paper-head" style={{ padding: '12px 16px' }}>
        <b>{formatRange(days[0]!, days[6]!)}</b>
      </div>
      <div className="week">
        {days.map((day) => (
          <div key={day} className={day === today ? 'today' : undefined}>
            <div style={{ padding: '10px 10px 6px', display: 'flex', alignItems: 'baseline', gap: 6 }}>
              <span className="m" style={{ fontSize: 22, fontWeight: 600, color: day === today ? 'var(--acc)' : undefined }}>{Number(day.slice(8))}</span>
              <span className="sub" style={{ fontSize: 11.5 }}>{new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short' })}</span>
            </div>
            {tasks.filter((t) => t.dueDate === day).sort(byTime).map((t) => (
              <button key={t.id} className={t.status === 'done' ? 'done' : undefined} data-item={t.id} aria-current={selectedId === t.id} onClick={() => actions.open(t.id)}>
                <i className="dot" style={{ background: projectColor(projects, t.projectId) }} />{t.title}
              </button>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}

const COLUMNS: { status: TaskStatus; name: string; color: string }[] = [
  { status: 'todo', name: 'To do', color: 'var(--overlay1)' },
  { status: 'doing', name: 'Doing', color: 'var(--mauve)' },
  { status: 'waiting', name: 'Waiting', color: 'var(--yellow)' },
  { status: 'done', name: 'Done', color: 'var(--green)' },
];

export function BoardView({ tasks, projects, today, selectedId, actions }: ViewProps) {
  const [projectId, setProjectId] = useState<string | null>(null);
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
      {projects.length > 0 && (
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
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '2px 4px 4px' }}>
                <i className="dot" style={{ background: c.color }} /><b style={{ flex: 1, fontSize: 13 }}>{c.name}</b><span className="m sub" style={{ fontSize: 11 }}>{cards.length}</span>
              </div>
              {cards.map((t) => (
                <div key={t.id} data-id={t.id} data-item={t.id} className={`kc${t.status === 'done' ? ' done' : ''}`} aria-current={selectedId === t.id}
                  onPointerDown={(e) => startDrag(e, { zone: '.column', onDrop: drop(t.id) })} onClick={() => actions.open(t.id)}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <InlineTitle className="t" value={t.title} label={`Rename ${t.title}`} onSave={(title) => actions.update(t.id, { title })} />
                    <button className="btn g sm icon" aria-label={`Open ${t.title}`} aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight"
                      onClick={(e) => { e.stopPropagation(); actions.open(t.id); }} onKeyDown={(e) => keyMove(t, e)}><ChevronRight size={14} /></button>
                  </span>
                  <span style={{ display: 'flex', gap: 8, fontSize: 11.5, color: 'var(--muted)', flexWrap: 'wrap', alignItems: 'center' }}>
                    <i className="dot" style={{ width: 7, height: 7, background: projectColor(projects, t.projectId) }} />
                    {projects.find((p) => p.id === t.projectId)?.name ?? 'No project'}
                    {t.dueDate && <span style={{ color: isSlipped(t, today) ? 'var(--peach)' : undefined }}>{isSlipped(t, today) ? 'slipped' : formatDay(t.dueDate, today)}</span>}
                  </span>
                </div>
              ))}
            </section>
          );
        })}
      </div>
    </>
  );
}

export function RoutinesView({ routines, today, actions }: ViewProps) {
  const sorted = [...routines].sort((a, b) => routineDueIn(a, today) - routineDueIn(b, today));
  return (
    <section aria-label="Routines" className="paper" style={{ backgroundImage: 'none' }}>
      <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 4 }}>
        <b style={{ fontSize: 15 }}>Routines</b>
        <span className="sub" style={{ fontSize: 12.5 }}>Chores that come back a set time after you last did them. No streaks, nothing to break.</span>
      </div>
      {sorted.map((r) => {
        const dueIn = routineDueIn(r, today);
        const since = r.lastDoneOn ? daysBetween(r.lastDoneOn, today) : null;
        const color = dueIn < 0 ? 'var(--peach)' : dueIn === 0 ? 'var(--teal)' : 'var(--overlay1)';
        return (
          <div key={r.id} className="routine">
            <div style={{ flex: '0 0 200px', display: 'flex', flexDirection: 'column' }}>
              <span style={{ fontWeight: 500 }}>{r.name}</span>
              <span className="sub" style={{ fontSize: 11.5 }}>
                every {r.everyDays === 7 ? 'week' : r.everyDays === 30 ? 'month' : `${r.everyDays} days`} · {since === null ? 'not done yet' : since === 0 ? 'done today' : since === 1 ? 'done yesterday' : `done ${since} days ago`}
              </span>
            </div>
            <div className="bar" style={{ flex: 1, height: 6 }}><i style={{ width: `${since === null ? 100 : Math.min(100, (since / r.everyDays) * 100)}%`, background: color }} /></div>
            <span className="m" style={{ width: 92, textAlign: 'right', fontSize: 12, color }}>{dueIn < 0 ? `${-dueIn} d overdue` : dueIn === 0 ? 'due today' : `in ${dueIn} d`}</span>
            <button className="btn sm" onClick={() => void actions.routineDone(r.id)}><Check size={14} /> Done</button>
            <button className="btn g sm icon" aria-label={`Delete ${r.name}`} onClick={() => actions.routineRemove(r.id)}><Trash2 size={14} /></button>
          </div>
        );
      })}
      {!routines.length && <div className="empty">No routines yet. Add one above, e.g. <span className="m">laundry every 7 days</span>.</div>}
    </section>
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
