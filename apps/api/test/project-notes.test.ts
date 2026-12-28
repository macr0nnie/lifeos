import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { ORIGIN, signedInUser, useApp, VAULT } from './helpers';

const t = useApp();
const DIR = join(VAULT, 'Projects', 'Jobs');

async function setup(folder: string | null = 'Projects/Jobs') {
  const { cookie } = await signedInUser();
  const http = () => request(t.app.getHttpServer());
  const send = (method: 'post' | 'put' | 'patch' | 'delete', path: string, body?: object) => http()[method](`/api/v1${path}`).set('cookie', cookie).set('origin', ORIGIN).send(body);
  const get = (path: string) => http().get(`/api/v1${path}`).set('cookie', cookie);
  const id = randomUUID();
  await send('post', '/projects', { id, name: 'Jobs', color: 'blue' }).expect(201);
  if (folder) await send('patch', `/projects/${id}`, { notesFolder: folder }).expect(200);
  return { id, send, get, cookie, notes: `/projects/${id}/notes` };
}

beforeEach(async () => {
  await rm(VAULT, { recursive: true, force: true });
  await mkdir(join(VAULT, '.obsidian'), { recursive: true });
  await mkdir(join(VAULT, 'Diary'));
  await writeFile(join(VAULT, 'Diary', 'Private.md'), 'secret');
});

