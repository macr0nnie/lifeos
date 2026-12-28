import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { schema } from '@lifeos/db';
import { addDays } from '@lifeos/shared';
import { ORIGIN, db, signedInUser, useApp } from './helpers';

const t = useApp();
const today = new Date().toISOString().slice(0, 10);

async function as(name?: string) {
  const { cookie, user } = await signedInUser(name);
  const http = () => request(t.app.getHttpServer());
  const send = (method: 'post' | 'patch' | 'put' | 'delete', path: string, body?: object) =>
    http()[method](`/api/v1${path}`).set('cookie', cookie).set('origin', ORIGIN).send(body);
  const habit = async (body: object = {}) => {
    const id = randomUUID();
    await send('post', '/habits', { id, name: 'Stretch', kind: 'check', schedule: 'daily', startDate: today, ...body }).expect(201);
    return id;
  };
  const day = (id: string, date: string, value: number) => send('put', `/habits/${id}/days/${date}`, { value, today });
  const ledger = () => db.select().from(schema.xpLedger).where(eq(schema.xpLedger.userId, user.id));
  return { user, send, habit, day, ledger, get: (path: string) => http().get(`/api/v1${path}`).set('cookie', cookie) };
}

describe('habits', () => {
  it('creates, lists, ticks and pays XP once per day', async () => {
    const me = await as();
    const id = await me.habit();
    expect((await me.day(id, today, 1).expect(200)).body).toMatchObject({ day: { date: today, value: 1 }, xp: 5 });
    await me.day(id, today, 0).expect(200);
    expect((await me.day(id, today, 1)).body.xp).toBe(0);
    expect((await me.ledger()).map((r) => r.amount)).toEqual([5]);

    const list = (await me.get(`/habits?today=${today}`).expect(200)).body;
    expect(list.habits).toMatchObject([{ id, name: 'Stretch', target: 1 }]);
    expect(list.days).toMatchObject([{ habitId: id, date: today, value: 1 }]);
  });

  it('pays amount habits only when the goal is reached', async () => {
    const me = await as();
    const id = await me.habit({ name: 'Water', kind: 'amount', target: 2, unit: 'bottles', step: 0.25 });
    expect((await me.day(id, today, 1.75)).body.xp).toBe(0);
    expect((await me.day(id, today, 2)).body).toMatchObject({ day: { value: 2 }, xp: 5 });
  });

  it('only accepts today and the 7 days before it, from the habit start', async () => {
    const me = await as();
    const id = await me.habit({ startDate: addDays(today, -30) });
    await me.day(id, addDays(today, -7), 1).expect(200);
    await me.day(id, addDays(today, -8), 1).expect(400);
    await me.day(id, addDays(today, 1), 1).expect(400);
    const late = await me.habit({ startDate: today });
    await me.day(late, addDays(today, -1), 1).expect(400);
    await me.send('put', `/habits/${id}/days/${today}`, { value: 1, today: addDays(today, -5) }).expect(400);
  });

  it('pays a weekly habit at most its times per week, even after unticking', async () => {
    const me = await as();
    const id = await me.habit({ name: 'Gym', schedule: 'weekly', timesPerWeek: 1, startDate: addDays(today, -14) });
    const monday = addDays(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7));
    const other = monday === today ? addDays(today, -7) : monday; // another day in the same week where possible
    const sameWeek = other !== addDays(today, -7);
    expect((await me.day(id, today, 1)).body.xp).toBe(5);
    await me.day(id, today, 0);
    expect((await me.day(id, other, 1)).body.xp).toBe(sameWeek ? 0 : 5);
  });

  it('pays the 7-day streak bonus once', async () => {
    const me = await as();
    const id = await me.habit({ startDate: addDays(today, -6) });
    let xp = 0;
    for (let i = 6; i >= 0; i--) xp += (await me.day(id, addDays(today, -i), 1)).body.xp;
    expect(xp).toBe(7 * 5 + 20);
    await me.day(id, today, 0);
    expect((await me.day(id, today, 1)).body.xp).toBe(0);
  });

  it('checks the merged habit on edit, and archives', async () => {
    const me = await as();
    const id = await me.habit();
    await me.send('patch', `/habits/${id}`, { schedule: 'weekly' }).expect(400);
    expect((await me.send('patch', `/habits/${id}`, { schedule: 'weekly', timesPerWeek: 3, archived: true }).expect(200)).body).toMatchObject({ timesPerWeek: 3, schedule: 'weekly' });
    expect((await me.get(`/habits?today=${today}`)).body.habits[0].archivedAt).not.toBeNull();
  });

  it('sets and clears rest days within range', async () => {
    const me = await as();
    await me.send('put', `/rest-days/${today}`, { today }).expect(200);
    expect((await me.get(`/habits?today=${today}`)).body.restDays).toEqual([today]);
    await me.send('delete', `/rest-days/${today}?today=${today}`).expect(200);
    await me.send('put', `/rest-days/${addDays(today, -8)}`, { today }).expect(400);
  });

  it("keeps one person's habits away from another", async () => {
    const owner = await as('Owner');
    const other = await as('Other');
    const id = await owner.habit();
    expect((await other.get(`/habits?today=${today}`)).body.habits).toEqual([]);
    await other.day(id, today, 1).expect(404);
    await other.send('patch', `/habits/${id}`, { name: 'Mine' }).expect(404);
  });

  it("adds up the user's own XP by category, and since a time", async () => {
    const owner = await as('Owner');
    const other = await as('Other');
    await owner.day(await owner.habit(), today, 1);
    const none = { vitality: 0, discipline: 0, intelligence: 0, creativity: 0, financial: 0, exploration: 0 };
    const since = new Date(Date.now() - 60_000).toISOString();
    expect((await owner.get(`/xp?since=${since}`).expect(200)).body).toEqual({ today: 5, categories: { ...none, vitality: 5 } });
    expect((await owner.get(`/xp?since=${new Date(Date.now() + 60_000).toISOString()}`)).body).toEqual({ today: 0, categories: { ...none, vitality: 5 } });
    expect((await other.get(`/xp?since=${since}`)).body).toEqual({ today: 0, categories: none });
    await owner.get('/xp?since=yesterday').expect(400);
  });
});
