'use client';
/* eslint-disable @next/next/no-img-element -- small catalog covers, shown as they are; Next's optimizer would fetch them from the server */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Bookmark, CircleCheck, Gamepad2, Minus, Play, Plus, Search, Trash2 } from 'lucide-react';
import { MEDIA_KINDS, MEDIA_STATUSES, moveMedia, statusLabel, stepMedia, unitLabel, type CatalogItem, type CatalogSearch, type MediaItem, type MediaKind, type MediaStatus } from '@lifeos/shared';
import { synced } from '@/lib/dates';
import { api } from '@/lib/client-api';
import { before, saver, shownFirst } from '@/lib/save';
import { removeLater } from '@/lib/undo';
import { useOpen } from '@/lib/open';
import { useToday } from '@/lib/today';
import { CardHead } from '@/components/CardHead';
import { InlineTitle } from '@/components/InlineTitle';
import { PageLoad } from '@/components/PageLoad';
import { Toast } from '@/components/Toast';
import { hours, KIND_LABEL, type DowntimeData } from './media';
import { useKept } from '@/lib/kept';
import './downtime.css';
import '../life.css';

const LIST_ICON = { current: [Play, 'blue'], planning: [Bookmark, 'mauve'], completed: [CircleCheck, 'green'] } as const;

