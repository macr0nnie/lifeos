import { createHash } from 'node:crypto';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { ThrottlerStorage, type ThrottlerStorageService } from '@nestjs/throttler';
import { schema } from '@lifeos/db';
import { NEW_ACCOUNT } from '@lifeos/shared';
import { ORIGIN, db, signedInUser, useApp } from './helpers';

const t = useApp();
beforeEach(() => (t.app.get(ThrottlerStorage) as ThrottlerStorageService)['evictIdleRecords'](Date.now() + 120_000)); // or the tests share one allowance
const send = (method: 'post' | 'put', path: string, body: object, cookie = '') => request(t.app.getHttpServer())[method](`/api/v1${path}`).set('Cookie', cookie).set('Origin', ORIGIN).send(body);
const login = (username: string, password: string, more = {}) => send('post', '/auth/password/login', { username, password, ...more });
const cookieOf = (r: request.Response) => String(r.headers['set-cookie']);
const me = (cookie: string) => request(t.app.getHttpServer()).get('/api/v1/auth/me').set('Cookie', cookie);
// Saved the way the first version did, worked out with another scrypt (Python's).
const DIGEST = '66d3135ed9aec0d1ad52c010351088675bdef27ceac869fb42e28dc9e5d56faa7dd9f8d071d72badd537883177248bccc42768c95a5e33e5435ba14aeeac600c';
const onLaptop = (userId: string, username = 'owner') => db.insert(schema.passwordCredentials).values({ userId, username, salt: Buffer.alloc(32, 7), digest: Buffer.from(DIGEST, 'hex') });
const OLD = 'made-on-the-laptop';
const NEW = 'a brand new long password';

