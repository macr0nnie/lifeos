'use client';
import { useState } from 'react';
import { ExternalLink, Gift, LayoutGrid, List, Trash2, Plus } from 'lucide-react';
import { LongList } from '@/components/LongList';
import { dealShortcut, formatMoney, type PricePoint, type WishAlert, type WishItem } from '@lifeos/shared';
import { showDate } from '@/lib/dates';
import { useAppSettings } from '@/lib/app-settings';
import { api } from '@/lib/client-api';
import { shownFirst } from '@/lib/save';
import { removeLater } from '@/lib/undo';
import type { Section } from './types';

import { WishEditor, Thumbnail } from './WishEditor';
import { useKept } from '@/lib/kept';
import './wishlist.css';

function History({ item }: { item: WishItem }) {
  const [points, setPoints] = useState<PricePoint[] | null>(null);
  const [error, setError] = useState(false);
  const prices = points?.map((p) => p.priceCents) ?? [];
  const low = Math.min(...prices),
    high = Math.max(...prices);
  return (
    <details
      className="wish-full"
      onToggle={(e) => {
        if (!e.currentTarget.open) return;
        setError(false);
        void api<{ history: PricePoint[] }>('/wish/' + item.id + '/history').then(
          (r) => setPoints(r.history.filter((p) => p.currency === item.currency)),
          () => setError(true),
        );
      }}
    >
      <summary>Price history</summary>
      {error ? (
        'Reopen to retry.'
      ) : !points ? (
        'Loading…'
      ) : !points.length ? (
        'No prices recorded yet.'
      ) : (
        <>
          <div className="sub">
            Lowest {formatMoney(low, item.currency)} on {showDate(points.find(p=>p.priceCents===low)!.checkedAt)} · Highest {formatMoney(high, item.currency)}
          </div>
          {points.length > 1 && (
            <svg
              viewBox="0 0 300 60"
              role="img"
              aria-label="Prices from oldest to newest"
              style={{ width: '100%', maxWidth: 340 }}
            >
              <polyline
                points={prices
                  .map((n, i) =>
                    [3 + (i * 294) / (prices.length - 1), 55 - (50 * (n - low)) / (high - low || 1)].join(','),
                  )
                  .join(' ')}
                fill="none"
                stroke="var(--acc)"
                strokeWidth="2"
              />
            </svg>
          )}
          <div style={{ maxHeight: 140, overflow: 'auto' }}>
            {[...points].reverse().map((p, i) => (
              <div key={i}>
                {showDate(p.checkedAt)} · {formatMoney(p.priceCents, item.currency)} · {p.source}
              </div>
            ))}
          </div>
        </>
      )}
    </details>
  );
}

const STATUS: Record<string, string> = {
  ok: 'price found',
  blocked: "the store's robots.txt asks bots not to read that page",
  no_price_found: 'no price found on that page',
  refused: "that link points somewhere LifeOS won't fetch",
  unreachable: "couldn't reach the store",
  not_found: 'the page was not found',
  http_403: 'the store refused the request',
  http_429: 'the store asked to slow down',
  other_currency: 'the store shows a different currency',
  disabled: 'stopped after 5 failed checks; re-enable to retry',
};
export const statusText = (s: string | null) => (s ? (STATUS[s] ?? s.replace(/_/g, ' ')) : 'queued');

