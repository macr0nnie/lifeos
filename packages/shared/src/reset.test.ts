import { describe, expect, it } from 'vitest';
import { habitWeek, resetWeeks, taskLookBack, type Habit, type Task } from './index';

const task = (title: string, dueDate: string | null, status: Task['status'] = 'todo'): Task => ({
  id: title, title, notes: null, status, priority: 'normal', projectId: null, milestoneId: null, dueDate, dueTime: null, estimateMinutes: null,
  repeatEvery: null, repeatUnit: null, completedAt: status === 'done' ? '2026-12-10T10:00:00Z' : null, createdAt: '2026-12-01T00:00:00Z',
});
const habit = (fields: Partial<Habit>): Habit => ({
  id: 'h', name: 'H', color: 'green', kind: 'check', target: 1, unit: null, step: null, steps: null, schedule: 'daily', weekdays: null,
  timesPerWeek: null, attribute: 'vitality', onHealth: false, autoFrom: null, startDate: '2026-01-01', archivedAt: null, ...fields,
});

describe('reset weeks', () => {
  it('plans next week on Sunday and this week mid-week', () => {
    expect(resetWeeks('2026-12-20')).toEqual({ lookBack: '2026-12-14', plan: '2026-12-21' });
    expect(resetWeeks('2026-12-16')).toEqual({ lookBack: '2026-12-07', plan: '2026-12-14' });
    expect(resetWeeks('2026-12-14')).toEqual({ lookBack: '2026-12-07', plan: '2026-12-14' });
  });

  it('counts the week\'s planned tasks and lists the open ones', () => {
    const tasks = [task('a', '2026-12-07', 'done'), task('b', '2026-12-09'), task('c', '2026-12-13'), task('d', '2026-12-14'), task('e', null)];
    const r = taskLookBack(tasks, '2026-12-07');
    expect([r.planned, r.done, r.notDone.map((t) => t.title)]).toEqual([3, 1, ['b', 'c']]);
  });

  it('scores habits by their schedule, with rest days off', () => {
    const values = new Map([['2026-12-07', 1], ['2026-12-08', 1], ['2026-12-10', 1]]);
    expect(habitWeek(habit({}), values, new Set(['2026-12-09']), '2026-12-07')).toMatchObject({ done: 3, need: 6, cells: ['done', 'done', 'off', 'done', 'missed', 'missed', 'missed'] });
    expect(habitWeek(habit({ schedule: 'weekdays', weekdays: [0, 1, 2, 3, 4] }), values, new Set(), '2026-12-07')).toMatchObject({ done: 3, need: 5 });
    expect(habitWeek(habit({ schedule: 'weekly', timesPerWeek: 2 }), values, new Set(), '2026-12-07')).toMatchObject({ done: 2, need: 2, cells: ['done', 'done', 'off', 'done', 'off', 'off', 'off'] });
  });

  it('asks nothing of a weekly habit before it started, and no more than the days left in its first week', () => {
    const gym = (startDate: string) => habitWeek(habit({ schedule: 'weekly', timesPerWeek: 3, startDate }), new Map(), new Set(), '2026-12-07');
    expect(gym('2026-12-14')).toMatchObject({ done: 0, need: 0 });
    expect(gym('2026-12-12')).toMatchObject({ done: 0, need: 2 });
    expect(gym('2026-12-07')).toMatchObject({ done: 0, need: 3 });
  });
});
