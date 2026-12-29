import { describe, expect, it } from 'vitest';
import { addDays, canEditDay, dayState, HabitCreate, isDone, parseHabit, streak, type Habit, type HabitHistory } from './index';

const habit = (over: Partial<Habit> = {}): Habit => ({
  id: 'h', name: 'Stretch', color: 'green', kind: 'check', target: 1, unit: null, step: null, steps: null,
  schedule: 'daily', weekdays: null, timesPerWeek: null, attribute: 'vitality', onHealth: false, autoFrom: null, startDate: '2026-12-01', archivedAt: null, ...over,
});

// One character per day from `start`; the last one is today. d = done, p = partly, r = rest, anything else = nothing.
function days(start: string, pattern: string): { history: HabitHistory; today: string } {
  const history: HabitHistory = { values: new Map(), rest: new Set() };
  [...pattern.replace(/ /g, '')].forEach((c, i) => {
    const d = addDays(start, i);
    if (c === 'd') history.values.set(d, 1);
    if (c === 'p') history.values.set(d, 0.5);
    if (c === 'r') history.rest.add(d);
  });
  return { history, today: addDays(start, pattern.replace(/ /g, '').length - 1) };
}

const run = (h: Habit, pattern: string) => {
  const { history, today } = days(h.startDate, pattern);
  const s = streak(h, history, today);
  return { ...s, bridged: [...s.bridged].sort() };
};

describe('daily streaks', () => {
  it('counts done days, and today only ever adds', () => {
    expect(run(habit(), 'ddddd').count).toBe(5);
    expect(run(habit(), 'dddd.').count).toBe(4);
  });

  it('skips rest days without breaking or adding', () => {
    expect(run(habit(), 'dd r dd').count).toBe(4);
  });

  it('bridges two misses a month with savers; the third breaks', () => {
    expect(run(habit(), 'dd x d x d x d')).toMatchObject({ count: 3, saversLeft: 0, bridged: ['2026-12-05', '2026-12-07'] });
  });

  it('gives each month its own two savers', () => {
    expect(run(habit({ startDate: '2026-11-27' }), 'dxxd xxdd')).toMatchObject({ count: 4, saversLeft: 0 });
  });

  it('does not spend savers on misses before the first done day', () => {
    expect(run(habit(), 'xxd')).toMatchObject({ count: 1, saversLeft: 2, bridged: [] });
  });

  it('gives a saver back when a missed day is filled in later', () => {
    expect(run(habit(), 'ddxd').saversLeft).toBe(1);
    expect(run(habit(), 'dddd').saversLeft).toBe(2);
  });

  it('keeps the best run after a break', () => {
    expect(run(habit(), 'ddddd xxx dd')).toMatchObject({ count: 2, best: 5 });
  });

  it('ignores days off for weekday habits', () => {
    const h = habit({ schedule: 'weekdays', weekdays: [0, 1, 2, 3, 4], startDate: '2026-12-07' });
    expect(run(h, 'ddddd .. ddd')).toMatchObject({ count: 8, saversLeft: 2 });
  });
});

describe('weekly streaks', () => {
  const gym = habit({ schedule: 'weekly', timesPerWeek: 3, startDate: '2026-11-30' });

  it('counts weeks that reach the target, bridges a short week, and waits for this week', () => {
    expect(run(gym, 'd.d.d.. d.d.... d..')).toMatchObject({ count: 1, saversLeft: 1, bridged: ['2026-12-13'], unit: 'week' });
  });

  it('lowers the target when rest days leave too few days', () => {
    expect(run(gym, 'd.d.d.. ddrrrrr d..').count).toBe(2);
  });

  it('counts this week once it is met', () => {
    expect(run(gym, 'd.d.d.. ddd.... ddd').count).toBe(3);
  });
});

