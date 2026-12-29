'use client';
/* eslint-disable @next/next/no-img-element -- small catalog covers, shown as they are; Next's optimizer would fetch them from the server */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { BookOpen, Check, Film, Gamepad2, ImagePlus, Minus, Plus, Search, Star, Trash2 } from 'lucide-react';
import { MEDIA_KINDS, MEDIA_STATUSES, moveMedia, statusLabel, stepMedia, unitLabel, type CatalogItem, type CatalogSearch, type MediaItem, type MediaKind, type MediaStatus } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { removeLater } from '@/lib/undo';
import { useOpen } from '@/lib/open';
import { useToday } from '@/lib/today';
import { Toast } from '@/components/Toast';
import { hours, KIND_LABEL, synced, type DowntimeData } from './media';
import { useKept } from '@/lib/kept';
import './downtime.css';
import '../life.css';

export default function DowntimePage() {
  const today = useToday();
  const [data, setData] = useState<DowntimeData | null>(null);
  const [kind, setKind] = useKept<MediaKind | 'all'>('downtime.kind', 'all');
  const [shelfStatus,setShelfStatus] = useKept<MediaStatus | 'all'>('downtime.status','all');
  const [draft, setDraft] = useState('');
  const [found, setFound] = useState<(CatalogSearch & { q: string; kind: MediaKind | 'all' }) | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const q = draft.trim();

  useEffect(() => { api<DowntimeData>('/downtime').then(setData, (e) => setNotice(e.message)); }, []);
  useOpen(!!data && !!today, () => {setKind('all');setShelfStatus('all');});
  // Results appear while you type, half a second after the last key.
  useEffect(() => {
    if (q.length < 2) return;
    let live = true;
    const timer = setTimeout(() => {
      api<CatalogSearch>(`/downtime/search?${new URLSearchParams({ q, ...(kind === 'all' ? {} : { kind }) })}`)
        .catch((e): CatalogSearch => ({ results: [], problems: [e instanceof Error ? e.message : 'Search did not work'] }))
        .then((r) => live && setFound({ ...r, q, kind }));
    }, 500);
    return () => { live = false; clearTimeout(timer); };
  }, [q, kind]);
  if (!data || !today) return null;

  const items = data.items;
  const setItems = (f: (xs: MediaItem[]) => MediaItem[]) => setData((d) => d && { ...d, items: f(d.items) });
  async function run(request: () => Promise<void>) {
    try { await request(); } catch (e) { setNotice(e instanceof Error ? e.message : 'That did not save'); }
  }
  const save = async (id: string, body: Partial<MediaItem>) => {
    const row = await api<MediaItem>(`/downtime/items/${id}`, { method: 'PATCH', body });
    setItems((xs) => xs.map((x) => (x.id === id ? row : x)));
  };
  const update = (m: MediaItem, body: Partial<MediaItem>) => run(() => save(m.id, body));
  const add = async (body: CatalogItem | { kind: MediaKind; title: string; coverUrl?: string }, status: MediaStatus) => {
    setBusy(true);
    await run(async () => {
      const row = await api<MediaItem>('/downtime/items', { method: 'POST', body: { id: crypto.randomUUID(), ...body, status, today } });
      setItems((xs) => [...xs.filter((x) => x.id !== row.id), row]);
      setDraft('');
      if (kind !== 'all' && kind !== row.kind) setKind(row.kind);
      if(shelfStatus !== 'all' && shelfStatus !== status) setShelfStatus(status);
      setNotice(`${row.title} is in ${statusLabel(status, row.kind)}`);
    });
    setBusy(false);
  };
  const remove = (m: MediaItem) => removeLater(m.title, () => setItems((xs) => xs.filter((x) => x.id !== m.id)), () => setItems((xs) => [...xs.filter((x) => x.id !== m.id), m]), () => api(`/downtime/items/${m.id}`, { method: 'DELETE' }));

  const results = q.length >= 2 && found?.q === q && found.kind === kind ? found : null;
  const books = kind === 'all' || kind === 'book' ? data.bookorbit?.books ?? [] : [];
  const matchingItems=items.filter(m=>kind==='all'||m.kind===kind);
  const visibleItems=matchingItems.filter(m=>shelfStatus==='all'||m.status===shelfStatus)
    .sort((a,b)=>(['current','planning','completed'].indexOf(a.status)-['current','planning','completed'].indexOf(b.status))||a.title.localeCompare(b.title));
  const visibleBooks=shelfStatus==='all'||shelfStatus==='current'?books:[];
  const shelfGroups=[
    { key:'books',label:'The bookshelf',icon:BookOpen,items:visibleItems.filter(m=>m.kind==='book'||m.kind==='manga'),books:visibleBooks },
    { key:'screen',label:'The screen collection',icon:Film,items:visibleItems.filter(m=>m.kind!=='book'&&m.kind!=='manga'&&m.kind!=='game'),books:[] },
    { key:'games',label:'My Switch collection',icon:Gamepad2,items:visibleItems.filter(m=>m.kind==='game'),books:[] },
  ].filter(s=>s.items.length||s.books.length);
  const { steam, dekudeals: deku } = data;
  const games = (kind !== 'all' && kind !== 'game') || shelfStatus !== 'all' ? [] : [
    { title: 'Playing', games: (steam?.games ?? []).map((g) => ({ name: g.name, link: `https://store.steampowered.com/app/${g.appId}`, cover: `https://cdn.cloudflare.steamstatic.com/steam/apps/${g.appId}/library_600x900.jpg`, note: `Steam · ${hours(g.recentMinutes)} lately · ${hours(g.minutes)} in all`, ownedSwitch: false })) },
    { title: deku?.url?.includes('/wishlist/') ? 'Games you want' : 'Games you own', games: (deku?.games ?? []).map((g) => ({ name: g.name, link: g.link, cover: null, note: ['Deku Deals', g.platform, g.format].filter(Boolean).join(' · '), ownedSwitch: !deku?.url?.includes('/wishlist/') && !!g.platform?.toLowerCase().includes('switch') })) },
  ].filter((l) => l.games.length);

  return (
    <div className="split">
      <div className="split-main life dt-collection">
        <header className="dt-room">
          <div><h1>Downtime</h1><p className="sub">A place for the stories and worlds you return to.</p></div>
          <div className="dt-collection-counts" aria-label="Collection totals">
            <span><b>{items.filter(m => m.kind === 'book' || m.kind === 'manga').length + (data.bookorbit?.books.length ?? 0)}</b> books &amp; manga</span>
            <span><b>{items.filter(m => m.kind !== 'book' && m.kind !== 'manga' && m.kind !== 'game').length}</b> screen stories</span>
            <span><b>{items.filter(m => m.kind === 'game').length}</b> saved Switch games</span>
          </div>
        </header>
        <div className="dt-tools" data-searching={!!q || undefined}>
        <nav role="group" aria-label="By kind" className="pills dt-nav">
          {(['all', 'game', 'book', 'anime', 'manga', 'show', 'film'] as const).map((k) => <button key={k} className="pill" aria-pressed={kind === k} onClick={() => setKind(k)}>{k === 'all' ? 'All shelves' : k === 'game' ? 'Games' : k === 'book' ? 'Books' : `${KIND_LABEL[k]}${k === 'show' || k === 'film' ? 's' : ''}`}</button>)}
        </nav>

        <section className="capture-box dt-catalog" aria-label="Add a title">
          <label style={{ display: 'flex', alignItems: 'center', gap: 12 }}><Search size={18} aria-hidden /><span className="sr-only">Title</span>
            <input type="search" maxLength={100} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={kind === "book" ? "Search books in Open Library" : kind === "game" ? "Find a Nintendo Switch game" : "Search a title to add it"} /></label>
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
          {kind === "all" && <span className="sub">Search anime, manga, shows and films here. Choose Books or Games to search those catalogs directly.</span>}
          {kind === "book" && <span className="sub">Search Open Library to fill the book title, author and available cover. BookOrbit stays read-only.</span>}
          {kind === "game" && <span className="sub">Find Switch titles via Wikidata and pick your play status. Add games you own; no Nintendo account needed. Covers can be attached if missing.</span>}
          {(kind === "all" || kind === "show" || kind === "film") && !data.tmdb && <span className="sub" style={{ fontSize: 12 }}>Finds anime and manga. For shows and films too, <Link href="/settings/connections">add your free TMDB key</Link>.</span>}
        </section>
        </div>

        <div className="dt-shelf-filter" role="group" aria-label="Shelf status">
          {(['all','current','planning','completed'] as const).map(st=><button className="pill" key={st} aria-pressed={shelfStatus===st} onClick={()=>setShelfStatus(st)}>{st==='all'?'All titles':kind==='all'?({current:'On the go',planning:'Waiting / owned',completed:'Finished'} as const)[st]:statusLabel(st,kind)} <span className="m">{st==='all'?matchingItems.length+books.length:matchingItems.filter(m=>m.status===st).length+(st==='current'?books.length:0)}</span></button>)}
        </div>
        {shelfGroups.length===0&&<p className="sub dt-empty">Nothing on this shelf yet. Search for a title to fill it.</p>}
        {shelfGroups.map(({key,label,icon:Icon,items:shelfItems,books:shelfBooks})=>(
          <section className="dt-shelf-section" aria-label={label} key={key}>
            <header className="dt-shelf-heading"><Icon size={23} aria-hidden/><h2 className="dt-h">{label}</h2><span className="sub">{shelfItems.length+shelfBooks.length} {shelfItems.length+shelfBooks.length === 1 ? 'title' : 'titles'}</span></header>
            <div className="dt-shelf" data-shelf={key}>
                <ul className="dt-volumes">
                  {shelfBooks.map(b => (
                    <Volume key={'bookorbit:' + b.bookId} title={b.title} kind="book" source="BookOrbit · read-only">
                      {!!b.authors.length && <span className="sub">{b.authors.join(', ')}</span>}
                      {b.progress != null && <><span className="sub">{Math.round(b.progress)}% read</span><progress className="dt-meter" max={100} value={Math.max(0, Math.min(100,b.progress))}/></>}
                    </Volume>
                  ))}
                  {shelfItems.map(m => (
                    <Volume key={m.id} id={m.id} title={m.title} kind={m.kind} coverUrl={m.coverUrl} source={m.source === 'openlibrary' ? 'Open Library' : m.source === 'wikidata' ? 'Wikidata · Switch' : KIND_LABEL[m.kind]} year={m.year}>
                      {(m.kind === 'book' && m.summary) && <span className="sub dt-author">{m.summary}</span>}
                      <div className="dt-item-summary">
                        <span className="dt-state" data-status={m.status}><i aria-hidden/>{statusLabel(m.status,m.kind)}</span>
                        {m.rating != null && <span className="dt-rating-summary" aria-label={`Rating ${m.rating} out of 10`}><Star size={12} aria-hidden/>{m.rating} / 10</span>}
                      </div>
                      {m.status === 'current' && m.kind !== 'film' && m.kind !== 'game' && <div className="dt-foot">
                        <span>{unitLabel(m.kind)} {m.progress}{m.total != null && ` / ${m.total}`}</span>
                        <button className="btn g sm icon" aria-label="One back" disabled={!m.progress} onClick={() => void update(m,{ progress:m.progress-1 })}><Minus size={13}/></button>
                        <button className="btn g sm icon" aria-label="One more" onClick={() => void update(m,stepMedia(m,today))}><Plus size={13}/></button>
                      </div>}
                      <details className="dt-details"><summary aria-label={`Manage ${m.title}`}>Manage</summary>
                        <div className="dt-manage">
                          <span className="sub">Status</span>
                          <ListPills item={m} status={m.status} pick={st => void update(m, moveMedia(m, st, today))}/>
                          <div className="dt-manage-rating"><span className="sub">Rating {m.rating != null ? `${m.rating} / 10` : '— unrated'}</span>
                            <div role="group" aria-label="Rating" className="dt-stars">
                              {[1,2,3,4,5,6,7,8,9,10].map(n => <button type="button" key={n} aria-label={`${n} out of 10`} aria-pressed={n <= (m.rating ?? 0)} onClick={() => void update(m,{ rating: n === m.rating ? null : n })}><Star size={14} fill={n <= (m.rating ?? 0) ? 'currentColor' : 'none'} aria-hidden/><span aria-hidden>{n}</span></button>)}
                            </div>
                          </div>
                          {(m.notes || (m.kind !== 'book' && m.summary)) && <p className="sub">{m.notes || m.summary}</p>}
                          {m.kind === 'book' && <label className="dt-book-progress">Page <input className="field" type="number" inputMode="numeric" min={0} max={100000} key={m.progress} defaultValue={m.progress} onBlur={e => { const n=Number(e.target.value); if(e.target.value!=='' && Number.isInteger(n)&&n>=0&&n<=100000&&n!==m.progress) void update(m,{progress:n}); }}/></label>}
                          <CoverEditor current={m.coverUrl} save={url => save(m.id,{ coverUrl:url })}/>
                          <button className="btn g sm dt-delete" aria-label={`Delete ${m.title}`} onClick={() => remove(m)}><Trash2 size={14}/> Delete title</button>
                        </div>
                      </details>
                    </Volume>
                  ))}
                </ul>
            </div>
          </section>
        ))}

        {games.map(l => (
          <section className="dt-shelf-section" aria-label={l.title} key={l.title}>
            <header className="dt-shelf-heading"><Gamepad2 size={23} aria-hidden/><h2 className="dt-h">{l.title}</h2><span className="sub">{l.games.length} {l.games.length === 1 ? 'title' : 'titles'}</span></header>
            <div className="dt-shelf" data-shelf="games"><p className="sub dt-synced-label">Synced game collection</p>
              <ul className="dt-volumes">{l.games.map((g,i) => (
                <Volume key={g.name + i} title={g.name} kind="game" coverUrl={g.cover} source={g.note} link={g.link} caseLabel={g.note.startsWith('Steam') ? 'PC' : g.note.includes('Switch') ? 'SWITCH' : 'GAME'}>
                  {g.ownedSwitch && (items.some(m=>m.kind==='game'&&m.title.toLowerCase()===g.name.toLowerCase())?<span className="sub dt-finished"><Check size={14}/> In your collection</span>:<button className="btn sm" disabled={busy} onClick={()=>void add({kind:'game',title:g.name},'planning')}><Plus size={13}/> Track owned game</button>)}
                </Volume>
              ))}</ul>
            </div>
          </section>
        ))}

        <span className="sub" style={{ fontSize: 12 }}>
          {!data.bookorbit ? <Link href="/settings/connections">Connect BookOrbit</Link> : data.bookorbit.status === 'error' ? `BookOrbit: ${data.bookorbit.lastError}` : `BookOrbit synced ${synced(data.bookorbit.lastSyncAt)}`}{!data.bookorbit && ' to see the books you are reading.'}
          {([['Steam', steam], ['Deku Deals', deku]] as const).map(([name, c]) => c && c.status !== 'setup' && ` · ${name}${c.status === 'error' ? `: ${c.lastError}` : ` synced ${synced(c.lastSyncAt)}`}`)}
          {(!steam || !deku) && <> · <Link href="/settings/connections">Connect your games</Link> from Steam or Deku Deals.</>}
          {data.tmdb && ' This product uses the TMDB API but is not endorsed or certified by TMDB.'}
        </span>
      </div>
      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}

function Volume({title,kind,coverUrl,source,year,id,link,caseLabel,children}: {title:string;kind:MediaKind;coverUrl?:string|null;source:string;year?:number|null;id?:string;link?:string|null;caseLabel?:string;children?:React.ReactNode}) {
  const caseKind = kind === 'book' || kind === 'manga' ? 'book' : kind === 'game' ? 'game' : 'disc';
  const tone = Array.from(title).reduce((n,c)=>(n+c.charCodeAt(0))%6,0);
  return <li className="dt-volume"><article data-id={id} aria-label={title} className="dt-volume-article">
    <div className="dt-stand"><div className="dt-object" data-case={caseKind} data-tone={tone}>
      <div className="dt-jacket"><div aria-hidden className="dt-fallback">{caseKind === 'book' ? <BookOpen size={21}/> : caseKind === 'game' ? <Gamepad2 size={21}/> : <Film size={21}/>}<span>{title}</span><small>{year ?? KIND_LABEL[kind]}</small></div>
        {!!coverUrl && <img src={coverUrl} alt="" referrerPolicy="no-referrer" loading="lazy" onError={e=>{e.currentTarget.style.display='none';}}/>}
      </div>
      {caseKind === 'game' && <span aria-hidden className="dt-case-banner">{caseLabel ?? 'SWITCH'}</span>}
      {caseKind === 'disc' && <span aria-hidden className="dt-case-banner">{kind === 'anime'?'ANIME':kind === 'show'?'SERIES':'FILM'}</span>}
    </div></div>
    <div className="dt-volume-copy"><b className="dt-name">{link ? <a href={link} target="_blank" rel="noreferrer noopener">{title}</a> : title}</b><span className="sub dt-source">{source}{year ? ` · ${year}` : ''}</span>{children}</div>
  </article></li>;
}

function CoverEditor({current,save}:{current:string|null;save:(url:string|null)=>Promise<void>}) {
  const [editing,setEditing]=useState(false),[err,setErr]=useState('');
  return editing ? <form className="dt-cover-form" onSubmit={e=>{e.preventDefault();const value=String(new FormData(e.currentTarget).get('cover')??'').trim();
    if(value && !/^https:\/\//.test(value)){setErr('Use an HTTPS image URL.');return;}
    setErr(''); void save(value||null).then(()=>setEditing(false),e=>setErr(e instanceof Error?e.message:'Could not save cover'));}}>
    <label>Cover image URL<input className="field" name="cover" type="url" defaultValue={current??''} maxLength={500} placeholder="https://..." /></label>
    {err&&<span role="alert" className="err">{err}</span>}
    <div className="dt-form-buttons"><button className="btn sm p" type="submit">Save</button><button className="btn sm" type="button" onClick={()=>setEditing(false)}>Cancel</button></div>
  </form>:<button className="btn g sm dt-edit-cover" onClick={()=>setEditing(true)}><ImagePlus size={14}/> {current?'Change cover':'Add cover'}</button>;
}

function TitleCard({ item: m, children }: { item: Pick<MediaItem, 'title' | 'kind' | 'year' | 'coverUrl' | 'summary'> & { id?: string; notes?: string | null }; children: React.ReactNode }) {
  return (
    <li>
      <article className="title-card" data-id={m.id} aria-label={m.title}>
        <span className="poster" aria-hidden>{m.title[0]}{m.coverUrl && <img src={m.coverUrl} alt="" referrerPolicy="no-referrer" loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}</span>
        <div>
          <b>{m.title}</b>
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
      {MEDIA_STATUSES.map((st) => <button key={st} disabled={disabled} aria-label={statusLabel(st, item.kind)} aria-pressed={status === st} onClick={() => status !== st && pick(st)}>{st === 'planning' ? item.kind === 'game' ? 'Owned' : 'Want' : statusLabel(st,item.kind)}</button>)}
    </div>
  );
}
