import type { Project, Task } from '@lifeos/shared';
import { get } from '@/lib/server-api';
import { CalendarApp } from './CalendarApp';
import './calendar.css';

export default async function CalendarPage() {
  const [t, p, f] = await Promise.all([
    get<{ tasks: Task[] }>('/tasks'),
    get<{ projects: Project[] }>('/projects'),
    get<{ files: { file: string; count: number }[] }>('/calendar/files'),
  ]);
  return <CalendarApp initialTasks={t.body?.tasks ?? []} projects={p.body?.projects ?? []} initialFiles={f.body?.files ?? []} />;
}
