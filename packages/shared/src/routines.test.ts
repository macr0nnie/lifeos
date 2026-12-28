import { describe, expect, it } from 'vitest';
import { howOften, movedToWhenDone, neglect, parseRoutine, routineDueIn, routineDueOn, skipTo, type Routine } from './index';

const WED = '2026-12-16';
const routine = (over: Partial<Routine>): Routine =>
  ({ id: 'x', name: 'Laundry', areaId: null, everyDays: 7, weekdays: null, monthDay: null, movedTo: null, lastDoneOn: null, createdAt: `${WED}T12:00:00`, ...over });

describe('when a routine is due', () => {
  it('counts from the last time it was done, or from the day it was added', () => {
    expect(routineDueIn(routine({ lastDoneOn: '2026-12-07' }), WED)).toBe(-2);
    expect(routineDueIn(routine({}), WED)).toBe(0);
    expect(routineDueIn(routine({}), '2026-12-20')).toBe(-4);
  });

  it('lands on weekdays and days of the month', () => {
    expect(routineDueOn(routine({ weekdays: [1, 4], lastDoneOn: '2026-12-15' }))).toBe('2026-12-18');
    expect(routineDueOn(routine({ weekdays: [2] }))).toBe(WED);
    expect(routineDueOn(routine({ monthDay: 1, lastDoneOn: '2026-12-01' }))).toBe('2027-01-01');
    expect(routineDueOn(routine({ monthDay: 31, lastDoneOn: '2027-01-31' }))).toBe('2027-02-28');
  });

  it('follows a snooze, and a skip moves to the time after', () => {
    expect(routineDueOn(routine({ lastDoneOn: '2026-12-01', movedTo: '2026-12-19' }))).toBe('2026-12-19');
    expect(skipTo(routine({ lastDoneOn: '2026-12-01' }), WED)).toBe('2026-12-23');
    expect(skipTo(routine({ weekdays: [4], lastDoneOn: '2026-12-11' }), WED)).toBe('2026-12-25');
  });

  it('counts a fixed day done early as that day', () => {
    expect(movedToWhenDone(routine({ weekdays: [3], lastDoneOn: '2026-12-10' }), WED)).toBe('2026-12-24');
    expect(movedToWhenDone(routine({ weekdays: [2], lastDoneOn: '2026-12-09' }), WED)).toBeNull();
    expect(movedToWhenDone(routine({ lastDoneOn: '2026-12-15' }), WED)).toBeNull();
  });

  it('ranks by how many rounds were missed', () => {
    expect(neglect(routine({ lastDoneOn: '2026-12-02' }), WED)).toBe(2);
    expect(neglect(routine({ everyDays: 90, lastDoneOn: '2026-12-02' }), WED)).toBeCloseTo(14 / 90);
  });
});

describe('words', () => {
  it('reads how often and the area', () => {
    expect(parseRoutine('Update resume every 3 months #career')).toMatchObject({ name: 'Update resume', everyDays: 90, area: 'career' });
    expect(parseRoutine('Descale kettle #café')).toMatchObject({ name: 'Descale kettle', area: 'café' });
    expect(parseRoutine('Bins every tuesday and fri')).toMatchObject({ name: 'Bins', weekdays: [1, 4], monthDay: null });
    expect(parseRoutine('Pay rent on the 1st of the month')).toMatchObject({ name: 'Pay rent', monthDay: 1 });
    expect(parseRoutine('Tidy the sunroom')).toMatchObject({ name: 'Tidy the sunroom', everyDays: 7, timed: false });
  });

  it('says how often', () => {
    expect([1, 7, 14, 10, 30, 90].map((everyDays) => howOften(routine({ everyDays })))).toEqual(['every day', 'every week', 'every 2 weeks', 'every 10 days', 'every month', 'every 3 months']);
    expect(howOften(routine({ weekdays: [4, 1] }))).toBe('every Tue, Fri');
    expect(howOften(routine({ monthDay: 22 }))).toBe('on the 22nd of the month');
  });
});
