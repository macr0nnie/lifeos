'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { obsidianUrl, vaultPath, type NotesTree, type Project, type TableRow } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { NotesBrowser, OpenNote } from '../notes/NotesBrowser';
import type { NoteSession } from '../notes/editor/session';
import type { Ctx } from './ProjectsApp';

export const hasHome = (p: Project) => p.notesIn === 'drive' || !!p.notesFolder;

/** A project's notes: its own folder in the Obsidian vault or Google Drive as a tree, with the open note beside it. */
export function ProjectNotes({ project, patch, run, cancel }: Pick<Ctx, 'project' | 'patch' | 'run'> & { cancel: () => void }) {
  const [tree, setTree] = useState<NotesTree | { error: string } | null>(null);
  const [moving, setMoving] = useState(false);
  const url = `/projects/${project.id}/notes`;
  const load = () => api<NotesTree>(url).then(setTree, (e: Error) => setTree((t) => (t && 'files' in t ? t : { error: e.message })));
  useEffect(() => {
    let live = true;
    const look = () => { if (document.visibilityState === 'visible') void api<NotesTree>(url).then((t) => live && setTree(t), (e: Error) => live && setTree((t) => (t && 'files' in t ? t : { error: e.message }))); };
    look();
    const again = setInterval(look, 15_000); // folders and notes made in Obsidian
    return () => { live = false; clearInterval(again); };
  }, [url, project.notesIn, project.notesFolder]);

  if (!tree) return <p className="sub">Loading…</p>;
  const failed = 'error' in tree;
  if (failed && !(moving && project.notesIn === 'drive')) {
    return (
      <section className="card" aria-label="Notes">
        <span role="alert">{tree.error}</span>
        {project.notesIn === 'drive' && <button className="btn" style={{ alignSelf: 'flex-start' }} onClick={() => setMoving(true)}>Change where notes live</button>}
      </section>
    );
  }
  if (failed || !hasHome(project) || moving) {
    return <PickHome project={project} tree={failed ? null : tree} cancel={moving ? () => setMoving(false) : cancel} pick={(home) => run(async () => {
      const row = await api<Project>(`/projects/${project.id}`, { method: 'PATCH', body: home });
      patch((d) => ({ projects: d.projects.map((p) => (p.id === row.id ? row : p)) }));
      setTree(null);
      setMoving(false);
    })} />;
  }
  return (
    <NotesBrowser key={`${project.notesIn}:${project.notesFolder}`} id={project.id} tree={tree} url={url} load={load} run={run} title="Notes" back={`Back to ${project.name}`}>
      <button className="plain sub tree-home" onClick={() => setMoving(true)} title="Change where notes live">In {tree.root} / {tree.folder}</button>
    </NotesBrowser>
  );
}

function PickHome({ project, tree: now, pick, cancel }: { project: Project; tree: NotesTree | null; pick: (home: { notesIn: 'vault'; notesFolder: string } | { notesIn: 'drive' }) => Promise<void>; cancel?: () => void }) {
  const [folder, setFolder] = useState(project.notesFolder ?? `Projects/${project.name.replace(/[<>:"/\\|?*]/g, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '') || 'Notes'}`);
  const path = folder.trim().replace(/^\/+|\/+$/g, '');
  const inDrive = project.notesIn === 'drive';
  const [vault, setVault] = useState<NotesTree | null>(null);
  useEffect(() => {
    let live = true;
    if (inDrive) void api<NotesTree>(`/projects/${project.id}/notes?place=vault`).then((t) => live && setVault(t), () => undefined);
    return () => { live = false; };
  }, [inDrive, project.id]);
  const tree = inDrive ? vault : now;
  if (!tree) return <p className="sub">Loading…</p>;
  return (
    <section className="card" aria-label="Where notes live" style={{ alignSelf: 'flex-start', maxWidth: 560 }}>
      <b>Where should this project’s notes live?</b>
      {tree.root && tree.writable ? (
        <form className="notes-home" onSubmit={(e) => { e.preventDefault(); if (vaultPath(path)) void pick({ notesIn: 'vault', notesFolder: path }); }}>
          <label className="field-row">Folder in your Obsidian vault “{tree.root}”
            <input className="field" value={folder} onChange={(e) => setFolder(e.target.value)} list="vault-folders" aria-invalid={!vaultPath(path)} />
          </label>
          <datalist id="vault-folders">{!project.notesFolder && tree.folders.map((f) => <option key={f} value={f} />)}</datalist>
          <span className="sub">{inDrive ? 'Notes already in Google Drive stay there.' : project.notesFolder ? `Notes already in ${project.notesFolder} stay there.` : 'Pick a folder you have, or name a new one. LifeOS only writes inside it.'}</span>
          <div style={{ display: 'flex', gap: 8 }}><button className="btn p" type="submit" disabled={!vaultPath(path)}>Use the Obsidian vault</button>{cancel && <button className="btn g" type="button" onClick={cancel}>Cancel</button>}</div>
        </form>
      ) : <span className="sub">{tree.root ? `LifeOS can read your vault “${tree.root}” but can’t write in it yet. Update LifeOS’s containers, or check the folder’s permissions.` : 'To use Obsidian, set OBSIDIAN_VAULT_PATH in infra/.env to your vault folder. Connecting Obsidian with its key only lets LifeOS read.'}</span>}
      <div className="notes-home">
        {tree.drive ? (
          <>
            <span className="sub">Or use Google Drive: notes are Google Docs in LifeOS/{project.name} there, and changes go both ways.{!inDrive && project.notesFolder && ' Notes already in your vault stay there.'}</span>
            <button className="btn" style={{ alignSelf: 'flex-start' }} disabled={inDrive} onClick={() => void pick({ notesIn: 'drive' })}>{inDrive ? 'Using Google Drive' : 'Use Google Drive'}</button>
          </>
        ) : <span className="sub">To use Google Drive and Google Docs instead, <Link href="/settings/connections">connect Google Drive</Link> first.</span>}
      </div>
    </section>
  );
}

/** A table row's own note, kept with the project's other notes. */
export function RowNote({ project, row, run, make, link }: Pick<Ctx, 'project' | 'run'> & { row: TableRow; make: (url: string) => Promise<string>; link: (path: string | null) => Promise<void> }) {
  const url = `/projects/${project.id}/notes`;
  const [tree, setTree] = useState<NotesTree | null>(null);
  const sessionRef = useRef<NoteSession | null>(null);
  useEffect(() => {
    let live = true;
    void api<NotesTree>(url).then((t) => live && setTree(t), () => undefined);
    return () => { live = false; };
  }, [url]);
  const drive = project.notesIn === 'drive';
  if (!hasHome(project)) return <span className="sub">To write notes here, pick where this project’s notes live under Notes on this page.</span>;
  if (!row.notePath) return <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => void run(async () => { await link(await make(url)); })}><Plus size={13} /> Add a note</button>;
  return (
    <div className="row-note">
      <OpenNote key={row.notePath} id={project.id} path={row.notePath} url={url} tree={tree} run={run} link={drive ? tree?.files.find((f) => f.path === row.notePath)?.url : tree?.root ? obsidianUrl(tree.root, `${project.notesFolder}/${row.notePath}`) : undefined} sessionRef={sessionRef} />
      <button className="plain sub" onClick={() => void link(null)} title="The note itself stays in Notes">Take this note off the row</button>
    </div>
  );
}
