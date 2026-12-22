import { z } from 'zod';
import { Id } from './ids';
import { addDays, daysBetween, type IsoDate } from './dates';

export interface CalendarEvent {
  id: string;
  title: string;
  date: IsoDate;
  endDate: IsoDate | null; // last day of a multi-day all-day event, or the next day for a timed event past midnight
  startTime: string | null; // null = all day
  endTime: string | null;
  notes: string | null;
  showCountdown: boolean;
  sourceFile: string | null; // set for events imported from an .ics file (read-only)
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
export const IcsImport = z.object({ file: z.string().trim().min(1).max(120), events: z.array(ImportedEvent).max(5000) });
export type ImportedEvent = z.infer<typeof ImportedEvent>;

export const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
export const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export const DAY_START = 8 * 60;
export const DAY_END = 22 * 60;
export const BUFFER = 15;

// The first start at or after `from` (rounded up to 15 minutes) where `length` fits between busy ranges, before the day ends.
export function placeBlock(busy: [number, number][], from: number, length: number, dayEnd = DAY_END): number | null {
  let t = Math.max(DAY_START, Math.ceil(from / 15) * 15);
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
export function parseIcs(text: string): { events: ImportedEvent[]; skipped: number } {
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  const events: ImportedEvent[] = [];
  let skipped = 0;
  let cur: Record<string, { params: string; value: string }> | null = null;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') cur = {};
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
  return { events, skipped };
}

function stamp(v: string): { date: IsoDate; time: string | null } | null {
  const m = v.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})\d{2}(Z?))?$/);
  if (!m) return null;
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
  if (!start) return null;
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