describe('project notes in the vault', () => {
  it('asks for a folder first, then makes notes and folders in it', async () => {
    const me = await setup(null);
    expect((await me.get(me.notes).expect(200)).body).toMatchObject({ folder: null, writable: true, folders: ['Diary'], files: [] });
    await me.send('put', `${me.notes}/file`, { path: 'A.md', body: 'x', version: null }).expect(400);
    for (const bad of ['../out', '/etc', '.obsidian', 'a/../b', 'a:b', 'a/', '']) await me.send('patch', `/projects/${me.id}`, { notesFolder: bad }).expect(400);
    await me.send('patch', `/projects/${me.id}`, { notesFolder: 'Projects/Jobs' }).expect(200);
    await me.send('post', `${me.notes}/folders`, { path: 'Acme' }).expect(204);
    await me.send('post', `${me.notes}/folders`, { path: 'Acme' }).expect(409);
    await me.send('put', `${me.notes}/file`, { path: 'Acme/Prep.md', body: '# Prep', version: null }).expect(200);
    await me.send('put', `${me.notes}/file`, { path: 'Acme/Prep.md', body: 'again', version: null }).expect(409);
    expect(await readFile(join(DIR, 'Acme', 'Prep.md'), 'utf8')).toBe('# Prep');
    expect((await me.get(me.notes).expect(200)).body).toMatchObject({ folder: 'Projects/Jobs', folders: ['Acme'], files: [{ path: 'Acme/Prep.md' }] });
  });

  it('never saves over a note that changed somewhere else, and keeps the text from before an edit', async () => {
    const me = await setup();
    const first = (await me.send('put', `${me.notes}/file`, { path: 'A.md', body: 'one', version: null }).expect(200)).body;
    const second = (await me.send('put', `${me.notes}/file`, { path: 'A.md', body: 'two', version: first.version }).expect(200)).body;
    await writeFile(join(DIR, 'A.md'), 'from Obsidian');
    const clash = await me.send('put', `${me.notes}/file`, { path: 'A.md', body: 'three', version: second.version }).expect(409);
    expect(clash.body.error.details.body).toBe('from Obsidian');
    expect(await readFile(join(DIR, 'A.md'), 'utf8')).toBe('from Obsidian');
    await me.send('put', `${me.notes}/file`, { path: 'A.md', body: 'three', version: clash.body.error.details.version }).expect(200);
    expect((await me.get(`${me.notes}/versions?path=A.md`).expect(200)).body.map((v: { body: string }) => v.body)).toEqual(['one']);
    // Two saves that started from the same text: one wins, the other is told.
    const now = (await me.get(`${me.notes}/file?path=A.md`).expect(200)).body;
    const both = await Promise.all(['x', 'y'].map((body) => me.send('put', `${me.notes}/file`, { path: 'A.md', body, version: now.version })));
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    await me.send('put', `${me.notes}/file`, { path: 'A.md', body: 'z'.repeat(500_000), version: both.find((r) => r.status === 200)!.body.version }).expect(200);
  });

  it('moves and renames without replacing anything, and deletes into the vault’s trash', async () => {
    const me = await setup();
    const make = (path: string, body: string) => me.send('put', `${me.notes}/file`, { path, body, version: null }).expect(200);
    await me.send('post', `${me.notes}/folders`, { path: 'Old' }).expect(204);
    const a = (await make('Old/A.md', 'a')).body;
    await me.send('put', `${me.notes}/file`, { path: 'Old/A.md', body: 'a2', version: a.version }).expect(200);
    await make('B.md', 'b');
    await me.send('post', `${me.notes}/move`, { from: 'B.md', to: 'Old/A.md' }).expect(409);
    await me.send('post', `${me.notes}/move`, { from: 'Old', to: 'Old/Deeper' }).expect(400);
    const table = randomUUID(), row = randomUUID();
    await me.send('post', '/project-tables', { id: table, projectId: me.id, name: 'Jobs', columns: [{ id: 'n', name: 'Name', type: 'text' }] }).expect(201);
    await me.send('post', `/project-tables/${table}/rows`, { id: row, cells: { n: 'Acme' }, sortOrder: 1 }).expect(201);
    await me.send('patch', `/table-rows/${row}`, { notePath: 'Old/A.md' }).expect(200);
    await me.send('post', `${me.notes}/move`, { from: 'Old', to: 'New' }).expect(204);
    expect((await me.get('/projects/all').expect(200)).body.rows[0].notePath).toBe('New/A.md');
    expect((await me.get(`${me.notes}/file?path=New/A.md`).expect(200)).body.body).toBe('a2');
    expect((await me.get(`${me.notes}/versions?path=New/A.md`).expect(200)).body).toHaveLength(1);
    for (const path of ['B.md', 'New']) await me.send('delete', `${me.notes}?path=${path}`).expect(204);
    await make('B.md', 'b again');
    await me.send('delete', `${me.notes}?path=B.md`).expect(204);
    expect(await readFile(join(VAULT, '.trash', 'B.md'), 'utf8')).toBe('b');
    expect(await readFile(join(VAULT, '.trash', 'B 2.md'), 'utf8')).toBe('b again');
    expect(await readFile(join(VAULT, '.trash', 'New', 'A.md'), 'utf8')).toBe('a2');
  });

  it('stays inside the project’s folder', async () => {
    const me = await setup();
    await me.send('put', `${me.notes}/file`, { path: 'A.md', body: 'a', version: null }).expect(200);
    await symlink(join(VAULT, 'Diary'), join(DIR, 'Way out'));
    for (const path of ['../../Diary/Private.md', 'Way out/Private.md', '.hidden.md']) {
      expect([400, 404]).toContain((await me.get(`${me.notes}/file?path=${encodeURIComponent(path)}`)).status);
      expect([400, 404]).toContain((await me.send('put', `${me.notes}/file`, { path, body: 'x', version: null })).status);
      expect([400, 404]).toContain((await me.send('delete', `${me.notes}?path=${encodeURIComponent(path)}`)).status);
      expect([400, 404]).toContain((await me.send('post', `${me.notes}/move`, { from: 'A.md', to: path })).status);
    }
    expect(await readFile(join(VAULT, 'Diary', 'Private.md'), 'utf8')).toBe('secret');
    await me.send('patch', `/projects/${me.id}`, { notesFolder: 'Link' }).expect(200);
    await symlink(tmpdir(), join(VAULT, 'Link'));
    await me.send('put', `${me.notes}/file`, { path: 'lifeos-escape.md', body: 'x', version: null }).expect(400);
    await expect(stat(join(tmpdir(), 'lifeos-escape.md'))).rejects.toThrow();

    const other = await setup();
    await other.get(me.notes).expect(404);
    await other.get(`${me.notes}/file?path=A.md`).expect(404);
  });

  it('adds files by drag and drop, of the types LifeOS can show, without replacing one', async () => {
    const me = await setup();
    const { cookie } = await signedInUser('Other');
    const up = (path: string, bytes: Buffer, as = '') => request(t.app.getHttpServer()).post(`/api/v1${me.notes}/files?path=${encodeURIComponent(path)}`).set('cookie', as || me.cookie).set('origin', ORIGIN).attach('file', bytes, 'f');
    await up('CV.pdf', Buffer.from('%PDF-1.7 x')).expect(201);
    await up('CV.pdf', Buffer.from('%PDF-1.7 y')).expect(409);
    await up('CV.pdf', Buffer.from('%PDF-1.7 y'), cookie).expect(404);
    await up('run.pdf', Buffer.from('MZ')).expect(400);
    const raw = await me.get(`${me.notes}/raw?path=CV.pdf`).expect(200);
    expect(raw.headers['content-type']).toBe('application/pdf');
  });
});
