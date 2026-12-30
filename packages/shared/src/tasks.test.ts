import { describe, expect, it } from 'vitest';
import { addMonths, dayOfYear, findProject, isoWeek, matchProjects, overlapColumns, nextDue, parseQuickAdd, taskXp, TaskCreate, weekOf, whenChoices } from './index';

const WED = '2026-12-16';

describe('parseQuickAdd', () => {
  it('keeps a plain title as is', () => {
    expect(parseQuickAdd('Renew library card', WED)).toEqual({ title: 'Renew library card' });
  });

  it('reads days, times, projects, priority and repeats', () => {
    expect(parseQuickAdd('Call mum fri at 5pm #home !high', WED)).toEqual({ title: 'Call mum', dueDate: '2026-12-18', dueTime: '17:00', project: 'home', priority: 'high' });
    expect(parseQuickAdd('Edit devlog tomorrow', WED).dueDate).toBe('2026-12-17');
    expect(parseQuickAdd('Plan week next week', WED).dueDate).toBe('2026-12-21');
    expect(parseQuickAdd('Clean desk weekend', WED).dueDate).toBe('2026-12-19');
    expect(parseQuickAdd('Call mum at 5pm', WED, '2026-12-24')).toMatchObject({ dueDate: '2026-12-24', dueTime: '17:00' });
    expect(parseQuickAdd('Call mum fri at 5pm', WED, '2026-12-24').dueDate).toBe('2026-12-18');
    expect(parseQuickAdd('Stretch wednesday', WED).dueDate).toBe(WED);
    expect(parseQuickAdd('Dentist in 3 days at 9:30', WED)).toMatchObject({ dueDate: '2026-12-19', dueTime: '09:30' });
  });

  it('gives a repeat a start date', () => {
    expect(parseQuickAdd('Log budget every month', WED)).toEqual({ title: 'Log budget', dueDate: WED, repeat: { every: 1, unit: 'month' } });
    expect(parseQuickAdd('Water plants every 3 days', WED).repeat).toEqual({ every: 3, unit: 'day' });
  });

  it('repeats weekly on a named day', () => {
    expect(parseQuickAdd('Take out trash every monday', WED)).toEqual({ title: 'Take out trash', dueDate: '2026-12-21', repeat: { every: 1, unit: 'week' } });
    expect(parseQuickAdd('Yoga every Thurs at 6pm #health', WED)).toEqual({ title: 'Yoga', dueDate: '2026-12-17', dueTime: '18:00', project: 'health', repeat: { every: 1, unit: 'week' } });
    expect(parseQuickAdd('Clean desk every weekend', WED)).toEqual({ title: 'Clean desk', dueDate: '2026-12-19', repeat: { every: 1, unit: 'week' } });
    expect(parseQuickAdd('Call mum every week fri', WED)).toEqual({ title: 'Call mum', dueDate: '2026-12-18', repeat: { every: 1, unit: 'week' } });
    expect(parseQuickAdd('Call mum monday', WED)).toEqual({ title: 'Call mum', dueDate: '2026-12-21' });
    expect(parseQuickAdd('Bins every tue and fri', WED).repeat).toBeUndefined();
    expect(parseQuickAdd('Try every monitor', WED)).toEqual({ title: 'Try every monitor' });
  });

  it('reads project names with accents', () => {
    expect(parseQuickAdd('Café visit #café', WED)).toEqual({ title: 'Café visit', project: 'café' });
    expect(parseQuickAdd('Plan #été-2027 trip', WED)).toEqual({ title: 'Plan trip', project: 'été-2027' });
    expect(parseQuickAdd('Post #my_side-project, then rest', WED)).toEqual({ title: 'Post , then rest', project: 'my_side-project' });
  });

  it('matches a #word to a project, the exact name first', () => {
    const projects = ['Homework', 'Smart home', 'Home', 'Café', '???'].map((name) => ({ name }));
    expect(matchProjects(projects, 'home').map((p) => p.name)).toEqual(['Home', 'Homework', 'Smart home']);
    expect(matchProjects(projects, '')).toHaveLength(4);
    expect(findProject(projects, 'smart-home')?.name).toBe('Smart home');
    expect(findProject(projects, 'hom')?.name).toBe('Homework');
    expect(findProject(projects, 'art')).toBeUndefined();
    expect(parseQuickAdd('Beans #Café', WED)).toEqual({ title: 'Beans', project: 'Café' });
  });

  it('reads a date in any order, the next time it comes', () => {
    for (const day of ['jan 15', '15 jan', 'January 15th', 'on jan 15', 'jan 15 2027', '2027-01-15']) {
      expect(parseQuickAdd(`Renew passport ${day}`, WED)).toEqual({ title: 'Renew passport', dueDate: '2027-01-15' });
    }
    expect(parseQuickAdd('Party dec 16', WED).dueDate).toBe(WED);
    expect(parseQuickAdd('Leap feb 29', WED).dueDate).toBe('2028-02-29');
    expect(parseQuickAdd('Rent feb 30', WED)).toEqual({ title: 'Rent feb 30' });
    expect(parseQuickAdd('Fix 2026-13-01', WED)).toEqual({ title: 'Fix 2026-13-01' });
  });

  it('reads a time with am or pm without "at"', () => {
    expect(parseQuickAdd('Call mum fri 5pm', WED)).toEqual({ title: 'Call mum', dueDate: '2026-12-18', dueTime: '17:00' });
    expect(parseQuickAdd('Standup 9:30 am', WED)).toEqual({ title: 'Standup', dueDate: WED, dueTime: '09:30' });
    expect(parseQuickAdd('Buy 5 pumps', WED)).toEqual({ title: 'Buy 5 pumps' });
  });

  it('leaves words that only contain a keyword alone', () => {
    expect(parseQuickAdd('Fix the fridge door', WED)).toEqual({ title: 'Fix the fridge door' });
    expect(parseQuickAdd('Call mum at 9:75', WED)).toEqual({ title: 'Call mum at 9:75' });
    expect(parseQuickAdd('Call mum at 25', WED)).toEqual({ title: 'Call mum at 25' });
    expect(parseQuickAdd('Update todays notes', WED)).toEqual({ title: 'Update todays notes' });
  });
});

