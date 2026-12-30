'use client';
/* eslint-disable @next/next/no-img-element -- private files behind the session cookie, which Next's image optimizer can't fetch */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronDown, ChevronLeft, ChevronRight, ExternalLink, FilePlus, FileText, FolderPlus, History, Image as ImageIcon, Pencil, Plus, Sheet, Trash2, Upload } from 'lucide-react';
import { isImage, linkFinder, noteTitle, obsidianUrl, typeByName, vaultPath, type NoteFound, type NotesTree, type NoteText, type NoteVersion, type SignInStart } from '@lifeos/shared';
import { InlineTitle } from '@/components/InlineTitle';
import { api, uploadFile } from '@/lib/client-api';
import { startDrag } from '@/lib/drag';
import { useKept } from '@/lib/kept';
import { NoteEditor, type NoteLinks } from './editor/NoteEditor';
import { draftsOf, NoteSession } from './editor/session';
import { SheetGrid } from '../projects/SheetGrid';
import './notes.css';

const parentOf = (path: string) => path.split('/').slice(0, -1).join('/');
const nameOf = (path: string) => path.split('/').pop()!;
const inside = (folder: string, name: string) => (folder ? `${folder}/${name}` : name);
const isNote = (path: string) => /\.md$/i.test(path);
const isSheet = (path: string) => /\.sheet$/i.test(path);
const ending = (path: string) => (isNote(path) ? '.md' : isSheet(path) ? '.sheet' : '');
const shownName = (path: string) => nameOf(path).slice(0, nameOf(path).length - ending(path).length);

type Adding = { kind: 'note' | 'folder' | 'sheet'; in: string } | { kind: 'rename'; path: string } | null;

type Run = (request: () => Promise<void>) => Promise<void>;

/**
 * Folders, search and recent notes, with the open note beside them. `id` names the place on this device (a project, or the whole vault)
 * and `url` serves its files. `wanted` is a note to open from outside, such as a search result.
 * With a `title` it is a section of a page: the files take the whole width, and so does an open note, with a way `back`.
 */
