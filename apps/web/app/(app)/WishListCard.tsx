'use client';
import { useId } from 'react';
import Link from 'next/link';
import { Gift } from 'lucide-react';
import { formatMoney } from '@lifeos/shared';
import { CardHead } from '@/components/CardHead';
import type { Home, Widget } from './Widgets';

const TILE_COLORS = ['peach', 'sapphire', 'mauve'];

export function WishListCard({ home, tiles = false }: { home: Home; tiles?: boolean }) {
  const heading = useId();
  const alertFor = (id: string) => home.wishAlerts.find((a) => a.itemId === id)?.message;
  const items = (home.money?.wish ?? []).filter((w) => w.status === 'wanted').sort((a, b) => Number(!!alertFor(b.id)) - Number(!!alertFor(a.id)));
  return (
    <section className="card widget" aria-labelledby={heading}>
      <CardHead id={heading} icon={Gift} color="green" title="Wish list" note={items.length ? `${items.length} wanted` : ''}><Link href="/money">Money →</Link></CardHead>
      {tiles ? (
        <div className="wish-tiles">
          {items.slice(0, 3).map((w, i) => (
            <Link key={w.id} href={`/money?open=${w.id}`} style={{ '--c': `var(--${TILE_COLORS[i]})` } as React.CSSProperties}>
              {w.imageUrl && <img src={w.imageUrl} alt="" referrerPolicy="no-referrer" loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
              <span><b>{w.title}</b><span>{w.priceCents != null ? formatMoney(w.priceCents, w.currency) : 'no price yet'}</span></span>
            </Link>
          ))}
        </div>
      ) : (
        <div className="wishes">
          {items.slice(0, 3).map((w) => (
            <Link key={w.id} className="w-row" href={`/money?open=${w.id}`}>
              <span className="w-title">{w.title}{alertFor(w.id) ? <span className="sub wish-alert">{alertFor(w.id)!.replace(`${w.title}: `, '')}</span> : w.targetCents != null && <span className="sub">{w.priceCents != null && w.priceCents <= w.targetCents ? 'at your price' : `waiting for ${formatMoney(w.targetCents, w.currency)}`}</span>}</span>
              <b className="m">{w.priceCents != null ? formatMoney(w.priceCents, w.currency) : ''}</b>
            </Link>
          ))}
        </div>
      )}
      {home.money && !items.length && <div className="empty">Add something you want. <Link href="/money">Wish list</Link></div>}
    </section>
  );
}

export const wishList: Widget = { topic: 'Money', about: 'Things you want, with today’s price', styles: [
  { id: 'list', name: 'List', View: WishListCard },
  { id: 'tiles', name: 'Tiles', View: ({ home }) => <WishListCard home={home} tiles />, about: 'Colourful tiles with the picture and price' },
] };
