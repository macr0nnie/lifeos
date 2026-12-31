'use client';
import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { Droplet, Settings2 } from 'lucide-react';
import { addDays, streak, weekday, type Habit } from '@lifeos/shared';
import { CardHead } from '@/components/CardHead';
import { Roll } from '@/components/Roll';
import { reduced, sparks } from '@/lib/motion';
import { historyOf } from './HabitGraph';
import { Tile } from './Tile';
import type { Home, Widget } from './Widgets';

const fmt = (n: number) => String(Math.round(n * 100) / 100);
const DROP = 'M12 2s8 9 8 16a8 8 0 0 1-16 0c0-7 8-16 8-16z';
const bottles = (n: number) => { const part = ['', '¼', '½', '¾'][(n % 1) * 4]; return part === undefined ? fmt(n) : `${Math.floor(n) || (part ? '' : 0)}${part}`; };

/** The habit counts in its own unit; anything but litres and millilitres is a number of bottles. */
const unitsOf = (habit: Habit, bottleMl: number) => {
  const perLitre = /^(l|lit(er|re)s?)$/i.test(habit.unit ?? '') ? 1 : /^ml$/i.test(habit.unit ?? '') ? 1000 : null;
  return {
    bottle: perLitre ? (bottleMl / 1000) * perLitre : 1,
    litres: (v: number) => fmt(perLitre ? v / perLitre : (v * bottleMl) / 1000),
    ofTarget: (v: number) => `${perLitre ? '' : `${bottles(v)} `}of ${fmt(habit.target)} ${habit.unit ?? 'bottles'}`,
  };
};

/** Follows `value` a quarter at a time, so every quarter gets its own drop. Going down happens at once. */
function usePour(value: number, bottle: number) {
  const [shown, setShown] = useState(value);
  const [drops, setDrops] = useState(0);
  useEffect(() => {
    if (shown === value) return;
    if (value < shown || reduced()) { const now = setTimeout(() => setShown(value)); return () => clearTimeout(now); }
    const step = Math.max(bottle / 4, (value - shown) / 8);
    const fall = setTimeout(() => setDrops((n) => n + 1), 180);
    const land = setTimeout(() => setShown(Math.min(value, shown + step)), 580);
    return () => { clearTimeout(fall); clearTimeout(land); };
  }, [value, shown, bottle]);
  return { shown, drops, open: shown < value };
}

// "Add" goes through the Habits endpoint, so streaks and XP come from Habits.
export function Water({ home, Body = Bottles }: { home: Home; Body?: typeof Bottles }) {
  const heading = useId();
  const habit = home.habits.find((h) => h.id === home.prefs.waterHabitId);
  const amounts = home.habits.filter((h) => h.kind === 'amount');
  const [settings, setSettings] = useState(false);
  const s = habit ? streak(habit, historyOf(home, habit), home.today) : null;
  return (
    <section className={`card widget${Body === Bottles ? ' body' : ''}`} aria-labelledby={heading}>
      <CardHead id={heading} icon={Droplet} color="sky" title="Water" note={s?.count ? `${s.count}-day streak` : ''}>
        <Link href={habit ? `/habits?open=${habit.id}` : '/habits'}>Habit →</Link>
        {habit && <button className="btn g sm icon" aria-label="Water settings" aria-expanded={settings} onClick={() => setSettings(!settings)}><Settings2 size={14} /></button>}
      </CardHead>
      {habit && settings && (
        <div className="water-settings">
          <label>Bottle size
            <input className="field m" type="number" min={100} max={3000} step={50} defaultValue={home.prefs.waterBottleMl}
              onBlur={(e) => { const n = Number(e.target.value); if (n >= 100 && n <= 3000 && n !== home.prefs.waterBottleMl) void home.setBottle(Math.round(n)); }} /> ml
          </label>
          <button className="btn g sm" onClick={() => void home.linkWater(null)}>Use another habit</button>
        </div>
      )}
      {habit ? <Body home={home} habit={habit} /> : (
        <>
          <div className="flask-row"><Flask level={0.35} drops={0} beat={0} /></div>
          <div className="water-link"><span className="sub">Link a water habit. Adding water ticks it, with its streak and XP.</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {amounts.map((h) => <button key={h.id} className="btn sm" onClick={() => void home.linkWater(h.id)}>Use {h.name}</button>)}
            <button className="btn p sm" onClick={() => void home.createWater()}>Create Water, 2 bottles a day</button>
          </div></div>
        </>
      )}
    </section>
  );
}