export function NotesBrowser({ id, tree, url, load, run, folded = false, wanted, title, back = 'All notes', children }: { id: string; tree: NotesTree; url: string; load: () => Promise<void>; run: Run; folded?: boolean; wanted?: { path: string } | null; title?: string; back?: string; children?: React.ReactNode }) {
  const [open, setOpenPath] = useKept<string | null>(`notes.${id}.open`, null);
  const [folder, setFolder] = useKept(`notes.${id}.folder`, ''); // where new notes go
  const [shut, setShut] = useKept<string[]>(`notes.${id}.shut`, folded ? tree.folders : []);
  const [recent, setRecent] = useState(() => recentIn(id));
  const [adding, setAdding] = useState<Adding>(null);
  const sessionRef = useRef<NoteSession | null>(null);
  const drive = tree.place === 'drive';
  const linkOf = (path: string) => (drive ? tree.files.find((f) => f.path === path)?.url : obsidianUrl(tree.root!, tree.folder ? `${tree.folder}/${path}` : path));
  const waiting = draftsOf(id);
  const setOpen = (path: string) => {
    setOpenPath(path);
    setFolder(parentOf(path));
    setShut((s) => s.filter((f) => !path.startsWith(`${f}/`)));
    setRecent(remember(id, path));
    if (!tree.files.some((f) => f.path === path)) void run(load); // made somewhere else a moment ago
  };
  const [seen, setSeen] = useState<typeof wanted>(null);
  if (wanted && wanted !== seen) {
    setSeen(wanted);
    setOpen(wanted.path);
  }

  // A note has to be fully saved before its file moves, or the typing would be sent to a name that is gone.
  const settled = async (path: string) => {
    const s = sessionRef.current;
    if (s && (s.path === path || s.path.startsWith(`${path}/`)) && !(await s.flush())) throw new Error('This note has changes that aren’t saved yet. Try again once it says Saved.');
    if (draftsOf(id).some((d) => d === path || d.startsWith(`${path}/`))) throw new Error('A note in there has changes that aren’t saved yet. Open it first.');
  };
  const move = (from: string, to: string) => run(async () => {
    if (from === to) return;
    await settled(from);
    await api(`${url}/move`, { method: 'POST', body: { from, to } });
    const moved = (p: string) => (p === from ? to : p.startsWith(`${from}/`) ? to + p.slice(from.length) : p);
    setOpenPath((o) => o && moved(o));
    setRecent((r) => keepRecent(id, r.map(moved)));
    setFolder(moved);
    setShut((s) => s.map(moved));
    await load();
  });
  const remove = (path: string) => run(async () => {
    await settled(path);
    await api(`${url}?${new URLSearchParams({ path })}`, { method: 'DELETE' });
    if (open === path || open?.startsWith(`${path}/`)) setOpenPath(null);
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
    const pad = { paddingLeft: 6 + depth * 14 };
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
              <div className="tree-row" style={pad} data-on={(folder === f && parentOf(open ?? '') !== f) || undefined} onPointerDown={drag(f)}>
                <button className="plain" onClick={() => { setFolder(f); setShut(shut.includes(f) ? shut.filter((x) => x !== f) : [...shut, f]); }}>
                  {shut.includes(f) ? <ChevronRight size={14} aria-hidden /> : <ChevronDown size={14} aria-hidden />}<span>{nameOf(f)}</span>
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
              <button className="plain" onClick={() => setOpen(path)}>
                {isImage(typeByName(path) ?? '') ? <ImageIcon size={14} aria-hidden /> : isSheet(path) ? <Sheet size={14} aria-hidden /> : <FileText size={14} aria-hidden />}<span>{shownName(path)}</span>
                {waiting.includes(path) && open !== path && <em title="Has changes that are only on this device">not saved</em>}
              </button>
              {tools(path)}
            </div>
          )
        ))}
      </>
    );
  };

  const files = tree.files.map((f) => f.path);
  const seenLately = recent.filter((p) => p !== open && files.includes(p)).slice(0, RECENT);
  return (
    <div className="notes-cols" data-reading={!!open || undefined} data-section={!!title || undefined}>
      <section className="tree" aria-label="Files">
        {title && <h2>{title}</h2>}
        <NoteSearch url={url} open={open} pick={setOpen}>
          <div className="tree-head">
            <button className="btn sm" onClick={() => setAdding({ kind: 'note', in: folder })}><Plus size={13} /> New note</button>
            <button className={`btn g sm${title ? '' : ' icon'}`} aria-label="New folder" title="New folder" onClick={() => setAdding({ kind: 'folder', in: folder })}><FolderPlus size={15} />{title && ' New folder'}</button>
            {drive && <button className="btn g sm icon" aria-label="New Google Sheet" title="New Google Sheet" onClick={() => setAdding({ kind: 'sheet', in: folder })}><Sheet size={15} /></button>}
            {drive && <button className="btn g sm icon" aria-label="Add Docs and Sheets you already have" title="Add Docs and Sheets you already have" onClick={() => void run(async () => { window.location.assign((await api<SignInStart>(`${url}/pick`, { method: 'POST' })).url); })}><FilePlus size={15} /></button>}
            <label className="btn g sm icon" title="Add files"><Upload size={15} aria-hidden /><span className="sr-only">Add files</span><input type="file" multiple className="sr-only" accept=".pdf,.png,.jpg,.jpeg,.gif,.webp,.md,.txt" onChange={(e) => { if (e.target.files?.length) void upload(e.target.files, folder); e.target.value = ''; }} /></label>
          </div>
          {seenLately.length > 0 && (open || title) && (
            <div className="tree-recent" role="group" aria-label="Recent">
              <span className="lab">Recent</span>
              {seenLately.map((p) => <button key={p} className="plain" onClick={() => setOpen(p)}>{shownName(p)}</button>)}
            </div>
          )}
          <div className="tree-list" role="tree" aria-label="Folders and notes" data-folder="" {...dropFiles('')} onClick={(e) => { if (e.target === e.currentTarget) setFolder(''); }}>
            {rows('', 0)}
            {!tree.files.length && !tree.folders.length && !adding && <span className="sub">Nothing here yet. Add a note or a folder.</span>}
          </div>
          {children}
        </NoteSearch>
      </section>
      <article className="note-page" aria-label="Note">
        {open && <button className="btn g sm notes-back" onClick={() => setOpenPath(null)}><ChevronLeft size={14} aria-hidden /> {back}</button>}
        {!open ? (
          <div className="note-empty">
            <h2>{seenLately.length ? 'Pick up where you left off' : files.length ? 'Your notes' : 'No notes yet'}</h2>
            {!title && files.length > 0 && <div className="note-tiles" role="group" aria-label={seenLately.length ? 'Recent' : 'Your notes'}>{(seenLately.length ? seenLately : files.slice(0, 12)).map((p) => <button key={p} className="plain" onClick={() => setOpen(p)}><b>{shownName(p)}</b><span className="sub">{parentOf(p) || 'Not in a folder'}</span></button>)}</div>}
            <p className="sub">Pick a note, or make a new one.</p>
          </div>
        )
          : isNote(open) ? <OpenNote key={open} id={id} path={open} url={url} tree={tree} link={linkOf(open)} sessionRef={sessionRef} run={run} load={load} openHere={setOpen} rename={(name) => void move(open, inside(parentOf(open), `${name}.md`))} />
            : isSheet(open) ? <SheetGrid key={open} path={open} title={shownName(open)} url={url} link={linkOf(open)} />
            : <FileView path={open} url={`/api/v1${url}/raw?${new URLSearchParams({ path: open })}`} />}
      </article>
    </div>
  );
}

