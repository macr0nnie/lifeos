import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { schema } from '@lifeos/db';
import { ConnectionsService, openSecret } from '../dist/main';
import { db, ORIGIN, signedInUser, useApp } from './helpers';

const t = useApp();
const KEY = Buffer.alloc(32, 7).toString('base64');
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const CALENDAR = 'https://www.googleapis.com/auth/calendar.readonly', YOUTUBE = 'https://www.googleapis.com/auth/youtube.readonly';

async function as(name?: string) {
  const { cookie } = await signedInUser(name);
  const http = () => request(t.app.getHttpServer());
  const send = (method: 'post' | 'put' | 'delete', path: string, body?: object) => http()[method](`/api/v1${path}`).set('cookie', cookie).set('origin', ORIGIN).send(body);
  const get = (path: string) => http().get(`/api/v1${path}`).set('cookie', cookie);
  // Presses "Sign in": where the browser goes, and the state it carries.
  const start = async (provider: string) => {
    const { url, manifest } = (await send('post', `/connections/${provider}/sign-in`).expect(200)).body as { url: string; manifest?: string };
    const u = new URL(url);
    return { url: u, manifest, state: u.searchParams.get('state') ?? new URL(u.searchParams.get('openid.return_to')!).searchParams.get('state')! };
  };
  const back = async (provider: string, query: Record<string, string>) => new URL((await get(`/connections/${provider}/callback?${new URLSearchParams(query)}`).expect(302)).headers.location!);
  const row = async (provider: string) => ((await get('/connections').expect(200)).body.connections as { provider: string; status: string; lastError: string | null; url: string | null }[]).find((c) => c.provider === provider);
  return { send, get, start, back, row };
}
type Me = Awaited<ReturnType<typeof as>>;
// Made-up replies stand in for the services; tests never call the real ones.
function stub(reply: (url: string, body: URLSearchParams, init?: RequestInit) => Response) {
  const calls: { url: string; body: URLSearchParams; auth?: string }[] = [];
  t.app.get(ConnectionsService).fetcher = (async (url: string, init?: RequestInit) => {
    const body = new URLSearchParams(init?.body as URLSearchParams | undefined);
    calls.push({ url, body, auth: (init?.headers as Record<string, string> | undefined)?.authorization });
    return reply(url, body, init);
  }) as typeof fetch;
  return calls;
}
const secret = async (provider: 'google' | 'youtube' | 'github' | 'steam') => {
  const [r] = await db.select().from(schema.connections).where(eq(schema.connections.provider, provider));
  return { sealed: r!.secret, open: JSON.parse(openSecret(KEY, r!.secret)) };
};
const expireToken = async (provider: 'google' | 'youtube' | 'github') => {
  const { sealSecret } = await import('../dist/main');
  const { open } = await secret(provider);
  await db.update(schema.connections).set({ secret: sealSecret(KEY, JSON.stringify({ ...open, expiresAt: Date.now() - 1 })) }).where(eq(schema.connections.provider, provider));
};
afterEach(() => vi.restoreAllMocks());

