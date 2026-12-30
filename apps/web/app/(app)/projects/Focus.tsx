import { projectFocus, type IsoDate, type Project, type Task } from '@lifeos/shared';

const SHOWN = 3;

/** Where to look first: projects with to-dos that can't wait, then the ones worked on most this week. */
export function Focus({ projects, tasks, today, open }: { projects: Project[]; tasks: Task[]; today: IsoDate; open: (id: string) => void }) {
  const { attention, worked } = projectFocus(projects, tasks, today);
  const most = worked[0]?.done ?? 1;
  const name = (p: Project) => <button className="plain proj-name" onClick={() => open(p.id)}><i className="dot" style={{ background: `var(--${p.color})` }} />{p.name}</button>;
  return (
    <section className="card focus" aria-label="Where to look first">
      <h2>Needs attention</h2>
      {attention.slice(0, SHOWN).map(({ project, late, now, urgent }) => (
        <div key={project.id} className="focus-row">
          {name(project)}
          <span className="focus-why">{!!late && <b data-late>{late} late</b>}{!!now && <b>{now} due today</b>}{!!urgent && <b>{urgent} urgent</b>}</span>
        </div>
      ))}
      {!attention.length && <span className="sub">Nothing is late, due today or urgent.</span>}
      <h2>Most worked on this week</h2>
      {worked.slice(0, SHOWN).map(({ project, done }) => (
        <div key={project.id} className="focus-row">
          {name(project)}
          <span className="focus-bar" aria-hidden><i style={{ width: `${(done / most) * 100}%`, background: `var(--${project.color})` }} /></span>
          <span className="sub">{done} finished</span>
        </div>
      ))}
      {!worked.length && <span className="sub">No to-dos finished in the last seven days.</span>}
    </section>
  );
}
