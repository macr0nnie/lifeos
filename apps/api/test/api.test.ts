import { createHash, randomBytes } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { schema } from '@lifeos/db';
import { BACKUP_STATUS, ORIGIN, db, signedInUser, useApp } from './helpers';

const t = useApp();

describe('health', () => {
  it('reports ok without signing in', async () => {
    await request(t.app.getHttpServer()).get('/api/v1/health').expect(200, { ok: true });
  });
});

describe('backup status', () => {
  const read = async (cookie: string) => (await request(t.app.getHttpServer()).get('/api/v1/health/backup').set('Cookie', cookie).expect(200)).body;
  const write = (text: string) => writeFile(join(BACKUP_STATUS, 'last.json'), text);
  const ago = (hours: number) => JSON.stringify({ at: new Date(Date.now() - hours * 3_600_000).toISOString(), copied: true });

  it('warns without a backup, with a damaged note, and from 2 days old, but only the owner', async () => {
    const { cookie } = await signedInUser();
    await rm(BACKUP_STATUS, { recursive: true, force: true });
    expect(await read(cookie)).toEqual({ on: true, days: null, copied: false, stale: true });
    await mkdir(BACKUP_STATUS);
    await write('{"at":');
    expect(await read(cookie)).toMatchObject({ days: null, stale: true });
    await write(ago(47));
    expect(await read(cookie)).toEqual({ on: true, days: 1, copied: true, stale: false });
    await write(ago(49));
    expect(await read(cookie)).toMatchObject({ days: 2, stale: true });
    await writeFile(join(BACKUP_STATUS, 'other.json'), '{"at":null}');
    expect((await read(cookie)).other).toEqual({ days: null, stale: true });
    await writeFile(join(BACKUP_STATUS, 'other.json'), ago(47));
    expect((await read(cookie)).other).toEqual({ days: 1, stale: false });
    expect(await read((await signedInUser('Friend')).cookie)).toMatchObject({ on: false, stale: false });
  });

  it('is private', async () => {
    await request(t.app.getHttpServer()).get('/api/v1/health/backup').expect(401);
  });
});

describe('sessions', () => {
  it('refuses protected routes without a session, in the shared error shape', async () => {
    const r = await request(t.app.getHttpServer()).get('/api/v1/auth/me').expect(401);
    expect(r.body).toEqual({ error: { code: 'unauthorized', message: 'Sign in first' } });
  });

  it('returns the signed-in user, and logout ends the session', async () => {
    const { cookie } = await signedInUser();
    await request(t.app.getHttpServer()).get('/api/v1/auth/me').set('Cookie', cookie).expect(200).expect((r) => expect(r.body.displayName).toBe('Ronnie'));
    await request(t.app.getHttpServer()).post('/api/v1/auth/logout').set('Cookie', cookie).set('Origin', ORIGIN).expect(200);
    await request(t.app.getHttpServer()).get('/api/v1/auth/me').set('Cookie', cookie).expect(401);
  });

  it('signs every device out of one account, and no one else', async () => {
    const { user, cookie } = await signedInUser();
    const phone = 'phone-session-token';
    await db.insert(schema.sessions).values({ tokenHash: createHash('sha256').update(phone).digest('hex'), userId: user.id, expiresAt: new Date(Date.now() + 3_600_000) });
    const other = await signedInUser('Other');
    await request(t.app.getHttpServer()).post('/api/v1/auth/logout-all').set('Cookie', cookie).set('Origin', ORIGIN).expect(200);
    await request(t.app.getHttpServer()).get('/api/v1/auth/me').set('Cookie', cookie).expect(401);
    await request(t.app.getHttpServer()).get('/api/v1/auth/me').set('Cookie', `lifeos_session=${phone}`).expect(401);
    await request(t.app.getHttpServer()).get('/api/v1/auth/me').set('Cookie', other.cookie).expect(200);
  });

  it('does not hold page loads to the tight passkey rate limit', async () => {
    const { cookie } = await signedInUser();
    for (let i = 0; i < 25; i++) await request(t.app.getHttpServer()).get('/api/v1/auth/me').set('Cookie', cookie).expect(200);
  });

  it('ignores expired sessions', async () => {
    const [u] = await db.insert(schema.users).values({ displayName: 'Old' }).returning();
    const token = 'expired-token-value';
    await db.insert(schema.sessions).values({ tokenHash: createHash('sha256').update(token).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() - 1000) });
    await request(t.app.getHttpServer()).get('/api/v1/auth/me').set('Cookie', `lifeos_session=${token}`).expect(401);
  });
});

describe('CSRF origin check', () => {
  it('refuses writes without the web app origin', async () => {
    const { cookie } = await signedInUser();
    await request(t.app.getHttpServer()).patch('/api/v1/auth/me').set('Cookie', cookie).send({ displayName: 'X' }).expect(403);
    await request(t.app.getHttpServer()).patch('/api/v1/auth/me').set('Cookie', cookie).set('Origin', 'https://evil.example').send({ displayName: 'X' }).expect(403);
    await request(t.app.getHttpServer()).patch('/api/v1/auth/me').set('Cookie', cookie).set('Origin', ORIGIN).send({ displayName: 'X' }).expect(200);
  });
});