describe('Google', () => {
  const google = (o: { scope?: string; calendarDown?: () => boolean; videos?: () => string[] } = {}) => stub((url, body) => {
    if (url === 'https://oauth2.googleapis.com/token') return json({ access_token: body.get('grant_type') === 'refresh_token' ? 'access-2' : 'access-1', expires_in: 3600, scope: o.scope ?? `${CALENDAR} ${YOUTUBE}`, ...(body.has('code') ? { refresh_token: 'refresh-1' } : {}) });
    if (o.calendarDown?.()) return json({}, 503);
    if (url.includes('/calendarList')) return json({ items: [{ id: 'me@x.com', summary: 'Me', selected: true, primary: true, timeZone: 'America/New_York' }, { id: 'hidden', summary: 'Hidden' }] });
    if (url.includes('/events?')) {
      return url.includes('pageToken=p2') ? json({ items: [{ id: 'b', summary: 'Trip', start: { date: '2026-12-26' }, end: { date: '2026-12-28' } }] })
        : json({ nextPageToken: 'p2', items: [{ id: 'a', summary: 'Dentist', start: { dateTime: '2026-12-24T15:00:00-05:00' }, end: { dateTime: '2026-12-24T16:00:00-05:00' } }] });
    }
    if (url.includes('/playlists?')) return json({ items: [{ id: 'PL1', snippet: { title: 'Tutorials' }, contentDetails: { itemCount: 2 } }] });
    if (url.includes('/playlistItems?')) return json({ items: (o.videos?.() ?? ['aaaaaaaaaaa']).map((videoId) => ({ snippet: { title: `Video ${videoId[0]}`, resourceId: { videoId } } })) });
    throw new Error(`unexpected ${url}`);
  });
  const signIn = async (me: Me) => {
    await me.send('put', '/connections/google', { clientId: '1-a.apps.googleusercontent.com', clientSecret: 'GOCSPX-secret' }).expect(200);
    const { state } = await me.start('google');
    return me.back('google', { state, code: 'the-code' });
  };
  // A second Google account: only the client is shared with the calendar's sign-in.
  const signInYoutube = async (me: Me) => {
    const { state, url } = await me.start('youtube');
    expect(url.searchParams.get('scope')).toBe(YOUTUBE);
    expect(url.searchParams.get('redirect_uri')).toBe(`${ORIGIN}/api/v1/connections/google/callback`);
    expect((await me.back('google', { state, code: 'the-code' })).search).toBe('?service=youtube&result=done');
  };
  const events = async (me: Me) => (await me.get('/calendar/events?from=2026-12-01&to=2026-12-31').expect(200)).body.events as { id: string; title: string; sourceFile: string }[];

  it('signs in, fills the calendar, re-syncs without doubles and forgets it all on disconnect', async () => {
    const me = await as();
    let down = false;
    const calls = google({ calendarDown: () => down });
    await me.send('post', '/connections/google/sign-in').expect(400); // needs the setup first
    await me.send('put', '/connections/google', { clientId: '1-a.apps.googleusercontent.com', clientSecret: 'GOCSPX-secret' }).expect(200);
    expect((await me.row('google'))!.status).toBe('setup');
    await me.send('post', '/connections/google/sync').expect(404);
    const { url } = await me.start('google');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ client_id: '1-a.apps.googleusercontent.com', redirect_uri: `${ORIGIN}/api/v1/connections/google/callback`, access_type: 'offline', prompt: 'select_account consent', scope: CALENDAR });

    expect((await signIn(me)).href).toBe(`${ORIGIN}/settings/connections?service=google&result=done`);
    expect(await me.row('google')).toMatchObject({ status: 'connected', lastError: null });
    const { sealed, open } = await secret('google');
    expect(sealed).not.toContain('refresh');
    expect(open).toMatchObject({ access: 'access-1', refresh: 'refresh-1' });
    expect(calls.some((c) => c.url.includes('hidden'))).toBe(false);
    expect((await events(me)).map((e) => [e.title, e.sourceFile])).toEqual([['Dentist', 'Google · Me'], ['Trip', 'Google · Me']]);

    await me.send('post', '/calendar/import', { file: 'mine.ics', events: [{ uid: 'x', title: 'From a file', date: '2026-12-30', endDate: null, startTime: null, endTime: null }] }).expect(200);
    await Promise.all([me.send('post', '/connections/google/sync').expect(200), me.send('post', '/connections/google/sync').expect(200)]);
    expect(await events(me)).toHaveLength(3);
    down = true;
    expect((await me.send('post', '/connections/google/sync').expect(200)).body).toMatchObject({ status: 'error', lastError: 'Google Calendar answered 503' });
    expect(await events(me)).toHaveLength(3); // the last good sync stays

    await me.send('delete', `/calendar/files/${encodeURIComponent('Google · Me')}`).expect(400);
    await me.send('delete', '/connections/google').expect(204);
    expect((await events(me)).map((e) => e.title)).toEqual(['From a file']);
  });

  it('refreshes an expired sign-in once, even when two things need it together', async () => {
    const me = await as();
    const calls = google();
    await signIn(me);
    await signInYoutube(me);
    await expireToken('youtube');
    calls.length = 0;
    await Promise.all([me.send('post', '/connections/youtube/sync').expect(200), me.get('/connections/youtube/playlists').expect(200)]);
    expect(calls.filter((c) => c.body.get('grant_type') === 'refresh_token')).toHaveLength(1);
    expect((await secret('youtube')).open).toMatchObject({ access: 'access-2', refresh: 'refresh-1' });
  });

  it('adds one playlist to Learning, without doubling a video or bringing back a deleted one', async () => {
    const me = await as();
    let videos = ['aaaaaaaaaaa', 'bbbbbbbbbbb'];
    google({ videos: () => videos });
    await signIn(me);
    await signInYoutube(me);
    const learning = async () => (await me.get('/learning').expect(200)).body.items as { id: string; title: string; provider: string }[];
    expect(await learning()).toHaveLength(0);
    await me.send('post', '/learning/items', { id: randomUUID(), title: 'Pasted', kind: 'video', provider: 'YouTube', url: 'https://youtu.be/aaaaaaaaaaa' }).expect(201);
    expect((await me.get('/connections/youtube/playlists').expect(200)).body.playlists).toEqual([{ id: 'PL1', title: 'Tutorials', count: 2 }]);
    expect((await me.send('put', '/connections/youtube/playlist', { playlistId: 'PL1' }).expect(200)).body).toMatchObject({ playlistId: 'PL1', status: 'connected' });
    expect((await learning()).map((i) => i.title).sort()).toEqual(['Pasted', 'Video b']);
    await me.send('delete', `/learning/items/${(await learning()).find((i) => i.title === 'Video b')!.id}`).expect(204);
    videos = [...videos, 'ccccccccccc'];
    await me.send('post', '/connections/youtube/sync').expect(200);
    expect((await learning()).map((i) => i.title).sort()).toEqual(['Pasted', 'Video c']);
    await me.send('delete', '/connections/youtube').expect(204);
    expect(await learning()).toHaveLength(2);
    expect(await me.row('google')).toMatchObject({ status: 'connected', lastError: null }); // the calendar's account is untouched
    expect(await events(me)).toHaveLength(2);
  });

  it('says so when access was not given, on the card it was for', async () => {
    const me = await as();
    google({ scope: YOUTUBE });
    await signIn(me);
    expect((await me.row('google'))!.lastError).toMatch(/access to your calendar/);
    const { state } = await me.start('youtube');
    expect((await me.back('google', { state, error: 'access_denied' })).search).toBe('?service=youtube&result=failed');
  });
});

