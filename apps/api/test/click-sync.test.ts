import request from 'supertest';
import { expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { schema } from '@lifeos/db';
import { ConnectionsService, sealSecret } from '../dist/main';
import { db, ORIGIN, signedInUser, useApp } from './helpers';

const t = useApp({ CONNECTION_SYNC: 'on' });
const { connections: cn, dailyMetrics } = schema;
const KEY = Buffer.alloc(32, 7).toString('base64');
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const SCOPE = 'https://www.googleapis.com/auth/';
const today = new Date().toISOString().slice(0, 10);
const [year, month, day] = today.split('-').map(Number);

// Made-up replies stand in for the services. `google` is what the calendar holds, `steps` what Google Health counted.
async function setup() {
  const { cookie, user } = await signedInUser();
  const world = { title: 'Dentist', steps: '5000', down: false };
  const calls: string[] = [];
  t.app.get(ConnectionsService).fetcher = (async (url: string) => {
    calls.push(url);
    if (world.down) return json({}, 503);
    if (url.includes('/calendarList')) return json({ items: [{ id: 'me', summary: 'Me', selected: true, primary: true, timeZone: 'Europe/London' }] });
    if (url.includes('/events?')) return json({ items: [{ id: 'a', summary: world.title, start: { date: today }, end: { date: today } }, { id: 'b', summary: 'Walk', start: { dateTime: `${today}T10:00:00Z` }, end: { dateTime: `${today}T11:00:00Z` } }] });
    if (url.endsWith('/identity')) return json({});
    if (url.includes('dailyRollUp')) return json({ rollupDataPoints: [{ civilStartTime: { date: { year, month, day } }, steps: { countSum: world.steps } }] });
    if (url.includes('health.googleapis.com')) return json({ dataPoints: [] });
    throw new Error(`unexpected ${url}`);
  }) as typeof fetch;
  const secret = sealSecret(KEY, JSON.stringify({ access: 'a', expiresAt: Date.now() + 3_600_000 }));
  const connect = (provider: 'google' | 'googlehealth' | 'tmdb', scopes: string[]) => db.insert(cn).values({ userId: user.id, provider, secret, scopes, status: 'connected' });
  const http = () => request(t.app.getHttpServer());
  const count = async () => (await http().get('/api/v1/changes').set('cookie', cookie).expect(200)).body.count as number;
  const syncedAt = async (provider: 'google' | 'googlehealth') => (await db.select().from(cn).where(eq(cn.provider, provider)))[0]!;
  const click = async () => {
    const res = await http().post('/api/v1/connections/sync').set('cookie', cookie).set('origin', ORIGIN).expect(202);
    expect(res.headers['lifeos-changed']).toBeUndefined();
  };
  // Clicks when the last sync was `minutes` ago, and waits for the new one.
  const clickAfter = async (provider: 'google' | 'googlehealth', minutes: number) => {
    const before = new Date(Date.now() - minutes * 60_000);
    await db.update(cn).set({ lastSyncAt: before }).where(eq(cn.provider, provider));
    await click();
    await vi.waitFor(async () => { const r = await syncedAt(provider); expect(r.status === 'error' || r.lastSyncAt! > before).toBe(true); });
    await new Promise((done) => setTimeout(done, 50));
  };
  return { world, calls, connect, count, click, clickAfter, syncedAt, userId: user.id };
}

it('syncs on a click, not again right after, and reloads open pages only for something new', async () => {
  const me = await setup();
  await me.connect('google', [`${SCOPE}calendar.readonly`]);
  await me.connect('tmdb', ['read']); // read when needed, so a click leaves it alone
  await me.clickAfter('google', 2);
  expect(await me.count()).toBe(1);
  const ids = async () => (await db.select({ id: schema.calendarEvents.id }).from(schema.calendarEvents)).map((e) => e.id).sort();
  const first = await ids();
  expect(first).toHaveLength(2);

  me.calls.length = 0;
  await Promise.all([me.click(), me.click(), me.click()]);
  await new Promise((done) => setTimeout(done, 200));
  expect(me.calls).toEqual([]);

  await me.clickAfter('google', 2); // nothing new
  expect(me.calls).toHaveLength(2);
  expect(await me.count()).toBe(1);
  expect(await ids()).toEqual(first);

  me.world.title = 'Dentist, moved';
  await me.clickAfter('google', 2);
  expect(await me.count()).toBe(2);
  expect(me.calls.some((u) => u.includes('themoviedb'))).toBe(false);
});

it('sees new steps from Google Health, and not the same ones again', async () => {
  const me = await setup();
  await me.connect('googlehealth', ['activity_and_fitness', 'sleep', 'health_metrics_and_measurements'].map((s) => `${SCOPE}googlehealth.${s}.readonly`));
  await me.clickAfter('googlehealth', 2);
  await me.clickAfter('googlehealth', 2);
  expect(await me.count()).toBe(1);
  me.world.steps = '6000';
  await me.clickAfter('googlehealth', 2);
  expect(await me.count()).toBe(2);
  expect((await db.select().from(dailyMetrics).where(eq(dailyMetrics.userId, me.userId))).map((m) => m.value)).toEqual([6000]);
});

it('waits after a failure, however often you click', async () => {
  const me = await setup();
  await me.connect('google', [`${SCOPE}calendar.readonly`]);
  me.world.down = true;
  await me.clickAfter('google', 2);
  expect(await me.syncedAt('google')).toMatchObject({ status: 'error', failures: 1 });
  me.calls.length = 0;
  await me.click();
  await new Promise((done) => setTimeout(done, 200));
  expect(me.calls).toEqual([]);
});
