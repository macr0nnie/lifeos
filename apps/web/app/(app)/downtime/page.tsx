'use client';
/* eslint-disable @next/next/no-img-element -- small catalog covers, shown as they are; Next's optimizer would fetch them from the server */
import { Fragment, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Minus, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { hasParts, MEDIA_KINDS, MEDIA_STATUSES, moveMedia, statusLabel, stepMedia, unitLabel, type CatalogItem, type CatalogSearch, type IsoDate, type MediaItem, type MediaKind, type MediaStatus } from '@lifeos/shared';
import { showDate, synced } from '@/lib/dates';
import { api } from '@/lib/client-api';
import { before, saver, shownFirst } from '@/lib/save';
import { removeLater } from '@/lib/undo';
import { useOpen } from '@/lib/open';
import { useToday } from '@/lib/today';
import { Details } from '@/components/Details';
import { InlineTitle } from '@/components/InlineTitle';
import { PageLoad } from '@/components/PageLoad';
import { Empty } from '@/components/Empty';
import { Toast } from '@/components/Toast';
import { hours, KIND_LABEL, type DowntimeData } from './media';
import './downtime.css';
import { PageWidgets } from '../PageWidgets';
import { CustomizeLink } from '../layouts';
import '../life.css';

const NOW = 'On the go';
const KINDS = { anime: 'Anime', manga: 'Manga', show: 'Shows', film: 'Films', book: 'Books', game: 'Games' };

export default function DowntimePage() {
  const today = useToday();
  const [data, setData] = useState<DowntimeData | null>(null);
  const [draft, setDraft] = useState('');
  const [found, setFound] = useState<(CatalogSearch & { q: string }) | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const q = draft.trim();

  useEffect(() => { api<DowntimeData>('/downtime').then(setData, (e) => setNotice(e.message)); }, []);
  useOpen(!!data && !!today, setOpenId);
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
      if (row.status !== status) await save(row.id, moveMedia(row, status, today));
      setNotice(`${row.title} is in ${status === 'current' ? NOW : KINDS[row.kind]}`);
    });
    setBusy(false);
  };
  const remove = (m: MediaItem) => removeLater(m.title, () => setItems((xs) => xs.filter((x) => x.id !== m.id)), () => setItems((xs) => [...xs.filter((x) => x.id !== m.id), m]), () => api(`/downtime/items/${m.id}`, { method: 'DELETE' }));

  const results = q.length >= 2 && found?.q === q ? found : null;
  const now = items.filter((m) => m.status === 'current');
  // What you still want comes first, then what you finished, newest first.
  const ofKind = (k: MediaKind) => items.filter((m) => m.kind === k && m.status !== 'current').sort((a, b) => Number(a.status === 'completed') - Number(b.status === 'completed') || (b.finishedOn ?? '').localeCompare(a.finishedOn ?? ''));
  const books = data.bookorbit?.books ?? [];

  const { steam, dekudeals: deku } = data;
  const gameRow = (title: string, games: { name: string; link: string | null; cover: string | null; note: string }[]) => games.length > 0 && (
    <Row title={title} count={games.length}>
      {games.map((g, i) => <Cover key={i} item={{ title: g.name, coverUrl: g.cover }} link={g.link}><span className="sub">{g.note}</span></Cover>)}
    </Row>
  );

  const row = (title: string, list: MediaItem[]) => (
    <div className="part-rows">
          <Row title={title} count={list.length} empty={<Empty start="Add a title" field="new-title">What you are watching, reading or playing now shows up here.</Empty>}>
            {list.map((m) => (
              <Cover key={m.id} item={{ ...m, done: m.status === 'current' && m.total ? m.progress / m.total : 0 }} open={openId === m.id} toggle={() => setOpenId(openId === m.id ? null : m.id)}
                rename={m.source === 'manual' ? (title) => void update(m, { title }) : undefined}
                over={(
                  <>
                    <p>{m.notes || m.summary}</p>
                    <ListPills item={m} status={m.status} pick={(st) => void update(m, moveMedia(m, st, today))} />
                    <span className="cover-acts">
                      <button className="btn sm" aria-label={`Edit ${m.title}`} onClick={() => setEditId(m.id)}><Pencil size={14} /> Edit</button>
                      <button className="btn sm icon" aria-label={`Delete ${m.title}`} title="Delete" onClick={() => remove(m)}><Trash2 size={14} /></button>
                    </span>
                  </>
                )}>
                <Stars item={m} rate={(rating) => void update(m, { rating })} />
                {m.status === 'current' && hasParts(m.kind) ? <Count item={m} set={(change) => void update(m, change)} today={today} /> : <span className="sub">{m.status === 'planning' ? statusLabel(m.status, m.kind) : m.finishedOn ? `${statusLabel(m.status, m.kind)} ${showDate(m.finishedOn)}` : statusLabel(m.status, m.kind)}</span>}
              </Cover>
            ))}
          </Row>
          {list.filter((m) => m.id === editId).map((m) => <Edit key={m.id} item={m} today={today} save={(change) => void update(m, change)} say={setNotice} close={() => setEditId(null)} />)}
    </div>
  );
  const parts = {
    now: row(NOW, now),
    ...Object.fromEntries(MEDIA_KINDS.map((k) => { const list = ofKind(k); return [k, list.length > 0 && row(KINDS[k], list)]; })) as Record<MediaKind, React.ReactNode>,
    bookorbit: books.length > 0 && (
      <Row title="Reading in BookOrbit" count={books.length}>
        {books.map((b) => <Cover key={b.bookId} item={{ title: b.title, done: (b.progress ?? 0) / 100 }}><span className="sub">BookOrbit{b.progress != null && ` · ${Math.round(b.progress)}%`}</span></Cover>)}
      </Row>
    ),
    steam: gameRow('Playing', (steam?.games ?? []).map((g) => ({ name: g.name, link: `https://store.steampowered.com/app/${g.appId}`, cover: `https://cdn.cloudflare.steamstatic.com/steam/apps/${g.appId}/library_600x900.jpg`, note: `Steam · ${hours(g.recentMinutes)} lately · ${hours(g.minutes)} in all` }))),
    dekudeals: gameRow(deku?.url?.includes('/wishlist/') ? 'Games you want' : 'Games you own', (deku?.games ?? []).map((g) => ({ name: g.name, link: g.link, cover: null, note: ['Deku Deals', g.platform, g.format].filter(Boolean).join(' · ') }))),
  };

  return (
    <div className="split">
      <div className="split-main sheets life">
        <PageWidgets page="downtime" title="Downtime" look="cards" parts={parts} head={(
          <>
        <header className="page-top">
          <div><h1>Downtime</h1><div className="sub">What you want to watch, read or play, what you&apos;re on, and what you finished.</div></div>
          <label className="dt-add"><Search size={16} aria-hidden /><span className="sr-only">Title</span>
            <input id="new-title" type="search" className="field" maxLength={100} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Add a title" /></label>
          <CustomizeLink />
        </header>
        {q && <section className="card" aria-label="Add a title">
          {q.length >= 2 && !results && <span className="sub" role="status">Searching…</span>}
          {results?.problems.map((p) => <span key={p} role="alert" className="err">{p}</span>)}
          {results && results.results.length > 0 && (
            <CoverRow label="Search results">
              {results.results.map((r) => (
                <Cover key={r.source + r.externalId} item={r}>
                  <span className="sub">{about(r)}</span>
                  <p className="sub">{r.summary}</p>
                  <ListPills item={r} status={items.find((m) => m.source === r.source && m.externalId === r.externalId)?.status} disabled={busy} pick={(st) => void add(r, st)} />
                </Cover>
              ))}
            </CoverRow>
          )}
          <div className="pills" role="group" aria-label="Add by hand" style={{ alignItems: 'center' }}>
            <span className="sub">{results && !results.results.length ? 'Nothing found.' : 'Not here?'} Add “{q}” yourself as</span>
            {MEDIA_KINDS.map((k) => <button key={k} className="pill" disabled={busy} onClick={() => void add({ kind: k, title: q }, 'planning')}><Plus size={13} /> {KIND_LABEL[k]}</button>)}
          </div>
          {(!data.tmdb || !data.rawg) && <span className="sub" style={{ fontSize: 12 }}>
            {!data.tmdb && <>For shows and films too, <Link href="/settings/connections">check TMDB availability in Connections</Link>. </>}
            {!data.rawg && <>Finds Switch games by name. For game covers and other consoles, <Link href="/settings/connections">add your free RAWG key</Link>.</>}
          </span>}
        </section>}
          </>
        )} />
        <span className="sub" style={{ fontSize: 12 }}>
          {!data.bookorbit ? <Link href="/settings/connections">Connect BookOrbit</Link> : data.bookorbit.status === 'error' ? `BookOrbit: ${data.bookorbit.lastError}` : `BookOrbit synced ${synced(data.bookorbit.lastSyncAt)}`}{!data.bookorbit && ' to see the books you are reading.'}
          {([['Steam', steam], ['Deku Deals', deku]] as const).map(([name, c]) => c && c.status !== 'setup' && ` · ${name}${c.status === 'error' ? `: ${c.lastError}` : ` synced ${synced(c.lastSyncAt)}`}`)}
          {(!steam || !deku) && <> · <Link href="/settings/connections">Connect your games</Link> from Steam or Deku Deals.</>}
          {data.tmdb && ' This product uses the TMDB API but is not endorsed or certified by TMDB.'}
          {items.some((m) => m.source === 'openlibrary') && <> Books come from <a href="https://openlibrary.org" target="_blank" rel="noreferrer noopener">Open Library</a>.</>}
          {(data.rawg || items.some((m) => m.source === 'rawg')) && <> Game data and covers come from <a href="https://rawg.io" target="_blank" rel="noreferrer noopener">RAWG</a>.</>}
        </span>
      </div>
      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}

