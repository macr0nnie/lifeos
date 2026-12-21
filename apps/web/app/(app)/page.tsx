import type { Project, Task } from '@lifeos/shared';
import { get } from '@/lib/server-api';
import type { HabitsData } from './habits/HabitsApp';
import { HomeApp } from './HomeApp';
import './home.css';

export default async function HomePage() {
  // The server's date only sets how far back habit history goes, as on the Habits page.
  const [t, p, h] = await Promise.all([
    get<{ tasks: Task[] }>('/tasks'),
    get<{ projects: Project[] }>('/projects'),
    get<HabitsData>(`/habits?today=${new Date().toISOString().slice(0, 10)}`),
  ]);
  return <HomeApp initialTasks={t.body?.tasks ?? []} projects={p.body?.projects ?? []} habitsData={h.body} />;
}
