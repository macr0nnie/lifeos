'use client';
/* eslint-disable @next/next/no-img-element -- private files behind the session cookie, which Next's image optimizer can't fetch */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { ChevronDown, ChevronRight, ExternalLink, FilePlus, FileText, Folder, FolderPlus, History, Image as ImageIcon, Pencil, Plus, Sheet, Trash2, Upload } from 'lucide-react';
import { isImage, noteTitle, obsidianUrl, typeByName, vaultPath, type NotesTree, type NoteText, type NoteVersion, type Project, type SignInStart, type TableRow } from '@lifeos/shared';
import { api, uploadFile } from '@/lib/client-api';
import { startDrag } from '@/lib/drag';
import { NoteEditor } from '../notes/editor/NoteEditor';
import { draftsOf, NoteSession } from '../notes/editor/session';
import { SheetGrid } from './SheetGrid';
import type { Ctx } from './ProjectsApp';

const parentOf = (path: string) => path.split('/').slice(0, -1).join('/');
const nameOf = (path: string) => path.split('/').pop()!;
const inside = (folder: string, name: string) => (folder ? `${folder}/${name}` : name);
const isNote = (path: string) => /\.md$/i.test(path);
const isSheet = (path: string) => /\.sheet$/i.test(path);
const ending = (path: string) => (isNote(path) ? '.md' : isSheet(path) ? '.sheet' : '');
const shownName = (path: string) => nameOf(path).slice(0, nameOf(path).length - ending(path).length);
const hasHome = (p: Project) => p.notesIn === 'drive' || !!p.notesFolder;

/** A project's notes: its own folder in the Obsidian vault or Google Drive as a tree, with the open note beside it. */
export function ProjectNotes({ project, patch, run }: Pick<Ctx, 'project' | 'patch' | 'run'>) {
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
    return <PickHome project={project} tree={failed ? null : tree} cancel={moving ? () => setMoving(false) : undefined} pick={(home) => run(async () => {
      const row = await api<Project>(`/projects/${project.id}`, { method: 'PATCH', body: home });
      patch((d) => ({ projects: d.projects.map((p) => (p.id === row.id ? row : p)) }));
      setTree(null);
      setMoving(false);
    })} />;
  }
  return <Browser key={`${project.notesIn}:${project.notesFolder}`} project={project} tree={tree} url={url} load={load} run={run} change={() => setMoving(true)} />;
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

type Adding = { kind: 'note' | 'folder' | 'sheet'; in: string } | { kind: 'rename'; path: string } | null;

