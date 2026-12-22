'use client';
import { useState } from 'react';
import { ExternalLink, Plus, Trash2 } from 'lucide-react';
import { formatMoney, type WishItem } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import type { Section } from './MoneyApp';

const cents = (v: string) => (v.trim() ? Math.round(Number(v.replace(/[$,]/g, '')) * 100) : null);

export function WishList({ data, patch, run }: Section) {
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [price, setPrice] = useState('');
  const [target, setTarget] = useState('');
  const update = (w: WishItem, body: Partial<WishItem>) => run(async () => {
    const row = await api<WishItem>(`/wish/${w.id}`, { method: 'PATCH', body });
    patch({ wish: data.wish.map((x) => (x.id === w.id ? row : x)) });
  });
  const wanted = data.wish.filter((w) => w.status === 'wanted');
  const done = data.wish.filter((w) => w.status !== 'wanted');

  return (
    <section className="card" aria-labelledby="h-wish">
      <div className="w-head"><h2 id="h-wish" className="lab" style={{ flex: 1 }}>Wish list</h2><span className="sub" style={{ fontSize: 12 }}>prices you enter{data.wish.some((w) => w.tracking) ? ', or from store pages once a day' : ''}</span></div>
      {wanted.map((w) => {
        const goal = data.goals.find((g) => g.id === w.goalId);
        const hit = w.priceCents != null && w.targetCents != null && w.priceCents <= w.targetCents;
        return (
          <div key={w.id} className="tx">
            <span style={{ flex: 1, minWidth: 160 }}>
              {w.title}{w.url && <a href={w.url} target="_blank" rel="noreferrer noopener" aria-label={`Open ${w.title} store page`} style={{ marginLeft: 6 }}><ExternalLink size={12} /></a>}<br />
              <span className="sub" style={{ fontSize: 11.5 }}>
                {[w.targetCents != null && `target ${formatMoney(w.targetCents, w.currency)}`, goal && `goal: ${goal.name}`, w.tracking && (w.trackingStatus && w.trackingStatus !== 'ok' ? `price check: ${w.trackingStatus.replace(/_/g, ' ')}` : w.priceCheckedAt ? `checked ${new Date(w.priceCheckedAt).toLocaleDateString()}` : 'price check queued')].filter(Boolean).join(' · ')}
              </span>
            </span>
            {hit && <span className="chip" style={{ background: 'color-mix(in srgb, var(--green) 20%, transparent)' }}>Target reached</span>}
            <label><span className="sr-only">Price of {w.title}</span><input className="field m" style={{ width: 90, height: 30 }} inputMode="decimal" defaultValue={w.priceCents != null ? (w.priceCents / 100).toString() : ''} placeholder="price"
              onBlur={(e) => { const c = cents(e.target.value); if (c !== w.priceCents && (c == null || Number.isFinite(c))) void update(w, { priceCents: c }); }} /></label>
            {data.goals.length > 0 && (
              <label><span className="sr-only">Savings goal for {w.title}</span>
                <select className="field" style={{ height: 30 }} value={w.goalId ?? ''} onChange={(e) => void update(w, { goalId: e.target.value || null })}>
                  <option value="">No goal</option>
                  {data.goals.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                </select>
              </label>
            )}
            <button className="btn sm" onClick={() => void update(w, { status: 'bought' })}>Bought</button>
            <button className="btn g sm" onClick={() => void update(w, { status: 'dropped' })}>Drop</button>
          </div>
        );
      })}
      {!wanted.length && <span className="sub">Add something you want, with a link and a target price.</span>}
      <form className="tx" onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) return;
        void run(async () => {
          const row = await api<WishItem>('/wish', { method: 'POST', body: { id: crypto.randomUUID(), title: title.trim(), url: url.trim() || null, priceCents: cents(price), targetCents: cents(target) } });
          patch({ wish: [...data.wish, row] });
          setTitle(''); setUrl(''); setPrice(''); setTarget('');
        });
      }}>
        <label style={{ flex: 2, minWidth: 140 }}><span className="sr-only">Wish list item</span><input className="field" style={{ width: '100%' }} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Something you want" /></label>
        <label style={{ flex: 2, minWidth: 140 }}><span className="sr-only">Store link</span><input className="field" style={{ width: '100%' }} type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://store link (optional)" /></label>
        <label><span className="sr-only">Price</span><input className="field m" style={{ width: 80 }} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="price" /></label>
        <label><span className="sr-only">Target price</span><input className="field m" style={{ width: 80 }} inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="target" /></label>
        <button className="btn" type="submit"><Plus size={14} /> Add</button>
      </form>
      {done.length > 0 && (
        <details>
          <summary className="sub" style={{ cursor: 'pointer' }}>{done.length} bought or dropped</summary>
          {done.map((w) => (
            <div key={w.id} className="tx" style={{ color: 'var(--muted)' }}>
              <span style={{ flex: 1 }}>{w.title} · {w.status}</span>
              <button className="btn g sm" onClick={() => void update(w, { status: 'wanted' })}>Want again</button>
              <button className="btn g i" aria-label={`Delete ${w.title}`} onClick={() => void run(async () => { await api(`/wish/${w.id}`, { method: 'DELETE' }); patch({ wish: data.wish.filter((x) => x.id !== w.id) }); })}><Trash2 size={14} /></button>
            </div>
          ))}
        </details>
      )}
    </section>
  );
}
