import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { schema } from '@lifeos/db';
import { ConnectionsService, nextSync, openSecret, ownKey, sealSecret } from '../dist/main';
import { db, ORIGIN, signedInUser, useApp } from './helpers';

const t = useApp();
const fixture = (name: string) => readFileSync(join(__dirname, '../../../packages/shared/src/fixtures', name), 'utf8');
const KEY = Buffer.alloc(32, 7).toString('base64');

async function as(name?: string) {
  const { cookie } = await signedInUser(name);
  const http = () => request(t.app.getHttpServer());
  const send = (method: 'patch' | 'post' | 'put' | 'delete', path: string, body?: object) => http()[method](`/api/v1${path}`).set('cookie', cookie).set('origin', ORIGIN).send(body);
  return { send, get: async (path: string) => (await http().get(`/api/v1${path}`).set('cookie', cookie).expect(200)).body };
}
// Recorded replies stand in for the services; tests never call the real services.
function stub(reply: (url: string, init?: RequestInit) => Response) {
  const calls: { url: string; init?: RequestInit }[] = [];
  t.app.get(ConnectionsService).fetcher = (async (url: string, init?: RequestInit) => { calls.push({ url, init }); return reply(url, init); }) as typeof fetch;
  return calls;
}

describe('connection secrets', () => {
  it('round-trips and fails with the wrong key or a changed byte', () => {
    const sealed = sealSecret(KEY, 'bok_secret123');
    expect(sealed).not.toContain('bok_');
    expect(openSecret(KEY, sealed)).toBe('bok_secret123');
    expect(() => openSecret(Buffer.alloc(32, 8).toString('base64'), sealed)).toThrow();
    const raw = Buffer.from(sealed.slice(3), 'base64'); raw[raw.length - 1]! ^= 1;
    expect(() => openSecret(KEY, `v1.${raw.toString('base64')}`)).toThrow();
  });
});

describe('the key LifeOS makes for itself', () => {
  it('is made once, kept, and never replaced when damaged', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'lifeos-secrets-'));
    const key = await ownKey(join(dir, 'new'));
    expect(Buffer.from(key, 'base64')).toHaveLength(32);
    expect(await ownKey(join(dir, 'new'))).toBe(key);
    writeFileSync(join(dir, 'connections.key'), 'oops');
    await expect(ownKey(dir)).rejects.toThrow(/damaged/);
    expect(readFileSync(join(dir, 'connections.key'), 'utf8')).toBe('oops');
    rmSync(dir, { recursive: true });
  });
});

describe('BookOrbit', () => {
  it('stores the key encrypted, syncs books, records errors and forgets everything on disconnect', async () => {
    const me = await as();
    let reply = new Response(fixture('bookorbit-reading.json'), { status: 200 });
    const calls = stub(() => reply);
    const out = (await me.send('put', '/connections/bookorbit', { url: 'http://192.168.1.20:6060/', apiKey: 'bok_readonly1234' }).expect(200)).body;
    expect(out).toMatchObject({ provider: 'bookorbit', status: 'connected', url: 'http://192.168.1.20:6060', lastError: null });
    expect(calls[0]!.url).toBe('http://192.168.1.20:6060/api/v1/dashboard/widgets/currently-reading');
    expect((calls[0]!.init!.headers as Record<string, string>).authorization).toBe('Bearer bok_readonly1234');
    const [row] = await db.select().from(schema.connections);
    expect(row!.secret).not.toContain('bok_');
    expect(JSON.stringify(await me.get('/connections'))).not.toContain('bok_');
    expect((await me.get('/downtime')).bookorbit.books.map((b: { title: string }) => b.title)).toEqual(['The Name of the Wind', 'Piranesi']);

    reply = new Response('{}', { status: 401 });
    expect((await me.send('post', '/connections/bookorbit/sync').expect(200)).body).toMatchObject({ status: 'error', lastError: expect.stringMatching(/refused the API key/) });
    reply = new Response('{"unexpected":true}', { status: 200 });
    expect((await me.send('post', '/connections/bookorbit/sync').expect(200)).body.lastError).toMatch(/does not understand/);
    const [failed] = await db.select().from(schema.connections);
    expect(failed!.failures).toBe(2);
    const wait = (at: Date) => Math.round((at.getTime() - Date.now()) / 60_000);
    expect(wait(failed!.nextSyncAt!)).toBe(120);
    expect([wait(nextSync('google', 0)), wait(nextSync('google', 2)), wait(nextSync('google', 50)), wait(nextSync('tmdb', 0))]).toEqual([15, 30, 360, 60]);
    expect((await me.get('/downtime')).bookorbit.books).toHaveLength(2); // the last good sync stays

    await (await as('Other')).send('post', '/connections/bookorbit/sync').expect(404);
    await me.send('delete', '/connections/bookorbit').expect(204);
    expect(await db.select().from(schema.connections)).toHaveLength(0);
    expect((await me.get('/downtime')).bookorbit).toBeNull();
  });

  it('refuses other schemes and keys that are not BookOrbit keys', async () => {
    const me = await as();
    stub(() => new Response('{"books":[]}'));
    await me.send('put', '/connections/bookorbit', { url: 'file:///etc/passwd', apiKey: 'bok_readonly1234' }).expect(400);
    await me.send('put', '/connections/bookorbit', { url: 'http://nas.local', apiKey: 'password' }).expect(400);
  });
});

