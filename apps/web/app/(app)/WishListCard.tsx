'use client';
import { useId } from 'react';
import Link from 'next/link';
import { Gift } from 'lucide-react';
import { formatMoney } from '@lifeos/shared';
import { CardHead } from '@/components/CardHead';
import type { Home, Widget } from './Widgets';

export function WishListCard({ home }: { home: Home }) {
  const heading = useId();
  const alertFor = (id: string) => home.wishAlerts.find((a) => a.itemId === id)?.message;
  const items = (home.money?.wish ?? []).filter((w) => w.status === 'wanted').sort((a, b) => Number(!!alertFor(b.id)) - Number(!!alertFor(a.id)));
  return (
    <section className="card widget" aria-labelledby={heading}>
      <CardHead id={heading} icon={Gift} color="green" title="Wish list" note={items.length ? `${items.length} wanted` : ''}><Link href="/money">Money →</Link></CardHead>
      <div className="wishes">
        {items.slice(0, 3).map((w) => (
          <Link key={w.id} className="w-row" href={`/money?open=${w.id}`}>
            <span className="w-title">{w.title}{alertFor(w.id) ? <span className="sub wish-alert">{alertFor(w.id)!.replace(`${w.title}: `, '')}</span> : w.targetCents != null && <span className="sub">{w.priceCents != null && w.priceCents <= w.targetCents ? 'at your price' : `waiting for ${formatMoney(w.targetCents, w.currency)}`}</span>}</span>
            <b className="m">{w.priceCents != null ? formatMoney(w.priceCents, w.currency) : ''}</b>
          </Link>
        ))}
      </div>
      {home.money && !items.length && <div className="empty">Add something you want. <Link href="/money">Wish list</Link></div>}
    </section>
  );
}

export const wishList: Widget = { topic: 'Money', about: 'Things you want, with today’s price', styles: [{ id: 'list', name: 'List', View: WishListCard }] };
