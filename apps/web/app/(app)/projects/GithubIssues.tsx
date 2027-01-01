'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { GitBranch, RefreshCw } from 'lucide-react';
import { githubRepo, toSend, type Project, type ProjectGithub, type Task } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { useKept } from '@/lib/kept';
import type { Ctx } from './ProjectsApp';

type Props = Pick<Ctx, 'data' | 'project' | 'today' | 'patch' | 'run'>;

/** Keeps a project's cards and the issues of its GitHub repository in step while the project is open. */
export function useGithub({ data, project, today, patch, run }: Props) {
  const gh = project.github ?? null;
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  // The edits tried last, or null before the first sync. Kept, so two devices on this project don't make each other sync again and again.
  const [tried, setTried] = useKept<string | null>(`github.${project.id}`, null);
  const shown = useRef(new Set<string>());
  useEffect(() => { data.tasks.forEach((t) => shown.current.add(t.id)); }, [data.tasks]);
  const waiting = gh ? data.tasks.filter((t) => toSend(t, project.id, gh.repo)) : [];

  const show = (github: ProjectGithub | null) => patch((d) => ({ projects: d.projects.map((p) => (p.id === project.id ? { ...p, github } as Project : p)) }));
  const sync = () => run(async () => {
    setBusy(true);
    try {
      const { github } = await api<{ github: ProjectGithub | null }>(`/projects/${project.id}/github/sync`, { method: 'POST', body: { today } });
      const { tasks } = await api<{ tasks: Task[] }>('/tasks');
      show(github);
      // A task deleted a moment ago is still on the server while its Undo waits, so it must not come back here.
      patch((d) => {
        const here = new Set(d.tasks.map((t) => t.id));
        const got = tasks.filter((t) => here.has(t.id) || !shown.current.has(t.id));
        return { tasks: [...got, ...d.tasks.filter((t) => !got.some((x) => x.id === t.id))] };
      });
    } finally {
      setBusy(false);
    }
  });
  const link = (repo: string, send: boolean) => run(async () => {
    const github = await api<ProjectGithub>(`/projects/${project.id}/github`, { method: 'PUT', body: { repo, send } });
    show(github);
    setAsking(send && !github.send); // it turned out to be public, so ask again with that said
    await sync();
  });
  const unlink = () => run(async () => {
    await api(`/projects/${project.id}/github`, { method: 'DELETE' });
    show(null);
  });

  useEffect(() => { if (gh && tried === null) { setTried(''); void sync(); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Sends an edit a moment after it is made, once: one that GitHub refuses waits for the next edit or for Sync now.
  const edits = gh?.send && waiting.length ? JSON.stringify(waiting.map((t) => [t.id, t.title, t.notes, t.status])) : '';
  useEffect(() => {
    if (!edits || edits === tried) return;
    const h = setTimeout(() => { setTried(edits); void sync(); }, 2000);
    return () => clearTimeout(h);
  }, [edits]); // eslint-disable-line react-hooks/exhaustive-deps

  return { gh, busy, asking, setAsking, waiting, sync, link, unlink, suggested: data.links.find((l) => l.projectId === project.id && l.kind === 'github')?.title ?? '' };
}
type Github = ReturnType<typeof useGithub>;

export function GithubProblem({ error }: { error: string }) {
  return <span className="gh-note" role="alert" style={{ color: 'var(--bad-text)' }}>{error} {/Settings → Connections/.test(error) && <Link href="/settings/connections">Open Connections</Link>}</span>;
}

/** Where a project's cards come from, beside the Tasks heading. */
export function GithubLine({ github: { gh, busy, sync } }: { github: Github }) {
  if (!gh) return null;
  return (
    <span className="gh-line sub">
      <GitBranch size={14} aria-hidden />
      <a href={`https://github.com/${gh.repo}/issues`} target="_blank" rel="noreferrer noopener">{gh.repo}</a>
      {busy ? 'Syncing…' : gh.syncedAt ? `Synced ${new Date(gh.syncedAt).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}` : 'Not synced yet'}
      <button className="btn g sm icon" aria-label="Sync now" title="Sync now" disabled={busy} onClick={() => void sync()}><RefreshCw size={13} /></button>
      {gh.error && <GithubProblem error={gh.error} />}
    </span>
  );
}

/** Connecting a repository, and whether cards go out to it. */
export function GithubSettings({ github: { gh, asking, setAsking, waiting, link, unlink, suggested } }: { github: Github }) {
  const [draft, setDraft] = useState(suggested);
  if (!gh) {
    const typed = githubRepo(draft.trim());
    return (
      <form className="gh-row" aria-label="Link a GitHub repository" onSubmit={(e) => { e.preventDefault(); void link(typed ? `${typed.owner}/${typed.repo}` : draft.trim(), false); }}>
        <GitBranch size={16} aria-hidden />
        <input className="field" style={{ flex: '1 1 220px' }} aria-label="GitHub repository" required value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="owner/name of a GitHub repository" />
        <button className="btn" type="submit">Connect</button>
        <span className="sub gh-note">Its open issues come in as cards. Nothing is sent to GitHub.</span>
      </form>
    );
  }

  const news = waiting.filter((t) => !t.github).length;
  const edited = waiting.length - news;
  const count = [news && `${news} new ${news === 1 ? 'card' : 'cards'}`, edited && `${edited} edited`].filter(Boolean).join(' and ');
  return (
    <div className="gh-row" role="group" aria-label="GitHub">
      <GitBranch size={16} aria-hidden />
      <a href={`https://github.com/${gh.repo}/issues`} target="_blank" rel="noreferrer noopener"><b>{gh.repo}</b></a>
      <span className="chip" data-public={gh.public || undefined}>{gh.public ? 'Public' : 'Private'}</span>
      <button className="pill" aria-pressed={gh.send} onClick={() => { if (gh.send) void link(gh.repo, false); else setAsking(true); }}>Send to GitHub · {gh.send ? 'on' : 'off'}</button>
      <button className="btn g sm" onClick={() => void unlink()}>Disconnect</button>
      {asking && !gh.send && (
        <div className="gh-ask" role="group" aria-label="Send cards to GitHub?">
          <b>{gh.public ? `Anyone on the internet can read ${gh.repo}.` : `Everyone with access to ${gh.repo} can read what you send.`}</b>
          <span>
            The title, notes and column of every open card in this project become GitHub issues, and so do new ones from now on.
            {count && ` ${count} will go now.`} Turning this off later stops new changes, but leaves the issues on GitHub.
          </span>
          <span style={{ display: 'flex', gap: 8 }}>
            <button className="btn p" onClick={() => { setAsking(false); void link(gh.repo, true); }}>{gh.public ? 'Send, and make them public' : 'Send to GitHub'}</button>
            <button className="btn g" onClick={() => setAsking(false)}>Cancel</button>
          </span>
        </div>
      )}
    </div>
  );
}
