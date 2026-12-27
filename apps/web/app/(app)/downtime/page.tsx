'use client';
/* eslint-disable @next/next/no-img-element -- small catalog covers, shown as they are; Next's optimizer would fetch them from the server */
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { BookOpen, ChevronLeft, ChevronRight, Check, Info, Plus, Search, Trash2, X } from 'lucide-react';
import { MEDIA_KINDS, MEDIA_STATUSES, moveMedia, statusLabel, stepMedia, type CatalogItem, type CatalogSearch, type MediaItem, type MediaKind } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { removeLater } from '@/lib/undo';
import { useOpen } from '@/lib/open';
import { useToday } from '@/lib/today';
import { Details } from '@/components/Details';
import { Toast } from '@/components/Toast';
import { hours, KIND_LABEL, progressText, SOURCE_LABEL, synced, type DowntimeData } from './media';
import './downtime.css';
import '../life.css';

export default function DowntimePage() {
  const today = useToday();
  const [data, setData] = useState<DowntimeData | null>(null);
  const [kind, setKind] = useState<MediaKind | 'all' | 'book'>('all');
  const [draft, setDraft] = useState('');
  const [newKind, setNewKind] = useState<MediaKind>('anime');
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [found, setFound] = useState<CatalogSearch | null>(null);
  const [searching, setSearching] = useState(false);

  useEffect(() => { api<DowntimeData>('/downtime').then(setData, (e) => setNotice(e.message)); }, []);
  useOpen(!!data && !!today, (id) => { setKind('all'); setSelected(id); });
  if (!data || !today) return null;
  const items = data.items;
  const setItems = (f: (xs: MediaItem[]) => MediaItem[]) => setData((d) => d && { ...d, items: f(d.items) });

  async function run(request: () => Promise<void>) {
    try { await request(); } catch (e) { setNotice(e instanceof Error ? e.message : 'That did not save'); }
  }
  const update = (id: string, body: Partial<MediaItem>) => run(async () => {
    const row = await api<MediaItem>(`/downtime/items/${id}`, { method: 'PATCH', body });
    setItems((xs) => xs.map((x) => (x.id === id ? row : x)));
  });
  const search = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim() || searching) return;
    setSearching(true);
    void run(async () => setFound(await api<CatalogSearch>(`/downtime/search?q=${encodeURIComponent(draft.trim())}`))).finally(() => setSearching(false));
  };
  const closeSearch = () => { setFound(null); setDraft(''); };
  const add = async (body: CatalogItem | { kind: MediaKind; title: string }) => {
    setBusy(true);
    await run(async () => {
      const row = await api<MediaItem>('/downtime/items', { method: 'POST', body: { id: crypto.randomUUID(), ...body } });
      setItems((xs) => [...xs.filter((x) => x.id !== row.id), row]);
      closeSearch(); setKind('all'); setSelected(row.id);
    });
    setBusy(false);
  };

  const sel = items.find((m) => m.id === selected);
  const books = kind === 'all' || kind === 'book' ? data.bookorbit?.books ?? [] : [];
  const pick = (f: (m: MediaItem) => boolean) => items.filter((m) => f(m) && (kind === 'all' || m.kind === kind));
  const shelves: { title: string; items: MediaItem[]; books?: typeof books }[] = [
    { title: statusLabel('current', kind), items: pick((m) => m.status === 'current'), books },
    { title: statusLabel('planning', kind), items: pick((m) => m.status === 'planning') },
    { title: statusLabel('completed', kind), items: pick((m) => m.status === 'completed').sort((a, b) => (b.finishedOn ?? '').localeCompare(a.finishedOn ?? '')) },
  ];

  const shown = shelves.filter((sh) => sh.items.length || sh.books?.length);
  // The big card: what you started last, a title with a poster first.
  const hero = [...(shelves[0]!.items.length ? shelves[0]!.items : shelves[1]!.items)]
    .sort((a, b) => Number(!!b.coverUrl) - Number(!!a.coverUrl) || (b.startedOn ?? '').localeCompare(a.startedOn ?? ''))[0];

  return (
    <div className="split">
      <div className="split-main life dt">
        <div className="dt-head">
          <h1>Downtime</h1>
          <div role="group" aria-label="By kind" className="w-row dt-kinds">
            {(['all', ...MEDIA_KINDS, 'book'] as const).map((k) => <button key={k} className="chip" aria-pressed={kind === k} onClick={() => setKind(k)}>{k === 'all' ? 'All' : k === 'book' ? 'Books' : `${KIND_LABEL[k]}${k === 'show' || k === 'film' ? 's' : ''}`}</button>)}
          </div>
          <form className="dt-search" role="search" onSubmit={search} aria-label="Find a title">
          <input className="field" type="search" aria-label="Title" maxLength={100} value={draft} onChange={(e) => { setDraft(e.target.value); setFound(null); }} placeholder={data.tmdb ? 'Search anime, manga, shows and films' : 'Search anime and manga'} />
          <button className="btn p" type="submit" disabled={searching || !draft.trim()}><Search size={14} /> {searching ? 'Searching…' : 'Search'}</button>
          </form>
        </div>
        {!data.tmdb && <span className="sub" style={{ fontSize: 12 }}>To search shows and films too, <Link href="/settings/connections">add your free TMDB key</Link>.</span>}

        {found && (
          <section className="card" aria-label="Search results">
            <div className="w-row"><h2 style={{ flex: 1, margin: 0, fontSize: 16 }}>Results</h2><button className="btn g i" aria-label="Close results" onClick={closeSearch}><X size={16} /></button></div>
            {found.problems.map((p) => <span key={p} role="alert" style={{ color: 'var(--red)' }}>{p}</span>)}
            {!found.results.length && !found.problems.length && <span className="sub">Nothing found. Try the original title, or add it by hand.</span>}
            <ul className="dt-results">
              {found.results.map((r) => {
                const have = items.find((m) => m.source === r.source && m.externalId === r.externalId);
                return (
                  <li key={`${r.source}${r.externalId}`}>
                    <span className="thumb" data-kind={r.kind}>{r.coverUrl && <img src={r.coverUrl} alt="" referrerPolicy="no-referrer" loading="lazy" />}</span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <b>{r.title}</b>
                      <div className="sub p-meta">{[KIND_LABEL[r.kind], r.year, r.total && `${r.total} ${r.kind === 'manga' ? 'chapters' : 'episodes'}`, r.source === 'tmdb' ? 'TMDB' : 'Kitsu'].filter(Boolean).join(' · ')}</div>
                      {r.summary && <p className="sub dt-sum">{r.summary}</p>}
                    </div>
                    {have ? <button className="btn sm" aria-label={`Open ${r.title}`} onClick={() => { closeSearch(); setSelected(have.id); }}>On your list</button>
                      : <button className="btn sm" disabled={busy} aria-label={`Want to ${r.kind === 'manga' ? 'read' : 'watch'} ${r.title}, ${KIND_LABEL[r.kind]}`} onClick={() => void add(r)}><Plus size={13} /> Want to {r.kind === 'manga' ? 'read' : 'watch'}</button>}
                  </li>
                );
              })}
            </ul>
            <form className="w-row" aria-label="Add by hand" onSubmit={(e) => { e.preventDefault(); void add({ kind: newKind, title: draft.trim() }); }}>
              <span className="sub">Not here? Add “{draft.trim()}” as</span>
              <select aria-label="Kind" className="field" value={newKind} onChange={(e) => setNewKind(e.target.value as MediaKind)}>{MEDIA_KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select>
              <button className="btn" type="submit" disabled={busy}>Add by hand</button>
            </form>
          </section>
        )}

        <section aria-label="Your sources" className="dt-sources">
          <div>
            <b>BookOrbit</b>
            <span className="sub">{!data.bookorbit ? 'Not connected' : data.bookorbit.status === 'error' ? data.bookorbit.lastError : `${data.bookorbit.books.length} being read · synced ${synced(data.bookorbit.lastSyncAt)}`}</span>
            <Link className="btn sm" href="/settings/connections">{data.bookorbit ? 'Manage' : 'Connect BookOrbit'}</Link>
          </div>
          <div>
            <b>Steam</b>
            <span className="sub">{!data.steam || data.steam.status === 'setup' ? 'Not connected' : data.steam.status === 'error' ? data.steam.lastError : `${data.steam.games.length} played in the last 2 weeks · synced ${synced(data.steam.lastSyncAt)}`}</span>
            <Link className="btn sm" href="/settings/connections">{data.steam ? 'Manage' : 'Connect Steam'}</Link>
          </div>
          <div>
            <b>Deku Deals</b>
            <span className="sub">{!data.dekudeals ? 'Not connected' : data.dekudeals.status === 'error' ? data.dekudeals.lastError : `${data.dekudeals.games.length} games · synced ${synced(data.dekudeals.lastSyncAt)}`}</span>
            <Link className="btn sm" href="/settings/connections">{data.dekudeals ? 'Manage' : 'Connect Deku Deals'}</Link>
          </div>
        </section>

        {hero && (
          <section className="hero" aria-label="Featured" data-kind={hero.kind}>
            {hero.coverUrl && <img key={`b${hero.id}`} className="hero-back" src={hero.coverUrl} alt="" referrerPolicy="no-referrer" onError={hide} />}
            <div className="hero-text">
              <span className="lab">{statusLabel(hero.status, hero.kind)}</span>
              <h2>{hero.title}</h2>
              <span className="sub">{[KIND_LABEL[hero.kind], hero.year, progressText(hero), hero.rating && `★ ${hero.rating}`].filter(Boolean).join(' · ')}</span>
              {hero.summary && <p>{hero.summary}</p>}
              <div className="w-row">
                {hero.kind !== 'film' && <button className="btn p" onClick={() => void update(hero.id, stepMedia(hero, today))}><Plus size={15} /> 1 {hero.kind === 'manga' ? 'chapter' : 'episode'}</button>}
                {hero.kind === 'film' && <button className="btn p" onClick={() => void update(hero.id, moveMedia(hero, 'completed', today))}><Check size={15} /> Watched</button>}
                <button className="btn" onClick={() => setSelected(hero.id)}><Info size={15} /> Details</button>
              </div>
            </div>
            {hero.coverUrl && <img key={`p${hero.id}`} className="hero-poster" src={hero.coverUrl} alt="" referrerPolicy="no-referrer" onError={hide} />}
          </section>
        )}

        {sel && <Details key={sel.id} label="Downtime item">
            <div className="w-row"><span className="sub" style={{ flex: 1 }}>{KIND_LABEL[sel.kind]} · {SOURCE_LABEL[sel.source]}</span><button className="btn g i" aria-label="Close" onClick={() => setSelected(null)}><X size={16} /></button></div>
            <label className="field-row"><span className="sr-only">Title</span><input className="title-input" key={sel.id} defaultValue={sel.title} onBlur={(e) => e.target.value.trim() && e.target.value !== sel.title && void update(sel.id, { title: e.target.value.trim() })} /></label>
            {(sel.coverUrl || sel.summary || sel.year) && (
              <div className="dt-about">
                {sel.coverUrl && <img key={sel.id} src={sel.coverUrl} alt="" referrerPolicy="no-referrer" onError={hide} />}
                <div>{sel.year && <span className="sub">{sel.year}</span>}{sel.summary && <p className="sub">{sel.summary}</p>}</div>
              </div>
            )}
            <div role="group" aria-label="List" className="pills">
              {MEDIA_STATUSES.map((st) => <button key={st} className="pill" aria-pressed={sel.status === st} onClick={() => void update(sel.id, moveMedia(sel, st, today))}>{statusLabel(st, sel.kind)}</button>)}
            </div>
            <div role="group" aria-label="Rating" className="stars dt-stars">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => <button key={n} aria-label={`${n} out of 10`} aria-pressed={n <= (sel.rating ?? 0)} onClick={() => void update(sel.id, { rating: n === sel.rating ? null : n })}>★</button>)}
              <span className="sub m">{sel.rating ? `${sel.rating} / 10` : 'Not rated'}</span>
            </div>
            {sel.kind !== 'film' && (
              <div className="w-row">
                <label className="field-row" style={{ flex: 1 }}>{sel.kind === 'manga' ? 'Chapter' : 'Episode'}<input className="field m" type="number" min={0} key={`p${sel.id}${sel.progress}`} defaultValue={sel.progress} onBlur={(e) => Number(e.target.value) !== sel.progress && void update(sel.id, { progress: Math.max(0, Math.floor(Number(e.target.value) || 0)) })} /></label>
                <label className="field-row" style={{ flex: 1 }}>of<input className="field m" type="number" min={0} key={`t${sel.id}${sel.total}`} defaultValue={sel.total ?? ''} placeholder="?" onBlur={(e) => { const t = e.target.value === '' ? null : Math.floor(Number(e.target.value)); if (t !== sel.total) void update(sel.id, { total: t }); }} /></label>
                <button className="btn" style={{ alignSelf: 'flex-end' }} onClick={() => void update(sel.id, stepMedia(sel, today))}>+1</button>
              </div>
            )}
            <div className="w-row">
              <label className="field-row" style={{ flex: 1 }}>Started<input className="field" type="date" value={sel.startedOn ?? ''} onChange={(e) => void update(sel.id, { startedOn: e.target.value || null })} /></label>
              <label className="field-row" style={{ flex: 1 }}>Finished<input className="field" type="date" value={sel.finishedOn ?? ''} onChange={(e) => void update(sel.id, { finishedOn: e.target.value || null })} /></label>
            </div>
            <label className="field-row">Notes<textarea className="field" rows={4} key={`n${sel.id}`} defaultValue={sel.notes ?? ''} onBlur={(e) => e.target.value !== (sel.notes ?? '') && void update(sel.id, { notes: e.target.value || null })} /></label>
            <button className="btn g" style={{ alignSelf: 'flex-start' }} onClick={() => { const m = sel; setSelected(null); removeLater(m.title, () => setItems((xs) => xs.filter((x) => x.id !== m.id)), () => setItems((xs) => [...xs.filter((x) => x.id !== m.id), m]), () => api(`/downtime/items/${m.id}`, { method: 'DELETE' })); }}><Trash2 size={14} /> Delete</button>
        </Details>}

        {kind === 'all' && !!data.steam?.games.length && (
          <Shelf title="Playing" count={data.steam.games.length}>
            {data.steam.games.map((g) => (
              <li key={g.appId} className="poster">
                <a className="cover" data-kind="game" href={`https://store.steampowered.com/app/${g.appId}`} target="_blank" rel="noreferrer noopener">
                  <span>{g.name}</span>
                  <img src={`https://cdn.cloudflare.steamstatic.com/steam/apps/${g.appId}/library_600x900.jpg`} alt="" referrerPolicy="no-referrer" loading="lazy" onError={hide} />
                </a>
                <span className="sub p-meta">{hours(g.recentMinutes)} lately · {hours(g.minutes)} in all</span>
              </li>
            ))}
          </Shelf>
        )}
        {kind === 'all' && !!data.dekudeals?.games.length && (
          <Shelf title={data.dekudeals.url?.includes('/wishlist/') ? 'Games you want' : 'Games you own'} count={data.dekudeals.games.length}>
            {data.dekudeals.games.map((g, i) => (
              <li key={i} className="poster">
                {g.link ? <a className="cover" data-kind="game" href={g.link} target="_blank" rel="noreferrer noopener"><span>{g.name}</span></a> : <div className="cover" data-kind="game"><span>{g.name}</span></div>}
                <span className="sub p-meta">{[g.platform, g.format].filter(Boolean).join(' · ') || 'Deku Deals'}</span>
              </li>
            ))}
          </Shelf>
        )}
        {!shown.length && !(kind === 'all' && (data.steam?.games.length || data.dekudeals?.games.length)) && <span className="sub">Nothing here yet. Search for a title above to add it.</span>}
        {shown.map((sh) => (
          <Shelf key={sh.title} title={sh.title} count={sh.items.length + (sh.books?.length ?? 0)}>
            {sh.books?.map((b) => (
              <li key={b.bookId} className="poster">
                <div className="cover" data-kind="book"><span>{b.title}</span>{b.progress != null && <Meter label={b.title} pct={b.progress} />}</div>
                <span className="sub p-meta"><BookOpen size={11} /> {b.progress != null ? `${Math.round(b.progress)}%` : 'Book'} · BookOrbit</span>
              </li>
            ))}
            {sh.items.map((m) => (
              <li key={m.id} className="poster" aria-current={selected === m.id}>
                <button className="cover" data-kind={m.kind} onClick={() => setSelected(m.id)} aria-label={`${m.title}, ${KIND_LABEL[m.kind]}${progressText(m) ? `, ${progressText(m)}` : ''}`}>
                  <span>{m.title}</span>
                  {m.coverUrl && <img src={m.coverUrl} alt="" referrerPolicy="no-referrer" loading="lazy" onError={hide} />}
                  {m.total && m.status === 'current' ? <Meter label={m.title} pct={(m.progress / m.total) * 100} /> : null}
                </button>
                {m.status === 'current' && m.kind !== 'film' && <button className="btn sm step" aria-label={`+1 ${m.kind === 'manga' ? 'chapter' : 'episode'}: ${m.title}`} onClick={() => void update(m.id, stepMedia(m, today))}><Plus size={13} />1</button>}
                <span className="sub p-meta">{[KIND_LABEL[m.kind], progressText(m), m.rating ? `★ ${m.rating}` : ''].filter(Boolean).join(' · ')}</span>
              </li>
            ))}
          </Shelf>
        ))}
        {data.tmdb && <span className="sub" style={{ fontSize: 12 }}>This product uses the TMDB API but is not endorsed or certified by TMDB.</span>}
      </div>

      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}