describe('password sign-in', () => {
  it('opens an account whose password was saved before, and says the same for a wrong name or password', async () => {
    const { user } = await signedInUser();
    await onLaptop(user.id);
    const r = await login('Owner ', OLD).expect(200);
    await me(cookieOf(r).split(';')[0]!).expect(200).expect((x) => expect(x.body.id).toBe(user.id));
    const wrong = await login('owner', 'something else').expect(401);
    expect((await login('nobody', OLD).expect(401)).body).toEqual(wrong.body);
  });

  it('remembers a device for 30 days, or until the browser closes', async () => {
    const { user } = await signedInUser();
    await onLaptop(user.id);
    await db.delete(schema.sessions);
    expect(cookieOf(await login('owner', OLD, { remember: true }).expect(200))).toContain('Max-Age=2592000');
    await db.delete(schema.sessions);
    const once = cookieOf(await login('owner', OLD, { remember: false }).expect(200));
    expect(once).toContain('HttpOnly');
    expect(once).not.toMatch(/Max-Age|Expires/);
    const [session] = await db.select().from(schema.sessions);
    expect(session!.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(86_400_000);
  });

  it('shuts out a stopped account', async () => {
    const owner = await signedInUser();
    const friend = await signedInUser('Friend');
    await onLaptop(friend.user.id, 'friend');
    await send('put', `/account/people/${friend.user.id}`, { stopped: true }, owner.cookie).expect(204);
    await login('friend', OLD).expect(403);
  });

  it('allows a few tries a minute', async () => {
    let refused = 0;
    for (let i = 0; i < 7; i++) refused += (await login('nobody', 'guess')).status === 429 ? 1 : 0;
    expect(refused).toBeGreaterThan(0);
  });
});

describe('changing a password', () => {
  it('asks for the current one, signs other devices out, and refuses a taken username', async () => {
    const { user, cookie } = await signedInUser();
    const friend = await signedInUser('Friend');
    await onLaptop(user.id);
    await onLaptop(friend.user.id, 'friend');
    const change = (body: object) => send('put', '/account/password', { username: 'owner', newPassword: NEW, ...body }, cookie);
    const phone = 'phone-session-token';
    await db.insert(schema.sessions).values({ tokenHash: createHash('sha256').update(phone).digest('hex'), userId: user.id, expiresAt: new Date(Date.now() + 3_600_000) });
    await change({ password: 'wrong' }).expect(403);
    await change({}).expect(401); // no password and no passkey
    await change({ password: OLD, newPassword: 'too short' }).expect(400);
    await change({ password: OLD, username: 'Friend' }).expect(409);
    await change({ password: OLD }).expect(204);
    await me(cookie).expect(200);
    await me(`lifeos_session=${phone}`).expect(401);
    await me(friend.cookie).expect(200);
    expect(JSON.stringify(await db.select().from(schema.passwordCredentials))).not.toContain(NEW);
  });
});

describe('joining with a password', () => {
  const join = (body: object) => send('post', '/auth/password/register', { username: 'sam', password: NEW, ...body });

  it('makes the owner on first run, then needs a key that works once', async () => {
    await join({ displayName: 'Ronnie', username: 'owner' }).expect(200);
    const r = await login('owner', NEW).expect(200);
    await join({}).expect(403);
    const { key } = (await send('post', '/auth/invites', {}, cookieOf(r).split(';')[0]).expect(201)).body;
    await join({ key, username: 'owner' }).expect(409); // and the key is not used up
    await join({ key, displayName: 'Sam' }).expect(200);
    expect(await db.select().from(schema.users)).toHaveLength(2);
  });

  it('a new account starts with the welcome, where the first recovery key needs no password', async () => {
    const cookie = cookieOf(await join({ displayName: 'Sam' }).expect(200)).split(';')[0]!;
    const app = async () => (await send('put', '/preferences', {}, cookie).expect(200)).body.app;
    expect(await app()).toEqual(NEW_ACCOUNT);
    const make = (body: object = {}) => send('post', '/account/recovery-key', body, cookie);
    await make().expect(201);
    await make().expect((r) => { if (r.status < 400) throw new Error('a second key needs the password'); });
    await db.delete(schema.authChallenges);
    await send('put', '/preferences', { app: { welcome: false } }, cookie).expect(200);
    await make().expect((r) => { if (r.status < 400) throw new Error('after the welcome a key needs the password'); });
    await make({ password: NEW }).expect(201);
  });

  it('a recovery key sets a new password for the same account, once', async () => {
    const { user, cookie } = await signedInUser();
    await onLaptop(user.id);
    const { key } = (await send('post', '/account/recovery-key', { password: OLD }, cookie).expect(201)).body;
    await join({ key, recover: true, username: 'owner' }).expect(200);
    await me(cookie).expect(401);
    await join({ key, recover: true, username: 'owner' }).expect(403);
    expect((await db.select().from(schema.passwordCredentials)).map((p) => p.userId)).toEqual([user.id]);
  });
});

describe('a reset link from the owner', () => {
  const get = (path: string, cookie: string) => request(t.app.getHttpServer()).get(`/api/v1${path}`).set('Cookie', cookie);
  const remove = (path: string, cookie: string) => request(t.app.getHttpServer()).delete(`/api/v1${path}`).set('Cookie', cookie).set('Origin', ORIGIN);
  const useKey = (key: string) => send('post', '/auth/password/register', { username: 'friend', password: NEW, key, recover: true });

  it('takes the owner’s password, works once, and tells the person', async () => {
    const owner = await signedInUser();
    const friend = await signedInUser('Friend');
    await onLaptop(owner.user.id);
    await onLaptop(friend.user.id, 'friend');
    const make = (body: object, cookie = owner.cookie, id = friend.user.id) => send('post', `/account/people/${id}/reset`, body, cookie);
    await make({ password: OLD }, friend.cookie, owner.user.id).expect(403);
    await make({ password: 'wrong' }).expect(403);
    await make({ password: OLD }, owner.cookie, owner.user.id).expect(404);
    expect((await get('/account/reset-notice', friend.cookie)).body).toEqual({ at: null });

    const first = (await make({ password: OLD }).expect(201)).body.key;
    const second = (await make({ password: OLD }).expect(201)).body.key;
    await useKey(first).expect(403); // replaced
    const cookie = cookieOf(await useKey(second).expect(200)).split(';')[0]!;
    await useKey(second).expect(403);
    await me(friend.cookie).expect(401);
    await me(cookie).expect(200).expect((r) => expect(r.body.id).toBe(friend.user.id));
    expect((await get('/account/reset-notice', cookie)).body.at).toEqual(expect.any(String));
    expect((await get('/account/reset-notice', owner.cookie)).body).toEqual({ at: null });
    await remove('/account/reset-notice', cookie).expect(204);
    expect((await get('/account/reset-notice', cookie)).body).toEqual({ at: null });
  });

  it('stops after a day', async () => {
    const owner = await signedInUser();
    const friend = await signedInUser('Friend');
    await onLaptop(owner.user.id);
    const { key } = (await send('post', `/account/people/${friend.user.id}/reset`, { password: OLD }, owner.cookie).expect(201)).body;
    await db.update(schema.authChallenges).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(schema.authChallenges.kind, 'reset'));
    await useKey(key).expect(403);
  });

  it('lists someone’s own devices and signs one out', async () => {
    const mine = await signedInUser();
    const other = await signedInUser('Friend');
    await onLaptop(mine.user.id);
    const phone = cookieOf(await login('owner', OLD).set('User-Agent', 'Mozilla/5.0 (iPhone) Version/18.0 Safari/604.1').expect(200)).split(';')[0]!;
    await send('post', '/mobile/pair-code', {}, mine.cookie).expect(200);
    const devices = (await get('/account/devices', mine.cookie).expect(200)).body;
    expect(devices).toHaveLength(2); // and not the pairing code
    const its = devices.find((d: { current: boolean }) => !d.current);
    expect(its.name).toBe('Safari on iPhone');
    await remove(`/account/devices/${its.id}`, other.cookie).expect(204); // not theirs, so nothing happens
    await me(phone).expect(200);
    await remove(`/account/devices/${its.id}`, mine.cookie).expect(204);
    await me(phone).expect(401);
    await me(mine.cookie).expect(200);
  });
});
