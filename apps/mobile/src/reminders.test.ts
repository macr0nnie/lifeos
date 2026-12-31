import { describe, expect, it } from 'vitest';
import type { Habit, Snapshot } from './model';
import { planReminders } from './reminders';

const today = '2026-12-30'; // a Wednesday
const now = new Date(`${today}T07:00:00`);
const habit = (h: Partial<Habit>): Habit => ({ id: 'h', name: 'Read', kind: 'check', target: 1, step: null, unit: null, steps: null, archivedAt: null, autoFrom: null, startDate: today, schedule: 'daily', weekdays: null, ...h });
const snap = (s: Partial<Snapshot>, habits: Habit[] = [], days: Snapshot['habits']['days'] = [], restDays: string[] = []): Snapshot =>
  ({ user: { id: 'u', displayName: 'Test' }, today, tasks: [], habits: { habits, days, restDays }, ...s });
const on = (s: Snapshot, channel: string, from = now) => planReminders(s, today, from).filter(r => r.channel === channel);
const day = (d: Date) => d.getDate();

describe('reminders', () => {
  it('fires a timed task once, at its time, and never for done or past ones', () => {
    const task = { id: 't', title: 'Dentist', status: 'todo' as const, dueDate: today, dueTime: '15:30' };
    expect(on(snap({ tasks: [task] }), 'tasks')).toEqual([expect.objectContaining({ title: 'Dentist', at: new Date(`${today}T15:30:00`) })]);
    expect(on(snap({ tasks: [{ ...task, status: 'done' }] }), 'tasks')).toEqual([]);
    expect(on(snap({ tasks: [task] }), 'tasks', new Date(`${today}T16:00:00`))).toEqual([]);
  });
  it('puts today before overdue in the morning list, adds routines and works without them', () => {
    const tasks = [{ id: 'a', title: 'Late', status: 'todo' as const, dueDate: '2026-12-20' }, { id: 'b', title: 'Now', status: 'todo' as const, dueDate: today }, { id: 'c', title: 'Someday', status: 'todo' as const }];
    expect(on(snap({ tasks }), 'today')[0]).toMatchObject({ title: '2 things to do today', body: 'Now, Late' });
    const routines = [{ id: 'r', name: 'Bins', areaId: null, everyDays: 7, weekdays: null, monthDay: null, movedTo: null, lastDoneOn: '2026-12-23', createdAt: '2026-12-01T12:00:00Z' }];
    expect(on(snap({ routines }), 'today')[0]).toMatchObject({ title: '1 thing to do today', body: 'Bins', at: new Date(`${today}T08:30:00`) });
  });
  it('leaves out finished habits, rest days and days a habit is not planned', () => {
    const done = [{ habitId: 'h', date: today, value: 1, stepsDone: null }];
    expect(day(on(snap({}, [habit({})], done), 'habits')[0]!.at)).toBe(31);
    expect(day(on(snap({}, [habit({})], [], [today]), 'habits')[0]!.at)).toBe(31);
    expect(on(snap({}, [habit({ schedule: 'weekdays', weekdays: [4] })]), 'habits').map(r => day(r.at))).toEqual([1, 8]);
  });
  it('stays quiet about a weekly habit until every day left is needed', () => {
    expect(on(snap({}, [habit({ schedule: 'weekly', timesPerWeek: 2 })]), 'habits').slice(0, 2).map(r => day(r.at))).toEqual([2, 3]);
  });
  it('reminds about the reset on Sundays only', () => expect(on(snap({}), 'reset').map(r => day(r.at))).toEqual([3, 10]));
});
