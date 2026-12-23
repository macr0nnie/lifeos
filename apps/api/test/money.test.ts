import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { schema } from '@lifeos/db';
import { db, ORIGIN, signedInUser, useApp } from './helpers';

const t = useApp();
const today = '2026-12-16';

async function as(name?: string) {
  const { cookie } = await signedInUser(name);
  const http = () => request(t.app.getHttpServer());
  const send = (method: 'patch' | 'post' | 'put' | 'delete', path: string, body?: object) =>
    http()[method](`/api/v1${path}`).set('cookie', cookie).set('origin', ORIGIN).send(body);
  const all = async (at = today) => (await http().get(`/api/v1/money?today=${at}`).set('cookie', cookie).expect(200)).body;
  return { send, all };
}

describe('money', () => {
  it('adds spending, sorts it into envelopes and learns a word rule', async () => {
    const me = await as();
    const groceries = randomUUID();
    await me.send('post', '/envelopes', { id: groceries, name: 'Groceries', limitCents: 30000, month: '2026-12-01' }).expect(201);
    const spend = randomUUID();
    await me.send('post', '/transactions', { id: spend, date: today, payee: "Trader Joe's", amountCents: 3820 }).expect(201);
    await me.send('post', '/transactions', { id: randomUUID(), date: today, payee: 'Zero', amountCents: 0 }).expect(400);

    const res = (await me.send('patch', `/transactions/${spend}`, { envelopeId: groceries, addRule: true }).expect(200)).body;
    expect(res.transaction.envelopeId).toBe(groceries);
    expect(res.rule).toMatchObject({ word: 'trader', envelopeId: groceries });

    const data = await me.all();
    expect(data.envelopes).toEqual([{ id: groceries, name: 'Groceries', color: 'green', limitCents: 30000 }]);
    expect(data.transactions).toHaveLength(1);
    expect(data.rules.map((r: { word: string }) => r.word)).toEqual(['trader']);

    await me.send('delete', `/envelopes/${groceries}`).expect(204);
    const after = await me.all();
    expect([after.envelopes, after.rules, after.transactions[0].envelopeId]).toEqual([[], [], null]);
  });

  it('previews and imports CSV rows once, skipping card payments and keeping money in apart', async () => {
    const me = await as();
    const fun = randomUUID();
    await me.send('post', '/envelopes', { id: fun, name: 'Fun', limitCents: 12000, month: '2026-12-01' }).expect(201);
    await me.send('post', '/word-rules', { id: randomUUID(), word: 'Steam', envelopeId: fun }).expect(201);
    const rows = [
      { date: '2026-12-03', payee: 'STEAM GAMES', amountCents: 1999 },
      { date: '2026-12-04', payee: 'COFFEE', amountCents: 450 },
      { date: '2026-12-04', payee: 'COFFEE', amountCents: 450 },
      { date: '2026-12-05', payee: 'PAYROLL', amountCents: -150000 },
      { date: '2026-12-06', payee: 'PAYMENT - THANK YOU', amountCents: -30000 },
    ];
    const body = { file: 'checking.csv', account: 'TD checking', rows };
    const preview = (await me.send('post', '/money/import', { ...body, commit: false }).expect(200)).body;
    expect(preview).toEqual({ rows: 5, fresh: 4, duplicates: 0, moves: 1, income: 1, uncategorized: 2, added: 0 });
    expect((await me.all()).transactions).toHaveLength(0);

    expect((await me.send('post', '/money/import', { ...body, commit: true }).expect(200)).body.added).toBe(4);
    const again = (await me.send('post', '/money/import', { ...body, commit: true }).expect(200)).body;
    expect([again.fresh, again.duplicates, again.added]).toEqual([0, 4, 0]);
    const groceries = randomUUID();
    await me.send('post', '/envelopes', { id: groceries, name: 'Groceries', limitCents: 30000, month: '2026-12-01' }).expect(201);
    const bank = { file: 'capone.csv', account: 'Credit card', rows: [
      { date: '2026-12-07', payee: 'WHOLEFDS #10', amountCents: 2190, category: 'Groceries' },
      { date: '2026-12-08', payee: 'CAPITAL ONE MOBILE PYMT', amountCents: -30000, category: 'Payment/Credit' },
    ] };
    expect((await me.send('post', '/money/import', { ...bank, commit: true }).expect(200)).body).toMatchObject({ added: 1, moves: 1, uncategorized: 0 });
    const pmt = { file: 'capone2.csv', account: 'Credit card', rows: [{ date: '2026-12-09', payee: 'CAPITAL ONE ONLINE PMT', amountCents: -12000 }, { date: '2026-12-09', payee: 'AUTOPAY RECEIVED', amountCents: -5000 }] };
    expect((await me.send('post', '/money/import', { ...pmt, commit: true }).expect(200)).body).toMatchObject({ added: 0, moves: 2, income: 0 });
    const txs = (await me.all()).transactions.filter((x: { payee: string }) => x.payee !== 'WHOLEFDS #10');
    expect((await me.all()).transactions.find((x: { payee: string }) => x.payee === 'WHOLEFDS #10').envelopeId).toBe(groceries);
    expect(txs).toHaveLength(4);
    expect(txs.find((x: { payee: string }) => x.payee === 'STEAM GAMES').envelopeId).toBe(fun);
  });

  it('keeps goals, subscriptions and the wish list, and keeps users apart', async () => {
    const me = await as();
    const other = await as('Other');
    const goal = randomUUID();
    await me.send('post', '/goals', { id: goal, name: 'Drawing tablet', targetCents: 16000, haveCents: 12000 }).expect(201);
    expect((await me.send('patch', `/goals/${goal}`, { haveCents: 14000 }).expect(200)).body.haveCents).toBe(14000);
    const sub = randomUUID();
    await me.send('post', '/subscriptions', { id: sub, name: 'Spotify', amountCents: 1199, nextDate: '2027-01-08', account: 'Credit card' }).expect(201);
    expect((await me.send('patch', `/subscriptions/${sub}`, { remind: true }).expect(200)).body.remind).toBe(true);
    const wish = randomUUID();
    await me.send('post', '/wish', { id: wish, title: 'Drawing tablet', url: 'https://example.com/tablet', priceCents: 15900, goalId: goal }).expect(201);
    await me.send('post', '/wish', { id: randomUUID(), title: 'Bad link', url: 'javascript:alert(1)' }).expect(400);
    expect((await me.send('patch', `/wish/${wish}`, { status: 'bought' }).expect(200)).body.status).toBe('bought');

    await other.send('patch', `/goals/${goal}`, { haveCents: 0 }).expect(404);
    await other.send('delete', `/wish/${wish}`).expect(404);
    await other.send('post', '/wish', { id: randomUUID(), title: 'X', goalId: goal }).expect(404);
    expect((await other.all()).goals).toEqual([]);

    const data = await me.all();
    expect([data.goals.length, data.subscriptions.length, data.wish.length]).toEqual([1, 1, 1]);
    await me.send('delete', `/subscriptions/${sub}`).expect(204);
    expect((await me.all()).subscriptions).toEqual([]);
  });

  it('gives every month its own limits, and carries a limit on until it changes', async () => {
    const me = await as();
    const other = await as('Other');
    const fun = randomUUID();
    await me.send('post', '/envelopes', { id: fun, name: 'Fun', limitCents: 10000, month: '2026-12-01' }).expect(201);
    await me.send('put', `/envelopes/${fun}/limits/2027-02-01`, { limitCents: 5000 }).expect(200);
    await me.send('put', `/envelopes/${fun}/limits/2027-02-01`, { limitCents: 6000 }).expect(200);
    await me.send('put', `/envelopes/${fun}/limits/2027-02-02`, { limitCents: 1 }).expect(400);
    await other.send('put', `/envelopes/${fun}/limits/2026-12-01`, { limitCents: 1 }).expect(404);
    const limits = [];
    for (const at of ['2026-11-30', '2026-12-31', '2027-01-15', '2027-02-01', '2027-03-01']) limits.push((await me.all(at)).envelopes[0].limitCents);
    expect(limits).toEqual([0, 10000, 10000, 6000, 6000]);
  });

  it('keeps the limits envelopes had before months existed', async () => {
    const me = await as();
    const id = randomUUID();
    await me.send('post', '/envelopes', { id, name: 'Old', limitCents: 0, month: '2026-12-01' }).expect(201);
    await db.delete(schema.envelopeLimits).where(eq(schema.envelopeLimits.envelopeId, id));
    await db.update(schema.envelopes).set({ limitCents: 7000 }).where(eq(schema.envelopes.id, id));
    await me.send('put', `/envelopes/${id}/limits/2026-12-01`, { limitCents: 8000 }).expect(200);
    expect([(await me.all('2026-11-01')).envelopes[0].limitCents, (await me.all()).envelopes[0].limitCents]).toEqual([7000, 8000]);
  });

  it('counts deposits in the month they were made and never takes out more than a goal has', async () => {
    const me = await as();
    const other = await as('Other');
    const goal = randomUUID();
    await me.send('post', '/goals', { id: goal, name: 'Trip', targetCents: 100000, haveCents: 5000 }).expect(201);
    const first = { id: randomUUID(), date: '2026-11-20', amountCents: 2000 };
    expect((await me.send('post', `/goals/${goal}/deposits`, first).expect(201)).body.haveCents).toBe(7000);
    expect((await me.send('post', `/goals/${goal}/deposits`, first).expect(201)).body.haveCents).toBe(7000);
    await me.send('post', `/goals/${goal}/deposits`, { id: randomUUID(), date: today, amountCents: -500 }).expect(201);
    await me.send('post', `/goals/${goal}/deposits`, { id: randomUUID(), date: today, amountCents: -9000 }).expect(400);
    await other.send('post', `/goals/${goal}/deposits`, { id: randomUUID(), date: today, amountCents: 100 }).expect(404);
    const [nov, dec] = [await me.all('2026-11-30'), await me.all()];
    expect([nov.savedCents, dec.savedCents, dec.goals[0].haveCents, (await other.all()).savedCents]).toEqual([2000, -500, 6500, 0]);
  });

  it('files everything waiting from the same payee, edits a transaction and totals each month of the year', async () => {
    const me = await as();
    const other = await as('Other');
    const food = randomUUID();
    await me.send('post', '/envelopes', { id: food, name: 'Food', limitCents: 30000, month: '2026-12-01' }).expect(201);
    const add = async (who: typeof me, payee: string, amountCents: number, date = today) => { const id = randomUUID(); await who.send('post', '/transactions', { id, date, payee, amountCents }).expect(201); return id; };
    const [a, b, cafe, refund, theirs] = [await add(me, 'Tesco Metro', 500), await add(me, 'TESCO EXPRESS', 700, '2026-11-02'), await add(me, 'Cafe', 300), await add(me, 'Tesco refund', -200), await add(other, 'Tesco', 900)];
    const res = (await me.send('patch', `/transactions/${a}`, { envelopeId: food, addRule: true }).expect(200)).body;
    expect(res.filed).toEqual([b]);
    const byId = Object.fromEntries((await me.all()).transactions.map((x: { id: string; envelopeId: string }) => [x.id, x.envelopeId]));
    expect([byId[a], byId[b], byId[cafe], byId[refund]]).toEqual([food, food, null, null]);
    expect((await other.all()).transactions.find((x: { id: string }) => x.id === theirs).envelopeId).toBeNull();

    const edited = (await me.send('patch', `/transactions/${a}`, { payee: 'Aldi', amountCents: 650 }).expect(200)).body.transaction;
    expect(edited).toMatchObject({ payee: 'Aldi', amountCents: 650, envelopeId: food, date: today });
    await me.send('patch', `/transactions/${a}`, { amountCents: 0 }).expect(400);
    const { months } = await me.all();
    expect(months.sort((x: { month: string }, y: { month: string }) => x.month.localeCompare(y.month))).toEqual([
      { month: '2026-11', inCents: 0, outCents: 700 }, { month: '2026-12', inCents: 200, outCents: 950 },
    ]);
  });
});
