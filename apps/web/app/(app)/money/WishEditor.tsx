'use client';
import { useEffect, useRef, useState } from 'react';
import { Package } from 'lucide-react';
import { dealShortcut, productLinkTitle, fetchableUrl, type ProductPreview, type WishItem } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import type { Section } from './types';

const amount = (n?: number | null) => (n == null ? '' : String(n / 100));
// A blank amount is deliberate; malformed text must not turn into null when JSON is encoded.
function cents(value: string): number | null | undefined {
  const v = value.trim();
  if (!v) return null;
  if (!/^(?:(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{0,2})?|\.\d{1,2})$/.test(v)) return undefined;
  const n = Math.round(Number(v.replace(/,/g, '')) * 100);
  return Number.isSafeInteger(n) && n <= 100_000_000 ? n : undefined;
}
const numeric = { type: 'text', inputMode: 'decimal', className: 'field m' } as const;
const unavailable = (status: string) => {
  if (status === 'blocked') return 'The store does not allow automated access.';
  if (status === 'http_403') return 'The store refused the request.';
  if (status === 'http_429') return 'The store asked us to slow down.';
  if (status === 'refused') return 'LifeOS cannot safely fetch this link.';
  if (status === 'not_found') return 'The product page was not found.';
  if (status === 'no_price_found') return 'No public price was found.';
  return 'Could not reach the store.';
};

export function Thumbnail({ url }: { url?: string | null }) {
  const [failed, setFailed] = useState('');
  return (
    <div className="wish-image">
      {url && url !== failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(url)} />
      ) : (
        <Package size={23} />
      )}
    </div>
  );
}

