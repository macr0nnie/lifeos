import type { Routine } from '@lifeos/shared';
export type TaskStatus = 'todo' | 'doing' | 'waiting' | 'done';
export interface Task { id: string; title: string; status: TaskStatus; dueDate?: string | null; dueTime?: string | null; priority?: string; notes?: string | null; completedAt?: string | null }
export interface Habit {
  id: string; name: string; kind: 'check' | 'amount' | 'steps'; target: number; unit: string | null; step: number | null;
  steps: { group: string; name: string }[] | null; archivedAt: string | null; autoFrom: 'gym' | null; startDate: string;
  schedule: 'daily' | 'weekdays' | 'weekly'; weekdays: number[] | null; timesPerWeek?: number | null;
}
export interface Day { habitId: string; date: string; value: number; stepsDone: boolean[] | null }
export interface Snapshot { user: { id: string; displayName: string }; today: string; tasks: Task[]; habits: { habits: Habit[]; days: Day[]; restDays: string[] }; routines?: Routine[] } // servers before app version 0.3 send no routines
export type Command =
  | { type: 'task.create'; task: { id: string; title: string; dueDate?: string | null; priority?: 'low' | 'normal' | 'high' | 'urgent' } }
  | { type: 'task.complete'; taskId: string; today: string; expectedStatus: TaskStatus }
  | { type: 'task.reopen'; taskId: string; expectedStatus: TaskStatus }
  | { type: 'habit.setDay'; habitId: string; date: string; today: string; value: number; stepsDone: boolean[] | null; expectedValue: number; expectedStepsDone: boolean[] | null };
export interface Op { id: string; command: Command; state: 'pending' | 'sent' | 'blocked'; error?: string }
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
export const habitDay = (snapshot: Snapshot, id: string, date: string): Day =>
  snapshot.habits.days.find(d => d.habitId === id && d.date === date) ?? { habitId: id, date, value: 0, stepsDone: null };
export function project(snapshot: Snapshot, ops: Op[]): Snapshot {
  const result: Snapshot = { ...snapshot, tasks: [...snapshot.tasks], habits: { ...snapshot.habits, days: [...snapshot.habits.days] } };
  for (const {command:c} of ops) {
    if (c.type === 'task.create') {
      if (!result.tasks.some(t => t.id === c.task.id)) result.tasks.unshift({ ...c.task, status: 'todo' });
    } else if (c.type === 'task.complete' || c.type === 'task.reopen') {
      result.tasks = result.tasks.map(t => t.id === c.taskId ? {...t, status: c.type === 'task.complete' ? 'done' : 'todo'} : t);
    } else {
      result.habits.days = result.habits.days.filter(d => d.habitId !== c.habitId || d.date !== c.date);
      result.habits.days.push({ habitId: c.habitId, date: c.date, value: c.value, stepsDone: c.stepsDone });
    }
  }
  return result;
}
export function makeDayChange(snapshot: Snapshot, habit: Habit, date: string, value: number, stepsDone: boolean[] | null): Command {
  const previous = habitDay(snapshot, habit.id, date);
  return { type:'habit.setDay',habitId:habit.id,date,today:date,value,stepsDone,expectedValue:previous.value,expectedStepsDone:previous.stepsDone };
}
