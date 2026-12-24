'use client';
import { useState } from 'react';
import { addDays, byBoardOrder, isOpen, parseQuickAdd, PROJECT_COLORS, type Project, type Routine, type Task, type TaskPatch, type TaskStatus } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { collapse } from '@/lib/motion';
import { created, record, removeLater, undo } from '@/lib/undo';
import { QuickAdd } from './QuickAdd';
import { TaskPanel } from './TaskPanel';
import { BoardView, DayView, ListView, RoutinesView, WeekView, viewCounts, type Actions, type View } from './views';
import { useOpen } from '@/lib/open';
import { useToday } from '@/lib/today';
import { Toast, type Notice } from '@/components/Toast';
import { TabPill } from '@/components/TabPill';
import { Keys } from '@/components/Keys';

const VIEWS: { id: View; label: string }[] = [
  { id: 'day', label: 'Day' },
  { id: 'week', label: 'Week' },
  { id: 'board', label: 'Board' },
  { id: 'routines', label: 'Routines' },
  { id: 'someday', label: 'Someday' },
  { id: 'done', label: 'Done' },
];

// "Today" is the browser's date, so the page renders only in the browser.

interface Props { initialTasks: Task[]; initialProjects: Project[]; initialRoutines: Routine[]; initialTaskId: string | null }

