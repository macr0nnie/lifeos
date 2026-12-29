'use client';
import { useState } from 'react';
import { addDays, byBoardOrder, isOpen, parseQuickAdd, type IsoDate, type LearningItem, type Project, type Task, type TaskCreate, type TaskPatch, type TaskStatus, focusByAge, GYM_GOAL, gymDays, lastTrained, trainingWorkout, type Training, type Workout } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { collapse } from '@/lib/motion';
import { projectFor } from '@/lib/tasks';
import { created, record, removeLater, undo } from '@/lib/undo';
import { QuickAdd } from './QuickAdd';
import { TaskPanel } from './TaskPanel';
import { RoutinePanel, RoutinesView } from './routines';
import { useRoutines, type RoutineData } from './useRoutines';
import { BoardView, DayView, ListView, WeekView, viewCounts, type Actions, type StudyDay, type View } from './views';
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

const lastSave = new Map<string, TaskPatch>(); // the newest change per task

interface Props { initialTasks: Task[]; initialProjects: Project[]; initialRoutines: RoutineData; courses: LearningItem[]; initialStudyDays: StudyDay[]; initialWorkouts: Workout[]; initialTaskId: string | null }

export function TasksApp({ initialTasks, initialProjects, initialRoutines, courses, initialStudyDays, initialWorkouts, initialTaskId }: Props) {
  const today = useToday();
  const [tasks, setTasks] = useState(initialTasks);
  const [projects, setProjects] = useState(initialProjects);
  const [studyDays, setStudyDays] = useState(initialStudyDays);
  const [workouts, setWorkouts] = useState(initialWorkouts);
  const [view, setView] = useState<View>('day');
  const [selectedId, setSelectedId] = useState<string | null>(initialTaskId);
  const [notice, setNotice] = useState<Notice>('');
  const [freshId, setFreshId] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState(0);
  const store = useRoutines(initialRoutines, today, setNotice);
  const { routines } = store;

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

  // Whether it was saved, so the box can keep the text when it wasn't.
  async function add(text: string, time?: string, day?: IsoDate): Promise<boolean> {
    if (view === 'routines') return store.add(text);
    const parsed = parseQuickAdd(text, today!, day);
    if (!parsed.title) return false;
    const project = parsed.project ? await run(() => projectFor(parsed.project!, projects)) : null;
    if (project) setProjects((ps) => (ps.some((p) => p.id === project.id) ? ps : [...ps, project]));
    return create({
      id: crypto.randomUUID(),
      title: parsed.title,
      dueDate: parsed.dueDate ?? day ?? (view === 'someday' ? null : today),
      dueTime: parsed.dueTime ?? time ?? null,
      priority: parsed.priority ?? 'normal',
      projectId: project?.id ?? null,
      repeatEvery: parsed.repeat?.every ?? null,
      repeatUnit: parsed.repeat?.unit ?? null,
    });
  }

  async function create(body: TaskCreate): Promise<boolean> {
    const task = await run(() => api<Task>('/tasks', { method: 'POST', body }));
    if (!task) return false;
    setTasks((ts) => [...ts, task]);
    setFreshId(task.id);
    setTimeout(() => setFreshId((f) => (f === task.id ? null : f)), 1300);
    created(task.title, task.id, ...inList(task));
    return true;
  }

  // Hide, restore and delete on the server, for lib/undo.
  const inList = (task: Task) => [
    () => setTasks((ts) => ts.filter((t) => t.id !== task.id)), () => setTasks((ts) => [...ts.filter((t) => t.id !== task.id), task]), () => api(`/tasks/${task.id}`, { method: 'DELETE' }),
  ] as const;
  // A late reply to an older change must not put the task back.
  const patchTask = (id: string, patch: TaskPatch) => {
    lastSave.set(id, patch);
    return run(() => api<Task>(`/tasks/${id}`, { method: 'PATCH', body: patch }).then((row) => { if (lastSave.get(id) === patch) replace(row); setSavedAt(Date.now()); }), () =>
      setTasks((ts) => ts.map((t) => (t.id === id ? ({ ...t, ...patch } as Task) : t))));
  };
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
    add,
    // Goes above the other cards, right under the button, and stays there after a reload.
    addCard: (card) => create({ ...card, id: crypto.randomUUID(), sortOrder: Math.min(1, ...tasks.filter((t) => t.status === card.status).map((t) => t.sortOrder ?? 1)) - 1 }),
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
    routineDone: store.toggle,
    trained: async (focus) => {
      let id = '';
      const log = () => run(async () => {
        const row = await api<Workout>('/health-data/workouts', { method: 'POST', body: { id: crypto.randomUUID(), date: today, ...trainingWorkout(focus) } });
        id = row.id;
        setWorkouts((ws) => [...ws, row]);
        return true;
      });
      const unlog = () => run(async () => {
        await api(`/health-data/workouts/${id}`, { method: 'DELETE' });
        setWorkouts((ws) => ws.filter((w) => w.id !== id));
      });
      if (!(await log())) return;
      setNotice({ text: `Logged ${focus}`, action: { label: 'Undo', run: undo } });
      record(`Gym: ${focus}`, unlog, log);
    },
    studied: async (course) => {
      const save = (worked: boolean) => run(async () => {
        await api(`/learning/items/${course.id}/days`, { method: 'PUT', body: { date: today, worked } });
        setStudyDays((ds) => [...ds.filter((d) => d.itemId !== course.id || d.date !== today), ...(worked ? [{ itemId: course.id, date: today }] : [])]);
        return true;
      });
      if (!(await save(true))) return;
      setNotice({ text: `Studied today: ${course.title}`, action: { label: 'Undo', run: undo } });
      record(`Study ${course.title}`, () => save(false), () => save(true));
    },
  };


  const counts = viewCounts(tasks, routines, today);
  const todayOpen = counts.day;
  const trainedOn = gymDays(workouts, today);
  const gym = trainedOn.size < GYM_GOAL && !trainedOn.has(today) ? { done: trainedOn.size, focus: focusByAge(lastTrained(workouts, today)) } : null;
  const toStudy = courses.filter((c) => !studyDays.some((d) => d.itemId === c.id && d.date === today));
  const props = { tasks, projects, routines, today, selectedId, freshId, actions };
  const selected = tasks.find((t) => t.id === selectedId) ?? null;
  const show = (v: View) => { setView(v); setSelectedId(null); store.setOpened(null); };
  const on = (act: (t: Task, item: HTMLElement | null) => void) => (item: HTMLElement | null) => { const t = find(item?.dataset.item ?? selectedId ?? ''); if (t) act(t, item); };

  return (
    <div className="split">
      <Keys on={{
        n: () => {
          document.querySelector<HTMLElement>('.new-card-btn')?.click();
          (document.querySelector<HTMLElement>('.capture-box input, .day-list .add-line input, .week .today .add-line input') ?? document.querySelector<HTMLElement>('.week .add-line input'))?.focus();
        },
        // The row's own check, where there is one, so finishing looks the same as a click.
        x: on((t, item) => { const check = item?.querySelector<HTMLElement>('.check'); if (check) check.click(); else void actions.toggle(t.id); }),
        r: on((t, item) => { const title = item?.querySelector<HTMLElement>('.inline-title'); if (title) title.click(); else { setSelectedId(t.id); requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.panel .title-input')?.select()); } }),
        t: on((t) => { if (isOpen(t)) actions.update(t.id, { dueDate: today }); }),
        s: on((t) => { if (isOpen(t)) actions.update(t.id, { dueDate: addDays(today, 1) }); }),
        Delete: on((t) => actions.remove(t.id)),
        Escape: () => { setSelectedId(null); store.setOpened(null); },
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

        {view !== 'day' && view !== 'week' && view !== 'board' && <QuickAdd today={today} projects={projects} forRoutines={view === 'routines'} onAdd={add} />}

        <div key={view} className="xfade">
          {view === 'day' && <DayView {...props} toStudy={toStudy} gym={gym} />}
          {view === 'week' && <WeekView {...props} />}
          {view === 'board' && <BoardView {...props} />}
          {view === 'routines' && <RoutinesView store={store} today={today} />}
          {(view === 'someday' || view === 'done') && <ListView {...props} which={view} />}
        </div>
      </div>

      {view === 'routines' ? <RoutinePanel store={store} today={today} />
        : selected && <TaskPanel key={selected.id} task={selected} projects={projects} today={today} showColumn={view === 'board'} actions={actions} savedAt={savedAt} onClose={() => setSelectedId(null)} />}
      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}
