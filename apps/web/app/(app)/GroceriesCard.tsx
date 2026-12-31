'use client';
import { useId, useState } from 'react';
import Link from 'next/link';
import { Check, Plus, ShoppingBasket } from 'lucide-react';
import { splitList } from '@lifeos/shared';
import { CardHead } from '@/components/CardHead';
import { sendDraft } from '@/lib/draft';
import { useGroceries } from './meals/Groceries';
import type { Home, Widget } from './Widgets';

const SHOWN = 6;

// shortcut: every copy loads its own list, so a second one shows a tick only after a reload; move it into Home if anyone uses two.
function GroceriesCard({ home }: { home: Home }) {
  const heading = useId();
  const { items, add, tick } = useGroceries(home.say);
  const [draft, setDraft] = useState('');
  const left = items?.filter((i) => !i.done) ?? [];
  const list = [...left, ...(items ?? []).filter((i) => i.done)];
  return (
    <section className="card widget" aria-labelledby={heading}>
      <CardHead id={heading} icon={ShoppingBasket} color="green" title="Groceries" note={left.length ? `${left.length} to buy` : ''}><Link href="/meals">Meals →</Link></CardHead>
      <form className="add-row" onSubmit={(e) => { e.preventDefault(); if (splitList(draft).length) void sendDraft(draft, setDraft, (text) => add(splitList(text))); }}>
        <Plus size={15} aria-hidden />
        <label style={{ flex: 1, display: 'flex' }}><span className="sr-only">Add groceries</span><input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Milk, eggs, bread" /></label>
      </form>
      <div className="grocery-rows">
        {list.slice(0, SHOWN).map((i) => <button key={i.id} aria-pressed={i.done} onClick={() => void tick(i.id, !i.done)}><span aria-hidden>{i.done && <Check size={13} strokeWidth={3} />}</span>{i.name}</button>)}
      </div>
      {list.length > SHOWN && <Link href="/meals" className="sub">{list.length - SHOWN} more in Meals</Link>}
      {items && !items.length && <div className="empty">Nothing to buy.</div>}
    </section>
  );
}

export const groceries: Widget = { topic: 'Notes and lists', about: 'Your grocery list from Meals', styles: [{ id: 'list', name: 'List', View: GroceriesCard }] };
