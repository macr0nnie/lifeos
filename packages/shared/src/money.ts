import { z } from 'zod';
import { Id } from './ids';
import { addDays, addMonths, daysBetween, type IsoDate } from './dates';

// Amounts are whole cents. Spending is positive; money in is negative.
export interface Envelope { id: string; name: string; color: string; limitCents: number }
export interface Transaction { id: string; date: IsoDate; payee: string; amountCents: number; envelopeId: string | null; account: string; source: 'manual' | 'csv'; importFile: string | null }
export interface WordRule { id: string; word: string; envelopeId: string }
export interface Subscription { id: string; name: string; amountCents: number; nextDate: IsoDate; account: string; remind: boolean }
export interface SavingsGoal { id: string; name: string; targetCents: number; haveCents: number; color: string }
export type WishStatus = 'wanted' | 'bought' | 'dropped';
export interface WishItem {
  id: string; title: string; url: string | null; priceCents: number | null; targetCents: number | null; currency: string; status: WishStatus; goalId: string | null; notes: string | null;
  tracking: boolean; trackingStatus: string | null; priceCheckedAt: string | null;
}

export const ACCOUNTS = ['TD checking', 'Credit card', 'Cash or other'] as const;
const Cents = z.number().int().min(-100_000_000).max(100_000_000);
const Name = z.string().trim().min(1).max(120);
export const EnvelopeCreate = z.object({ id: Id, name: z.string().trim().min(1).max(40), color: z.string().regex(/^[a-z]+$/).default('green'), limitCents: Cents.min(0) });
export const EnvelopePatch = EnvelopeCreate.omit({ id: true }).partial();
export const TransactionCreate = z.object({ id: Id, date: z.iso.date(), payee: Name, amountCents: Cents.refine((c) => c !== 0, 'Amount cannot be 0'), envelopeId: Id.nullable().default(null), account: z.string().trim().min(1).max(40).default('Cash or other') });
export const TransactionPatch = z.object({ envelopeId: Id.nullable(), addRule: z.boolean().default(false) });
export const WordRuleCreate = z.object({ id: Id, word: z.string().trim().toLowerCase().min(2).max(40), envelopeId: Id });
export const SubscriptionCreate = z.object({ id: Id, name: Name, amountCents: Cents.min(1), nextDate: z.iso.date(), account: z.string().trim().min(1).max(40), remind: z.boolean().default(false) });
export const SubscriptionPatch = SubscriptionCreate.omit({ id: true }).partial();
export const GoalCreate = z.object({ id: Id, name: Name, targetCents: Cents.min(1), haveCents: Cents.min(0).default(0), color: z.string().regex(/^[a-z]+$/).default('green') });
export const GoalPatch = GoalCreate.omit({ id: true }).partial();
export const WishCreate = z.object({
  id: Id, title: Name, url: z.url({ protocol: /^https?$/ }).max(2000).nullable().default(null), priceCents: Cents.min(0).nullable().default(null),
  targetCents: Cents.min(0).nullable().default(null), currency: z.string().regex(/^[A-Z]{3}$/).default('USD'), goalId: Id.nullable().default(null), notes: z.string().max(2000).nullable().default(null),
});
export const WishPatch = WishCreate.omit({ id: true }).partial().extend({ status: z.enum(['wanted', 'bought', 'dropped']).optional() });
export const ImportRow = z.object({ date: z.iso.date(), payee: z.string().trim().min(1).max(200), amountCents: Cents });
export const MoneyImport = z.object({ file: z.string().trim().min(1).max(120), account: z.string().trim().min(1).max(40), rows: z.array(ImportRow).max(5000), commit: z.boolean() });
export type ImportRow = z.infer<typeof ImportRow>;

export const formatMoney = (cents: number, currency = 'USD') =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency, minimumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);

