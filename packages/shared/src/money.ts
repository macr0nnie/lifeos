import { z } from 'zod';
import { Id } from './ids';
import { addDays, addMonths, daysBetween, type IsoDate } from './dates';

// Amounts are whole cents. Spending is positive; money in is negative.
export interface Envelope { id: string; name: string; color: string; limitCents: number }
export interface Transaction { id: string; date: IsoDate; payee: string; amountCents: number; envelopeId: string | null; account: string; source: 'manual' | 'csv'; importFile: string | null }
export interface MonthTotals { month: string; inCents: number; outCents: number } // month: 2026-12
export interface WordRule { id: string; word: string; envelopeId: string }
export interface Subscription { id: string; name: string; amountCents: number; nextDate: IsoDate; account: string; remind: boolean }
export interface SavingsGoal { id: string; name: string; targetCents: number; haveCents: number; color: string }
export type WishStatus = 'wanted' | 'bought' | 'dropped';
export interface WishItem {
  id: string; title: string; url: string | null; priceCents: number | null; targetCents: number | null; currency: string; status: WishStatus; goalId: string | null; notes: string | null;
  imageUrl: string | null; availability: string | null; category: string | null; priority: string;
  savingsTarget: number | null; savedCents: number;
  tracking: boolean; trackingStatus: string | null; priceCheckedAt: string | null;
}

export const ACCOUNTS = ['TD checking', 'Credit card', 'Cash or other'] as const;
const Cents = z.number().int().min(-100_000_000).max(100_000_000);
const Name = z.string().trim().min(1).max(120);
// Patches are built from the fields without their defaults, so a field left out of a PATCH is left alone.
const Color = z.string().regex(/^[a-z]+$/);
export const MonthStart = z.iso.date().endsWith('-01');
const EnvelopeFields = z.object({ name: z.string().trim().min(1).max(40), color: Color });
export const EnvelopeLimit = z.object({ limitCents: Cents.min(0) });
export const EnvelopeCreate = EnvelopeFields.extend({ id: Id, color: Color.default('green'), limitCents: Cents.min(0), month: MonthStart });
export const EnvelopePatch = EnvelopeFields.partial();
export const TransactionCreate = z.object({ id: Id, date: z.iso.date(), payee: Name, amountCents: Cents.refine((c) => c !== 0, 'Amount cannot be 0'), envelopeId: Id.nullable().default(null), account: z.string().trim().min(1).max(40).default('Cash or other') });
export const TransactionPatch = TransactionCreate.pick({ date: true, payee: true, amountCents: true }).extend({ envelopeId: Id.nullable() }).partial().extend({ addRule: z.boolean().default(false) });
export const WordRuleCreate = z.object({ id: Id, word: z.string().trim().toLowerCase().min(2).max(40), envelopeId: Id });
const SubscriptionFields = z.object({ name: Name, amountCents: Cents.min(1), nextDate: z.iso.date(), account: z.string().trim().min(1).max(40), remind: z.boolean() });
export const SubscriptionCreate = SubscriptionFields.extend({ id: Id, remind: z.boolean().default(false) });
export const SubscriptionPatch = SubscriptionFields.partial();
const GoalFields = z.object({ name: Name, targetCents: Cents.min(1), haveCents: Cents.min(0), color: Color });
export const GoalCreate = GoalFields.extend({ id: Id, haveCents: Cents.min(0).default(0), color: Color.default('green') });
export const GoalPatch = GoalFields.partial();
export const GoalDeposit = z.object({ id: Id, date: z.iso.date(), amountCents: Cents.refine((c) => c !== 0, 'Amount cannot be 0') });
export const ProductLink = z.object({url: z.url({protocol:/^https?$/}).max(2000)});
export interface ProductPreview { status:string; title?:string; imageUrl?:string; availability?:string; priceCents?:number; currency?:string }
const WishFields = z.object({
  imageUrl:z.url({protocol:/^https$/}).max(2000).nullable().optional(),
  availability:z.string().max(60).nullable().optional(), category:z.string().trim().max(50).nullable().optional(),
  priority:z.enum(['High','Medium','Low']).optional(),
  savingsTarget:Cents.min(1).nullable().optional(), savedCents:Cents.min(0).optional(),
  title: Name, url: z.url({ protocol: /^https?$/ }).max(2000).nullable(), priceCents: Cents.min(0).nullable(), targetCents: Cents.min(0).nullable(),
  currency: z.string().regex(/^[A-Z]{3}$/), goalId: Id.nullable(), notes: z.string().max(2000).nullable(),
});
export const WishCreate = WishFields.extend({
  tracking:z.boolean().default(false),
  id: Id, url: WishFields.shape.url.default(null), priceCents: WishFields.shape.priceCents.default(null), targetCents: WishFields.shape.targetCents.default(null),
  currency: WishFields.shape.currency.default('USD'), goalId: WishFields.shape.goalId.default(null), notes: WishFields.shape.notes.default(null),
});
export const WishPatch = WishFields.partial().extend({ tracking:z.boolean().optional(), status: z.enum(['wanted', 'bought', 'dropped']).optional() }).refine(b=>b.tracking===undefined||b.url!==undefined,'Include the new store link');
export const ImportRow = z.object({ date: z.iso.date(), payee: z.string().trim().min(1).max(200), amountCents: Cents, category: z.string().trim().max(60).optional() });
export const MoneyImport = z.object({ file: z.string().trim().min(1).max(120), account: z.string().trim().min(1).max(40), rows: z.array(ImportRow).max(5000), commit: z.boolean() });
export type ImportRow = z.infer<typeof ImportRow>;

