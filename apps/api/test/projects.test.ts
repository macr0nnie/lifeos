import { randomUUID } from 'node:crypto';
import { mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ORIGIN, PROJECT_FILES, signedInUser, useApp } from './helpers';

const t = useApp();
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

async function as(name?: string) {
  const { cookie } = await signedInUser(name);
  const http = () => request(t.app.getHttpServer());
  const send = (method: 'patch' | 'post' | 'delete', path: string, body?: object) =>
    http()[method](`/api/v1${path}`).set('cookie', cookie).set('origin', ORIGIN).send(body);
  const upload = (projectId: string, name: string, bytes: Buffer) =>
    http().post(`/api/v1/projects/${projectId}/files`).set('cookie', cookie).set('origin', ORIGIN).attach('file', bytes, name);
  const project = async () => {
    const id = randomUUID();
    await send('post', '/projects', { id, name: `Moss Hollow ${id.slice(0, 4)}`, color: 'mauve' }).expect(201);
    return id;
  };
  return { send, upload, project, get: (path: string) => http().get(`/api/v1${path}`).set('cookie', cookie), all: async () => (await http().get('/api/v1/projects/all').set('cookie', cookie).expect(200)).body };
}

afterEach(() => vi.restoreAllMocks());

describe('projects', () => {
  it('edits a project, tracks milestones and links tasks to them', async () => {
    const me = await as();
    const p = await me.project();
    expect((await me.send('patch', `/projects/${p}`, { kind: 'game dev', goal: 'A cosy platformer' }).expect(200)).body).toMatchObject({ kind: 'game dev', goal: 'A cosy platformer' });
    const m = randomUUID();
    await me.send('post', '/milestones', { id: m, projectId: p, name: 'Vertical slice', dueDate: '2027-01-10' }).expect(201);
    const task = randomUUID();
    await me.send('post', '/tasks', { id: task, title: 'Pause menu', projectId: p, milestoneId: m }).expect(201);
    await me.send('post', '/tasks', { id: randomUUID(), title: 'Bad', milestoneId: randomUUID() }).expect(404);
    expect((await me.send('patch', `/milestones/${m}`, { done: true }).expect(200)).body.doneAt).not.toBeNull();
    await me.send('delete', `/milestones/${m}`).expect(204);
    const tasks = (await me.get('/tasks').expect(200)).body.tasks;
    expect(tasks.find((x: { id: string }) => x.id === task).milestoneId).toBeNull();
    expect((await me.send('patch', `/projects/${p}`, { archived: true }).expect(200)).body.archivedAt).not.toBeNull();
  });

  it('keeps the sections its page shows, and is shelved or archived', async () => {
    const me = await as();
    const p = await me.project();
    const patch = async (body: object) => (await me.send('patch', `/projects/${p}`, body).expect(200)).body;
    expect((await patch({ sections: ['notes', 'tasks'] })).sections).toEqual(['notes', 'tasks']);
    expect((await patch({ sections: null })).sections).toBeNull();
    await me.send('patch', `/projects/${p}`, { sections: ['nothing'] }).expect(400);
    expect(await patch({ shelved: true })).toMatchObject({ shelved: true, archivedAt: expect.any(String) });
    expect(await patch({ goal: 'Later' })).toMatchObject({ shelved: true });
    expect(await patch({ archived: true })).toMatchObject({ shelved: false, archivedAt: expect.any(String) });
    expect(await patch({ archived: false })).toMatchObject({ shelved: false, archivedAt: null });
  });

  it('is tracked as a board or a list', async () => {
    const me = await as();
    const p = await me.project();
    const tracking = async () => (await me.all()).projects.find((x: { id: string }) => x.id === p).tracking;
    expect(await tracking()).toBe('board');
    await me.send('patch', `/projects/${p}`, { tracking: 'list' }).expect(200);
    expect(await tracking()).toBe('list');
    await me.send('patch', `/projects/${p}`, { tracking: 'kanban' }).expect(400);
  });

  it('reads public GitHub repo facts from a fixed host, and keeps other links as they are', async () => {
    const me = await as();
    const p = await me.project();
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ description: 'Cosy platformer', stargazers_count: 12, forks_count: 2, open_issues_count: 4, pushed_at: '2026-12-15T10:00:00Z' }), { status: 200 }));
    const gh = (await me.send('post', '/project-links', { id: randomUUID(), projectId: p, url: 'https://github.com/macr0nnie/moss-hollow' }).expect(201)).body;
    expect(fetch).toHaveBeenCalledWith('https://api.github.com/repos/macr0nnie/moss-hollow', expect.anything());
    expect(gh).toMatchObject({ kind: 'github', title: 'macr0nnie/moss-hollow', info: { stars: 12, openIssues: 4 } });

    const weeks = Array.from({ length: 52 }, (_, i) => ({ week: 1_767_000_000 + i * 604_800, total: i, days: [] }));
    fetch.mockImplementation(async (u) => Response.json(String(u).endsWith('/stats/commit_activity') ? weeks : { stargazers_count: 12 }));
    expect((await me.send('post', `/project-links/${gh.id}/refresh`).expect(200)).body.info.weeks).toEqual(weeks.slice(-12).map(({ week, total }) => ({ week, total })));
    // Still being counted on GitHub: the other facts arrive without the chart.
    fetch.mockImplementation(async (u) => (String(u).endsWith('/stats/commit_activity') ? new Response('{}', { status: 202 }) : Response.json({ stargazers_count: 13 })));
    const counting = (await me.send('post', `/project-links/${gh.id}/refresh`).expect(200)).body.info;
    expect(counting).toMatchObject({ stars: 13 });
    expect(counting.weeks).toBeUndefined();

    fetch.mockResolvedValue(new Response('{}', { status: 404 }));
    expect((await me.send('post', `/project-links/${gh.id}/refresh`).expect(200)).body.info).toEqual({ error: 'not_found' });
    fetch.mockClear();
    const figma = (await me.send('post', '/project-links', { id: randomUUID(), projectId: p, url: 'https://www.figma.com/design/AbC/Moss-UI' }).expect(201)).body;
    expect(figma).toMatchObject({ kind: 'figma', title: 'Moss UI', info: null });
    expect(fetch).not.toHaveBeenCalled();
    await me.send('post', '/project-links', { id: randomUUID(), projectId: p, url: 'file:///etc/passwd' }).expect(400);
  });

  it('keeps notes: Obsidian links and Keep imports', async () => {
    const me = await as();
    const p = await me.project();
    await me.send('post', '/project-notes', { id: randomUUID(), projectId: p, source: 'obsidian', title: 'GDD', url: 'obsidian://open?vault=G&file=GDD' }).expect(201);
    await me.send('post', '/project-notes', { id: randomUUID(), projectId: p, source: 'obsidian', title: 'X', url: 'javascript:alert(1)' }).expect(400);
    const imported = (await me.send('post', '/project-notes/import', { projectId: p, notes: [{ id: randomUUID(), source: 'keep', title: 'Rug pattern', body: 'Moss border' }] }).expect(200)).body.notes;
    expect(imported).toHaveLength(1);
    expect((await me.all()).notes.map((n: { title: string }) => n.title)).toEqual(['GDD', 'Rug pattern']);
  });

  it('stores allowed files privately and refuses others', async () => {
    const me = await as();
    const other = await as('Other');
    const p = await me.project();
    const file = (await me.upload(p, 'Level 2.png', PNG).expect(201)).body;
    expect(file).toMatchObject({ fileName: 'Level 2.png', mime: 'image/png', entity: 'project', sizeBytes: PNG.length });
    await me.upload(p, 'fake.png', Buffer.from('%PDF-1.7')).expect(400);
    await me.upload(p, 'page.html', Buffer.from('<script>')).expect(400);
    await other.upload(p, 'Level 2.png', PNG).expect(404);
    expect((await me.upload(p, 'GDD v3.md', Buffer.from('# GDD v3')).expect(201)).body.mime).toBe('text/markdown');

    const got = await me.get(`/files/${file.id}`).expect(200);
    expect(got.headers['content-type']).toBe('image/png');
    expect(got.headers['x-content-type-options']).toBe('nosniff');
    expect(Buffer.from(got.body)).toEqual(PNG);
    await other.get(`/files/${file.id}`).expect(404);
    await me.send('delete', `/files/${file.id}`).expect(204);
    await me.get(`/files/${file.id}`).expect(404);
    expect((await me.all()).files).toHaveLength(1);
  });
});

