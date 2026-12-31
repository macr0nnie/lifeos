'use client';
import { useId } from 'react';
import Link from 'next/link';
import { Popcorn } from 'lucide-react';
import { CardHead } from '@/components/CardHead';
import { KIND_LABEL, progressText } from './downtime/media';
import type { Home, Widget } from './Widgets';

const COVER_COLORS = ['mauve', 'peach', 'blue', 'red'];

export function Reading({ home, rows = false }: { home: Home; rows?: boolean }) {
  const heading = useId();
  const books = home.downtime?.bookorbit?.books ?? [];
  const items = home.downtime?.items ?? [];
  const watching = items.filter((m) => m.status === 'current');
  const all = [
    ...watching.map((m) => ({ key: m.id, title: m.title, href: `/downtime?open=${m.id}`, cover: m.coverUrl, rawg: m.source === 'rawg', note: progressText(m) || KIND_LABEL[m.kind].toLowerCase(), part: m.total ? m.progress / m.total : null })),
    ...books.map((b) => ({ key: `b${b.bookId}`, title: b.title, href: '/downtime', cover: null, rawg: false, note: b.progress != null ? `${Math.round(b.progress)}%` : 'book', part: b.progress != null ? b.progress / 100 : null })),
  ];
  const next = items.filter((m) => m.status === 'planning').map((m) => ({ key: m.id, title: m.title, href: `/downtime?open=${m.id}`, cover: m.coverUrl, rawg: m.source === 'rawg', note: 'up next', part: null }));
  const shown = [...all, ...next].slice(0, 4);
  return (
    <section className="card widget" aria-labelledby={heading}>
      <CardHead id={heading} icon={Popcorn} color="teal" title="Reading and watching" note={all.length ? `${all.length} on the go` : ''}><Link href="/downtime">Downtime →</Link></CardHead>
      {rows ? (
        <div className="read-rows">
          {shown.map((x) => <Link key={x.key} className="w-row" href={x.href}><span className="w-title">{x.title}</span><span className="meta">{x.note}</span></Link>)}
        </div>
      ) : (
        <div className="covers">
          {shown.map((x, i) => (
            <Link key={x.key} href={x.href} title={x.title} aria-label={`${x.title}, ${x.note}`}>
              {/* The title stays readable when there is no picture, or it can't load. */}
              <span className="cover" style={{ '--c': `var(--${COVER_COLORS[i]})` } as React.CSSProperties}><b>{x.title}</b>{x.cover && <img src={x.cover} alt="" referrerPolicy="no-referrer" loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}</span>
              {x.part !== null && <span className="goal-bar"><i style={{ width: `${Math.min(100, x.part * 100)}%` }} /></span>}
              <span className="sub">{x.note}</span>
            </Link>
          ))}
        </div>
      )}
      {shown.some((m) => m.rawg) && <span className="sub">Game data and covers from <a href="https://rawg.io" target="_blank" rel="noreferrer noopener">RAWG</a>.</span>}
      {home.downtime?.bookorbit?.status === 'error' && <span className="sub" style={{ fontSize: 12 }}>BookOrbit sync failed. <Link href="/settings/connections">Connections</Link></span>}
      {home.downtime && !all.length && !next.length && <div className="empty">Nothing on the go. <Link href="/downtime">Downtime</Link></div>}
    </section>
  );
}

export const reading: Widget = { topic: 'Downtime', about: 'Books, shows and films you are in the middle of', styles: [
  { id: 'covers', name: 'Covers', View: Reading },
  { id: 'list', name: 'List', View: ({ home }) => <Reading home={home} rows />, about: 'Titles and how far you are, without covers' },
] };