describe('repeats', () => {
  it('steps by day, week and month', () => {
    expect(nextDue(WED, { every: 1, unit: 'day' }, WED)).toBe('2026-12-17');
    expect(nextDue(WED, { every: 2, unit: 'week' }, WED)).toBe('2026-12-30');
    expect(nextDue('2026-01-31', { every: 1, unit: 'month' }, '2026-01-31')).toBe('2026-02-28');
  });

  it('skips missed copies instead of piling them up', () => {
    expect(nextDue('2026-12-07', { every: 1, unit: 'week' }, WED)).toBe('2026-12-21');
    expect(nextDue('2026-12-01', { every: 1, unit: 'day' }, WED)).toBe('2026-12-17');
  });

  it('handles leap years and month ends', () => {
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonths('2026-03-31', 1)).toBe('2026-04-30');
  });
});

describe('the rest', () => {
  it('puts overlapping time blocks side by side', () => {
    expect(overlapColumns([{ start: 600, end: 630 }, { start: 1020, end: 1080 }, { start: 1020, end: 1065 }, { start: 1070, end: 1100 }])).toEqual([
      { col: 0, cols: 1 }, { col: 0, cols: 2 }, { col: 1, cols: 2 }, { col: 1, cols: 2 },
    ]);
  });

  it('numbers weeks and days of the year', () => {
    expect([isoWeek(WED), dayOfYear(WED)]).toEqual([51, 350]);
    expect(isoWeek('2027-01-01')).toBe(53);
    expect(isoWeek('2026-01-01')).toBe(1);
    expect(dayOfYear('2028-12-31')).toBe(366);
  });

  it('pays XP by priority and estimate', () => {
    expect(taskXp({ priority: 'normal', estimateMinutes: null })).toBe(10);
    expect(taskXp({ priority: 'urgent', estimateMinutes: 45 })).toBe(25);
    expect(taskXp({ priority: 'low', estimateMinutes: 600 })).toBe(20);
  });
  it('builds the week and the editor date picks', () => {
    expect(weekOf(WED)).toEqual(['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']);
    expect(whenChoices(WED).map((c) => c.date)).toEqual([WED, '2026-12-17', '2026-12-19', '2026-12-21', null]);
  });

  it('refuses a repeat without its unit', () => {
    expect(TaskCreate.safeParse({ id: '6f1f3c0e-2b1a-4c1e-9b7a-1d2e3f4a5b6c', title: 'x', repeatEvery: 2 }).success).toBe(false);
  });
});
