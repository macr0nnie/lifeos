'use client';
import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { addDays, historicalWorkoutCheckin, isWorkoutCheckin, trainingLabel, weekOf, WORKOUT_CHECKINS, workoutCheckinLabel, type IsoDate, type Workout, type WorkoutCheckin } from '@lifeos/shared';
import { useRef, useState } from 'react';
import { useKept } from '@/lib/kept';

const date = (d: IsoDate, options: Intl.DateTimeFormatOptions) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, options);

interface Props {
  workouts: Workout[];
  today: IsoDate;
  setCheckin: (category: WorkoutCheckin, date: IsoDate, done: boolean) => Promise<void>;
}

export function WorkoutCheckins({ workouts, today, setCheckin }: Props) {
  const [offset, setOffset] = useKept('health.workout-week', 0);
  const [pending, setPending] = useState<string[]>([]);
  const inFlight = useRef(new Set<string>());
  const days = weekOf(addDays(today, Math.min(0, offset) * 7));
  const on = (d: IsoDate, c: WorkoutCheckin) => workouts.filter((w) => w.date === d && isWorkoutCheckin(w, c));
  const historical = workouts.filter((w) => days.includes(w.date) && (w.focus || w.note || !WORKOUT_CHECKINS.some((c) => isWorkoutCheckin(w, c)) || WORKOUT_CHECKINS.some((c) => isWorkoutCheckin(w, c) && historicalWorkoutCheckin(on(w.date, c)))));
  async function toggle(category: WorkoutCheckin, d: IsoDate, done: boolean) {
    const key = category + d;
    if (inFlight.current.has(key)) return;
    inFlight.current.add(key); setPending([...inFlight.current]);
    try { await setCheckin(category, d, done); }
    finally { inFlight.current.delete(key); setPending([...inFlight.current]); }
  }

  return (
    <section className="card" aria-labelledby="h-train">
      <div className="w-row" style={{ minHeight: 0 }}>
        <h2 id="h-train" className="lab" style={{ flex: 1 }}>Workout check-ins</h2>
        <button className="btn g i" aria-label="Previous workout week" onClick={() => setOffset((n) => Math.max(-7, n - 1))} disabled={offset <= -7}><ChevronLeft size={16}/></button>
        <span className="sub">{date(days[0]!, { month: 'short', day: 'numeric' })} – {date(days[6]!, { month: 'short', day: 'numeric' })}</span>
        <button className="btn g i" aria-label="Next workout week" onClick={() => setOffset((n) => Math.min(0, n + 1))} disabled={offset >= 0}><ChevronRight size={16}/></button>
      </div>
      <p className="sub" style={{ margin: 0 }}>Check the days you went. Both activities can be logged on the same day; there is no prescribed workout plan.</p>
      {WORKOUT_CHECKINS.map((category) => (
        <div key={category} role="group" aria-label={workoutCheckinLabel(category)}>
          <div className="w-row" style={{ minHeight: 0 }}><b style={{ flex: 1 }}>{workoutCheckinLabel(category)}</b><span className="sub">{days.filter((d) => on(d, category).length > 0).length} days this week</span></div>
          <div className="tr-days">
            {days.map((d) => {
              const rows = on(d, category);
              const checked = rows.length > 0;
              const protectedHistory = historicalWorkoutCheckin(rows);
              return (
                <button key={d} aria-pressed={checked} aria-label={`${workoutCheckinLabel(category)}, ${date(d, { weekday: 'long', month: 'long', day: 'numeric' })}`}
                  title={protectedHistory ? 'Existing detailed workout history is preserved' : undefined}
                  disabled={d > today || protectedHistory || pending.includes(category + d)}
                  onClick={() => void toggle(category, d, !checked)}>
                  <span>{d === today ? 'Today' : date(d, { weekday: 'short' })}</span>
                  <i data-kind={checked ? category === 'gym' ? 'gym' : 'other' : undefined}>
                    {checked ? <Check size={15} aria-hidden /> : date(d, { day: 'numeric' })}
                  </i>
                </button>
              );
            })}
          </div>
        </div>
      ))}
      {historical.length > 0 && <details><summary className="sub">Previous detailed workout history (kept)</summary>
        <ul className="tr-list">
          {historical.map((w) => <li key={w.id}><span className="sub">{date(w.date, { weekday: 'short', day: 'numeric' })}</span><b>{trainingLabel(w)}</b>{w.note && <span>{w.note}</span>}</li>)}
        </ul>
      </details>}
    </section>
  );
}