export default function DowntimePage() {
  const today = useToday();
  const [data, setData] = useState<DowntimeData | null>(null);
  const [kind, setKind] = useKept<MediaKind | 'all' | 'book'>('downtime.kind', 'all');
  const [draft, setDraft] = useState('');
  const [found, setFound] = useState<(CatalogSearch & { q: string }) | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const q = draft.trim();

  useEffect(() => { api<DowntimeData>('/downtime').then(setData, (e) => setNotice(e.message)); }, []);
  useOpen(!!data && !!today, () => setKind('all'));
  // Results appear while you type, half a second after the last key.
  useEffect(() => {
    if (q.length < 2) return;
    let live = true;
    const timer = setTimeout(() => {
      api<CatalogSearch>(`/downtime/search?q=${encodeURIComponent(q)}`)
        .catch((e): CatalogSearch => ({ results: [], problems: [e instanceof Error ? e.message : 'Search did not work'] }))
        .then((r) => live && setFound({ ...r, q }));
    }, 500);
    return () => { live = false; clearTimeout(timer); };
  }, [q]);
  if (!data || !today) return <PageLoad title="Downtime" problem={notice} />;

  const items = data.items;
  const setItems = (f: (xs: MediaItem[]) => MediaItem[]) => setData((d) => d && { ...d, items: f(d.items) });
  const run = saver(setNotice);
  const save = async (id: string, body: Partial<MediaItem>) => {
    const row = await api<MediaItem>(`/downtime/items/${id}`, { method: 'PATCH', body });
    setItems((xs) => xs.map((x) => (x.id === id ? row : x)));
  };
  // Shown at once, so quick taps on + each count from the last one.
  const update = (m: MediaItem, body: Partial<MediaItem>) => run(async () => {
    const show = (change: Partial<MediaItem>) => setItems((xs) => xs.map((x) => (x.id === m.id ? { ...x, ...change } : x)));
    await shownFirst(() => show(body), () => api(`/downtime/items/${m.id}`, { method: 'PATCH', body }), () => show(before(m, body)));
  });
  const add = async (body: CatalogItem | { kind: MediaKind; title: string }, status: MediaStatus) => {
    setBusy(true);
    await run(async () => {
      const row = await api<MediaItem>('/downtime/items', { method: 'POST', body: { id: crypto.randomUUID(), ...body } });
      setItems((xs) => [...xs.filter((x) => x.id !== row.id), row]);
      setDraft('');
      setKind('all');
      if (row.status !== status) await save(row.id, moveMedia(row, status, today));
      setNotice(`${row.title} is in ${statusLabel(status, row.kind)}`);
    });
    setBusy(false);
  };
  const remove = (m: MediaItem) => removeLater(m.title, () => setItems((xs) => xs.filter((x) => x.id !== m.id)), () => setItems((xs) => [...xs.filter((x) => x.id !== m.id), m]), () => api(`/downtime/items/${m.id}`, { method: 'DELETE' }));

  const results = q.length >= 2 && found?.q === q ? found : null;
  const books = kind === 'all' || kind === 'book' ? data.bookorbit?.books ?? [] : [];
  const lists = (['current', 'planning', 'completed'] as const).map((status) => ({
    status, title: statusLabel(status, kind), books: status === 'current' ? books : [],
    items: items.filter((m) => m.status === status && (kind === 'all' || m.kind === kind)).sort((a, b) => (b.finishedOn ?? '').localeCompare(a.finishedOn ?? '')),
  }));

  const { steam, dekudeals: deku } = data;
  const games = kind !== 'all' ? [] : [
    { title: 'Playing', games: (steam?.games ?? []).map((g) => ({ name: g.name, link: `https://store.steampowered.com/app/${g.appId}`, cover: `https://cdn.cloudflare.steamstatic.com/steam/apps/${g.appId}/library_600x900.jpg`, note: `Steam · ${hours(g.recentMinutes)} lately · ${hours(g.minutes)} in all` })) },
    { title: deku?.url?.includes('/wishlist/') ? 'Games you want' : 'Games you own', games: (deku?.games ?? []).map((g) => ({ name: g.name, link: g.link, cover: null, note: ['Deku Deals', g.platform, g.format].filter(Boolean).join(' · ') })) },
  ].filter((l) => l.games.length);

  return (
    <div className="split">
      <div className="split-main sheets life">
        <header className="page-top">
          <div><h1>Downtime</h1><div className="sub">What you want to watch or read, what you&apos;re on, and what you finished.</div></div>
          <div role="group" aria-label="By kind" className="seg-group">
            {(['all', ...MEDIA_KINDS, 'book'] as const).map((k) => <button key={k} className="pill" aria-pressed={kind === k} onClick={() => setKind(k)}>{k === 'all' ? 'All' : k === 'book' ? 'Books' : `${KIND_LABEL[k]}${k === 'show' || k === 'film' ? 's' : ''}`}</button>)}
          </div>
        </header>
        <div className="sheets">

        <section className="capture-box" aria-label="Add a title">
          <label><Search size={18} aria-hidden /><span className="sr-only">Title</span>
            <input type="search" maxLength={100} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Type a title to add it" /></label>
          {q.length >= 2 && !results && <span className="sub" role="status">Searching…</span>}
          {results?.problems.map((p) => <span key={p} role="alert" className="err">{p}</span>)}
          {results && results.results.length > 0 && (
            <ul className="titles" aria-label="Search results">
              {results.results.map((r) => {
                const have = items.find((m) => m.source === r.source && m.externalId === r.externalId);
                return (
                  <TitleCard key={r.source + r.externalId} item={r}>
                    <ListPills item={r} status={have?.status} disabled={busy} pick={(st) => void add(r, st)} />
                  </TitleCard>
                );
              })}
            </ul>
          )}
          {q && (
            <div className="pills" role="group" aria-label="Add by hand" style={{ alignItems: 'center' }}>
              <span className="sub">{results && !results.results.length ? 'Nothing found.' : 'Not here?'} Add “{q}” yourself as</span>
              {MEDIA_KINDS.map((k) => <button key={k} className="pill" disabled={busy} onClick={() => void add({ kind: k, title: q }, 'planning')}><Plus size={13} /> {KIND_LABEL[k]}</button>)}
            </div>
          )}
          {!data.tmdb && <span className="sub" style={{ fontSize: 12 }}>Finds anime and manga. For shows and films too, <Link href="/settings/connections">add your free TMDB key</Link>.</span>}
        </section>

        <div className="sheet dt-sheet">
        {lists.map((l) => (
          <section key={l.status} className="card" aria-label={l.title}>
            <CardHead id={`h-${l.status}`} icon={LIST_ICON[l.status][0]} color={LIST_ICON[l.status][1]} title={l.title} note={l.items.length + l.books.length} />
            {l.items.length + l.books.length === 0 && <span className="sub">Nothing here yet.</span>}
            <ul className="titles">
              {l.books.map((b) => (
                <li key={b.bookId} className="title-card">
                  <span className="poster">{b.title[0]}</span>
                  <div><b>{b.title}</b><span className="sub">Book · BookOrbit{b.progress != null && ` · ${Math.round(b.progress)}%`}</span></div>
                </li>
              ))}
              {l.items.map((m) => (
                <TitleCard key={m.id} item={m} rename={m.source === 'manual' ? (title) => void update(m, { title: title }) : undefined}>
                  <ListPills item={m} status={m.status} pick={(st) => void update(m, moveMedia(m, st, today))} />
                  <div role="group" aria-label="Rating" className="stars dt-stars">
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => <button key={n} aria-label={`${n} out of 10`} aria-pressed={n <= (m.rating ?? 0)} onClick={() => void update(m, { rating: n === m.rating ? null : n })}>★</button>)}
                  </div>
                  <div className="dt-foot">
                    {m.status === 'current' && m.kind !== 'film' && (
                      <>
                        <button className="btn sm icon" aria-label="One back" disabled={!m.progress} onClick={() => void update(m, { progress: m.progress - 1 })}><Minus size={13} /></button>
                        <span className="m">{unitLabel(m.kind)} {m.progress}{m.total != null && ` / ${m.total}`}</span>
                        <button className="btn sm icon" aria-label="One more" onClick={() => void update(m, stepMedia(m, today))}><Plus size={13} /></button>
                      </>
                    )}
                    <button className="btn g sm icon" style={{ marginLeft: 'auto' }} aria-label={`Delete ${m.title}`} onClick={() => remove(m)}><Trash2 size={14} /></button>
                  </div>
                </TitleCard>
              ))}
            </ul>
          </section>
        ))}
        </div>

        {games.map((l) => (
          <section key={l.title} className="card" aria-label={l.title}>
            <CardHead id={`h-${l.title}`} icon={Gamepad2} color="teal" title={l.title} note={l.games.length} />
            <ul className="titles">
              {l.games.map((g, i) => (
                <li key={i} className="title-card">
                  <span className="poster" aria-hidden>{g.name[0]}{g.cover && <img src={g.cover} alt="" referrerPolicy="no-referrer" loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}</span>
                  <div><b>{g.link ? <a href={g.link} target="_blank" rel="noreferrer noopener">{g.name}</a> : g.name}</b><span className="sub">{g.note}</span></div>
                </li>
              ))}
            </ul>
          </section>
        ))}

        <span className="sub" style={{ fontSize: 12 }}>
          {!data.bookorbit ? <Link href="/settings/connections">Connect BookOrbit</Link> : data.bookorbit.status === 'error' ? `BookOrbit: ${data.bookorbit.lastError}` : `BookOrbit synced ${synced(data.bookorbit.lastSyncAt)}`}{!data.bookorbit && ' to see the books you are reading.'}
          {([['Steam', steam], ['Deku Deals', deku]] as const).map(([name, c]) => c && c.status !== 'setup' && ` · ${name}${c.status === 'error' ? `: ${c.lastError}` : ` synced ${synced(c.lastSyncAt)}`}`)}
          {(!steam || !deku) && <> · <Link href="/settings/connections">Connect your games</Link> from Steam or Deku Deals.</>}
          {data.tmdb && ' This product uses the TMDB API but is not endorsed or certified by TMDB.'}
        </span>
        </div>
      </div>
      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}

