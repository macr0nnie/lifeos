'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Check, ChevronLeft, ChevronRight, ChevronUp, Plus, Settings2, Trash2, Upload, X } from 'lucide-react';
import {
  addDays, addMonths, clock, clockHour, daysBetween, GOOGLE_SOURCE, isOpen, isoWeek, occursOn, overlapColumns, parseEvent, parseIcs, placeBlock, slotTimes, toMinutes, toTime, weekOf,
  type CalendarEvent, type EventPatch, type IsoDate, type Project, type Task,
} from '@lifeos/shared';
import { showDate } from '@/lib/dates';
import { api } from '@/lib/client-api';
import { saver } from '@/lib/save';
import { altArrow, startDrag } from '@/lib/drag';
import { typing } from '@/components/UndoBar';
import { PageWidgets } from '../PageWidgets';
import { CustomizeLink, useCustomizing } from '../layouts';
import { Skeleton } from '@/components/Skeleton';
import { created, record, removeLater, withoutDeleted } from '@/lib/undo';
import { unfinish } from '@/lib/tasks';
import { Keys } from '@/components/Keys';
import { InlineTitle } from '@/components/InlineTitle';
import { Settings } from './Settings';
import { EventForm, type Fields } from './EventForm';
import { QuickEvent, type Slot } from './QuickEvent';
import { useOpen } from '@/lib/open';
import { useToday } from '@/lib/today';
import { usePhone } from '@/lib/phone';
import { reduced } from '@/lib/motion';
import { useCalendarSettings } from '@/lib/calendar-settings';
import { Details } from '@/components/Details';
import { Toast } from '@/components/Toast';
import { TabPill } from '@/components/TabPill';
import { useKept } from '@/lib/kept';

const BACKLOG = 6;
const QUICK_W = 280; // the quick event popup, as in calendar.css
const QUICK_H = 180;
const blockLength = (t: Task) => t.estimateMinutes ?? 30;
const nowMinutes = () => { const n = new Date(); return n.getHours() * 60 + n.getMinutes(); };

type View = 'week' | 'month' | 'agenda';
type Selected = { kind: 'event'; id: string } | { kind: 'block'; id: string; rename?: boolean } | { kind: 'calendars' | 'settings' } | { kind: 'new'; date: IsoDate; start?: number | null; end?: number } | null;
interface Item { key: string; kind: 'event' | 'block'; id: string; title: string; start: number; end: number; color: string; done?: boolean; locked?: boolean }
interface Props { initialTasks: Task[]; projects: Project[]; initialFiles: { file: string; count: number }[] }

// An imported event goes when its file does.
const eventsLeft = (events: CalendarEvent[]) => withoutDeleted(events).filter((e) => !e.sourceFile || withoutDeleted([{ id: e.sourceFile }]).length);

