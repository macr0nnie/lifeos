import { z } from 'zod';
import { Id } from './ids';
import { addDays, daysBetween, type IsoDate } from './dates';
import { takeDate } from './tasks';

export interface CalendarEvent {
  id: string;
  title: string;
  date: IsoDate;
  endDate: IsoDate | null; // last day of a multi-day all-day event, or the next day for a timed event past midnight
  startTime: string | null; // null = all day
  endTime: string | null;
  notes: string | null;
  showCountdown: boolean;
  sourceFile: string | null; // set for events from an .ics file or Google Calendar (read-only)
}

const Time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const IsoDateSchema = z.iso.date();
const EventFields = z.object({
  title: z.string().trim().min(1).max(200),
  date: IsoDateSchema,
  endDate: IsoDateSchema.nullable(),
  startTime: Time.nullable(),
  endTime: Time.nullable(),
  notes: z.string().max(5000).nullable(),
  showCountdown: z.boolean(),
});
// A timed event either ends later the same day, or runs past midnight and ends the next day.
export const timesValid = (e: { startTime?: string | null; endTime?: string | null; date?: string; endDate?: string | null }) => {
  if ((e.startTime == null) !== (e.endTime == null) || (e.endDate && e.date && e.endDate < e.date)) return false;
  if (e.startTime == null) return true;
  if (!e.endDate || e.endDate === e.date) return e.endTime! > e.startTime;
  return e.endTime! < e.startTime && (!e.date || e.endDate === addDays(e.date, 1));
};
export const EventCreate = EventFields.partial().extend({ id: Id, title: EventFields.shape.title, date: IsoDateSchema }).refine(timesValid, 'An event ends after it starts');
export const EventPatch = EventFields.partial().refine(timesValid, 'An event ends after it starts');
export type EventCreate = z.infer<typeof EventCreate>;
export type EventPatch = z.infer<typeof EventPatch>;

const ImportedEvent = z.object({ uid: z.string().min(1).max(300), title: z.string().trim().min(1).max(200), date: IsoDateSchema, endDate: IsoDateSchema.nullable(), startTime: Time.nullable(), endTime: Time.nullable() });
// Events synced from Google carry this in front of their calendar's name; a file can't use it, or a sync would delete its events.
export const GOOGLE_SOURCE = 'Google · ';
export const IcsImport = z.object({ file: z.string().trim().min(1).max(120).refine((f) => !f.startsWith(GOOGLE_SOURCE), 'Rename the file first'), events: z.array(ImportedEvent).min(1, "No readable events; remove a calendar explicitly instead.").max(5000) });
export type ImportedEvent = z.infer<typeof ImportedEvent>;

export const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
export const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
/** How a time ("15:00") or minutes from midnight is shown: "3:00 PM". Saved times stay "HH:MM". */
export const clock = (t: string | number) => {
  const [hours, m] = (typeof t === 'number' ? toTime(t) : t).split(':');
  const h = Number(hours) % 24;
  return `${h % 12 || 12}:${m} ${h < 12 ? 'AM' : 'PM'}`;
};
export const clockHour = (hour: number) => clock(hour * 60).replace(':00', '');

// Hours are 0–24. weekStart is a weekday as in `weekday`: 0 Monday, 6 Sunday. The gap is minutes kept free after an event.
const CalendarFields = z.object({
  dayStart: z.number().int().min(0).max(20), dayEnd: z.number().int().min(4).max(24),
  weekStart: z.union([z.literal(0), z.literal(6)]), view: z.enum(['week', 'month', 'agenda']),
  eventMinutes: z.number().int().min(15).max(240), gap: z.number().int().min(0).max(60),
});
export const CalendarSettings = CalendarFields.refine((s) => s.dayEnd - s.dayStart >= 4, { message: 'The day must be at least 4 hours long' });
export const CalendarSettingsPatch = CalendarFields.partial();
export type CalendarSettings = z.infer<typeof CalendarSettings>;
export const CALENDAR_DEFAULTS: CalendarSettings = { dayStart: 8, dayEnd: 23, weekStart: 0, view: 'week', eventMinutes: 60, gap: 15 };