describe('downtime', () => {
  it('tracks an item and keeps it to its owner', async () => {
    const me = await as();
    const id = randomUUID();
    await me.send('post', '/downtime/items', { id, kind: 'anime', title: 'Frieren', total: 28 }).expect(201);
    expect((await me.send('patch', `/downtime/items/${id}`, { progress: 1, status: 'current', rating: 9, notes: 'cosy' }).expect(200)).body).toMatchObject({ progress: 1, status: 'current', rating: 9, source: 'manual' });
    await me.send('patch', `/downtime/items/${id}`, { rating: 11 }).expect(400);
    await me.send('patch', `/downtime/items/${id}`, { status: 'dropped' }).expect(400);
    await (await as('Other')).send('patch', `/downtime/items/${id}`, { progress: 5 }).expect(404);
    await me.send('delete', `/downtime/items/${id}`).expect(204);
    expect((await me.get('/downtime')).items).toHaveLength(0);
  });

  it('searches the catalogs, keeps going when one fails, and adds a show with its episode count', async () => {
    const me = await as();
    let kitsuDown = false;
    const calls = stub((url) => {
      if (url.endsWith('/configuration')) return new Response('{}');
      if (url.includes('/search/multi')) return new Response(fixture('tmdb-multi.json'));
      if (url.endsWith('/tv/201')) return new Response('{"number_of_episodes":19}');
      if (url.startsWith('https://openlibrary.org/')) return new Response('{"docs":[]}');
      if (url.startsWith('https://www.wikidata.org/')) return new Response('{"search":[]}');
      if (kitsuDown) return new Response('', { status: 503 });
      return new Response(url.includes('/anime?') ? fixture('kitsu-anime.json') : '{"data":[]}');
    });
    // without a TMDB key it is not asked
    expect((await me.get('/downtime/search?q=severance')).results.map((r: { source: string }) => r.source)).toEqual(['kitsu', 'kitsu']);
    expect((await me.get('/downtime')).tmdb).toBe(false);
    expect((await me.send('put', '/connections/tmdb', { apiKey: 'tmdb-token-0123456789' }).expect(200)).body).toMatchObject({ provider: 'tmdb', status: 'connected' });
    expect((await me.get('/downtime')).tmdb).toBe(true);
    calls.length = 0;
    const found = await me.get('/downtime/search?q=severance');
    expect(found.problems).toEqual([]);
    expect(found.results.map((r: { title: string }) => r.title)).toEqual(['Severance', 'Severance Sky', 'The Long Severance', 'Utsuro no Hako']);
    const keyed = calls.filter((c) => (c.init!.headers as Record<string, string>).authorization);
    expect(keyed.map((c) => new URL(c.url).host)).toEqual(['api.themoviedb.org']); // the key goes to TMDB only
    kitsuDown = true;
    const partial = await me.get('/downtime/search?q=severance');
    expect(partial.problems).toEqual(['Kitsu answered 503']);
    expect(partial.results).toHaveLength(2);
    const [saved] = await db.select().from(schema.connections);
    expect(saved!.secret).not.toContain('tmdb-token');

    const added = (await me.send('post', '/downtime/items', { id: randomUUID(), ...found.results[0] }).expect(201)).body;
    expect(added).toMatchObject({ title: 'Severance', kind: 'show', source: 'tmdb', externalId: 'tv:201', total: 19, year: 2022, summary: 'Office workers.' });
    await me.send('patch', `/downtime/items/${added.id}`, { rating: 9 }).expect(200);
    await me.send('delete', `/downtime/items/${added.id}`).expect(204);
    // adding it again brings back the same item, rating included
    expect((await me.send('post', '/downtime/items', { id: randomUUID(), ...found.results[0] }).expect(201)).body).toMatchObject({ id: added.id, rating: 9 });
    expect((await me.get('/downtime')).items).toHaveLength(1);
    // the owner's key searches for other people too, and never shows up on their connections
    const other = await as('Other');
    expect((await other.get('/downtime')).tmdb).toBe(true);
    expect((await other.get('/downtime/search?q=severance')).results[0].source).toBe('tmdb');
    expect((await other.get('/connections')).connections).toEqual([]);
    // the same title on another account is separate
    expect((await other.send('post', '/downtime/items', { id: randomUUID(), ...found.results[0] }).expect(201)).body.rating).toBeNull();
  });

  it('finds books, and games with covers once RAWG is connected', async () => {
    const me = await as();
    const wiki = (id: string, title: string, platform: string) => ({ [id]: { labels: { en: { value: title } }, claims: { P400: [{ mainsnak: { datavalue: { value: { id: platform } } } }] } } });
    const calls = stub((url) => {
      if (url.startsWith('https://openlibrary.org/search.json?')) return Response.json({ docs: [{ key: '/works/OL888W', title: 'Sample book', author_name: ['Sample author'], cover_i: 100 }] });
      if (url.includes('action=wbsearchentities')) return Response.json({ search: [{ id: 'Q201' }, { id: 'Q202' }] });
      if (url.includes('action=wbgetentities')) return Response.json({ entities: { ...wiki('Q201', 'Sample Switch game', 'Q19610114'), ...wiki('Q202', 'Sample other game', 'Q1') } });
      if (url.startsWith('https://api.rawg.io/api/games?')) return Response.json({ results: [{ id: 9, name: 'Sample quest', released: '2025-02-01', background_image: 'https://media.rawg.io/9.jpg', platforms: [{ platform: { name: 'Nintendo Switch' } }] }] });
      return Response.json({ data: [] });
    });
    const plain = await me.get('/downtime/search?q=sample');
    expect(plain.problems).toEqual([]);
    expect(plain.results.map((r: { title: string }) => r.title)).toEqual(['Sample book', 'Sample Switch game']);
    expect((await me.get('/downtime')).rawg).toBe(false);

    await me.send('put', '/connections/rawg', { apiKey: 'rawg-key-0123456789abcdef' }).expect(200);
    calls.length = 0;
    const { results } = await me.get('/downtime/search?q=sample');
    expect(results.map((r: { source: string }) => r.source)).toEqual(['openlibrary', 'rawg']);
    expect(calls.filter((c) => c.url.includes('rawg-key')).map((c) => new URL(c.url).host)).toEqual(['api.rawg.io']); // the key goes to RAWG only
    expect(calls.some((c) => c.url.includes('wikidata'))).toBe(false);
    for (const r of results) await me.send('post', '/downtime/items', { id: randomUUID(), ...r }).expect(201);
    const { items, rawg } = await me.get('/downtime');
    expect(rawg).toBe(true);
    expect(items.map((i: { kind: string }) => i.kind)).toEqual(['book', 'game']);
  });
});