export function WishList({
  data,
  patch,
  run,
  alerts,
  readAlert,
  setNotice,
}: Section & { alerts: WishAlert[]; readAlert: (id: string) => void }) {
  const { app } = useAppSettings();
  const [mode, setMode] = useKept<'list' | 'cards'>('wishes.mode', 'list');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useKept('wishes.filter', 'All');
  const [sort, setSort] = useKept('wishes.sort', 'Recent');
  const [edit, setEdit] = useState('');
  const [adding, setAdding] = useState(false);
  const [collapsed, setCollapsed] = useKept('wishes.collapsed', app.plain && !data.wish.length);
  const update = (w: WishItem, body: Partial<WishItem>) =>
    run(async () => {
      const row = await api<WishItem>(`/wish/${w.id}`, { method: 'PATCH', body });
      patch((d) => ({ wish: d.wish.map((x) => (x.id === w.id ? row : x)) }));
    });
  const wanted = data.wish.filter((w) => w.status === 'wanted');
  const track = (w: WishItem, on: boolean) =>
    run(async () => {
      const show = (tracking: boolean) => patch((d) => ({ wish: d.wish.map((x) => (x.id === w.id ? { ...x, tracking } : x)) }));
      const save = <T,>(method: 'POST' | 'DELETE') => shownFirst(() => show(on), () => api<T>(`/wish/${w.id}/track`, { method }), () => show(!on));
      if (!on) {
        await save('DELETE');
        patch((d) => ({
          wish: d.wish.map((x) => (x.id === w.id ? { ...x, tracking: false, trackingStatus: null } : x)),
        }));
        return;
      }
      const res = await save<{ status: string; priceCents?: number }>('POST');
      patch((d) => ({
        wish: d.wish.map((x) =>
          x.id === w.id
            ? {
                ...x,
                tracking: true,
                trackingStatus: res.status,
                priceCheckedAt: new Date().toISOString(),
                priceCents: res.status === 'ok' && res.priceCents != null ? res.priceCents : x.priceCents,
              }
            : x,
        ),
      }));
      setNotice(
        res.status === 'ok'
          ? `${w.title}: ${formatMoney(res.priceCents!, w.currency)} on the store page. Checking daily.`
          : `${w.title}: ${statusText(res.status)}. It will try again later.`,
      );
    });
  const done = data.wish.filter((w) => w.status !== 'wanted');

  const totals = new Map<string, number>();
  for (const w of wanted)
    if (w.priceCents != null) totals.set(w.currency, (totals.get(w.currency) ?? 0) + w.priceCents);
  const goalFor = (w: WishItem) =>
    w.savingsTarget
      ? { haveCents: w.savedCents, targetCents: w.savingsTarget, name: 'Saved' }
      : data.goals.find((g) => g.id === w.goalId);
  const hit = (w: WishItem) => w.priceCents != null && w.targetCents != null && w.priceCents <= w.targetCents;
  const visible = wanted.filter(
    (w) =>
      [w.title, w.url, w.notes, w.category].join(' ').toLowerCase().includes(query.toLowerCase()) &&
      (filter === 'All' ||
        (filter === 'High priority' && w.priority === 'High') ||
        (filter === 'At target' && hit(w)) ||
        (filter === 'Saving' && goalFor(w)) ||
        (filter === 'Tracking' && w.tracking)),
  );
  if (sort === 'Price')
    visible.sort(
      (a, b) => a.currency.localeCompare(b.currency) || (a.priceCents ?? Infinity) - (b.priceCents ?? Infinity),
    );
  if (sort === 'Priority')
    visible.sort(
      (a, b) => ['High', 'Medium', 'Low'].indexOf(a.priority) - ['High', 'Medium', 'Low'].indexOf(b.priority),
    );
  return (
    <section className="card wishlist" aria-labelledby="h-wish">
      <div className="w-head">
        <Gift size={16} aria-hidden />
        <h2 id="h-wish">Wish list</h2>
        <span className="sub">
          {wanted.length} wanted · {[...totals].map(([c, n]) => formatMoney(n, c)).join(' + ') || 'No prices yet'}
        </span>
        <button
          className="btn sm"
          style={{ marginLeft: 'auto' }}
          aria-expanded={adding && !collapsed}
          onClick={() => {
            setAdding(true);
            setCollapsed(false);
          }}
        >
          <Plus size={14} aria-hidden />
          New wish
        </button>
        <button
          className="btn g sm"
          aria-expanded={!collapsed}
          onClick={() => setCollapsed(!collapsed)}
        >
          {collapsed ? 'Expand' : 'Collapse'}
        </button>
      </div>
      {!collapsed && (
        <>
          {alerts.map((a) => (
            <div key={a.id} className="tx" data-soon>
              <span style={{ flex: 1 }}>
                {a.message}
                <br />
                <span className="sub" style={{ fontSize: 11.5 }}>
                  {showDate(a.createdAt)}
                </span>
              </span>
              <button className="btn g sm" onClick={() => readAlert(a.id)}>
                Got it
              </button>
            </div>
          ))}

          {adding && (
            <WishEditor
              data={data}
              patch={patch}
              run={run}
              close={() => {
                setAdding(false);
                setQuery('');
                setFilter('All');
              }}
            />
          )}
          <div className="wish-line">
            <input
              className="field"
              aria-label="Search wishlist"
              placeholder="Search items or stores"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <select
              className="field"
              aria-label="Filter wishlist"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              {['All', 'High priority', 'At target', 'Saving', 'Tracking'].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            <select className="field" aria-label="Sort wishlist" value={sort} onChange={(e) => setSort(e.target.value)}>
              {['Recent', 'Price', 'Priority'].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            <button className="btn" aria-pressed={mode === 'list'} onClick={() => setMode('list')}>
              <List size={15} />
              List
            </button>
            <button className="btn" aria-pressed={mode === 'cards'} onClick={() => setMode('cards')}>
              <LayoutGrid size={15} />
              Cards
            </button>
          </div>
          {!visible.length && (
            <div className="sub">
              {wanted.length ? 'No matching items.' : 'Paste a link above to start tracking a product.'}
            </div>
          )}
          <div className={'wish-items ' + mode}>
            <LongList items={visible}>{(w) => {
              const goal = goalFor(w);
            const shortcut=w.url?dealShortcut(w.url):null;
              const money = (n: number) => formatMoney(n, w.currency);
              return (
                <article className="wish-product" key={w.id} data-id={w.id}>
                  <Thumbnail url={w.imageUrl} />
                  <div className="wish-info">
                    <strong className="two-lines">{w.title}</strong>{' '}
                    {w.url && (
                      <a
                        href={w.url}
                        target="_blank"
                        rel="noreferrer noopener"
                        aria-label={'Open ' + w.title + ' store page'}
                      >
                        {new URL(w.url).hostname.replace(/^www\./, '')} <ExternalLink size={12} />
                      </a>
                    )}
                    <div className="sub">
                      {[w.category, w.priority + ' priority', w.availability].filter(Boolean).join(' · ')}
                    </div>
                    <div className="wish-line">
                      <b className="m">{w.priceCents == null ? 'Price unknown' : money(w.priceCents)}</b>
                      {w.targetCents != null && <span className="sub">Target {money(w.targetCents)}</span>}
                      {hit(w) && <span className="chip">Target reached</span>}
                    </div>
                    {goal && (
                      <div className="wish-goal">
                        <progress aria-label={'Savings for ' + w.title} max={goal.targetCents} value={goal.haveCents} />
                        <div>
                          {goal.name} · {money(goal.haveCents)} of {money(goal.targetCents)} ·{' '}
                          {goal.haveCents >= goal.targetCents
                            ? 'Goal reached'
                            : money(goal.targetCents - goal.haveCents) + ' left'}
                        </div>
                      </div>
                    )}
                    {w.notes && <div>{w.notes}</div>}
                    {(w.tracking || w.trackingStatus === 'disabled') && (
                      <div className="sub">
                        price check: {statusText(w.trackingStatus)}{' '}
                        {w.priceCheckedAt && showDate(w.priceCheckedAt)}
                      </div>
                    )}
                  </div>
                  <div className="wish-line">
                    {shortcut&&<a href={shortcut.href} target="_blank" rel="noreferrer noopener">{shortcut.label}</a>}
                    {w.url && (!shortcut||w.tracking) && (
                      <label>
                        <input
                          type="checkbox"
                          checked={w.tracking}
                          onChange={(e) => void track(w, e.target.checked)}
                          aria-label={'Check the price of ' + w.title + ' daily'}
                        />{' '}
                        Daily
                      </label>
                    )}
                    <button className="btn sm" onClick={() => setEdit(edit === w.id ? '' : w.id)}>
                      Edit
                    </button>
                    <button className="btn sm" onClick={() => void update(w, { status: 'bought' })}>
                      Bought
                    </button>
                    <button className="btn g sm" onClick={() => void update(w, { status: 'dropped' })}>
                      Drop
                    </button>
                  </div>
                  {edit === w.id && (
                    <WishEditor item={w} data={data} patch={patch} run={run} close={() => setEdit('')} />
                  )}
                  <History item={w} />
                </article>
              );
            }}</LongList>
          </div>
          {done.length > 0 && (
            <details>
              <summary className="sub" style={{ cursor: 'pointer' }}>
                {done.length} bought or dropped
              </summary>
              {done.map((w) => (
                <div key={w.id} className="tx" style={{ color: 'var(--muted)' }}>
                  <span style={{ flex: 1 }}>
                    {w.title} · {w.status}
                  </span>
                  <button className="btn g sm" onClick={() => void update(w, { status: 'wanted' })}>
                    Want again
                  </button>
                  <button
                    className="btn g i"
                    aria-label={`Delete ${w.title}`}
                    onClick={() =>
                      removeLater(
                        w.title,
                        () => patch((d) => ({ wish: d.wish.filter((x) => x.id !== w.id) })),
                        () => patch((d) => ({ wish: [...d.wish.filter((x) => x.id !== w.id), w] })),
                        () => api(`/wish/${w.id}`, { method: 'DELETE' }),
                      )
                    }
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </details>
          )}
        </>
      )}
    </section>
  );
}
