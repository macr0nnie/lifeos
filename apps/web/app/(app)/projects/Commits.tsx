import { showDate } from '@/lib/dates';
import './commits.css';

export function Commits({ weeks }: { weeks: { week: number; total: number }[] }) {
  const most = Math.max(1, ...weeks.map((w) => w.total));
  const sum = weeks.reduce((n, w) => n + w.total, 0);
  const label = (w: { week: number; total: number }) => `Week of ${showDate(new Date(w.week * 1000).toISOString().slice(0, 10))}: ${w.total} ${w.total === 1 ? 'commit' : 'commits'}`;
  return (
    <figure className="commits">
      <figcaption><b className="m">{sum}</b> <span className="sub">{sum === 1 ? 'commit' : 'commits'} in the last {weeks.length} weeks</span></figcaption>
      <ul>{weeks.map((w) => <li key={w.week} title={label(w)}><span className="sr-only">{label(w)}</span><i style={{ height: `${(w.total / most) * 100}%` }} /></li>)}</ul>
    </figure>
  );
}