describe('coming back from a sign-in', () => {
  it('only accepts its own state: once, for the same user and service', async () => {
    const me = await as(), other = await as('Other');
    const calls = stub(() => json({ error: 'bad_verification_code' }));
    for (const who of [me, other]) await who.send('put', '/connections/google', { clientId: '1-a.apps.googleusercontent.com', clientSecret: 'GOCSPX-secret' }).expect(200);
    const { state } = await me.start('google');
    const result = async (who: Me, provider: string, query: Record<string, string>) => (await who.back(provider, query)).searchParams.get('result');
    expect(await result(me, 'google', { code: 'x' })).toBe('expired');
    expect(await result(other, 'google', { state, code: 'x' })).toBe('expired');
    expect(await result(me, 'steam', { state, code: 'x' })).toBe('expired');
    expect(calls).toHaveLength(0);
    expect(await result(me, 'google', { state, code: 'x' })).toBe('failed');
    expect(await result(me, 'google', { state, code: 'x' })).toBe('expired');
    expect((await me.row('google'))!.status).toBe('setup');
    await request(t.app.getHttpServer()).get('/api/v1/connections/google/callback?state=x').expect(401);
  });
});

describe('several people', () => {
  it("lets others sign in through the owner's Google setup without seeing it, and keeps every connection apart", async () => {
    const owner = await as('Owner'), friend = await as('Friend');
    const ready = async (who: Me) => (await who.get('/connections').expect(200)).body.googleReady;
    expect(await ready(friend)).toBe(false);
    await friend.send('post', '/connections/google/sign-in').expect(400);
    await friend.send('put', '/connections/google', { clientId: '2-b.apps.googleusercontent.com', clientSecret: 'GOCSPX-friend' }).expect(200);
    expect(await ready(owner)).toBe(false); // it goes one way only
    await friend.send('delete', '/connections/google').expect(204);

    stub((url, body) => (url.endsWith('/token') ? json({ access_token: body.get('code'), refresh_token: `refresh-${body.get('code')}`, expires_in: 3600, scope: CALENDAR }) : json({ items: [] })));
    await owner.send('put', '/connections/google', { clientId: '1-a.apps.googleusercontent.com', clientSecret: 'GOCSPX-secret' }).expect(200);
    await owner.back('google', { state: (await owner.start('google')).state, code: 'owner' });
    const before = await friend.get('/connections').expect(200);
    expect(before.body).toMatchObject({ googleReady: true, connections: [] });

    const { url, state } = await friend.start('google');
    expect(url.searchParams.get('client_id')).toBe('1-a.apps.googleusercontent.com');
    expect((await friend.back('google', { state, code: 'friend' })).searchParams.get('result')).toBe('done');
    expect(before.text + (await friend.get('/connections')).text).not.toMatch(/GOCSPX|googleusercontent/);
    const kept = await db.select().from(schema.connections);
    expect(kept.map((r) => (JSON.parse(openSecret(KEY, r.secret)) as { refresh: string }).refresh).sort()).toEqual(['refresh-friend', 'refresh-owner']);

    await friend.send('delete', '/connections/google').expect(204);
    expect(await friend.row('google')).toBeUndefined();
    expect((await owner.row('google'))!.status).toBe('connected');
    await friend.send('post', '/connections/google/sync').expect(404);
  });
});

