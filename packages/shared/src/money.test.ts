import { describe, expect, it } from 'vitest';
import { csvAmount, csvDate, csvRows, detectColumns, envelopeFor, EnvelopePatch, formatMoney, GoalCreate, GoalPatch, importKey, isMove, paceCents, parseCsv, parseSpend, ruleWord, spotSubscriptions, SubscriptionPatch, usuals, nextRenewal, WishCreate, WishPatch } from './index';

const envelopes = [{ id: 'g', name: 'Groceries' }, { id: 'f', name: 'Fun' }];
const rules = [{ word: 'tesco', envelopeId: 'g' }];

describe('quick add spending', () => {
  it('reads the amount, the payee and the envelope', () => {
    expect(parseSpend('12.50 tesco', envelopes, rules)).toEqual({ amountCents: 1250, payee: 'Tesco', envelopeId: 'g' });
    expect(parseSpend('$8 cinema fun', envelopes, rules)).toEqual({ amountCents: 800, payee: 'Cinema', envelopeId: 'f' });
    expect(parseSpend('20.5 train to Sam', envelopes, rules)).toEqual({ amountCents: 2050, payee: 'Train to Sam', envelopeId: null });
    expect(parseSpend('tesco 12', envelopes, rules)).toEqual({ amountCents: 1200, payee: 'Tesco', envelopeId: 'g' });
    expect(parseSpend('1,500 paycheck', [], [])).toEqual({ amountCents: 150000, payee: 'Paycheck', envelopeId: null });
    expect(parseSpend('7 eleven 3.50', envelopes, rules)).toEqual({ amountCents: 350, payee: '7 eleven', envelopeId: null });
    expect(parseSpend('7 eleven groceries 3.50', envelopes, rules)).toEqual({ amountCents: 350, payee: '7 eleven', envelopeId: 'g' });
    expect(parseSpend('5 guys $12', envelopes, rules)).toEqual({ amountCents: 1200, payee: '5 guys', envelopeId: null });
    expect(parseSpend('12.50 route 66', envelopes, rules)).toEqual({ amountCents: 1250, payee: 'Route 66', envelopeId: null });
    expect(parseSpend('12 platform 9', envelopes, rules)).toEqual({ amountCents: 1200, payee: 'Platform 9', envelopeId: null });
    expect(parseSpend('$7 lunch 3.50', envelopes, rules)).toEqual({ amountCents: 700, payee: 'Lunch 3.50', envelopeId: null });
    expect(parseSpend('tesco', envelopes, rules)).toBeNull();
    expect(ruleWord("Trader Joe's #552")).toBe('trader');
  });

  it('formats cents and paces envelopes', () => {
    expect([formatMoney(90000), formatMoney(1250), formatMoney(-499)]).toEqual(['$900', '$12.50', '-$4.99']);
    expect(paceCents(31000, '2026-12-16')).toBe(16000);
  });
});

describe('usuals', () => {
  it('offers repeated spending, and income this month does not have yet', () => {
    const tx = (payee: string, date: string, amountCents: number) => ({ id: payee + date, payee, date, amountCents, envelopeId: null, account: 'Cash or other', source: 'manual' as const, importFile: null });
    const txs = [tx('Tesco', '2026-12-04', 1500), tx('tesco', '2026-11-04', 1200), tx('Cinema', '2026-12-01', 800), tx('Paycheck', '2026-11-30', -240000), tx('Freelance', '2026-12-02', -30000)];
    expect(usuals(txs, '2026-12', false).map((t) => [t.payee, t.amountCents])).toEqual([['Tesco', 1500]]);
    expect(usuals(txs, '2026-12', true).map((t) => t.payee)).toEqual(['Paycheck']);
  });
});

describe('CSV import', () => {
  it('parses quoted cells, dates and amounts', () => {
    expect(parseCsv('a,"b, c","say ""hi"""\r\n\r\n1,2,3')).toEqual([['a', 'b, c', 'say "hi"'], ['1', '2', '3']]);
    expect([csvDate('12/03/2026'), csvDate('2026-12-3'), csvDate('3 Dec')]).toEqual(['2026-12-03', '2026-12-03', null]);
    expect([csvAmount('$1,234.50'), csvAmount('(12.00)'), csvAmount('-3'), csvAmount('')]).toEqual([123450, -1200, -300, null]);
  });

  it('reads a TD-style file with no header: withdrawals spend, deposits come in', () => {
    const rows = parseCsv('12/01/2026,ELECTRIC BILL,62.00,,1200.00\n12/02/2026,PAYROLL,,1500.00,2700.00\n12/03/2026,TD VISA PAYMENT,300.00,,2400.00');
    const cols = detectColumns(rows)!;
    expect(cols).toMatchObject({ header: false, date: 0, payee: 1, debit: 2, credit: 3 });
    expect(csvRows(rows, cols).rows).toEqual([
      { date: '2026-12-01', payee: 'ELECTRIC BILL', amountCents: 6200 },
      { date: '2026-12-02', payee: 'PAYROLL', amountCents: -150000 },
      { date: '2026-12-03', payee: 'TD VISA PAYMENT', amountCents: 30000 },
    ]);
    expect([isMove('TD VISA PAYMENT'), isMove('PAYMENT - THANK YOU'), isMove('Steam')]).toEqual([true, true, false]);
  });

  it('reads a card file with a header where purchases are negative', () => {
    const rows = parseCsv('Transaction Date,Description,Amount\n2026-12-04,ALDI 123,-24.60\n2026-12-05,STEAM GAMES,-19.99\n2026-12-06,PAYMENT THANK YOU,300.00');
    const cols = detectColumns(rows)!;
    expect(cols).toMatchObject({ header: true, date: 0, payee: 1, amount: 2 });
    expect(csvRows(rows, cols).rows.map((r) => r.amountCents)).toEqual([2460, 1999, -30000]);
    expect(detectColumns([['Foo', 'Bar']])).toBeNull();
    expect(importKey('Credit card', { date: '2026-12-04', payee: 'ALDI  123', amountCents: 2460 })).toBe('Credit card|2026-12-04|2460|aldi 123');
  });
});

