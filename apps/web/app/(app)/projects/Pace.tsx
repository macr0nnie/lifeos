import { projectPace, type IsoDate, type Milestone, type Project, type Task } from '@lifeos/shared';
import { Gauge } from 'lucide-react';
import { CardHead } from '@/components/CardHead';
import '@/components/stats.css';

const WEEKS = ['3 weeks ago', '2 weeks ago', 'last week', 'the last 7 days'];

// Tasks finished per week in each project, with the ones that stopped moving first.
export function ProjectPace({ projects, tasks, milestones, today, open }: { projects: Project[]; tasks: Task[]; milestones: Milestone[]; today: IsoDate; open: (id: string) => void }) {
  const rows = projects.map((p) => ({ p, ...projectPace(tasks, milestones, p.id, today) })).filter((r) => r.open || r.weeks.some(Boolean))
    .sort((a, b) => (b.quietDays ?? 0) - (a.quietDays ?? 0));
  if (!rows.length) return null;
  const top = Math.max(1, ...rows.flatMap((r) => r.weeks));
  return (
    <section className="card" aria-labelledby="h-project-pace">
      <CardHead id="h-project-pace" icon={Gauge} color="blue" title="Pace" note="tasks finished, last 4 weeks" />
      {rows.map(({ p, weeks, open: left, quietDays }) => {
        const done = weeks.reduce((s, n) => s + n, 0);
        return (
          <div key={p.id} className="pace-row" style={{ '--c': `var(--${p.color})` } as React.CSSProperties}>
            <button className="plain" onClick={() => open(p.id)}><i className="dot" style={{ background: `var(--${p.color})` }} /> {p.name}</button>
            <span className="pace-weeks" role="img" aria-label={`Finished: ${weeks.map((n, i) => `${n} ${WEEKS[i]}`).join(', ')}`}>
              {weeks.map((n, i) => <i key={i} data-none={!n || undefined} style={{ height: `${(n / top) * 100}%` }} title={`${n} ${WEEKS[i]}`} />)}
            </span>
            <span className="sub">{quietDays != null ? <span className="quiet">Quiet for {quietDays} days</span> : done ? `${Math.round((done / 4) * 10) / 10} a week` : 'just started'} · {left} open</span>
          </div>
        );
      })}
    </section>
  );
}
