'use client';
import { useRef, useState } from 'react';
import { Check, Dumbbell, Flower2 } from 'lucide-react';
import { dayCheckins, workoutCheckinLabel, type IsoDate, type Workout, type WorkoutCheckin } from '@lifeos/shared';
import styles from './WorkoutChoice.module.css';

export const CHECKIN_ICON = { gym: Dumbbell, pilates_yoga: Flower2 };

/** Gym, or Pilates or yoga: one a day. Pressing the other one switches it, pressing it again clears the day. */
export function WorkoutChoice({ workouts, date, choose }: { workouts: Workout[]; date: IsoDate; choose: (category: WorkoutCheckin, done: boolean) => Promise<unknown> }) {
  const { choices, locked } = dayCheckins(workouts, date);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false); // two quick taps come before the button is drawn as disabled
  const press = async (category: WorkoutCheckin, done: boolean) => {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    try { await choose(category, done); } finally { busy.current = false; setSaving(false); }
  };
  return (
    <div className={styles.choice} role="group" aria-label="Workout">
      {choices.map(({ category, done }) => {
        const Icon = CHECKIN_ICON[category];
        return <button key={category} className="btn" aria-pressed={done} disabled={saving || locked} onClick={() => void press(category, !done)}><Icon size={15} aria-hidden /> {workoutCheckinLabel(category)}{done && <Check size={14} aria-hidden />}</button>;
      })}
      {locked && <span className={`sub ${styles.locked}`}>This day has a detailed session, so it stays as it is.</span>}
    </div>
  );
}
