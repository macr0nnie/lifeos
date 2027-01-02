'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ExternalLink } from 'lucide-react';
import { noteTitle, obsidianUrl, type NotesTree, type VaultList } from '@lifeos/shared';
import { Toast, type Notice } from '@/components/Toast';
import { useOpen } from '@/lib/open';
import { NotesBrowser } from './NotesBrowser';
import { VaultNoteView } from './VaultNoteView';
import { useTree } from './useTree';
import { PageWidgets } from '../PageWidgets';
import { CustomizeLink, useCustomizing } from '../layouts';
import { useKept } from '@/lib/kept';

const SHOWN = 200;

type Where = 'vault' | 'drive';
const PLACE = 'notes-place';
const URLS: Record<Where, string> = { vault: '/vault/notes', drive: '/drive/notes' };

/** The Notes page: every note in the Obsidian vault or in LifeOS's folder in Google Drive, with folders and an editor. */
export function NotesApp({ first, list, canConnect, start }: { first: NotesTree | null; list: VaultList | null; canConnect: boolean; start?: Where }) {
  const [where, setWhere] = useState<Where>(start ?? 'vault');
  const [wanted, setWanted] = useState<{ path: string } | null>(null);
  const [notice, setNotice] = useState<Notice>('');
  const pick = (to: Where) => {
    setWhere(to);
    try { localStorage.setItem(PLACE, to); } catch { /* storage is off; the choice lasts until you leave */ }
  };
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the first render has to match the server's
      if (!start && localStorage.getItem(PLACE) === 'drive') setWhere('drive');
    } catch { /* storage is off */ }
  }, [start]);
  useOpen(true, (path) => { setWhere('vault'); setWanted({ path }); });
  const place = useTree(URLS[where], where === 'vault' ? first : null);
  const { tree, failed } = place;
  const run = (request: () => Promise<unknown>) => request().catch((e: Error) => setNotice(e.message));
  const editable = !!tree?.root && tree.writable;
  const app = where === 'drive' ? tree?.url : tree?.root ? `obsidian://open?vault=${encodeURIComponent(tree.root)}` : undefined;
  const { customizing } = useCustomizing();
  const files = tree?.files.length ?? 0, folders = tree?.folders.length ?? 0;
  return (
    <div className="split"><div className="split-main sheets notes">
      <PageWidgets page="notes" title="Notes" look="cards" head={(
      <header className="page-top">
        <div><h1>Notes</h1>{editable && <div className="sub">{files} {files === 1 ? 'file' : 'files'} in {folders} {folders === 1 ? 'folder' : 'folders'}</div>}</div>
        <div className="seg-group" role="group" aria-label="Where your notes are">
          {([['vault', 'Obsidian'], ['drive', 'Google Drive']] as const).map(([id, name]) => <button key={id} className="pill" aria-pressed={where === id} onClick={() => pick(id)}>{name}</button>)}
        </div>
        {app && <a className="btn" href={app} {...(where === 'drive' && { target: '_blank', rel: 'noreferrer noopener' })}>Open {where === 'drive' ? 'Google Drive' : 'Obsidian'} <ExternalLink size={14} aria-hidden /></a>}
        <CustomizeLink />
      </header>
      )} parts={{
        // A second open editor would save over the first, so Customize shows only where your notes go.
        notes: customizing ? <section className="card"><b>Your notes</b><span className="sub">The list of notes and the one you have open.</span></section> : <div className="part-rows">{tree && editable ? <NotesBrowser key={where} id={where} tree={tree} place={place} url={URLS[where]} run={run} folded wanted={where === 'vault' ? wanted : null} />
        : where === 'vault' ? <NotesReader list={list} canConnect={canConnect} wanted={wanted?.path} />
          : !failed ? <p className="sub">Loading…</p> : (
            <section className="card" aria-label="Google Drive">
              <span role="alert">{failed}</span>
              <span className="sub">Notes in Google Drive are Google Docs in a folder named LifeOS. Changes go both ways, and you can add Docs you already have.</span>
              <div style={{ display: 'flex', gap: 8 }}><Link className="btn p" style={{ textDecoration: 'none' }} href="/settings/connections">Connect Google Drive</Link><button className="btn" onClick={() => void place.load().catch(() => undefined)}>Try again</button></div>
            </section>
          )}</div>,
      }} />
      <Toast notice={notice} onClose={() => setNotice('')} />
    </div></div>
  );
}

/** For a vault LifeOS can only read, such as one connected through Obsidian itself. */
function NotesReader({ list, canConnect, wanted }: { list: VaultList | null; canConnect: boolean; wanted?: string }) {
  const [search, setSearch] = useState('');
  const [path, setPath] = useKept<string | null>('notes.open', null);
  const vault = list?.vault;
  const [seen, setSeen] = useState<string>();
  if (wanted && wanted !== seen) {
    setSeen(wanted);
    setPath(wanted);
  }

  if (!list || !vault) {
    return (
        <section className="card" aria-label="Connect your vault">
          {!list ? <span role="alert">Your notes can’t be read right now. Obsidian has to be open on your PC. <Link href="/settings/connections">Check the connection</Link>.</span> : !canConnect ? <span>This page shows Obsidian notes from the computer LifeOS runs on, so only its owner can use it. You can keep yours in Google Drive.</span> : (
            <>
              <b>No Obsidian vault is connected yet</b>
              <span className="sub">Connect Obsidian with its key in Settings. LifeOS only reads your notes; it never changes them.</span>
              <Link className="btn p" style={{ alignSelf: 'flex-start', textDecoration: 'none' }} href="/settings/connections">Connect Obsidian</Link>
            </>
          )}
        </section>
    );
  }

  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const found = list.notes.filter((p) => words.every((w) => p.toLowerCase().includes(w)));

  return (
    <>
      <p className="sub">{list.notes.length} notes in {vault}, read-only here. Edit them in Obsidian.</p>
      <div className="notes-cols">
        <section className="card" aria-label="Vault notes">
          <label><span className="sr-only">Find a note by title</span><input type="search" className="field" style={{ width: '100%' }} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Find a note by title or folder" /></label>
          <div className="notes-list">
            {found.slice(0, SHOWN).map((p) => (
              <button key={p} className="plain" aria-current={p === path} onClick={() => setPath(p)}>
                {noteTitle(p)}
                {p.includes('/') && <span className="sub">{p.slice(0, p.lastIndexOf('/'))}</span>}
              </button>
            ))}
          </div>
          {!found.length && <span className="sub">{list.notes.length ? 'No note matches that.' : 'This vault has no notes yet.'}</span>}
          {found.length > SHOWN && <span className="sub">{found.length - SHOWN} more. Type to narrow it down.</span>}
        </section>
        <article className="card" aria-label="Note">
          {!path ? <span className="sub">Pick a note to read it here.</span> : (
            <>
              <div className="notes-head"><b>{noteTitle(path)}</b><a className="btn g sm" href={obsidianUrl(vault, path)}>Open in Obsidian <ExternalLink size={12} /></a></div>
              <VaultNoteView path={path} vault={vault} />
            </>
          )}
        </article>
      </div>
    </>
  );
}