const hide = (e: React.SyntheticEvent<HTMLImageElement>) => { e.currentTarget.style.display = 'none'; };

const Meter = ({ label, pct }: { label: string; pct: number }) => (
  <div className="meter" role="progressbar" aria-label={`${label} progress`} aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} /></div>
);

// A row of posters that scrolls sideways; the arrows are for mouse users, touch and trackpads just swipe.
function Shelf({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  const ref = useRef<HTMLUListElement>(null);
  const [more, setMore] = useState({ left: false, right: false });
  useEffect(() => {
    const row = ref.current!;
    const look = () => setMore({ left: row.scrollLeft > 8, right: row.scrollLeft + row.clientWidth < row.scrollWidth - 8 });
    look();
    const resize = new ResizeObserver(look);
    resize.observe(row);
    row.addEventListener('scroll', look, { passive: true });
    return () => { resize.disconnect(); row.removeEventListener('scroll', look); };
  }, [count]);
  const scroll = (dir: number) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.8, behavior: 'smooth' });
  return (
    <section className="shelf" aria-label={title}>
      <h2>{title} <span className="sub m">{count}</span></h2>
      <div className="rail">
        {more.left && <button className="rail-arrow" aria-label={`Scroll ${title} left`} onClick={() => scroll(-1)}><ChevronLeft size={26} /></button>}
        <ul ref={ref} className="posters">{children}</ul>
        {more.right && <button className="rail-arrow" data-right aria-label={`Scroll ${title} right`} onClick={() => scroll(1)}><ChevronRight size={26} /></button>}
      </div>
    </section>
  );
}
