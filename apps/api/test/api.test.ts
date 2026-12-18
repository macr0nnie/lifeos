import 'reflect-metadata';
import { createHash, randomBytes } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createDb, schema } from '@lifeos/db';
// Compiled output: Vitest's compiler drops the decorator metadata Nest needs.
import { AppModule, configureApp, loadConfig } from '../dist/main';

const ORIGIN = 'http://localhost:3000';
const cfg = loadConfig({ DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://lifeos:lifeos@localhost:5432/lifeos_test', WEB_ORIGIN: ORIGIN, RP_ID: 'localhost' } as NodeJS.ProcessEnv);
const { db, pool } = createDb(cfg.DATABASE_URL);
let app: INestApplication;

/** Signs a user in the way a finished passkey login would: a session row and its cookie. */
async function signedInUser(name = 'Ronnie') {
  const [u] = await db.insert(schema.users).values({ displayName: name }).returning();
  const token = randomBytes(32).toString('base64url');
  await db.insert(schema.sessions).values({ tokenHash: createHash('sha256').update(token).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3_600_000) });
  return { user: u!, cookie: `lifeos_session=${token}` };
}

beforeAll(async () => {
  const mod = await Test.createTestingModule({ imports: [AppModule.create(cfg, db)] }).compile();
  app = configureApp(mod.createNestApplication());
  await app.init();
});
beforeEach(async () => {
  await db.execute(sql`truncate users, sessions, passkeys, auth_challenges, idempotency_keys cascade`);
});
afterAll(async () => {
  await app.close();
  await pool.end();
});

describe('health', () => {
  it('reports ok without signing in', async () => {
    await request(app.getHttpServer()).get('/api/v1/health').expect(200, { ok: true });
  });
});

describe('sessions', () => {
  it('refuses protected routes without a session, in the shared error shape', async () => {
    const r = await request(app.getHttpServer()).get('/api/v1/auth/me').expect(401);
    expect(r.body).toEqual({ error: { code: 'unauthorized', message: 'Sign in first' } });
  });

  it('returns the signed-in user, and logout ends the session', async () => {
    const { cookie } = await signedInUser();
    await request(app.getHttpServer()).get('/api/v1/auth/me').set('Cookie', cookie).expect(200).expect((r) => expect(r.body.displayName).toBe('Ronnie'));
    await request(app.getHttpServer()).post('/api/v1/auth/logout').set('Cookie', cookie).set('Origin', ORIGIN).expect(200);
    await request(app.getHttpServer()).get('/api/v1/auth/me').set('Cookie', cookie).expect(401);
  });

  it('ignores expired sessions', async () => {
    const [u] = await db.insert(schema.users).values({ displayName: 'Old' }).returning();
    const token = 'expired-token-value';
    await db.insert(schema.sessions).values({ tokenHash: createHash('sha256').update(token).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() - 1000) });
    await request(app.getHttpServer()).get('/api/v1/auth/me').set('Cookie', `lifeos_session=${token}`).expect(401);
  });
});

describe('CSRF origin check', () => {
  it('refuses writes without the web app origin', async () => {
    const { cookie } = await signedInUser();
    await request(app.getHttpServer()).patch('/api/v1/auth/me').set('Cookie', cookie).send({ displayName: 'X' }).expect(403);
    await request(app.getHttpServer()).patch('/api/v1/auth/me').set('Cookie', cookie).set('Origin', 'https://evil.example').send({ displayName: 'X' }).expect(403);
    await request(app.getHttpServer()).patch('/api/v1/auth/me').set('Cookie', cookie).set('Origin', ORIGIN).send({ displayName: 'X' }).expect(200);
  });
});

describe('passkey registration rules', () => {
  it('is open on first run and returns options with a challenge cookie', async () => {
    await request(app.getHttpServer()).get('/api/v1/auth/status').expect(200, { hasOwner: false, signedIn: false, user: null });
    const r = await request(app.getHttpServer()).post('/api/v1/auth/register/options').set('Origin', ORIGIN).send({ displayName: 'Ronnie' }).expect(200);
    expect(r.body.challenge).toEqual(expect.any(String));
    expect(r.body.rp.id).toBe('localhost');
    expect(String(r.headers['set-cookie'])).toContain('lifeos_challenge=');
  });

  it('is closed to strangers once LifeOS has an owner', async () => {
    await signedInUser();
    await request(app.getHttpServer()).post('/api/v1/auth/register/options').set('Origin', ORIGIN).send({}).expect(403);
  });

  it('lets the signed-in owner add another passkey', async () => {
    const { cookie } = await signedInUser();
    await request(app.getHttpServer()).post('/api/v1/auth/register/options').set('Cookie', cookie).set('Origin', ORIGIN).send({}).expect(200);
  });

  it('refuses a login verify without a live challenge', async () => {
    await request(app.getHttpServer()).post('/api/v1/auth/login/verify').set('Origin', ORIGIN).send({ response: { id: 'abc' } }).expect(401);
  });

  it('uses a challenge only once', async () => {
    const r = await request(app.getHttpServer()).post('/api/v1/auth/login/options').set('Origin', ORIGIN).expect(200);
    const challengeCookie = String(r.headers['set-cookie']).split(';')[0]!;
    const fake = { response: { id: 'unknown-credential', rawId: 'x', type: 'public-key', response: {} } };
    await request(app.getHttpServer()).post('/api/v1/auth/login/verify').set('Cookie', challengeCookie).set('Origin', ORIGIN).send(fake).expect(401);
    const again = await request(app.getHttpServer()).post('/api/v1/auth/login/verify').set('Cookie', challengeCookie).set('Origin', ORIGIN).send(fake).expect(401);
    expect(again.body.error.message).toMatch(/expired/);
  });
});

describe('validation and idempotency', () => {
  it('rejects invalid input with details', async () => {
    const { cookie } = await signedInUser();
    const r = await request(app.getHttpServer()).patch('/api/v1/auth/me').set('Cookie', cookie).set('Origin', ORIGIN).send({ displayName: '' }).expect(400);
    expect(r.body.error.code).toBe('bad_request');
    expect(r.body.error.details).toEqual(expect.any(Array));
  });

  it('runs a write once per idempotency key and replays the first answer', async () => {
    const { cookie } = await signedInUser();
    const send = (name: string) => request(app.getHttpServer()).patch('/api/v1/auth/me').set('Cookie', cookie).set('Origin', ORIGIN).set('Idempotency-Key', 'rename-0001').send({ displayName: name });
    const first = await send('First').expect(200);
    const second = await send('Second').expect(200);
    expect(second.headers['idempotent-replay']).toBe('true');
    expect(second.body).toEqual(first.body);
    await request(app.getHttpServer()).get('/api/v1/auth/me').set('Cookie', cookie).expect((r) => expect(r.body.displayName).toBe('First'));
  });
});