export function WishEditor({ item, data, patch, run, close }: { item?: WishItem; close: () => void } & Omit<Section, 'setNotice'>) {
  const [url, setUrl] = useState(item?.url ?? '');
  const [title, setTitle] = useState(item?.title ?? '');
  const [price, setPrice] = useState(amount(item?.priceCents));
  const [currency, setCurrency] = useState(item?.currency ?? 'USD');
  const [image, setImage] = useState(item?.imageUrl ?? '');
  const [stock, setStock] = useState(item?.availability ?? '');
  const [daily, setDaily] = useState(item?.tracking ?? false);
  const [hint, setHint] = useState('');
  const [retryable, setRetryable] = useState(false);
  const [error, setError] = useState<{ field: string; message: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [goal, setGoal] = useState(
    item?.savingsTarget ? 'personal' : (data.goals.find((g) => g.id === item?.goalId)?.id ?? ''),
  );
  const [target, setTarget] = useState(amount(item?.targetCents));
  const request = useRef(0);
  // Track intentional edits rather than comparing text with the last preview.
  const edited = useRef({ title: false, price: false, currency: !!item, daily: false });
  const selectedCurrency = useRef(currency);
  const lastLink = useRef(item?.url?.trim() ?? '');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      request.current++;
    },
    [],
  );
  function lookup(value: string, force = false) {
    const link = value.trim();
    setUrl(value);
    if (link === lastLink.current && !force) return;
    lastLink.current = link;
    const ticket = ++request.current;
    clearTimeout(timer.current);
    setHint('');
    setRetryable(false);
    setImage('');
    setStock('');
    setLoading(false);
    if (!edited.current.title) setTitle('');
    if (!edited.current.price) setPrice('');
    if (!edited.current.currency && !edited.current.price) {
      selectedCurrency.current = 'USD';
      setCurrency('USD');
    }
    if (!edited.current.daily) setDaily(false);
    if (!link) return;
    if (item && link === item.url && !force) {
      if (!edited.current.title) setTitle(item.title);
      if (!edited.current.price) setPrice(amount(item.priceCents));
      setImage(item.imageUrl ?? '');
      setStock(item.availability ?? '');
      if (!edited.current.daily) setDaily(item.tracking);
      return;
    }
    if (!fetchableUrl(link)) {
      setHint('Use a public HTTP or HTTPS product link without login details.');
      return;
    }
    const fallback = productLinkTitle(link);
    const shortcut = dealShortcut(link);
    if (shortcut) {
      if (!edited.current.title) setTitle(fallback);
      setDaily(false);
      setHint('This store is saved as a bookmark. No price was fetched. Enter its price manually; ' + shortcut.label + ' is available after saving.' + (!edited.current.title ? ' Name inferred from the link.' : ''));
      return;
    }

    setLoading(true);
    timer.current = setTimeout(async () => {
      try {
        const p = await api<ProductPreview>('/wish/preview', {
          method: 'POST',
          body: { url: link },
          idempotent: false,
        });
        if (ticket !== request.current) return;
        if (!edited.current.title) setTitle(p.title || fallback);
        const found = p.status === 'ok' && typeof p.priceCents === 'number' && Number.isSafeInteger(p.priceCents)
          && p.priceCents > 0 && p.priceCents <= 100_000_000 && !!p.currency && /^[A-Z]{3}$/.test(p.currency);
        const keepCurrency = edited.current.currency || edited.current.price;
        const mismatch = found && keepCurrency && p.currency !== selectedCurrency.current;
        if (found && !mismatch && !edited.current.price) {
          setPrice(amount(p.priceCents));
          selectedCurrency.current = p.currency!;
          setCurrency(p.currency!);
          if (p.currency !== 'USD') setGoal((g) => (g === 'personal' ? g : ''));
        }
        setStock(p.availability ?? '');
        setImage(p.imageUrl ?? '');
        const blocked = ['blocked', 'refused', 'http_403', 'not_found'].includes(p.status);
        if (blocked || mismatch) setDaily(false);
        else if (!edited.current.daily) setDaily(true);
        const missing = (!p.title && !edited.current.title ? ' Name inferred from the link.' : '') + (!p.imageUrl && p.status === 'ok' ? ' No public picture found.' : '');
        if (mismatch) {
          setHint('The store reports ' + p.currency + ', not ' + selectedCurrency.current + '. No price was copied. Enter a price in your selected currency or add a separate item.' + missing);
          setRetryable(!item && !edited.current.price);
        }
        else if (found) setHint((edited.current.price ? 'Store price found; your entered price was kept.' : 'Store price found. Review the product, variant and price before saving.') + missing);
        else {
          setHint(unavailable(p.status === 'ok' ? 'no_price_found' : p.status) + ' Enter a price manually or save the link with an unknown price.' + missing);
          setRetryable(!blocked && p.status !== 'http_429');
        }
      } catch {
        if (ticket !== request.current) return;
        if (!edited.current.title) setTitle(fallback);
        if (!edited.current.daily) setDaily(false);
        setHint('Could not look up this link. Enter a price manually or save the link with an unknown price.' + (!edited.current.title ? ' Name inferred from the link.' : ''));
        setRetryable(true);
      } finally {
        if (ticket === request.current) setLoading(false);
      }
    }, 450);
  }
  return (
    <form
      className="wish-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (saving || loading || !title.trim()) return;
        const form = new FormData(e.currentTarget);
        const text = (key: string) => String(form.get(key) ?? '').trim();
        const link = url.trim() || null;
        const personal = goal === 'personal';
        const amounts = [
          { field: 'price', label: 'Price', value: cents(price) },
          { field: 'target', label: 'Target price', value: cents(target) },
          ...(personal ? [
            { field: 'goal', label: 'Savings target', value: cents(text('goal')) },
            { field: 'saved', label: 'Already saved', value: cents(text('saved')) },
          ] : []),
        ];
        const invalid = amounts.find((a) => a.value === undefined || (a.field === 'goal' && !a.value));
        if (invalid) {
          setError({ field: invalid.field, message: invalid.label + ': enter a valid amount ' + (invalid.field === 'goal' ? 'greater than zero' : 'of zero or more') + ' with up to two decimal places.' });
          return;
        }
        setError(null);
        const body = {
          title: title.trim(),
          priceCents: cents(price) ?? null,
          targetCents: cents(target) ?? null,
          currency,
          imageUrl: image || null,
          availability: stock || null,
          category: text('category') || null,
          priority: text('priority'),
          notes: text('notes') || null,
          savingsTarget: personal ? (cents(text('goal')) ?? null) : null,
          savedCents: personal ? (cents(text('saved')) ?? 0) : 0,
          goalId: !personal && currency === 'USD' && goal ? goal : null,
        };
        setSaving(true);
        void run(async () => {
          const row = await api<WishItem>(item ? '/wish/' + item.id : '/wish', {
            method: item ? 'PATCH' : 'POST',
            body: item
              ? { ...body, ...(link !== item.url ? { url: link, tracking: !!link && daily } : {}) }
              : { ...body, url: link, tracking: !!link && daily, id: crypto.randomUUID() },
          }).catch((e: unknown) => {
            setError({ field: 'save', message: e instanceof Error ? e.message : 'Could not save this wish. Try again.' });
            throw e;
          });
          patch((d) => ({ wish: item ? d.wish.map((w) => (w.id === row.id ? row : w)) : [row, ...d.wish] }));
          close();
        }).finally(() => setSaving(false));
      }}
    >
      <>
        <label className="wish-full">
          Store link
          <input
            type="url"
            className="field"
            maxLength={2000}
            placeholder="Paste a product link or enter details below"
            value={url}
            onChange={(e) => lookup(e.target.value)}
          />
        </label>
        {(loading || hint) && (
          <div className="wish-full sub" aria-live="polite">
            {loading ? 'Looking up product…' : hint}
            {!loading && retryable && <button type="button" className="btn g sm" onClick={() => lookup(url, true)}>Retry lookup</button>}
          </div>
        )}
        {image && <Thumbnail key={image} url={image} />}
      </>
      <label className="wish-wide">
        Wish list item
        <input
          required
          maxLength={120}
          className="field"
          placeholder="Product name"
          value={title}
          onChange={(e) => { edited.current.title = true; setTitle(e.target.value); }}
        />
      </label>
      <label>
        Price
        <input {...numeric} value={price} aria-invalid={error?.field === 'price' || undefined} onChange={(e) => { edited.current.price = true; setPrice(e.target.value); setError(null); }} />
      </label>
      <label>
        Currency
        <input
          className="field"
          required
          pattern="[A-Z]{3}"
          maxLength={3}
          readOnly={!!item}
          value={currency}
          onChange={(e) => {
            edited.current.currency = true;
            const next = e.target.value.toUpperCase();
            if (selectedCurrency.current !== next && !edited.current.price && price) {
              setPrice('');
              setHint('Currency changed. Enter a price in the new currency or retry the lookup.');
              setRetryable(!!fetchableUrl(url) && !dealShortcut(url));
            }
            selectedCurrency.current = next;
            setCurrency(next);
            if (next !== 'USD') setGoal((g) => (g === 'personal' ? g : ''));
          }}
        />
      </label>
      <label>
        Target price
        <input {...numeric} value={target} aria-invalid={error?.field === 'target' || undefined} onChange={(e) => { if (e.target.value.trim()) edited.current.currency = true; setTarget(e.target.value); setError(null); }} />
      </label>
      <label>
        Priority
        <select className="field" name="priority" defaultValue={item?.priority ?? 'Medium'}>
          <option>High</option>
          <option>Medium</option>
          <option>Low</option>
        </select>
      </label>
      <label>
        Category
        <input
          className="field"
          name="category"
          maxLength={50}
          placeholder="Optional"
          defaultValue={item?.category ?? ''}
        />
      </label>
      <label>
        Savings
        <select aria-label="Savings" className="field" value={goal} onChange={(e) => { if (e.target.value && e.target.value !== 'personal') edited.current.currency = true; setGoal(e.target.value); }}>
          <option value="">No goal</option>
          <option value="personal">Individual goal</option>
          {currency === 'USD' &&
            data.goals.map((g) => (
              <option key={g.id} value={g.id}>
                Finance · {g.name}
              </option>
            ))}
        </select>
      </label>
      {goal === 'personal' && (
        <>
          <label>
            Save toward ({currency})
            <input
              {...numeric}
              required
              aria-invalid={error?.field === 'goal' || undefined}
              name="goal"
              onChange={() => { edited.current.currency = true; setError(null); }}
              defaultValue={amount(item?.savingsTarget) || target || price}
            />
          </label>
          <label>
            Already saved
            <input {...numeric} name="saved" onChange={() => { edited.current.currency = true; setError(null); }} aria-invalid={error?.field === 'saved' || undefined} defaultValue={amount(item?.savedCents) || '0'} />
          </label>
          <span className="sub wish-full">Tracks money set aside for this item. No funds move when you save.</span>
        </>
      )}
      {item && (
        <label className="wish-full">
          Notes
          <textarea className="field" name="notes" maxLength={2000} defaultValue={item.notes ?? ''} />
        </label>
      )}
      {error && <div role="alert" className="wish-full" style={{ color: 'var(--red)' }}>{error.message}</div>}
      <div className="wish-full wish-line">
        {url && !dealShortcut(url) && (!item || url.trim() !== item.url) && (
          <label>
            <input type="checkbox" checked={daily} onChange={(e) => { edited.current.daily = true; setDaily(e.target.checked); }} /> Check daily{' '}
            {stock && ' · ' + stock}
          </label>
        )}
        <button className="btn p" disabled={saving || loading || !title.trim() || (!!url && !fetchableUrl(url))}>
          {item ? 'Save changes' : 'Add'}
        </button>
        {item && (
          <button className="btn g" type="button" onClick={close}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
