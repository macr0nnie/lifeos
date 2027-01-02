import { describe, expect, it } from 'vitest';
import { addWidget, breakpointFor, currentLayout, defaultLayout, goalProgress, goalYear, greeting, HomeLayout, laptopSpan, LayoutPage, columnsOf, normalizeLayout, PAGE_WIDGETS, pageLayout, partsOf, placeWidget, priorities, removeWidget, resizeWidget, rowSpans, WIDGETS, type Task } from './index';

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
    const layout = normalizeLayout({ v: 2, items: [{ id: 'water', span: 12, hidden: false }, { id: 'myRoom', span: 4, hidden: false }] });
    expect(layout.items[0]).toEqual({ id: 'water', span: 6, hidden: false });
    expect(layout.items[1]).toEqual({ id: 'myRoom', span: 4, hidden: false });
    expect(layout.items.slice(2)).toEqual(WIDGETS.filter((w) => w.id !== 'water').map((w) => ({ id: w.id, span: w.defaultSpan, hidden: true })));
  });

  it('shows a hidden widget at the end, then adds copies after it', () => {
    const start = [{ id: 'water', span: 4, hidden: true }, { id: 'mood', span: 3, hidden: false }];
    const once = addWidget(start, 'water', 'bottle');
    expect(once).toEqual({ added: 'water', items: [start[1], { id: 'water', span: 4, hidden: false, style: 'bottle' }] });
    const twice = addWidget(once.items, 'water', 'bottle');
    expect(twice.items.at(-1)).toEqual({ id: 'water:2', span: 3, hidden: false, style: 'bottle' });
    const third = addWidget(twice.items, 'water', 'bottle');
    expect(third.added).toBe('water:3');
    // The place of a removed copy is free again.
    expect(addWidget(third.items.filter((i) => i.id !== 'water:2'), 'water', 'bottle').added).toBe('water:2');
  });

  it('keeps copies and their styles, and clamps their width like the widget itself', () => {
    const layout = normalizeLayout(HomeLayout.parse({ v: 2, items: [{ id: 'water', span: 3 }, { id: 'water:2', span: 12, style: 'bottle' }] }));
    expect(layout.items[1]).toEqual({ id: 'water:2', span: 6, hidden: false, style: 'bottle' });
  });

  it('refuses an id listed twice', () => {
    expect(HomeLayout.safeParse({ v: 2, items: [{ id: 'water', span: 3 }, { id: 'water', span: 4 }] }).success).toBe(false);
    expect(HomeLayout.parse({ v: 2, items: [{ id: 'water', span: 3 }] }).items[0]!.hidden).toBe(false);
  });

  it('starts again from the first layout when the saved one is from before the redesign', () => {
    expect(currentLayout({ v: 1, items: [{ id: 'goalMoney', span: 3, hidden: false }] })).toBeNull();
    expect(currentLayout(undefined)).toBeNull();
    expect(currentLayout(defaultLayout())).toEqual(defaultLayout());
  });

  it('fills every row to the edge, whatever the widths and the number of columns', () => {
    const spans = (widths: number[], columns: number) => rowSpans(widths, columns).map((w) => w.span);
    expect(spans([12, 7, 5, 3, 3, 3, 3], 12)).toEqual([12, 7, 5, 3, 3, 3, 3]);
    expect(spans([12, 7, 5, 3, 3, 3, 3].map(laptopSpan), 12)).toEqual([12, 7, 5, 6, 6, 6, 6]);
    expect(spans([12, 7, 4, 3, 3], 2)).toEqual([2, 2, 1, 1, 2]);
    expect(spans([3, 12, 5, 4], 12)).toEqual([12, 12, 6, 6]);
    expect(spans([3, 3], 1)).toEqual([1, 1]);
    expect(spans([], 12)).toEqual([]);
    expect(rowSpans([7, 5, 4], 12).map((w) => [w.first, w.last])).toEqual([[true, false], [false, true], [true, true]]);
    // The first layout needs no stretching on a wide screen.
    const defaults = WIDGETS.filter((w) => !('optional' in w)).map((w) => w.defaultSpan as number);
    expect(spans(defaults, 12)).toEqual(defaults);
  });

  it('keeps a gap open as a slot while customizing, unless it is too small for a widget', () => {
    expect(rowSpans([7, 3, 3, 6], 12, 3).map((w) => [w.span, w.gap])).toEqual([[8, 0], [4, 0], [3, 0], [6, 3]]);
  });

  it('places a widget beside another, in a slot or at the end', () => {
    const items = [{ id: 'habits', span: 7, hidden: false }, { id: 'water', span: 3, hidden: false }, { id: 'mood', span: 3, hidden: false }];
    const ids = (list: typeof items) => list.map((i) => `${i.id} ${i.span}`);
    expect(ids(placeWidget(items, 'mood', 'habits', 'before'))).toEqual(['mood 3', 'habits 7', 'water 3']);
    expect(ids(placeWidget(items, 'mood', 'habits', 'after', 5))).toEqual(['habits 7', 'mood 5', 'water 3']);
    expect(ids(placeWidget(items, 'habits', 'mood', 'after', 3))).toEqual(['water 3', 'mood 3', 'habits 5']);
    expect(ids(placeWidget(items, 'habits', null))).toEqual(['water 3', 'mood 3', 'habits 7']);
    expect(placeWidget(items, 'mood', 'mood')).toBe(items);
  });

  it('gives the widget beside a resized one the difference, when it can take it', () => {
    const row = (...spans: [string, number][]) => spans.map(([id, span]) => ({ id, span, hidden: false }));
    const spans = (list: ReturnType<typeof row>) => list.map((i) => i.span);
    expect(spans(resizeWidget(row(['habits', 7], ['priorities', 5]), 'habits', 8))).toEqual([8, 4]);
    expect(spans(resizeWidget(row(['habits', 7], ['priorities', 5]), 'habits', 9))).toEqual([9, 5]); // To-do can't be 3 wide
    expect(spans(resizeWidget(row(['habits', 7], ['priorities', 5]), 'priorities', 7))).toEqual([5, 7]);
    expect(spans(resizeWidget(row(['habits', 7], ['priorities', 5]), 'priorities', 4))).toEqual([7, 4]); // leaves a slot
    expect(spans(resizeWidget(row(['water', 3], ['mood', 3]), 'mood', 6))).toEqual([3, 6]); // uses the gap
    expect(spans(resizeWidget(row(['water', 3], ['mood', 3]), 'water', 4, laptopSpan))).toEqual([4, 3]); // on a laptop Mood would need 8, more than its most
  });

  it('stacks widgets in a column that keeps its width when its first one leaves', () => {
    const row = [{ id: 'habits', span: 7, hidden: false }, { id: 'priorities', span: 5, hidden: false }, { id: 'water', span: 3, hidden: false }];
    const columns = (list: typeof row) => columnsOf(list).map((c) => `${c.map((i) => i.id).join('+')} ${c[0]!.span}`);
    const under = placeWidget(row, 'water', 'priorities', 'below');
    expect(columns(under)).toEqual(['habits 7', 'priorities+water 5']);
    expect(columns(placeWidget(row, 'water', 'priorities', 'above'))).toEqual(['habits 7', 'water+priorities 5']);
    expect(columns(removeWidget(under, 'priorities'))).toEqual(['habits 7', 'water 5']);
    expect(columns(placeWidget(under, 'water', 'priorities', 'after'))).toEqual(['habits 7', 'priorities 5', 'water 5']);
    expect(columns(placeWidget(under, 'habits', 'water', 'before'))).toEqual(['habits 7', 'priorities+water 5']); // beside the whole column
  });

  it('gives every page its own parts, shown until someone removes them', () => {
    for (const page of Object.keys(PAGE_WIDGETS) as (keyof typeof PAGE_WIDGETS)[]) {
      const ids = partsOf(page).map((w) => w.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const bp of ['desktop', 'tablet', 'phone'] as const) {
        const first = pageLayout(page, bp);
        expect(first.items.map((i) => i.id).sort()).toEqual([...ids].sort());
        expect(normalizeLayout(first, page)).toEqual(first);
        expect(columnsOf(first.items).every((c) => c.every((i) => partsOf(page).find((w) => w.id === i.id)!.minSpan <= c[0]!.span || bp === 'tablet'))).toBe(true);
      }
    }
    // A part added later shows up on a page someone changed before, and Home's widgets can be there too.
    const saved = normalizeLayout({ v: 2, items: [{ id: 'water', span: 12, hidden: false }, { id: 'meals.cookbook', span: 12, hidden: true }] }, 'meals');
    expect(saved.items.map((i) => [i.id, i.span, i.hidden])).toEqual([['water', 6, false], ['meals.cookbook', 12, true], ['meals.groceries', 6, false], ['meals.add', 6, false]]);
    expect(['home', 'money', 'money:0b6c5e0e-58a8-4c1c-9d2a-0d6a3c1f2b11'].every((p) => LayoutPage.safeParse(p).success)).toBe(true);
    expect(['', 'admin', 'money:1', 'home:0b6c5e0e-58a8-4c1c-9d2a-0d6a3c1f2b11'].some((p) => LayoutPage.safeParse(p).success)).toBe(false);
  });

  it('picks the layout for a screen width', () => {
    expect([1440, 1100, 1099, 700, 699, 390].map(breakpointFor)).toEqual(['desktop', 'desktop', 'tablet', 'tablet', 'phone', 'phone']);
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
