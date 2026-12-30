'use client';
/* eslint-disable @next/next/no-img-element -- small previews straight from the photo site */
import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Check } from 'lucide-react';
import { PHOTO_SITES, type Board, type FoundPhoto, type FoundPhotos, type Pin } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { Wall } from './Pins';
import type { Boards } from './useBoards';

export interface PhotoResults extends FoundPhotos { q: string; page: number }

/** The panel for adding pictures: a search on the connected photo site, the other ways (`children`) until it finds something, and what it found. */
export function PhotoSearch({ board, find, boards, results, setResults, children }: {
  board: Board | undefined; find: () => Promise<Board>; boards: Boards; results: PhotoResults | null; setResults: (r: PhotoResults | null) => void; children: ReactNode;
}) {
  const site = boards.data!.photoSite && PHOTO_SITES[boards.data!.photoSite];
  const [q, setQ] = useState(results?.q ?? '');
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState<string[]>([]);
  const saved = new Set(boards.data!.pins.filter((p) => p.boardId === board?.id).map((p) => p.url));

  const search = async (words: string, page: number) => {
    if (!words || busy) return;
    setBusy(true);
    await boards.run(async () => {
      const found = await api<FoundPhotos>(`/boards/photos?${new URLSearchParams({ q: words, page: String(page) })}`);
      const before = page > 1 ? results!.photos : [];
      const have = new Set(before.map((p) => p.url));
      setResults({ q: words, page, more: found.more, photos: [...before, ...found.photos.filter((p) => !have.has(p.url))] });
    });
    setBusy(false);
  };
  const save = async ({ url, src, title, credit }: FoundPhoto) => {
    if (saved.has(url) || saving.includes(url)) return;
    setSaving((xs) => [...xs, url]);
    await boards.run(async () => {
      const { id } = await find();
      boards.putPin(await api<Pin>(`/boards/${id}/pins/photo`, { method: 'POST', body: { url, src, title, credit } }));
    });
    setSaving((xs) => xs.filter((x) => x !== url));
  };
  return (
    <>
      <div className="pin-add">
        {site ? (
          <form role="search" onSubmit={(e) => { e.preventDefault(); void search(q.trim(), 1); }}>
            <input type="search" aria-label={`Search photos on ${site.name}`} maxLength={100} value={q} onChange={(e) => { setQ(e.target.value); if (!e.target.value) setResults(null); }} placeholder={`Search free photos on ${site.name}`} />
            <button type="submit" disabled={busy}>{busy ? 'Searching…' : 'Search'}</button>
          </form>
        ) : <span className="sub" style={{ textAlign: 'center' }}>Want to search free photos here? <Link href="/settings/connections">Connect Pixabay</Link></span>}
        {!results && children}
      </div>
      {site && results && (
        <section className="found" aria-label={`Photos from ${site.name}`}>
          <span className="sub" role="status">{results.photos.length ? 'Press a photo to save it.' : `No photos for “${results.q}”.`} <a href={site.home} target="_blank" rel="noreferrer noopener">Photos provided by {site.name}</a></span>
          <Wall items={results.photos}>
            {(p) => {
              const state = saved.has(p.url) ? 'Saved' : saving.includes(p.url) ? 'Saving…' : 'Save';
              return (
                <div key={p.url} className="pin">
                  <button aria-label={`${state} ${p.title}`} aria-disabled={state !== 'Save'} title={p.title} onClick={() => void save(p)}>
                    <img src={p.thumb} alt="" loading="lazy" style={{ aspectRatio: `${p.width} / ${p.height}`, objectFit: 'cover', background: p.color ?? undefined }} />
                    <span className="pin-save" data-state={state}>{state === 'Saved' && <Check size={14} aria-hidden />}{state}</span>
                  </button>
                  <a href={p.creditUrl} target="_blank" rel="noreferrer noopener" aria-label={`Photo by ${p.credit}`}>{p.credit}</a>
                </div>
              );
            }}
          </Wall>
          {results.more && <button className="btn" disabled={busy} onClick={() => void search(results.q, results.page + 1)}>{busy ? 'Loading…' : 'Show more'}</button>}
        </section>
      )}
    </>
  );
}
