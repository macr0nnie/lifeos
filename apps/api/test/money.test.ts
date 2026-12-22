import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { ORIGIN, signedInUser, useApp } from './helpers';

const t = useApp();
const today = '2026-12-16';

async function as(name?: string) {
  const { cookie } = await signedInUser(name);
  const http = () => request(t.app.getHttpServer());
  const send = (method: 'patch' | 'post' | 'delete', path: string, body?: object) =>
    http()[method](`/api/v1${path}`).set('cookie', cookie).set('origin', ORIGIN).send(body);
  const all = async () => (await http().get(`/api/v1/money?today=${today}`).set('cookie', cookie).expect(200)).body;
  return { send, all };
}

describe('money', () => {
  it('adds spending, sorts it into envelopes and learns a word rule', async () => {
    const me = await as();
    const groceries = randomUUID();
    await me.send('post', '/envelopes', { id: groceries, name: 'Groceries', limitCents: 30000 }).expect(201);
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
    await me.send('post', '/envelopes', { id: fun, name: 'Fun', limitCents: 12000 }).expect(201);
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
    await me.send('post', '/envelopes', { id: groceries, name: 'Groceries', limitCents: 30000 }).expect(201);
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
});
