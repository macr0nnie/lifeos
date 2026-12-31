'use client';
import Link from 'next/link';
import { Dumbbell } from 'lucide-react';
import { addDays, fourWeeks, QUICK_LOG, TRAINING_GOALS, weekday } from '@lifeos/shared';
import { CardHead } from '@/components/CardHead';
import { useAppSettings } from '@/lib/app-settings';
import { sparks } from '@/lib/motion';
import { Ring } from './Ring';
import { Tile } from './Tile';
import type { Home } from './Widgets';

/** A ring for each weekly goal, one button for each thing you did today (tap again to take it back), and the last seven days. */
export function TrainingRings({ home }: { home: Home }) {
  const { app } = useAppSettings();
  const goals = TRAINING_GOALS.map((g) => (g.name === 'Gym' ? { ...g, goal: app.gymDays } : g)).filter((g) => g.goal > 0);
  const workouts = home.health?.workouts ?? [];
  const on = (g: (typeof goals)[number], date: string) => workouts.some((w) => w.date === date && (g.kinds as readonly string[]).includes(w.kind));
  const tap = (name: keyof typeof QUICK_LOG, color: string, e: React.MouseEvent) => {
    const done = workouts.find((w) => w.date === home.today && w.kind === QUICK_LOG[name]);
    if (done) return home.removeWorkout(done);
    sparks(e.currentTarget, `var(--${color})`);
    void home.logWorkout(QUICK_LOG[name]);
  };
  const card = (
    <section className="card widget body" aria-labelledby="h-training">
      <CardHead id="h-training" icon={Dumbbell} color="peach" title="Training" note="last 4 weeks"><Link href="/health">Health →</Link></CardHead>
      <div className="goal-rings">
        {goals.map((g) => {
          const weeks = fourWeeks(workouts, g.kinds, home.today);
          const have = weeks[3]!;
          return (
            <div key={g.name} className="goal-ring" role="img" aria-label={`${g.name}: ${have} of ${g.goal} this week`} style={{ '--c': `var(--${g.color})` } as React.CSSProperties}>
              <Ring part={Math.min(1, have / g.goal)} color="var(--c)" size={76}><text x="18" y="21.500" textAnchor="middle">{have}/{g.goal}</text></Ring>
              <span>
                <b>{g.name}</b>
                <span className="sub">{have >= g.goal ? 'goal reached this week' : `${g.goal - have} more this week`}</span>
                <span className="goal-weeks" aria-hidden>{weeks.map((n, w) => <span key={w}>{Array.from({ length: g.goal }, (_, i) => <i key={i} data-on={i < n || undefined} />)}</span>)}</span>
              </span>
            </div>
          );
        })}
      </div>
      <div className="body-taps" role="group" aria-label="What did you do today?">
        {goals.flatMap((g) => g.log.map((name) => {
          const done = workouts.some((w) => w.date === home.today && w.kind === QUICK_LOG[name]);
          return <button key={name} className="btn" aria-pressed={done} disabled={!home.health} style={{ '--c': `var(--${g.color}-text)` } as React.CSSProperties} onClick={(e) => tap(name, g.color, e)}>{name}</button>;
        }))}
      </div>
      <div className="body-week" aria-hidden>
        {Array.from({ length: 7 }, (_, i) => addDays(home.today, i - 6)).map((d) => (
          <span key={d}><span className="train-dots">{goals.map((g) => <i key={g.name} data-on={on(g, d) || undefined} style={{ '--c': `var(--${g.color})` } as React.CSSProperties} />)}</span>{d === home.today ? 'now' : 'MTWTFSS'[weekday(d)]}</span>
        ))}
      </div>
    </section>
  );
  const first = goals[0];
  if (!home.phone || !first) return card;
  const have = fourWeeks(workouts, first.kinds, home.today)[3]!;
  const done = workouts.some((w) => w.date === home.today && w.kind === QUICK_LOG[first.log[0]]);
  return (
    <Tile name="Training" big={first.name} sub={have >= first.goal ? 'goal reached' : `${first.goal - have} more this week`} button={done ? 'Trained today' : 'I trained today'} pressed={done} disabled={!home.health}
      act={(e) => tap(first.log[0], first.color, e)}
      picture={<Ring part={Math.min(1, have / first.goal)} color={`var(--${first.color})`} size={64}><text x="18" y="21.500" textAnchor="middle">{have}/{first.goal}</text></Ring>}>
      {() => card}
    </Tile>
  );
}