describe('GitHub', () => {
  it('makes a read-only app, signs in, and reads private repos with it', async () => {
    const me = await as();
    const calls = stub((url, body) => {
      if (url.endsWith('/app-manifests/made/conversions')) return json({ client_id: 'Iv1', client_secret: 'shh', slug: 'lifeos-1' }, 201);
      if (url === 'https://github.com/login/oauth/access_token') return json({ access_token: body.get('refresh_token') ? 'gh-2' : 'gh-1', refresh_token: body.get('refresh_token') ? 'r-2' : 'r-1', expires_in: 28800 });
      return json({ login: 'me' });
    });
    const first = await me.start('github');
    expect(JSON.parse(first.manifest!)).toMatchObject({ public: false, default_permissions: { metadata: 'read', issues: 'write', pull_requests: 'read', contents: 'read', checks: 'read' }, callback_urls: [`${ORIGIN}/api/v1/connections/github/callback`] });
    const install = await me.back('github', { state: first.state, code: 'made' });
    expect(install.href).toMatch(/^https:\/\/github\.com\/apps\/lifeos-1\/installations\/new\?state=/);
    expect((await me.back('github', { state: install.searchParams.get('state')!, code: 'user', installation_id: '5' })).searchParams.get('result')).toBe('done');
    expect(await me.row('github')).toMatchObject({ status: 'connected', url: 'https://github.com/apps/lifeos-1/installations/new' });
    expect(calls.at(-1)).toMatchObject({ url: 'https://api.github.com/user', auth: 'Bearer gh-1' });
    expect((await me.start('github')).url.pathname).toBe('/login/oauth/authorize'); // the app is there now, so one click

    await expireToken('github');
    const repo = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json({ description: null, stargazers_count: 1, forks_count: 0, open_issues_count: 2, pushed_at: '2026-12-01T00:00:00Z' }));
    const projectId = randomUUID();
    await me.send('post', '/projects', { id: projectId, name: 'Secret game', color: 'mauve' }).expect(201);
    expect((await me.send('post', '/project-links', { id: randomUUID(), projectId, url: 'https://github.com/me/private' }).expect(201)).body.info).toMatchObject({ openIssues: 2 });
    expect((repo.mock.calls[0]![1]!.headers as Record<string, string>).authorization).toBe('Bearer gh-2');
    expect((await secret('github')).open).toMatchObject({ clientId: 'Iv1', refresh: 'r-2' });

    // access revoked at GitHub: public repos still work
    repo.mockClear();
    repo.mockImplementationOnce(async () => json({}, 401));
    expect((await me.send('post', '/project-links', { id: randomUUID(), projectId, url: 'https://github.com/me/public' }).expect(201)).body.info).toMatchObject({ stars: 1 });
    expect((repo.mock.calls[1]![1]!.headers as Record<string, string>).authorization).toBeUndefined();
  });
});

