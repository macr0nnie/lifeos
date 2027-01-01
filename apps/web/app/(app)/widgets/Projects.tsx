'use client';
import { useEffect, useId, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { GitBranch, Milestone as MilestoneIcon } from 'lucide-react';
import type { Milestone, ProjectLink } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { CardHead } from '@/components/CardHead';
import { Commits } from '../projects/Commits';
import { Timeline } from '../projects/Timeline';
import type { Home, Widget } from '../Widgets';
import './Projects.css';

type Data = { milestones: Milestone[]; links: ProjectLink[] };

function useProjects() {
  const [data, setData] = useState<Data | 'failed' | null>(null);
  useEffect(() => {
    let live = true;
    api<Data>('/projects/all').then((d) => { if (live) setData(d); }, () => { if (live) setData('failed'); });
    return () => { live = false; };
  }, []);
  return data;
}

const Waiting = ({ failed }: { failed: boolean }) => <span className="sub">{failed ? 'Could not load your projects. Reload the page to try again.' : 'Loading…'}</span>;

function Milestones({ home }: { home: Home }) {
  const heading = useId();
  const router = useRouter();
  const data = useProjects();
  const projects = home.projects.filter((p) => !p.archivedAt);
  const dated = data && data !== 'failed' && data.milestones.some((m) => m.dueDate && projects.some((p) => p.id === m.projectId));
  const open = (id: string) => router.push(`/projects?open=${id}`);
  if (dated) return <div className="card widget widget-projects"><Timeline projects={projects} milestones={data.milestones} today={home.today} open={open} openMilestone={(m) => open(m.projectId)} /></div>;
  return (
    <section className="card widget" aria-labelledby={heading}>
      <CardHead id={heading} icon={MilestoneIcon} color="mauve" title="Milestones ahead"><Link href="/projects">Projects →</Link></CardHead>
      {!data || data === 'failed' ? <Waiting failed={data === 'failed'} /> : <div className="empty">No milestones with a date yet. <Link href="/projects">Add one to a project</Link></div>}
    </section>
  );
}

function CommitChart({ home }: { home: Home }) {
  const heading = useId();
  const data = useProjects();
  const repos = data && data !== 'failed' ? data.links.filter((l) => l.kind === 'github' && l.info?.weeks && home.projects.some((p) => p.id === l.projectId && !p.archivedAt)) : [];
  return (
    <section className="card widget" aria-labelledby={heading}>
      <CardHead id={heading} icon={GitBranch} color="mauve" title="Commits"><Link href="/projects">Projects →</Link></CardHead>
      {!data || data === 'failed' ? <Waiting failed={data === 'failed'} />
        : repos.length ? repos.map((l) => <div key={l.id}><b>{l.title}</b><Commits weeks={l.info!.weeks!} /></div>)
        : <div className="empty">Link a GitHub repo to a project, and its last 12 weeks show here. <Link href="/projects">Open Projects</Link></div>}
    </section>
  );
}

export const milestones: Widget = { topic: 'Goals', about: 'Every dated milestone, from last month to four months ahead', styles: [{ id: 'timeline', name: 'Timeline', View: Milestones }] };
export const commits: Widget = { topic: 'Goals', about: 'Commits a week in the repos your projects link to', styles: [{ id: 'chart', name: 'Chart', View: CommitChart }] };
