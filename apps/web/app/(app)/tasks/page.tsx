import type { Project, Routine, Task } from '@lifeos/shared';
import { get } from '@/lib/server-api';
import { TasksApp } from './TasksApp';
import './tasks.css';

export default async function TasksPage({ searchParams }: { searchParams: Promise<{ task?: string }> }) {
  const { task } = await searchParams;
  const [t, p, r] = await Promise.all([
    get<{ tasks: Task[] }>('/tasks'),
    get<{ projects: Project[] }>('/projects'),
    get<{ routines: Routine[] }>('/routines'),
  ]);
  return <TasksApp initialTasks={t.body?.tasks ?? []} initialProjects={p.body?.projects ?? []} initialRoutines={r.body?.routines ?? []} initialTaskId={task ?? null} />;
}
