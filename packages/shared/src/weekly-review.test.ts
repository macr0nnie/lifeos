import { describe, expect, it } from 'vitest';
import { reviewWeeks, summarizeReview, type ReviewInput } from './weekly-review';

describe('weekly review', () => {
  it('uses completed Monday–Sunday weeks, even on Sunday and around a year boundary', () => {
    expect(reviewWeeks('2027-01-03')).toEqual({ current: '2026-12-21', previous: '2026-12-14' });
    expect(reviewWeeks('2027-01-04')).toEqual({ current: '2026-12-28', previous: '2026-12-21' });
  });
  it('averages only logged days, preserves recorded zero, deduplicates activity and study dates, and counts actual tasks', () => {
    const input: ReviewInput = {
      metrics: [
        { date: '2026-12-21', kind: 'sleep_minutes', value: 420 },
        { date: '2026-12-22', kind: 'sleep_minutes', value: 480 },
        { date: '2026-12-21', kind: 'screen_minutes', value: 0 },
        { date: '2026-12-28', kind: 'steps', value: 1000 },
      ],
      workouts: [{ date: '2026-12-21', kind: 'gym' }, { date: '2026-12-21', kind: 'gym' }, { date: '2026-12-22', kind: 'meditation' }],
      studyDates: ['2026-12-21', '2026-12-21', '2026-12-28'],
      studyDaysGoal: 5,
      tasks: [{ date: '2026-12-21', projectId: 'a', projectName: 'First' }, { date: '2026-12-27', projectId: 'a', projectName: 'First' }, { date: '2026-12-28', projectId: 'b', projectName: 'Second' }],
    };
    const r = summarizeReview(input, '2026-12-21');
    expect(r.metrics).toEqual([{ kind: 'sleep_minutes', days: 2, average: 450 }, { kind: 'steps', days: 0, average: null }, { kind: 'screen_minutes', days: 1, average: 0 }]);
    expect(r).toMatchObject({ activeDays: 1, gymDays: 1, studyDays: 1, studyGoal: 5, projectTasks: 2, projects: [{ id: 'a', name: 'First', count: 2 }] });
  });
});
