'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { X } from 'lucide-react';
import { clock, clockHour, isOpen, toMinutes, toTime, type CalendarEvent, type Task } from '@lifeos/shared';
import { startDrag } from '@/lib/drag';
import { useCalendarSettings } from '@/lib/calendar-settings';
import { InlineTitle } from '@/components/InlineTitle';
import { Keys } from '@/components/Keys';
import { Sheet } from '@/components/Sheet';
import type { Home } from './Widgets';

const LANE = 52;
const PHONE_MINUTES = 80; // a block on a phone is at least this wide, so its name can be read
const snap = (m: number) => Math.round(m / 15) * 15;

interface Block { key: string; kind: 'event' | 'task' | 'draft'; id: string; title: string; start: number; end: number; color: string; locked: boolean }

// Overlapping blocks go on separate lanes, first free lane wins.
export function lanes<T extends { start: number; end: number; shownEnd?: number }>(blocks: T[]): (T & { lane: number })[] {
  const ends: number[] = [];
  return [...blocks].sort((a, b) => a.start - b.start).map((b) => {
    let lane = ends.findIndex((e) => e <= b.start);
    if (lane < 0) lane = ends.length;
    ends[lane] = b.shownEnd ?? b.end;
    return { ...b, lane };
  });
}

// Today's events and timed tasks on one line: drag to move, pull the right edge to change the length,
// click a title to rename it, click empty time to add an event there. The new event is only a draft until it has a name.
export function Plan({ home }: { home: Home }) {
  const { dayStart, dayEnd, eventMinutes } = useCalendarSettings().settings;
  const [stretch, setStretch] = useState<{ key: string; end: number } | null>(null);
  const [draft, setDraft] = useState<number | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  const [, tick] = useState(0);
  const scroll = useRef<HTMLDivElement>(null);
  // The sun and the dot follow the clock, and a narrow screen opens on the current hour.
  useEffect(() => {
    const box = scroll.current!;
    const sun = box.querySelector('.sky-sun')!.getBoundingClientRect();
    box.scrollLeft += sun.left - box.getBoundingClientRect().left - box.clientWidth / 2;
    const timer = setInterval(() => tick((n) => n + 1), 60_000);
    return () => clearInterval(timer);
  }, []);
  const today = home.today;
  const events: Block[] = (home.events ?? []).filter((e) => e.startTime && e.date === today).map((e: CalendarEvent) => ({
    key: `e${e.id}`, kind: 'event', id: e.id, title: e.title, start: toMinutes(e.startTime!),
    end: e.endDate && e.endDate !== e.date ? 24 * 60 : toMinutes(e.endTime!), color: e.sourceFile ? 'yellow' : 'blue', locked: !!e.sourceFile || (!!e.endDate && e.endDate !== e.date),
  }));
  const tasks: Block[] = home.tasks.filter((t: Task) => isOpen(t) && t.dueDate === today && t.dueTime).map((t) => ({
    key: `t${t.id}`, kind: 'task', id: t.id, title: t.title, start: toMinutes(t.dueTime!), end: toMinutes(t.dueTime!) + (t.estimateMinutes ?? 30),
    color: home.projects.find((p) => p.id === t.projectId)?.color ?? 'mauve', locked: false,
  }));
  // The line grows past the chosen hours to fit the day's earliest and latest block.
  const H0 = Math.min(dayStart, ...[...events, ...tasks].map((b) => Math.floor(b.start / 60)));
  const H1 = Math.min(24, Math.max(dayEnd, ...[...events, ...tasks].map((b) => Math.ceil(b.end / 60))));
  const SPAN = (H1 - H0) * 60;
  const pct = (m: number) => `${((Math.min(Math.max(m, H0 * 60), H1 * 60) - H0 * 60) / SPAN) * 100}%`;
  const drafts: Block[] = draft === null ? [] : [{ key: 'draft', kind: 'draft', id: 'draft', title: '', start: draft, end: draft + eventMinutes, color: 'blue', locked: true }];
  const placed = lanes([...events, ...tasks, ...drafts].map((b) => ({ ...b, shownEnd: home.phone ? Math.max(b.end, b.start + PHONE_MINUTES) : b.end })));
  const sheet = placed.find((b) => b.key === opened);
  const planned = events.length + tasks.length;
  const rows = Math.max(1, ...placed.map((b) => b.lane + 1));
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const minuteAt = (track: HTMLElement, x: number) => H0 * 60 + ((x - track.getBoundingClientRect().left) / track.getBoundingClientRect().width) * SPAN;

  const eventOf = (b: Block) => home.events!.find((e) => e.id === b.id)!;
  const taskOf = (b: Block) => home.tasks.find((t) => t.id === b.id)!;
  const move = (b: Block, start: number, end: number) => (b.kind === 'event' ? home.moveEvent(eventOf(b), start, end)
    : home.editTask(taskOf(b), { dueTime: toTime(Math.min(start, 24 * 60 - 15)), estimateMinutes: Math.max(15, end - start) }, 'Move'));
  const rename = (b: Block, title: string) => (b.kind === 'event' ? home.editEvent(eventOf(b), { title }) : home.editTask(taskOf(b), { title }));
  // A planned task only leaves the timeline; it stays on the to-do list.
  const remove = (b: Block) => (b.kind === 'event' ? home.removeEvent(eventOf(b)) : void home.editTask(taskOf(b), { dueTime: null }, 'Unplan'));
  const on = (act: (b: Block) => void) => (item: HTMLElement | null) => { const b = placed.find((x) => x.key === item?.dataset.item); if (b) act(b); };

  return (
    <section className="card widget day-sky" data-part={skyAt(now.getHours())} aria-labelledby="h-plan">
      {home.head}
      <Keys on={{
        c: () => setDraft(Math.min(Math.max(Math.ceil(nowMin / 15) * 15, H0 * 60), H1 * 60 - eventMinutes)),
        r: (item) => item?.querySelector<HTMLElement>('.inline-title')?.click(),
        x: on((b) => { if (b.kind === 'task') void home.complete(taskOf(b)); }),
        Delete: on(remove),
      }} />
      <div className={home.head ? 'w-head sr-only' : 'w-head'}>
        <h2 id="h-plan">Today&apos;s plan</h2>
        <span className="sub">{planned ? `${planned} planned` : 'click a time to add an event'}</span>
        <Link href="/calendar">Calendar →</Link>
      </div>
      <div className="plan-scroll" ref={scroll}>
        <div className="plan" style={{ '--hours': H1 - H0 } as React.CSSProperties}>
          <Sky part={Math.min(1, Math.max(0, (nowMin - H0 * 60) / SPAN))} day={nowMin >= 6 * 60 && nowMin < 18 * 60} />
          <div className="plan-hours" aria-hidden>{Array.from({ length: H1 - H0 }, (_, i) => <span key={i}>{clockHour(H0 + i)}</span>)}</div>
          <div className="plan-track" style={{ height: rows * LANE }} role="group" aria-label="Today's timeline"
            onClick={(e) => {
              if ((e.target as HTMLElement).closest('.plan-block')) return;
              setDraft(Math.min(snap(minuteAt(e.currentTarget, e.clientX)), H1 * 60 - eventMinutes));
            }}>
            {nowMin >= H0 * 60 && nowMin <= H1 * 60 && <i className="plan-now" style={{ left: pct(nowMin) }} />}
            {placed.map((b) => {
              if (b.kind === 'draft') {
                return (
                  <div key={`draft${b.start}`} className="plan-block" data-draft style={{ left: pct(b.start), top: b.lane * LANE + 4, '--c': 'var(--blue)' } as React.CSSProperties}>
                    <InlineTitle value="" label="New event name" placeholder="Name it, Esc to cancel" startEditing onSave={(title) => void home.addEvent(title, b.start, b.end)} onClose={() => setDraft(null)} />
                    <span className="m">{clock(b.start)}</span>
                  </div>
                );
              }
              const end = stretch?.key === b.key ? stretch.end : b.shownEnd;
              return (
                <div key={b.key} className="plan-block" data-item={b.locked ? undefined : b.key} data-locked={b.locked || undefined}
                  style={{ left: pct(b.start), width: `calc(${pct(end)} - ${pct(b.start)})`, top: b.lane * LANE + 4, '--c': `var(--${b.color})` } as React.CSSProperties}
                  aria-label={`${b.kind === 'task' ? 'Task' : 'Event'}: ${b.title}, ${clock(b.start)} to ${clock(Math.min(b.end, 24 * 60 - 1))}`}
                  onClickCapture={(e) => {
                    // A finger opens the block; a mouse still renames it where it is.
                    if (b.locked || !matchMedia('(hover: none)').matches || (e.target as HTMLElement).closest('input')) return;
                    e.stopPropagation();
                    setOpened(b.key);
                  }}
                  onPointerDown={(e) => {
                    if (b.locked) return;
                    const track = e.currentTarget.parentElement!;
                    const grab = minuteAt(track, e.clientX) - b.start;
                    startDrag(e, { zone: '.plan-track', onDrop: (t, up) => {
                      if (!t) return;
                      const start = Math.max(0, snap(minuteAt(track, up.clientX) - grab));
                      void move(b, start, start + (b.end - b.start));
                    } });
                  }}>
                  {b.locked ? <Link href={`/calendar?open=${b.id}&date=${today}`}>{b.title}</Link> : (
                    <InlineTitle value={b.title} label={`Rename ${b.title}`} onSave={(title) => void rename(b, title)} />
                  )}
                  <span className="m">{clock(b.start)}</span>
                  {!b.locked && (
                    <button className="item-x" aria-label={b.kind === 'event' ? `Delete ${b.title}` : `Take ${b.title} off the plan`} title={b.kind === 'event' ? 'Delete (Del)' : 'Take off the plan (Del)'}
                      onPointerDown={(e) => e.stopPropagation()} onClick={() => remove(b)}><X size={13} /></button>
                  )}
                  {!b.locked && (
                    <span className="plan-stretch" aria-hidden onPointerDown={(e) => {
                      e.stopPropagation();
                      const track = e.currentTarget.closest<HTMLElement>('.plan-track')!;
                      const endAt = (m: PointerEvent) => Math.max(b.start + 15, snap(minuteAt(track, m.clientX)));
                      startDrag(e, { zone: '.plan-track', follow: false,
                        onMove: (_t, m) => setStretch({ key: b.key, end: endAt(m) }),
                        onDrop: (_t, m) => { setStretch(null); void move(b, b.start, endAt(m)); } });
                    }} />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      {sheet && (
        <Sheet label={sheet.title} onClose={() => setOpened(null)}>
          <h2><InlineTitle value={sheet.title} label={`Rename ${sheet.title}`} onSave={(title) => void rename(sheet, title)} /></h2>
          <span className="sub">{clock(sheet.start)} to {clock(Math.min(sheet.end, 24 * 60 - 1))}</span>
          <div className="bottom-sheet-acts">
            <Link className="btn p" href={sheet.kind === 'event' ? `/calendar?open=${sheet.id}&date=${today}` : `/tasks?open=${sheet.id}`}>{sheet.kind === 'event' ? 'Open in Calendar' : 'Open in Tasks'}</Link>
            <button className="btn" onClick={() => { setOpened(null); remove(sheet); }}>{sheet.kind === 'event' ? 'Delete' : 'Take off the plan'}</button>
          </div>
        </Sheet>
      )}
    </section>
  );
}

const skyAt = (hour: number) => (hour < 6 || hour >= 20 ? 'night' : hour < 11 ? 'morning' : hour < 17 ? 'noon' : 'evening');

// The day as an arc over the hours, with the sun or the moon at the current time.
const height = (part: number) => 60 - 44 * Math.sin(Math.PI * part);
function Sky({ part, day }: { part: number; day: boolean }) {
  return (
    <div className="sky" aria-hidden>
      {Array.from({ length: 14 }, (_, i) => <i key={i} className="sky-star" style={{ left: `${(i * 37 + 4) % 100}%`, top: (i * 23) % 40, animationDelay: `${(i % 5) * 0.6}s` }} />)}
      <svg className="sky-arc" viewBox="0 0 100 64" preserveAspectRatio="none"><path d={Array.from({ length: 51 }, (_, i) => `${i ? 'L' : 'M'}${i * 2} ${height(i / 50).toFixed(2)}`).join('')} fill="none" stroke="var(--surface2)" strokeWidth="2" strokeDasharray="2 6" strokeLinecap="round" vectorEffect="non-scaling-stroke" /></svg>
      <svg className="sky-sun" viewBox="0 0 30 30" style={{ left: `clamp(16px, ${part * 100}%, calc(100% - 16px))`, top: Math.min(48, height(part)) }}>
        {day ? (
          <><g className="sky-rays" stroke="var(--yellow)" strokeWidth="2.4" strokeLinecap="round"><path d="M15 1v4M15 25v4M1 15h4M25 15h4M5 5l3 3M22 22l3 3M25 5l-3 3M8 22l-3 3" /></g><circle cx="15" cy="15" r="7" fill="var(--yellow)" /></>
        ) : <path d="M23 18a10 10 0 1 1-11-12 8 8 0 0 0 11 12z" fill="var(--lavender)" />}
      </svg>
    </div>
  );
}
