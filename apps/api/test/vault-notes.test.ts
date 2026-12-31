import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { ORIGIN, signedInUser, useApp, VAULT } from './helpers';

const t = useApp();
const all = '/vault/notes';

async function setup(name?: string) {
  const { cookie } = await signedInUser(name);
  const http = () => request(t.app.getHttpServer());
  const send = (method: 'post' | 'put' | 'patch' | 'delete', path: string, body?: object) => http()[method](`/api/v1${path}`).set('cookie', cookie).set('origin', ORIGIN).send(body);
  const get = (path: string, query = {}) => http().get(`/api/v1${path}`).query(query).set('cookie', cookie);
  return { send, get };
}

beforeEach(async () => {
  await rm(VAULT, { recursive: true, force: true });
  for (const dir of ['.obsidian', 'Games', 'Files']) await mkdir(join(VAULT, dir), { recursive: true });
  await writeFile(join(VAULT, 'Games', 'GDD.md'), '# Moss Hollow\n\nSee [[Ideas|the ideas]] and ![[map.png]]. Cosy **lanterns** everywhere.');
  await writeFile(join(VAULT, 'Ideas.md'), 'Frogs, `[[GDD]]`');
  await writeFile(join(VAULT, 'Files', 'map.png'), Buffer.from('89504e470d0a1a0a', 'hex'));
  await writeFile(join(VAULT, '.obsidian', 'hidden.md'), 'lanterns');
});

