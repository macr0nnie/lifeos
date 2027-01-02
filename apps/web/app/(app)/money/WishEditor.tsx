'use client';
import { useEffect, useRef, useState } from 'react';
import { Package } from 'lucide-react';
import { dealShortcut, productLinkTitle, fetchableUrl, type ProductPreview, type WishItem } from '@lifeos/shared';
import { useAppSettings } from '@/lib/app-settings';
import { api } from '@/lib/client-api';
import type { Section } from './types';

const amount = (n?: number | null) => (n == null ? '' : String(n / 100));
const cents = (v: string) => (v.trim() ? Math.round(Number(v) * 100) : null);
const numeric = { type: 'number', min: 0, max: 1000000, step: '0.01', className: 'field m' } as const;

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
  const { app } = useAppSettings();
  const [currency, setCurrency] = useState(item?.currency ?? app.currency);
  const [image, setImage] = useState(item?.imageUrl ?? '');
  const [stock, setStock] = useState(item?.availability ?? '');
  const [daily, setDaily] = useState(item?.tracking ?? false);
  const [hint, setHint] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [goal, setGoal] = useState(
    item?.savingsTarget ? 'personal' : (data.goals.find((g) => g.id === item?.goalId)?.id ?? ''),
  );
  const [target, setTarget] = useState(amount(item?.targetCents));
  const request = useRef(0);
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
  function lookup(value: string) {
    const link = value.trim();
    setUrl(value);
    if (link === lastLink.current) return;
    lastLink.current = link;
    const ticket = ++request.current;
    clearTimeout(timer.current);
    setHint('');
    setImage('');
    setStock('');
    setLoading(false);
    if (!edited.current.title) setTitle('');
    if (!edited.current.price) setPrice('');
    if (!edited.current.currency && !edited.current.price) {
      selectedCurrency.current = app.currency;
      setCurrency(app.currency);
    }
    if (!edited.current.daily) setDaily(false);
    if (!link) return;
    if (item && link === item.url) {
      if (!edited.current.title) setTitle(item.title);
      if (!edited.current.price) setPrice(amount(item.priceCents));
      setImage(item.imageUrl ?? '');
      setStock(item.availability ?? '');
      if (!edited.current.daily) setDaily(item.tracking);
      return;
    }
    if (!fetchableUrl(value)) {
      setHint('Use a public HTTP or HTTPS product link without login details.');
      return;
    }
    const fallback = productLinkTitle(value);
    const applyFallback = () => {
      if (!edited.current.title) setTitle(fallback);
      if (!edited.current.daily) setDaily(false);
      setHint('Could not look up this link. Enter a price manually or save it with an unknown price.');
    };
    const shortcut=dealShortcut(value);
    if(shortcut){
      applyFallback();
      setDaily(false);
      setHint('Link only · '+shortcut.label+' will be available after saving.');
      return;
    }
    setLoading(true);
    timer.current = setTimeout(async () => {
      try {
        const p = await api<ProductPreview>('/wish/preview', {
          method: 'POST',
          body: { url: value.trim() },
          idempotent: false,
        });
        if (ticket !== request.current) return;
        if (!edited.current.title) setTitle(p.title || fallback);
        const found = p.status === 'ok' && typeof p.priceCents === 'number' && Number.isSafeInteger(p.priceCents) && p.priceCents > 0 && p.priceCents <= 100000000 && !!p.currency && /^[A-Z]{3}$/.test(p.currency);
        const mismatch = found && (edited.current.currency || edited.current.price) && p.currency !== selectedCurrency.current;
        if (found && !mismatch && !edited.current.price && p.currency) {
          setPrice(amount(p.priceCents));
          selectedCurrency.current = p.currency;
          setCurrency(p.currency);
          if (p.currency !== app.currency) setGoal((g) => (g === 'personal' ? g : ''));
        }
        setStock(p.availability ?? '');
        setImage(p.imageUrl ?? '');
        if (mismatch) {
          setHint('Store currency differs from your selected currency. No price was copied. Enter a manual price or add a separate item.');
          setDaily(false);
          return;
        }
        const blocked = ['blocked', 'refused', 'http_403', 'not_found'].includes(p.status);
        if (blocked || !edited.current.daily) setDaily(!blocked);
        setHint(
          found
            ? edited.current.price ? 'Store price found; your entered price was kept.' : 'Check the product and variant before saving.'
            : blocked
              ? 'Automatic access unavailable. You can still save this link.'
              : 'Save the link now. LifeOS will retry automatically.',
        );
      } catch {
        if (ticket === request.current) applyFallback();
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
        const body = {
          title: title.trim(),
          priceCents: cents(price),
          targetCents: cents(target),
          currency,
          imageUrl: image || null,
          availability: stock || null,
          category: text('category') || null,
          priority: text('priority'),
          notes: text('notes') || null,
          savingsTarget: personal ? cents(text('goal')) : null,
          savedCents: personal ? (cents(text('saved')) ?? 0) : 0,
          goalId: !personal && currency === app.currency && goal ? goal : null,
        };
        setSaving(true);
        void run(async () => {
          const row = await api<WishItem>(item ? '/wish/' + item.id : '/wish', {
            method: item ? 'PATCH' : 'POST',
            body: item
              ? { ...body, ...(link !== item.url ? { url: link, tracking: !!link && daily } : {}) }
              : { ...body, url: link, tracking: !!link && daily, id: crypto.randomUUID() },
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
            autoFocus={!item}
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
        <input {...numeric} value={price} onChange={(e) => { edited.current.price = true; setPrice(e.target.value); }} />
      </label>
      <label>
        Target price
        <input {...numeric} value={target} onChange={(e) => { if (e.target.value.trim()) edited.current.currency = true; setTarget(e.target.value); }} />
      </label>
      <details className="wish-full wish-more" open={!!item}>
        <summary>More details</summary>
        <div>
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
                if (selectedCurrency.current !== next && !edited.current.price && price) setPrice('');
                selectedCurrency.current = next;
                setCurrency(next);
                if (next !== app.currency) setGoal((g) => (g === 'personal' ? g : ''));
              }}
            />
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
            <select aria-label="Savings" className="field" value={goal} onChange={(e) => setGoal(e.target.value)}>
              <option value="">No goal</option>
              <option value="personal">Individual goal</option>
              {currency === app.currency &&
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
                  min="0.01"
                  required
                  name="goal"
                  defaultValue={amount(item?.savingsTarget) || target || price}
                />
              </label>
              <label>
                Already saved
                <input {...numeric} name="saved" defaultValue={amount(item?.savedCents) || '0'} />
              </label>
              <span className="sub wish-full">Tracks money set aside for this item. No funds move when you save.</span>
            </>
          )}
        </div>
      </details>
      {item && (
        <label className="wish-full">
          Notes
          <textarea className="field" name="notes" maxLength={2000} defaultValue={item.notes ?? ''} />
        </label>
      )}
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
        <button className="btn g" type="button" onClick={close}>
          Cancel
        </button>
      </div>
    </form>
  );
}
