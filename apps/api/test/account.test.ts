import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { getTableColumns, getTableName, is } from 'drizzle-orm';
import { PgTable } from 'drizzle-orm/pg-core';
import { describe, expect, it, vi } from 'vitest';
import { schema } from '@lifeos/db';
import { NOT_EXPORTED, accountData } from '../dist/account/export';
import { sheets } from '../dist/account/spreadsheet';
import type { AuthService } from '../src/auth/auth.service';
import { ORIGIN, db, signedInUser, useApp } from './helpers';

const t = useApp();
// The app was loaded with require, and only that copy of the class finds the service in it.
const auth = () => t.app.get<AuthService>(createRequire(import.meta.url)('../dist/auth/auth.service').AuthService);
const api = () => request(t.app.getHttpServer());
const response = { response: { id: 'x' } };
// The browser tests use real passkeys; here the check answers with whoever's passkey was shown.
const showsPasskeyOf = (userId: string) => vi.spyOn(auth(), 'verifyLogin').mockResolvedValueOnce(userId);
const addPasskey = (userId: string) => db.insert(schema.passkeys).values({ id: `pk-${userId}`, userId, publicKey: Buffer.from('key'), counter: 0, transports: [], deviceType: 'singleDevice', backedUp: false, name: 'Passkey' });
const recover = (key: string) => api().post('/api/v1/auth/register/options').set('Origin', ORIGIN).send({ key, recover: true });

describe('stopping an account', () => {
  it('shuts out one person until it is turned back on, and keeps their data', async () => {
    const owner = await signedInUser();
    const friend = await signedInUser('Friend');
    const stop = (stopped: boolean) => api().put(`/api/v1/account/people/${friend.user.id}`).set('Cookie', owner.cookie).set('Origin', ORIGIN).send({ stopped }).expect(204);
    await stop(true);
    await api().get('/api/v1/auth/me').set('Cookie', friend.cookie).expect(401);
    await api().get('/api/v1/auth/me').set('Cookie', owner.cookie).expect(200);
    const people = async () => (await api().get('/api/v1/account/people').set('Cookie', owner.cookie).expect(200)).body;
    expect(await people()).toMatchObject([{ id: friend.user.id, stopped: true }]);
    await stop(false);
    expect(await people()).toMatchObject([{ id: friend.user.id, stopped: false }]);
  });

  it('is for the owner only, and never on themselves', async () => {
    const owner = await signedInUser();
    const friend = await signedInUser('Friend');
    await api().get('/api/v1/account/people').set('Cookie', friend.cookie).expect(403);
    await api().put(`/api/v1/account/people/${owner.user.id}`).set('Cookie', friend.cookie).set('Origin', ORIGIN).send({ stopped: true }).expect(403);
    await api().put(`/api/v1/account/people/${owner.user.id}`).set('Cookie', owner.cookie).set('Origin', ORIGIN).send({ stopped: true }).expect(404);
  });
});

describe('recovery key', () => {
  const make = async (u: { user: { id: string }; cookie: string }) => {
    showsPasskeyOf(u.user.id);
    return (await api().post('/api/v1/account/recovery-key').set('Cookie', u.cookie).set('Origin', ORIGIN).send(response).expect(201)).body.key as string;
  };

  it('opens registration for that person; a newer one replaces it, and a stopped account stays shut', async () => {
    const owner = await signedInUser();
    const friend = await signedInUser('Friend');
    await addPasskey(owner.user.id);
    const first = await make(friend);
    expect(JSON.stringify(await db.select().from(schema.authChallenges))).not.toContain(first.replaceAll('-', ''));
    expect((await recover(first).expect(200)).body.user.name).toBe('Friend');
    await api().post('/api/v1/auth/register/options').set('Origin', ORIGIN).send({ key: first }).expect(403); // not an invite
    const second = await make(friend);
    await recover(first).expect(403);
    await recover(second).expect(200);
    await api().put(`/api/v1/account/people/${friend.user.id}`).set('Cookie', owner.cookie).set('Origin', ORIGIN).send({ stopped: true }).expect(204);
    expect((await recover(second).expect(403)).body.error.message).toMatch(/stopped/);
  });

  it('needs a passkey of the same account', async () => {
    const owner = await signedInUser();
    const friend = await signedInUser('Friend');
    await api().post('/api/v1/account/recovery-key').set('Cookie', friend.cookie).set('Origin', ORIGIN).send(response).expect(401);
    showsPasskeyOf(owner.user.id);
    await api().post('/api/v1/account/recovery-key').set('Cookie', friend.cookie).set('Origin', ORIGIN).send(response).expect(403);
  });
});