// "12.50 tesco", "$8 cinema fun": amount first, then the payee; an envelope named in the text wins over word rules.
export function parseSpend(text: string, envelopes: Pick<Envelope, 'id' | 'name'>[], rules: Pick<WordRule, 'word' | 'envelopeId'>[]) {
  const m = text.trim().match(/^\$?\s*(\d+(?:\.\d{1,2})?)\s+(.+)$/);
  if (!m) return null;
  let payee = m[2]!.trim();
  let envelopeId: string | null = null;
  const named = envelopes.find((e) => new RegExp(`\\b${e.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(payee));
  if (named) {
    envelopeId = named.id;
    payee = payee.replace(new RegExp(`\\s*\\b${named.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i'), '').trim() || named.name;
  }
  payee = payee[0]!.toUpperCase() + payee.slice(1);
  return { amountCents: Math.round(Number(m[1]) * 100), payee, envelopeId: envelopeId ?? ruleFor(payee, rules) };
}

export const ruleFor = (payee: string, rules: Pick<WordRule, 'word' | 'envelopeId'>[]) => {
  const p = payee.toLowerCase();
  return rules.find((r) => p.includes(r.word))?.envelopeId ?? null;
};
// The word a new rule learns from a payee: its first word of 3+ letters.
export const ruleWord = (payee: string) => payee.toLowerCase().match(/[a-z][a-z'&]{2,}/)?.[0] ?? null;

export const isMove = (payee: string) => /\b(payment|thank you|transfer|e-?transfer|autopay|credit card|visa|mastercard pmt|tfr)\b/i.test(payee);
export const importKey = (account: string, r: ImportRow) => `${account}|${r.date}|${r.amountCents}|${r.payee.toLowerCase().replace(/\s+/g, ' ')}`;

export const monthRange = (today: IsoDate) => {
  const first = `${today.slice(0, 7)}-01`;
  return { first, last: addDays(addMonths(first, 1), -1), days: daysBetween(first, addMonths(first, 1)), day: Number(today.slice(8, 10)) };
};

// Where an even pace puts an envelope today: the share of its limit for the days gone, including today.
export const paceCents = (limitCents: number, today: IsoDate) => {
  const { days, day } = monthRange(today);
  return Math.round((limitCents * day) / days);
};

// CSV (RFC 4180): commas, quotes, doubled quotes, CRLF.
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows.map((r) => r.map((x) => x.trim()));
}

const DATE_ISO = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;
const DATE_US = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/;
export function csvDate(v: string): IsoDate | null {
  const p2 = (n: string) => n.padStart(2, '0');
  let m = v.match(DATE_ISO);
  if (m) return `${m[1]}-${p2(m[2]!)}-${p2(m[3]!)}`;
  m = v.match(DATE_US);
  if (m) return `${m[3]!.length === 2 ? `20${m[3]}` : m[3]}-${p2(m[1]!)}-${p2(m[2]!)}`;
  return null;
}
export function csvAmount(v: string): number | null {
  const t = v.replace(/[$,\s]/g, '');
  if (!t) return null;
  const neg = /^\(.*\)$/.test(t) || t.startsWith('-');
  const n = Number(t.replace(/[()\-+]/g, ''));
  return Number.isFinite(n) ? Math.round(n * 100) * (neg ? -1 : 1) : null;
}

export interface CsvColumns { header: boolean; date: number; payee: number; amount?: number; debit?: number; credit?: number }

// Finds the date, payee and amount columns, from a header row if there is one, else from the first row's values.
// shortcut: guesses columns from names and the first row; check against a real export from each bank and add a manual column picker if it guesses wrong.
export function detectColumns(rows: string[][]): CsvColumns | null {
  const first = rows[0];
  if (!first) return null;
  const header = !first.some((c) => csvDate(c));
  if (header) {
    const find = (re: RegExp) => { const i = first.findIndex((c) => re.test(c)); return i < 0 ? undefined : i; };
    const date = find(/date/i);
    const payee = find(/desc|payee|merchant|name|details|memo/i);
    const amount = find(/^amount|amount$/i);
    const debit = find(/debit|withdraw|out/i);
    const credit = find(/credit|deposit|in$/i);
    if (date == null || payee == null || (amount == null && debit == null)) return null;
    return { header, date, payee, amount, debit, credit };
  }
  const date = first.findIndex((c) => csvDate(c));
  const payee = first.findIndex((c, i) => i !== date && /[a-z]/i.test(c) && csvAmount(c) == null);
  const numeric = first.map((c, i) => (i !== date && i !== payee && (c === '' || csvAmount(c) != null) ? i : -1)).filter((i) => i >= 0);
  if (payee < 0 || !numeric.length) return null;
  // TD style: date, description, withdrawal, deposit, balance.
  if (numeric.length >= 3) return { header, date, payee, debit: numeric[0], credit: numeric[1] };
  if (numeric.length === 2) return { header, date, payee, debit: numeric[0], credit: numeric[1] };
  return { header, date, payee, amount: numeric[0] };
}

// Turns CSV rows into spending-positive rows. With a single amount column the sign that most rows share is spending.
export function csvRows(rows: string[][], cols: CsvColumns): ImportRow[] {
  const body = cols.header ? rows.slice(1) : rows;
  const raw = body.map((r) => {
    const date = csvDate(r[cols.date] ?? '');
    const payee = (r[cols.payee] ?? '').replace(/\s+/g, ' ').trim();
    let amount: number | null;
    if (cols.amount != null) amount = csvAmount(r[cols.amount] ?? '');
    else {
      const out = csvAmount(r[cols.debit!] ?? '') ?? 0;
      const inn = cols.credit != null ? (csvAmount(r[cols.credit] ?? '') ?? 0) : 0;
      amount = out || inn ? Math.abs(out) - Math.abs(inn) : null;
    }
    return date && payee && amount ? { date, payee: payee.slice(0, 200), amountCents: amount } : null;
  }).filter((r): r is ImportRow => r != null);
  if (cols.amount != null && raw.filter((r) => r.amountCents < 0).length > raw.length / 2) return raw.map((r) => ({ ...r, amountCents: -r.amountCents }));
  return raw;
}

// Payees charged about monthly (25–35 days apart) at a steady amount (within 5%) in at least two months.
export function spotSubscriptions(txs: Pick<Transaction, 'payee' | 'amountCents' | 'date' | 'account'>[], known: string[]) {
  const groups = new Map<string, typeof txs>();
  for (const t of txs) if (t.amountCents > 0) groups.set(t.payee.toLowerCase(), [...(groups.get(t.payee.toLowerCase()) ?? []), t]);
  const out: { name: string; amountCents: number; nextDate: IsoDate; account: string }[] = [];
  for (const list of groups.values()) {
    const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date));
    const last = sorted.at(-1)!;
    if (sorted.length < 2 || known.some((k) => k.toLowerCase() === last.payee.toLowerCase())) continue;
    const prev = sorted.at(-2)!;
    const gap = daysBetween(prev.date, last.date);
    if (gap >= 25 && gap <= 35 && Math.abs(prev.amountCents - last.amountCents) <= last.amountCents * 0.05) {
      out.push({ name: last.payee, amountCents: last.amountCents, nextDate: addMonths(last.date, 1), account: last.account });
    }
  }
  return out;
}
