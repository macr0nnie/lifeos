import { mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../dist/main';
import { VaultController } from '../dist/vault/vault.controller';
import { signedInUser, useApp, VAULT } from './helpers';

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

  it('needs a session', async () => {
    await request(t.app.getHttpServer()).get('/api/v1/vault').expect(401);
    await request(t.app.getHttpServer()).get('/api/v1/vault/note?path=Ideas').expect(401);
  });

  it('says so when no vault is set, and names a Windows vault by its folder', async () => {
    const make = (env: object) => new VaultController(loadConfig({ DATABASE_URL: 'x', WEB_ORIGIN: 'http://localhost:3000', RP_ID: 'localhost', ...env } as NodeJS.ProcessEnv));
    expect(await make({ VAULT_DIR: '/vault', OBSIDIAN_VAULT_PATH: '' }).list()).toEqual({ vault: null, notes: [] });
    expect((await make({ VAULT_DIR: VAULT, OBSIDIAN_VAULT_PATH: 'C:\\Users\\me\\My Vault' }).list()).vault).toBe('My Vault');
    await expect(make({ OBSIDIAN_VAULT_PATH: '/nope' }).list()).rejects.toThrow(/can’t be read/);
  });
});
