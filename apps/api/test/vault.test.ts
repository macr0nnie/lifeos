import { mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../dist/main';
import { VaultController } from '../dist/vault/vault.controller';
import { ConnectionsService } from '../dist/main';
import { ORIGIN, signedInUser, useApp, VAULT } from './helpers';

const t = useApp();
const secret = join(dirname(VAULT), 'lifeos-secret.md');

beforeAll(async () => {
  await rm(VAULT, { recursive: true, force: true });
  await mkdir(join(VAULT, 'Games'), { recursive: true });
  await mkdir(join(VAULT, '.obsidian'));
  await writeFile(join(VAULT, 'Games', 'GDD.md'), '# Moss Hollow');
  await writeFile(join(VAULT, 'Ideas.md'), 'Lanterns');
  await writeFile(join(VAULT, 'map.png'), 'x');
  await writeFile(join(VAULT, '.obsidian', 'hidden.md'), 'x');
  await writeFile(secret, 'secret');
  await symlink(secret, join(VAULT, 'Escape.md'));
});
afterAll(async () => {
  await rm(VAULT, { recursive: true, force: true });
  await rm(secret, { force: true });
});

describe('Obsidian vault', () => {
  it('lists and reads notes', async () => {
    const { cookie } = await signedInUser();
    const get = (path: string) => request(t.app.getHttpServer()).get(`/api/v1${path}`).set('cookie', cookie);
    expect((await get('/vault').expect(200)).body).toEqual({ vault: 'lifeos-test-vault', notes: ['Games/GDD.md', 'Ideas.md'] });
    expect((await get('/vault/note?path=Games%2FGDD&vault=lifeos-test-vault').expect(200)).body).toMatchObject({ path: 'Games/GDD.md', body: '# Moss Hollow' });
    expect((await get('/vault/note?path=Ideas.md&vault=Other').expect(404)).body.error.message).toMatch(/another vault/);
  });

  it('refuses anything outside the vault, dot folders and other file types', async () => {
    const { cookie } = await signedInUser();
    for (const path of ['../lifeos-secret.md', 'Games/../../lifeos-secret.md', secret, '..\\lifeos-secret.md', '.obsidian/hidden.md', 'Escape.md', 'map.png', 'Gone.md', 'a\0.md']) {
      await request(t.app.getHttpServer()).get('/api/v1/vault/note').query({ path }).set('cookie', cookie).expect(404);
    }
    await request(t.app.getHttpServer()).get('/api/v1/vault/note').set('cookie', cookie).expect(400);
  });

  it('is only for the owner: another account sees no vault and can’t connect one', async () => {
    await signedInUser();
    const { cookie } = await signedInUser('Friend');
    const api = request(t.app.getHttpServer());
    expect((await api.get('/api/v1/vault').set('cookie', cookie).expect(200)).body).toEqual({ vault: null, notes: [] });
    await api.get('/api/v1/vault/note?path=Ideas.md').set('cookie', cookie).expect(404);
    for (const [service, body] of [['obsidian', { url: 'http://127.0.0.1:27123', apiKey: 'obsidian-key-0123456789', vault: 'Games' }], ['bookorbit', { url: 'http://192.168.1.1', apiKey: 'bok_0123456789' }]] as const) {
      await api.put(`/api/v1/connections/${service}`).set('cookie', cookie).set('origin', ORIGIN).send(body).expect(403);
    }
  });

  it('needs a session', async () => {
    await request(t.app.getHttpServer()).get('/api/v1/vault').expect(401);
    await request(t.app.getHttpServer()).get('/api/v1/vault/note?path=Ideas').expect(401);
  });

  it('says so when no vault is set, and names a Windows vault by its folder', async () => {
    const make = (env: object) => new VaultController(loadConfig({ DATABASE_URL: 'x', WEB_ORIGIN: 'http://localhost:3000', RP_ID: 'localhost', ...env } as NodeJS.ProcessEnv), { find: async () => null } as never);
    const user = { id: 'u', isOwner: true } as never;
    expect(await make({ VAULT_DIR: '/vault', OBSIDIAN_VAULT_PATH: '' }).list(user)).toEqual({ vault: null, notes: [] });
    expect((await make({ VAULT_DIR: VAULT, OBSIDIAN_VAULT_PATH: 'C:\\Users\\me\\My Vault' }).list(user)).vault).toBe('My Vault');
    await expect(make({ OBSIDIAN_VAULT_PATH: '/nope' }).list(user)).rejects.toThrow(/can’t be read/);
  });

  it('reads from Obsidian once it is connected, with GETs only, and says when Obsidian is closed', async () => {
    const { cookie } = await signedInUser();
    const get = (path: string) => request(t.app.getHttpServer()).get(`/api/v1${path}`).set('cookie', cookie);
    const calls: { url: string; init?: RequestInit }[] = [];
    let closed = false;
    const svc = t.app.get(ConnectionsService);
    const real = svc.fetcher;
    svc.fetcher = (async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      if (closed) throw new Error('refused');
      const path = decodeURIComponent(new URL(url).pathname);
      if (path === '/vault/') return Response.json({ files: ['Ideas.md', 'map.png', '.obsidian/', 'Moss & Hollow/'] });
      if (path === '/vault/Moss & Hollow/') return Response.json({ files: ['GDD.md', '.hidden.md'] });
      if (path === '/vault/Moss & Hollow/GDD.md') return new Response('# From Obsidian');
      return new Response('', { status: 404 });
    }) as typeof fetch;
    try {
      const saved = await request(t.app.getHttpServer()).put('/api/v1/connections/obsidian').set('cookie', cookie).set('origin', ORIGIN)
        .send({ url: 'http://host.docker.internal:27123/', apiKey: 'obsidian-key-0123456789', vault: 'Games' }).expect(200);
      expect(saved.body).toMatchObject({ provider: 'obsidian', status: 'connected' });
      expect(JSON.stringify(saved.body)).not.toContain('obsidian-key');
      expect((await get('/vault').expect(200)).body).toEqual({ vault: 'Games', notes: ['Ideas.md', 'Moss & Hollow/GDD.md'] });
      expect((await get('/vault/note?path=Moss%20%26%20Hollow%2FGDD&vault=Games').expect(200)).body.body).toBe('# From Obsidian');
      await get('/vault/note?path=Nope').expect(404);
      const before = calls.length;
      for (const path of ['../secret', '.obsidian/app', 'a//b']) await get(`/vault/note?path=${encodeURIComponent(path)}`).expect(404);
      expect(calls).toHaveLength(before);
      expect(calls.every((c) => !c.init?.method && c.url.startsWith('http://host.docker.internal:27123/vault/'))).toBe(true);
      closed = true;
      expect((await get('/vault').expect(502)).body.error.message).toMatch(/has to be open/);
    } finally {
      svc.fetcher = real;
    }
  });
});
