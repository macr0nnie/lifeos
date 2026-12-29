import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { schema } from '@lifeos/db';
import type { ProjectGithub, Task } from '@lifeos/shared';
import { ConnectionsService } from '../dist/main';
import { db, ORIGIN, signedInUser, useApp } from './helpers';

const t = useApp();
const REPO = 'me/moss';
interface Issue { number: number; title: string; body: string | null; state: string; labels: { name: string }[]; updated_at: string; pull_request?: object }

// A made-up GitHub that keeps its issues, so a test can edit both sides.
let issues: Issue[];
let isPrivate: boolean;
let refuse: number | null;
let writes: { method: string; path: string; body: Record<string, unknown> }[];
let clock = 0;
const tick = () => new Date(Date.UTC(2026, 11, 28) + ++clock * 1000).toISOString();
const add = (title: string, o: Partial<Issue> = {}) => { const i = { number: issues.length + 1, title, body: null, state: 'open', labels: [], updated_at: tick(), ...o }; issues.push(i); return i; };
const edit = (i: Issue, o: Partial<Issue>) => Object.assign(i, o, { updated_at: tick() });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

beforeEach(() => {
  [issues, isPrivate, refuse, writes] = [[], true, null, []];
  t.app.get(ConnectionsService).fetcher = (async (url: string, init: RequestInit = {}) => {
    const u = new URL(url);
    if (u.host !== 'api.github.com') throw new Error(`unexpected ${url}`);
    const method = init.method ?? 'GET';
    if (method !== 'GET') {
      if (refuse) return json({}, refuse);
      const { labels, ...body } = JSON.parse(init.body as string);
      writes.push({ method, path: u.pathname, body: { ...body, ...(labels && { labels }) } });
      const set = { ...body, ...(labels && { labels: labels.map((name: string) => ({ name })) }) };
      return json(method === 'POST' ? add(body.title, set) : edit(issues[Number(u.pathname.split('/').pop()) - 1]!, set));
    }
    if (u.pathname === `/repos/${REPO}`) return json({ full_name: REPO, private: isPrivate });
    if (u.pathname === `/repos/${REPO}/issues`) {
      const since = u.searchParams.get('since');
      return json(issues.filter((i) => (u.searchParams.get('state') === 'all' || i.state === 'open') && (!since || i.updated_at >= since)).sort((a, b) => a.updated_at.localeCompare(b.updated_at)));
    }
    const one = issues[Number(u.pathname.split('/').pop()) - 1];
    return one && u.pathname.startsWith(`/repos/${REPO}/issues/`) ? json(one) : json({}, 404);
  }) as typeof fetch;
});

async function as() {
  const { cookie, user } = await signedInUser();
  const send = (method: 'post' | 'put' | 'patch' | 'delete', path: string, body?: object) => request(t.app.getHttpServer())[method](`/api/v1${path}`).set('cookie', cookie).set('origin', ORIGIN).send(body);
  const svc = t.app.get(ConnectionsService);
  await svc.signedIn(await svc.setUp(user.id, 'github', { clientId: 'Iv1' }), { clientId: 'Iv1', access: 'gh-1' }, []);
  const id = randomUUID();
  await send('post', '/projects', { id, name: 'Moss', color: 'green' }).expect(201);
  const tasks = async () => (await request(t.app.getHttpServer()).get('/api/v1/tasks').set('cookie', cookie).expect(200)).body.tasks as Task[];
  return {
    id, send, tasks,
    link: async (sending = false) => (await send('put', `/projects/${id}/github`, { repo: REPO, send: sending }).expect(200)).body as ProjectGithub,
    sync: async () => (await send('post', `/projects/${id}/github/sync`, { today: '2026-12-28' }).expect(200)).body.github as ProjectGithub,
    task: async (title: string, o: object = {}) => { const tid = randomUUID(); await send('post', '/tasks', { id: tid, title, projectId: id, ...o }).expect(201); return tid; },
    byTitle: async (title: string) => (await tasks()).find((x) => x.title === title)!,
  };
}

