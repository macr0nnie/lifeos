import { addDays, isDone, isScheduled, routineDueOn, weekday } from '@lifeos/shared';
import { habitDay, type Habit, type Snapshot } from './model';

export type Channel = 'tasks' | 'today' | 'habits' | 'reset';
export interface Reminder { channel: Channel; at: Date; title: string; body: string }
const DAYS_AHEAD = 14;
const at = (date: string, time: string) => new Date(`${date}T${time.slice(0, 5)}:00`);
const names = (all: string[]) => all.length > 3 ? `${all.slice(0, 3).join(', ')} and ${all.length - 3} more` : all.join(', ');

function stillOpen(s: Snapshot, h: Habit, date: string): boolean {
  if (h.archivedAt || !isScheduled(h, date) || isDone(h, habitDay(s, h.id, date).value)) return false;
  if (h.schedule !== 'weekly') return true;
  // Any days of the week count, so stay quiet until every day left is needed.
  const monday = addDays(date, -weekday(date));
  let needed = h.timesPerWeek ?? 1;
  for (let d = monday; d < date; d = addDays(d, 1)) if (isDone(h, habitDay(s, h.id, d).value)) needed--;
  return needed > 0 && 7 - weekday(date) <= needed;
}

/** Everything the phone should remind about in the next two weeks, from what is saved on it. */
export function planReminders(s: Snapshot, today: string, now = new Date()): Reminder[] {
  const out: Reminder[] = [];
  const open = s.tasks.filter(t => t.status !== 'done');
  for (let n = 0; n < DAYS_AHEAD; n++) {
    const date = addDays(today, n);
    for (const t of open) if (t.dueDate === date && t.dueTime) out.push({ channel: 'tasks', at: at(date, t.dueTime), title: t.title, body: 'Due now' });
    const due = [
      ...open.filter(t => t.dueDate === date), ...open.filter(t => t.dueDate && t.dueDate < date),
    ].map(t => t.title).concat((s.routines ?? []).filter(r => routineDueOn(r) <= date).map(r => r.name));
    if (due.length) out.push({ channel: 'today', at: at(date, '08:30'), title: due.length === 1 ? '1 thing to do today' : `${due.length} things to do today`, body: names(due) });
    const habits = s.habits.restDays.includes(date) ? [] : s.habits.habits.filter(h => stillOpen(s, h, date));
    if (habits.length) out.push({ channel: 'habits', at: at(date, '20:00'), title: 'Habits still open today', body: names(habits.map(h => h.name)) });
    if (weekday(date) === 6) out.push({ channel: 'reset', at: at(date, '18:00'), title: 'Sunday reset', body: 'Look back at the week and plan the next one.' });
  }
  return out.filter(r => r.at > now);
}
