'use client';
/* eslint-disable @next/next/no-img-element -- private files behind the session cookie, which Next's image optimizer can't fetch */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowUpRight, Plus, Search, Trash2, X } from 'lucide-react';
import { pinTags, searchWords, type Board, type Pin } from '@lifeos/shared';
import { api, inParallel, uploadFile } from '@/lib/client-api';
import { useKept } from '@/lib/kept';
import { DropArea, FileButton } from '@/components/DropZone';
import type { Boards } from './useBoards';
import { PhotoSearch, type PhotoResults } from './PhotoSearch';
import './boards.css';

export const pinImage = (p: Pin) => `/api/v1/files/${p.fileId}`;
export const countOf = (n: number) => `${n} ${n === 1 ? 'picture' : 'pictures'}`;
const site = (url: string) => new URL(url).hostname.replace(/^www\./, '');

/** Pictures with search and tags, or one opened picture with the rest under it. */
export function Pins({ pins, boards, header }: { pins: Pin[]; boards: Boards; header?: ReactNode }) {
  const [text, setText] = useState('');
  const [tag, setTag] = useKept<string | null>('pins.tag', null);
  const [openId, setOpenId] = useKept<string | null>('pins.open', null);
  const [last, setLast] = useState<string | null>(null);
  const open = pins.find((p) => p.id === openId);

  if (open) {
    const rest = pins.filter((p) => p !== open);
    return (
      <>
        <OpenPin key={open.id} pin={open} boards={boards} close={() => { setLast(open.id); setOpenId(null); }} />
        {rest.length > 0 && <><h2 className="pins-more">More pictures</h2><PinWall pins={rest} open={setOpenId} /></>}
      </>
    );
  }
  const tags = [...new Set(pins.flatMap((p) => p.tags))].sort();
  const picked = tag && tags.includes(tag) ? tag : null;
  const words = searchWords(text);
  const shown = pins.filter((p) => {
    const about = [p.title, p.note, ...p.tags].join(' ').toLowerCase();
    return (!picked || p.tags.includes(picked)) && words.every((w) => about.includes(w));
  });
  return (
    <>
      {header}
      {pins.length > 0 && (
        <div className="pin-find">
          <label><Search size={18} aria-hidden /><span className="sr-only">Search pictures</span>
            <input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Search your pictures" /></label>
          {tags.length > 0 && (
            <div className="pin-tags" role="group" aria-label="Tags">
              {tags.map((x) => <button key={x} className="pin-tag" aria-pressed={x === picked} onClick={() => setTag(x === picked ? null : x)}>{x}</button>)}
            </div>
          )}
        </div>
      )}
      {pins.length > 0 && !shown.length && <span className="sub" role="status" style={{ textAlign: 'center' }}>No pictures match.</span>}
      <PinWall pins={shown} open={setOpenId} last={last} />
    </>
  );
}

// Pinterest's own measures: columns about 236 px wide, 14 px apart, at least two.
const COLUMN = 236, GAP = 14;

/** Pictures fill the columns in turn, so the newest run along the top and none change place while they load. */
export function Wall<T>({ items, children, last }: { items: T[]; children: (item: T) => ReactNode; last?: string | null }) {
  const ref = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current!;
    const fit = () => setColumns(Math.max(2, Math.floor((el.clientWidth + GAP) / (COLUMN + GAP))));
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  // Closing a picture goes back to its place on the wall.
  const ready = columns > 0;
  useEffect(() => { if (ready && last) document.querySelector<HTMLElement>(`[data-id="${last}"]`)?.focus(); }, [ready, last]);
  return (
    <div ref={ref} className="wall">
      {Array.from({ length: columns }, (_, n) => (
        <div key={n}>
          {items.filter((_, i) => i % columns === n).map(children)}
        </div>
      ))}
    </div>
  );
}

function PinWall({ pins, open, last }: { pins: Pin[]; open: (id: string) => void; last?: string | null }) {
  return (
    <Wall items={pins} last={last}>
      {(p) => (
        <div key={p.id} className="pin">
          <button data-id={p.id} aria-label={`Open ${p.title}`} title={p.title} onClick={() => open(p.id)}><img src={pinImage(p)} alt="" /></button>
          {p.url && <a href={p.url} target="_blank" rel="noreferrer noopener"><ArrowUpRight size={14} aria-hidden />{site(p.url)}</a>}
        </div>
      )}
    </Wall>
  );
}

