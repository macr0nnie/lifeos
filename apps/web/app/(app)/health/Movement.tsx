import { useId } from 'react';
import { Activity } from 'lucide-react';
import { metricSummary, WORKOUT_CHECKINS, isWorkoutCheckin, weekOf, type HealthGoals, type IsoDate, type Metric, type Workout } from '@lifeos/shared';
import { datesFor, dayName, metricOn } from './healthGoals';
import { Progress, WeekBars } from './WeekBars';

export function Movement({ goals, workoutGoal, metrics, workouts, today }: { goals: HealthGoals; workoutGoal: number; metrics: Metric[]; workouts: Workout[]; today: IsoDate }) {
  const heading = useId();
  const days = datesFor(today);
  const week = weekOf(today);
  const attended = new Set(workouts.filter((w) => week.includes(w.date) && WORKOUT_CHECKINS.some((c) => isWorkoutCheckin(w, c))).map((w) => w.date)).size;
  const exercise = metricSummary(metrics, 'exercise_minutes', today).latest;
  const steps = metricSummary(metrics, 'steps', today).latest;
  const distance = metricSummary(metrics, 'distance_meters', today).latest;
  return (
    <section className="aim-widget aim-grows" id="aim-movement" style={{ '--aim': 'var(--green)' } as React.CSSProperties} aria-labelledby={heading}>
      <div className="aim-title"><Activity size={18} aria-hidden /><h2 id={heading}>Movement &amp; workouts</h2></div>
      <div className="aim-two">
        <div>
          <span className="aim-label">Exercise</span>
          <b className="aim-big">{exercise ? `${exercise.value} min` : '–'}</b>
          <span className="sub">{exercise ? dayName(exercise.date, today) : 'No number yet'}, goal {goals.exercise} min a day</span>
          <Progress value={exercise?.value} goal={goals.exercise} />
        </div>
        <div style={{ '--aim': 'var(--mauve)' } as React.CSSProperties}>
          <span className="aim-label">Workouts</span>
          <b className="aim-big">{attended}{workoutGoal > 0 && ` / ${workoutGoal}`} {attended === 1 && !workoutGoal ? 'day' : 'days'}</b>
          <span className="sub">This week, from your check-ins</span>
          {workoutGoal > 0 && <Progress value={attended} goal={workoutGoal} />}
        </div>
      </div>
      <div className="aim-detail">
        <div><h3>Steps, last 7 days</h3><WeekBars name="Steps, last seven days" days={days} values={days.map((d) => metricOn(metrics, 'steps', d))} goal={goals.steps} show={(n) => n.toLocaleString()} /></div>
        <div>
          <div className="aim-recovery"><span className="aim-label">Steps</span><b className="aim-number">{steps ? steps.value.toLocaleString() : '–'}</b><span className="sub">{steps ? dayName(steps.date, today) : 'No number yet'}</span></div>
          <div className="aim-recovery"><span className="aim-label">Distance</span><b className="aim-number">{distance ? `${(distance.value / 1000).toFixed(2)} km` : '–'}</b><span className="sub">{distance ? dayName(distance.date, today) : 'No number yet'}</span></div>
        </div>
      </div>
    </section>
  );
}
