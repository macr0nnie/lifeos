import type { InboxItem, Routine, Task } from '@lifeos/shared';
import { get } from '@/lib/server-api';
import type { HabitsData } from '../habits/HabitsApp';
import { ResetApp } from './ResetApp';
import './reset.css';

export default async function ResetPage() {
  const [t, h, r, i] = await Promise.all([
    get<{ tasks: Task[] }>('/tasks'),
    get<HabitsData>(`/habits?today=${new Date().toISOString().slice(0, 10)}`),
    get<{ routines: Routine[] }>('/routines'),
    get<{ items: InboxItem[] }>('/inbox'),
  ]);
  return <ResetApp initialTasks={t.body?.tasks ?? []} habitsData={h.body} initialRoutines={r.body?.routines ?? []} initialInbox={i.body?.items ?? []} />;
}