function OpenPin({ pin, boards, close }: { pin: Pin; boards: Boards; close: () => void }) {
  const card = useRef<HTMLElement>(null);
  useLayoutEffect(() => { card.current!.scrollIntoView({ block: 'start' }); card.current!.focus({ preventScroll: true }); }, []);
  const save = (body: Partial<Pin>) => void boards.savePin(pin.id, body);
  const onEnter = (e: React.KeyboardEvent<HTMLInputElement>) => { if (e.key === 'Enter') e.currentTarget.blur(); };
  const addTags = (input: HTMLInputElement) => {
    const tags = pinTags([...pin.tags, ...input.value.split(',')]);
    input.value = '';
    if (tags.length > pin.tags.length) save({ tags });
  };
  return (
    <section ref={card} tabIndex={-1} className="pin-open" aria-label="Picture">
      <div className="pin-photo"><img src={pinImage(pin)} alt={pin.title} /></div>
      <div className="pin-about">
        <div className="pin-row">
          <button className="round" aria-label="Close picture" onClick={close}><ArrowLeft size={20} /></button>
          <button className="round" aria-label="Remove picture" onClick={() => { close(); boards.removePin(pin); }}><Trash2 size={18} /></button>
          <select aria-label="Board" value={pin.boardId} onChange={(e) => save({ boardId: e.target.value })}>
            {boards.data!.boards.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          {pin.url && <a className="pin-visit" href={pin.url} target="_blank" rel="noreferrer noopener">Visit</a>}
        </div>
        <textarea className="pin-title" aria-label="Title" rows={1} maxLength={200} defaultValue={pin.title}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }}
          onBlur={(e) => { const title = e.target.value.replace(/\s+/g, ' ').trim(); if (!title) e.target.value = pin.title; else if (title !== pin.title) save({ title }); }} />
        <textarea aria-label="Note" rows={2} maxLength={5000} defaultValue={pin.note ?? ''} placeholder="Add a note"
          onBlur={(e) => { const note = e.target.value.trim() || null; if (note !== pin.note) save({ note }); }} />
        <div className="pin-tags">
          {pin.tags.map((t) => <span key={t} className="pin-tag">{t}<button aria-label={`Remove tag ${t}`} onClick={() => save({ tags: pin.tags.filter((x) => x !== t) })}><X size={13} /></button></span>)}
          <input aria-label="Add a tag" maxLength={40} placeholder="Add a tag" onBlur={(e) => addTags(e.target)}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTags(e.currentTarget); } }} />
        </div>
        <input type="url" aria-label="Link" defaultValue={pin.url ?? ''} placeholder="Add a link" onKeyDown={onEnter}
          onBlur={(e) => { const url = e.target.value.trim() || null; if (url !== pin.url) save({ url }); }} />
      </div>
    </section>
  );
}

/** One board. `find` gives the board, making it first where there is none yet. */
export function BoardPins({ board, find, boards, title, actions }: { board: Board | undefined; find: () => Promise<Board>; boards: Boards; title?: ReactNode; actions?: ReactNode }) {
  const pins = boards.data!.pins.filter((p) => p.boardId === board?.id);
  const [adding, setAdding] = useKept('pins.adding', !pins.length);
  const [photos, setPhotos] = useKept<PhotoResults | null>('pins.photos', null);
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);

  const upload = (files: FileList) => {
    const list = Array.from(files); // the input is emptied right after this call
    return boards.run(async () => {
      const { id } = await find();
      await inParallel(list.map((f) => () => boards.run(async () => boards.putPin(await uploadFile<Pin>(`/boards/${id}/pins`, f)))));
      setAdding(false);
    });
  };
  const addLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!link.trim() || busy) return;
    setBusy(true);
    await boards.run(async () => {
      const { id } = await find();
      boards.putPin(await api<Pin>(`/boards/${id}/pins/link`, { method: 'POST', body: { url: link.trim() } }));
      setLink('');
      setAdding(false);
    });
    setBusy(false);
  };
  const header = (
    <>
      <div className="board-head">
        <div>{actions}</div>
        <div>{title}<span className="sub">{countOf(pins.length)}</span></div>
        <div><button className="round p" aria-label="Add pictures" aria-expanded={adding} onClick={() => { setAdding(!adding); setPhotos(null); }}><Plus size={22} /></button></div>
      </div>
      {adding && (
        <PhotoSearch board={board} find={find} boards={boards} results={photos} setResults={setPhotos}>
          <FileButton label="Choose pictures, or drop them anywhere here" accept="image/png,image/jpeg,image/gif,image/webp" onFiles={(f) => void upload(f)} />
          <form onSubmit={(e) => void addLink(e)}>
            <input type="url" aria-label="Save a picture from a link" value={link} onChange={(e) => setLink(e.target.value)} placeholder="Or paste a link to a page or picture"
              onPaste={(e) => { if (e.clipboardData.files.length) { e.preventDefault(); void upload(e.clipboardData.files); } }} />
            <button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
          </form>
        </PhotoSearch>
      )}
    </>
  );
  // Photos found by a search take the wall's place while you pick.
  return <DropArea className="board-drop" onFiles={(f) => void upload(f)}><Pins pins={adding && photos ? [] : pins} boards={boards} header={header} /></DropArea>;
}
