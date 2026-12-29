'use client';
/* eslint-disable @next/next/no-img-element -- private files behind the session cookie, which Next's image optimizer can't fetch */
import { useState } from 'react';
import { ExternalLink, Search, Trash2, X } from 'lucide-react';
import { pinTags, searchWords, type Board, type Pin } from '@lifeos/shared';
import { api, inParallel, uploadFile } from '@/lib/client-api';
import { Details } from '@/components/Details';
import { DropZone } from '@/components/DropZone';
import type { Boards } from './useBoards';
import './boards.css';

export const pinImage = (p: Pin) => `/api/v1/files/${p.fileId}`;
const site = (url: string) => new URL(url).hostname.replace(/^www\./, '');

/** A wall of pictures with search, tags and the opened picture. */
export function Pins({ pins, boards }: { pins: Pin[]; boards: Boards }) {
  const [text, setText] = useState('');
  const [tag, setTag] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const tags = [...new Set(pins.flatMap((p) => p.tags))].sort();
  const picked = tag && tags.includes(tag) ? tag : null;
  const words = searchWords(text);
  const shown = pins.filter((p) => {
    const about = [p.title, p.note, ...p.tags].join(' ').toLowerCase();
    return (!picked || p.tags.includes(picked)) && words.every((w) => about.includes(w));
  });
  const open = pins.find((p) => p.id === openId);
  return (
    <>
      {pins.length > 0 && (
        <div className="pin-find">
          <label className="search"><Search size={14} aria-hidden /><span className="sr-only">Search pictures</span>
            <input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Search titles, notes and tags" /></label>
          {tags.length > 0 && (
            <div className="pills" role="group" aria-label="Tags">
              {tags.map((x) => <button key={x} className="pill" aria-pressed={x === picked} onClick={() => setTag(x === picked ? null : x)}>{x}</button>)}
            </div>
          )}
        </div>
      )}
      {open && <Details key={open.id} label="Picture"><OpenPin pin={open} boards={boards} close={() => setOpenId(null)} /></Details>}
      {pins.length > 0 && !shown.length && <span className="sub" role="status">No pictures match.</span>}
      <div className="pins">
        {shown.map((p) => (
          <button key={p.id} className="pin" aria-label={`Open ${p.title}`} title={p.title} aria-current={p.id === openId || undefined} onClick={() => setOpenId(p.id)}>
            <img src={pinImage(p)} alt="" loading="lazy" />
          </button>
        ))}
      </div>
    </>
  );
}

function OpenPin({ pin, boards, close }: { pin: Pin; boards: Boards; close: () => void }) {
  const save = (body: Partial<Pin>) => void boards.savePin(pin.id, body);
  const onEnter = (e: React.KeyboardEvent<HTMLInputElement>) => { if (e.key === 'Enter') e.currentTarget.blur(); };
  return (
    <div className="pin-open">
      <img src={pinImage(pin)} alt={pin.title} />
      <div className="pin-about">
        <div className="pin-row">
          <input className="title-input" aria-label="Title" maxLength={200} defaultValue={pin.title} onKeyDown={onEnter}
            onBlur={(e) => { const title = e.target.value.trim(); if (!title) e.target.value = pin.title; else if (title !== pin.title) save({ title }); }} />
          <button className="btn g i" aria-label="Close picture" onClick={close}><X size={16} /></button>
        </div>
        <label className="field-row">Tags, with commas between<input key={pin.tags.join()} className="field" defaultValue={pin.tags.join(', ')} placeholder="kitchen, warm light" onKeyDown={onEnter}
          onBlur={(e) => { const tags = pinTags(e.target.value.split(',')); if (tags.join() !== pin.tags.join()) save({ tags }); }} /></label>
        <label className="field-row">Note<textarea className="field" maxLength={5000} defaultValue={pin.note ?? ''}
          onBlur={(e) => { const note = e.target.value.trim() || null; if (note !== pin.note) save({ note }); }} /></label>
        <label className="field-row">Link<input className="field" type="url" defaultValue={pin.url ?? ''} placeholder="https://" onKeyDown={onEnter}
          onBlur={(e) => { const url = e.target.value.trim() || null; if (url !== pin.url) save({ url }); }} /></label>
        <label className="field-row">Board<select className="field" value={pin.boardId} onChange={(e) => save({ boardId: e.target.value })}>
          {boards.data!.boards.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select></label>
        <div className="pin-row">
          {pin.url && <a className="btn" href={pin.url} target="_blank" rel="noreferrer noopener">Open {site(pin.url)} <ExternalLink size={13} aria-hidden /></a>}
          <button className="btn g" onClick={() => { close(); boards.removePin(pin); }}><Trash2 size={14} aria-hidden /> Remove</button>
        </div>
      </div>
    </div>
  );
}

/** One board's pictures with the ways to add to it. `find` gives the board, making it first where there is none yet. */
export function BoardPins({ board, find, boards }: { board: Board | undefined; find: () => Promise<Board>; boards: Boards }) {
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const pins = boards.data!.pins.filter((p) => p.boardId === board?.id);

  const upload = (files: FileList) => {
    const list = Array.from(files); // the input is emptied right after this call
    return boards.run(async () => {
      const { id } = await find();
      await inParallel(list.map((f) => () => boards.run(async () => boards.putPin(await uploadFile<Pin>(`/boards/${id}/pins`, f)))));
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
    });
    setBusy(false);
  };
  return (
    <>
      <form className="pin-row" onSubmit={(e) => void addLink(e)}>
        <label className="pin-link"><span className="sr-only">Save a picture from a link</span>
          <input className="field" type="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="Paste a link to a page or picture"
            onPaste={(e) => { if (e.clipboardData.files.length) { e.preventDefault(); void upload(e.clipboardData.files); } }} /></label>
        <button className="btn" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      </form>
      <DropZone above label="Drop pictures here or click to choose" accept="image/png,image/jpeg,image/gif,image/webp" onFiles={(f) => void upload(f)}>
        <Pins pins={pins} boards={boards} />
      </DropZone>
    </>
  );
}
