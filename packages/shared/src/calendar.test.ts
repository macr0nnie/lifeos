import { describe, expect, it } from 'vitest';
import { EventCreate, occursOn, parseIcs, parseTime, placeBlock, toMinutes, toTime } from './index';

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

  it('turns UTC times into the local clock', () => {
    const { events } = parseIcs(ics('BEGIN:VEVENT\nUID:z\nDTSTART:20261216T150000Z\nDTEND:20261216T160000Z\nSUMMARY:Call\nEND:VEVENT'));
    const local = new Date(Date.UTC(2026, 11, 16, 15, 0));
    expect(events[0]!.startTime).toBe(`${String(local.getHours()).padStart(2, '0')}:00`);
  });
});

describe('time blocks', () => {
  it('finds the first free slot after busy ranges, in 15-minute steps', () => {
    const busy: [number, number][] = [[toMinutes('10:00'), toMinutes('11:15')], [toMinutes('11:30'), toMinutes('12:00')]];
    expect(toTime(placeBlock(busy, toMinutes('09:00'), 60)!)).toBe('09:00');
    expect(toTime(placeBlock(busy, toMinutes('09:30'), 60)!)).toBe('12:00');
    expect(toTime(placeBlock(busy, toMinutes('10:07'), 15)!)).toBe('11:15');
    expect(toTime(placeBlock([], toMinutes('06:00'), 30)!)).toBe('08:00');
    expect(placeBlock([], toMinutes('21:30'), 60)).toBeNull();
  });

  it('reads typed times', () => {
    expect(['930', '0930', '9:30', '9.30', '9', '21:30', '9:30pm', '9pm', '12am', '12pm', '1230', ' 7 PM '].map(parseTime))
      .toEqual(['09:30', '09:30', '09:30', '09:30', '09:00', '21:30', '21:30', '21:00', '00:00', '12:00', '12:30', '19:00']);
    expect(['', '24:00', '9:60', '13pm', '0am', 'noon', '12345'].map(parseTime)).toEqual([null, null, null, null, null, null, null]);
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
