import type { Project, Task } from '@lifeos/shared';
import { get } from '@/lib/server-api';
import { TasksApp } from './TasksApp';
import type { RoutineData } from './useRoutines';
import './tasks.css';

export default async function TasksPage({ searchParams }: { searchParams: Promise<{ task?: string }> }) {
  const { task } = await searchParams;
  const [t, p, r] = await Promise.all([
    get<{ tasks: Task[] }>('/tasks'),
    get<{ projects: Project[] }>('/projects'),
    get<RoutineData>('/routines'),
  ]);
  return <TasksApp initialTasks={t.body?.tasks ?? []} initialProjects={p.body?.projects ?? []} initialRoutines={r.body ?? { routines: [], areas: [] }} initialTaskId={task ?? null} />;
}
