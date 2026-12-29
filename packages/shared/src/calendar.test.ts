import { describe, expect, it } from 'vitest';
import { CALENDAR_DEFAULTS, CalendarSettings, clock, clockHour, EventCreate, occursOn, parseEnd, parseEvent, parseIcs, parseTime, placeBlock, slotTimes, toMinutes, toTime, weekOf, type EventSlot } from './index';

const ics = (body: string) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${body}\r\nEND:VCALENDAR\r\n`;

describe('parseIcs', () => {
  it('reads all-day holidays, with DTEND as the day after', () => {
    const { events, skipped } = parseIcs(ics('BEGIN:VEVENT\r\nUID:xmas\r\nDTSTART;VALUE=DATE:20261225\r\nDTEND;VALUE=DATE:20261226\r\nSUMMARY:Christmas Day\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nDTSTART;VALUE=DATE:20261224\r\nDTEND;VALUE=DATE:20270104\r\nSUMMARY:Christmas break\r\nEND:VEVENT'));
    expect(skipped).toBe(0);
    expect(events).toEqual([
      { uid: 'xmas', title: 'Christmas Day', date: '2026-12-25', endDate: null, startTime: null, endTime: null },
      { uid: '20261224-Christmas break', title: 'Christmas break', date: '2026-12-24', endDate: '2027-01-03', startTime: null, endTime: null },
    ]);
  });

  it('reads timed events, unfolds lines, unescapes text and skips repeats', () => {
    const { events, skipped } = parseIcs(ics([
      'BEGIN:VEVENT', 'UID:a', 'DTSTART;TZID=America/Toronto:20261216T100000', 'DTEND;TZID=America/Toronto:20261216T113000',
      'SUMMARY:Composer call\\, music', ' stems', 'END:VEVENT',
      'BEGIN:VEVENT', 'UID:b', 'DTSTART:20261216T190000', 'SUMMARY:Stream', 'END:VEVENT',
      'BEGIN:VEVENT', 'UID:c', 'DTSTART;VALUE=DATE:20260201', 'RRULE:FREQ=YEARLY', 'SUMMARY:Birthday', 'END:VEVENT',
      'BEGIN:VEVENT', 'UID:d', 'DTSTART:nonsense', 'SUMMARY:Broken', 'END:VEVENT',
    ].join('\r\n')));
    expect(events).toEqual([
      { uid: 'a', title: 'Composer call, musicstems', date: '2026-12-16', endDate: null, startTime: '10:00', endTime: '11:30' },
      { uid: 'b', title: 'Stream', date: '2026-12-16', endDate: null, startTime: '19:00', endTime: '20:00' },
    ]);
    expect(skipped).toBe(2);
  });

  it('rejects non-calendar and truncated files, and reports invalid dates without normalizing them', () => {
    expect(parseIcs('a,b,c\n1,2,3')).toEqual({events:[],skipped:0,valid:false});
    expect(parseIcs('BEGIN:VCALENDAR\nBEGIN:VEVENT\nEND:VEVENT').valid).toBe(false);
    const parsed=parseIcs(ics('BEGIN:VEVENT\nDTSTART:20260230T100000Z\nSUMMARY:Bad date\nEND:VEVENT\nBEGIN:VEVENT\nDTSTART:20261225T250000\nSUMMARY:Bad time\nEND:VEVENT'));
    expect(parsed).toEqual({events:[],skipped:2,valid:true});
  });

  it('turns UTC times into the local clock', () => {
    const { events } = parseIcs(ics('BEGIN:VEVENT\nUID:z\nDTSTART:20261216T150000Z\nDTEND:20261216T160000Z\nSUMMARY:Call\nEND:VEVENT'));
    const local = new Date(Date.UTC(2026, 11, 16, 15, 0));
    expect(events[0]!.startTime).toBe(`${String(local.getHours()).padStart(2, '0')}:00`);
  });
});

describe('time blocks', () => {
  it('finds the first free slot after busy ranges, in 15-minute steps', () => {
    const busy: [number, number][] = [[toMinutes('10:00'), toMinutes('11:15')], [toMinutes('11:30'), toMinutes('12:00')]];
    const day = [8 * 60, 22 * 60] as const;
    expect(toTime(placeBlock(busy, toMinutes('09:00'), 60, ...day)!)).toBe('09:00');
    expect(toTime(placeBlock(busy, toMinutes('09:30'), 60, ...day)!)).toBe('12:00');
    expect(toTime(placeBlock(busy, toMinutes('10:07'), 15, ...day)!)).toBe('11:15');
    expect(toTime(placeBlock([], toMinutes('06:00'), 30, ...day)!)).toBe('08:00');
    expect(placeBlock([], toMinutes('21:30'), 60, ...day)).toBeNull();
  });

  it('reads typed times', () => {
    expect(['930', '0930', '9:30', '9.30', '9', '21:30', '9:30pm', '9pm', '12am', '12pm', '1230', ' 7 PM '].map(parseTime))
      .toEqual(['09:30', '09:30', '09:30', '09:30', '09:00', '21:30', '21:30', '21:00', '00:00', '12:00', '12:30', '19:00']);
    expect(['', '24:00', '9:60', '13pm', '0am', 'noon', '12345'].map(parseTime)).toEqual([null, null, null, null, null, null, null]);
  });

  it('shows 12-hour times', () => {
    expect(['00:00', '09:05', '12:00', '15:30', 23 * 60 + 59, 1440].map(clock)).toEqual(['12:00 AM', '9:05 AM', '12:00 PM', '3:30 PM', '11:59 PM', '12:00 AM']);
    expect([0, 8, 12, 24].map(clockHour)).toEqual(['12 AM', '8 AM', '12 PM', '12 AM']);
  });

  it('reads an end without am/pm as the next one after the start', () => {
    expect(parseEnd('4:30', '15:00')).toBe('16:30');
    expect(parseEnd('4:30am', '15:00')).toBe('04:30');
    expect(parseEnd('1', '22:00')).toBe('01:00');
    expect(parseEnd('10:30', '09:00')).toBe('10:30');
    expect(parseEnd('9:00', '09:00')).toBe('09:00');
  });

  it('keeps to the chosen day and week start', () => {
    expect(toTime(placeBlock([], 0, 30, 6 * 60, 18 * 60)!)).toBe('06:00');
    expect(placeBlock([], 17 * 60, 90, 6 * 60, 18 * 60)).toBeNull();
    expect(weekOf('2026-12-16', 6)[0]).toBe('2026-12-13');
    expect(weekOf('2026-12-13', 6)[0]).toBe('2026-12-13');
    expect(CalendarSettings.safeParse({ ...CALENDAR_DEFAULTS, dayStart: 20, dayEnd: 21 }).success).toBe(false);
  });

  it('checks events end after they start and spans', () => {
    const base = { id: '7f1c4a4e-8a0c-4a7c-9a4c-3d1f2e9b6a10', title: 'Dentist', date: '2026-12-16' };
    expect(EventCreate.safeParse({ ...base, startTime: '14:30', endTime: '15:30' }).success).toBe(true);
    expect(EventCreate.safeParse({ ...base, startTime: '14:30', endTime: '14:00' }).success).toBe(false);
    expect(EventCreate.safeParse({ ...base, startTime: '14:30' }).success).toBe(false);
    expect(EventCreate.safeParse({ ...base, endDate: '2026-12-10' }).success).toBe(false);
    expect(EventCreate.safeParse({ ...base, startTime: '22:00', endTime: '01:00', endDate: '2026-12-17' }).success).toBe(true);
    expect(EventCreate.safeParse({ ...base, startTime: '22:00', endTime: '23:00', endDate: '2026-12-17' }).success).toBe(false);
    expect(EventCreate.safeParse({ ...base, startTime: '22:00', endTime: '01:00', endDate: '2026-12-18' }).success).toBe(false);
    expect([occursOn({ date: '2026-12-24', endDate: '2027-01-03' }, '2026-12-31'), occursOn({ date: '2026-12-24', endDate: null }, '2026-12-25')]).toEqual([true, false]);
  });
});

describe('parseEvent', () => {
  const WED = '2026-12-16';
  const base = { date: '2026-12-21', start: 600, end: 660 };
  const read = (text: string, b: EventSlot = base) => { const { title, date, start, end } = parseEvent(text, WED, b); return [title, date, start === null ? null : start / 60, start === null ? null : end / 60]; };

  it('keeps the picked slot for a plain name', () => {
    expect(read('Haircut')).toEqual(['Haircut', '2026-12-21', 10, 11]);
    expect(read('Chapters 3-4')).toEqual(['Chapters 3-4', '2026-12-21', 10, 11]);
    expect(read('Room 12 review')).toEqual(['Room 12 review', '2026-12-21', 10, 11]);
    expect(read('Team sync every week #work')).toEqual(['Team sync every week #work', '2026-12-21', 10, 11]);
  });
  it('reads a day and a start, keeping the picked length', () => {
    expect(read('Dentist fri 3pm')).toEqual(['Dentist', '2026-12-18', 15, 16]);
    expect(read('Dentist fri')).toEqual(['Dentist', '2026-12-18', 10, 11]);
    expect(read('3:30pm call Sam', { ...base, end: 690 })).toEqual(['call Sam', '2026-12-21', 15.5, 17]);
    expect(read('Room 12 at 18:00')).toEqual(['Room 12', '2026-12-21', 18, 19]);
    expect(read('Call 3pm', { ...base, start: null, end: 0 })).toEqual(['Call', '2026-12-21', 15, 16]);
    expect(read('Party 25:00')).toEqual(['Party 25:00', '2026-12-21', 10, 11]);
  });
  it('reads ranges, with am or pm on one side only', () => {
    expect(read('Lunch 12-1:30pm').slice(2)).toEqual([12, 13.5]);
    expect(read('Class 3-4pm').slice(2)).toEqual([15, 16]);
    expect(read('Brunch 11-1pm').slice(2)).toEqual([11, 13]);
    expect(read('Work from 9 to 5')).toEqual(['Work', '2026-12-21', 9, 17]);
    expect(read('Party 11pm-1am').slice(2)).toEqual([23, 25]);
    expect(read('Film 15:00–16:30').slice(2)).toEqual([15, 16.5]);
    expect(read('Gig 8-1am').slice(2)).toEqual([20, 25]);
  });
  it('reads a length and all day', () => {
    expect(read('Gym tomorrow at 18:00 for 90 min')).toEqual(['Gym', '2026-12-17', 18, 19.5]);
    expect(read('Study for 1.5 hours')).toEqual(['Study', '2026-12-21', 10, 11.5]);
    expect(read('Birthday sat all day')).toEqual(['Birthday', '2026-12-19', null, null]);
  });
  it('turns a slot into event times, past midnight too', () => {
    expect(slotTimes({ date: WED, start: 1380, end: 1500 })).toEqual({ date: WED, startTime: '23:00', endTime: '01:00', endDate: '2026-12-17' });
  });
});
