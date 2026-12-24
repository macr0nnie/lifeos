import type { Task } from '@lifeos/shared';
import { api } from './client-api';

/** Undo a finish: reopen the task at its old status and drop the repeat copy it made. */
export async function unfinish(task: Task, next: Task | null) {
  let row = await api<Task>(`/tasks/${task.id}/reopen`, { method: 'POST' });
  if (task.status !== 'todo' && task.status !== 'done') row = await api<Task>(`/tasks/${task.id}`, { method: 'PATCH', body: { status: task.status } });
  if (next) await api(`/tasks/${next.id}`, { method: 'DELETE' });
  return row;
}