describe('subscriptions', () => {
  it('renews every month from the day it was saved with', () => {
    expect(nextRenewal('2026-12-31', '2026-12-31')).toBe('2026-12-31');
    expect(nextRenewal('2026-01-31', '2026-02-10')).toBe('2026-02-28');
    expect(nextRenewal('2026-01-31', '2026-03-01')).toBe('2026-03-31');
  });

  it('spots steady monthly charges not already known', () => {
    const tx = (payee: string, date: string, amountCents: number) => ({ payee, date, amountCents, account: 'Credit card' });
    const found = spotSubscriptions([
      tx('Spotify', '2026-10-08', 1199), tx('Spotify', '2026-11-08', 1199), tx('Steam', '2026-11-03', 1999), tx('Steam', '2026-11-20', 4999),
      tx('Gym', '2026-11-01', 4500), tx('Gym', '2026-12-01', 4500), tx('Aldi', '2026-11-04', 2460), tx('Aldi', '2026-12-04', 3110),
    ], ['gym']);
    expect(found).toEqual([{ name: 'Spotify', amountCents: 1199, nextDate: '2026-12-08', account: 'Credit card' }]);
  });
});

describe('money patches', () => {
  it('leave out what a PATCH does not mention', () => {
    expect(WishPatch.parse({ status: 'bought' })).toEqual({ status: 'bought' });
    expect(GoalPatch.parse({ name: 'Desk' })).toEqual({ name: 'Desk' });
    expect(EnvelopePatch.parse({ name: 'Food' })).toEqual({ name: 'Food' });
    expect(SubscriptionPatch.parse({ nextDate: '2027-01-08' })).toEqual({ nextDate: '2027-01-08' });
    expect(GoalCreate.parse({ id: '7f1c4a4e-8a0c-4a7c-9a4c-3d1f2e9b6a10', name: 'Desk', targetCents: 100 })).toMatchObject({ haveCents: 0, color: 'green' });
    expect(WishCreate.parse({ id: '7f1c4a4e-8a0c-4a7c-9a4c-3d1f2e9b6a10', title: 'Desk' })).toMatchObject({ url: null, currency: 'USD' });
  });
});

describe('Capital One CSV', () => {
  it('reads debit/credit and the bank category, skipping card payments', () => {
    const rows = parseCsv('Transaction Date,Posted Date,Card No.,Description,Category,Debit,Credit\n2026-12-03,2026-12-04,1234,WHOLEFDS #10,Groceries,21.90,\n2026-12-05,2026-12-05,1234,CAPITAL ONE MOBILE PYMT,Payment/Credit,,300.00\n');
    const cols = detectColumns(rows)!;
    expect(cols).toMatchObject({ date: 0, payee: 3, debit: 5, credit: 6, category: 4 });
    const [food, pay] = csvRows(rows, cols).rows;
    expect(food).toEqual({ date: '2026-12-03', payee: 'WHOLEFDS #10', amountCents: 2190, category: 'Groceries' });
    expect([isMove(pay!.payee, pay!.category), isMove('Steam', 'Entertainment'), isMove('CAPITAL ONE ONLINE PMT')]).toEqual([true, false, true]);
    const envs = [{ id: 'g', name: 'groceries' }];
    expect(envelopeFor(food!, [], envs)).toBe('g');
    expect(envelopeFor(food!, [{ word: 'wholefds', envelopeId: 'w' }], envs)).toBe('w');
    expect(envelopeFor({ payee: 'X', category: 'Dining' }, [], envs)).toBeNull();
  });
});
describe('csvRows', () => {
  it('lists the rows it could not read, and leaves zero amounts out quietly', () => {
    const rows = parseCsv('Date,Description,Amount\n2026-12-01,Shop,-5\nsoon,Lunch,-9\n2026-12-02,Note,0\n2026-12-03,Bus,abc');
    expect(csvRows(rows, detectColumns(rows)!)).toMatchObject({ rows: [{ payee: 'Shop' }], unread: ['soon, Lunch, -9', '2026-12-03, Bus, abc'] });
  });
});