describe('Steam', () => {
  const ID = '76561198000000001';
  const answer = (returnTo: string, over: Record<string, string> = {}) => ({
    'openid.ns': 'http://specs.openid.net/auth/2.0', 'openid.mode': 'id_res', 'openid.op_endpoint': 'https://steamcommunity.com/openid/login', 'openid.claimed_id': `https://steamcommunity.com/openid/id/${ID}`,
    'openid.identity': `https://steamcommunity.com/openid/id/${ID}`, 'openid.return_to': returnTo, 'openid.response_nonce': 'n', 'openid.signed': 'signed,op_endpoint,claimed_id,identity,return_to,response_nonce', 'openid.sig': 's', ...over,
  });
  it('believes only what Steam confirms, then lists recent games', async () => {
    const me = await as();
    let valid = false;
    const calls = stub((url) => (url.startsWith('https://steamcommunity.com/') ? new Response(`ns:x\nis_valid:${valid}\n`) : json({ response: { games: [{ appid: 413150, name: 'Stardew Valley', playtime_forever: 6000, playtime_2weeks: 90 }] } })));
    await me.send('put', '/connections/steam', { apiKey: 'A'.repeat(32) }).expect(200);
    const attempt = async (over: Record<string, string> = {}) => {
      const { url, state } = await me.start('steam');
      return (await me.back('steam', { state, ...answer(url.searchParams.get('openid.return_to')!, over) })).searchParams.get('result');
    };
    expect(await attempt()).toBe('failed'); // Steam says no
    valid = true;
    calls.length = 0;
    expect(await attempt({ 'openid.signed': 'op_endpoint,return_to,response_nonce' })).toBe('failed'); // the id is not signed
    expect(await attempt({ 'openid.op_endpoint': 'https://evil.example/openid' })).toBe('failed');
    expect(await attempt({ 'openid.claimed_id': `https://evil.example/openid/id/${ID}` })).toBe('failed');
    expect(await attempt({ 'openid.return_to': 'https://evil.example/' })).toBe('failed');
    expect(calls).toHaveLength(0);
    expect((await me.get('/downtime').expect(200)).body.steam).toMatchObject({ status: 'setup', games: [] });
    expect(await attempt()).toBe('done');
    expect(calls[0]!.body.get('openid.mode')).toBe('check_authentication');
    expect(new URL(calls[1]!.url).searchParams.get('steamid')).toBe(ID);
    expect((await me.get('/downtime').expect(200)).body.steam.games).toEqual([{ appId: 413150, name: 'Stardew Valley', minutes: 6000, recentMinutes: 90 }]);
  });
});

it('Deku Deals: reads the shared list, keeps the last good one when it breaks, and forgets it on disconnect', async () => {
  const me = await as();
  let reply = () => json({ items: [{ name: 'Hades', link: 'https://www.dekudeals.com/items/hades', platform: 'Switch' }] });
  const calls = stub(() => reply());
  await me.send('put', '/connections/dekudeals', { url: 'https://evil.example/wishlist/abc' }).expect(400);
  expect((await me.send('put', '/connections/dekudeals', { url: 'https://dekudeals.com/wishlist/abc' }).expect(200)).body).toMatchObject({ status: 'connected', url: 'https://www.dekudeals.com/wishlist/abc' });
  expect(calls.map((c) => c.url)).toEqual(['https://www.dekudeals.com/wishlist/abc.json']);
  reply = () => new Response('<html>');
  expect((await me.send('post', '/connections/dekudeals/sync').expect(200)).body.lastError).toMatch(/does not understand/);
  expect((await me.get('/downtime').expect(200)).body.dekudeals).toMatchObject({ status: 'error', games: [{ name: 'Hades', platform: 'Switch' }] });
  await me.send('delete', '/connections/dekudeals').expect(204);
  expect((await me.get('/downtime').expect(200)).body.dekudeals).toBeNull();
});

