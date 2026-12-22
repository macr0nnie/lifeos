import { Parser } from 'htmlparser2';

export interface FoundPrice { priceCents: number; currency: string }

const cents = (v: unknown) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v.replace(/[^0-9.]/g, '')) : NaN;
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null;
};

// A price from the page's own product data: JSON-LD Product offers first, then product/og price meta tags.
export function extractPrice(html: string): FoundPrice | null {
  const scripts: string[] = [];
  const meta = new Map<string, string>();
  let inLd = false;
  let buf = '';
  const parser = new Parser({
    onopentag(name, attrs) {
      if (name === 'script' && attrs.type?.toLowerCase().includes('ld+json')) { inLd = true; buf = ''; }
      if (name === 'meta') {
        const key = (attrs.property ?? attrs.name ?? attrs.itemprop ?? '').toLowerCase();
        if (key && attrs.content != null) meta.set(key, attrs.content);
      }
    },
    ontext(text) { if (inLd) buf += text; },
    onclosetag(name) { if (name === 'script' && inLd) { scripts.push(buf); inLd = false; } },
  }, { decodeEntities: true });
  parser.write(html);
  parser.end();

  for (const s of scripts) {
    let data: unknown;
    try { data = JSON.parse(s); } catch { continue; }
    const found = fromLd(data);
    if (found) return found;
  }
  const amount = cents(meta.get('product:price:amount') ?? meta.get('og:price:amount') ?? meta.get('price'));
  const currency = (meta.get('product:price:currency') ?? meta.get('og:price:currency') ?? meta.get('pricecurrency') ?? '').toUpperCase();
  return amount && /^[A-Z]{3}$/.test(currency) ? { priceCents: amount, currency } : null;
}

function fromLd(node: unknown): FoundPrice | null {
  if (Array.isArray(node)) {
    for (const n of node) { const f = fromLd(n); if (f) return f; }
    return null;
  }
  if (!node || typeof node !== 'object') return null;
  const o = node as Record<string, unknown>;
  if (o['@graph']) return fromLd(o['@graph']);
  const types = ([] as unknown[]).concat(o['@type'] ?? []).map(String);
  if (types.includes('Product') || types.includes('ProductGroup')) {
    for (const offer of ([] as unknown[]).concat(o.offers ?? [])) {
      if (!offer || typeof offer !== 'object') continue;
      const of = offer as Record<string, unknown>;
      const spec = (of.priceSpecification ?? {}) as Record<string, unknown>;
      const amount = cents(of.price ?? of.lowPrice ?? spec.price);
      const currency = String(of.priceCurrency ?? spec.priceCurrency ?? '').toUpperCase();
      if (amount && /^[A-Z]{3}$/.test(currency)) return { priceCents: amount, currency };
    }
    if (o.hasVariant) return fromLd(o.hasVariant);
  }
  return null;
}