function Browser({ project, tree, url, load, run, change }: { project: Project; tree: NotesTree; url: string; load: () => Promise<void>; run: Ctx['run']; change: () => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const [folder, setFolder] = useState(''); // where new notes go
  const [shut, setShut] = useState<string[]>([]);
  const [adding, setAdding] = useState<Adding>(null);
  const sessionRef = useRef<NoteSession | null>(null);
  const drive = tree.place === 'drive';
  const linkOf = (path: string) => (drive ? tree.files.find((f) => f.path === path)?.url : obsidianUrl(tree.root!, `${tree.folder}/${path}`));
  const waiting = draftsOf(project.id);

  // A note has to be fully saved before its file moves, or the typing would be sent to a name that is gone.
  const settled = async (path: string) => {
    const s = sessionRef.current;
    if (s && (s.path === path || s.path.startsWith(`${path}/`)) && !(await s.flush())) throw new Error('This note has changes that aren’t saved yet. Try again once it says Saved.');
    if (draftsOf(project.id).some((d) => d === path || d.startsWith(`${path}/`))) throw new Error('A note in there has changes that aren’t saved yet. Open it first.');
  };
  const move = (from: string, to: string) => run(async () => {
    if (from === to) return;
    await settled(from);
    await api(`${url}/move`, { method: 'POST', body: { from, to } });
    const moved = (p: string) => (p === from ? to : p.startsWith(`${from}/`) ? to + p.slice(from.length) : p);
    setOpen((o) => o && moved(o));
    setFolder(moved);
    setShut((s) => s.map(moved));
    await load();
  });
  const remove = (path: string) => run(async () => {
    await settled(path);
    await api(`${url}?${new URLSearchParams({ path })}`, { method: 'DELETE' });
    if (open === path || open?.startsWith(`${path}/`)) setOpen(null);
    if (folder === path || folder.startsWith(`${path}/`)) setFolder(parentOf(path));
    await load();
  });
  const add = (name: string) => run(async () => {
    const what = adding!;
    setAdding(null);
    if (what.kind === 'rename') return move(what.path, inside(parentOf(what.path), name + ending(what.path)));
    const path = inside(what.in, name + { note: '.md', sheet: '.sheet', folder: '' }[what.kind]);
    if (what.kind !== 'note') await api(`${url}/${what.kind}s`, { method: 'POST', body: { path } });
    else await api(`${url}/file`, { method: 'PUT', body: { path, body: '', version: null } });
    await load();
    setShut((s) => s.filter((x) => x !== what.in));
    if (what.kind === 'folder') setFolder(path); else setOpen(path);
  });
  const upload = async (files: FileList, into: string) => {
    for (const file of Array.from(files)) await run(async () => { await uploadFile(`${url}/files?${new URLSearchParams({ path: inside(into, file.name) })}`, file); });
    await load();
  };
  const dropFiles = (into: string) => ({
    onDragOver: (e: React.DragEvent) => { e.preventDefault(); },
    onDrop: (e: React.DragEvent) => { e.preventDefault(); e.stopPropagation(); if (e.dataTransfer.files.length) void upload(e.dataTransfer.files, into); },
  });

  const rows = (parent: string, depth: number): React.ReactNode => {
    const pad = { paddingLeft: 6 + depth * 16 };
    const byName = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
    const tools = (path: string) => (
      <span className="tree-tools">
        <button className="btn g sm icon" aria-label={`Rename ${shownName(path)}`} title="Rename" onClick={() => setAdding({ kind: 'rename', path })}><Pencil size={12} /></button>
        <button className="btn g sm icon" aria-label={`Delete ${shownName(path)}`} title="Delete" onClick={() => void remove(path)}><Trash2 size={12} /></button>
      </span>
    );
    const drag = (path: string) => (e: React.PointerEvent<HTMLElement>) => {
      if ((e.target as HTMLElement).closest('.tree-tools, input')) return;
      startDrag(e, { zone: '[data-folder]', onDrop: (target) => { if (target) void move(path, inside(target.dataset.folder!, nameOf(path))); } });
    };
    return (
      <>
        {adding && adding.kind !== 'rename' && adding.in === parent && <NameRow pad={pad} label={{ note: 'Note name', sheet: 'Sheet name', folder: 'Folder name' }[adding.kind]} save={add} cancel={() => setAdding(null)} />}
        {tree.folders.filter((f) => parentOf(f) === parent).sort(byName).map((f) => (
          <div key={f} data-folder={f} role="treeitem" aria-label={nameOf(f)} aria-selected={folder === f} aria-expanded={!shut.includes(f)} {...dropFiles(f)}>
            {adding?.kind === 'rename' && adding.path === f ? <NameRow pad={pad} label="Folder name" value={nameOf(f)} save={add} cancel={() => setAdding(null)} /> : (
              <div className="tree-row" style={pad} data-on={folder === f || undefined} onPointerDown={drag(f)}>
                <button className="plain" onClick={() => { setFolder(f); setShut(shut.includes(f) ? shut.filter((x) => x !== f) : folder === f ? [...shut, f] : shut); }}>
                  {shut.includes(f) ? <ChevronRight size={13} aria-hidden /> : <ChevronDown size={13} aria-hidden />}<Folder size={14} aria-hidden /><span>{nameOf(f)}</span>
                </button>
                {tools(f)}
              </div>
            )}
            {!shut.includes(f) && <div role="group">{rows(f, depth + 1)}</div>}
          </div>
        ))}
        {tree.files.filter((f) => parentOf(f.path) === parent).sort((a, b) => byName(a.path, b.path)).map(({ path }) => (
          adding?.kind === 'rename' && adding.path === path ? <NameRow key={path} pad={pad} label="Name" value={shownName(path)} save={add} cancel={() => setAdding(null)} /> : (
            <div key={path} className="tree-row" role="treeitem" aria-label={shownName(path)} aria-selected={open === path} data-open={open === path || undefined} style={pad} onPointerDown={drag(path)}>
              <button className="plain" onClick={() => { setOpen(path); setFolder(parent); }}>
                <i />{isImage(typeByName(path) ?? '') ? <ImageIcon size={14} aria-hidden /> : isSheet(path) ? <Sheet size={14} aria-hidden /> : <FileText size={14} aria-hidden />}<span>{shownName(path)}</span>
                {waiting.includes(path) && open !== path && <em title="Has changes that are only on this device">not saved</em>}
              </button>
              {tools(path)}
            </div>
          )
        ))}
      </>
    );
  };

  return (
    <div className="notes-cols">
      <section className="tree" aria-label="Files">
        <div className="tree-head">
          <button className="btn sm" onClick={() => setAdding({ kind: 'note', in: folder })}><Plus size={13} /> Note</button>
          <button className="btn g sm" onClick={() => setAdding({ kind: 'folder', in: folder })}><FolderPlus size={14} /> Folder</button>
          {drive && <button className="btn g sm" onClick={() => setAdding({ kind: 'sheet', in: folder })}><Sheet size={14} /> Sheet</button>}
          {drive && <button className="btn g sm icon" aria-label="Add Docs and Sheets you already have" title="Add Docs and Sheets you already have" onClick={() => void run(async () => { window.location.assign((await api<SignInStart>(`${url}/pick`, { method: 'POST' })).url); })}><FilePlus size={14} /></button>}
          <label className="btn g sm icon" title="Add files"><Upload size={14} aria-hidden /><span className="sr-only">Add files</span><input type="file" multiple className="sr-only" accept=".pdf,.png,.jpg,.jpeg,.gif,.webp,.md,.txt" onChange={(e) => { if (e.target.files?.length) void upload(e.target.files, folder); e.target.value = ''; }} /></label>
        </div>
        <div className="tree-list" role="tree" aria-label="Folders and notes" data-folder="" {...dropFiles('')} onClick={(e) => { if (e.target === e.currentTarget) setFolder(''); }}>
          {rows('', 0)}
          {!tree.files.length && !tree.folders.length && !adding && <span className="sub">Nothing here yet. Add a note or a folder.</span>}
        </div>
        <button className="plain sub tree-home" onClick={change} title="Change where notes live">{tree.root} / {tree.folder}</button>
      </section>
      <article className="note-page" aria-label="Note">
        {!open ? <span className="sub">Pick a note, or make a new one.</span>
          : isNote(open) ? <OpenNote key={open} projectId={project.id} path={open} url={url} drive={drive} link={linkOf(open)} sessionRef={sessionRef} />
            : isSheet(open) ? <SheetGrid key={open} path={open} title={shownName(open)} url={url} link={linkOf(open)} />
            : <FileView path={open} url={`/api/v1${url}/raw?${new URLSearchParams({ path: open })}`} />}
      </article>
    </div>
  );
}

function NameRow({ pad, label, value = '', save, cancel }: { pad: React.CSSProperties; label: string; value?: string; save: (name: string) => Promise<void>; cancel: () => void }) {
  const [name, setName] = useState(value);
  const ok = vaultPath(name.trim()) && !name.includes('/');
  const done = useRef(false);
  const finish = () => {
    if (done.current) return;
    done.current = true;
    if (ok && name.trim() !== value) void save(name.trim()); else cancel();
  };
  return (
    <div className="tree-row" style={pad}>
      <input className="field" autoFocus aria-label={label} placeholder={label} aria-invalid={!!name && !ok} title={name && !ok ? 'Names can’t have < > : " / \\ | ? * or start or end with a dot' : undefined} maxLength={150} value={name} onFocus={(e) => e.target.select()}
        onChange={(e) => setName(e.target.value)} onBlur={finish} onKeyDown={(e) => { if (e.key === 'Enter' && (ok || !name)) finish(); if (e.key === 'Escape') { done.current = true; cancel(); } }} />
    </div>
  );
}

const STATUS = { loading: 'Loading…', saved: 'Saved', saving: 'Saving…', waiting: 'Saved on this device, will sync', clash: 'Needs your choice', error: 'Not saved' };

function OpenNote({ projectId, path, url, drive, link, sessionRef }: { projectId: string; path: string; url: string; drive: boolean; link?: string; sessionRef: React.RefObject<NoteSession | null> }) {
  const [note] = useState(() => new NoteSession(projectId, path, {
    load: () => api<NoteText>(`${url}/file?${new URLSearchParams({ path })}`),
    // Each save already names the text it replaces, so a repeated one can't do harm.
    save: (body, version) => api<NoteText>(`${url}/file`, { method: 'PUT', body: { path, body, version }, idempotent: false }),
  }));
  const [past, setPast] = useState<NoteVersion[] | null>(null);
  const shown = useSyncExternalStore(note.subscribe, note.get, note.get);
  useEffect(() => {
    void note.open();
    sessionRef.current = note;
    return () => { note.close(); if (sessionRef.current === note) sessionRef.current = null; };
  }, [note, sessionRef]);

  return (
    <>
      <div className="page-head">
        <h2>{noteTitle(path)}</h2>
        <span className="sub" role="status" data-state={shown.state}>{STATUS[shown.state]}</span>
        <button className="btn g sm icon" aria-label="Earlier versions" title="Earlier versions" aria-expanded={!!past} onClick={() => (past ? setPast(null) : void api<NoteVersion[]>(`${url}/versions?${new URLSearchParams({ path })}`).then(setPast, () => setPast([])))}><History size={14} /></button>
        {link && <a className="btn g sm icon" aria-label={`Open in ${drive ? 'Google Docs' : 'Obsidian'}`} title={`Open in ${drive ? 'Google Docs' : 'Obsidian'}`} href={link} {...(drive && { target: '_blank', rel: 'noreferrer noopener' })}><ExternalLink size={14} /></a>}
      </div>
      {past && (
        <div className="past" role="group" aria-label="Earlier versions">
          {past.map((v) => <button key={v.id} className="btn g sm" title={v.body.slice(0, 300)} onClick={() => { note.replace(v.body); setPast(null); }}>Go back to {new Date(v.createdAt).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</button>)}
          {!past.length && <span className="sub">No earlier versions yet. LifeOS keeps one as you edit.</span>}
        </div>
      )}
      {shown.message && <span role="alert">{shown.message}</span>}
      {shown.clash ? (
        <div className="clash">
          <b>This note was also changed somewhere else, in the same place.</b>
          {shown.clash.flatMap((p, i) => ('mine' in p ? [
            <div key={i} className="clash-pair"><div><span className="sub">Yours</span><pre>{p.mine || '(deleted)'}</pre></div><div><span className="sub">The other one</span><pre>{p.theirs || '(deleted)'}</pre></div></div>,
          ] : []))}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn p" onClick={() => note.choose('both')}>Keep both</button>
            <button className="btn" onClick={() => note.choose('mine')}>Keep mine</button>
            <button className="btn" onClick={() => note.choose('theirs')}>Keep the other</button>
          </div>
        </div>
      ) : shown.round > 0 && <NoteEditor text={shown.text} round={shown.round} label={noteTitle(path)} onChange={(t) => note.type(t)} />}
    </>
  );
}

function FileView({ path, url }: { path: string; url: string }) {
  const type = typeByName(path);
  return (
    <>
      <div className="page-head"><h2>{nameOf(path)}</h2>{type && <a className="btn g sm icon" aria-label="Open in a new tab" title="Open in a new tab" href={url} target="_blank" rel="noreferrer"><ExternalLink size={14} /></a>}</div>
      {!type && <span className="sub">LifeOS can’t show this kind of file. It is still in the project’s folder.</span>}
      {type && isImage(type) && <img src={url} alt={nameOf(path)} style={{ alignSelf: 'flex-start', maxWidth: '100%', borderRadius: 6 }} />}
      {type && !isImage(type) && <iframe src={url} title={nameOf(path)} className="pdf" style={{ height: '70vh' }} />}
    </>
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
  if (!hasHome(project)) return <span className="sub">To write notes here, pick where this project’s notes live in the Notes tab.</span>;
  if (!row.notePath) return <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => void run(async () => { await link(await make(url)); })}><Plus size={13} /> Add a note</button>;
  return (
    <div className="row-note">
      <OpenNote key={row.notePath} projectId={project.id} path={row.notePath} url={url} drive={drive} link={drive ? tree?.files.find((f) => f.path === row.notePath)?.url : tree?.root ? obsidianUrl(tree.root, `${project.notesFolder}/${row.notePath}`) : undefined} sessionRef={sessionRef} />
      <button className="plain sub" onClick={() => void link(null)} title="The note itself stays in Notes">Take this note off the row</button>
    </div>
  );
}
