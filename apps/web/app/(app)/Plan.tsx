'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Clock } from 'lucide-react';
import { isOpen, toMinutes, toTime, type CalendarEvent, type Task } from '@lifeos/shared';
import { startDrag } from '@/lib/drag';
import { InlineTitle } from '@/components/InlineTitle';
import type { Home } from './Widgets';

const H0 = 8;
const H1 = 23;
const SPAN = (H1 - H0) * 60;
const LANE = 52;
const snap = (m: number) => Math.round(m / 15) * 15;
const pct = (m: number) => `${((Math.min(Math.max(m, H0 * 60), H1 * 60) - H0 * 60) / SPAN) * 100}%`;

interface Block { key: string; kind: 'event' | 'task'; id: string; title: string; start: number; end: number; color: string; locked: boolean }

// Overlapping blocks go on separate lanes, first free lane wins.
export function lanes<T extends { start: number; end: number }>(blocks: T[]): (T & { lane: number })[] {
  const ends: number[] = [];
  return [...blocks].sort((a, b) => a.start - b.start).map((b) => {
    let lane = ends.findIndex((e) => e <= b.start);
    if (lane < 0) lane = ends.length;
    ends[lane] = b.end;
    return { ...b, lane };
  });
}

// Today's events and timed tasks on one line: drag to move, pull the right edge to change the length,
// click a title to rename it, click empty time to add an event there.
export function Plan({ home }: { home: Home }) {
  const [stretch, setStretch] = useState<{ key: string; end: number } | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const today = home.today;
  const events: Block[] = (home.events ?? []).filter((e) => e.startTime && e.date === today).map((e: CalendarEvent) => ({
    key: `e${e.id}`, kind: 'event', id: e.id, title: e.title, start: toMinutes(e.startTime!),
    end: e.endDate && e.endDate !== e.date ? 24 * 60 : toMinutes(e.endTime!), color: e.sourceFile ? 'yellow' : 'blue', locked: !!e.sourceFile || (!!e.endDate && e.endDate !== e.date),
  }));
  const tasks: Block[] = home.tasks.filter((t: Task) => isOpen(t) && t.dueDate === today && t.dueTime).map((t) => ({
    key: `t${t.id}`, kind: 'task', id: t.id, title: t.title, start: toMinutes(t.dueTime!), end: toMinutes(t.dueTime!) + (t.estimateMinutes ?? 30),
    color: home.projects.find((p) => p.id === t.projectId)?.color ?? 'mauve', locked: false,
  }));
  const placed = lanes([...events, ...tasks]);
  const rows = Math.max(1, ...placed.map((b) => b.lane + 1));
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const minuteAt = (track: HTMLElement, x: number) => H0 * 60 + ((x - track.getBoundingClientRect().left) / track.getBoundingClientRect().width) * SPAN;

  const move = (b: Block, start: number, end: number) => (b.kind === 'event' ? home.moveEvent(b.id, start, end) : home.moveTask(b.id, start, end - start));

  return (
    <section className="card widget" aria-labelledby="h-plan">
      <div className="w-head">
        <span className="w-icon" aria-hidden style={{ color: 'var(--lavender)', background: 'color-mix(in srgb, var(--lavender) 16%, var(--base))' }}><Clock size={15} /></span>
        <h2 id="h-plan">Today&apos;s plan</h2>
        <span className="sub">{placed.length ? `${placed.length} planned` : 'click a time to add an event'}</span>
        <Link href="/calendar">Calendar →</Link>
      </div>
      <div className="plan-scroll">
        <div className="plan">
          <div className="plan-hours" aria-hidden>{Array.from({ length: H1 - H0 }, (_, i) => <span key={i}>{String(H0 + i).padStart(2, '0')}</span>)}</div>
          <div className="plan-track" style={{ height: rows * LANE }} role="group" aria-label="Today's timeline"
            onClick={(e) => {
              if ((e.target as HTMLElement).closest('.plan-block')) return;
              const start = Math.min(snap(minuteAt(e.currentTarget, e.clientX)), H1 * 60 - 60);
              void home.addEvent(start).then((id) => id && setFresh(id));
            }}>
            {nowMin >= H0 * 60 && nowMin <= H1 * 60 && <i className="plan-now" style={{ left: pct(nowMin) }} />}
            {placed.map((b) => {
              const end = stretch?.key === b.key ? stretch.end : b.end;
              return (
                <div key={b.key} className="plan-block" data-locked={b.locked || undefined}
                  style={{ left: pct(b.start), width: `calc(${pct(end)} - ${pct(b.start)})`, top: b.lane * LANE + 4, '--c': `var(--${b.color})` } as React.CSSProperties}
                  aria-label={`${b.kind === 'task' ? 'Task' : 'Event'}: ${b.title}, ${toTime(b.start)} to ${toTime(Math.min(b.end, 24 * 60 - 1))}`}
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
                  {b.locked ? <b>{b.title}</b> : (
                    <InlineTitle value={b.title} label={`Rename ${b.title}`} startEditing={fresh === b.id}
                      onSave={(title) => { setFresh(null); void (b.kind === 'event' ? home.renameEvent(b.id, title) : home.rename(home.tasks.find((t) => t.id === b.id)!, title)); }} />
                  )}
                  <span className="m">{toTime(b.start)}</span>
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
    </section>
  );
}
