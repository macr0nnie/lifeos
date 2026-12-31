'use client';
import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { Cake, GraduationCap, Hourglass, Plane, Rocket, Sparkles } from 'lucide-react';
import { daysUntil, type IsoDate } from '@lifeos/shared';
import { CardHead } from '@/components/CardHead';
import { reduced } from '@/lib/motion';
import type { Home, Widget } from './Widgets';

const ICONS = [
  { words: /trip|flight|fly|travel|holiday|vacation|airport/i, icon: Plane }, { words: /school|class|exam|college|graduat|application|semester/i, icon: GraduationCap },
  { words: /birthday|party|wedding|anniversary/i, icon: Cake }, { words: /launch|release|ship|publish|deadline/i, icon: Rocket },
];
const COLORS = ['yellow', 'red', 'blue', 'green', 'mauve'];
const long = (d: IsoDate) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
const short = (d: IsoDate) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

export const countingDown = (home: Home) => (home.events ?? []).filter((e) => e.showCountdown && (e.endDate ?? e.date) >= home.today).sort((a, b) => a.date.localeCompare(b.date));

/** The icon flies along the arc once it is in view, and lands closer to the end the nearer the day is. */
function Arc({ days, color, icon: Icon }: { days: number; color: string; icon: typeof Plane }) {
  const box = useRef<HTMLSpanElement>(null);
  const [part, setPart] = useState(0);
  const end = Math.max(0.04, Math.min(0.94, 1 - days / 60));
  useEffect(() => {
    let frame = 0;
    const seen = new IntersectionObserver(([entry]) => {
      if (!entry!.isIntersecting) return;
      seen.disconnect();
      const start = performance.now();
      frame = requestAnimationFrame(function fly(now) {
        const k = reduced() ? 1 : Math.min(1, Math.max(0, now - start) / 1600);
        setPart(end * (1 - (1 - k) ** 3));
        if (k < 1) frame = requestAnimationFrame(fly);
      });
    });
    seen.observe(box.current!);
    return () => { seen.disconnect(); cancelAnimationFrame(frame); };
  }, [end]);
  return (
    <span ref={box} className="arc" aria-hidden style={{ '--c': `var(--${color})` } as React.CSSProperties}>
      <svg viewBox="0 0 300 32" preserveAspectRatio="none"><path d="M0 28Q150 -10 300 28" fill="none" stroke="var(--surface2)" strokeWidth="2.5" strokeDasharray="1 7" strokeLinecap="round" vectorEffect="non-scaling-stroke" /></svg>
      <Icon size={20} style={{ left: `${part * 100}%`, top: 28 - 76 * part * (1 - part), rotate: Icon === Plane ? `${45 + (part - 0.5) * 24}deg` : undefined }} />
    </span>
  );
}

const iconFor = (title: string) => ICONS.find((x) => x.words.test(title))?.icon ?? Sparkles;

/** The next trip under the to-dos, or the next countdown when there is no trip. */
export function NextTrip({ home }: { home: Home }) {
  const list = countingDown(home);
  const event = list.find((e) => iconFor(e.title) === Plane) ?? list[0];
  if (!event) return null;
  const n = daysUntil(home.today, event.date);
  return (
    <Link className="w-foot trip" href={`/calendar?open=${event.id}&date=${event.date}`}>
      <span><b>{n > 1 ? `${n} days to ${event.title}` : `${event.title} ${n === 1 ? 'is tomorrow' : 'is happening now'}`}</b><span className="sub">{long(event.date)}</span></span>
      <Arc days={n} color="pink" icon={iconFor(event.title)} />
    </Link>
  );
}

export function Countdowns({ home, plain = false }: { home: Home; plain?: boolean }) {
  const heading = useId();
  const year = Number(home.today.slice(0, 4)) + 1;
  const newYear = { id: 'new-year', title: `${year} begins`, date: `${year}-01-01`, href: '/reset' };
  const list = [...countingDown(home).map((e) => ({ ...e, href: `/calendar?open=${e.id}&date=${e.date}` })), newYear].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 4);
  const next = list[0] && daysUntil(home.today, list[0].date);
  return (
    <section className="card widget" aria-labelledby={heading}>
      <CardHead id={heading} icon={Hourglass} color="yellow" title="Countdowns" note={next === undefined ? '' : next <= 0 ? 'happening now' : next === 1 ? 'next is tomorrow' : `next in ${next} days`}><Link href="/calendar">Calendar →</Link></CardHead>
      <div className="countdowns" data-plain={plain || undefined}>
        {list.map((e, i) => {
          const n = Math.max(0, daysUntil(home.today, e.date));
          return (
            <Link key={e.id} href={e.href} style={{ '--c': `var(--${COLORS[i]})` } as React.CSSProperties}>
              <span className="count">{n}<small>{n === 1 ? 'day' : 'days'}</small></span>
              <span className="count-title"><b className="cut">{e.title}</b><span className="sub">{short(e.date)}</span></span>
              {!plain && <Arc days={n} color={COLORS[i]!} icon={iconFor(e.title)} />}
            </Link>
          );
        })}
      </div>
      {home.events && list.length === 1 && <div className="empty">Tick “Count down to it on Home” on any event to see it here. <Link href="/calendar">Calendar</Link></div>}
    </section>
  );
}

export const countdowns: Widget = { topic: 'Today', about: 'Days left until the events you count down to', styles: [
  { id: 'arcs', name: 'Arcs', View: Countdowns },
  { id: 'list', name: 'List', View: ({ home }) => <Countdowns home={home} plain />, about: 'Only the days, the event and the date' },
] };