describe('download and delete', () => {
  const upload = async (cookie: string) => {
    const id = crypto.randomUUID();
    await api().post('/api/v1/projects').set('Cookie', cookie).set('Origin', ORIGIN).send({ id, name: 'Garden', color: 'green' }).expect(201);
    await api().post(`/api/v1/projects/${id}/files`).set('Cookie', cookie).set('Origin', ORIGIN).attach('file', Buffer.from('seeds: 12'), 'plänt: list.txt').expect(201);
  };

  it('puts every table with personal data in the download, and no secrets', async () => {
    const { user } = await signedInUser();
    await db.insert(schema.connections).values({ userId: user.id, provider: 'tmdb', secret: 'sealed-secret' });
    const data = await accountData(db, user.id);
    const missing = Object.values(schema).filter((x) => is(x, PgTable)).filter((x) => !NOT_EXPORTED.includes(x) && !(getTableName(x) in data)).map((x) => getTableName(x));
    expect(missing).toEqual([]);
    expect(NOT_EXPORTED.filter((x) => 'secret' in getTableColumns(x))).toEqual([]);
    expect(data.connections).toHaveLength(1);
    expect(JSON.stringify(data)).not.toContain('sealed-secret');
  });

  it('downloads a zip that other programs can open, with only their own things', async () => {
    const owner = await signedInUser();
    const friend = await signedInUser('Friend');
    await upload(friend.cookie);
    await api().post('/api/v1/projects').set('Cookie', owner.cookie).set('Origin', ORIGIN).send({ id: crypto.randomUUID(), name: 'Secret plan', color: 'green' }).expect(201);
    const zip = (await api().get('/api/v1/account/export').set('Cookie', friend.cookie).buffer().parse((res, done) => {
      const parts: Buffer[] = [];
      res.on('data', (d: Buffer) => parts.push(d)).on('end', () => done(null, Buffer.concat(parts)));
    }).expect(200)).body as Buffer;
    const file = join(await mkdtemp(join(tmpdir(), 'lifeos-zip-')), 'data.zip');
    await writeFile(file, zip);
    const [names, data, text] = JSON.parse(execFileSync('python3', ['-Ic', 'import sys,json,zipfile\nz=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None\nn=z.namelist(); print(json.dumps([n,z.read(n[1]).decode(),z.read(n[2]).decode()]))', file], { encoding: 'utf8' }));
    expect(names).toEqual(['LifeOS.xlsx', 'data.json', expect.stringMatching(/^files\/.*-plänt_ list\.txt$/)]);
    expect(text).toBe('seeds: 12');
    expect(JSON.parse(data).projects).toMatchObject([{ name: 'Garden' }]);
    expect(data).not.toContain('Secret plan');
  });

  it('shows names, amounts and dates in the spreadsheet, without ids or deleted things', async () => {
    const { user } = await signedInUser();
    const own = { userId: user.id };
    const [food, gone] = [crypto.randomUUID(), crypto.randomUUID()];
    await db.insert(schema.envelopes).values([{ ...own, id: food, name: 'Food', limitCents: 40_000 }, { ...own, id: gone, name: 'Old', limitCents: 1, deletedAt: new Date() }]);
    await db.insert(schema.transactions).values({ ...own, id: crypto.randomUUID(), date: '2026-12-01', payee: '=1+1 & <Shop>', amountCents: 1_250, envelopeId: food, account: 'Card', source: 'manual' });
    const all = sheets(await accountData(db, user.id));
    expect(all.map((x) => x.name)).toEqual(['Transactions', 'Budgets']);
    expect(all[0]!.columns.map((c) => c.heading)).toEqual(['Date', 'Payee', 'Spent (money in is minus)', 'Envelope', 'Account', 'Source', 'Created at (UTC)']);
    expect(all[0]!.rows[0]!.slice(0, 6)).toEqual(['2026-12-01', '=1+1 & <Shop>', 12.5, 'Food', 'Card', 'manual']);
    expect(all[1]!.rows).toHaveLength(1);
  });

  it('deletes one person and their files, after their passkey, and never the owner', async () => {
    const owner = await signedInUser();
    const friend = await signedInUser('Friend');
    await upload(friend.cookie);
    const [stored] = await db.select().from(schema.attachments);
    const path = join(tmpdir(), 'lifeos-test-uploads', stored!.storagePath);
    expect(existsSync(path)).toBe(true);
    const remove = (cookie: string) => api().delete('/api/v1/account').set('Cookie', cookie).set('Origin', ORIGIN).send(response);
    await remove(friend.cookie).expect(401);
    showsPasskeyOf(friend.user.id);
    await remove(friend.cookie).expect(204);
    expect(existsSync(path)).toBe(false);
    expect(await db.select({ id: schema.users.id }).from(schema.users)).toEqual([{ id: owner.user.id }]);
    expect(await db.select().from(schema.projects)).toEqual([]);
    await remove(owner.cookie).expect(400);
  });
});