const RECENT = 4;
const keepRecent = (id: string, paths: string[]) => {
  try { localStorage.setItem(`notes-recent:${id}`, JSON.stringify(paths)); } catch { /* storage is off; the list lasts until you leave */ }
  return paths;
};
const recentIn = (id: string): string[] => {
  try { return JSON.parse(localStorage.getItem(`notes-recent:${id}`) ?? '[]') as string[]; } catch { return []; }
};
const remember = (id: string, path: string) => keepRecent(id, [path, ...recentIn(id).filter((p) => p !== path)].slice(0, 12));

/** Looks in titles and in the notes themselves. What it wraps shows while nothing is typed. */
function NoteSearch({ url, open, pick, children }: { url: string; open: string | null; pick: (path: string) => void; children: React.ReactNode }) {
  const [text, setText] = useState('');
  const [found, setFound] = useState<{ q: string; notes: NoteFound[]; error?: string }>({ q: '', notes: [] });
  const q = text.trim();
  useEffect(() => {
    if (!q) return;
    let live = true;
    const wait = setTimeout(() => api<NoteFound[]>(`${url}/search?${new URLSearchParams({ q })}`).then((notes) => live && setFound({ q, notes }), (e: Error) => live && setFound({ q, notes: [], error: e.message })), 200);
    return () => { live = false; clearTimeout(wait); };
  }, [q, url]);
  return (
    <>
      <input type="search" className="field" aria-label="Search notes" placeholder="Search notes" maxLength={200} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setText(''); }} />
      {!q ? children : (
        <div className="found" role="group" aria-label="Notes found">
          {found.notes.map(({ path, around }) => (
            <button key={path} className="plain" aria-current={open === path} onClick={() => pick(path)}>
              <b>{shownName(path)}</b>{parentOf(path) && <span className="sub">{parentOf(path)}</span>}{around && <span>{around}</span>}
            </button>
          ))}
          {!found.notes.length && <span className="sub" role={found.error ? 'alert' : undefined}>{found.error ?? (found.q === q ? 'No note has that.' : 'Searching…')}</span>}
        </div>
      )}
    </>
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

