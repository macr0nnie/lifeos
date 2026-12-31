'use client';
import { useId, useRef, useState } from 'react';
import Link from 'next/link';
import { BedDouble } from 'lucide-react';
import { addDays, clock, formatDuration, minuteOfDay, NIGHT_MINUTES, nightMinute, nightOf, toTime, weekday } from '@lifeos/shared';
import { CardHead } from '@/components/CardHead';
import { Tile } from './Tile';
import type { Home, Widget } from './Widgets';
import { Recovery } from './widgets/HealthGoals';

const FULL = 8 * 60;
const STEP = 15;
const at = (min: number) => clock(toTime(minuteOfDay(Math.round(min))));
const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long' });
const pct = (min: number) => (Math.min(NIGHT_MINUTES, Math.max(0, min)) / NIGHT_MINUTES) * 100;
const place = (bed: number, wake: number) => ({ left: `${pct(bed)}%`, width: `${pct(wake) - pct(bed)}%` });

/** `look` only changes the picture; the bar below it always sets last night. */
export function Sleep({ home, look = 'moon' }: { home: Home; look?: 'moon' | 'nights' | 'bars' }) {
  const heading = useId();
  const metrics = home.health?.metrics ?? [];
  const nights = Array.from({ length: 6 }, (_, i) => addDays(home.today, i - 6)).map((d) => ({ d, night: nightOf(metrics, d) }));
  const saved = nightOf(metrics, home.today);
  // Until something is logged, the bar offers a full night to adjust.
  const start = saved ?? { bed: nightMinute(23 * 60), wake: nightMinute(7 * 60) };
  const [drag, setDrag] = useState<{ bed: number; wake: number } | null>(null);
  const { bed, wake } = drag ?? start;
  const slept = wake - bed;
  const logged = [...nights.map((n) => n.night?.minutes ?? 0), saved ? slept : 0].filter(Boolean);
  const lane = useRef<HTMLDivElement>(null);

  const save = (n: { bed: number; wake: number }) => home.setNight(minuteOfDay(n.wake), n.wake - n.bed);
  const moved = (end: 'bed' | 'wake', to: number) => {
    const min = Math.round(to / STEP) * STEP;
    return end === 'bed' ? { bed: Math.max(0, Math.min(wake - STEP, min)), wake } : { bed, wake: Math.min(NIGHT_MINUTES, Math.max(bed + STEP, min)) };
  };
  const grip = (end: 'bed' | 'wake', label: string) => (
    <button className="night-grip" role="slider" aria-label={label} aria-valuemin={0} aria-valuemax={NIGHT_MINUTES} aria-valuenow={end === 'bed' ? bed : wake} aria-valuetext={at(end === 'bed' ? bed : wake)} disabled={!home.health}
      style={{ left: `${pct(end === 'bed' ? bed : wake)}%` }}
      onKeyDown={(e) => {
        const by = { ArrowLeft: -STEP, ArrowDown: -STEP, ArrowRight: STEP, ArrowUp: STEP }[e.key];
        if (!by) return;
        e.preventDefault();
        void save(moved(end, (end === 'bed' ? bed : wake) + by));
      }}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setDrag({ bed, wake }); }}
      onPointerMove={(e) => {
        if (!drag) return;
        const r = lane.current!.getBoundingClientRect();
        setDrag(moved(end, ((e.clientX - r.left) / r.width) * NIGHT_MINUTES));
      }}
      onPointerUp={() => {
        if (!drag) return;
        if (drag.bed === start.bed && drag.wake === start.wake) return setDrag(null);
        // The bar stays where you let go until the save is back.
        void save(drag).finally(() => setDrag(null));
      }}
      onPointerCancel={() => setDrag(null)} />
  );
  const average = logged.length ? Math.round(logged.reduce((a, b) => a + b, 0) / logged.length) : 0;
  const week = [...nights.map(({ d, night }) => ({ d, minutes: night?.minutes ?? 0 })), { d: home.today, minutes: saved || drag ? slept : 0 }];
  return (
    <section className={`card widget ${look === 'moon' ? 'body' : 'sleep-week'}`} aria-labelledby={heading}>
      <CardHead id={heading} icon={BedDouble} color="lavender" title="Sleep" note={average ? `average ${formatDuration(average)}` : ''}><Link href="/health">Health →</Link></CardHead>
      <div className="sleep-now">
        {look !== 'bars' && <Moon part={saved || drag ? slept / FULL : 0} stars />}
        <div>
          <b className={saved || drag ? 'big' : 'face-word'}>{saved || drag ? formatDuration(slept) : 'How long did you sleep?'}</b>
          <span className="sub">{!saved && !drag ? 'Drag the ends of the bar, or save it as it is.' : saved?.guess && !drag ? 'Drag the ends to when you slept. The times are a guess.' : `${at(bed)} to ${at(wake)}`}</span>
          {!saved && home.health && <button className="btn sm" onClick={() => void save(start)}>Save 8 hours</button>}
        </div>
      </div>
      {look === 'nights' && (
        <div className="night-rows">
          {nights.map(({ d, night }) => (
            <div key={d}><span aria-hidden>{'MTWTFSS'[weekday(d)]}</span><div>{night && <i role="img" aria-label={`${day(d)}: ${formatDuration(night.minutes)}`} title={night.guess ? formatDuration(night.minutes) : `${at(night.bed)} to ${at(night.wake)}`} data-guess={night.guess || undefined} style={place(night.bed, night.wake)} />}</div></div>
          ))}
        </div>
      )}
      {look === 'bars' && (
        <div className="hs-bars" role="img" aria-label={`Sleep, last 7 nights: ${week.map((n) => (n.minutes ? formatDuration(n.minutes) : 'none')).join(', ')}`}>
          {week.map(({ d, minutes }) => <span key={d} data-today={d === home.today || undefined} title={minutes ? formatDuration(minutes) : 'not logged'} style={{ '--c': 'var(--lavender)' } as React.CSSProperties}><u><i style={{ height: `${Math.min(100, (minutes / 600) * 100)}%` }} /></u>{'MTWTFSS'[weekday(d)]}</span>)}
        </div>
      )}
      <div className="night">
        <div className="night-lane" ref={lane}><i data-guess={(!drag && (!saved || saved.guess)) || undefined} style={place(bed, wake)} />{grip('bed', 'Fell asleep')}{grip('wake', 'Woke up')}</div>
        {[23, 3, 7, 11].map((h) => <span key={h} className="m" aria-hidden style={{ left: `calc(22px + (100% - 44px) * ${pct(nightMinute(h * 60)) / 100})` }}>{h}</span>)}
      </div>
      {look === 'moon' && (
        <div className="body-week">
          {week.map(({ d, minutes }) => (
            <span key={d} title={minutes ? formatDuration(minutes) : 'not logged'}>{minutes ? <Moon part={minutes / FULL} /> : <i className="none" />}{d === home.today ? 'now' : 'MTWTFSS'[weekday(d)]}</span>
          ))}
        </div>
      )}
    </section>
  );
}

