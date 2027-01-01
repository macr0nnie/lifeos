import type { IsoDate, MoodCheckin } from '@lifeos/shared';
import { showDate } from '@/lib/dates';
import { datesFor, mean } from './healthGoals';
import { Days } from './WeekBars';

const x = (day: number) => 21.5 + day * 43;
const y = (value: number) => 90 - (value - 1) * 20;

export function MoodTrend({ moods, today }: { moods: MoodCheckin[]; today: IsoDate }) {
  const days = datesFor(today);
  const daily = days.map((d) => moods.filter((m) => m.date === d));
  const lines = [
    { name: 'Energy', color: 'var(--mauve)', values: daily.map((ms) => mean(ms.map((m) => m.energy))) },
    { name: 'Pleasantness', color: 'var(--green)', values: daily.map((ms) => mean(ms.map((m) => m.pleasant))) },
  ];
  const text = days.flatMap((d, i) => (daily[i]!.length ? [`${showDate(d, { weekday: 'long' })}: energy ${lines[0]!.values[i]!.toFixed(1)}, pleasant ${lines[1]!.values[i]!.toFixed(1)}`] : []));
  if (!text.length) return <div className="aim-trend"><h3>This week’s mood and energy</h3><span className="sub">A line for each shows here after your first check-in.</span></div>;
  return (
    <div className="aim-trend">
      <h3>This week’s mood and energy</h3>
      <div className="aim-legend">{lines.map((l) => <span key={l.name}><i style={{ background: l.color }} />{l.name}</span>)}</div>
      <div>
        <svg viewBox="0 0 301 100" role="img" aria-label={text.join('. ')}>
          {[1, 2, 3, 4, 5].map((v) => <line key={v} x1="0" x2="301" y1={y(v)} y2={y(v)} stroke="var(--surface1)" strokeWidth=".6" />)}
          {lines.map(({ name, color, values }) => (
            <g key={name} stroke={color} fill={color}>
              {values.map((v, i) => { const before = values[i - 1]; return v !== undefined && before !== undefined && <line key={i} x1={x(i - 1)} y1={y(before)} x2={x(i)} y2={y(v)} strokeWidth="1.8" />; })}
              {values.map((v, i) => v !== undefined && <circle key={i} cx={x(i)} cy={y(v)} r="3" stroke="none" />)}
            </g>
          ))}
        </svg>
        <Days days={days} />
      </div>
    </div>
  );
}
