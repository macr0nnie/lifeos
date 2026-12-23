import { z } from 'zod';
import { Id } from './ids';
import { addDays, daysBetween, weekday, type IsoDate } from './dates';
import { formatMoney } from './money';

export interface PricePoint { checkedAt: string; priceCents: number; currency: string; source: 'auto' | 'manual' }
export interface SaleEvent { id: string; name: string; startsOn: IsoDate | null; endsOn: IsoDate | null; stores: string[]; recurrence: 'black_friday' | null }
export interface WishAlert { id: string; itemId: string; rule: string; priceCents: number | null; message: string; createdAt: string; readAt: string | null }
export const SaleEventCreate = z.object({
  id: Id, name: z.string().trim().min(1).max(80), startsOn: z.iso.date().nullable(), endsOn: z.iso.date().nullable(),
  stores: z.array(z.string().trim().toLowerCase().regex(/^[a-z0-9.-]+$/).max(120)).max(20).default([]),
}).refine((s) => !s.startsOn || !s.endsOn || s.endsOn >= s.startsOn, 'A sale ends after it starts');

// US Thanksgiving is the fourth Thursday of November; Black Friday is the day after and runs to the Monday.
export function blackFriday(year: number): { startsOn: IsoDate; endsOn: IsoDate } {
  const first = `${year}-11-01`;
  const thanksgiving = addDays(first, ((3 - weekday(first) + 7) % 7) + 21);
  return { startsOn: addDays(thanksgiving, 1), endsOn: addDays(thanksgiving, 4) };
}
// The dates a sale event has now: Black Friday this year, or next year once this year's is over.
export function saleDates(s: Pick<SaleEvent, 'startsOn' | 'endsOn' | 'recurrence'>, today: IsoDate) {
  if (s.recurrence !== 'black_friday') return { startsOn: s.startsOn, endsOn: s.endsOn };
  const year = Number(today.slice(0, 4));
  const now = blackFriday(year);
  return now.endsOn >= today ? now : blackFriday(year + 1);
}

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };
export const ALERT_EVERY_DAYS = 3;
const PRIORITY = ['target_reached', 'lowest_90d', 'price_drop', 'sale_started', 'affordable_now', 'wait_for_sale'] as const;
export type PriceRule = (typeof PRIORITY)[number];

export interface PriceContext {
  priceCents: number; currency: string; targetCents: number | null; store: string | null;
  history: PricePoint[]; sales: SaleEvent[]; today: IsoDate; now: Date;
  goalHaveCents: number | null; budgetLeftCents: number | null; lastAlertAt: string | null;
}

// The one insight worth an alert right now, highest value first, at most one per item every 3 days. Every message states its numbers.
export function priceInsight(c: PriceContext): { rule: PriceRule; message: string } | null {
  if (c.lastAlertAt && c.now.getTime() - new Date(c.lastAlertAt).getTime() < ALERT_EVERY_DAYS * 86_400_000) return null;
  const money = (n: number) => formatMoney(n, c.currency);
  const same = c.history.filter((h) => h.currency === c.currency);
  const ago = (h: PricePoint) => (c.now.getTime() - new Date(h.checkedAt).getTime()) / 86_400_000;
  const fired = new Map<PriceRule, string>();

  if (c.targetCents != null && c.priceCents <= c.targetCents) fired.set('target_reached', `${money(c.priceCents)} is at or under your target of ${money(c.targetCents)}.`);
  const last90 = same.filter((h) => ago(h) <= 90);
  const older = last90.filter((h) => ago(h) > 0.01);
  if (older.length && Math.max(...last90.map(ago)) >= 21 && c.priceCents < Math.min(...older.map((h) => h.priceCents))) {
    fired.set('lowest_90d', `${money(c.priceCents)} is the lowest price seen in 90 days (before: ${money(Math.min(...older.map((h) => h.priceCents)))}).`);
  }
  const last30 = same.filter((h) => ago(h) <= 30).map((h) => h.priceCents);
  if (last30.length >= 5) {
    const med = median(last30);
    if (c.priceCents <= med * 0.9) fired.set('price_drop', `${Math.round((1 - c.priceCents / med) * 100)}% below its 30-day median of ${money(Math.round(med))}.`);
  }
  const matching = c.sales.map((s) => ({ s, ...saleDates(s, c.today) })).filter((x) => x.startsOn && (!x.s.stores.length || (c.store != null && x.s.stores.includes(c.store))));
  const starting = matching.find((x) => x.startsOn === c.today);
  if (starting) fired.set('sale_started', `${starting.s.name} starts today${c.store ? ` at ${c.store}` : ''}.`);
  const room = [c.goalHaveCents, c.budgetLeftCents].filter((v): v is number => v != null && v >= c.priceCents);
  if (room.length) fired.set('affordable_now', c.goalHaveCents != null && c.goalHaveCents >= c.priceCents ? `Your linked savings goal has ${money(c.goalHaveCents)}, enough for ${money(c.priceCents)}.` : `${money(c.budgetLeftCents!)} is left in this month's budget, enough for ${money(c.priceCents)}.`);
  const soon = matching.find((x) => { const d = daysBetween(c.today, x.startsOn!); return d >= 1 && d <= 14; });
  if (soon && !fired.size) fired.set('wait_for_sale', `${soon.s.name} starts in ${daysBetween(c.today, soon.startsOn!)} days; it may be worth waiting.`);

  const rule = PRIORITY.find((r) => fired.has(r));
  return rule ? { rule, message: fired.get(rule)! } : null;
}

