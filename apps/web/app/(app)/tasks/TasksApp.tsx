'use client';
import { useState } from 'react';
import { addDays, focusByAge, gymDays, lastTrained, trainingWorkout, isOpen, isWorkoutCheckin, parseQuickAdd, WORKOUT_CHECKINS, workoutCheckinLabel, historicalWorkoutCheckin, type IsoDate, type LearningItem, type Project, type Task, type Workout } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { useAppSettings } from '@/lib/app-settings';
import { projectFor } from '@/lib/tasks';
import { record, undo } from '@/lib/undo';
import { QuickAdd } from './QuickAdd';
import { TaskPanel } from './TaskPanel';
import { RoutinePanel, RoutinesView } from './routines';
import { useTaskActions } from './useTaskActions';
import { useRoutines, type RoutineData } from './useRoutines';
import { BoardView, DayView, ListView, WeekView, viewCounts, type Actions, type StudyDay, type View } from './views';
import { useOpen } from '@/lib/open';
import { useToday } from '@/lib/today';
import { Toast, type Notice } from '@/components/Toast';
import { TabPill } from '@/components/TabPill';
import { Keys } from '@/components/Keys';
import { useKept } from '@/lib/kept';

const VIEWS: { id: View; label: string }[] = [
  { id: 'day', label: 'Day' },
  { id: 'week', label: 'Week' },
  { id: 'board', label: 'Board' },
  { id: 'routines', label: 'Routines' },
  { id: 'someday', label: 'Someday' },
  { id: 'done', label: 'Done' },
];

// "Today" is the browser's date, so the page renders only in the browser.


interface Props { initialTasks: Task[]; initialProjects: Project[]; initialRoutines: RoutineData; courses: LearningItem[]; initialStudyDays: StudyDay[]; initialWorkouts: Workout[]; initialTaskId: string | null }

export function TasksApp({ initialTasks, initialProjects, initialRoutines, courses, initialStudyDays, initialWorkouts, initialTaskId }: Props) {
  const today = useToday();
  const { app } = useAppSettings();
  const [tasks, setTasks] = useState(initialTasks);
  const [projects, setProjects] = useState(initialProjects);
  const [studyDays, setStudyDays] = useState(initialStudyDays);
  const [workouts, setWorkouts] = useState(initialWorkouts);
  const [view, setView] = useKept<View>('tasks.view', 'day');
  const [notice, setNotice] = useState<Notice>('');
  const { run, create, find, selectedId, setSelectedId, freshId, savedAt, actions: core } = useTaskActions(tasks, setTasks, today, setNotice, initialTaskId);
  const store = useRoutines(initialRoutines, today, setNotice);
  const { routines } = store;

  useOpen(!!today, setSelectedId);

  if (!today) return null;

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

  const actions: Actions = {
    ...core,
    add,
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
    checkedWorkout: async (category, done) => {
      await run(async () => {
        const row = await api<{ workouts: Workout[] }>(`/health-data/checkins/${today}/${category}`, { method: 'PUT', body: { done } });
        setWorkouts((ws) => [...ws.filter((w) => w.date !== today || !isWorkoutCheckin(w, category)), ...row.workouts]);
        setNotice(done ? workoutCheckinLabel(category) + ' logged' : 'Check-in removed');
      });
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
  const gym = app.plain && trainedOn.size < app.gymDays && !trainedOn.has(today) ? { done: trainedOn.size, goal: app.gymDays, focus: focusByAge(lastTrained(workouts, today)) } : null;
  const workoutCheckins = (app.plain || app.gymDays === 0 ? [] : WORKOUT_CHECKINS).map((category) => {
    const rows = workouts.filter((w) => w.date === today && isWorkoutCheckin(w, category));
    return { category, done: rows.length > 0, protectedHistory: historicalWorkoutCheckin(rows) };
  });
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
          (document.querySelector<HTMLElement>('.capture-box input, .day-list .add-line input, .week-cols .today .add-line input') ?? document.querySelector<HTMLElement>('.week .add-line input'))?.focus();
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
          {view === 'day' && <DayView {...props} toStudy={toStudy} gym={gym} workoutCheckins={workoutCheckins} />}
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
