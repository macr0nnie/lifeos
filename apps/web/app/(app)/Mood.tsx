'use client';
import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { Smile } from 'lucide-react';
import { addDays, weekday } from '@lifeos/shared';
import { CardHead } from '@/components/CardHead';
import { reduced } from '@/lib/motion';
import { Tile } from './Tile';
import type { Home, Widget } from './Widgets';
import { MoodLines } from './widgets/HealthGoals';

// Energy goes up the rows, pleasantness along the columns; both run from 1 to 5.
const WORDS = [
  ['Drained', 'Low', 'Flat', 'Steady', 'Content'], ['Tired', 'Meh', 'Okay', 'Calm', 'Good'], ['Uneasy', 'Off', 'Neutral', 'Fine', 'Bright'],
  ['Stressed', 'Restless', 'Alert', 'Keen', 'Motivated'], ['Anxious', 'Tense', 'Buzzing', 'Energised', 'Fired up'],
];
const word = (energy: number, pleasant: number) => WORDS[Math.round(energy) - 1]![Math.round(pleasant) - 1]!;
const tone = (energy: number, pleasant: number) => (pleasant >= 4 && energy >= 4 ? 'green' : pleasant >= 4 ? 'sky' : energy >= 4 ? 'yellow' : 'lavender');

export function Mood({ home }: { home: Home }) {
  const heading = useId();
  const today = (home.health?.moods ?? []).filter((m) => m.date === home.today);
  const last = today.at(-1);
  return (
    <section className="card widget body" aria-labelledby={heading}>
      <CardHead id={heading} icon={Smile} color="pink" title="Mood" note={today.length ? `${today.length} check-in${today.length > 1 ? 's' : ''} today` : ''}><Link href="/health">Health →</Link></CardHead>
      <div className="mood-now">
        <div className="mood-pad" role="group" aria-label="How do you feel? Energy goes up, pleasant goes right">
          {[5, 4, 3, 2, 1].flatMap((e) => [1, 2, 3, 4, 5].map((p) => (
            <button key={`${e}${p}`} aria-label={`${word(e, p)}: energy ${e}, pleasant ${p}`} title={word(e, p)} aria-pressed={last?.energy === e && last.pleasant === p} disabled={!home.health}
              style={{ '--c': `var(--${tone(e, p)})`, '--m': `${22 + (Math.abs(e - 3) + Math.abs(p - 3)) * 9}%` } as React.CSSProperties} onClick={() => void home.addMood(e, p)} />
          )))}
        </div>
        <div>
          <Face energy={last?.energy ?? 3} pleasant={last?.pleasant ?? 3} color={last ? tone(last.energy, last.pleasant) : 'overlay1'} />
          <b className="face-word" aria-live="polite">{last ? word(last.energy, last.pleasant) : 'How do you feel?'}</b>
          <span className="sub">Up is more energy, right is happier</span>
        </div>
      </div>
      <div className="mood-logs">
        {today.slice(-2).map((m) => <span key={m.id} title={word(m.energy, m.pleasant)}><FaceShape energy={m.energy} pleasant={m.pleasant} color={tone(m.energy, m.pleasant)} />{new Date(m.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</span>)}
        {!today.length && <span>No check-in yet today</span>}
      </div>
      <MoodWeek home={home} />
    </section>
  );
}

function MoodWeek({ home }: { home: Home }) {
  const week = Array.from({ length: 7 }, (_, i) => addDays(home.today, i - 6)).map((d) => {
    const all = (home.health?.moods ?? []).filter((m) => m.date === d);
    const avg = (k: 'energy' | 'pleasant') => all.reduce((sum, m) => sum + m[k], 0) / all.length;
    return { d, mood: all.length ? { energy: avg('energy'), pleasant: avg('pleasant') } : null };
  });
  return (
    <div className="body-week" aria-hidden>
      {week.map(({ d, mood }) => <span key={d}>{mood ? <FaceShape energy={mood.energy} pleasant={mood.pleasant} color={tone(mood.energy, mood.pleasant)} /> : <i className="none" />}{d === home.today ? 'now' : 'MTWTFSS'[weekday(d)]}</span>)}
    </div>
  );
}

const FACES = ['red', 'peach', 'yellow', 'green', 'teal'];
/** Only how pleasant it is: the energy of these check-ins is always 3, the middle. */
function Faces({ home }: { home: Home }) {
  const heading = useId();
  const last = (home.health?.moods ?? []).filter((m) => m.date === home.today).at(-1);
  return (
    <section className="card widget" aria-labelledby={heading}>
      <CardHead id={heading} icon={Smile} color="pink" title="Mood" note={last ? word(last.energy, last.pleasant) : 'How are you?'}><Link href="/health">Health →</Link></CardHead>
      <div className="mood-faces" role="group" aria-label="How are you?">
        {FACES.map((color, i) => (
          <button key={color} aria-label={word(3, i + 1)} title={word(3, i + 1)} aria-pressed={last?.pleasant === i + 1} disabled={!home.health} onClick={() => void home.addMood(3, i + 1)}><FaceShape energy={3} pleasant={i + 1} color={color} /></button>
        ))}
      </div>
      <MoodWeek home={home} />
    </section>
  );
}

// The face moves from the last feeling to the new one, a little past it and back.
function Face({ energy, pleasant, color }: { energy: number; pleasant: number; color: string }) {
  const [[e, p], setAt] = useState([energy - 1, pleasant - 1]);
  const at = useRef([energy - 1, pleasant - 1]);
  useEffect(() => {
    const from = at.current, to = [energy - 1, pleasant - 1], start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const k = reduced() ? 1 : Math.min(1, Math.max(0, now - start) / 380);
      const eased = 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2;
      at.current = from.map((v, i) => v + (to[i]! - v) * eased);
      setAt(at.current as [number, number]);
      if (k < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [energy, pleasant]);
  return <FaceShape className="face" energy={e! + 1} pleasant={p! + 1} color={color} />;
}

function FaceShape({ energy, pleasant, color, className }: { energy: number; pleasant: number; color: string; className?: string }) {
  const [e, p] = [energy - 1, pleasant - 1];
  const up = (p - 2) * 7, brow = e > 2 && p < 2.5 ? (2.5 - p) * 3 : 0, lid = 34 - e * 1.5, eye = Math.max(1, 2 + e * 1.3);
  return (
    <svg className={className} viewBox="0 0 100 100" aria-hidden>
      <circle className="face-skin" cx="50" cy="50" r="46" fill={`color-mix(in srgb, var(--${color}) 72%, #eff1f5)`} />
      <g fill="none" stroke="#4c4f69" strokeWidth="4" strokeLinecap="round">
        <path d={`M${34 - e * 0.8} ${63 - up / 3}Q50 ${63 + up * 1.35} ${66 + e * 0.8} ${63 - up / 3}`} />
        <path d={`M27 ${lid - brow}L39 ${lid + brow}M73 ${lid - brow}L61 ${lid + brow}`} strokeWidth="3" />
      </g>
      <g fill="#4c4f69"><ellipse cx="34" cy="45" rx="4.2" ry={eye} /><ellipse cx="66" cy="45" rx="4.2" ry={eye} /></g>
      <g fill="#d20f39" opacity={Math.max(0, p - 1.5) * 0.11}><circle cx="23" cy="57" r="7" /><circle cx="77" cy="57" r="7" /></g>
    </svg>
  );
}

function SmallMood({ home }: { home: Home }) {
  const last = (home.health?.moods ?? []).filter((m) => m.date === home.today).at(-1);
  return (
    <Tile name="Mood" big={last ? word(last.energy, last.pleasant) : 'Not yet today'} button="How do you feel?" disabled={!home.health}
      picture={<Face energy={last?.energy ?? 3} pleasant={last?.pleasant ?? 3} color={last ? tone(last.energy, last.pleasant) : 'overlay1'} />}><Mood home={home} /></Tile>
  );
}

export const mood: Widget = { topic: 'Health', about: 'Check in with one tap, and see your week', styles: [
  { id: 'grid', name: 'Grid', View: Mood },
  { id: 'faces', name: 'Faces', View: Faces, about: 'Five faces, one tap; energy counts as medium' },
  { id: 'trend', name: 'Trend', View: MoodLines, about: 'Energy and pleasantness as lines over the week' },
  { id: 'small', name: 'Small', View: SmallMood, about: 'One number and one button; tap it for the rest' },
] };