// The first start at or after `from` (rounded up to 15 minutes) where `length` fits between busy ranges, before the day ends.
export function placeBlock(busy: [number, number][], from: number, length: number, dayStart: number, dayEnd: number): number | null {
  let t = Math.max(dayStart, Math.ceil(from / 15) * 15);
  for (;;) {
    const hit = busy.find(([a, b]) => t < b && t + length > a);
    if (!hit) return t + length <= dayEnd ? t : null;
    t = Math.ceil(hit[1] / 15) * 15;
  }
}

export const daysUntil = (from: IsoDate, to: IsoDate) => daysBetween(from, to);
export const occursOn = (e: Pick<CalendarEvent, 'date' | 'endDate'>, d: IsoDate) => d >= e.date && d <= (e.endDate ?? e.date);

const unescape = (v: string) => v.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');
const pad = (n: number) => String(n).padStart(2, '0');

// iCalendar (RFC 5545) VEVENTs, enough for holiday and birthday files: all-day and timed events, folded lines, escapes.
// UTC times ("...Z") become the browser's local time.
// shortcut: TZID times are read as local wall time and repeating events (RRULE) are skipped; add a time zone and recurrence library if files need them.
export function parseIcs(text: string): { events: ImportedEvent[]; skipped: number; valid: boolean } {
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  const envelope = lines.map((line) => line.trim()).filter(Boolean);
  const valid = envelope[0]?.toUpperCase() === "BEGIN:VCALENDAR" && envelope.at(-1)?.toUpperCase() === "END:VCALENDAR";
  if (!valid) return { events: [], skipped: 0, valid: false };
  const events: ImportedEvent[] = [];
  let skipped = 0;
  let cur: Record<string, { params: string; value: string }> | null = null;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') { if (cur) skipped++; cur = {}; }
    else if (line === 'END:VEVENT' && cur) {
      const e = toEvent(cur);
      if (e) events.push(e);
      else skipped++;
      cur = null;
    } else if (cur) {
      const m = line.match(/^([A-Z-]+)((?:;[^:]*)?):(.*)$/);
      if (m) cur[m[1]!] = { params: m[2]!, value: m[3]! };
    }
  }
  if (cur) skipped++;
  return { events, skipped, valid: true };
}

function stamp(v: string): { date: IsoDate; time: string | null } | null {
  const m = v.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})\d{2}(Z?))?$/);
  if (!m || !IsoDateSchema.safeParse(`${m[1]}-${m[2]}-${m[3]}`).success || (m[4] && (+m[4] > 23 || +m[5]! > 59))) return null;
  if (!m[4]) return { date: `${m[1]}-${m[2]}-${m[3]}`, time: null };
  if (m[6]) {
    const d = new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!));
    return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
  }
  return { date: `${m[1]}-${m[2]}-${m[3]}`, time: `${m[4]}:${m[5]}` };
}

function toEvent(p: Record<string, { params: string; value: string }>): ImportedEvent | null {
  if (p.RRULE || !p.DTSTART || !p.SUMMARY) return null;
  const start = stamp(p.DTSTART.value);
  const end = p.DTEND ? stamp(p.DTEND.value) : null;
  if (!start || (p.DTEND && !end)) return null;
  const title = unescape(p.SUMMARY.value).trim().slice(0, 200);
  const uid = (p.UID?.value ?? `${p.DTSTART.value}-${title}`).slice(0, 300);
  if (!title) return null;
  if (!start.time) {
    // DTEND of an all-day event is the day after it ends.
    const last = end && !end.time && end.date > start.date ? new Date(new Date(`${end.date}T00:00:00Z`).getTime() - 86_400_000).toISOString().slice(0, 10) : null;
    return { uid, title, date: start.date, endDate: last && last > start.date ? last : null, startTime: null, endTime: null };
  }
  let endTime = end?.time && end.date === start.date && end.time > start.time ? end.time : null;
  if (!endTime) endTime = start.time >= '23:00' ? '23:59' : toTime(toMinutes(start.time) + 60);
  return { uid, title, date: start.date, endDate: null, startTime: start.time, endTime };
}

// A typed time: "930", "9:30", "9.30", "9", "21:30", "9:30pm", "9pm", "12am". Returns "HH:MM", or null if it isn't one.
export function parseTime(text: string): string | null {
  const m = text.trim().toLowerCase().match(/^(\d{1,2})(?:[:.h]?(\d{2}))?\s*(am|pm|a|p)?$/);
  if (!m) return null;
  let hour = Number(m[1]);
  const minute = Number(m[2] ?? 0);
  const half = m[3]?.[0];
  if (minute > 59 || hour > 23 || (half && (hour < 1 || hour > 12))) return null;
  if (half === 'p' && hour < 12) hour += 12;
  if (half === 'a' && hour === 12) hour = 0;
  return `${pad(hour)}:${pad(minute)}`;
}