const about = (m: Pick<MediaItem, 'kind' | 'year'>) => `${KIND_LABEL[m.kind]}${m.year ? ` · ${m.year}` : ''}`;

function Row({ title, count, empty, children }: { title: string; count: number; empty?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="dt-row" aria-label={title}>
      <h2>{title}</h2>
      {count ? <CoverRow label={`${title} titles`}>{children}</CoverRow> : empty}
    </section>
  );
}

/** Covers side by side. The arrows show only on a side that has more. */
function CoverRow({ label, children }: { label: string; children: React.ReactNode }) {
  const ref = useRef<HTMLUListElement>(null);
  const [more, setMore] = useState({ left: false, right: false });
  const look = () => {
    const { scrollLeft, clientWidth, scrollWidth } = ref.current!;
    setMore({ left: scrollLeft > 4, right: scrollLeft + clientWidth < scrollWidth - 4 });
  };
  useEffect(() => {
    const watch = new ResizeObserver(look);
    watch.observe(ref.current!);
    return () => watch.disconnect();
  }, [children]);
  const go = (way: number) => ref.current!.scrollBy({ left: way * ref.current!.clientWidth * 0.8, behavior: 'smooth' });
  return (
    <div className="covers-wrap">
      <ul ref={ref} className="dt-covers" aria-label={label} onScroll={look}>{children}</ul>
      {more.left && <button className="dt-covers-go" data-way="back" aria-label={`Back in ${label}`} onClick={() => go(-1)}><ChevronLeft size={22} /></button>}
      {more.right && <button className="dt-covers-go" aria-label={`More in ${label}`} onClick={() => go(1)}><ChevronRight size={22} /></button>}
    </div>
  );
}

