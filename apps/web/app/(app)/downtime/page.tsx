'use client';
/* eslint-disable @next/next/no-img-element -- small AniList covers, shown as they are; Next's optimizer would fetch them from the server */
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { BookOpen, ChevronLeft, ChevronRight, Plus, Trash2, Upload, X } from 'lucide-react';
import { imdbRows, MEDIA_KINDS, MEDIA_STATUSES, statusLabel, stepMedia, type MediaItem, type MediaKind, type MediaStatus } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { removeLater } from '@/lib/undo';
import { useOpen } from '@/lib/open';
import { useToday } from '@/lib/today';
import { Toast } from '@/components/Toast';
import { KIND_LABEL, progressText, SOURCE_LABEL, synced, type DowntimeData } from './media';
import './downtime.css';
import '../life.css';

export default function DowntimePage() {
  const today = useToday();
  const [data, setData] = useState<DowntimeData | null>(null);
  const [kind, setKind] = useState<MediaKind | 'all' | 'book'>('all');
  const [draft, setDraft] = useState('');
  const [newKind, setNewKind] = useState<MediaKind>('anime');
  const [selected, setSelected] = useState<string | null>(null);
  const [anilist, setAnilist] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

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
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    void run(async () => {
      const row = await api<MediaItem>('/downtime/items', { method: 'POST', body: { id: crypto.randomUUID(), kind: newKind, title: draft.trim() } });
      setItems((xs) => [...xs, row]);
      setDraft(''); setSelected(row.id);
    });
  };
  const imported = async (path: string, body: unknown, from: string) => {
    setBusy(true);
    await run(async () => {
      const r = await api<{ added: number; skipped: number }>(path, { method: 'POST', body });
      setData(await api<DowntimeData>('/downtime'));
      setNotice(`${from}: added ${r.added}${r.skipped ? `, ${r.skipped} already here` : ''}`);
    });
    setBusy(false);
  };
  const importImdb = async (files: FileList | null) => {
    for (const f of Array.from(files ?? [])) {
      let rows;
      try { rows = imdbRows(await f.text()); } catch (e) { setNotice(`${f.name}: ${(e as Error).message}`); continue; }
      await imported('/downtime/import', { source: 'imdb', items: rows }, f.name);
    }
  };

  const sel = items.find((m) => m.id === selected);
  const books = kind === 'all' || kind === 'book' ? data.bookorbit?.books ?? [] : [];
  const pick = (f: (m: MediaItem) => boolean) => items.filter((m) => f(m) && (kind === 'all' || m.kind === kind));
  const shelves: { title: string; items: MediaItem[]; books?: typeof books }[] = [
    { title: 'Continue', items: pick((m) => m.status === 'current'), books },
    { title: 'Up next', items: pick((m) => m.status === 'planning') },
    { title: 'Finished', items: pick((m) => m.status === 'completed').sort((a, b) => (b.finishedOn ?? '').localeCompare(a.finishedOn ?? '')) },
    { title: 'Paused & dropped', items: pick((m) => m.status === 'paused' || m.status === 'dropped') },
  ];

  return (
    <div className="split">
      <div className="split-main life">
        <div className="w-row" style={{ alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 240 }}><h1>Downtime</h1><div className="sub" style={{ marginTop: 6 }}>Anime, manga, shows and films, plus books from BookOrbit.</div></div>
          <form className="w-row" onSubmit={add} aria-label="Add to Downtime">
            <label><span className="sr-only">Title</span><input className="field" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Add a title" /></label>
            <select aria-label="Kind" className="field" value={newKind} onChange={(e) => setNewKind(e.target.value as MediaKind)}>{MEDIA_KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select>
            <button className="btn p" type="submit">Add</button>
          </form>
        </div>
        <div role="group" aria-label="By kind" className="w-row" style={{ gap: 6 }}>
          {(['all', ...MEDIA_KINDS, 'book'] as const).map((k) => <button key={k} className="chip" aria-pressed={kind === k} onClick={() => setKind(k)}>{k === 'all' ? 'All' : k === 'book' ? 'Books' : `${KIND_LABEL[k]}${k === 'show' || k === 'film' ? 's' : ''}`}</button>)}
        </div>

        {shelves.map((sh) => (
          <Shelf key={sh.title} title={sh.title} count={sh.items.length + (sh.books?.length ?? 0)}>
            {sh.books?.map((b) => (
              <li key={b.bookId} className="poster">
                <div className="cover" data-kind="book"><span>{b.title}</span>{b.progress != null && <Meter label={b.title} pct={b.progress} />}</div>
                <b className="p-title">{b.title}</b>
                <span className="sub p-meta"><BookOpen size={11} /> {b.progress != null ? `${Math.round(b.progress)}%` : 'Book'} · BookOrbit</span>
              </li>
            ))}
            {sh.items.map((m) => (
              <li key={m.id} data-id={m.id} className="poster" aria-current={selected === m.id}>
                <button className="cover" data-kind={m.kind} onClick={() => setSelected(m.id)} aria-label={`${m.title}, ${KIND_LABEL[m.kind]}${progressText(m) ? `, ${progressText(m)}` : ''}`}>
                  <span>{m.title}</span>
                  {m.coverUrl && <img src={m.coverUrl} alt="" referrerPolicy="no-referrer" loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
                  {m.total ? <Meter label={m.title} pct={(m.progress / m.total) * 100} /> : null}
                </button>
                {m.status === 'current' && m.kind !== 'film' && <button className="btn sm step" aria-label={`+1 ${m.kind === 'manga' ? 'chapter' : 'episode'}: ${m.title}`} onClick={() => void update(m.id, stepMedia(m, today))}><Plus size={13} />1</button>}
                <b className="p-title">{m.title}</b>
                <span className="sub p-meta">{[KIND_LABEL[m.kind], progressText(m), m.rating ? `★ ${m.rating}` : ''].filter(Boolean).join(' · ')}</span>
              </li>
            ))}
          </Shelf>
        ))}
        <span className="sub" style={{ fontSize: 12 }}>
          {!data.bookorbit ? <>Books: <Link href="/settings/connections">connect BookOrbit</Link> to show what you are reading.</>
            : data.bookorbit.status === 'error' ? <>BookOrbit: {data.bookorbit.lastError} <Link href="/settings/connections">Connections</Link></>
              : <>Books from BookOrbit, last synced {synced(data.bookorbit.lastSyncAt)}.</>}
        </span>
      </div>

      <aside className="panel" data-open={!!sel || undefined} aria-label="Downtime item">
        <div className="inner">
          {!sel ? (
            <>
              <span className="lab">Import once</span>
              <span className="sub">Bring your old lists over. Running an import again only adds what is new.</span>
              <label className="field-row">AniList username (anime and manga, public list)
                <div className="w-row"><input className="field" style={{ flex: 1 }} value={anilist} onChange={(e) => setAnilist(e.target.value)} placeholder="username" />
                  <button className="btn" disabled={busy || !anilist.trim()} onClick={() => void imported('/downtime/import/anilist', { username: anilist.trim() }, 'AniList')}>Import</button></div>
              </label>
              <label className="field-row">IMDb ratings or watchlist CSV
                <span className="btn" style={{ alignSelf: 'flex-start' }}><Upload size={14} /> Choose files<input type="file" accept=".csv,text/csv" multiple className="sr-only" disabled={busy} onChange={(e) => { void importImdb(e.target.files); e.target.value = ''; }} /></span>
              </label>
              <span className="sub" style={{ fontSize: 12 }}>On IMDb: Your ratings or Your watchlist → ⋯ → Export. Rated titles come in as completed with your rating; the watchlist as planning.</span>
            </>
          ) : (
            <>
              <div className="w-row"><span className="sub" style={{ flex: 1 }}>{KIND_LABEL[sel.kind]} · {SOURCE_LABEL[sel.source]}</span><button className="btn g i" aria-label="Close" onClick={() => setSelected(null)}><X size={16} /></button></div>
              <label className="field-row"><span className="sr-only">Title</span><input className="title-input" key={sel.id} defaultValue={sel.title} onBlur={(e) => e.target.value.trim() && e.target.value !== sel.title && void update(sel.id, { title: e.target.value.trim() })} /></label>
              <label className="field-row">Status<select className="field" value={sel.status} onChange={(e) => void update(sel.id, { status: e.target.value as MediaStatus })}>{MEDIA_STATUSES.map((s) => <option key={s} value={s}>{statusLabel(s, sel.kind)}</option>)}</select></label>
              {sel.kind !== 'film' && (
                <div className="w-row">
                  <label className="field-row" style={{ flex: 1 }}>{sel.kind === 'manga' ? 'Chapter' : 'Episode'}<input className="field m" type="number" min={0} key={`p${sel.id}${sel.progress}`} defaultValue={sel.progress} onBlur={(e) => Number(e.target.value) !== sel.progress && void update(sel.id, { progress: Math.max(0, Math.floor(Number(e.target.value) || 0)) })} /></label>
                  <label className="field-row" style={{ flex: 1 }}>of<input className="field m" type="number" min={0} key={`t${sel.id}${sel.total}`} defaultValue={sel.total ?? ''} placeholder="?" onBlur={(e) => { const t = e.target.value === '' ? null : Math.floor(Number(e.target.value)); if (t !== sel.total) void update(sel.id, { total: t }); }} /></label>
                  <button className="btn" style={{ alignSelf: 'flex-end' }} onClick={() => void update(sel.id, stepMedia(sel, today))}>+1</button>
                </div>
              )}
              <label className="field-row">Rating<select className="field" value={sel.rating ?? ''} onChange={(e) => void update(sel.id, { rating: e.target.value ? Number(e.target.value) : null })}><option value="">Not rated</option>{[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} / 10</option>)}</select></label>
              <div className="w-row">
                <label className="field-row" style={{ flex: 1 }}>Started<input className="field" type="date" value={sel.startedOn ?? ''} onChange={(e) => void update(sel.id, { startedOn: e.target.value || null })} /></label>
                <label className="field-row" style={{ flex: 1 }}>Finished<input className="field" type="date" value={sel.finishedOn ?? ''} onChange={(e) => void update(sel.id, { finishedOn: e.target.value || null })} /></label>
              </div>
              <label className="field-row">Notes<textarea className="field" rows={4} key={`n${sel.id}`} defaultValue={sel.notes ?? ''} onBlur={(e) => e.target.value !== (sel.notes ?? '') && void update(sel.id, { notes: e.target.value || null })} /></label>
              <button className="btn g" style={{ alignSelf: 'flex-start' }} onClick={() => { const m = sel; setSelected(null); removeLater(m.title, () => setItems((xs) => xs.filter((x) => x.id !== m.id)), () => setItems((xs) => [...xs.filter((x) => x.id !== m.id), m]), () => api(`/downtime/items/${m.id}`, { method: 'DELETE' })); }}><Trash2 size={14} /> Delete</button>
            </>
          )}
        </div>
      </aside>
      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}

const Meter = ({ label, pct }: { label: string; pct: number }) => (
  <div className="meter" role="progressbar" aria-label={`${label} progress`} aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} /></div>
);

// A row of posters that scrolls sideways; the arrows are for mouse users, touch and trackpads just swipe.
function Shelf({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  const ref = useRef<HTMLUListElement>(null);
  const scroll = (dir: number) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.8, behavior: 'smooth' });
  return (
    <section className="shelf" aria-label={title}>
      <div className="w-row"><h2 style={{ flex: 1, margin: 0, fontSize: 16 }}>{title} <span className="sub m" style={{ fontSize: 12 }}>{count}</span></h2>
        {count > 0 && <><button className="btn g i" aria-label={`Scroll ${title} left`} onClick={() => scroll(-1)}><ChevronLeft size={16} /></button><button className="btn g i" aria-label={`Scroll ${title} right`} onClick={() => scroll(1)}><ChevronRight size={16} /></button></>}
      </div>
      {count ? <ul ref={ref} className="posters">{children}</ul> : <span className="sub">Nothing here yet.</span>}
    </section>
  );
}
