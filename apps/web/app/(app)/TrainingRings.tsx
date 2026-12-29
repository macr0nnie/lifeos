'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Dumbbell } from 'lucide-react';
import { daysBetween, focusByAge, fourWeeks, lastTrained, TRAINING_GOALS, trainingLabel, type Training } from '@lifeos/shared';
import { CardHead } from '@/components/CardHead';
import { useAppSettings } from '@/lib/app-settings';
import { sparks } from '@/lib/motion';
import { Ring } from './Ring';
import type { Home } from './Widgets';

/** A ring per goal with its last four weeks beside it. Tap one to log today; tap what you logged to take it back. */
export function TrainingRings({ home }: { home: Home }) {
  const { app } = useAppSettings();
  const goals = TRAINING_GOALS.map((g) => (g.name === 'Gym' ? { ...g, goal: app.gymDays } : g)).filter((g) => g.goal > 0);
  const [asking, setAsking] = useState<string | null>(null);
  const workouts = home.health?.workouts ?? [];
  const last = lastTrained(workouts, home.today);
  const [oldest] = focusByAge(last);
  const waited = last.has(oldest!) ? daysBetween(last.get(oldest!)!, home.today) : 0;
  return (
    <section className="card widget tall" aria-labelledby="h-training">
      <CardHead id="h-training" icon={Dumbbell} color="peach" title="Training" note="last 4 weeks"><Link href="/health">Health →</Link></CardHead>
      <div className="goal-rings stay">
        {goals.map((g) => {
          const weeks = fourWeeks(workouts, g.kinds, home.today);
          const have = weeks[3]!;
          const done = workouts.filter((w) => w.date === home.today && (g.kinds as readonly string[]).includes(w.kind));
          const names = done.map(trainingLabel);
          const single = g.log.length === 1;
          const press = (el: Element, t: Training) => {
            const logged = done.find((w) => trainingLabel(w) === t);
            if (logged) return home.removeWorkout(logged);
            sparks(el, `var(--${g.color})`);
            setAsking(null);
            void home.logWorkout(t);
          };
          const hint = names.length ? `${names.join(' and ')} today` : g.name === 'Gym' && waited > 1 ? `${oldest} was ${waited} days ago` : '';
          return (
            <div key={g.name} className="goal-ring" style={{ '--c': `var(--${g.color})` } as React.CSSProperties}>
              <button className="goal-ring-main" disabled={!home.health} aria-pressed={single ? done.length > 0 : undefined} aria-expanded={single ? undefined : asking === g.name}
                aria-label={`${g.name}: ${have} of ${g.goal} this week. ${single && done.length ? 'Take back today' : 'Log today'}`}
                onClick={(e) => (single ? press(e.currentTarget.firstElementChild!, g.log[0]) : setAsking(asking === g.name ? null : g.name))}>
                <Ring part={Math.min(1, have / g.goal)} color="var(--c)" size={84}><text x="18" y="21" textAnchor="middle">{have}/{g.goal}</text></Ring>
                <span>
                  <b>{g.name}</b>
                  <span className="sub">{have >= g.goal ? 'goal reached this week' : `${g.goal - have} more this week`}</span>
                  <span className="goal-weeks" aria-hidden>{weeks.map((n, w) => <span key={w} data-now={w === 3 || undefined}>{Array.from({ length: g.goal }, (_, i) => <i key={i} data-on={i < n || undefined} />)}</span>)}</span>
                  {hint && <span className="sub">{hint}</span>}
                </span>
              </button>
              {(asking === g.name || (!single && done.length > 0)) && (
                <div className="goal-picks" role="group" aria-label={`What did you do? ${g.name}`}>
                  {g.log.map((t) => <button key={t} className="pop-chip" aria-pressed={names.includes(t)} onClick={(e) => press(e.currentTarget, t)}>{t}</button>)}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
