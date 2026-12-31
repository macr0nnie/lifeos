'use client';
import { useId } from 'react';
import Link from 'next/link';
import { CalendarClock } from 'lucide-react';
import { addDays, clock, isOpen, toMinutes, type IsoDate } from '@lifeos/shared';
import { CardHead } from '@/components/CardHead';
import type { Home, Widget } from './Widgets';

// Events and task blocks in the next 24 hours.
export function Upcoming({ home }: { home: Home }) {
  const heading = useId();
  const now = new Date();
  const at = (d: IsoDate, time: string) => (d === home.today ? 0 : 1440) + toMinutes(time);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const tomorrow = addDays(home.today, 1);
  const soon = (d: IsoDate | null, time: string | null, end: string | null, endDay = d) => !!d && !!time && (d === home.today || d === tomorrow) && at(endDay!, end ?? time) > nowMin && at(d, time) < nowMin + 1440;
  const items = [
    ...(home.events ?? []).filter((e) => soon(e.date, e.startTime, e.endTime, e.endDate ?? e.date)).map((e) => ({ key: e.id, title: e.title, date: e.date, time: e.startTime!, task: false })),
    ...home.tasks.filter((t) => isOpen(t) && soon(t.dueDate, t.dueTime, null)).map((t) => ({ key: t.id, title: t.title, date: t.dueDate!, time: t.dueTime!, task: true })),
  ].sort((a, b) => at(a.date, a.time) - at(b.date, b.time)).slice(0, 5);
  return (
    <section className="card widget" aria-labelledby={heading}>
      <CardHead id={heading} icon={CalendarClock} color="blue" title="Upcoming" note="next 24 hours"><Link href="/calendar">Calendar →</Link></CardHead>
      {items.map((i) => (
        <Link key={i.key} className="w-row" href={i.task ? `/tasks?open=${i.key}` : `/calendar?open=${i.key}&date=${i.date}`}>
          <span className="meta" style={{ width: 100 }}>{i.date === home.today ? clock(i.time) : `tmrw ${clock(i.time)}`}</span>
          <span className="w-title">{i.title}</span>
          {i.task && <span className="sub w-extra">task</span>}
        </Link>
      ))}
      {home.events && !items.length && <div className="empty">Nothing scheduled. <Link href="/calendar">Open Calendar</Link></div>}
    </section>
  );
}

export const upcoming: Widget = { topic: 'Today', about: 'Events and tasks in the next 24 hours', styles: [{ id: 'list', name: 'List', View: Upcoming }] };