describe('Google Health', () => {
  const API = 'https://health.googleapis.com/v4/users/me';
  const SCOPES = ['activity_and_fitness', 'sleep', 'health_metrics_and_measurements'].map((s) => `https://www.googleapis.com/auth/googlehealth.${s}.readonly`);
  const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
  const civil = (d: string) => ({ year: +d.slice(0, 4), month: +d.slice(5, 7), day: +d.slice(8) });
  const night = (d: string, minutes?: string, nap = false) => ({ sleep: { interval: { startTime: `${d}T04:00:00Z`, endTime: `${d}T05:30:00Z`, ...(minutes ? { civilEndTime: { date: civil(d) } } : { endUtcOffset: '-18000s' }) }, summary: minutes ? { minutesAsleep: minutes } : {}, metadata: { nap } } });
  const health = (o: { scope?: string; unlinked?: boolean } = {}) => {
    const sent: unknown[] = [];
    const calls = stub((url, _, init) => {
      if (url.includes('/token')) return json({ access_token: 'health-1', refresh_token: 'r', expires_in: 3600, scope: o.scope ?? SCOPES.join(' ') });
      if (url === `${API}/identity`) return o.unlinked ? json({ error: { status: 'FAILED_PRECONDITION', details: [{ reason: 'ACCOUNT_NOT_LINKED' }] } }, 400) : json({});
      if (url === `${API}/dataTypes/steps/dataPoints:dailyRollUp`) {
        sent.push(JSON.parse(init!.body as string));
        return json({ rollupDataPoints: [{ civilStartTime: { date: civil(day(2)) }, steps: { countSum: '8430' } }, { civilStartTime: { date: civil(day(1)) }, steps: { countSum: '5000' } }, { civilStartTime: { date: civil(day(0)) } }] });
      }
      if (url.includes('/sleep/')) return url.includes('pageToken=p2') ? json({ dataPoints: [night(day(2), '60')] }) : json({ nextPageToken: 'p2', dataPoints: [night(day(1)), night(day(2), '407'), night(day(2), '45', true)] });
      if (url.includes('/daily-resting-heart-rate/')) return json({ dataPoints: [{ dailyRestingHeartRate: { date: civil(day(1)), beatsPerMinute: '61' } }] });
      return json({}, 404);
    });
    return { calls, sent };
  };
  const connect = async (me: Me) => {
    await me.send('put', '/connections/google', { clientId: '1-a.apps.googleusercontent.com', clientSecret: 'GOCSPX-secret' }).expect(200);
    const { url, state } = await me.start('googlehealth');
    return { url, back: await me.back('google', { state, code: 'c' }) };
  };
  const metrics = async (me: Me) => ((await me.get(`/health-data?today=${day(0)}`).expect(200)).body.metrics as { date: string; kind: string; value: number }[]).map((m) => [m.date, m.kind, m.value]).sort();

  it('connects with the Google client already set up, returns to Health, and keeps typed and older numbers', async () => {
    const me = await as();
    const { calls, sent } = health();
    await me.send('put', `/health-data/metrics/${day(1)}/steps`, { value: 7000 }).expect(200);
    const { url, back } = await connect(me);
    expect(url.searchParams.get('scope')).toBe(SCOPES.join(' '));
    expect(back.href).toBe(`${ORIGIN}/health`);
    expect(await me.row('googlehealth')).toMatchObject({ status: 'connected', lastError: null });
    const synced = [[day(1), 'resting_hr', 61], [day(1), 'sleep_minutes', 90], [day(1), 'steps', 7000], [day(2), 'sleep_minutes', 467], [day(2), 'steps', 8430]].sort();
    expect(await metrics(me)).toEqual(synced);
    expect(sent[0]).toEqual({ range: { start: { date: civil(day(30)) }, end: { date: civil(day(-1)) } }, windowSizeDays: 1 });
    expect(new URL(calls.find((c) => c.url.includes('/sleep/'))!.url).searchParams.get('filter')).toBe(`sleep.interval.civil_end_time >= "${day(30)}"`);
    expect(calls.filter((c) => c.url.startsWith(API)).every((c) => c.auth === 'Bearer health-1')).toBe(true);

    // Google only answers for the last 30 days; what it gave before stays.
    await db.update(schema.dailyMetrics).set({ date: day(45) }).where(eq(schema.dailyMetrics.kind, 'resting_hr'));
    await me.send('post', '/connections/googlehealth/sync').expect(200);
    expect(await metrics(me)).toEqual([...synced, [day(45), 'resting_hr', 61]].sort());

    await me.send('delete', '/connections/googlehealth').expect(204);
    expect(await metrics(me)).toEqual([[day(1), 'steps', 7000]]);
  });

  it('says what to do when Google Health is not set up, or a box was left unticked', async () => {
    const me = await as();
    health({ unlinked: true });
    await connect(me);
    expect((await me.row('googlehealth'))!.lastError).toMatch(/Open the Google Health app/);
    const other = await as('Other');
    health({ scope: SCOPES[0] });
    await connect(other);
    expect((await other.row('googlehealth'))!.lastError).toMatch(/tick every box/);
  });
});

