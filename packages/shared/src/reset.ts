import { z } from 'zod';
import { Id } from './ids';
import { addDays, weekday, type IsoDate } from './dates';
import { isDone, isScheduled, type Habit } from './habits';
import { isOpen, type Task } from './tasks';

// The week being planned starts on the Monday after today (counting tomorrow): on Sunday that is next week,
// mid-week it is this week ("catching up"). The look-back is the 7 days before it.
export function resetWeeks(today: IsoDate) {
  const tomorrow = addDays(today, 1);
  const plan = addDays(tomorrow, -weekday(tomorrow));
  return { lookBack: addDays(plan, -7), plan };
}

export const weekDates = (monday: IsoDate) => Array.from({ length: 7 }, (_, i) => addDays(monday, i));

// Tasks that were due in the week: how many got done, and which open ones need a decision.
export function taskLookBack(tasks: Task[], monday: IsoDate) {
  const end = addDays(monday, 6);
  const planned = tasks.filter((t) => t.dueDate != null && t.dueDate >= monday && t.dueDate <= end);
  return { planned: planned.length, done: planned.filter((t) => !isOpen(t)).length, notDone: planned.filter(isOpen) };
}

export type HabitCell = 'done' | 'missed' | 'off';

// One row of the look-back habit grid: each day of the week and a score such as "4/5".
export function habitWeek(h: Habit, values: Map<IsoDate, number>, rest: Set<IsoDate>, monday: IsoDate) {
  const cells: HabitCell[] = weekDates(monday).map((d) =>
    isDone(h, values.get(d) ?? 0) ? 'done' : !isScheduled(h, d) || rest.has(d) ? 'off' : 'missed');
  const done = cells.filter((c) => c === 'done').length;
  const open = cells.filter((c) => c !== 'off').length;
  const need = h.schedule === 'weekly' ? Math.min(h.timesPerWeek ?? 1, open) : open;
  return { cells: h.schedule === 'weekly' ? cells.map((c) => (c === 'missed' ? 'off' : c)) : cells, done: Math.min(done, need), need };
}

export const InboxCreate = z.object({ id: Id, text: z.string().trim().min(1).max(500) });
export const ResetSave = z.object({ priorities: z.array(z.string().trim().max(200)).max(3), finished: z.boolean() });
export type ResetSave = z.infer<typeof ResetSave>;
export interface InboxItem { id: string; text: string; createdAt: string }
export interface WeeklyReset { weekStart: IsoDate; priorities: string[]; finishedAt: string | null }