// The reader's own currency. Only the browser sets it: on the server, everyone's pages share this module.
let own = 'USD';
export const setOwnCurrency = (currency: string) => { own = currency; };

export const formatMoney = (cents: number, currency = own) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency, minimumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);

// "12.50 tesco", "$8 cinema fun" or "tesco 12.50": an amount at the start wins over one at the end, unless only the last one
// has cents or a $ ("7 eleven 3.50"); an envelope named in the text wins over word rules.
export function parseSpend(text: string, envelopes: Pick<Envelope, 'id' | 'name'>[], rules: Pick<WordRule, 'word' | 'envelopeId'>[]) {
  const line = text.trim();
  const m = line.match(/^(?<payee>[\d,]*\d\s+.+?)\s+(?<amount>\$[\d,]*\d(?:\.\d{1,2})?|[\d,]*\d\.\d{1,2})$/)
    ?? line.match(/^\$?\s*(?<amount>[\d,]*\d(?:\.\d{1,2})?)\s+(?<payee>.+)$/)
    ?? line.match(/^(?<payee>.+?)\s+\$?(?<amount>[\d,]*\d(?:\.\d{1,2})?)$/);
  if (!m) return null;
  let payee = m.groups!.payee!.trim();
  let envelopeId: string | null = null;
  const named = envelopes.find((e) => new RegExp(`\\b${e.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(payee));
  if (named) {
    envelopeId = named.id;
    payee = payee.replace(new RegExp(`\\s*\\b${named.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i'), '').trim() || named.name;
  }
  payee = payee[0]!.toUpperCase() + payee.slice(1);
  return { amountCents: Math.round(Number(m.groups!.amount!.replace(/[$,]/g, '')) * 100), payee, envelopeId: envelopeId ?? ruleFor(payee, rules) };
}

// A word rule first, else the envelope named like the bank's own category ("Groceries").
export const envelopeFor = (r: Pick<ImportRow, 'payee' | 'category'>, rules: Pick<WordRule, 'word' | 'envelopeId'>[], envelopes: Pick<Envelope, 'id' | 'name'>[]) =>
  ruleFor(r.payee, rules) ?? envelopes.find((e) => r.category && e.name.toLowerCase() === r.category.toLowerCase())?.id ?? null;

export const ruleFor = (payee: string, rules: Pick<WordRule, 'word' | 'envelopeId'>[]) => {
  const p = payee.toLowerCase();
  return rules.find((r) => p.includes(r.word))?.envelopeId ?? null;
};
// The word a new rule learns from a payee: its first word of 3+ letters.
export const ruleWord = (payee: string) => payee.toLowerCase().match(/[a-z][a-z'&]{2,}/)?.[0] ?? null;

// Card payments and transfers between your own accounts; the bank's own category counts too (Capital One: "Payment/Credit").
// shortcut: on a credit card, all money in is treated as a payment, so refunds are skipped too; split them out if that matters.
export const isMove = (payee: string, category?: string) =>
  /\b(payment|pymt|pmt|thank you|transfer|e-?transfer|autopay|credit card|visa|mastercard pmt|tfr)\b/i.test(payee) || /\b(payment|transfer)\b/i.test(category ?? '');
export const importKey = (account: string, r: ImportRow) => `${account}|${r.date}|${r.amountCents}|${r.payee.toLowerCase().replace(/\s+/g, ' ')}`;

export const monthRange = (today: IsoDate) => {
  const first = `${today.slice(0, 7)}-01`;
  return { first, last: addDays(addMonths(first, 1), -1), days: daysBetween(first, addMonths(first, 1)), day: Number(today.slice(8, 10)) };
};

// What you add again and again, with its latest amount and envelope: spending seen at least twice, or any income not yet in `month` (2026-12).
export function usuals(txs: Transaction[], month: string, income: boolean) {
  const groups = new Map<string, Transaction[]>();
  for (const t of txs) if (t.amountCents < 0 === income) groups.set(t.payee.toLowerCase(), [...(groups.get(t.payee.toLowerCase()) ?? []), t]);
  return [...groups.values()]
    .filter((g) => (income ? !g.some((t) => t.date.startsWith(month)) : g.length > 1))
    .sort((a, b) => b.length - a.length).slice(0, 5)
    .map((g) => g.reduce((a, b) => (b.date > a.date ? b : a)));
}

// Where an even pace puts an envelope today: the share of its limit for the days gone, including today.
export const paceCents = (limitCents: number, today: IsoDate) => {
  const { days, day } = monthRange(today);
  return Math.round((limitCents * day) / days);
};

// CSV (RFC 4180): commas, quotes, doubled quotes, CRLF.
export function parseCsvDetailed(text: string): { rows: string[][]; error: string | null } {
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
  return { rows: rows.map((r) => r.map((x) => x.trim())), error: quoted ? "The file has an unclosed quoted field. Fix the CSV before importing." : null };
}

export function parseCsv(text: string): string[][] { return parseCsvDetailed(text).rows; }

const DATE_ISO = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;
const DATE_US = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/;
export function csvDate(v: string): IsoDate | null {
  const p2 = (n: string) => n.padStart(2, '0');
  const iso = v.match(DATE_ISO), us = v.match(DATE_US);
  const date = iso ? `${iso[1]}-${p2(iso[2]!)}-${p2(iso[3]!)}` : us ? `${us[3]!.length === 2 ? `20${us[3]}` : us[3]}-${p2(us[1]!)}-${p2(us[2]!)}` : null;
  return date && z.iso.date().safeParse(date).success ? date : null;
}
export function csvAmount(v: string): number | null {
  const t = v.trim().replace(/\s/g, '');
  if (!t) return null;
  const paren = t.startsWith('(') && t.endsWith(')');
  const inner = paren ? t.slice(1,-1) : t;
  const match = inner.match(/^([+-]?)\$?((?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?|\.\d{1,2})$/);
  if (!match || (paren && match[1])) return null;
  const cents = Math.round(Number(match[2]!.replace(/,/g,''))*100);
  return Number.isSafeInteger(cents) ? cents*(paren || match[1] === '-' ? -1 : 1) : null;
}

export interface CsvColumns { header: boolean; date: number; payee: number; amount?: number; debit?: number; credit?: number; category?: number }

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
    return { header, date, payee, amount, debit, credit, category: find(/^categor/i) };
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
export function csvRows(rows: string[][], cols: CsvColumns): { rows: ImportRow[]; unread: string[] } {
  const body = cols.header ? rows.slice(1) : rows;
  const unread: string[] = [];
  const raw = body.map((r) => {
    const date = csvDate(r[cols.date] ?? '');
    const payee = (r[cols.payee] ?? '').replace(/\s+/g, ' ').trim();
    let amount: number | null;
    if (cols.amount != null) amount = csvAmount(r[cols.amount] ?? '');
    else {
      const outText = r[cols.debit!] ?? '', inText = cols.credit != null ? r[cols.credit] ?? '' : '';
      const out = csvAmount(outText), inn = csvAmount(inText);
      amount = (outText.trim() && out === null) || (inText.trim() && inn === null) || (!outText.trim() && !inText.trim())
        ? null : Math.abs(out ?? 0) - Math.abs(inn ?? 0);
    }
    const category = cols.category != null ? (r[cols.category] ?? '').trim().slice(0, 60) : '';
    // A zero amount is a note from the bank, not a row that went wrong.
    if (amount !== null && !Cents.safeParse(amount).success) amount = null;
    if (!date || !payee || amount === null) unread.push(r.filter(Boolean).join(', '));
    return date && payee && amount ? { date, payee: payee.slice(0, 200), amountCents: amount, ...(category ? { category } : {}) } : null;
  }).filter((r): r is ImportRow => r != null);
  if (cols.amount != null && raw.filter((r) => r.amountCents < 0).length > raw.length / 2) return { rows: raw.map((r) => ({ ...r, amountCents: -r.amountCents })), unread };
  return { rows: raw, unread };
}

/** The next time a monthly subscription renews, today included. It counts from the day that was saved, so the 31st stays the 31st after February. */
export function nextRenewal(saved: IsoDate, today: IsoDate): IsoDate {
  let months = 0;
  while (addMonths(saved, months) < today) months++;
  return addMonths(saved, months);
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