describe('Google Drive', () => {
  const SHEET = 'application/vnd.google-apps.spreadsheet';
  const file = (id: string, name: string, mimeType: string) => ({ id, name, mimeType, webViewLink: `https://docs.google.com/${id}` });
  const setup = async () => {
    const me = await as();
    const sent: { url: string; body?: string; type?: string }[] = [];
    let folders = 0;
    const folderOf: Record<string, string> = {};
    t.app.get(ConnectionsService).fetcher = (async (url: string, init?: RequestInit) => {
      const body = typeof init?.body === 'string' ? init.body : undefined;
      sent.push({ url, body, type: (init?.headers as Record<string, string> | undefined)?.['content-type'] });
      if (url.includes('/token')) return json({ access_token: 'drive-1', refresh_token: 'r', expires_in: 3600, scope: 'https://www.googleapis.com/auth/drive.file' });
      if (url.includes('/about?')) return json({ user: {} });
      if (url.includes('uploadType=resumable')) return new Response(null, { status: 200, headers: { location: `https://www.googleapis.com/session/${encodeURIComponent(body!)}` } });
      if (url.includes('/session/')) { const m = JSON.parse(decodeURIComponent(url.split('/session/')[1]!)); return json(file(`f-${m.name}`, m.name, m.mimeType ?? 'image/png')); }
      if (url.includes('/export?')) return new Response('Item,Cost\r\n"Lamp, big",40\r\n');
      if (url.includes('/files?q=')) { const tag = /value='([^']+)'/.exec(new URL(url).searchParams.get('q')!)![1]!; return json({ files: folderOf[tag] ? [{ id: folderOf[tag] }] : [] }); }
      if (url.includes('/files?')) { const m = JSON.parse(body!); folderOf[m.appProperties.lifeos] = `folder-${++folders}`; return json(file(`folder-${folders}`, m.name, m.mimeType)); }
      if (url.includes('/files/picked1?')) return json(file('picked1', 'Budget', SHEET));
      throw new Error(`unexpected ${url}`);
    }) as typeof fetch;
    const projectId = randomUUID();
    await me.send('post', '/projects', { id: projectId, name: 'Moss Hollow', color: 'mauve' }).expect(201);
    return { me, sent, projectId, folderCount: () => folders };
  };
  const connect = async (me: Me) => {
    await me.send('put', '/connections/drive', { clientId: '1-a.apps.googleusercontent.com', clientSecret: 'GOCSPX-secret' }).expect(200);
    const { state, url } = await me.start('drive');
    return { url, back: await me.back('google', { state, code: 'c' }) };
  };
  const links = async (me: Me) => (await me.get('/projects/all').expect(200)).body.links as { id: string; kind: string; title: string }[];

  it('asks for its own files only, and uploads several at once into one folder', async () => {
    const { me, sent, projectId, folderCount } = await setup();
    const upload = (name: string, as = 'file') => me.send('post', `/projects/${projectId}/drive-files?as=${as}`).attach('file', Buffer.from('a,b\n1,2'), name);
    expect((await upload('a.png').expect(400)).body.error.message).toMatch(/not connected/);
    const { url, back } = await connect(me);
    expect(url.searchParams.get('scope')).toBe('https://www.googleapis.com/auth/drive.file');
    expect(url.searchParams.get('redirect_uri')).toBe(`${ORIGIN}/api/v1/connections/google/callback`);
    expect(back.href).toBe(`${ORIGIN}/settings/connections?service=drive&result=done`);

    const all = await Promise.all([upload('a.png'), upload('b.zip'), upload('Costs.csv', 'sheet')]);
    expect(all.map((r) => [r.status, r.body.kind, r.body.title])).toEqual([[201, 'drive', 'a.png'], [201, 'drive', 'b.zip'], [201, 'sheet', 'Costs']]);
    expect(folderCount()).toBe(2); // LifeOS and the project's own
    expect(sent.filter((s) => s.url.includes('/session/')).map((s) => s.type)).toContain('text/csv');
    await upload('a.png', 'sheet').expect(400);

    const sheet = all[2]!.body.id;
    expect((await me.get(`/project-links/${sheet}/sheet`).expect(200)).body).toEqual({ rows: [['Item', 'Cost'], ['Lamp, big', '40']], more: false });
    await me.get(`/project-links/${all[0]!.body.id}/sheet`).expect(404);
    const other = await as('Other');
    await other.get(`/project-links/${sheet}/sheet`).expect(404);
    await other.send('post', `/projects/${projectId}/drive-files`).attach('file', Buffer.from('x'), 'x.txt').expect(404);
  });

  it('links the Sheets picked at Google to the project, once, and does nothing when the picker is closed', async () => {
    const { me, projectId } = await setup();
    await me.send('post', `/projects/${projectId}/sheets/pick`).expect(400);
    await me.send('put', '/connections/google', { clientId: '1-a.apps.googleusercontent.com', clientSecret: 'GOCSPX-secret' }).expect(200);
    const pick = async (query: Record<string, string>) => {
      const url = new URL((await me.send('post', `/projects/${projectId}/sheets/pick`).expect(200)).body.url);
      expect(url.searchParams.get('trigger_onepick')).toBe('true');
      return me.back('google', { state: url.searchParams.get('state')!, ...query });
    };
    expect((await pick({ error: 'access_denied' })).href).toBe(`${ORIGIN}/projects?open=${projectId}&tab=files`);
    expect(await links(me)).toEqual([]);
    for (let i = 0; i < 2; i++) expect((await pick({ code: 'c', picked_file_ids: 'picked1' })).pathname).toBe('/projects');
    expect(await links(me)).toMatchObject([{ kind: 'sheet', title: 'Budget' }]);
  });
});