/** Pointing at a cover, or tapping it, shows what is `over` it: the summary and its buttons. */
function Cover({ item: m, children, over, open, toggle, link, rename }: { item: { title: string; id?: string; coverUrl?: string | null; done?: number }; children: React.ReactNode; over?: React.ReactNode; open?: boolean; toggle?: () => void; link?: string | null; rename?: (title: string) => void }) {
  return (
    <li>
      <article className="dt-cover" data-id={m.id} data-open={open || undefined} aria-label={m.title}>
        <div className="poster">
          <span aria-hidden>{m.title[0]}</span>
          {m.coverUrl && <img src={m.coverUrl} alt="" referrerPolicy="no-referrer" loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
          {!!m.done && <i style={{ width: `${Math.min(100, m.done * 100)}%` }} />}
          {toggle && <button className="cover-tap" aria-label={`About ${m.title}`} aria-expanded={open} onClick={toggle} />}
          {link && <a className="cover-tap" href={link} target="_blank" rel="noreferrer noopener" aria-label={m.title} />}
          {over && <div className="cover-over">{over}</div>}
        </div>
        <b className="two-lines" title={m.title}>{rename ? <InlineTitle value={m.title} label={`Rename ${m.title}`} onSave={rename} /> : m.title}</b>
        {children}
      </article>
    </li>
  );
}

/** What a title's cover has no room for. Each field saves when you leave it. */
function Edit({ item: m, today, save, say, close }: { item: MediaItem; today: IsoDate; save: (change: Partial<MediaItem>) => void; say: (text: string) => void; close: () => void }) {
  const unit = m.kind === 'book' ? 'pages' : m.kind === 'manga' ? 'chapters' : 'episodes';
  const field = (key: 'total' | 'startedOn' | 'finishedOn') => ({
    className: 'field', defaultValue: m[key] ?? '', key: `${key} ${m[key]}`,
    onBlur: (e: React.FocusEvent<HTMLInputElement>) => {
      if (!e.target.validity.valid) return say(e.target.validationMessage);
      const value = !e.target.value ? null : key === 'total' ? Number(e.target.value) : e.target.value;
      if (value !== m[key]) save({ [key]: value });
    },
  });
  const total = field('total'), started = field('startedOn'), finished = field('finishedOn');
  return (
    <Details label={`Edit ${m.title}`}>
      <div className="w-row"><h3 className="w-title">{m.title}</h3><button className="btn g i" aria-label="Close" onClick={close}><X size={16} /></button></div>
      <div className="details-cols">
        <div><label className="field-row">Notes<textarea className="field" rows={5} maxLength={5000} data-autofocus defaultValue={m.notes ?? ''} placeholder="What you thought of it, or who told you about it"
          onBlur={(e) => { const notes = e.target.value.trim() || null; if (notes !== m.notes) save({ notes }); }} /></label></div>
        <div>
          {hasParts(m.kind) && <label className="field-row">Number of {unit}<input type="number" min={Math.max(1, m.progress)} max={100000} inputMode="numeric" placeholder="Not known" {...total} key={total.key} /></label>}
          {m.status !== 'planning' && <label className="field-row">Started<input type="date" max={m.finishedOn ?? today} {...started} key={started.key} /></label>}
          {m.status === 'completed' && <label className="field-row">Finished<input type="date" min={m.startedOn ?? undefined} max={today} {...finished} key={finished.key} /></label>}
        </div>
      </div>
    </Details>
  );
}

function Stars({ item, rate }: { item: MediaItem; rate: (rating: number | null) => void }) {
  return (
    <div role="group" aria-label="Rating" className="stars dt-stars">
      {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => <button key={n} aria-label={`${n} out of 10`} aria-pressed={n <= (item.rating ?? 0)} onClick={() => rate(n === item.rating ? null : n)}>★</button>)}
    </div>
  );
}

