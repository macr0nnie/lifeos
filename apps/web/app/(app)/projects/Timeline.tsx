import { useId } from 'react';
import { addMonths, daysBetween, type IsoDate, type Milestone, type Project } from '@lifeos/shared';
import { showDate } from '@/lib/dates';
import './timeline.css';

const MONTHS = 6;

/** Every dated milestone of the running projects, one lane each, from last month to four months ahead. */
export function Timeline({ projects, milestones, today, open, openMilestone }: { projects: Project[]; milestones: Milestone[]; today: IsoDate; open: (id: string) => void; openMilestone: (m: Milestone) => void }) {
  const heading = useId();
  const start = `${addMonths(today, -1).slice(0, 7)}-01`;
  const end = addMonths(start, MONTHS);
  const at = (d: IsoDate) => (daysBetween(start, d) / daysBetween(start, end)) * 100;
  const dated = milestones.filter((m) => m.dueDate && projects.some((p) => p.id === m.projectId)).sort((a, b) => a.dueDate!.localeCompare(b.dueDate!));
  const shown = dated.filter((m) => m.dueDate! >= start && m.dueDate! < end);
  const months = Array.from({ length: MONTHS }, (_, i) => addMonths(start, i));
  const outside = dated.length - shown.length;
  if (!dated.length) return null;
  return (
    <section className="card tl" aria-labelledby={heading}>
      <h2 id={heading}>Milestones ahead</h2>
      <div className="tl-lane tl-months" aria-hidden><span /><div>{months.map((m) => <span key={m} className="sub">{showDate(m, { month: 'short' })}</span>)}<b style={{ left: `${at(today)}%` }}>Today</b></div></div>
      {projects.map((p) => (
        <div key={p.id} className="tl-lane" role="group" aria-label={`Milestones of ${p.name}`} style={{ '--c': `var(--${p.color})` } as React.CSSProperties}>
          <button className="plain" onClick={() => open(p.id)}><i className="dot" style={{ background: 'var(--c)' }} />{p.name}</button>
          <div className="tl-track">
            <i className="tl-today" style={{ left: `${at(today)}%` }} />
            {shown.filter((m) => m.projectId === p.id).map((m, i) => (
              <button key={m.id} className="tl-ms" data-done={!!m.doneAt || undefined} data-below={i % 2 === 1 || undefined} data-end={at(m.dueDate!) > 85 || undefined} data-start={at(m.dueDate!) < 12 || undefined}
                style={{ left: `${at(m.dueDate!)}%` }} aria-label={`Milestone ${m.name}, ${showDate(m.dueDate!)}${m.doneAt ? ', done' : ''}`} title={`${m.name}, ${showDate(m.dueDate!)}`} onClick={() => openMilestone(m)}>
                <i /><span>{m.name}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
      <span className="sub">A filled dot is done.{outside > 0 && ` ${outside} more ${outside === 1 ? 'is' : 'are'} outside these six months.`}</span>
    </section>
  );
}
