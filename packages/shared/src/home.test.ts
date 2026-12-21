import { describe, expect, it } from 'vitest';
import { greeting, priorities, type Task } from './index';

const WED = '2026-12-16';
const task = (title: string, fields: Partial<Task>): Task => ({
  id: title, title, notes: null, status: 'todo', priority: 'normal', projectId: null, dueDate: WED, dueTime: null, estimateMinutes: null,
  repeatEvery: null, repeatUnit: null, completedAt: null, createdAt: '2026-12-01T00:00:00Z', ...fields,
});

describe('priorities', () => {
  it('puts overdue first, then urgent, high and due time, and leaves out done, later and undated tasks', () => {
    const list = [
      task('late low', { dueDate: '2026-12-14', priority: 'low' }),
      task('normal 09:00', { dueTime: '09:00' }),
      task('normal untimed', {}),
      task('high', { priority: 'high' }),
      task('urgent 17:00', { priority: 'urgent', dueTime: '17:00' }),
      task('done', { status: 'done' }),
      task('tomorrow', { dueDate: '2026-12-17', priority: 'urgent' }),
      task('someday', { dueDate: null }),
    ];
    expect(priorities(list, WED).map((t) => t.title)).toEqual(['late low', 'urgent 17:00', 'high', 'normal 09:00', 'normal untimed']);
  });

  it('greets by the hour', () => {
    expect([3, 9, 14, 21].map(greeting)).toEqual(['Good night', 'Good morning', 'Good afternoon', 'Good evening']);
  });
});