/** One note, saved as you type. `openHere` opens another file of the same place; anything else opens on the Notes page. */
export function OpenNote({ id, path, url, tree, link, sessionRef, run, load, openHere, rename }: { id: string; path: string; url: string; tree: NotesTree | null; link?: string; sessionRef: React.RefObject<NoteSession | null>; run: Run; load?: () => Promise<void>; openHere?: (path: string) => void; rename?: (name: string) => void }) {
  const router = useRouter();
  const [note] = useState(() => new NoteSession(id, path, {
    load: () => api<NoteText>(`${url}/file?${new URLSearchParams({ path })}`),
    // Each save already names the text it replaces, so a repeated one can't do harm.
    save: (body, version) => api<NoteText>(`${url}/file`, { method: 'PUT', body: { path, body, version }, idempotent: false }),
  }));
  const [past, setPast] = useState<NoteVersion[] | null>(null);
  const [linked, setLinked] = useState<string[]>([]);
  const shown = useSyncExternalStore(note.subscribe, note.get, note.get);
  useEffect(() => {
    void note.open();
    sessionRef.current = note;
    return () => { note.close(); if (sessionRef.current === note) sessionRef.current = null; };
  }, [note, sessionRef]);

  // Links and pictures are looked up in the whole vault, even from a project's folder. A Google Doc has neither.
  const drive = tree?.place === 'drive';
  const folder = tree?.folder ? `${tree.folder}/` : '';
  const from = tree && !drive ? folder + path : null;
  useEffect(() => {
    let live = true;
    if (from) void api<string[]>(`/vault/notes/linked?${new URLSearchParams({ path: from })}`).then((l) => live && setLinked(l), () => undefined);
    return () => { live = false; };
  }, [from]);
  const openAny = (full: string) => {
    if (openHere && full.startsWith(folder)) openHere(full.slice(folder.length));
    else router.push(`/notes?${new URLSearchParams({ open: full })}`);
  };
  const links: NoteLinks | null = !from ? null : {
    notes: tree!.files.map((f) => f.path).filter((p) => isNote(p) && p !== path),
    show: (file) => `/api/v1/vault/notes/picture?${new URLSearchParams({ from, file })}`,
    open: (file) => void run(async () => openAny((await api<{ path: string }>(`/vault/notes/find?${new URLSearchParams({ from, file })}`)).path)),
    to: (other) => {
      const paths = tree!.files.map((f) => f.path);
      return linkFinder(paths)(path, noteTitle(other)) === other ? `[[${noteTitle(other)}]]` : `[[${folder}${other.replace(/\.md$/i, '')}|${noteTitle(other)}]]`;
    },
    add: async (picture) => {
      const dot = picture.name.lastIndexOf('.');
      const [stem, ext] = [picture.name.slice(0, dot).replace(/[[\]|#^<>:"/\\?*]/g, ' ').trim() || 'Picture', picture.name.slice(dot)];
      const has = (name: string) => tree!.files.some((f) => nameOf(f.path).toLowerCase() === name.toLowerCase());
      let name = stem + ext;
      for (let n = 2; has(name); n++) name = `${stem} ${n}${ext}`;
      let raw: string | null = null;
      await run(async () => {
        await uploadFile(`${url}/files?${new URLSearchParams({ path: inside(parentOf(path), name) })}`, picture);
        raw = `![[${name}]]`;
        await load?.();
      });
      return raw;
    },
  };

  return (
    <>
      <div className="page-head">
        <h2>{rename ? <InlineTitle value={noteTitle(path)} label="Note title" onSave={(name) => { if (vaultPath(name) && !name.includes('/')) rename(name); else void run(async () => { throw new Error('Names can’t have < > : " / \\ | ? * or start or end with a dot'); }); }} /> : noteTitle(path)}</h2>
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
      ) : shown.round > 0 && (drive || tree) && <NoteEditor text={shown.text} round={shown.round} label={noteTitle(path)} onChange={(t) => note.type(t)} links={links} />}
      {linked.length > 0 && (
        <div className="linked" role="group" aria-label="Notes that link here">
          <span className="lab">Notes that link here</span>
          {linked.map((p) => <button key={p} className="btn g sm" title={p} onClick={() => openAny(p)}><FileText size={13} aria-hidden /> {noteTitle(p)}</button>)}
        </div>
      )}
    </>
  );
}

function FileView({ path, url }: { path: string; url: string }) {
  const type = typeByName(path);
  return (
    <>
      <div className="page-head"><h2>{nameOf(path)}</h2>{type && <a className="btn g sm icon" aria-label="Open in a new tab" title="Open in a new tab" href={url} target="_blank" rel="noreferrer"><ExternalLink size={14} /></a>}</div>
      {!type && <span className="sub">LifeOS can’t show this kind of file. It is still in its folder.</span>}
      {type && isImage(type) && <img src={url} alt={nameOf(path)} style={{ alignSelf: 'flex-start', maxWidth: '100%', borderRadius: 6 }} />}
      {type && !isImage(type) && <iframe src={url} title={nameOf(path)} className="pdf" style={{ height: '70vh' }} />}
    </>
  );
}
