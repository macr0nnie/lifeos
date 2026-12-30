import { describe, expect, it } from 'vitest';
import { monthCompare, projectPace, savingsRate, weekCompare } from './index';

const noon = (d: string) => new Date(`${d}T12:00:00`).toISOString();

describe('stats', () => {
  it('compares part of a week with the same days a week earlier', () => {
    const { now, before } = weekCompare({
      tasks: [{ completedAt: noon('2026-12-14') }, { completedAt: noon('2026-12-16') }, { completedAt: noon('2026-12-08') }, { completedAt: noon('2026-12-10') }, { completedAt: null }],
      habits: [{ id: 'water', kind: 'amount', target: 8, steps: null }],
      habitDays: [{ habitId: 'water', date: '2026-12-15', value: 8 }, { habitId: 'water', date: '2026-12-14', value: 3 }, { habitId: 'gone', date: '2026-12-14', value: 9 }],
      studyDays: [{ date: '2026-12-15' }, { date: '2026-12-15' }],
      workouts: [{ date: '2026-12-07' }, { date: '2026-12-13' }],
      transactions: [{ date: '2026-12-16', amountCents: 500 }, { date: '2026-12-16', amountCents: -9000 }, { date: '2026-12-09', amountCents: 700 }],
    }, '2026-12-14', '2026-12-16');
    expect(now).toEqual({ tasks: 2, habits: 1, study: 1, workouts: 0, spentCents: 500 });
    expect(before).toEqual({ tasks: 1, habits: 0, study: 0, workouts: 1, spentCents: 700 });
  });

  it('gives no savings rate without income, and a negative one when overspent', () => {
    expect([savingsRate(0, 500), savingsRate(1000, 750), savingsRate(1000, 1500)]).toEqual([null, 0.25, -0.5]);
  });

  it('compares a running month with the same days, and a finished month with the whole one', () => {
    const tx = (date: string, amountCents: number, envelopeId: string | null = null) => ({ date, amountCents, envelopeId });
    const list = [tx('2026-01-01', -10000), tx('2026-01-05', 1000, 'food'), tx('2026-01-30', 4000, 'food'), tx('2026-02-01', -10000), tx('2026-02-03', 2500, 'food'), tx('2026-02-04', 300, 'deleted')];
    const half = monthCompare(list, [{ id: 'food' }, { id: 'fun' }], '2026-02-10');
    expect(half).toMatchObject({ until: '2026-01-10', rate: 0.72, lastRate: 0.5, spentBefore: 1000 });
    expect(half.changes).toEqual([{ id: 'food', now: 2500, before: 1000 }, { id: null, now: 300, before: 0 }]);
    const whole = monthCompare(list, [{ id: 'food' }], '2026-02-28');
    expect(whole).toMatchObject({ until: '2026-01-31', spentBefore: 5000 });
    expect(whole.changes.at(-1)).toEqual({ id: 'food', now: 2500, before: 5000 });
  });

  it('counts finished tasks by week and flags only unfinished projects that stood still', () => {
    const today = '2026-12-28';
    const done = (projectId: string, d: string) => ({ projectId, status: 'done' as const, completedAt: noon(d), createdAt: noon('2026-11-01') });
    const open = (projectId: string, d: string) => ({ projectId, status: 'todo' as const, completedAt: null, createdAt: noon(d) });
    const tasks = [done('a', today), done('a', '2026-12-21'), done('a', '2026-12-01'), open('a', '2026-11-01'), done('b', '2026-12-10'), open('b', '2026-12-27'), done('c', '2026-12-10'), open('d', '2026-12-20'), open('e', '2026-12-01')];
    const pace = (id: string, ms: { projectId: string; doneAt: string | null }[] = []) => projectPace(tasks, ms, id, today);
    expect(pace('a')).toEqual({ weeks: [1, 0, 1, 1], open: 1, quietDays: null });
    expect(pace('b').quietDays).toBe(18);
    expect(pace('b', [{ projectId: 'b', doneAt: noon('2026-12-26') }]).quietDays).toBeNull();
    expect([pace('c').quietDays, pace('d').quietDays, pace('e').quietDays]).toEqual([null, null, 27]);
  });
});