function Count({ item: m, set, today }: { item: MediaItem; set: (change: Partial<MediaItem>) => void; today: IsoDate }) {
  if (m.kind === 'book') {
    const go = (page: number) => page !== m.progress && set(page > 0 ? stepMedia({ ...m, progress: page - 1 }, today) : { progress: 0 });
    return (
      <label className="dt-count"><span className="sub">page</span>
        <input key={m.progress} className="field m" type="number" inputMode="numeric" min={0} max={m.total ?? 100_000} aria-label="Page you are on" defaultValue={m.progress} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
          onBlur={(e) => { if (e.target.value && e.target.validity.valid) go(Number(e.target.value)); else e.target.value = String(m.progress); }} />
        {m.total != null && <span className="m">/ {m.total}</span>}
      </label>
    );
  }
  return (
    <div className="dt-count">
      <button className="btn sm icon" aria-label="One back" disabled={!m.progress} onClick={() => set({ progress: m.progress - 1 })}><Minus size={13} /></button>
      <span className="m">{unitLabel(m.kind)} {m.progress}{m.total != null && ` / ${m.total}`}</span>
      <button className="btn sm icon" aria-label="One more" onClick={() => set(stepMedia(m, today))}><Plus size={13} /></button>
    </div>
  );
}

function ListPills({ item, status, disabled, pick }: { item: Pick<MediaItem, 'kind'>; status?: MediaStatus; disabled?: boolean; pick: (s: MediaStatus) => void }) {
  return (
    <div role="group" aria-label="List" className="dt-lists">
      {MEDIA_STATUSES.map((st) => <button key={st} disabled={disabled} aria-label={statusLabel(st, item.kind)} aria-pressed={status === st} onClick={() => status !== st && pick(st)}>{st === 'planning' ? 'Want' : statusLabel(st, item.kind)}</button>)}
    </div>
  );
}
