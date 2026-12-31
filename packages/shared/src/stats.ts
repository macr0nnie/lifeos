import { addDays, addMonths, daysBetween, localToday, type IsoDate } from './dates';
import { isDone, type Habit } from './habits';
import { monthRange, type Envelope, type Transaction } from './money';
import type { Metric } from './life';
import type { Task } from './tasks';

export interface WeekSources {
  tasks: Pick<Task, 'completedAt'>[];
  habits: Pick<Habit, 'id' | 'kind' | 'target' | 'steps'>[];
  habitDays: { habitId: string; date: IsoDate; value: number }[];
  studyDays: { date: IsoDate }[];
  workouts: { date: IsoDate }[];
  transactions: Pick<Transaction, 'date' | 'amountCents'>[];
}
const finishedOn = (t: Pick<Task, 'completedAt'>) => (t.completedAt ? localToday(new Date(t.completedAt)) : null);

// The days from `from` to `to`, next to the same days a week earlier, so half a week is never compared with a whole one.
export function weekCompare(s: WeekSources, from: IsoDate, to: IsoDate) {
  const habit = new Map(s.habits.map((h) => [h.id, h]));
  const ticks = s.habitDays.filter((d) => habit.has(d.habitId) && isDone(habit.get(d.habitId)!, d.value));
  const count = (a: IsoDate, b: IsoDate) => {
    const inside = (d: IsoDate | null) => d != null && d >= a && d <= b;
    return {
      tasks: s.tasks.filter((t) => inside(finishedOn(t))).length,
      habits: ticks.filter((d) => inside(d.date)).length,
      study: new Set(s.studyDays.map((d) => d.date).filter(inside)).size,
      workouts: s.workouts.filter((w) => inside(w.date)).length,
      spentCents: s.transactions.filter((t) => t.amountCents > 0 && inside(t.date)).reduce((sum, t) => sum + t.amountCents, 0),
    };
  };
  return { now: count(from, to), before: count(addDays(from, -7), addDays(to, -7)) };
}

/** The average of a health number over the days that have one, next to the same days a week earlier; null without any. */
export function averageCompare(metrics: Pick<Metric, 'date' | 'kind' | 'value'>[], kind: Metric['kind'], from: IsoDate, to: IsoDate) {
  const average = (a: IsoDate, b: IsoDate) => {
    const values = metrics.filter((m) => m.kind === kind && m.date >= a && m.date <= b).map((m) => m.value);
    return values.length ? Math.round(values.reduce((sum, v) => sum + v, 0) / values.length) : null;
  };
  return { now: average(from, to), before: average(addDays(from, -7), addDays(to, -7)) };
}

/** How many tasks each project finished from `from` to `to`, most first. Projects without any are left out. */
export const finishedByProject = <P extends { id: string }>(projects: P[], tasks: Pick<Task, 'projectId' | 'completedAt'>[], from: IsoDate, to: IsoDate) => projects
  .map((project) => ({ project, done: tasks.filter((t) => t.projectId === project.id && t.completedAt && finishedOn(t)! >= from && finishedOn(t)! <= to).length }))
  .filter((p) => p.done).sort((a, b) => b.done - a.done);

// The share of income that was not spent; null without income. Below zero when more went out than came in.
export const savingsRate = (incomeCents: number, spentCents: number) => (incomeCents > 0 ? (incomeCents - spentCents) / incomeCents : null);

// Spending per envelope up to `at`, next to the same days of the month before. A finished month is compared with the whole one.
export function monthCompare(transactions: Pick<Transaction, 'date' | 'amountCents' | 'envelopeId'>[], envelopes: Pick<Envelope, 'id'>[], at: IsoDate) {
  const { first, last } = monthRange(at);
  const start = addMonths(first, -1);
  const until = at === last ? addDays(first, -1) : addMonths(at, -1);
  const add = (from: IsoDate, to: IsoDate) => {
    const list = transactions.filter((t) => t.date >= from && t.date <= to);
    const spending = list.filter((t) => t.amountCents > 0);
    const sum = (ts: typeof list) => ts.reduce((s, t) => s + t.amountCents, 0);
    return {
      rate: savingsRate(-sum(list.filter((t) => t.amountCents < 0)), sum(spending)),
      spent: sum(spending),
      in: (id: string | null) => sum(spending.filter((t) => (envelopes.some((e) => e.id === t.envelopeId) ? t.envelopeId : null) === id)),
    };
  };
  const now = add(first, at);
  const before = add(start, until);
  const changes = [...envelopes.map((e) => e.id), null]
    .map((id) => ({ id, now: now.in(id), before: before.in(id) }))
    .filter((c) => c.now !== c.before)
    .sort((a, b) => b.now - b.before - (a.now - a.before));
  return { rate: now.rate, lastRate: add(start, addDays(first, -1)).rate, spentBefore: before.spent, until, changes };
}

export const QUIET_DAYS = 14;

/** The projects with to-dos that can't wait, most of them first, and the ones where most was finished in the last seven days. */
export function projectFocus<P extends { id: string }>(projects: P[], tasks: Pick<Task, 'projectId' | 'status' | 'completedAt' | 'dueDate' | 'priority'>[], today: IsoDate) {
  const rows = projects.map((project) => {
    const mine = tasks.filter((t) => t.projectId === project.id);
    const open = mine.filter((t) => t.status !== 'done');
    const late = open.filter((t) => t.dueDate && t.dueDate < today).length;
    const now = open.filter((t) => t.dueDate === today).length;
    const urgent = open.filter((t) => t.priority === 'urgent' && !(t.dueDate && t.dueDate <= today)).length;
    const done = mine.filter((t) => { const d = finishedOn(t); return d && daysBetween(d, today) < 7; }).length;
    return { project, late, now, urgent, done };
  });
  return {
    attention: rows.filter((r) => r.late + r.now + r.urgent).sort((a, b) => b.late - a.late || b.now - a.now || b.urgent - a.urgent),
    worked: rows.filter((r) => r.done).sort((a, b) => b.done - a.done),
  };
}
