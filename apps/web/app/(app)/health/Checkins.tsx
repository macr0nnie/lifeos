'use client';
import { useId, useState } from 'react';
import { ChevronLeft, ChevronRight, Dumbbell, Trash2 } from 'lucide-react';
import { addDays, dayCheckins, trainingLabel, weekOf, workoutCheckinLabel, type IsoDate, type Workout, type WorkoutCheckin } from '@lifeos/shared';
import { CHECKIN_ICON, WorkoutChoice } from './WorkoutChoice';
import { showDate } from '@/lib/dates';
import { useKept } from '@/lib/kept';

const WEEKS_BACK = 7; // the page loads 60 days

interface Props {
  workouts: Workout[];
  today: IsoDate;
  setCheckin: (category: WorkoutCheckin, date: IsoDate, done: boolean) => Promise<unknown>;
  remove: (w: Workout) => void;
}

/** A week of days; the picked one takes one choice, the gym or Pilates or yoga. */
export function Checkins({ workouts, today, setCheckin, remove }: Props) {
  const heading = useId();
  const [back, setBack] = useKept('health.workout-week', 0);
  const [picked, setPicked] = useState<IsoDate | null>(null);
  const days = weekOf(addDays(today, -7 * back));
  const day = picked && days.includes(picked) ? picked : days.findLast((d) => d <= today)!;
  const other = workouts.filter((w) => days.includes(w.date) && (w.focus || w.note || !['gym', 'yoga', 'pilates'].includes(w.kind) || dayCheckins(workouts, w.date).locked));
  return (
    <section className="aim-widget" aria-labelledby={heading} style={{ '--aim': 'var(--mauve)' } as React.CSSProperties}>
      <div className="aim-title">
        <Dumbbell size={18} aria-hidden /><h2 id={heading}>Workout check-ins</h2>
        <span className="aim-weeks">
          <button className="btn g icon" aria-label="Week before" disabled={back >= WEEKS_BACK} onClick={() => setBack(back + 1)}><ChevronLeft size={16} /></button>
          <span className="sub">{showDate(days[0]!)} – {showDate(days[6]!)}</span>
          <button className="btn g icon" aria-label="Week after" disabled={back === 0} onClick={() => setBack(back - 1)}><ChevronRight size={16} /></button>
        </span>
      </div>
      <div className="aim-checkins" role="group" aria-label="Day">
        {days.map((d) => {
          const done = dayCheckins(workouts, d).choices.filter((c) => c.done).map((c) => c.category);
          const Icon = done[0] && CHECKIN_ICON[done[0]];
          return (
            <button key={d} aria-pressed={d === day} disabled={d > today} onClick={() => setPicked(d)}
              aria-label={`${showDate(d, { weekday: 'long', month: 'long', day: 'numeric' })}: ${done.map(workoutCheckinLabel).join(' and ') || 'no workout'}`}>
              <span>{d === today ? 'Today' : showDate(d, { weekday: 'short' })}</span>
              <i data-done={done.length > 0 || undefined}>{Icon ? <Icon size={16} aria-hidden /> : Number(d.slice(8))}</i>
            </button>
          );
        })}
      </div>
      <h3>{day === today ? 'Today' : showDate(day, { weekday: 'long', month: 'long', day: 'numeric' })}</h3>
      <WorkoutChoice workouts={workouts} date={day} choose={(category, done) => setCheckin(category, day, done)} />
      <span className="sub">One choice a day. Press it again to clear it.</span>
      {other.length > 0 && (
        <details className="aim-more">
          <summary>Other sessions this week</summary>
          <ul className="aim-sessions">
            {other.map((w) => <li key={w.id}><span className="sub">{showDate(w.date, { weekday: 'short', day: 'numeric' })}</span><b>{trainingLabel(w)}</b><span>{w.note}</span><button className="btn g icon" aria-label={`Remove ${trainingLabel(w)}, ${showDate(w.date)}`} onClick={() => remove(w)}><Trash2 size={14} /></button></li>)}
          </ul>
        </details>
      )}
    </section>
  );
}
