'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, ShoppingBasket, Trash2 } from 'lucide-react';
import { splitList, type GroceryItem } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { CardHead } from '@/components/CardHead';
import { sendDraft } from '@/lib/draft';
import { removeLater } from '@/lib/undo';

export function useGroceries(setNotice: (text: string) => void) {
  const [all, setAll] = useState<GroceryItem[] | null>(null);
  const [gone, setGone] = useState<string[]>([]); // deleted here, maybe not yet on the server
  const changes = useRef(0);
  const failed = useCallback((e: unknown) => setNotice(e instanceof Error ? e.message : 'That did not save'), [setNotice]);

  // Loads again when the phone is unlocked, so it shows what was added on the laptop meanwhile.
  useEffect(() => {
    const load = async () => {
      if (document.visibilityState !== 'visible') return;
      const before = changes.current;
      try {
        const { items } = await api<{ items: GroceryItem[] }>('/groceries');
        // A tick made while this was loading is newer than the answer.
        setAll((now) => (now && changes.current !== before ? now : items));
      } catch (e) { failed(e); }
    };
    void load();
    document.addEventListener('visibilitychange', load);
    return () => document.removeEventListener('visibilitychange', load);
  }, [failed]);

  const items = all && all.filter((i) => !gone.includes(i.id));

  async function add(names: string[]) {
    const have = new Set(items?.filter((i) => !i.done).map((i) => i.name.toLowerCase()));
    const fresh = names.filter((n) => !have.has(n.toLowerCase()) && have.add(n.toLowerCase()));
    if (!fresh.length) { setNotice('Already on the grocery list'); return true; }
    try {
      const added = await api<{ items: GroceryItem[] }>('/groceries', { method: 'POST', body: { items: fresh.map((name) => ({ id: crypto.randomUUID(), name })) } });
      changes.current++;
      setAll((now) => [...(now ?? []).filter((i) => !added.items.some((a) => a.id === i.id)), ...added.items]);
      setNotice(`Added ${fresh.length === 1 ? fresh[0] : `${fresh.length} items`} to the grocery list`);
      return true;
    } catch (e) { failed(e); return false; }
  }

  async function tick(id: string, done: boolean) {
    const show = (value: boolean) => { changes.current++; setAll((now) => now && now.map((i) => (i.id === id ? { ...i, done: value } : i))); };
    show(done);
    try { await api(`/groceries/${id}`, { method: 'PATCH', body: { done } }); } catch (e) { show(!done); failed(e); }
  }

  function remove(label: string, ids: string[]) {
    removeLater(label, () => setGone((g) => [...g, ...ids]), () => setGone((g) => g.filter((id) => !ids.includes(id))), () => api('/groceries', { method: 'DELETE', body: { ids } }));
  }

  return { items, add, tick, remove };
}

export function Groceries({ list: { items, add, tick, remove } }: { list: ReturnType<typeof useGroceries> }) {
  const [draft, setDraft] = useState('');
  if (!items) return null;
  const ticked = items.filter((i) => i.done);
  const left = items.length - ticked.length;

  return (
    <section className="card" aria-label="Grocery list">
      <CardHead id="h-groceries" icon={ShoppingBasket} color="green" title="Grocery list" note={items.length > 0 && (left ? `${left} left` : 'All done')}>
        {ticked.length > 0 && <button className="btn sm" onClick={() => remove(ticked.length === 1 ? ticked[0]!.name : `${ticked.length} ticked items`, ticked.map((i) => i.id))}>Clear ticked</button>}
      </CardHead>
      <form className="grocery-add" onSubmit={(e) => { e.preventDefault(); if (splitList(draft).length) void sendDraft(draft, setDraft, (text) => add(splitList(text))); }}>
        <input className="field" aria-label="Add groceries" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Milk, eggs, bread" enterKeyHint="done" />
        <button className="btn p" type="submit">Add</button>
      </form>
      {items.length > 0 && (
        <ul className="groceries">
          {[...items.filter((i) => !i.done), ...ticked].map((i) => (
            <li key={i.id} data-item>
              <button className="plain" aria-pressed={i.done} onClick={() => void tick(i.id, !i.done)}>
                <span className="tick">{i.done && <Check size={13} strokeWidth={3} />}</span><span className="two-lines">{i.name}</span>
              </button>
              <button className="item-x" aria-label={`Delete ${i.name}`} onClick={() => remove(i.name, [i.id])}><Trash2 size={14} /></button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
