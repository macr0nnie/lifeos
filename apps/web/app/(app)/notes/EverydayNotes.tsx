'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ExternalLink, FolderOpen } from 'lucide-react';
import type { NotesTree, SignInStart, VaultList } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { NotesApp, NotesReader } from './NotesApp';

export type VaultCatalog = Pick<NotesTree, 'root' | 'writable' | 'folders'>;
type Source = { kind: 'vault'; name: string; folder: string } | { kind: 'drive'; id: string };
type DriveItem = { id: string; name: string; mimeType: string };
type DriveFolder = { id: string; name: string; files: DriveItem[]; more: boolean };
type DriveCatalog = { connected: boolean; folders: { id: string; name: string }[]; more?: boolean };
const GOOGLE_FOLDER = 'application/vnd.google-apps.folder';
const scopeOf = (folder: string) => btoa(Array.from(new TextEncoder().encode(folder), b => String.fromCharCode(b)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const urlOf = (name: string, folder: string) => folder ? `/vault/notes/in/${scopeOf(name + '\n' + folder)}` : '/vault/notes';
const keyOf = (s: Source) => s.kind === 'drive' ? `drive:${s.id}` : `${s.name}:${s.folder}`;
const within = (path: string, folder: string) => !folder || path.startsWith(`${folder}/`);
const viewUrl = (id: string, type?: string) => type === GOOGLE_FOLDER ? `https://drive.google.com/drive/folders/${encodeURIComponent(id)}` : `https://drive.google.com/open?id=${encodeURIComponent(id)}`;

/** A view preference, not a move/import operation. Selection is private to the signed-in user on this browser. */
export function EverydayNotes({ catalogue, list, owner, userId }: { catalogue: VaultCatalog | null; list: VaultList | null; owner: boolean; userId: string }) {
  const [source, setSource] = useState<Source | null>(null);
  const [tree, setTree] = useState<NotesTree | null>(null);
  const [drive, setDrive] = useState<DriveFolder | null>(null);
  const [choices, setChoices] = useState<DriveCatalog | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const leaveRef = useRef<(() => Promise<boolean>) | null>(null);
  const storageKey = `lifeos-notes-source:${userId}`;
  const vault = catalogue?.root ?? list?.vault ?? null;
  const folders = catalogue?.root ? catalogue.folders : [...new Set((list?.notes ?? []).flatMap(path => path.split('/').slice(0, -1).map((_, i, parts) => parts.slice(0, i + 1).join('/'))))];
  const valid = (value: Source | null) => value && (value.kind === 'drive' ? typeof value.id === 'string' && /^[A-Za-z0-9_-]{1,200}$/.test(value.id) : (value.kind === 'vault' && value.name === vault && (!value.folder || folders.includes(value.folder)))) ? value : null;
  useEffect(() => {
    let live = true;
    // Local storage and the callback URL are browser-only; synchronize after hydration.
    void Promise.resolve().then(() => {
    if (!live) return;
    let selected: Source | null = null;
    try { selected = valid(JSON.parse(localStorage.getItem(storageKey) ?? 'null')); } catch { /* preferences are optional */ }
    const params = new URLSearchParams(window.location.search);
    const picked = params.get('driveFolder');
    const explicitlyOpened = params.has('open');
    if (picked && /^[A-Za-z0-9_-]{1,200}$/.test(picked)) {
      params.delete('driveFolder');
      window.history.replaceState(null, '', `${window.location.pathname}${params.size ? `?${params}` : ''}`);
      void choose({ kind: 'drive', id: picked });
    } else {
      // Do not show the second-brain vault by default before an everyday folder is selected.
      if (selected) setSource(selected);
      else if (vault && explicitlyOpened) setSource({ kind: 'vault', name: vault, folder: '' });
      else setChoosing(true);
    }
    setReady(true);
    });
    return () => { live = false; };
    // Initial preference is loaded once per page. Actual switches are explicitly validated before replacing it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const reload = async (next: Source) => {
    if (next.kind === 'drive') return { drive: await api<DriveFolder>(`/vault/notes/drive-folder/${next.id}`), tree: null };
    if (!catalogue?.root || !catalogue.writable) return { drive: null, tree: null };
    const t = await api<NotesTree>(urlOf(next.name, next.folder));
    if (t.root !== next.name || !t.writable) throw new Error('That vault folder is no longer available. Choose another source.');
    return { tree: t, drive: null };
  };
  useEffect(() => {
    if (!source) return;
    let live = true;
    void reload(source).then(result => { if (live) { setTree(result.tree); setDrive(result.drive); } }, (e: Error) => { if (live) setError(e.message); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source]);
  useEffect(() => {
    if (!choosing) return;
    let live = true;
    void api<DriveCatalog>('/vault/notes/drive-folders').then(c => { if (live) setChoices(c); }, () => { if (live) setChoices(null); });
    return () => { live = false; };
  }, [choosing]);
  async function canLeave() {
    if (!leaveRef.current || await leaveRef.current()) return true;
    setError('Your current notes still have unsaved changes. Save or resolve them before switching sources.');
    return false;
  }
  async function choose(next: Source) {
    setBusy(true); setError('');
    try {
      if (!await canLeave()) return;
      const result = await reload(next);
      if (!await canLeave()) return;
      setTree(result.tree); setDrive(result.drive); setSource(next); setChoosing(false);
      try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* selection lasts for this page */ }
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function pickDrive() {
    setBusy(true); setError('');
    try {
      if (!await canLeave()) return;
      window.location.assign((await api<SignInStart>('/vault/notes/drive-pick', { method: 'POST' })).url);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  const header = <section className="card notes-source" aria-label="Everyday notes source">
    <div className="notes-source-line"><FolderOpen size={18} aria-hidden /><div className="notes-source-name"><b>{source?.kind === 'drive' ? `Google Drive${drive ? ` · ${drive.name}` : ''}` : source ? `Obsidian · ${source.name}${source.folder ? ` / ${source.folder}` : ' / Entire vault'}` : 'Choose where everyday notes live'}</b><span className="sub">A source view only. Switching will not move or copy notes.</span></div><button className="btn sm" aria-expanded={choosing} onClick={() => setChoosing(v => !v)}>{choosing ? 'Close' : 'Change source'}</button></div>
    {choosing && <div className="notes-source-options">
      {vault && <label>Obsidian folder<select className="field" disabled={busy} value={source?.kind === 'vault' ? source.folder : '__choose'} onChange={e => { if (e.target.value !== '__choose') void choose({ kind: 'vault', name: vault, folder: e.target.value }); }}><option value="__choose" disabled>Choose a folder</option><option value="">Entire vault</option>{[...folders].sort().map(f => <option key={f}>{f}</option>)}</select><span className="sub">Only the connected vault is available. <Link href="/settings/connections">Change Obsidian connection</Link>.</span></label>}
      {!vault && <span className="sub">{owner ? 'No Obsidian vault is connected. ' : 'Obsidian notes come from the computer LifeOS runs on, so only its owner can use it. '}<Link href="/settings/connections">Connection settings</Link></span>}
      <div><b>Google Drive folder</b>{choices?.folders.length ? <select aria-label="Google Drive folder" className="field" disabled={busy} value={source?.kind === 'drive' ? source.id : ''} onChange={e => { if (e.target.value) void choose({ kind: 'drive', id: e.target.value }); }}><option value="">Choose an authorized folder</option>{choices.folders.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select> : null}<button className="btn sm" disabled={busy} onClick={() => void pickDrive()}>Pick a folder in Google Drive</button><span className="sub">LifeOS can list only files already authorized by Google. Open and edit them in Drive. <Link href="/settings/connections">Connection settings</Link>.</span></div>
    </div>}
    {error && <span role="alert" className="sub">{error}</span>}
  </section>;
  if (!ready) return <div className="split"><div className="split-main notes"><h1>Notes</h1><p className="sub">Loading notes source…</p></div></div>;
  if (source?.kind === 'vault' && tree && tree.root === source.name && (tree.folder ?? '') === source.folder) return <NotesApp key={keyOf(source)} id={source.folder ? `vault-scope-${scopeOf(source.name + '/' + source.folder)}` : 'vault'} first={tree} url={urlOf(source.name, source.folder)} leaveRef={leaveRef} header={header} />;
  if (source?.kind === 'vault' && !catalogue?.writable) return <NotesReader key={keyOf(source)} id={keyOf(source)} list={list && { ...list, notes: list.notes.filter(n => within(n, source.folder)) }} canConnect={owner} header={header} />;
  return <div className="split"><div className="split-main notes"><h1>Notes</h1>{header}{source?.kind === 'drive' && drive?.id === source.id ? <section className="card" aria-label="Google Drive files"><div className="notes-head"><b>{drive.name}</b><a className="btn g sm" href={viewUrl(drive.id, GOOGLE_FOLDER)} target="_blank" rel="noreferrer">Open folder <ExternalLink size={12} /></a></div><div className="notes-list">{drive.files.map(f => <a key={f.id} className="btn g sm" href={viewUrl(f.id, f.mimeType)} target="_blank" rel="noreferrer">{f.name} <ExternalLink size={12} /></a>)}</div>{!drive.files.length && <span className="sub">No individually authorized files are visible here. Open the folder in Drive to see all its contents.</span>}{drive.more && <span className="sub">More files are available in Google Drive.</span>}</section> : <p className="sub">{error ? 'Choose another source or check the connection.' : source ? 'Loading selected source…' : 'Select your everyday notes folder above.'}</p>}</div></div>;
}
