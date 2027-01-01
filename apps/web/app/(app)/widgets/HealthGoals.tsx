'use client';
import { GoalCards } from '../health/GoalCards';
import { Checkins } from '../health/Checkins';
import { DigitalBalance } from '../health/DigitalBalance';
import { MoodTrend } from '../health/MoodTrend';
import { Movement } from '../health/Movement';
import { SleepRecovery } from '../health/SleepRecovery';
import type { Home, Widget } from '../Widgets';
import '../health/goals.css';
import './HealthGoals.css';

// The cards of the Health page, on Home. They read the same numbers.
type P = { home: Home };
const Card = ({ home, children }: P & { children: (health: NonNullable<Home['health']>) => React.ReactNode }) => (
  <div className="card widget health-goals">{home.health ? children(home.health) : <span className="sub">Loading…</span>}</div>
);

export const Recovery = ({ home }: P) => <Card home={home}>{(h) => <SleepRecovery metrics={h.metrics} today={home.today} goal={home.prefs.app.goals.sleep} />}</Card>;
export const Balance = ({ home }: P) => <Card home={home}>{(h) => <DigitalBalance metrics={h.metrics} today={home.today} goal={home.prefs.app.goals.screen} reload={home.loadHealth} />}</Card>;
export const Moving = ({ home }: P) => <Card home={home}>{(h) => <Movement goals={home.prefs.app.goals} workoutGoal={home.prefs.app.gymDays} metrics={h.metrics} workouts={h.workouts} today={home.today} />}</Card>;
export const CheckinWeek = ({ home }: P) => <Card home={home}>{(h) => <Checkins workouts={h.workouts} today={home.today} setCheckin={home.setCheckin} remove={home.removeWorkout} />}</Card>;
export const MoodLines = ({ home }: P) => <Card home={home}>{(h) => <section className="aim-widget" aria-label="Mood"><MoodTrend moods={h.moods} today={home.today} /></section>}</Card>;

const Goals = ({ home }: P) => <Card home={home}>{(h) => <section aria-label="Health goals"><GoalCards goals={home.prefs.app.goals} metrics={h.metrics} moods={h.moods} today={home.today} /></section>}</Card>;
export const healthGoals: Widget = { topic: 'Health', about: 'Sleep, steps, screen time and energy against your goals', styles: [{ id: 'cards', name: 'Cards', View: Goals }] };
