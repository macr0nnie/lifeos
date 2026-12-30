import { Footprints, Moon, Smartphone, Smile } from 'lucide-react';
import { formatDuration, metricSummary, type HealthGoals, type IsoDate, type Metric, type MoodCheckin } from '@lifeos/shared';
import { dayName, mean } from './healthGoals';
import { Progress } from './WeekBars';

/** The four goals at the top. Each shows its newest number and says which day it is from. */
export function GoalCards({ goals, metrics, moods, today }: { goals: HealthGoals; metrics: Metric[]; moods: MoodCheckin[]; today: IsoDate }) {
  const latest = (kind: Metric['kind']) => metricSummary(metrics, kind, today).latest;
  const moodDay = moods.at(-1)?.date;
  const energy = moodDay ? { date: moodDay, value: mean(moods.filter((m) => m.date === moodDay).map((m) => m.energy))! } : null;
  const steps = (n: number) => n.toLocaleString();
  const cards = [
    { name: 'Sleep', icon: Moon, color: 'blue', now: latest('sleep_minutes'), goal: goals.sleep, show: formatDuration, aim: `goal ${formatDuration(goals.sleep)}`, href: '#aim-sleep' },
    { name: 'Movement', icon: Footprints, color: 'green', now: latest('steps'), goal: goals.steps, show: steps, aim: `goal ${steps(goals.steps)} steps`, href: '#aim-movement' },
    { name: 'Screen time', icon: Smartphone, color: 'peach', now: latest('screen_minutes'), goal: goals.screen, show: formatDuration, aim: `limit ${formatDuration(goals.screen)}`, href: '#aim-screen' },
    { name: 'Energy', icon: Smile, color: 'mauve', now: energy, goal: 5, show: (n: number) => `${n.toFixed(1)} / 5`, aim: 'from your check-ins', href: '#h-mood' },
  ];
  return (
    <div className="aim-summary">
      {cards.map(({ name, icon: Icon, color, now, goal, show, aim, href }) => (
        <a key={name} href={href} className="aim-goal" style={{ '--aim': `var(--${color})` } as React.CSSProperties}>
          <span className="aim-label"><Icon size={15} aria-hidden /> {name}</span>
          <b className="aim-big">{now ? show(now.value) : '–'}</b>
          <span className="sub">{now ? dayName(now.date, today) : 'No number yet'}, {aim}</span>
          <Progress value={now?.value} goal={goal} />
        </a>
      ))}
    </div>
  );
}
