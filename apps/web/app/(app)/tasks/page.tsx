import type { LearningItem, Project, Task } from '@lifeos/shared';
import { get } from '@/lib/server-api';
import { TasksApp } from './TasksApp';
import type { RoutineData } from './useRoutines';
import type { StudyDay } from './views';
import './tasks.css';

export default async function TasksPage({ searchParams }: { searchParams: Promise<{ task?: string }> }) {
  const { task } = await searchParams;
  const [t, p, r, l] = await Promise.all([
    get<{ tasks: Task[] }>('/tasks'),
    get<{ projects: Project[] }>('/projects'),
    get<RoutineData>('/routines'),
    get<{ items: LearningItem[]; days: StudyDay[] }>('/learning'),
  ]);
  return <TasksApp initialTasks={t.body?.tasks ?? []} initialProjects={p.body?.projects ?? []} initialRoutines={r.body ?? { routines: [], areas: [] }} courses={(l.body?.items ?? []).filter((i) => i.kind === 'course' && i.status === 'active')} initialStudyDays={l.body?.days ?? []} initialTaskId={task ?? null} />;
}
