import { Parser } from 'htmlparser2';
import { fetchableUrl, type ProductPreview } from '@lifeos/shared';

export interface FoundPrice {
  priceCents: number;
  currency: string;
}
type Node = Record<string, unknown>;
const object = (v: unknown): Node => (typeof v === 'object' && v !== null ? (v as Node) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [v]);
const clean = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');

function price(value: unknown, code: unknown): FoundPrice | null {
  const currency = clean(code).toUpperCase();
  let raw = String(value)
    .trim()
    .replace(/^(?:[A-Z]{2,3})?[$€£¥]?\s*/, '')
    .replace(/\s/g, '');
  if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(raw)) raw = raw.replace(/,/g, '');
  else if (/^(?:\d+|\d{1,3}(?:\.\d{3})+),\d{1,2}$/.test(raw)) raw = raw.replace(/\./g, '').replace(',', '.');
  if (!/^\d+(?:\.\d{1,2}0*)?$/.test(raw) || !/^[A-Z]{3}$/.test(currency)) return null;
  const priceCents = Math.round(Number(raw) * 100);
  return priceCents > 0 && priceCents <= 100000000 ? { priceCents, currency } : null;
}

function product(v: unknown, depth = 0): Node | undefined {
  if (v == null || depth > 6) return;
  for (const item of list(v)) {
    const n = object(item);
    if (list(n['@type']).some((t) => t === 'Product' || t === 'ProductGroup')) return n;
    const child = product(n['@graph'] ?? n.mainEntity, depth + 1);
    if (child) return child;
  }
}

export function extractProduct(html: string, base: string): ProductPreview {
  const meta = new Map<string, string>();
  let ld = false,
    titleTag = false,
    buffer = '',
    title = '';
  const products: Node[] = [];
  const parser = new Parser(
    {
      onopentag(name, a) {
        if (name === 'title') titleTag = true;
        if (name === 'script' && a.type?.toLowerCase().includes('ld+json')) {
          ld = true;
          buffer = '';
        }
        const key = (a.property ?? a.itemprop ?? (name === 'meta' ? a.name : '') ?? '').toLowerCase();
        const value = a.content ?? a.href ?? a.src;
        if (key && value && !meta.has(key)) meta.set(key, value);
      },
      ontext(t) {
        if (ld) buffer += t;
        if (titleTag) title += t;
      },
      onclosetag(name) {
        if (name === 'title') titleTag = false;
        if (name === 'script' && ld) {
          ld = false;
          try {
            const p = product(JSON.parse(buffer));
            if (p) products.push(p);
          } catch {
            /* Other metadata may still be usable. */
          }
        }
      },
    },
    { decodeEntities: true },
  );
  parser.end(html);
  const p = products[0] ?? {};
  const offers = [p, ...list(p.hasVariant).map(object)].flatMap((n) => list(n.offers)).map(object);
  let found: FoundPrice | null = null;
  let availability = '';
  for (const o of offers) {
    const spec = object(list(o.priceSpecification)[0]);
    availability = clean(o.availability) || availability;
    found = price(o.price ?? o.lowPrice ?? spec.price, o.priceCurrency ?? spec.priceCurrency);
    if (found) break;
  }
  found ??= price(
    meta.get('product:price:amount') ?? meta.get('og:price:amount') ?? meta.get('price'),
    meta.get('product:price:currency') ?? meta.get('og:price:currency') ?? meta.get('pricecurrency'),
  );
  const name =
    clean(p.name) ||
    clean(meta.get('og:title')) ||
    clean(meta.get('twitter:title')) ||
    clean(meta.get('name')) ||
    clean(title);
  const image = list(p.image)[0];
  const src =
    clean(image) ||
    clean(object(image).url) ||
    clean(meta.get('og:image')) ||
    clean(meta.get('twitter:image')) ||
    clean(meta.get('image'));
  let imageUrl: string | undefined;
  if (src && URL.canParse(src, base)) {
    const url = fetchableUrl(new URL(src, base).href);
    if (url?.protocol === 'https:' && url.href.length <= 2000) imageUrl = url.href;
  }
  const stock = (availability || meta.get('product:availability') || meta.get('availability') || '')
    .split('/')
    .pop()
    ?.replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .slice(0, 60);
  return {
    status: found ? 'ok' : 'no_price_found',
    title: name.slice(0, 120) || undefined,
    imageUrl,
    availability: stock || undefined,
    ...found,
  };
}
export function extractPrice(html: string): FoundPrice | null {
  const p = extractProduct(html, 'https://example.com');
  return p.priceCents && p.currency ? { priceCents: p.priceCents, currency: p.currency } : null;
}
