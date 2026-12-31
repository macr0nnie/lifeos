'use client';
/* eslint-disable @next/next/no-img-element -- small previews straight from the photo site */
import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Check } from 'lucide-react';
import { PHOTO_SITES, type Board, type FoundPhoto, type FoundPhotos, type PhotoSite, type Pin } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { useKept } from '@/lib/kept';
import { Wall } from './Pins';
import type { Boards } from './useBoards';

export interface PhotoResults extends FoundPhotos { q: string; page: number }

/** The panel for adding pictures: a search on a connected photo site, the other ways (`children`) until it finds something, and what it found. */
export function PhotoSearch({ board, find, boards, results, setResults, children }: {
  board: Board | undefined; find: () => Promise<Board>; boards: Boards; results: PhotoResults | null; setResults: (r: PhotoResults | null) => void; children: ReactNode;
}) {
  const sites = boards.data!.photoSites;
  const [chosen, setChosen] = useKept<PhotoSite | null>('pins.site', null);
  const from = chosen && sites.includes(chosen) ? chosen : sites[0];
  const site = from && PHOTO_SITES[from];
  const google = from === 'serpapi';
  // Several pictures from Google can share one page, so its address doesn't say which of them were saved.
  const [copied, setCopied] = useKept<string[]>('pins.copied', []);
  const [q, setQ] = useState(results?.q ?? '');
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState<string[]>([]);
  const pages = new Set(boards.data!.pins.filter((p) => p.boardId === board?.id).map((p) => p.url));
  const isSaved = (p: FoundPhoto) => (google ? copied.includes(p.src) : pages.has(p.url));

  const search = async (words: string, page: number) => {
    if (!words || busy) return;
    setBusy(true);
    await boards.run(async () => {
      const found = await api<FoundPhotos>(`/boards/photos?${new URLSearchParams({ site: from!, q: words, page: String(page) })}`);
      const before = page > 1 ? results!.photos : [];
      const have = new Set(before.map((p) => p.src));
      setResults({ q: words, page, more: found.more, photos: [...before, ...found.photos.filter((p) => !have.has(p.src))] });
    });
    setBusy(false);
  };
  const save = async (photo: FoundPhoto) => {
    const { url, src, title, credit } = photo;
    if (isSaved(photo) || saving.includes(src)) return;
    setSaving((xs) => [...xs, src]);
    await boards.run(async () => {
      const { id } = await find();
      boards.putPin(await api<Pin>(`/boards/${id}/pins/photo`, { method: 'POST', body: { site: from, url, src, title, credit } }));
      setCopied((xs) => [...xs, src]);
    });
    setSaving((xs) => xs.filter((x) => x !== src));
  };
  return (
    <>
      <div className="pin-add">
        {sites.length > 1 && (
          <div className="seg-group" role="group" aria-label="Where to search">
            {sites.map((s) => <button key={s} className="pill" aria-pressed={s === from} disabled={busy} onClick={() => { setChosen(s); setResults(null); }}>{PHOTO_SITES[s].name}</button>)}
          </div>
        )}
        {site ? (
          <form role="search" onSubmit={(e) => { e.preventDefault(); void search(q.trim(), 1); }}>
            <input type="search" aria-label={google ? 'Search Google Images' : `Search photos on ${site.name}`} maxLength={100} value={q} onChange={(e) => { setQ(e.target.value); if (!e.target.value) setResults(null); }} placeholder={google ? 'Search Google Images' : `Search free photos on ${site.name}`} />
            <button type="submit" disabled={busy}>{busy ? 'Searching…' : 'Search'}</button>
          </form>
        ) : <span className="sub" style={{ textAlign: 'center' }}>Want to search for pictures here? <Link href="/settings/connections">Connect Google Images or Pixabay</Link></span>}
        {!results && children}
      </div>
      {site && results && (
        <section className="found" aria-label={`Photos from ${site.name}`}>
          <span className="sub" role="status">{results.photos.length ? 'Press a picture to save it.' : `No pictures for “${results.q}”.`} <a href={site.home} target="_blank" rel="noreferrer noopener">{google ? 'Google results through SerpApi' : `Photos provided by ${site.name}`}</a></span>
          <Wall items={results.photos}>
            {(p) => {
              const state = isSaved(p) ? 'Saved' : saving.includes(p.src) ? 'Saving…' : 'Save';
              return (
                <div key={p.src} className="pin">
                  <button aria-label={`${state} ${p.title}`} aria-disabled={state !== 'Save'} title={p.title} onClick={() => void save(p)}>
                    <img src={p.thumb} alt="" loading="lazy" style={{ aspectRatio: `${p.width} / ${p.height}`, objectFit: 'cover', background: p.color ?? undefined }} />
                    <span className="pin-save" data-state={state}>{state === 'Saved' && <Check size={14} aria-hidden />}{state}</span>
                  </button>
                  <a href={p.creditUrl} target="_blank" rel="noreferrer noopener" aria-label={google ? `From ${p.credit}` : `Photo by ${p.credit}`}>{p.credit}</a>
                </div>
              );
            }}
          </Wall>
          {results.more && <button className="btn" disabled={busy} onClick={() => void search(results.q, results.page + 1)}>{busy ? 'Loading…' : google ? 'Show more (uses one search)' : 'Show more'}</button>}
        </section>
      )}
    </>
  );
}
