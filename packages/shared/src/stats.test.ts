import { describe, expect, it } from 'vitest';
import { averageCompare, finishedByProject, monthCompare, projectFocus, savingsRate, weekCompare } from './index';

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

  it('averages a health number over the days that have one, and counts finished tasks per project', () => {
    const sleep = (date: string, value: number) => ({ date, kind: 'sleep_minutes' as const, value });
    const metrics = [sleep('2026-12-14', 400), sleep('2026-12-20', 441), sleep('2026-12-13', 300), { date: '2026-12-14', kind: 'steps' as const, value: 9000 }];
    expect(averageCompare(metrics, 'sleep_minutes', '2026-12-14', '2026-12-20')).toEqual({ now: 421, before: 300 });
    expect(averageCompare(metrics, 'steps', '2026-12-14', '2026-12-20')).toEqual({ now: 9000, before: null });
    const done = (projectId: string | null, d: string | null) => ({ projectId, completedAt: d && noon(d) });
    const tasks = [done('a', '2026-12-14'), done('b', '2026-12-15'), done('b', '2026-12-20'), done('b', '2026-12-21'), done('c', '2026-12-13'), done('c', null), done(null, '2026-12-15')];
    expect(finishedByProject([{ id: 'a' }, { id: 'b' }, { id: 'c' }], tasks, '2026-12-14', '2026-12-20').map((p) => [p.project.id, p.done])).toEqual([['b', 2], ['a', 1]]);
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

  it('says which projects need attention and which moved most this week', () => {
    const today = '2026-12-28';
    const task = (projectId: string, fields: object) => ({ projectId, status: 'todo' as const, completedAt: null, dueDate: null, priority: 'normal' as const, ...fields });
    const done = (projectId: string, d: string) => task(projectId, { status: 'done', completedAt: noon(d), dueDate: '2026-12-01' });
    const tasks = [task('a', { dueDate: today }), task('b', { dueDate: '2026-12-27' }), task('b', { dueDate: '2026-12-27', priority: 'urgent' }), task('c', { priority: 'urgent' }), task('d', { dueDate: '2026-12-30' }), done('d', today), done('d', '2026-12-22'), done('a', '2026-12-23'), done('c', '2026-12-21')];
    const { attention, worked } = projectFocus(['a', 'b', 'c', 'd'].map((id) => ({ id })), tasks, today);
    expect(attention.map((r) => [r.project.id, r.late, r.now, r.urgent])).toEqual([['b', 2, 0, 0], ['a', 0, 1, 0], ['c', 0, 0, 1]]);
    expect(worked.map((r) => [r.project.id, r.done])).toEqual([['d', 2], ['a', 1]]);
  });
});