function useBottle(home: Home, habit: Habit) {
  const units = unitsOf(habit, home.prefs.waterBottleMl);
  const v = home.value(habit);
  const { shown, drops, open } = usePour(v, units.bottle);
  const box = useRef<HTMLDivElement>(null);
  const [was, setWas] = useState(shown);
  const [beat, setBeat] = useState(0);
  if (was !== shown) { setWas(shown); setBeat(beat + 1); }
  const add = (n: number) => {
    if (v < habit.target && v + n * units.bottle >= habit.target) setTimeout(() => sparks(box.current, 'var(--sky)', 26), 700);
    void home.setAmount(habit, v + n * units.bottle);
  };
  const full = shown / units.bottle;
  return { units, v, shown, add, box, flask: <Flask bottle={Math.max(1, Math.ceil(full))} level={full && (full % 1 || 1)} drops={drops} beat={beat} open={open} /> };
}

// Each day starts empty at local midnight; past days stay in the habit's history.
function Bottles({ home, habit }: { home: Home; habit: Habit }) {
  const { units, v, shown, add, box, flask } = useBottle(home, habit);
  const days = Array.from({ length: 7 }, (_, i) => addDays(home.today, i - 6));
  return (
    <>
      <div className="flask-row stay" ref={box}>
        <button className="flask-btn" aria-label="Pour a quarter bottle" onClick={() => add(0.25)}>
          {flask}
        </button>
        <div className="flask-side">
          <div role="meter" aria-label="Water today" aria-valuemin={0} aria-valuemax={habit.target} aria-valuenow={v}>
            <b className="big"><Roll value={v} text={units.litres(v)} /> L</b>
          </div>
          <span className="sub">{v >= habit.target ? 'All done for today!' : units.ofTarget(v)}</span>
        </div>
      </div>
      <div className="body-taps">
        <button className="btn" aria-label="Take back a quarter" disabled={!v} onClick={() => void home.setAmount(habit, v - 0.25 * units.bottle)}>−¼</button>
        <button className="btn" aria-label="Add a quarter bottle" onClick={() => add(0.25)}>¼</button>
        <button className="btn" aria-label="Add half a bottle" onClick={() => add(0.5)}>½</button>
        <button className="btn p" aria-label="Add a full bottle" onClick={() => add(1)}>Full</button>
      </div>
      <div className="body-week">{days.map((d) => <MiniDrop key={d} part={Math.min(1, (d === home.today ? shown : home.value(habit, d)) / habit.target)} label={d === home.today ? 'now' : 'MTWTFSS'[weekday(d)]!} />)}</div>
    </>
  );
}

function MiniDrop({ part, label }: { part: number; label: string }) {
  const clip = useId();
  return (
    <span>
      <svg viewBox="0 0 24 30" role="img" aria-label={`${Math.round(part * 100)}%`}><clipPath id={clip}><path d={DROP} /></clipPath><path d={DROP} fill="var(--surface1)" /><rect className="flask-fill" clipPath={`url(#${clip})`} width="24" height="30" y={27 - part * 25} fill="var(--sky)" /></svg>
      {label}
    </span>
  );
}

// The lid opens, a drop falls, and the water rises and sloshes. `beat` changes with every landing; a new `bottle` starts empty.
function Flask({ level, drops, beat, open = false, bottle = 1 }: { bottle?: number; level: number; drops: number; beat: number; open?: boolean }) {
  const clip = useId();
  const top = level ? 194 - level * 118 : 206;
  return (
    <svg className="flask" data-open={open || undefined} viewBox="0 -52 120 254" aria-hidden>
      <defs><clipPath id={clip}><path d="M43 40h34v8c0 9 20 10 20 30v104a12 12 0 0 1-12 12H35a12 12 0 0 1-12-12V78c0-20 20-21 20-30z" /></clipPath></defs>
      <path d="M40 37h40v11c0 7 21 10 21 30v106a14 14 0 0 1-14 14H33a14 14 0 0 1-14-14V78c0-20 21-23 21-30z" fill="color-mix(in srgb, var(--sky) 12%, var(--base))" stroke="var(--overlay0)" strokeWidth="2.5" />
      <g clipPath={`url(#${clip})`}>
        <g key={bottle} className="flask-level" style={{ transform: `translateY(${top}px)` }}>
          <g className="flask-slosh" data-beat={beat ? beat % 2 : undefined}>
            <path className="flask-back" d="M-60 0q20-9 40 0t40 0 40 0 40 0 40 0 40 0 40 0v190H-60z" fill="var(--sapphire)" opacity=".55" />
            <path className="flask-front" d="M-40 3q20-8 40 0t40 0 40 0 40 0 40 0 40 0v190H-40z" fill="var(--sky)" opacity=".8" />
          </g>
          {[[42, 110, 3], [66, 120, 2.2], [80, 104, 2.6]].map(([x, y, r], i) => <circle key={x} className="flask-bubble" cx={x} cy={y} r={r} fill="var(--base)" style={{ animationDelay: `${i * 1.1}s` }} />)}
        </g>
        {beat > 0 && <ellipse key={beat} className="flask-splash" cx="60" cy={top + 4} rx="26" ry="6" fill="none" stroke="var(--base)" strokeWidth="2.5" />}
      </g>
      <path d="M31 84v88" stroke="#eff1f5" strokeWidth="4" strokeLinecap="round" opacity=".45" />
      <path d="M89 165h8M89 135h8M89 105h8" stroke="var(--subtext1)" strokeWidth="2" strokeLinecap="round" opacity=".7" />
      {drops > 0 && <path key={drops} className="flask-drop" style={{ '--to': `${Math.min(178, top) - 20}px` } as React.CSSProperties} d="M60 8c0 0-9 12-9 18a9 9 0 0 0 18 0c0-6-9-18-9-18z" fill="var(--sky)" />}
      <g className="flask-lid"><path d="M46 20c0-19 28-19 28 0" fill="none" stroke="var(--overlay0)" strokeWidth="6" strokeLinecap="round" /><rect x="36" y="20" width="48" height="17" rx="5" fill="var(--sapphire)" /></g>
    </svg>
  );
}