it('Coursera: upcoming deadlines become tasks once, follow a reset, and are ticked when they leave the calendar', async () => {
  const me = await as();
  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  let due: Record<string, number> = { late: -9, a: 3, b: 4, c: 5, d: 6 };
  const link = 'https://www.coursera.org/api/rest/v1/learnercalendars/12/ab-3';
  const calls = stub(() => new Response(['BEGIN:VCALENDAR', ...Object.entries(due).flatMap(([uid, n]) => ['BEGIN:VEVENT', `UID:${uid}`, `DTEND:${day(n).replace(/-/g, '')}T225959Z`, `SUMMARY:Assignment Due -- ${uid}`, 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n')));
  const sync = async (next: typeof due) => { due = next; return (await me.send('post', '/connections/coursera/sync').expect(200)).body; };
  const tasks = async () => Object.fromEntries(((await me.get('/tasks').expect(200)).body.tasks as { id: string; title: string; dueDate: string; status: string }[]).map((x) => [x.title, x]));

  await me.send('put', '/connections/coursera', { url: 'https://evil.example/calendar', timeZone: 'UTC' }).expect(400);
  const saved = (await me.send('put', '/connections/coursera', { url: link, timeZone: 'UTC' }).expect(200)).body;
  expect(saved).toMatchObject({ status: 'connected', url: null });
  expect(calls[0]!.url).toBe(link);
  let list = await tasks();
  expect(Object.keys(list).sort()).toEqual(['a', 'b', 'c', 'd']); // not the late one
  expect(list.a).toMatchObject({ dueDate: day(3), dueTime: '22:59', source: 'coursera' });

  await me.send('post', `/tasks/${list.b!.id}/complete`, { today: day(0) }).expect(200);
  await me.send('delete', `/tasks/${list.c!.id}`).expect(204);
  await db.update(schema.tasks).set({ dueDate: day(1) }).where(eq(schema.tasks.id, list.a!.id)); // moved by hand
  await sync({ late: -9, a: 3, b: 4, c: 5 });
  list = await tasks();
  expect(list.a!.dueDate).toBe(day(1));
  expect(list.d!.status).toBe('done'); // left the calendar

  await sync({ late: 8, a: 10, b: 11, c: 12 }); // deadlines reset on Coursera
  list = await tasks();
  expect(Object.keys(list).sort()).toEqual(['a', 'b', 'd', 'late']);
  expect(list.a!.dueDate).toBe(day(10));
  expect(list.b).toMatchObject({ dueDate: day(4), status: 'done' });

  await sync({}); // an empty calendar may be a fault
  expect((await tasks()).a!.status).toBe('todo');
  stub(() => new Response('<html>'));
  expect(await sync({})).toMatchObject({ status: 'error', lastError: expect.stringMatching(/does not understand/) });
});
