import type { Envelope, IsoDate, MonthTotals, SavingsGoal, Subscription, Transaction, WishItem, WordRule } from '@lifeos/shared';
import type { Notice } from '@/components/Toast';

// `at` is the day the month is seen from: today, or the last day of a past month, or the first of a coming one.
export interface MoneyData {
  at: IsoDate; savedCents: number; months: MonthTotals[]; envelopes: Envelope[]; transactions: Transaction[]; rules: WordRule[]; subscriptions: Subscription[]; goals: SavingsGoal[]; wish: WishItem[];
}
export interface Section {
  data: MoneyData;
  patch: (p: Partial<MoneyData> | ((d: MoneyData) => Partial<MoneyData>)) => void;
  run: (r: () => Promise<void>) => Promise<void>;
  setNotice: (n: Notice) => void;
}
/** What the month on screen adds up to. */
export interface Month {
  first: IsoDate; last: IsoDate; name: string; days: number; day: number; current: boolean;
  spending: Transaction[]; unfiled: Transaction[]; income: number; spent: number; budget: number; spentIn: (envelopeId: string) => number;
}

export const COLORS = ['green', 'mauve', 'peach', 'blue', 'pink', 'teal', 'yellow', 'sky'];
export const cents = (v: string) => Math.round(Number(v.replace(/[$,\s]/g, '')) * 100);
export const plain = (c: number) => (c / 100).toString();
export const shortDay = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
