import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { loadConfig } from '../dist/main';
import { useApp, signedInUser } from './helpers';

const KEY = 'ABCDEFGHJKLMNPQRSTUV';
const origin = 'https://lifeos.example.test';
const t = useApp({ DEPLOYMENT_MODE: 'hosted', WEB_ORIGIN: origin, RP_ID: 'lifeos.example.test', SETUP_KEY: KEY });
const cfg = { DATABASE_URL: 'postgres://test:test@localhost/test', WEB_ORIGIN: origin, RP_ID: 'lifeos.example.test' };

it('opts in explicitly and fails closed for unsafe hosted setup', () => {
  expect(loadConfig({ ...cfg, OBSIDIAN_VAULT_PATH: './vault' })).toMatchObject({ DEPLOYMENT_MODE: 'self-hosted', MANAGED_CONNECTIONS: 'off', OBSIDIAN_VAULT_PATH: './vault' });
  expect(() => loadConfig({ ...cfg, DEPLOYMENT_MODE: 'hosted' })).toThrow();
  expect(() => loadConfig({ ...cfg, WEB_ORIGIN: 'http://localhost:3000', DEPLOYMENT_MODE: 'hosted', SETUP_KEY: KEY })).toThrow();
  expect(loadConfig({ ...cfg, DEPLOYMENT_MODE: 'hosted', SETUP_KEY: KEY, MANAGED_CONNECTIONS: 'off', OBSIDIAN_VAULT_PATH: './vault', VAULT_DIR: './mount', PROJECT_FILES_PATH: './files', PROJECT_FILES_DIR: './project-mount' })).toMatchObject({
    DEPLOYMENT_MODE: 'hosted', MANAGED_CONNECTIONS: 'on', OBSIDIAN_VAULT_PATH: '', VAULT_DIR: '', PROJECT_FILES_PATH: '', PROJECT_FILES_DIR: '', secureCookies: true,
  });
});

it('only one simultaneous signup can consume the bootstrap key', async () => {
  const register = (n: string) => request(t.app.getHttpServer()).post('/api/v1/auth/password/register').set('Origin', origin).send({ displayName: n, username: n, password: 'test password long enough', key: KEY });
  const responses = await Promise.all([register('alice'), register('bob')]);
  expect(responses.map(r => r.status).sort()).toEqual([200, 403]);
  await register('charlie').expect(403);
});

it('keeps user data private and hosted machine paths inaccessible even for the administrator', async () => {
  const owner = await signedInUser('owner');
  const member = await signedInUser('member');
  const http = request(t.app.getHttpServer());
  const projectId = randomUUID();
  await http.post('/api/v1/projects').set('Origin', origin).set('Cookie', owner.cookie).send({ id: projectId, name: 'Private record', color: 'blue' }).expect(201);
  expect((await http.get('/api/v1/connections').set('Cookie', member.cookie).expect(200)).body).toMatchObject({ managedConnections: true, disabledProviders: ['obsidian', 'bookorbit', 'googlehealth'] });
  const own = await http.get('/api/v1/projects').set('Cookie', owner.cookie).expect(200);
  expect(own.body.projects).toHaveLength(1);
  expect((await http.get('/api/v1/projects').set('Cookie', member.cookie).expect(200)).body.projects).toEqual([]);
  await http.get('/api/v1/projects/' + projectId + '/folder').set('Cookie', member.cookie).expect(404);
  expect((await http.get('/api/v1/projects/' + projectId + '/folder').set('Cookie', owner.cookie).expect(200)).body).toEqual({ root: null, folder: null, files: [], hidden: 0 });
  expect((await http.get('/api/v1/vault').set('Cookie', owner.cookie).expect(200)).body).toEqual({ vault: null, notes: [] });
});
