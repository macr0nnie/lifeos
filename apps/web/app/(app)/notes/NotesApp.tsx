'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ExternalLink } from 'lucide-react';
import { noteTitle, obsidianUrl, type NotesTree, type VaultList } from '@lifeos/shared';
import { Toast, type Notice } from '@/components/Toast';
import { api } from '@/lib/client-api';
import { useOpen } from '@/lib/open';
import { NotesBrowser } from './NotesBrowser';
import { VaultNoteView } from './VaultNoteView';
import { useKept } from '@/lib/kept';

const SHOWN = 200;

/** Every note in the vault, with folders and an editor. */
export function NotesApp({ first }: { first: NotesTree }) {
  const [tree, setTree] = useState(first);
  const [wanted, setWanted] = useState<{ path: string } | null>(null);
  const [notice, setNotice] = useState<Notice>('');
  useOpen(true, (path) => setWanted({ path }));
  const load = () => api<NotesTree>('/vault/notes').then((t) => { if (t.root) setTree(t); });
  const run = (request: () => Promise<void>) => request().catch((e: Error) => setNotice(e.message));
  useEffect(() => {
    const again = setInterval(() => { if (document.visibilityState === 'visible') void load().catch(() => undefined); }, 15_000); // folders and notes made in Obsidian
    return () => clearInterval(again);
  }, []);
  return (
    <div className="split"><div className="split-main sheets notes">
      <header className="page-top"><div><h1>Notes</h1><div className="sub">{tree.files.length} {tree.files.length === 1 ? 'file' : 'files'} in {tree.folders.length} {tree.folders.length === 1 ? 'folder' : 'folders'}</div></div></header>
      <NotesBrowser id="vault" tree={tree} url="/vault/notes" load={load} run={run} folded wanted={wanted} />
      <Toast notice={notice} onClose={() => setNotice('')} />
    </div></div>
  );
}

/** For a vault LifeOS can only read, such as one connected through Obsidian itself. */
export function NotesReader({ list, canConnect }: { list: VaultList | null; canConnect: boolean }) {
  const [search, setSearch] = useState('');
  const [path, setPath] = useKept<string | null>('notes.open', null);
  const vault = list?.vault;
  useOpen(true, setPath);

  if (!list || !vault) {
    return (
      <div className="split"><div className="split-main sheets">
        <header className="page-top"><h1>Notes</h1></header>
        <section className="card" aria-label="Connect your vault">
          {!list ? <span role="alert">Your notes can’t be read right now. Obsidian has to be open on your PC. <Link href="/settings/connections">Check the connection</Link>.</span> : !canConnect ? <span>This page shows Obsidian notes from the computer LifeOS runs on, so only its owner can use it. You can keep notes on your <Link href="/projects">projects</Link>.</span> : (
            <>
              <b>No Obsidian vault is connected yet</b>
              <span className="sub">Connect Obsidian with its key in Settings. LifeOS only reads your notes; it never changes them.</span>
              <Link className="btn p" style={{ alignSelf: 'flex-start', textDecoration: 'none' }} href="/settings/connections">Connect Obsidian</Link>
            </>
          )}
        </section>
      </div></div>
    );
  }

  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const found = list.notes.filter((p) => words.every((w) => p.toLowerCase().includes(w)));

  return (
    <div className="split"><div className="split-main sheets notes">
      <header className="page-top"><div><h1>Notes</h1><div className="sub">{list.notes.length} notes in {vault}, read-only here. Edit them in Obsidian.</div></div></header>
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
    </div></div>
  );
}