export function CalendarApp({ initialTasks, projects, initialFiles }: Props) {
  const today = useToday();
  const { customizing } = useCustomizing();
  const phone = usePhone();
  const PX = phone ? 52 : 40; // height of an hour
  const DAY_TASKS = phone ? 2 : 5; // tasks without a time shown per day before "+N more"
  const { settings, save } = useCalendarSettings();
  const { dayStart: H0, dayEnd: H1, weekStart, eventMinutes, gap } = settings;
  const [view, setView] = useKept<View>('calendar.view', settings.view);
  const [anchor, setAnchor] = useKept<IsoDate | null>('calendar.anchor', null);
  const [allBacklog, setAllBacklog] = useState(false);
  const [planning, setPlanning] = useState(false);
  const grid = useRef<HTMLElement>(null);
  const found = useRef(''); // the task "Find a time" just placed
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [tasks, setTasks] = useState(initialTasks);
  const [files, setFiles] = useState(initialFiles);
  const [importPreview, setImportPreview] = useState<{ file: string; parsed: ReturnType<typeof parseIcs> } | null>(null);
  const [importing, setImporting] = useState(false);
  const [hidden, setHidden] = useKept<Set<string>>('calendar.hidden', new Set());
  const [selected, setSelected] = useState<Selected>(null);
  // What a drag would do, drawn snapped in place: a move, a resize or a new event.
  const [ghost, setGhost] = useState<{ day: IsoDate; start: number; end: number; id?: string; copy?: boolean } | null>(null);
  const [notice, setNotice] = useState('');
  const [quick, setQuick] = useState<Slot | null>(null);
  // What is typed for a new event, so picking another time or opening the full form keeps it.
  const [draft, setDraft] = useState<Partial<Fields>>({});
  const [allTasks, setAllTasks] = useState(false);

  const base = anchor ?? today;
  const range = !base ? null
    : view === 'week' ? { from: weekOf(base, weekStart)[0]!, to: weekOf(base, weekStart)[6]! }
    : view === 'month' ? { from: weekOf(`${base.slice(0, 8)}01`, weekStart)[0]!, to: addDays(weekOf(`${base.slice(0, 8)}01`, weekStart)[0]!, 41) }
    : { from: today!, to: addDays(today!, 13) };

  useEffect(() => {
    if (!range) return;
    let stale = false; // a slow answer for a range already left must not replace the current one
    api<{ events: CalendarEvent[] }>(`/calendar/events?from=${range.from}&to=${range.to}`).then((r) => { if (!stale) setEvents(eventsLeft(r.events)); }, (e) => { if (!stale) setNotice(e.message); });
    return () => { stale = true; };
  }, [range?.from, range?.to]); // eslint-disable-line react-hooks/exhaustive-deps

  // On a phone the hours scroll in their own box: open on the current one.
  useLayoutEffect(() => {
    if (phone && view === 'week' && grid.current) grid.current.scrollTop = (nowMinutes() / 60 - H0 - 2) * PX;
  }, [phone, view, !!today]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = found.current && tasks.find((t) => t.id === found.current)?.dueTime && document.querySelector(`[data-item="block:${found.current}"]`);
    if (!el) return;
    found.current = '';
    el.scrollIntoView({ block: 'center', behavior: reduced() ? 'auto' : 'smooth' });
    el.animate([{ outline: '3px solid var(--lavender)' }, { outline: '3px solid var(--lavender)', offset: 0.8 }, { outline: '3px solid transparent' }], 3000);
  });

  // Shortcuts, as in other calendars: C new event, T today, W/M/A views, J or N next, K or P previous.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || typing(e.target) || !today) return;
      const k = e.key.toLowerCase();
      const step = (by: 1 | -1) => setAnchor((a) => { const b = a ?? today; return view === 'month' ? addMonths(`${b.slice(0, 8)}01`, by) : addDays(b, 7 * by); });
      const act: Record<string, () => void> = {
        c: () => { setQuick(null); setSelected({ kind: 'new', date: today }); }, t: () => setAnchor(null),
        w: () => setView('week'), m: () => setView('month'), a: () => setView('agenda'),
        j: () => step(1), n: () => step(1), k: () => step(-1), p: () => step(-1),
      };
      if (act[k]) { e.preventDefault(); act[k](); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [view, today, setAnchor, setView]);

  useOpen(!!today, (id, date) => {
    setAnchor(date);
    setView('week');
    setHidden(new Set());
    setQuick(null);
    setSelected({ kind: 'event', id });
  });

  if (!today || !range) return <Skeleton />;

  const run = saver(setNotice);

  const calKey = (e: CalendarEvent) => e.sourceFile ?? 'personal';
  const visibleEvents = events.filter((e) => !hidden.has(calKey(e)));
  const projectColor = (t: Task) => `var(--${projects.find((p) => p.id === t.projectId)?.color ?? 'overlay1'})`;
  const blocks = hidden.has('blocks') ? [] : tasks.filter((t) => t.dueDate && t.dueTime);
  const dayTasks = (d: IsoDate) => (hidden.has('blocks') ? [] : tasks.filter((t) => t.dueDate === d && !t.dueTime).sort((x, y) => Number(isOpen(y)) - Number(isOpen(x))));

  const itemsOn = (d: IsoDate, skip: string[] = []): Item[] => [
    // An event past midnight shows as two parts: to the end of its first day, then from 00:00 the next.
    ...visibleEvents.filter((e) => e.startTime && (e.date === d || e.endDate === d)).map((e) => ({
      key: `e${e.id}`, kind: 'event' as const, id: e.id, title: e.title, color: e.sourceFile ? 'var(--yellow)' : 'var(--blue)', locked: !!e.sourceFile || e.date !== d,
      start: e.date === d ? toMinutes(e.startTime!) : 0, end: e.date === d && e.endDate && e.endDate !== d ? 24 * 60 : toMinutes(e.endTime!),
    })),
    ...blocks.filter((t) => t.dueDate === d && !skip.includes(t.id)).map((t) => ({ key: `b${t.id}`, kind: 'block' as const, id: t.id, title: t.title, start: toMinutes(t.dueTime!), end: toMinutes(t.dueTime!) + blockLength(t), color: projectColor(t), done: !isOpen(t) })),
  ];
  const busy = (d: IsoDate, skip: string[] = []): [number, number][] =>
    itemsOn(d, skip).map((i) => [i.start, i.end + (i.kind === 'event' ? gap : 0)]);
  const allDay = (d: IsoDate) => visibleEvents.filter((e) => !e.startTime && occursOn(e, d));
  const inGrid = (i: Item) => i.end > H0 * 60 && i.start < H1 * 60;

  type Times = { dueDate?: IsoDate | null; dueTime?: string | null; title?: string };
  const setTimes = (id: string, patch: Times) => run(async () => {
    const row = await api<Task>(`/tasks/${id}`, { method: 'PATCH', body: patch });
    setTasks((ts) => ts.map((t) => (t.id === id ? row : t)));
  });
  const patchTask = (id: string, patch: Times, say?: string) => {
    const t = tasks.find((x) => x.id === id);
    if (t && Object.entries(patch).every(([k, v]) => (t[k as keyof Times] ?? null) === v)) return;
    const saved = setTimes(id, patch);
    if (t) {
      const before = Object.fromEntries(Object.keys(patch).map((k) => [k, t[k as keyof Times] ?? null]));
      record(`${patch.title ? 'Rename' : 'Move'} ${t.title}`, () => setTimes(id, before), () => setTimes(id, patch), { id, say, saved });
    }
    return saved;
  };
  // Snap a task into the first free slot at or after the wanted time that day.
  function planAt(task: Task, d: IsoDate, wanted: number) {
    const from = d === today ? Math.max(wanted, nowMinutes()) : wanted;
    const start = placeBlock(busy(d, [task.id]), from, blockLength(task), H0 * 60, H1 * 60);
    if (start == null) return setNotice(`No room for “${task.title}” on ${showDate(d, { weekday: 'long' })}`);
    void patchTask(task.id, { dueDate: d, dueTime: toTime(start) }, `${task.title} · ${showDate(d, { weekday: 'short' })} ${clock(start)}`);
  }
  function findTime(task: Task) {
    setPlanning(false);
    setSelected(null);
    for (let d = today! > range!.from ? today! : range!.from; d <= range!.to; d = addDays(d, 1)) {
      const from = d === today ? nowMinutes() : H0 * 60;
      if (placeBlock(busy(d, [task.id]), from, blockLength(task), H0 * 60, H1 * 60) != null) {
        found.current = task.id;
        if (phone) setAnchor(d);
        return planAt(task, d, from);
      }
    }
    setNotice(`No free time left this week for “${task.title}”`);
  }

  const slipped = tasks.filter((t) => isOpen(t) && t.dueDate === today && t.dueTime && toMinutes(t.dueTime) + blockLength(t) <= nowMinutes());
  const reflow = () => run(async () => {
    const ids = slipped.map((t) => t.id);
    const taken: Record<IsoDate, [number, number][]> = { [today]: [], [addDays(today, 1)]: [] };
    const moves: [Task, Times][] = [];
    for (const t of slipped) {
      let d = today;
      let start = placeBlock([...busy(d, ids), ...taken[d]!], nowMinutes(), blockLength(t), H0 * 60, H1 * 60);
      if (start == null) { d = addDays(today, 1); start = placeBlock([...busy(d, ids), ...taken[d]!], 9 * 60, blockLength(t), H0 * 60, H1 * 60); }
      if (start == null) continue;
      taken[d]!.push([start, start + blockLength(t)]);
      moves.push([t, { dueDate: d, dueTime: toTime(start) }]);
    }
    const apply = () => Promise.all(moves.map(([t, to]) => setTimes(t.id, to)));
    await apply();
    if (!moves.length) return setNotice('No free time left today or tomorrow');
    const left = slipped.length - moves.length;
    record('Find new times', () => Promise.all(moves.map(([t]) => setTimes(t.id, { dueDate: t.dueDate, dueTime: t.dueTime }))), apply, { say: left ? `Found new times. ${left} did not fit today or tomorrow` : 'Found new times' });
  });

  const backToList = () => {
    const go = (timeOf: (t: Task) => string | null) => Promise.all(slipped.map((t) => setTimes(t.id, { dueTime: timeOf(t) }))).then((all) => all.every(Boolean));
    record(`Move ${slipped.length} back to the list`, () => go((t) => t.dueTime), () => go(() => null), { saved: go(() => null) });
  };

  const backlog = tasks.filter((t) => isOpen(t) && !t.dueTime && t.dueDate && t.dueDate >= range.from && t.dueDate <= range.to);
  const finish = async (t: Task) => {
    const res = await api<{ task: Task; xp: number; next: Task | null }>(`/tasks/${t.id}/complete`, { method: 'POST', body: { today } });
    setTasks((ts) => [...ts.map((x) => (x.id === t.id ? res.task : x)), ...(res.next ? [res.next] : [])]);
    return res;
  };
  const complete = (t: Task) => run(async () => {
    const { next: repeat, xp } = await finish(t);
    let next = repeat;
    record(`Finish ${t.title}`, async () => {
      const row = await unfinish(t, next);
      setTasks((ts) => ts.filter((x) => x.id !== next?.id).map((x) => (x.id === row.id ? row : x)));
    }, async () => { next = (await finish(t)).next; }, { id: t.id, say: xp ? `Done: ${t.title} · +${xp} XP` : undefined });
  });

  const editEvent = async (id: string, body: EventPatch) => {
    const row = await api<CalendarEvent>(`/calendar/events/${id}`, { method: 'PATCH', body });
    setEvents((es) => es.map((e) => (e.id === row.id ? row : e)));
  };
  const saveEvent = (body: EventPatch & { id?: string }) => run(async () => {
    const old = selected?.kind === 'event' ? events.find((e) => e.id === selected.id) : undefined;
    if (old) {
      const { id: _id, sourceFile: _s, ...before } = old;
      await editEvent(old.id, body);
      record(`Edit ${old.title}`, () => editEvent(old.id, before), () => editEvent(old.id, body), { id: old.id });
    } else {
      await addEvent(body, closeNew);
    }
    setSelected(null);
  });
  // Hide, restore and delete on the server, for lib/undo.
  const inList = (ev: CalendarEvent) => [
    () => setEvents((es) => es.filter((e) => e.id !== ev.id)), () => setEvents((es) => [...es.filter((e) => e.id !== ev.id), ev]), () => api(`/calendar/events/${ev.id}`, { method: 'DELETE' }),
  ] as const;
  // `close` runs with the event's arrival: a form that closes later would still catch a quick Ctrl+Z.
  const addEvent = async (body: EventPatch, close?: () => void) => {
    const row = await api<CalendarEvent>('/calendar/events', { method: 'POST', body: { ...body, id: crypto.randomUUID() } });
    close?.();
    setEvents((es) => [...es, row]);
    created(row.title, row.id, ...inList(row));
    if (row.date < range!.from || row.date > range!.to) setNotice(`${row.title} is on ${showDate(row.date, { weekday: 'long', day: 'numeric', month: 'long' })}`);
  };
  const deleteEvent = (ev: CalendarEvent) => {
    if (ev.sourceFile) return setNotice(`“${ev.title}” comes from ${ev.sourceFile} and is read-only`);
    setSelected(null);
    removeLater(ev.title, ...inList(ev), ev.id);
  };
  const unplan = (t: Task) => { void patchTask(t.id, { dueTime: null }); setSelected(null); };
  // A task with a time first loses only the time; one without is deleted.
  const removeTask = (t: Task) => {
    if (t.dueTime) return unplan(t);
    setSelected(null);
    removeLater(t.title, () => setTasks((ts) => ts.filter((x) => x.id !== t.id)), () => setTasks((ts) => [...ts.filter((x) => x.id !== t.id), t]),
      () => api(`/tasks/${t.id}`, { method: 'DELETE' }), t.id);
  };
  const onItem = (event: (e: CalendarEvent) => void, block: (t: Task) => void) => (item: HTMLElement | null) => {
    const [kind, id] = item?.dataset.item?.split(':') ?? (selected && 'id' in selected ? [selected.kind, selected.id] : []);
    const ev = kind === 'event' && events.find((e) => e.id === id);
    const task = kind === 'block' && tasks.find((t) => t.id === id);
    if (ev) event(ev);
    if (task) block(task);
  };
  const item = (kind: Item['kind'], id: string) => ({ 'data-item': `${kind}:${id}`, 'aria-current': selected?.kind === kind && selected.id === id });

  async function importFile(file: File) {
    setImportPreview(null);
    const parsed = parseIcs(await file.text());
    if (!parsed.valid) return setNotice(`${file.name} doesn't look like a complete calendar file. It should end in .ics.`);
    if (!parsed.events.length) return setNotice(`Nothing to import from ${file.name}${parsed.skipped ? `: its ${parsed.skipped} events repeat or can't be read` : ''}`);
    setImportPreview({ file: file.name, parsed });
  }
  async function commitImport() {
    if (!importPreview || importing || !range) return;
    const { file, parsed: { events: parsed, skipped } } = importPreview;
    setImporting(true);
    try { await run(async () => {
      const res = await api<{ imported: number }>('/calendar/import', { method: 'POST', body: { file, events: parsed } });
      setFiles(await api<{ files: { file: string; count: number }[] }>('/calendar/files').then((r) => r.files));
      setEvents(await api<{ events: CalendarEvent[] }>(`/calendar/events?from=${range!.from}&to=${range!.to}`).then((r) => eventsLeft(r.events)));
      setNotice(`Imported ${res.imported} events from ${file}${skipped ? `; ${skipped} repeating or unreadable ones skipped` : ''}`);
      setImportPreview(null);
    }); } finally { setImporting(false); }
  }
  const removeFile = (file: string) => {
    const entry = files.find((f) => f.file === file)!;
    const imported = events.filter((e) => e.sourceFile === file);
    removeLater(`${file} and its ${entry.count} events`,
      () => { setFiles((fs) => fs.filter((f) => f.file !== file)); setEvents((es) => es.filter((e) => e.sourceFile !== file)); },
      () => { setFiles((fs) => [...fs.filter((f) => f.file !== file), entry]); setEvents((es) => [...es.filter((e) => e.sourceFile !== file), ...imported]); },
      () => api(`/calendar/files/${encodeURIComponent(file)}`, { method: 'DELETE' }), file);
  };

  const move = (by: -1 | 1) => setAnchor(view === 'month' ? addMonths(`${base!.slice(0, 8)}01`, by) : addDays(base!, 7 * by));
  const heading = view === 'week' ? `Week ${isoWeek(addDays(range.from, 3))}` : view === 'month' ? showDate(`${base!.slice(0, 8)}15`, { month: 'long', year: 'numeric' }) : 'Next two weeks';
  const subtitle = view === 'week' ? `${showDate(range.from, { day: 'numeric', month: 'short' })} – ${showDate(range.to, { day: 'numeric', month: 'short', year: 'numeric' })}` : '';
  const days = weekOf(range.from, weekStart);
  const columns = phone ? [base!] : days;
  // Minutes still free on a day, between the hours the calendar shows.
  const freeOn = (d: IsoDate) => {
    if (d < today) return 0;
    const from = d === today ? Math.max(nowMinutes(), H0 * 60) : H0 * 60;
    let [free, at] = [0, from];
    for (const [a, b] of busy(d).sort((x, y) => x[0] - y[0])) { free += Math.max(0, Math.min(a, H1 * 60) - at); at = Math.max(at, b); }
    return free + Math.max(0, H1 * 60 - at);
  };
  const hoursText = (m: number) => `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} m` : ''}`;
  const freeWeek = view === 'week' ? days.reduce((s, d) => s + freeOn(d), 0) : 0;
  const selEvent = selected?.kind === 'event' ? events.find((e) => e.id === selected.id) : undefined;
  const selTask = selected?.kind === 'block' ? tasks.find((t) => t.id === selected.id) : undefined;
  const toggle = (key: string) => setHidden((h) => { const n = new Set(h); if (n.has(key)) n.delete(key); else n.add(key); return n; });

  // Moving and resizing: everything snaps to 15 minutes, never before midnight; a move keeps the event's length.
  const snap = (m: number) => Math.max(0, Math.round(m / 15) * 15);
  const minuteAt = (col: HTMLElement, y: number) => H0 * 60 + ((y - col.getBoundingClientRect().top) / PX) * 60;
  const length = (e: CalendarEvent) => toMinutes(e.endTime!) - toMinutes(e.startTime!) + (e.endDate && e.endDate !== e.date ? 24 * 60 : 0);
  const placed = (date: IsoDate, start: number, len: number): EventPatch => {
    const from = Math.min(Math.max(0, start), 24 * 60 - 15);
    const end = from + Math.min(Math.max(15, len), 24 * 60 - 1);
    return { date, startTime: toTime(from), endTime: toTime(end % (24 * 60)), endDate: end >= 24 * 60 ? addDays(date, 1) : null };
  };
  const reschedule = (ev: CalendarEvent, body: EventPatch) => run(async () => {
    const { date, endDate, startTime, endTime } = ev;
    await editEvent(ev.id, body);
    record(`Move ${ev.title}`, () => editEvent(ev.id, { date, endDate, startTime, endTime }), () => editEvent(ev.id, body), { id: ev.id });
  });
  // Month view: drop onto another day keeps the time and length.
  function moveToDay(kind: Item['kind'], id: string, day: IsoDate, copy = false) {
    if (kind === 'block') return void patchTask(id, { dueDate: day });
    const ev = events.find((e) => e.id === id);
    if (!ev || (ev.date === day && !copy)) return;
    const by = daysBetween(ev.date, day);
    const body = ev.startTime ? placed(day, toMinutes(ev.startTime), length(ev)) : { date: day, endDate: ev.endDate ? addDays(ev.endDate, by) : null, startTime: null, endTime: null };
    void (copy ? copyEvent(ev, body) : reschedule(ev, body));
  }
  // Alt-drag copies an event instead of moving it.
  const copyEvent = (ev: CalendarEvent, body: EventPatch) => run(async () => {
    await addEvent({ title: ev.title, notes: ev.notes, showCountdown: ev.showCountdown, ...body });
  });
  function dropItem(kind: Item['kind'], id: string, target: HTMLElement | null, y: number, offset: number, copy = false) {
    if (!target) return;
    if (target.classList.contains('backlog')) {
      if (kind === 'block') void patchTask(id, { dueTime: null });
      return;
    }
    const day = target.dataset.day as IsoDate;
    if (target.classList.contains('wg-allday')) return void (kind === 'block' && patchTask(id, { dueDate: day, dueTime: null }));
    const start = snap(minuteAt(target, y) - offset);
    const task = kind === 'block' ? tasks.find((t) => t.id === id) : undefined;
    if (task) return planAt(task, day, start);
    const ev = events.find((e) => e.id === id);
    if (ev) void (copy ? copyEvent(ev, placed(day, start, length(ev))) : reschedule(ev, placed(day, start, length(ev))));
  }
  const grab = (i: Item) => (e: React.PointerEvent<HTMLElement>) => {
    if (i.locked) return;
    const offset = ((e.clientY - e.currentTarget.getBoundingClientRect().top) / PX) * 60; // the grab point stays under the pointer
    const at = (t: HTMLElement, m: PointerEvent) => snap(minuteAt(t, m.clientY) - offset);
    startDrag(e, {
      zone: i.kind === 'block' ? '.wg-col, .wg-allday, .backlog' : '.wg-col', follow: false,
      onMove: (t, m) => setGhost(t?.classList.contains('wg-col') ? { day: t.dataset.day as IsoDate, start: at(t, m), end: at(t, m) + (i.end - i.start), id: i.id, copy: m.altKey && i.kind === 'event' } : null),
      onDrop: (t, up) => { setGhost(null); dropItem(i.kind, i.id, t, up.clientY, offset, up.altKey); },
    });
  };
  // Pull the bottom edge to change the end, the top edge to change the start.
  const stretch = (i: Item, edge: 'top' | 'bottom') => (e: React.PointerEvent<HTMLElement>) => {
    e.stopPropagation();
    const col = e.currentTarget.closest<HTMLElement>('.wg-col')!;
    const span = (m: PointerEvent) => {
      const at = snap(minuteAt(col, m.clientY));
      return edge === 'bottom' ? { start: i.start, end: Math.max(i.start + 15, at) } : { start: Math.min(i.end - 15, at), end: i.end };
    };
    startDrag(e, {
      zone: '.wg-col', follow: false,
      onMove: (_t, m) => setGhost({ day: col.dataset.day as IsoDate, ...span(m), id: i.id }),
      onDrop: (_t, m) => {
        setGhost(null);
        const ev = events.find((x) => x.id === i.id);
        const s = span(m);
        if (ev) void reschedule(ev, placed(ev.date, s.start, s.end - s.start));
      },
    });
  };
  // Empty time picked: a full form that is already open moves there; otherwise a small one opens beside the slot.
  function pick(el: HTMLElement, date: IsoDate, start: number | null, end = (start ?? 0) + eventMinutes) {
    // The time just picked wins over one typed before.
    setDraft((x) => ({ ...x, title: parseEvent(x.title ?? '', today!, { date, start, end }).title }));
    if (selected?.kind === 'new') return setSelected({ kind: 'new', date, start, end });
    const main = el.closest('.week-wrap')!.getBoundingClientRect();
    const cell = el.getBoundingClientRect();
    const right = cell.right - main.left + 8;
    const before = cell.left - main.left - QUICK_W - 8;
    const y = (m: number) => cell.top - main.top + ((m - H0 * 60) / 60) * PX;
    // On a phone neither side has room, so it goes under the slot.
    const beside = right + QUICK_W <= main.width || before >= 0;
    const top = start === null ? (beside ? cell.top : cell.bottom + 8) - main.top : beside ? y(start) : y(end) + 8;
    setQuick({ date, start, end, left: right + QUICK_W <= main.width ? right : Math.max(8, before), top: Math.min(top, main.height - QUICK_H) });
  }
  const closeNew = () => { setQuick(null); setDraft({}); if (selected?.kind === 'new') setSelected(null); };
  const saveQuick = (s: ReturnType<typeof parseEvent>) => run(() =>
    addEvent({ title: s.title, notes: draft.notes ?? null, showCountdown: draft.showCountdown ?? false, ...slotTimes(s) }, closeNew));
  const quickShown = quick && view === 'week' && quick.date >= range.from && quick.date <= range.to ? quick : null;
  const read = quickShown && parseEvent(draft.title ?? '', today, quickShown);
  const outline = ghost ?? (read && read.start !== null ? { day: read.date, start: read.start, end: read.end, copy: false } : null);
  // Drag down an empty part of a day to draw a new event of that length.
  const draw = (d: IsoDate) => (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('.wg-item')) return;
    const col = e.currentTarget;
    const from = Math.floor(minuteAt(col, e.clientY) / 15) * 15;
    const span = (m: PointerEvent) => { const to = snap(minuteAt(col, m.clientY)); return { start: Math.min(from, to), end: Math.max(from + 15, to) }; };
    startDrag(e, {
      zone: '.wg-col', follow: false,
      onMove: (_t, m) => setGhost({ day: d, ...span(m) }),
      onDrop: (_t, m) => { setGhost(null); const s = span(m); pick(col, d, s.start, s.end); },
    });
  };
  // All-day events: drag a chip to another day, or its right edge to stretch it over more days.
  const shiftAllDay = (ev: CalendarEvent, from: IsoDate) => (e: React.PointerEvent<HTMLElement>) => {
    if (ev.sourceFile) return;
    startDrag(e, { zone: '.wg-allday', onDrop: (t, up) => {
      const day = t?.dataset.day as IsoDate | undefined;
      if (!day || day === from) return;
      const by = daysBetween(from, day);
      const body = { date: addDays(ev.date, by), endDate: ev.endDate ? addDays(ev.endDate, by) : null, startTime: null, endTime: null };
      void (up.altKey ? copyEvent(ev, body) : reschedule(ev, body));
    } });
  };
  const stretchAllDay = (ev: CalendarEvent) => (e: React.PointerEvent<HTMLElement>) => {
    e.stopPropagation();
    startDrag(e, { zone: '.wg-allday', follow: false, onDrop: (t) => {
      const day = t?.dataset.day as IsoDate | undefined;
      if (day && day >= ev.date) void reschedule(ev, { date: ev.date, endDate: day === ev.date ? null : day, startTime: null, endTime: null });
    } });
  };
  // A task without a time: drop it on an hour to plan it, or on another day.
  const grabTask = (t: Task) => (e: React.PointerEvent<HTMLElement>) =>
    startDrag(e, { zone: '.wg-col, .wg-allday', onDrop: (target, up) => dropItem('block', t.id, target, up.clientY, 0) });
  const check = (t: Task) => (
    <button className="cal-check" aria-label={`${isOpen(t) ? 'Complete' : 'Done:'} ${t.title}`} disabled={!isOpen(t)} onClick={() => void complete(t)}>{!isOpen(t) && <Check size={10} strokeWidth={3} />}</button>
  );
  // Alt+arrows move by 15 minutes or a day; with Shift, up and down change the length.
  const nudge = (i: Item) => (e: React.KeyboardEvent) => {
    const dir = altArrow(e);
    if (!dir || i.locked) return;
    e.preventDefault();
    const mins = dir === 'up' ? -15 : dir === 'down' ? 15 : 0;
    const days = dir === 'left' ? -1 : dir === 'right' ? 1 : 0;
    const task = i.kind === 'block' ? tasks.find((t) => t.id === i.id) : undefined;
    if (task) return void patchTask(task.id, { dueDate: addDays(task.dueDate!, days), dueTime: toTime(Math.min(24 * 60 - 15, Math.max(0, toMinutes(task.dueTime!) + mins))) });
    const ev = events.find((x) => x.id === i.id);
    if (!ev) return;
    const start = toMinutes(ev.startTime!);
    void reschedule(ev, e.shiftKey ? placed(ev.date, start, length(ev) + mins) : placed(addDays(ev.date, days), start + mins, length(ev)));
  };

  const parts = {
    unplanned: backlog.length > 0 && (
          <section aria-label="Not planned yet" className={phone ? 'plan-bar' : 'card'}>
            {phone
              ? <button className="plan-open" aria-expanded={planning} onClick={() => setPlanning(!planning)}><b>Not planned yet</b><span className="sub">{backlog.length} task{backlog.length === 1 ? '' : 's'}</span><ChevronUp size={18} aria-hidden /></button>
              : <div className="w-head"><h2>Not planned yet</h2><span className="sub">Drag one onto the week, or let LifeOS find a time{gap ? `, ${gap} minutes after anything else` : ''}.</span></div>}
            {(!phone || planning) && <div className="backlog">
              {(allBacklog ? backlog : backlog.slice(0, BACKLOG)).map((t) => (
                <div key={t.id} className="bl-item" onPointerDown={grabTask(t)}>
                  <i className="dot" style={{ background: projectColor(t) }} />
                  <span style={{ flex: 1 }}>{t.title}</span>
                  <span className="meta">{blockLength(t)} m</span>
                  <button className="btn g sm" onClick={() => findTime(t)}>Find a time</button>
                </div>
              ))}
              {backlog.length > BACKLOG && <button className="btn g" onClick={() => setAllBacklog(!allBacklog)}>{allBacklog ? 'Show fewer' : `${backlog.length - BACKLOG} more`}</button>}
            </div>}
          </section>
        ),
    calendar: (
      <div className="part-rows">
        {selected && (selected.kind === 'new' || selected.kind === 'calendars' || selected.kind === 'settings' || selEvent || selTask) && (
          <Details key={selected.kind === 'event' || selected.kind === 'block' ? selected.id : selected.kind} label="Calendar details">
            <div style={{ alignSelf: 'flex-end', position: 'relative', zIndex: 1, marginBottom: -44 }}><button className="btn g i" aria-label="Close" onClick={() => (selected.kind === 'new' ? closeNew() : setSelected(null))}><X size={16} /></button></div>
            {selected?.kind === 'new' && (() => {
              const start = selected.start === undefined ? Math.max(9, H0) * 60 : selected.start;
              const end = selected.end ?? (start ?? 0) + eventMinutes;
              const times = start === null ? { startTime: null, endTime: null } : { startTime: toTime(start), endTime: toTime(end % (24 * 60)) };
              return <EventForm key="new" today={today} onDraft={setDraft}
                initial={{ title: draft.title ?? '', date: selected.date, endDate: null, ...times, notes: draft.notes ?? null, showCountdown: draft.showCountdown ?? false }} onSave={saveEvent} />;
            })()}
            {selEvent && !selEvent.sourceFile && <EventForm key={selEvent.id} initial={selEvent} onSave={saveEvent} onDelete={() => deleteEvent(selEvent)} />}
            {selEvent?.sourceFile && (
              <>
                <span className="lab">Imported event</span>
                <b style={{ fontSize: 17 }}>{selEvent.title}</b>
                <span>{showDate(selEvent.date, { weekday: 'long', day: 'numeric', month: 'long' })}{selEvent.endDate ? ` – ${showDate(selEvent.endDate, { day: 'numeric', month: 'long' })}` : ''}{selEvent.startTime ? ` · ${clock(selEvent.startTime)} – ${clock(selEvent.endTime!)}` : ''}</span>
                <span className="sub">From {selEvent.sourceFile}. {selEvent.sourceFile.startsWith(GOOGLE_SOURCE) ? 'Read-only here; change it in Google Calendar.' : 'Imported events are read-only; import the file again to update them.'}</span>
              </>
            )}
            {selTask && (
              <>
                <span className="lab">{selTask.dueTime ? 'Task block' : 'Task'}</span>
                <b style={{ fontSize: 17, display: 'flex' }}><InlineTitle key={`${selTask.id}${selected?.kind === 'block' && selected.rename}`} value={selTask.title} label={`Rename ${selTask.title}`} startEditing={selected?.kind === 'block' && selected.rename}
                  onClose={() => setSelected({ kind: 'block', id: selTask.id })} onSave={(title) => void patchTask(selTask.id, { title })} /></b>
                {selTask.dueDate && selTask.dueTime && <span>{showDate(selTask.dueDate, { weekday: 'long', day: 'numeric', month: 'long' })} · {clock(selTask.dueTime)} – {clock((toMinutes(selTask.dueTime) + blockLength(selTask)) % (24 * 60))}</span>}
                {selTask.dueDate && !selTask.dueTime && <span>{showDate(selTask.dueDate, { weekday: 'long', day: 'numeric', month: 'long' })} · no time yet</span>}
                <span className="sub">{blockLength(selTask)} minutes{selTask.estimateMinutes ? '' : ' (no estimate set, so 30)'} · {projects.find((p) => p.id === selTask.projectId)?.name ?? 'No project'}</span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {isOpen(selTask) ? <button className="btn p" onClick={() => void complete(selTask)}>Done</button> : <span className="chip">Done</span>}
                  {isOpen(selTask) && (selTask.dueTime ? <button className="btn" onClick={() => unplan(selTask)}>Unplan</button> : <button className="btn" onClick={() => findTime(selTask)}>Find a time</button>)}
                  <Link className="btn g" href={`/tasks?open=${selTask.id}`}>Open in Tasks</Link>
                </div>
                <span className="sub" style={{ fontSize: 12 }}>{selTask.dueTime ? 'A block is a plan, not a promise. Unplanning takes the time off; the task stays on its day.' : 'Drag it onto an hour to plan it, or onto another day.'}</span>
              </>
            )}
            {selected.kind === 'settings' && <Settings settings={settings} onSave={(patch) => void run(() => save(patch))} />}
            {selected.kind === 'calendars' && (
              <>
                <span className="lab">Calendars</span>
                {[['personal', 'Personal', 'var(--blue)'], ['blocks', 'Tasks', 'var(--lavender)']].map(([k, label, c]) => (
                  <label key={k} style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={!hidden.has(k!)} onChange={() => toggle(k!)} /><i className="dot" style={{ background: c }} />{label}</label>
                ))}
                {files.map((f) => (
                  <div key={f.file} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <label style={{ display: 'flex', gap: 8, alignItems: 'center', flex: 1 }}><input type="checkbox" checked={!hidden.has(f.file)} onChange={() => toggle(f.file)} /><i className="dot" style={{ background: 'var(--yellow)' }} />{f.file} <span className="sub">· {f.count}</span></label>
                    {!f.file.startsWith(GOOGLE_SOURCE) && <button className="btn g i" aria-label={`Remove ${f.file}`} onClick={() => { setSelected(null); removeFile(f.file); }}><Trash2 size={14} /></button>}
                  </div>
                ))}
                <label className="btn" style={{ alignSelf: 'flex-start' }}>
                  <Upload size={14} /> Import an .ics file
                  <input type="file" accept=".ics,text/calendar" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importFile(f); e.target.value = ''; }} />
                </label>
                {importPreview && <section aria-label="Calendar import preview" className="w-row" style={{ flexWrap: 'wrap' }}>
                    <span className="sub">{importPreview.file}: {importPreview.parsed.events.length} readable event(s), {importPreview.parsed.skipped} repeating or unreadable skipped. {files.some((f) => f.file === importPreview.file) && 'This will replace the previous imported events from this file.'}</span>
                    <button className="btn p sm" disabled={importing} onClick={() => void commitImport()}>Import {importPreview.parsed.events.length} event(s)</button>
                    <button className="btn g sm" disabled={importing} onClick={() => setImportPreview(null)}>Cancel</button>
                  </section>}
                  <span className="sub" style={{ fontSize: 12 }}>Events from files and Google are copies and read-only. Connect Google Calendar in Settings → Connections.</span>
              </>
            )}
          </Details>
        )}

        {view === 'week' && (
          <div className="week-wrap">
            {phone && (
              <div className="day-strip" role="group" aria-label="Day">
                {days.map((d) => (
                  <button key={d} aria-pressed={d === base} data-today={d === today || undefined} aria-label={showDate(d, { weekday: 'long', day: 'numeric', month: 'long' })} onClick={() => { closeNew(); setAnchor(d); }}>
                    <span>{showDate(d, { weekday: 'short' })}</span><b>{showDate(d, { day: 'numeric' })}</b>
                    <i aria-hidden data-busy={allDay(d).length + dayTasks(d).length + itemsOn(d).length > 0 || undefined} />
                  </button>
                ))}
              </div>
            )}
            <section ref={grid} className="week-grid" aria-label={`${heading}, ${subtitle}`}>
              {!phone && <div className="wg-corner" />}
              {!phone && days.map((d) => {
                const free = freeOn(d);
                return (
                  <div key={d} className="wg-day" data-today={d === today || undefined}>
                    <b className="m">{showDate(d, { day: 'numeric' })}</b> <span>{showDate(d, { weekday: 'short' })}</span>
                    <div className="sub">{d < today ? '' : `${hoursText(free)} free`}</div>
                    {d >= today && <span className="free-bar" aria-hidden><i style={{ width: `${(free / ((H1 - H0) * 60)) * 100}%` }} /></span>}
                  </div>
                );
              })}
              <div className="wg-corner sub" style={{ fontSize: 11 }}>all day</div>
              {columns.map((d) => (
                <div key={d} className="wg-allday" data-today={d === today || undefined} data-day={d} title="Click to add an all-day event" onClick={(e) => { if (e.target === e.currentTarget) pick(e.currentTarget, d, null); }}>
                  {allDay(d).map((e) => (
                    <button key={e.id} className="ev-chip" {...item('event', e.id)} data-locked={e.sourceFile ? true : undefined} style={{ borderColor: e.sourceFile ? 'var(--yellow)' : 'var(--blue)' }}
                      onPointerDown={shiftAllDay(e, d)} onClick={() => setSelected({ kind: 'event', id: e.id })}>
                      {e.title}
                      {!e.sourceFile && (e.endDate ?? e.date) === d && <span className="chip-stretch" aria-hidden onPointerDown={stretchAllDay(e)} />}
                    </button>
                  ))}
                  {dayTasks(d).slice(0, allTasks ? undefined : DAY_TASKS).map((t) => (
                    <div key={t.id} className="ev-chip day-task" {...item('block', t.id)} data-done={!isOpen(t) || undefined} style={{ borderColor: projectColor(t) }} onPointerDown={grabTask(t)}>
                      {check(t)}<button className="plain" title={t.title} onClick={() => setSelected({ kind: 'block', id: t.id })}>{t.title}</button>
                    </div>
                  ))}
                  {dayTasks(d).length > DAY_TASKS && <button className="plain sub more" onClick={() => setAllTasks(!allTasks)}>{allTasks ? 'Show fewer' : `+${dayTasks(d).length - DAY_TASKS} more`}</button>}
                  {itemsOn(d).filter((i) => !inGrid(i)).map((i) => <button key={i.key} className="ev-chip" {...item(i.kind, i.id)} style={{ borderColor: i.color }} title={`${clock(i.start)} – ${clock(Math.min(i.end, 24 * 60 - 1))}`} onClick={() => setSelected({ kind: i.kind, id: i.id })}>{clock(i.start)} {i.title}</button>)}
                </div>
              ))}
              <div className="wg-hours" style={{ height: (H1 - H0) * PX }}>
                {Array.from({ length: H1 - H0 }, (_, i) => <span key={i} className="m sub" style={{ top: i * PX - 7 }}>{clockHour(H0 + i)}</span>)}
              </div>
              {columns.map((d) => {
                const items = itemsOn(d).filter(inGrid);
                const cols = overlapColumns(items);
                return (
                  <div key={d} className="wg-col" data-today={d === today || undefined} data-day={d} title="Click or drag on empty time to add an event" onPointerDown={draw(d)}
                    onClick={(e) => { if (!(e.target as HTMLElement).closest('.wg-item')) pick(e.currentTarget, d, Math.min(Math.floor(minuteAt(e.currentTarget, e.clientY) / 30) * 30, 23 * 60 + 30)); }} style={{ height: (H1 - H0) * PX }} aria-label={showDate(d, { weekday: 'long', day: 'numeric', month: 'long' })} role="group">
                    {gap > 0 && items.filter((i) => i.kind === 'event').map((i) => <i key={`buf${i.key}`} className="buffer" style={{ top: ((i.end - H0 * 60) / 60) * PX, height: (gap / 60) * PX }} />)}
                    {items.map((i, n) => (
                      <button key={i.key} className="wg-item" {...item(i.kind, i.id)} data-moving={ghost?.id === i.id || undefined} data-kind={i.kind} data-done={i.done || undefined} data-locked={i.locked || undefined}
                        onPointerDown={grab(i)} onKeyDown={nudge(i)} aria-keyshortcuts={i.locked ? undefined : 'Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight'}
                        onClick={() => setSelected({ kind: i.kind, id: i.id })}
                        aria-label={`${i.kind === 'block' ? 'Task block' : 'Event'}: ${i.title}, ${clock(i.start)} to ${clock(Math.min(i.end, 24 * 60 - 1))}`}
                        style={{ top: ((Math.max(i.start, H0 * 60) - H0 * 60) / 60) * PX, height: Math.max(18, ((Math.min(i.end, H1 * 60) - Math.max(i.start, H0 * 60)) / 60) * PX - 2), left: `${(cols[n]!.col / cols[n]!.cols) * 100}%`, width: `${100 / cols[n]!.cols}%`, borderColor: i.color, background: `color-mix(in srgb, ${i.color} ${i.kind === 'event' ? 22 : 12}%, var(--base))` }}>
                        <b>{i.title}</b><span className="m">{clock(i.start)}</span>
                        {i.kind === 'event' && !i.locked && <span className="wg-resize wg-resize-top" aria-hidden onPointerDown={stretch(i, 'top')} />}
                        {i.kind === 'event' && !i.locked && <span className="wg-resize" aria-hidden onPointerDown={stretch(i, 'bottom')} />}
                      </button>
                    ))}
                    {outline?.day === d && (
                      <div className="wg-ghost" aria-hidden style={{ top: ((Math.max(outline.start, H0 * 60) - H0 * 60) / 60) * PX, height: Math.max(18, ((Math.min(outline.end, H1 * 60) - Math.max(outline.start, H0 * 60)) / 60) * PX - 2) }}>
                        <span className="m">{clock(outline.start)} – {clock(Math.min(outline.end, 24 * 60 - 1))}{outline.copy ? ' · copy' : ''}</span>
                      </div>
                    )}
                    {d === today && nowMinutes() >= H0 * 60 && nowMinutes() < H1 * 60 && <i className="now" style={{ top: ((nowMinutes() - H0 * 60) / 60) * PX }} />}
                  </div>
                );
              })}
            </section>
            {quickShown && read && (
              <QuickEvent key={`${quickShown.date}-${quickShown.start}-${quickShown.end}`} slot={quickShown} title={draft.title ?? ''} named={!!read.title} typed={read.date !== quickShown.date || read.start !== quickShown.start || read.end !== quickShown.end} onTitle={(title) => setDraft({ ...draft, title })}
                when={`${showDate(read.date, { weekday: 'long', day: 'numeric', month: 'short' })} · ${read.start === null ? 'all day' : `${clock(read.start)} – ${clock(read.end % (24 * 60))}`}`}
                onSave={() => void saveQuick(read)} onClose={closeNew}
                onMore={() => { setQuick(null); setDraft({ ...draft, title: read.title }); setSelected({ kind: 'new', date: read.date, start: read.start, end: read.end }); }} />
            )}
          </div>
        )}

        {view === 'month' && (
          <section className="month-grid" aria-label={heading}>
            {weekOf(today, weekStart).map((d) => <span key={d} className="lab">{showDate(d, { weekday: 'short' })}</span>)}
            {Array.from({ length: 42 }, (_, i) => addDays(range.from, i)).map((d) => {
              const list = [
                ...allDay(d).map((e) => ({ key: e.id, label: e.title, kind: 'event' as const, id: e.id, locked: !!e.sourceFile, task: undefined })),
                ...itemsOn(d).sort((a, b) => a.start - b.start).map((i) => ({ key: i.key, label: `${clock(i.start)} ${i.title}`, kind: i.kind, id: i.id, locked: !!i.locked, task: undefined })),
                ...dayTasks(d).map((t) => ({ key: t.id, label: t.title, kind: 'block' as const, id: t.id, locked: false, task: t })),
              ];
              return (
                <button key={d} className="month-cell" data-day={d} data-out={d.slice(0, 7) !== base!.slice(0, 7) || undefined} data-today={d === today || undefined}
                  aria-label={`${showDate(d, { weekday: 'long', day: 'numeric', month: 'long' })}, ${list.length} items`} onClick={() => { setAnchor(d); setView('week'); }}>
                  <span className="m">{showDate(d, { day: 'numeric' })}</span>
                  {list.slice(0, 3).map((t) => (
                    <span key={t.key} className="mc-item" {...item(t.kind, t.id)} data-locked={t.locked || undefined} data-done={(t.task && !isOpen(t.task)) || undefined}
                      onPointerDown={(e) => { if (!t.locked) startDrag(e, { zone: '.month-cell', onDrop: (cell, up) => { if (cell) moveToDay(t.kind, t.id, cell.dataset.day as IsoDate, up.altKey); } }); }}>
                      {/* A mouse target only: the day is itself a button. X finishes the task, and Week and Agenda have real checkboxes. */}
                      {t.task && <span className="cal-check" aria-hidden onClick={(e) => { e.stopPropagation(); if (isOpen(t.task!)) void complete(t.task!); }}>{!isOpen(t.task) && <Check size={10} strokeWidth={3} />}</span>}
                      {t.label}</span>
                  ))}
                  {list.length > 3 && <span className="sub" style={{ fontSize: 11 }}>+{list.length - 3} more</span>}
                </button>
              );
            })}
          </section>
        )}

        {view === 'agenda' && (
          <section className="agenda" aria-label="Agenda">
            {Array.from({ length: 14 }, (_, i) => addDays(today, i)).map((d) => {
              const list = itemsOn(d).sort((a, b) => a.start - b.start);
              const all = allDay(d);
              return (
                <div key={d} className="ag-day">
                  <b>{i18day(d, today)}</b>
                  {!list.length && !all.length && !dayTasks(d).length && <span className="sub">Nothing planned</span>}
                  {all.map((e) => <button key={e.id} className="ag-row plain" {...item('event', e.id)} onClick={() => setSelected({ kind: 'event', id: e.id })}><span className="m sub">all day</span><i className="dot" style={{ background: e.sourceFile ? 'var(--yellow)' : 'var(--blue)' }} />{e.title}</button>)}
                  {dayTasks(d).map((t) => (
                    <div key={t.id} className="ag-row" {...item('block', t.id)} data-done={!isOpen(t) || undefined}>
                      <span className="m">{check(t)}</span><i className="dot" style={{ background: projectColor(t) }} /><button className="plain" onClick={() => setSelected({ kind: 'block', id: t.id })}>{t.title}</button><span className="sub">· task</span>
                    </div>
                  ))}
                  {list.map((it) => <button key={it.key} className="ag-row plain" {...item(it.kind, it.id)} onClick={() => setSelected({ kind: it.kind, id: it.id })}><span className="m sub">{clock(it.start)}</span><i className="dot" style={{ background: it.color }} />{it.title}{it.kind === 'block' && <span className="sub"> · task</span>}</button>)}
                </div>
              );
            })}
          </section>
        )}
      </div>
    ),
  };

  return (
    <div className="split">
      {!customizing && <Keys on={{
        Delete: onItem(deleteEvent, removeTask),
        r: onItem((e) => setSelected({ kind: 'event', id: e.id }), (t) => setSelected({ kind: 'block', id: t.id, rename: true })),
        x: onItem(() => undefined, (t) => { if (isOpen(t)) void complete(t); }),
        Escape: () => (quick || selected?.kind === 'new' ? closeNew() : setSelected(null)),
      }} />}
      <div className="split-main">
        <div className="sheets">
        <PageWidgets page="calendar" title="Calendar" parts={parts} head={(
          <>
        <header className="page-top cal-head">
          <div>
            <h1>Calendar</h1>
            <div className="sub">{[heading, subtitle, freeWeek > 0 && `${Math.floor(freeWeek / 60)} h free`].filter(Boolean).join(', ')}</div>
          </div>
          <div className="pills">
            <button className="btn g i" aria-label="Earlier" title="Earlier (K)" onClick={() => move(-1)}><ChevronLeft size={16} /></button>
            <button className="btn" title="Today (T)" onClick={() => setAnchor(null)}>Today</button>
            <button className="btn g i" aria-label="Later" title="Later (J)" onClick={() => move(1)}><ChevronRight size={16} /></button>
          </div>
          <div role="tablist" aria-label="Calendar views" className="pills"><TabPill />
            {(['week', 'month', 'agenda'] as View[]).map((v) => <button key={v} role="tab" aria-selected={view === v} className="pill" title={`${v[0]!.toUpperCase()}${v.slice(1)} (${v[0]!.toUpperCase()})`} onClick={() => setView(v)}>{v[0]!.toUpperCase() + v.slice(1)}</button>)}
          </div>
          <button className="btn" onClick={() => setSelected({ kind: 'calendars' })}>Calendars</button>
          <button className="btn g i" aria-label="Calendar settings" title="Calendar settings" onClick={() => setSelected({ kind: 'settings' })}><Settings2 size={16} /></button>
          <button className="btn p" title="New event (C)" onClick={() => { setQuick(null); setSelected({ kind: 'new', date: today >= range.from && today <= range.to ? today : range.from }); }}><Plus size={14} /> Event</button>
          <CustomizeLink />
        </header>
        {slipped.length > 0 && (
          <div className="slip" role="region" aria-label="Slipped blocks">
            <span style={{ flex: '1 1 260px' }}>{slipped.length === 1 ? `“${slipped[0]!.title}” was planned for ${clock(slipped[0]!.dueTime!)} and did not happen.` : `${slipped.length} planned blocks did not happen today.`} No harm done.</span>
            <button className="btn sm" onClick={() => void reflow()}>Find new times</button>
            <button className="btn g sm" onClick={backToList}>Back to list</button>
          </div>
        )}
          </>
        )} />
        </div>
      </div>

      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}

function i18day(d: IsoDate, today: IsoDate) {
  const label = showDate(d, { weekday: 'long', day: 'numeric', month: 'short' });
  return d === today ? `Today, ${label}` : d === addDays(today, 1) ? `Tomorrow, ${label}` : label;
}

