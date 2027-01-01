import request from 'supertest';
import { expect, it } from 'vitest';
import { schema } from '@lifeos/db';
import { ConnectionsService, openSecret, sealSecret } from '../dist/main';
import { db, ORIGIN, signedInUser, useApp } from './helpers';

const t = useApp({ MANAGED_CONNECTIONS: 'on' });
const KEY = Buffer.alloc(32, 7).toString('base64');
const CALENDAR = 'https://www.googleapis.com/auth/calendar.readonly';
const GOOGLE = { clientId: 'shared-app.apps.googleusercontent.com', clientSecret: 'GOCSPX-demo-secret' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

async function as(name: string) {
  const { cookie, user } = await signedInUser(name);
  const http = () => request(t.app.getHttpServer());
  const send = (method: 'post' | 'put' | 'delete', path: string, body?: object) =>
    http()[method]('/api/v1' + path).set('cookie', cookie).set('origin', ORIGIN).send(body);
  const get = (path: string) => http().get('/api/v1' + path).set('cookie', cookie);
  const start = async (provider: string) => new URL((await send('post', '/connections/' + provider + '/sign-in').expect(200)).body.url);
  const back = async (state: string, code: string) => new URL((await get('/connections/google/callback?' + new URLSearchParams({ state, code })).expect(302)).headers.location!);
  return { user, send, get, start, back };
}

it('keeps hosted shared provider setup administrator-only and reports an unavailable catalog without keys', async () => {
  const owner = await as('Owner'), member = await as('Member');
  const page = (await member.get('/connections').expect(200)).body;
  expect(page).toMatchObject({ managedConnections: true, googleReady: false, catalogs: { tmdb: 'unavailable', rawg: 'unavailable', pixabay: 'unavailable', pexels: 'unavailable' } });
  for (const provider of ['google', 'youtube', 'drive']) await member.send('put', '/connections/' + provider, GOOGLE).expect(403);
  await member.send('put', '/connections/tmdb', { apiKey: 'x'.repeat(60) }).expect(403);
  await member.send('put', '/connections/rawg', { apiKey: 'a'.repeat(32) }).expect(403);
  await member.send('put', '/connections/pixabay', { apiKey: 'a'.repeat(34) }).expect(403);
  await member.send('put', '/connections/pexels', { apiKey: 'a'.repeat(56) }).expect(403);
  expect(await db.select().from(schema.connections)).toEqual([]);
  await member.send('post', '/connections/google/sign-in').expect(400);
  await owner.send('put', '/connections/google', GOOGLE).expect(200);
  expect((await member.get('/connections')).body).toMatchObject({ googleReady: true, connections: [] });
});

it('reports shared catalog status and actually searches through the administrator key without returning it', async () => {
  const owner = await as('Owner'), member = await as('Member');
  const apiKey = 'catalog-key-' + 'z'.repeat(50);
  const calls: { url: string; auth?: string }[] = [];
  const svc = t.app.get(ConnectionsService);
  svc.fetcher = (async (url: string, init?: RequestInit) => {
    calls.push({ url, auth: (init?.headers as Record<string, string> | undefined)?.authorization });
    if (url.includes('themoviedb.org/3/configuration')) return json({});
    if (url.includes('themoviedb.org/3/search')) return json({ results: [{ id: 123, media_type: 'movie', title: 'A catalog title', overview: '', poster_path: null, release_date: '2024-01-01' }] });
    if (url.includes('kitsu.app')) return json({ data: [] });
    if (url.includes('openlibrary.org')) return json({ docs: [] });
    if (url.includes('wikidata.org')) return json({ search: [] });
    throw new Error('Unexpected provider call');
  }) as typeof fetch;
  await owner.send('put', '/connections/tmdb', { apiKey }).expect(200);
  const page = await member.get('/connections').expect(200);
  expect(page.body).toMatchObject({ catalogs: { tmdb: 'available' }, connections: [] });
  expect(page.text).not.toContain(apiKey);
  const result = await member.get('/downtime/search?q=catalog').expect(200);
  expect(result.text).toContain('A catalog title');
  expect(result.text).not.toContain(apiKey);
  expect(calls.find(c => c.url.includes('themoviedb.org/3/search'))?.auth).toBe('Bearer ' + apiKey);
  await member.send('post', '/connections/tmdb/sync').expect(404);
  await member.send('delete', '/connections/tmdb').expect(204);
  expect((await member.get('/connections')).body.catalogs.tmdb).toBe('available');
  expect(await db.select().from(schema.connections)).toHaveLength(1);
  svc.fetcher = (async () => json({}, 401)) as typeof fetch;
  await owner.send('post', '/connections/tmdb/sync').expect(200);
  expect((await member.get('/connections')).body.catalogs.tmdb).toBe('error');
});

it('connects members through the registered Google client but does not share owner tokens or session state', async () => {
  const owner = await as('Owner'), member = await as('Member');
  const svc = t.app.get(ConnectionsService);
  svc.fetcher = (async (url: string, init?: RequestInit) => {
    if (url.endsWith('/token')) {
      const code = (init?.body as URLSearchParams).get('code');
      return json({ access_token: 'access-' + code, refresh_token: 'refresh-' + code, expires_in: 3600, scope: CALENDAR });
    }
    return json({ items: [] });
  }) as typeof fetch;
  await owner.send('put', '/connections/google', GOOGLE).expect(200);
  const ownerAuth = await owner.start('google');
  expect((await owner.back(ownerAuth.searchParams.get('state')!, 'owner')).searchParams.get('result')).toBe('done');
  const memberAuth = await member.start('google');
  expect(memberAuth.searchParams.get('client_id')).toBe(GOOGLE.clientId);
  expect(memberAuth.toString()).not.toContain(GOOGLE.clientSecret);
  expect((await owner.back(memberAuth.searchParams.get('state')!, 'wrong')).searchParams.get('result')).toBe('expired');
  expect((await member.back(memberAuth.searchParams.get('state')!, 'member')).searchParams.get('result')).toBe('done');
  const rows = await db.select().from(schema.connections);
  expect(JSON.parse(openSecret(KEY, rows.find(r => r.userId === owner.user.id)!.secret)).refresh).toBe('refresh-owner');
  expect(JSON.parse(openSecret(KEY, rows.find(r => r.userId === member.user.id)!.secret)).refresh).toBe('refresh-member');
  expect((await member.get('/connections')).text).not.toMatch(/demo-secret|refresh-owner|refresh-member/);
});

it('disables hosted Google Health and private-network connections including saved rows and scheduled jobs', async () => {
  const owner = await as('Owner'), member = await as('Member');
  const svc = t.app.get(ConnectionsService);
  const calls: string[] = [];
  svc.fetcher = (async (url: string) => { calls.push(url); return json({}); }) as typeof fetch;
  await owner.send('put', '/connections/google', GOOGLE).expect(200);
  const page = await member.get('/connections').expect(200);
  expect(page.body.disabledProviders).toEqual(expect.arrayContaining(['googlehealth', 'obsidian', 'bookorbit']));
  await owner.send('put', '/connections/googlehealth', GOOGLE).expect(403);
  await member.send('post', '/connections/googlehealth/sign-in').expect(403);
  await owner.send('put', '/connections/obsidian', { vault: 'Mine', url: 'http://127.0.0.1:1234', apiKey: 'x'.repeat(25) }).expect(403);
  await owner.send('put', '/connections/bookorbit', { url: 'http://127.0.0.1:1234', apiKey: 'bok_readonly1234' }).expect(403);
  await db.insert(schema.connections).values([
    { userId: owner.user.id, provider: 'googlehealth', secret: sealSecret(KEY, JSON.stringify({ ...GOOGLE, access: 'test' })), status: 'connected' },
    { userId: owner.user.id, provider: 'bookorbit', url: 'http://127.0.0.1:1234', secret: sealSecret(KEY, 'test'), status: 'connected' },
  ]);
  await owner.send('post', '/connections/googlehealth/sync').expect(403);
  await owner.send('post', '/connections/bookorbit/sync').expect(403);
  expect(await svc.find(owner.user.id, 'bookorbit')).toBeNull();
  expect(await svc.find(owner.user.id, 'googlehealth')).toBeNull();
  await svc.tick();
  expect(calls).toEqual([]);
  await owner.send('delete', '/connections/bookorbit').expect(204);
});


it('disconnects the administrator’s personal Google account without disabling shared app setup or accepting old pending consent', async () => {
  const owner = await as('Owner');
  const svc = t.app.get(ConnectionsService);
  svc.fetcher = (async (url: string, init?: RequestInit) => {
    if (url.endsWith('/token')) {
      const code = (init?.body as URLSearchParams).get('code');
      return json({ access_token: 'access-' + code, refresh_token: 'refresh-' + code, expires_in: 3600, scope: CALENDAR });
    }
    return json({ items: [] });
  }) as typeof fetch;
  await owner.send('put', '/connections/google', GOOGLE).expect(200);
  const auth = await owner.start('google');
  await owner.back(auth.searchParams.get('state')!, 'owner');
  const stale = await owner.start('google');
  await owner.send('delete', '/connections/google').expect(204);
  expect((await owner.back(stale.searchParams.get('state')!, 'stale')).searchParams.get('result')).toBe('expired');
  const [setup] = await db.select().from(schema.connections);
  expect(setup).toMatchObject({ userId: owner.user.id, provider: 'google', status: 'setup', data: null, scopes: [] });
  expect(JSON.parse(openSecret(KEY, setup!.secret))).toEqual(GOOGLE);
  const newcomer = await as('New member');
  expect((await newcomer.get('/connections')).body.googleReady).toBe(true);
  expect((await newcomer.start('google')).searchParams.get('client_id')).toBe(GOOGLE.clientId);
  await owner.send('delete', '/connections/google').expect(204); // intentionally remove shared app setup
  const another = await as('Other newcomer');
  expect((await another.get('/connections')).body.googleReady).toBe(false);
});
