'use client';
import { useId, useRef, useState } from 'react';
import Link from 'next/link';
import { BedDouble } from 'lucide-react';
import { addDays, clock, formatDuration, minuteOfDay, NIGHT_MINUTES, nightMinute, nightOf, toTime } from '@lifeos/shared';
import { CardHead } from '@/components/CardHead';
import type { Home } from './Widgets';

const FULL = 8 * 60;
const STEP = 15;
const at = (min: number) => clock(toTime(minuteOfDay(Math.round(min))));
const pct = (min: number) => (Math.min(NIGHT_MINUTES, Math.max(0, min)) / NIGHT_MINUTES) * 100;
const place = (bed: number, wake: number) => ({ left: `${pct(bed)}%`, width: `${pct(wake) - pct(bed)}%` });

export function Sleep({ home }: { home: Home }) {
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
  const moon = useId();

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
  return (
    <section className="card widget tall" aria-labelledby="h-sleep">
      <CardHead id="h-sleep" icon={BedDouble} color="lavender" title="Sleep" note="7 nights"><Link href="/health">Health →</Link></CardHead>
      <div className="face-row">
        <svg className="moon" viewBox="0 0 62 62" aria-hidden>
          <defs><clipPath id={moon}><circle cx="31" cy="31" r="22" /></clipPath></defs>
          <circle cx="31" cy="31" r="22" fill="color-mix(in srgb, var(--yellow) 72%, #eff1f5)" />
          <g clipPath={`url(#${moon})`}><circle cx="24" cy="25" r="4" fill="var(--peach)" opacity=".3" /><circle cx="37" cy="38" r="5" fill="var(--peach)" opacity=".3" />
            <circle className="moon-shade" cx="31" cy="31" r="23" fill="var(--surface0)" style={{ transform: `translateX(${(saved || drag ? Math.min(1, slept / FULL) : 0) * -46}px)` }} /></g>
          <g fill="var(--lavender)">{[[4, 12, 2], [58, 8, 1.6], [60, 50, 2]].map(([x, y, r], i) => <circle key={x} className="moon-star" cx={x} cy={y} r={r} style={{ animationDelay: `${i * 0.9}s` }} />)}</g>
        </svg>
        <div>
          <b className="face-word">{saved || drag ? formatDuration(slept) : 'How long did you sleep?'}</b>
          <span className="sub">{!saved && !drag ? 'Drag the ends of the bar, or save it as it is.' : saved?.guess && !drag ? 'Drag the ends to when you slept. The times are a guess.' : `${at(bed)} to ${at(wake)}`}</span>
        </div>
      </div>
      <div className="night stay">
        {nights.map(({ d, night }) => (
          <div key={d} className="night-row">
            <span>{new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short' })}</span>
            <div className="night-lane">{night && <i role="img" aria-label={`${formatDuration(night.minutes)}${night.guess ? '' : `, ${at(night.bed)} to ${at(night.wake)}`}`} title={night.guess ? `${formatDuration(night.minutes)}, wake time not saved` : `${at(night.bed)} to ${at(night.wake)}`} data-guess={night.guess || undefined} style={place(night.bed, night.wake)} />}</div>
          </div>
        ))}
        <div className="night-row" data-last>
          <span>Now</span>
          <div className="night-lane" ref={lane}><i data-guess={(!drag && (!saved || saved.guess)) || undefined} style={place(bed, wake)} />{grip('bed', 'Fell asleep')}{grip('wake', 'Woke up')}</div>
        </div>
        <div className="night-hours" aria-hidden>{[23, 3, 7, 11].map((h) => <span key={h} className="m" style={{ left: `${pct(nightMinute(h * 60))}%` }}>{h}</span>)}</div>
      </div>
      <div className="night-foot">
        <span className="sub">{logged.length ? `Average ${formatDuration(Math.round(logged.reduce((a, b) => a + b, 0) / logged.length))} this week. ` : ''}The moon is full at 8 hours.</span>
        {!saved && home.health && <button className="btn sm" onClick={() => void save(start)}>Save 8 hours</button>}
      </div>
    </section>
  );
}