describe('GitHub issues', () => {
  it('brings open issues in once, follows them, and sends nothing until told to', async () => {
    const me = await as();
    const bug = add('Jump sticks', { body: 'On ice', labels: [{ name: 'bug' }, { name: 'doing' }] });
    add('A pull request', { pull_request: {} });
    add('Old', { state: 'closed' });
    await me.task('Mine only');
    expect(await me.link()).toMatchObject({ repo: REPO, public: false, send: false });
    expect(await me.sync()).toMatchObject({ error: null });
    await me.sync();
    expect((await me.tasks()).map((x) => x.title).sort()).toEqual(['Jump sticks', 'Mine only']);
    const task = await me.byTitle('Jump sticks');
    expect(task).toMatchObject({ notes: 'On ice', status: 'doing', projectId: me.id, github: { number: 1 } });

    await me.send('patch', `/tasks/${task.id}`, { title: 'Jump sticks on ice' }).expect(200);
    edit(bug, { state: 'closed', body: 'Fixed' });
    await me.sync();
    expect(await me.byTitle('Jump sticks on ice')).toMatchObject({ status: 'done', notes: 'Fixed' });
    edit(bug, { state: 'open', labels: [] });
    await me.sync();
    expect((await me.byTitle('Jump sticks on ice')).status).toBe('todo');
    expect(writes).toEqual([]);

    // Deleted here: the issue stays, and does not come back as a new card.
    await me.send('delete', `/tasks/${task.id}`).expect(204);
    edit(bug, { title: 'Still open' });
    await me.sync();
    expect((await me.tasks()).map((x) => x.title)).toEqual(['Mine only']);
  });

  it('sends new cards, edits and finishes once each, and keeps labels it does not know', async () => {
    const me = await as();
    const issue = add('Theirs', { labels: [{ name: 'ui' }] });
    const mine = await me.task('Mine', { status: 'waiting', notes: 'Why' });
    const old = await me.task('Finished before');
    await me.send('post', `/tasks/${old}/complete`, { today: '2026-12-28' }).expect(200);
    await me.link();
    await me.sync();
    await me.link(true);
    await Promise.all([me.sync(), me.sync()]);
    expect(writes).toEqual([{ method: 'POST', path: `/repos/${REPO}/issues`, body: { title: 'Mine', body: 'Why', labels: ['waiting'] } }]);

    writes.length = 0;
    await me.send('patch', `/tasks/${(await me.byTitle('Theirs')).id}`, { status: 'doing' }).expect(200);
    await me.send('post', `/tasks/${mine}/complete`, { today: '2026-12-28' }).expect(200);
    await me.sync();
    await me.sync();
    expect(writes).toHaveLength(2);
    expect(issue.labels.map((l) => l.name)).toEqual(['ui', 'doing']);
    expect(issues.find((i) => i.title === 'Mine')).toMatchObject({ state: 'closed', labels: [] });
  });

  it('keeps an edit that GitHub refused and sends it next time', async () => {
    const me = await as();
    add('Theirs');
    await me.link();
    await me.sync();
    await me.link(true);
    await me.send('patch', `/tasks/${(await me.byTitle('Theirs')).id}`, { title: 'Better' }).expect(200);
    refuse = 403;
    expect((await me.sync()).error).toMatch(/Choose repos/);
    refuse = null;
    expect((await me.sync()).error).toBeNull();
    expect(issues[0]!.title).toBe('Better');
  });

  it('sends to a public repository only after it was shown as public, and stops when a private one is opened up', async () => {
    const me = await as();
    isPrivate = false;
    expect(await me.link(true)).toMatchObject({ public: true, send: false });
    expect((await me.link(true)).send).toBe(true);
    await me.send('delete', `/projects/${me.id}/github`).expect(204);

    isPrivate = true;
    expect((await me.link(true)).send).toBe(true);
    isPrivate = false;
    await me.task('Secret plan');
    expect(await me.sync()).toMatchObject({ public: true, send: false });
    expect(writes).toEqual([]);
  });

  it('a finished repeating card gets a new issue for its next copy', async () => {
    const me = await as();
    const id = await me.task('Update packages', { dueDate: '2026-12-28', repeatEvery: 1, repeatUnit: 'week' });
    await me.link(true);
    await me.sync();
    const { next } = (await me.send('post', `/tasks/${id}/complete`, { today: '2026-12-28' }).expect(200)).body;
    expect(next.github).toBeNull();
    await me.sync();
    expect(issues.map((i) => i.state)).toEqual(['closed', 'open']);
  });

  it('needs a GitHub sign-in, a real repository name, and your own project; one repository has one project', async () => {
    const me = await as();
    await me.link();
    const second = randomUUID();
    await me.send('post', '/projects', { id: second, name: 'Other', color: 'blue' }).expect(201);
    expect((await me.send('put', `/projects/${second}/github`, { repo: REPO }).expect(400)).body.error.message).toMatch(/already linked to Moss/);
    await me.send('put', `/projects/${second}/github`, { repo: '../user' }).expect(400);
    const { cookie } = await signedInUser('Sam');
    await request(t.app.getHttpServer()).post(`/api/v1/projects/${me.id}/github/sync`).set('cookie', cookie).set('origin', ORIGIN).send({ today: '2026-12-28' }).expect(404);
    await db.delete(schema.connections).where(eq(schema.connections.provider, 'github'));
    expect((await me.send('put', `/projects/${second}/github`, { repo: 'me/other' }).expect(400)).body.error.message).toMatch(/Sign in to GitHub/);
  });
});
