import type { IsoDate } from './dates';
import { isOpen, type Priority, type Task } from './tasks';

const RANK: Record<Priority, number> = { urgent: 0, high: 1, normal: 2, low: 3 };

// Home's "Next up": open tasks due today or earlier, overdue first, then urgent, high, and by due time.
export function priorities(tasks: Task[], today: IsoDate): Task[] {
  return tasks
    .filter((t) => isOpen(t) && t.dueDate != null && t.dueDate <= today)
    .sort((a, b) =>
      Number(b.dueDate! < today) - Number(a.dueDate! < today)
      || RANK[a.priority] - RANK[b.priority]
      || (a.dueTime ?? '99').localeCompare(b.dueTime ?? '99'));
}

export const greeting = (hour: number) => (hour < 5 ? 'Good night' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening');