function Round({ home, habit }: { home: Home; habit: Habit }) {
  const units = unitsOf(habit, home.prefs.waterBottleMl);
  const v = home.value(habit);
  return (
    <>
      <div className="glass" role="meter" aria-label="Water today" aria-valuemin={0} aria-valuemax={habit.target} aria-valuenow={v}>
        <i style={{ height: `${Math.min(1, v / habit.target) * 86}%` }}><svg className="glass-wave" aria-hidden viewBox="0 0 200 20" preserveAspectRatio="none"><path d="M0 10Q25 0 50 10T100 10T150 10T200 10V20H0Z" /></svg></i>
      </div>
      <span className="glass-pill"><Droplet size={13} aria-hidden /><b>{units.litres(v)} L</b><span className="sub">{v >= habit.target ? 'All done!' : units.ofTarget(v)}</span></span>
      <div className="body-taps">
        <button className="btn" aria-label="Take back a bottle" disabled={!v} onClick={() => void home.setAmount(habit, v - units.bottle)}>−1</button>
        <button className="btn p glass-add" onClick={() => void home.setAmount(habit, v + units.bottle)}>Add a full bottle</button>
      </div>
    </>
  );
}

const MOST_BLOCKS = 12;
function Blocks({ home, habit }: { home: Home; habit: Habit }) {
  const units = unitsOf(habit, home.prefs.waterBottleMl);
  const v = home.value(habit);
  const n = Math.min(MOST_BLOCKS, Math.ceil(habit.target / units.bottle));
  const each = habit.target / n;
  return (
    <>
      <div className="big-line" role="meter" aria-label="Water today" aria-valuemin={0} aria-valuemax={habit.target} aria-valuenow={v}><b>{units.litres(v)} L</b><span className="sub">{units.ofTarget(v)}</span></div>
      <div className="water-blocks" role="group" aria-label="Tap a block to fill it">
        {Array.from({ length: n }, (_, i) => {
          const part = Math.min(1, Math.max(0, v / each - i));
          return <button key={i} aria-pressed={part === 1} aria-label={`Up to ${units.litres((i + 1) * each)} L`} onClick={() => void home.setAmount(habit, (part === 1 ? i : i + 1) * each)}><i style={{ height: `${part * 100}%` }} /></button>;
        })}
      </div>
      <button className="btn water-more" onClick={() => void home.setAmount(habit, v + units.bottle)}>Add a bottle</button>
    </>
  );
}

function SmallWater({ home }: { home: Home }) {
  const habit = home.habits.find((h) => h.id === home.prefs.waterHabitId);
  return habit ? <WaterTile home={home} habit={habit} /> : <Tile name="Water" big="No habit yet" button="Set up" picture={<Flask level={0.35} drops={0} beat={0} />}><Water home={home} /></Tile>;
}

function WaterTile({ home, habit }: { home: Home; habit: Habit }) {
  const { units, v, add, flask } = useBottle(home, habit);
  return <Tile name="Water" big={`${units.litres(v)} L`} sub={v >= habit.target ? 'All done!' : units.ofTarget(v)} button="Add a bottle" act={() => add(1)} picture={flask}><Water home={home} /></Tile>;
}

export const water: Widget = { topic: 'Health', about: 'What you drank today, a quarter bottle at a time', styles: [
  { id: 'bottle', name: 'Bottle', View: Water },
  { id: 'round', name: 'Round glass', View: ({ home }) => <Water home={home} Body={Round} />, about: 'A round glass that fills with every bottle' },
  { id: 'blocks', name: 'Blocks', View: ({ home }) => <Water home={home} Body={Blocks} />, about: 'A block for each bottle; tap one to fill it' },
  { id: 'small', name: 'Small', View: SmallWater, about: 'One number and one button; tap it for the rest' },
] };