// Days to wait after a failed check: 1, 2, 4, 8. Tracking stops after 5 failures in a row.
export const MAX_PRICE_FAILURES = 5;
export const failureBackoffDays = (failures: number) => 2 ** Math.min(3, Math.max(0, failures - 1));

// robots.txt rules for our agent: the most specific group wins, then the longest matching path (Allow wins a tie).
export function robotsAllows(robots: string, agent: string, path: string): boolean {
  const groups: { agents: string[]; rules: { allow: boolean; path: string }[] }[] = [];
  let cur: (typeof groups)[number] | null = null;
  let lastWasAgent = false;
  for (const raw of robots.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const key = m[1]!.toLowerCase();
    const value = m[2]!.trim();
    if (key === 'user-agent') {
      if (!cur || !lastWasAgent) { cur = { agents: [], rules: [] }; groups.push(cur); }
      cur.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if ((key === 'allow' || key === 'disallow') && cur) {
      if (value) cur.rules.push({ allow: key === 'allow', path: value });
      lastWasAgent = false;
    }
  }
  const name = agent.toLowerCase().split('/')[0]!;
  const group = groups.find((g) => g.agents.some((a) => a !== '*' && name.includes(a))) ?? groups.find((g) => g.agents.includes('*'));
  if (!group) return true;
  const matches = (rule: string) => new RegExp(`^${rule.split('*').map((p) => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*').replace(/\\\$$/, '$')}`).test(path);
  let best: { allow: boolean; len: number } | null = null;
  for (const r of group.rules) {
    if (!matches(r.path)) continue;
    if (!best || r.path.length > best.len || (r.path.length === best.len && r.allow)) best = { allow: r.allow, len: r.path.length };
  }
  return best ? best.allow : true;
}

// Addresses a server-side fetch must never reach: private, loopback, link-local, CGNAT/Tailscale, metadata, multicast, reserved; IPv4 and IPv6.
export function isBlockedIp(ip: string): boolean {
  const v4 = ip.match(/^(?:::ffff:)?(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/i);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19));
  }
  const v6 = ip.toLowerCase().replace(/^\[|\]$/g, '');
  if (!v6.includes(':')) return true; // not an IP we understand
  const head = parseInt(v6.split(':')[0] || '0', 16);
  if (head === 0) return true; // ::, ::1 and IPv4-compatible forms such as ::7f00:1
  if (/^::ffff:/i.test(v6)) return true; // mapped forms not caught above
  return (head & 0xfe00) === 0xfc00 || (head & 0xffc0) === 0xfe80 || (head & 0xff00) === 0xff00 || v6.startsWith('64:ff9b:') || v6.startsWith('2001:db8:') || v6.startsWith('fd7a:115c:a1e0:');
}

// Only http(s) on default ports, without credentials in the link.
export function fetchableUrl(raw: string): URL | null {
  let u: URL;
  try { u = new URL(raw); } catch { return null; }
  if ((u.protocol !== 'http:' && u.protocol !== 'https:') || u.username || u.password || (u.port && u.port !== (u.protocol === 'https:' ? '443' : '80'))) return null;
  return u;
}

export function productLinkTitle(raw: string) {
  const url = new URL(raw);
  const slug = url.pathname.split('/').filter(Boolean).at(-1) ?? '';
  let text = slug;
  try { text = decodeURIComponent(slug); } catch { /* Keep malformed escapes as text. */ }
  const label = text.replace(/\.html?$/i, '').replace(/[-_+]+/g, ' ').trim();
  return (label || url.hostname.replace(/^www\./, '')).slice(0, 120);
}

export function dealShortcut(raw:string) {
  const url=fetchableUrl(raw);
  if(!url)return null;
  const host=url.hostname.toLowerCase().replace(/\.$/,'');
  const matches=(domain:string)=>host===domain||host.endsWith('.'+domain);
  if(matches('ulta.com'))return {label:'Ulta sale offers',href:'https://www.ulta.com/promotion/all'};
  if(matches('dekudeals.com'))return {label:'View on Deku Deals',href:url.href};
  const region=matches('amazon.com')?1:matches('amazon.ca')?6:null;
  if(region){
    const asin=url.pathname.match(/\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})(?:\/|$)/i)?.[1];
    return {label:asin?'Keepa price history':'Open Amazon',href:asin?'https://keepa.com/#!product/'+region+'-'+asin.toUpperCase():url.href};
  }
  return null;
}