describe('passkey registration rules', () => {
  it('is open on first run and returns options with a challenge cookie', async () => {
    await request(t.app.getHttpServer()).get('/api/v1/auth/status').expect(200, { hasOwner: false, signedIn: false, user: null });
    const r = await request(t.app.getHttpServer()).post('/api/v1/auth/register/options').set('Origin', ORIGIN).send({ displayName: 'Ronnie' }).expect(200);
    expect(r.body.challenge).toEqual(expect.any(String));
    expect(r.body.rp.id).toBe('localhost');
    expect(String(r.headers['set-cookie'])).toContain('lifeos_challenge=');
  });

  it('is closed to strangers once LifeOS has a passkey', async () => {
    const { user } = await signedInUser();
    await db.insert(schema.passkeys).values({ id: 'pk', userId: user.id, publicKey: Buffer.from('key'), counter: 0, transports: [], deviceType: 'singleDevice', backedUp: false, name: 'Passkey' });
    await request(t.app.getHttpServer()).post('/api/v1/auth/register/options').set('Origin', ORIGIN).send({}).expect(403);
  });

  it('opens to someone with an invite key, until it is withdrawn or expires', async () => {
    const { user, cookie } = await signedInUser();
    await db.insert(schema.passkeys).values({ id: 'pk', userId: user.id, publicKey: Buffer.from('key'), counter: 0, transports: [], deviceType: 'singleDevice', backedUp: false, name: 'Passkey' });
    const api = request(t.app.getHttpServer());
    const join = (key: string) => api.post('/api/v1/auth/register/options').set('Origin', ORIGIN).send({ key });
    const make = async () => (await api.post('/api/v1/auth/invites').set('Cookie', cookie).set('Origin', ORIGIN).expect(201)).body;

    const invite = await make();
    expect(JSON.stringify(await db.select().from(schema.authChallenges))).not.toContain(invite.key.replaceAll('-', ''));
    await join(invite.key.toLowerCase().replaceAll('-', ' ')).expect(200);
    await join('AAAAA-AAAAA-AAAAA-AAAAA').expect(403);
    await join('short').expect(400);
    expect((await api.get('/api/v1/auth/invites').set('Cookie', cookie).expect(200)).body).toEqual([{ id: invite.id, expiresAt: invite.expiresAt }]);
    await api.delete(`/api/v1/auth/invites/${invite.id}`).set('Cookie', cookie).set('Origin', ORIGIN).expect(204);
    await join(invite.key).expect(403);

    const old = await make();
    await db.update(schema.authChallenges).set({ expiresAt: new Date(0) }).where(eq(schema.authChallenges.id, old.id));
    await join(old.key).expect(403);
  });

  it('lets only the owner invite people', async () => {
    await signedInUser();
    const { cookie } = await signedInUser('Friend');
    const api = request(t.app.getHttpServer());
    await api.get('/api/v1/auth/invites').set('Cookie', cookie).expect(403);
    await api.post('/api/v1/auth/invites').set('Cookie', cookie).set('Origin', ORIGIN).expect(403);
    await api.delete(`/api/v1/auth/invites/${crypto.randomUUID()}`).set('Cookie', cookie).set('Origin', ORIGIN).expect(403);
  });

  it('lets the signed-in owner add another passkey', async () => {
    const { cookie } = await signedInUser();
    await request(t.app.getHttpServer()).post('/api/v1/auth/register/options').set('Cookie', cookie).set('Origin', ORIGIN).send({}).expect(200);
  });

  it('refuses a login verify without a live challenge', async () => {
    await request(t.app.getHttpServer()).post('/api/v1/auth/login/verify').set('Origin', ORIGIN).send({ response: { id: 'abc' } }).expect(401);
  });

  it('uses a challenge only once', async () => {
    const r = await request(t.app.getHttpServer()).post('/api/v1/auth/login/options').set('Origin', ORIGIN).expect(200);
    const challengeCookie = String(r.headers['set-cookie']).split(';')[0]!;
    const fake = { response: { id: 'unknown-credential', rawId: 'x', type: 'public-key', response: {} } };
    await request(t.app.getHttpServer()).post('/api/v1/auth/login/verify').set('Cookie', challengeCookie).set('Origin', ORIGIN).send(fake).expect(401);
    const again = await request(t.app.getHttpServer()).post('/api/v1/auth/login/verify').set('Cookie', challengeCookie).set('Origin', ORIGIN).send(fake).expect(401);
    expect(again.body.error.message).toMatch(/expired/);
  });
});

describe('validation and idempotency', () => {
  it('rejects invalid input with details', async () => {
    const { cookie } = await signedInUser();
    const r = await request(t.app.getHttpServer()).patch('/api/v1/auth/me').set('Cookie', cookie).set('Origin', ORIGIN).send({ displayName: '' }).expect(400);
    expect(r.body.error.code).toBe('bad_request');
    expect(r.body.error.details).toEqual(expect.any(Array));
  });

  it('runs a write once per idempotency key and replays the first answer', async () => {
    const { cookie } = await signedInUser();
    const send = (name: string) => request(t.app.getHttpServer()).patch('/api/v1/auth/me').set('Cookie', cookie).set('Origin', ORIGIN).set('Idempotency-Key', 'rename-0001').send({ displayName: name });
    const first = await send('First').expect(200);
    const second = await send('Second').expect(200);
    expect(second.headers['idempotent-replay']).toBe('true');
    expect(second.body).toEqual(first.body);
    await request(t.app.getHttpServer()).get('/api/v1/auth/me').set('Cookie', cookie).expect((r) => expect(r.body.displayName).toBe('First'));
  });
});