/** Full at eight hours. */
function Moon({ part, stars = false }: { part: number; stars?: boolean }) {
  const clip = useId();
  return (
    <svg className={stars ? 'moon' : undefined} viewBox={stars ? '0 0 62 62' : '8 8 46 46'} aria-hidden>
      <defs><clipPath id={clip}><circle cx="31" cy="31" r="22" /></clipPath></defs>
      <circle cx="31" cy="31" r="22" fill="color-mix(in srgb, var(--yellow) 72%, #eff1f5)" />
      <g clipPath={`url(#${clip})`}><circle cx="24" cy="25" r="4" fill="var(--peach)" opacity=".3" /><circle cx="37" cy="38" r="5" fill="var(--peach)" opacity=".3" />
        <circle className="moon-shade" cx="31" cy="31" r="23" fill="var(--surface0)" style={{ transform: `translateX(${Math.min(1, part) * -46}px)` }} /></g>
      {stars && <g fill="var(--lavender)">{[[4, 12, 2], [58, 8, 1.6], [60, 50, 2]].map(([x, y, r], i) => <circle key={x} className="moon-star" cx={x} cy={y} r={r} style={{ animationDelay: `${i * 0.9}s` }} />)}</g>}
    </svg>
  );
}

function SmallSleep({ home }: { home: Home }) {
  const saved = nightOf(home.health?.metrics ?? [], home.today);
  return (
    <Tile name="Sleep" big={saved ? formatDuration(saved.minutes) : 'Not logged'} sub="last night" button={saved ? 'Change' : 'Log sleep'} disabled={!home.health}
      picture={<Moon part={saved ? saved.minutes / FULL : 0} stars />}><Sleep home={home} /></Tile>
  );
}

export const sleep: Widget = { topic: 'Sleep', about: 'How long you slept; drag the ends to change it', styles: [
  { id: 'moon', name: 'Moon', View: Sleep },
  { id: 'nights', name: 'Nights', View: ({ home }) => <Sleep home={home} look="nights" />, about: 'When you slept, night under night' },
  { id: 'bars', name: 'Bars', View: ({ home }) => <Sleep home={home} look="bars" />, about: 'A bar for each of the last seven nights' },
  { id: 'recovery', name: 'Recovery', View: Recovery, about: 'Stages, seven nights, heart rate and variability' },
  { id: 'small', name: 'Small', View: SmallSleep, about: 'One number and one button; tap it for the rest' },
] };