describe('days and amounts', () => {
  it('rounds amounts so small steps still reach the goal', () => {
    expect(isDone({ kind: 'amount', target: 0.8, steps: null }, 0.7 + 0.1)).toBe(true);
    expect(isDone({ kind: 'amount', target: 2, steps: null }, 1.75)).toBe(false);
    expect(isDone({ kind: 'steps', target: 1, steps: [{ group: 'AM', name: 'SPF' }, { group: 'PM', name: 'Cleanse' }] }, 2)).toBe(true);
  });

  it('opens only today and the 7 days before it', () => {
    expect([canEditDay('2026-12-16', '2026-12-16'), canEditDay('2026-12-09', '2026-12-16'), canEditDay('2026-12-08', '2026-12-16'), canEditDay('2026-12-17', '2026-12-16')]).toEqual([true, true, false, false]);
  });

  it('labels every cell of the month tracker', () => {
    const h = habit({ schedule: 'weekdays', weekdays: [0, 1, 2, 3, 4], startDate: '2026-12-02' });
    const { history, today } = days('2026-12-01', '.dxpdr..d');
    const s = streak(h, history, today);
    const states = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-06', '2026-12-07', '2026-12-09', '2026-12-10'].map((d) => dayState(h, d, history, s.bridged, today));
    // Mon 7 and Tue 8 use December's two savers; Fri 4 has none left, so it stays a partly-done miss.
    expect(states).toEqual(['before', 'done', 'missed', 'part', 'rest', 'saver', 'done', 'future']);
  });

  it('refuses an amount habit without a unit', () => {
    expect(HabitCreate.safeParse({ id: '6f1f3c0e-2b1a-4c1e-9b7a-1d2e3f4a5b6c', name: 'Water', kind: 'amount', target: 2, schedule: 'daily', startDate: '2026-12-16' }).success).toBe(false);
  });
});

describe('parseHabit', () => {
  it('reads schedules, goals and steps', () => {
    expect(parseHabit('Gym 3x a week')).toEqual({ name: 'Gym', kind: 'check', schedule: 'weekly', timesPerWeek: 3 });
    expect(parseHabit('Read 20 pages on weekdays')).toEqual({ name: 'Read 20 pages', kind: 'amount', schedule: 'weekdays', weekdays: [0, 1, 2, 3, 4], target: 20, unit: 'pages', step: 5 });
    expect(parseHabit('Eat 120 g protein')).toEqual({ name: 'Eat 120 g protein', kind: 'amount', schedule: 'daily', target: 120, unit: 'g', step: 30 });
    expect(parseHabit('water 2 bottles every day')).toMatchObject({ name: 'Water 2 bottles', kind: 'amount', target: 2, step: 0.25, schedule: 'daily' });
    expect(parseHabit('Yoga on tue and thu')).toMatchObject({ schedule: 'weekdays', weekdays: [1, 3] });
    expect(parseHabit('Skincare AM: cleanse, vitamin C, spf PM: cleanse, retinol')).toEqual({
      name: 'Skincare', kind: 'steps', schedule: 'daily',
      steps: [{ group: 'AM', name: 'Cleanse' }, { group: 'AM', name: 'Vitamin C' }, { group: 'AM', name: 'Spf' }, { group: 'PM', name: 'Cleanse' }, { group: 'PM', name: 'Retinol' }],
    });
  });

  it('reads named days without "on"', () => {
    const on = (weekdays: number[], name: string) => ({ name, kind: 'check', schedule: 'weekdays', weekdays });
    expect(parseHabit('Meditate monday and thursday')).toEqual(on([0, 3], 'Meditate'));
    expect(parseHabit('Meditate on monday and thursday')).toEqual(on([0, 3], 'Meditate'));
    expect(parseHabit('Yoga tue, thu, sat')).toEqual(on([1, 3, 5], 'Yoga'));
    expect(parseHabit('Laundry sunday')).toEqual(on([6], 'Laundry'));
    expect(parseHabit('Laundry every sun')).toEqual(on([6], 'Laundry'));
    expect(parseHabit('Read mon wed 20 pages')).toMatchObject({ name: 'Read 20 pages', kind: 'amount', weekdays: [0, 2] });
  });

  it('leaves day words that are part of the name', () => {
    for (const name of ['Get some sun', 'Sun salutation', 'Monday review', 'Monday', 'Spend less on money apps'])
      expect(parseHabit(name)).toEqual({ name, kind: 'check', schedule: 'daily' });
  });

  it('says when more than 7 times a week was asked for', () => {
    expect(parseHabit('Gym 9x a week')).toEqual({ name: 'Gym', kind: 'check', schedule: 'weekly', timesPerWeek: 7, capped: true });
    expect(parseHabit('Gym 10 times a week')).toMatchObject({ name: 'Gym', timesPerWeek: 7, capped: true });
    expect(parseHabit('Gym 7x a week').capped).toBeUndefined();
  });
});
