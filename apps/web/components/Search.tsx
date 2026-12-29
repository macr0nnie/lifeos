'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Search as SearchIcon } from 'lucide-react';
import { noteTitle, searchWords, type SearchHit, type SearchKind, type VaultList } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { useAppSettings } from '@/lib/app-settings';
import { NAV, pagesFor } from '@/lib/nav';
import { ModKey } from './ModKey';

const PAGES = NAV.flatMap((s) => s.items);
const NOTES_SHOWN = 6;
const PAGE_OF: Record<SearchKind, string> = {
  task: '/tasks', event: '/calendar', project: '/projects', habit: '/habits', content: '/content', learning: '/learning', recipe: '/meals', media: '/downtime', transaction: '/money', wish: '/money',
};
const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

interface Row { key: string; title: string; page: string; href: string; date?: string | null }

// Ctrl/⌘ K: pages, everything with a title, and the names of vault notes.
export function Search() {
  const router = useRouter();
  const { app } = useAppSettings();
  const dialog = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState('');
  const [found, setFound] = useState<{ q: string; hits: SearchHit[]; error?: string }>({ q: '', hits: [] });
  const [notes, setNotes] = useState<string[]>([]);
  const [at, setAt] = useState(0);
  const entered = useRef(''); // Enter pressed before the results for this text came
  const q = text.trim();

  function show() {
    if (dialog.current?.open) return;
    setText('');
    setAt(0);
    entered.current = '';
    dialog.current?.showModal();
    // Without a readable vault there are just no notes to find; the Notes page explains why.
    api<VaultList>('/vault').then((v) => setNotes(v.notes), () => setNotes([]));
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'k') return;
      e.preventDefault();
      show();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!q) return;
    let live = true;
    const wait = setTimeout(() => {
      api<{ hits: SearchHit[] }>(`/search?${new URLSearchParams({ q })}`).then(
        (r) => { if (live) setFound({ q, hits: r.hits }); },
        (e) => { if (live) setFound({ q, hits: [], error: e instanceof Error ? e.message : 'Search did not work' }); },
      );
    }, 150);
    return () => { live = false; clearTimeout(wait); };
  }, [q]);

  const words = searchWords(q);
  const has = (name: string) => words.every((w) => name.toLowerCase().includes(w));
  const link = (page: string, id: string, date?: string | null) => `${page}?${new URLSearchParams({ open: id, ...(date ? { date } : {}) })}`;
  const rows: Row[] = [
    ...pagesFor(app).filter((p) => has(p.label)).map((p) => ({ key: p.href, title: p.label, page: p.href, href: p.href })),
    ...(q ? found.hits : []).map((h) => ({ key: h.kind + h.id, title: h.title, page: PAGE_OF[h.kind], href: link(PAGE_OF[h.kind], h.id, h.date), date: h.date })),
    ...(q ? notes.filter(has).slice(0, NOTES_SHOWN) : []).map((n) => ({ key: `note${n}`, title: noteTitle(n), page: '/notes', href: link('/notes', n) })),
  ];
  const active = Math.min(at, rows.length - 1);
  const go = (row: Row | undefined) => {
    if (!row) return;
    dialog.current?.close();
    router.push(row.href);
  };

  useEffect(() => {
    if (!q || entered.current !== q || found.q !== q) return;
    entered.current = '';
    if (dialog.current?.open) go(rows[active]);
  });

  function onKeyDown(e: React.KeyboardEvent) {
    e.stopPropagation(); // the page behind has its own Escape and letters
    if (e.nativeEvent.isComposing) return;
    const by = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (by && rows.length) {
      e.preventDefault();
      const next = (active + by + rows.length) % rows.length;
      setAt(next);
      document.getElementById(`find-${next}`)?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (!q || found.q === q) go(rows[active]);
      else entered.current = q;
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') e.preventDefault();
  }

  return (
    <>
      <button className="find" aria-label="Search" aria-keyshortcuts="Control+K Meta+K" onClick={show}><SearchIcon size={14} aria-hidden /><span>Search</span><ModKey k="K" /></button>
      <dialog ref={dialog} className="keys find-box" aria-label="Search" onKeyDown={onKeyDown} onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
        <div className="find-in">
          <label className="find-field"><SearchIcon size={16} aria-hidden /><span className="sr-only">Search everything</span>
            <input autoFocus role="combobox" aria-expanded aria-controls="find-list" aria-activedescendant={rows.length ? `find-${active}` : undefined} autoComplete="off" maxLength={100}
              placeholder="Find a task, event, note, page…" value={text} onChange={(e) => { setText(e.target.value); setAt(0); entered.current = ''; }} />
          </label>
          <ul id="find-list" role="listbox" aria-label="Results">
            {rows.map((r, n) => {
              const page = PAGES.find((p) => p.href === r.page)!;
              return (
                <li key={r.key} id={`find-${n}`} role="option" aria-selected={n === active} onPointerMove={() => setAt(n)} onClick={() => go(r)}>
                  <page.icon size={15} aria-hidden /><span className="find-title">{r.title}</span><span className="sub">{r.date && `${day(r.date)} · `}{r.href === r.page ? 'Page' : page.label}</span>
                </li>
              );
            })}
          </ul>
          <div role="status" className="sub find-note">{!q ? '' : found.q !== q ? 'Searching…' : found.error ?? (rows.length ? '' : `Nothing called “${q}”.`)}</div>
        </div>
      </dialog>
    </>
  );
}
