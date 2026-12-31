import type { IsoDate } from '@lifeos/shared';
import { showDate } from '@/lib/dates';

/** How far along a goal is. The number itself is always written beside it. */
export const Progress = ({ value, goal }: { value: number | undefined; goal: number }) => (
  <div className="aim-progress" aria-hidden><i style={{ width: `${Math.min(100, ((value ?? 0) / goal) * 100)}%` }} /></div>
);

/** A bar for each day with a dashed line at the goal. A day without a number stays empty. */
export function WeekBars({ name, days, values, goal, show }: { name: string; days: IsoDate[]; values: (number | undefined)[]; goal: number; show: (n: number) => string }) {
  const top = Math.max(goal, ...values.map((v) => v ?? 0));
  const text = days.map((d, i) => `${showDate(d, { weekday: 'long' })}: ${values[i] === undefined ? 'no number' : show(values[i]!)}`);
  return (
    <div className="aim-week" role="img" aria-label={`${name}. ${text.join(', ')}. Goal: ${show(goal)}`}>
      <div className="aim-bars">
        {days.map((d, i) => <span key={d} title={text[i]}>{values[i] !== undefined && <i style={{ height: `${Math.max(2, (values[i]! / top) * 100)}%` }} />}</span>)}
        <b className="aim-goal-line" style={{ bottom: `${(goal / top) * 100}%` }} />
      </div>
      <Days days={days} />
    </div>
  );
}

export const Days = ({ days }: { days: IsoDate[] }) => <div className="aim-days" aria-hidden>{days.map((d) => <span key={d}>{showDate(d, { weekday: 'narrow' })}</span>)}</div>;
