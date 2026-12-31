'use client';
import { useId } from 'react';
import Link from 'next/link';
import { Dumbbell } from 'lucide-react';
import { addDays, fourWeeks, QUICK_LOG, TRAINING_GOALS, weekday } from '@lifeos/shared';
import { CardHead } from '@/components/CardHead';
import { useAppSettings } from '@/lib/app-settings';
import { sparks } from '@/lib/motion';
import { Ring } from './Ring';
import { Tile } from './Tile';
import type { Home, Widget } from './Widgets';
import { CheckinWeek, Moving } from './widgets/HealthGoals';

function useTraining(home: Home) {
  const { app } = useAppSettings();
  const goals = TRAINING_GOALS.map((g) => (g.name === 'Gym' ? { ...g, goal: app.gymDays } : g)).filter((g) => g.goal > 0);
  return { goals, workouts: home.health?.workouts ?? [] };
}

/** A ring for each weekly goal, one button for each thing you did today (tap again to take it back), and the last seven days. */
export function TrainingRings({ home, plain = false }: { home: Home; plain?: boolean }) {
  const heading = useId();
  const { goals, workouts } = useTraining(home);
  const on = (g: (typeof goals)[number], date: string) => workouts.some((w) => w.date === date && (g.kinds as readonly string[]).includes(w.kind));
  return (
    <section className={`card widget ${plain ? 'train-plain' : 'body'}`} aria-labelledby={heading}>
      <CardHead id={heading} icon={Dumbbell} color="peach" title="Training" note={plain ? `${workouts.filter((w) => w.date >= addDays(home.today, -weekday(home.today)) && w.date <= home.today).length} this week` : 'last 4 weeks'}><Link href="/health">Health →</Link></CardHead>
      {!plain && (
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
      )}
      <div className="body-taps" role="group" aria-label="What did you do today?">
        {goals.flatMap((g) => g.log.map((name) => {
          const done = workouts.find((w) => w.date === home.today && w.kind === QUICK_LOG[name]);
          return (
            <button key={name} className="btn" aria-pressed={!!done} disabled={!home.health} style={{ '--c': `var(--${g.color}-text)` } as React.CSSProperties}
              onClick={(e) => { if (done) return home.removeWorkout(done); sparks(e.currentTarget, `var(--${g.color})`); void home.logWorkout(QUICK_LOG[name]); }}>{name}</button>
          );
        }))}
      </div>
      {plain ? <span className="sub">One tap logs it for today. Tap again to take it back.</span> : (
        <div className="body-week" aria-hidden>
          {Array.from({ length: 7 }, (_, i) => addDays(home.today, i - 6)).map((d) => (
            <span key={d}><span className="train-dots">{goals.map((g) => <i key={g.name} data-on={on(g, d) || undefined} style={{ '--c': `var(--${g.color})` } as React.CSSProperties} />)}</span>{d === home.today ? 'now' : 'MTWTFSS'[weekday(d)]}</span>
          ))}
        </div>
      )}
    </section>
  );
}

function SmallTraining({ home }: { home: Home }) {
  const { goals, workouts } = useTraining(home);
  const first = goals[0];
  if (!first) return <TrainingRings home={home} />;
  const have = fourWeeks(workouts, first.kinds, home.today)[3]!;
  const kind = QUICK_LOG[first.log[0]];
  const done = workouts.find((w) => w.date === home.today && w.kind === kind);
  return (
    <Tile name="Training" big={first.name} sub={have >= first.goal ? 'goal reached' : `${first.goal - have} more this week`} button={done ? 'Trained today' : 'I trained today'} pressed={!!done} disabled={!home.health}
      act={() => (done ? home.removeWorkout(done) : void home.logWorkout(kind))}
      picture={<Ring part={Math.min(1, have / first.goal)} color={`var(--${first.color})`} size={64}><text x="18" y="21.500" textAnchor="middle">{have}/{first.goal}</text></Ring>}><TrainingRings home={home} /></Tile>
  );
}

export const training: Widget = { topic: 'Health', about: 'Log a workout, and see your weekly goals', styles: [
  { id: 'rings', name: 'Rings', View: TrainingRings },
  { id: 'buttons', name: 'Buttons', View: ({ home }) => <TrainingRings home={home} plain />, about: 'Only the buttons to log a workout' },
  { id: 'week', name: 'Check-ins', View: CheckinWeek, about: 'A week of days: the gym, or Pilates and yoga' },
  { id: 'movement', name: 'Movement', View: Moving, about: 'Exercise, workouts, steps and distance' },
  { id: 'small', name: 'Small', View: SmallTraining, about: 'One number and one button; tap it for the rest' },
] };