/** A place on the calendar in minutes from midnight; `end` runs past 1440 for an event that ends the next day, `start` is null for all day. */
export interface EventSlot { date: IsoDate; start: number | null; end: number }

// "4:30" as the end of something that starts at 3 PM means the afternoon, not the next morning.
export function parseEnd(text: string, start: string | null): string | null {
  const end = parseTime(text);
  if (!end || !start || /[ap]/i.test(text)) return end;
  const later = toMinutes(end) + 720;
  return end < start && later < 1440 && later > toMinutes(start) ? toTime(later) : end;
}

const CLOCK = '\\d{1,2}(?::\\d{2})?\\s*(?:am|pm)?';
const RANGE = new RegExp(`\\s(at\\s+|from\\s+)?(${CLOCK})\\s*(?:-|–|to|until|till)\\s*(${CLOCK})(?=\\s)`, 'gi');
const SINGLE = new RegExp(`\\s(?:(?:at|from)\\s+(${CLOCK})|(\\d{1,2}(?::\\d{2}\\s*(?:am|pm)?|\\s*(?:am|pm))))(?=\\s)`, 'i');
const minutesOf = (text: string) => { const t = parseTime(text); return t === null ? null : toMinutes(t); };

// "3-4pm", "9 to 5pm", "11pm-1am": a side without am/pm takes the half of the day that puts it next to the other.
function readRange(from: string, to: string): [number, number] | null {
  const half = (s: string) => s.match(/[ap]m/i)?.[0].toLowerCase();
  let end = minutesOf(to);
  let start = minutesOf(from);
  if (start === null || end === null) return null;
  const endHalf = half(to);
  if (endHalf && !half(from)) {
    const same = minutesOf(from + endHalf);
    start = same !== null && same < end ? same : minutesOf(from + (endHalf === 'pm' ? 'am' : 'pm')) ?? start;
  }
  if (!endHalf && end <= start && end < 720 && end + 720 > start) end += 720;
  if (end === start) return null;
  return [start, end < start ? end + 1440 : end];
}

/** Plain word rules, as for tasks: "Dentist fri 3pm", "Lunch 12-1:30pm", "Gym tomorrow at 18:00 for 90 min". What isn't named comes from `base`. */
export function parseEvent(text: string, today: IsoDate, base: EventSlot): EventSlot & { title: string } {
  const day = takeDate(` ${text} `, today);
  let t = day.rest;
  let { start, end } = base;
  const cut = (m: RegExpMatchArray) => { t = t.replace(m[0], ' '); };

  // "Chapters 3-4" is not a time: a range needs at/from, a colon or am/pm.
  const range = [...t.matchAll(RANGE)].find((m) => m[1] || /:|[ap]m/i.test(m[2]! + m[3]!));
  const times = range && readRange(range[2]!, range[3]!);
  const single = times ? null : t.match(SINGLE);
  const at = single && minutesOf((single[1] ?? single[2])!);
  const allDay = times || at != null ? null : t.match(/\sall[- ]day(?=\s)/i);
  if (times) {
    cut(range);
    [start, end] = times;
  } else if (single && at != null) {
    cut(single);
    end = at + (start === null ? 60 : end - start);
    start = at;
  } else if (allDay) {
    cut(allDay);
    start = null;
  }
  const length = times || start === null ? null : t.match(/\sfor (\d+(?:\.\d+)?)\s*(h|hrs?|hours?|m|mins?|minutes?)(?=\s)/i);
  const minutes = length ? Math.round(Number(length[1]) * (length[2]!.toLowerCase().startsWith('h') ? 60 : 1)) : 0;
  if (length && start !== null && minutes > 0 && minutes < 1440) {
    cut(length);
    end = start + minutes;
  }
  return { title: t.trim().replace(/\s+/g, ' '), date: day.date ?? base.date, start, end };
}

export const slotTimes = ({ date, start, end }: EventSlot) => (start === null
  ? { date, endDate: null, startTime: null, endTime: null }
  : { date, startTime: toTime(start), endTime: toTime(end % 1440), endDate: end >= 1440 ? addDays(date, 1) : null });
