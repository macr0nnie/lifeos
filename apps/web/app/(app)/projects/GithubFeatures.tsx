'use client';
import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { featureGroups, type Feature, type Features, type Milestone, type Task } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { GithubProblem } from './GithubIssues';
import type { Ctx } from './ProjectsApp';

const day = (d: string) => new Date(d.length === 10 ? `${d}T12:00:00` : d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

/** How far each branch and pull request of the project's repository is. It only reads from GitHub. */
export function GithubFeatures({ project, tasks, milestones, openTask }: Pick<Ctx, 'project'> & { tasks: Task[]; milestones: Milestone[]; openTask: (id: string) => void }) {
  const [got, setGot] = useState<Features | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const repo = project.github!.repo;
  const load = (fresh: boolean) => api<Features>(`/projects/${project.id}/github/features${fresh ? '?fresh=1' : ''}`)
    .then((f) => { setGot(f); setError(''); }, (e: Error) => setError(e.message)).finally(() => setBusy(false));
  useEffect(() => { void load(false); }, [project.id, repo]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <section className="sec" aria-label="Features">
      <div className="sec-head"><h2>Features</h2>
        <span className="gh-line sub">{busy ? 'Reading GitHub…' : got && `From GitHub, ${new Date(got.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`}
          <button className="btn g sm icon" aria-label="Read GitHub again" title="Read GitHub again" disabled={busy} onClick={() => { setBusy(true); void load(true); }}><RefreshCw size={13} /></button>
        </span>
      </div>
      {error && error !== project.github!.error && <GithubProblem error={error} />}
      {got && !got.features.length && !error && <span className="sub">No open branches or pull requests in {repo}.</span>}
      {got && featureGroups(got.features, repo, tasks, milestones).map((g) => {
        const merged = g.features.filter((f) => f.mergedAt).length;
        return (
          <section key={g.id} className="feats" aria-label={g.name} style={{ '--on': `var(--${project.color})` } as React.CSSProperties}>
            <header>
              <h3>{g.name}</h3>
              <span className="feat-bar" role="progressbar" aria-label={`${g.name} merged`} aria-valuenow={merged} aria-valuemax={g.features.length}><i style={{ width: `${(merged / g.features.length) * 100}%` }} /></span>
              <span className="sub">{merged} of {g.features.length} merged</span>
              {g.dueDate && <span className="sub feat-due">{day(g.dueDate)}</span>}
            </header>
            {g.features.map((f) => (
              <div key={f.id} className="feat">
                <div>
                  {f.taskId ? <button className="plain" onClick={() => openTask(f.taskId!)}>{f.title}</button> : <b>{f.title}</b>}
                  <a href={f.url} target="_blank" rel="noreferrer noopener">{f.branch}</a>
                </div>
                <Steps feature={f} />
              </div>
            ))}
          </section>
        );
      })}
    </section>
  );
}

function Steps({ feature: f }: { feature: Feature }) {
  const { state, failed } = f.checks;
  const checks = { failed: `${failed} ${failed === 1 ? 'check' : 'checks'} failed`, running: 'Checks running', passed: 'Checks passed', none: f.pr ? 'No checks' : 'Checks' }[state];
  const steps = [
    { text: `${f.commits} ${f.commits === 1 ? 'commit' : 'commits'}`, state: 'done' },
    { text: f.pr ? `${f.pr.draft ? 'Draft' : 'PR'} #${f.pr.number}` : 'No PR yet', state: f.pr ? 'done' : 'next' },
    { text: checks, state: state === 'passed' ? 'done' : state === 'none' ? (f.mergedAt ? 'done' : 'next') : state },
    { text: f.mergedAt ? `Merged ${day(f.mergedAt)}` : 'Merge', state: f.mergedAt ? 'done' : 'next' },
  ];
  return <ol className="feat-steps">{steps.map((s, i) => <li key={i} data-state={s.state}>{s.text}</li>)}</ol>;
}
