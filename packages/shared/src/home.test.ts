import { describe, expect, it } from 'vitest';
import { breakpointFor, fillRows, goalProgress, goalYear, greeting, HomeLayout, normalizeLayout, priorities, spanAt, type Task } from './index';

const WED = '2026-12-16';
const task = (title: string, fields: Partial<Task>): Task => ({
  id: title, title, notes: null, status: 'todo', priority: 'normal', projectId: null, milestoneId: null, dueDate: WED, dueTime: null, estimateMinutes: null,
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

describe('home layout', () => {
  it('clamps known widths, keeps unknown widgets and adds missing ones hidden', () => {
    const layout = normalizeLayout({ v: 1, items: [{ id: 'water', span: 12, hidden: false }, { id: 'myRoom', span: 4, hidden: false }] });
    expect(layout.items[0]).toEqual({ id: 'water', span: 6, hidden: false });
    expect(layout.items[1]).toEqual({ id: 'myRoom', span: 4, hidden: false });
    expect(layout.items.slice(2).map((i) => [i.id, i.hidden])).toEqual([['plan', true], ['priorities', true], ['habits', true], ['week', true], ['goalMoney', true], ['goalCareer', true], ['goalProjects', true], ['goalContent', true], ['sleep', true], ['budget', true], ['countdowns', true], ['mood', true], ['upcoming', true], ['wishList', true], ['reading', true]]);
  });

  it('refuses a widget listed twice', () => {
    expect(HomeLayout.safeParse({ v: 1, items: [{ id: 'water', span: 3 }, { id: 'water', span: 4 }] }).success).toBe(false);
    expect(HomeLayout.parse({ v: 1, items: [{ id: 'water', span: 3 }] }).items[0]!.hidden).toBe(false);
  });

  it('works out widths per breakpoint', () => {
    expect([12, 5, 4, 3, 2].map((s) => spanAt(s, 'desktop'))).toEqual([12, 5, 4, 3, 2]);
    expect([12, 5, 4, 3, 2].map((s) => spanAt(s, 'tablet'))).toEqual([6, 3, 3, 3, 3]);
    expect(spanAt(12, 'phone')).toBe(1);
    expect([1440, 1100, 1099, 700, 699, 390].map(breakpointFor)).toEqual(['desktop', 'desktop', 'tablet', 'tablet', 'phone', 'phone']);
  });

  it('widens each row to the full width', () => {
    expect(fillRows([12, 6, 3, 3, 3, 3, 3, 3], 12)).toEqual([12, 6, 3, 3, 3, 3, 3, 3]);
    expect(fillRows([12, 6, 4, 4, 4, 3], 12)).toEqual([12, 7, 5, 5, 4, 3]);
    expect(fillRows([6, 3, 3, 3], 6)).toEqual([6, 3, 3, 6]);
    expect(fillRows([1, 1], 1)).toEqual([1, 1]);
    expect(fillRows([], 12)).toEqual([]);
  });
});

describe('year goals', () => {
  const none = { savedCents: 0, studyDates: [], milestones: [], published: [] };
  it('plans next year in December', () => {
    expect([goalYear('2026-12-23'), goalYear('2027-03-01')]).toEqual([2027, 2027]);
  });
  it('counts progress from each area', () => {
    expect(goalProgress('money', 5000, 2027, '2027-07-02', { ...none, savedCents: 250_000 })).toMatchObject({ done: 2500, share: 0.5, status: 'On track' });
    expect(goalProgress('career', 100, 2027, '2027-07-02', { ...none, studyDates: ['2027-01-03', '2027-01-03', '2026-12-30', '2027-02-01'] })).toMatchObject({ done: 2, status: 'Behind' });
    expect(goalProgress('projects', null, 2027, '2027-01-10', { ...none, milestones: [{ doneAt: 'x' }, { doneAt: null }] })).toMatchObject({ done: 1, goal: 2, share: 0.5 });
    expect(goalProgress('content', 12, 2027, '2026-12-23', none)).toMatchObject({ share: 0, status: 'Not started' });
    expect(goalProgress('content', 2, 2027, '2027-05-01', { ...none, published: ['2027-02-01', '2027-04-01', null] })).toMatchObject({ status: 'Done' });
  });
});