describe('project files folder', () => {
  const secret = join(dirname(PROJECT_FILES), 'lifeos-secret.txt');
  const clean = async () => { await rm(PROJECT_FILES, { recursive: true, force: true }); await rm(secret, { force: true }); };
  beforeEach(async () => {
    await clean();
    await mkdir(join(PROJECT_FILES, 'moss hollow', 'art'), { recursive: true });
    await mkdir(join(PROJECT_FILES, 'Taxes'));
    await writeFile(join(PROJECT_FILES, 'moss hollow', 'art', 'cave.png'), PNG);
    await writeFile(join(PROJECT_FILES, 'moss hollow', 'plan.md'), '# Plan');
    await writeFile(join(PROJECT_FILES, 'moss hollow', 'fake.png'), '<script>');
    for (const other of ['Budget.gsheet', 'desktop.ini']) await writeFile(join(PROJECT_FILES, 'moss hollow', other), '{}');
    await writeFile(join(PROJECT_FILES, 'Taxes', 'private.txt'), 'x');
    await writeFile(secret, 'secret');
    await symlink(secret, join(PROJECT_FILES, 'moss hollow', 'escape.txt'));
  });
  afterAll(clean);

  const named = async (me: Awaited<ReturnType<typeof as>>, name: string) => {
    const id = randomUUID();
    await me.send('post', '/projects', { id, name, color: 'mauve' }).expect(201);
    return id;
  };

  it('shows the subfolder named like the project, read-only', async () => {
    const me = await as();
    const p = await named(me, 'Moss: Hollow?');
    const { body } = await me.get(`/projects/${p}/folder`).expect(200);
    expect(body).toMatchObject({ root: 'lifeos-test-project-files', folder: 'moss hollow', hidden: 1 });
    expect(body.files.map((f: { path: string }) => f.path).sort()).toEqual(['art/cave.png', 'fake.png', 'plan.md']);
    const png = await me.get(`/projects/${p}/folder/file?path=art%2Fcave.png`).expect(200);
    expect(png.headers['content-type']).toBe('image/png');
    expect((await me.get(`/projects/${p}/folder/file?path=plan.md`).expect(200)).headers['content-type']).toMatch('text/plain');
    expect((await me.get(`/projects/${await named(me, 'Garden')}/folder`).expect(200)).body).toMatchObject({ folder: null, files: [] });
  });

  it('refuses other folders, symlinks, disguised files and other people', async () => {
    const me = await as();
    const p = await named(me, 'Moss Hollow');
    for (const path of ['../Taxes/private.txt', '../../lifeos-secret.txt', secret, 'escape.txt', '..\\Taxes\\private.txt', 'art', 'gone.md']) {
      await me.get(`/projects/${p}/folder/file?path=${encodeURIComponent(path)}`).expect(404);
    }
    await me.get(`/projects/${p}/folder/file?path=fake.png`).expect(400);
    await me.get(`/projects/${p}/folder/file?path=Budget.gsheet`).expect(400);
    const other = await as('Other');
    await other.get(`/projects/${p}/folder`).expect(404);
    await other.get(`/projects/${p}/folder/file?path=plan.md`).expect(404);
    // The same name on another account doesn't open the owner's folder.
    const copy = await named(other, 'Moss Hollow');
    expect((await other.get(`/projects/${copy}/folder`).expect(200)).body).toEqual({ root: null, folder: null, files: [], hidden: 0 });
    await other.get(`/projects/${copy}/folder/file?path=plan.md`).expect(404);
    // A project can't be named into the folder above or a hidden one.
    expect((await me.get(`/projects/${await named(me, '..')}/folder`).expect(200)).body.folder).toBeNull();
  });
});