export function TasksApp({ initialTasks, initialProjects, initialRoutines, initialTaskId }: Props) {
  const today = useToday();
  const [tasks, setTasks] = useState(initialTasks);
  const [projects, setProjects] = useState(initialProjects);
  const [routines, setRoutines] = useState(initialRoutines);
  const [view, setView] = useState<View>('day');
  const [selectedId, setSelectedId] = useState<string | null>(initialTaskId);
  const [notice, setNotice] = useState<Notice>('');
  const [freshId, setFreshId] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState(0);

  useOpen(!!today, setSelectedId);

  if (!today) return null;

  const replace = (row: Task) => setTasks((ts) => ts.map((t) => (t.id === row.id ? row : t)));

  // Show the change at once; if the server refuses it, say so and reload the real list.
  async function run<T>(request: () => Promise<T>, optimistic?: () => void): Promise<T | undefined> {
    optimistic?.();
    try {
      return await request();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'That did not save');
      const fresh = await api<{ tasks: Task[] }>('/tasks').catch(() => null);
      if (fresh) setTasks(fresh.tasks);
    }
  }

  async function findOrCreateProject(name: string): Promise<string> {
    const key = name.toLowerCase();
    const match = projects.find((p) => p.name.toLowerCase().replace(/\s+/g, '').startsWith(key));
    if (match) return match.id;
    const color = PROJECT_COLORS[projects.length % PROJECT_COLORS.length];
    const created = await api<Project>('/projects', { method: 'POST', body: { id: crypto.randomUUID(), name, color } });
    setProjects((ps) => [...ps, created]);
    return created.id;
  }

  async function add(text: string) {
    const parsed = parseQuickAdd(text, today!);
    if (!parsed.title) return;
    if (view === 'routines') {
      const r = parsed.repeat;
      const everyDays = r ? r.every * (r.unit === 'week' ? 7 : r.unit === 'month' ? 30 : 1) : 7;
      const routine = await run(() => api<Routine>('/routines', { method: 'POST', body: { id: crypto.randomUUID(), name: parsed.title, everyDays } }));
      if (routine) setRoutines((rs) => [routine, ...rs]);
      return;
    }
    const projectId = parsed.project ? await run(() => findOrCreateProject(parsed.project!)) : null;
    const body = {
      id: crypto.randomUUID(),
      title: parsed.title,
      dueDate: parsed.dueDate ?? (view === 'someday' ? null : today),
      dueTime: parsed.dueTime ?? null,
      priority: parsed.priority ?? 'normal',
      projectId: projectId ?? null,
      repeatEvery: parsed.repeat?.every ?? null,
      repeatUnit: parsed.repeat?.unit ?? null,
    };
    const task = await run(() => api<Task>('/tasks', { method: 'POST', body }));
    if (task) {
      setTasks((ts) => [...ts, task]);
      setFreshId(task.id);
      setTimeout(() => setFreshId((f) => (f === task.id ? null : f)), 1300);
      created(task.title, task.id, ...inList(task));
    }
  }

  // Hide, restore and delete on the server, for lib/undo.
  const inList = (task: Task) => [
    () => setTasks((ts) => ts.filter((t) => t.id !== task.id)), () => setTasks((ts) => [...ts.filter((t) => t.id !== task.id), task]), () => api(`/tasks/${task.id}`, { method: 'DELETE' }),
  ] as const;
  const patchTask = (id: string, patch: TaskPatch) =>
    run(() => api<Task>(`/tasks/${id}`, { method: 'PATCH', body: patch }).then((row) => { replace(row); setSavedAt(Date.now()); }), () =>
      setTasks((ts) => ts.map((t) => (t.id === id ? ({ ...t, ...patch } as Task) : t))));
  const reopen = (task: Task) => run(() => api<Task>(`/tasks/${task.id}/reopen`, { method: 'POST' }).then(replace));
  async function complete(task: Task) {
    const res = await run(() => api<{ task: Task; xp: number; next: Task | null }>(`/tasks/${task.id}/complete`, { method: 'POST', body: { today } }));
    if (!res) return null;
    setTasks((ts) => [...ts.map((t) => (t.id === task.id ? res.task : t)), ...(res.next ? [res.next] : [])]);
    setNotice({ text: res.xp ? `Done: ${task.title} · +${res.xp} XP` : `Done: ${task.title}`, action: { label: 'Undo', run: undo } });
    return res;
  }
  // Undoing a finish reopens the task at its old status and drops the repeat copy it made.
  async function unfinish(task: Task, next: Task | null) {
    await reopen(task);
    if (task.status !== 'todo' && task.status !== 'done') await patchTask(task.id, { status: task.status });
    if (next) {
      await run(() => api(`/tasks/${next.id}`, { method: 'DELETE' }));
      setTasks((ts) => ts.filter((t) => t.id !== next.id));
    }
  }
  const find = (id: string) => tasks.find((t) => t.id === id);

  const actions: Actions = {
    open: (id) => setSelectedId((cur) => (cur === id ? null : id)),
    update: (id: string, patch: TaskPatch) => {
      const task = find(id);
      if (!task) return;
      const before = Object.fromEntries(Object.keys(patch).map((k) => [k, task[k as keyof Task] ?? null])) as TaskPatch;
      void patchTask(id, patch);
      record(`Edit ${task.title}`, () => patchTask(id, before), () => patchTask(id, patch), id);
    },
    toggle: async (id) => {
      const task = find(id);
      if (!task) return;
      if (task.status === 'done') {
        await reopen(task);
        record(`Reopen ${task.title}`, () => complete(task), () => reopen(task), id);
        return;
      }
      const res = await complete(task);
      if (!res) return;
      let next = res.next;
      record(`Finish ${task.title}`, () => unfinish(task, next), async () => { next = (await complete(task))?.next ?? null; }, id);
    },
    move: async (id, status: TaskStatus) => {
      const task = find(id);
      if (!task || task.status === status) return;
      if (status === 'done') return actions.toggle(id);
      if (task.status !== 'done') return actions.update(id, { status });
      const go = async () => { await reopen(task); await patchTask(id, { status }); };
      await go();
      record(`Move ${task.title}`, () => complete(task), go, id);
    },
    // Renumber the target column 1, 2, 3… and save only the cards whose place changed.
    reorder: (id, status, beforeId) => {
      const task = find(id);
      if (!task) return;
      if ((status === 'done') !== (task.status === 'done')) return void actions.move(id, status);
      const cards = tasks.filter((t) => t.status === status && t.id !== id).sort(byBoardOrder);
      const at = beforeId ? cards.findIndex((t) => t.id === beforeId) : -1;
      cards.splice(at < 0 ? cards.length : at, 0, task);
      const after: [string, TaskPatch][] = [];
      const before: [string, TaskPatch][] = [];
      cards.forEach((t, n) => {
        const moved = t.id === id && t.status !== status;
        if (t.sortOrder === n + 1 && !moved) return;
        after.push([t.id, { sortOrder: n + 1, ...(moved ? { status: status as Exclude<TaskStatus, 'done'> } : {}) }]);
        before.push([t.id, { sortOrder: t.sortOrder, ...(moved ? { status: t.status as Exclude<TaskStatus, 'done'> } : {}) }]);
      });
      if (!after.length) return;
      const apply = (list: [string, TaskPatch][]) => Promise.all(list.map(([tid, p]) => patchTask(tid, p)));
      void apply(after);
      record(`Move ${task.title}`, () => apply(before), () => apply(after));
    },
    // The row folds away; the server delete waits 5 s for Undo (lib/undo).
    remove: async (id) => {
      const task = find(id);
      if (!task) return;
      setSelectedId(null);
      await collapse(document.querySelector(`[data-task="${id}"]`));
      removeLater(task.title, ...inList(task), id);
    },
    routineDone: async (id) => {
      const routine = await run(() => api<Routine>(`/routines/${id}/done`, { method: 'POST', body: { today } }));
      if (routine) setRoutines((rs) => rs.map((r) => (r.id === id ? routine : r)));
    },
    routineRemove: (id) => {
      const routine = routines.find((r) => r.id === id);
      if (!routine) return;
      removeLater(routine.name, () => setRoutines((rs) => rs.filter((r) => r.id !== id)), () => setRoutines((rs) => [...rs.filter((r) => r.id !== id), routine]),
        () => api(`/routines/${id}`, { method: 'DELETE' }));
    },
  };


  const counts = viewCounts(tasks, routines, today);
  const todayOpen = counts.day;
  const props = { tasks, projects, routines, today, selectedId, freshId, actions };
  const selected = tasks.find((t) => t.id === selectedId) ?? null;
  const show = (v: View) => { setView(v); setSelectedId(null); };
  const on = (act: (t: Task, item: HTMLElement | null) => void) => (item: HTMLElement | null) => { const t = find(item?.dataset.item ?? selectedId ?? ''); if (t) act(t, item); };

  return (
    <div className="split">
      <Keys on={{
        n: () => document.querySelector<HTMLElement>('.capture-box input')?.focus(),
        // The row's own check, where there is one, so finishing looks the same as a click.
        x: on((t, item) => { const check = item?.querySelector<HTMLElement>('.check'); if (check) check.click(); else void actions.toggle(t.id); }),
        r: on((t, item) => { const title = item?.querySelector<HTMLElement>('.inline-title'); if (title) title.click(); else { setSelectedId(t.id); requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.panel .title-input')?.select()); } }),
        t: on((t) => { if (isOpen(t)) actions.update(t.id, { dueDate: today }); }),
        s: on((t) => { if (isOpen(t)) actions.update(t.id, { dueDate: addDays(today, 1) }); }),
        Delete: on((t) => actions.remove(t.id)),
        Escape: () => setSelectedId(null),
        ...Object.fromEntries(VIEWS.map((v, n) => [n + 1, () => show(v.id)])),
      }} />
      <div className="split-main">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
          <div style={{ flex: 1 }}>
            <h1>Tasks</h1>
            <div className="sub" style={{ marginTop: 6 }}>{todayOpen ? `${todayOpen} ${todayOpen === 1 ? 'thing' : 'things'} today.` : 'Nothing left today.'}</div>
          </div>
          <div role="tablist" aria-label="Task views" className="pills"><TabPill />
            {VIEWS.map((v) => (
              <button key={v.id} role="tab" aria-selected={view === v.id} className="pill" onClick={() => show(v.id)}>
                {v.label} <span className="m">{counts[v.id]}</span>
              </button>
            ))}
          </div>
        </div>

        <QuickAdd today={today} forRoutines={view === 'routines'} onAdd={add} />

        <div key={view} className="xfade">
          {view === 'day' && <DayView {...props} />}
          {view === 'week' && <WeekView {...props} />}
          {view === 'board' && <BoardView {...props} />}
          {view === 'routines' && <RoutinesView {...props} />}
          {(view === 'someday' || view === 'done') && <ListView {...props} which={view} />}
        </div>
      </div>

      <TaskPanel task={selected} tasks={tasks} projects={projects} today={today} showColumn={view === 'board'} actions={actions} savedAt={savedAt} onClose={() => setSelectedId(null)} />
      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}