describe('all notes in the vault', () => {
  it('lists, writes, moves and deletes notes anywhere in it, and nowhere else', async () => {
    const me = await setup();
    const tree = (await me.get(all).expect(200)).body;
    expect(tree).toMatchObject({ root: 'lifeos-test-vault', writable: true, folder: null, folders: ['Files', 'Games'] });
    expect(tree.files.map((f: { path: string }) => f.path)).toEqual(['Files/map.png', 'Games/GDD.md', 'Ideas.md']);
    await me.send('post', `${all}/folders`, { path: 'New' }).expect(204);
    await me.send('post', `${all}/move`, { from: 'Ideas.md', to: 'New/Ideas.md' }).expect(204);
    await me.send('delete', `${all}?path=New`).expect(204);
    expect(await readFile(join(VAULT, '.trash', 'New', 'Ideas.md'), 'utf8')).toContain('Frogs');
    await symlink(tmpdir(), join(VAULT, 'Out'));
    for (const path of ['../x.md', '.obsidian/hidden.md', 'Out/x.md']) {
      expect([400, 404]).toContain((await me.get(`${all}/file`, { path })).status);
      expect([400, 404]).toContain((await me.send('put', `${all}/file`, { path, body: 'x', version: null })).status);
    }
    await request(t.app.getHttpServer()).get(`/api/v1${all}`).expect(401);
  });

  it('is only for the owner: another account can’t see or change anything, not even through a project of its own', async () => {
    await setup();
    const friend = await setup('Friend');
    const id = randomUUID();
    await friend.send('post', '/projects', { id, name: 'Mine', color: 'blue' }).expect(201);
    await friend.send('patch', `/projects/${id}`, { notesFolder: 'Games' }).expect(200);
    for (const [at, note] of [[all, 'Games/GDD.md'], [`/projects/${id}/notes`, 'GDD.md']] as const) {
      expect((await friend.get(at).expect(200)).body).toMatchObject({ root: null, writable: false, folders: [], files: [] });
      await friend.get(`${at}/file`, { path: note }).expect(400);
      await friend.get(`${at}/raw`, { path: note }).expect(400);
      await friend.get(`${at}/search`, { q: 'lanterns' }).expect(400);
      await friend.send('put', `${at}/file`, { path: 'New.md', body: 'x', version: null }).expect(400);
      await friend.send('post', `${at}/folders`, { path: 'New' }).expect(400);
      await friend.send('post', `${at}/files?path=New.md`).attach('file', Buffer.from('hi'), 'New.md').expect(400);
      await friend.send('post', `${at}/move`, { from: note, to: 'Moved.md' }).expect(400);
      await friend.send('delete', `${at}?path=${note}`).expect(400);
    }
    for (const [path, query] of [['find', { from: 'Ideas.md', file: 'GDD' }], ['linked', { path: 'Ideas.md' }], ['picture', { from: 'Games/GDD.md', file: 'map.png' }]] as const) await friend.get(`${all}/${path}`, query).expect(400);
    expect(await readFile(join(VAULT, 'Games', 'GDD.md'), 'utf8')).toContain('Moss Hollow');
    expect((await readdir(VAULT)).sort()).toEqual(['.obsidian', 'Files', 'Games', 'Ideas.md']);
  });

  it('says how the newest notes begin, and never shows an unreadable vault as an empty one', async () => {
    const me = await setup();
    await writeFile(join(VAULT, 'Plan.md'), '# Plan\n\nThree rooms');
    const starts = (await me.get(`${all}/starts`).expect(200)).body;
    expect(starts.find((s: { path: string }) => s.path === 'Plan.md').around).toBe('Three rooms');
    expect(starts.find((s: { path: string }) => s.path === 'Games/GDD.md').around).toMatch(/^Moss Hollow See the ideas/);
    await rm(VAULT, { recursive: true });
    await me.get(all).expect(400);
  });

  it('searches titles and text, and shows the words around a match without markup', async () => {
    const me = await setup();
    expect((await me.get(`${all}/search`, { q: 'cosy lanterns' }).expect(200)).body).toEqual([{ path: 'Games/GDD.md', around: 'Moss Hollow See the ideas and map.png. Cosy lanterns everywhere.' }]);
    expect((await me.get(`${all}/search`, { q: 'gdd' }).expect(200)).body).toEqual([{ path: 'Games/GDD.md', around: '' }, { path: 'Ideas.md', around: 'Frogs, GDD' }]);
    await writeFile(join(VAULT, 'Games', 'GDD.md'), 'Nothing');
    expect((await me.get(`${all}/search`, { q: 'lanterns' }).expect(200)).body).toEqual([]);
    await me.get(`${all}/search`).expect(400);
  });

  it('follows links and pictures, and lists the notes that link to one', async () => {
    const me = await setup();
    const from = 'Games/GDD.md';
    expect((await me.get(`${all}/find`, { from, file: 'Ideas' }).expect(200)).body).toEqual({ path: 'Ideas.md' });
    expect((await me.get(`${all}/find`, { from, file: 'Nope' }).expect(404)).body.error.message).toContain('“Nope”');
    expect((await me.get(`${all}/linked`, { path: 'Ideas.md' }).expect(200)).body).toEqual([from]);
    expect((await me.get(`${all}/linked`, { path: from }).expect(200)).body).toEqual([]);
    expect((await me.get(`${all}/picture`, { from, file: 'map.png' }).expect(200)).headers['content-type']).toBe('image/png');
    await me.get(`${all}/picture`, { from, file: 'Ideas' }).expect(400);
    await me.get(`${all}/picture`, { from, file: '../../map.svg' }).expect(404);
  });

  it('shares earlier versions with the project whose folder a note is in, and keeps table rows and the folder right after a move', async () => {
    const me = await setup();
    const id = randomUUID(), table = randomUUID(), row = randomUUID();
    await me.send('post', '/projects', { id, name: 'Moss', color: 'blue' }).expect(201);
    await me.send('patch', `/projects/${id}`, { notesFolder: 'Games' }).expect(200);
    await me.send('post', '/project-tables', { id: table, projectId: id, name: 'T', columns: [{ id: 'n', name: 'Name', type: 'text' }] }).expect(201);
    await me.send('post', `/project-tables/${table}/rows`, { id: row, cells: {}, sortOrder: 1 }).expect(201);
    await me.send('patch', `/table-rows/${row}`, { notePath: 'GDD.md' }).expect(200);
    const project = async () => (await me.get('/projects/all').expect(200)).body;
    const past = async (url: string, path: string) => (await me.get(`${url}/versions`, { path }).expect(200)).body.length;

    const { version } = (await me.get(`${all}/file`, { path: 'Games/GDD.md' }).expect(200)).body;
    await me.send('put', `${all}/file`, { path: 'Games/GDD.md', body: 'two', version }).expect(200);
    expect(await past(`/projects/${id}/notes`, 'GDD.md')).toBe(1);

    await me.send('post', `${all}/move`, { from: 'Games', to: 'Play' }).expect(204);
    expect((await project()).projects.find((p: { id: string }) => p.id === id).notesFolder).toBe('Play');
    expect((await project()).rows[0].notePath).toBe('GDD.md');
    expect(await past(all, 'Play/GDD.md')).toBe(1);

    await me.send('post', `${all}/move`, { from: 'Play/GDD.md', to: 'GDD.md' }).expect(204);
    expect((await project()).rows[0].notePath).toBeNull();
    expect(await past(all, 'GDD.md')).toBe(1);
  });
});