function TitleCard({ item: m, children, rename }: { item: Pick<MediaItem, 'title' | 'kind' | 'year' | 'coverUrl' | 'summary'> & { id?: string; notes?: string | null }; children: React.ReactNode; rename?: (title: string) => void }) {
  return (
    <li>
      <article className="title-card" data-id={m.id} aria-label={m.title}>
        <span className="poster" aria-hidden>{m.title[0]}{m.coverUrl && <img src={m.coverUrl} alt="" referrerPolicy="no-referrer" loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}</span>
        <div>
          <b>{rename ? <InlineTitle value={m.title} label={`Rename ${m.title}`} onSave={rename} /> : m.title}</b>
          <span className="sub">{KIND_LABEL[m.kind]}{m.year && ` · ${m.year}`}</span>
          {(m.notes || m.summary) && <p className="sub">{m.notes || m.summary}</p>}
          {children}
        </div>
      </article>
    </li>
  );
}

function ListPills({ item, status, disabled, pick }: { item: Pick<MediaItem, 'kind'>; status?: MediaStatus; disabled?: boolean; pick: (s: MediaStatus) => void }) {
  return (
    <div role="group" aria-label="List" className="dt-lists">
      {MEDIA_STATUSES.map((st) => <button key={st} disabled={disabled} aria-label={statusLabel(st, item.kind)} aria-pressed={status === st} onClick={() => status !== st && pick(st)}>{st === 'planning' ? 'Want' : statusLabel(st, item.kind)}</button>)}
    </div>
  );
}
