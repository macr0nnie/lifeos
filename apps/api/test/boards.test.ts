import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:https';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PriceService } from '../dist/main';
import { ORIGIN, signedInUser, useApp } from './helpers';

const t = useApp();
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0xff]);
const PAGES: Record<string, string | Buffer> = {
  '/robots.txt': 'User-agent: *\nDisallow: /private',
  '/lamp': '<title>Shop</title><meta property="og:title" content="Paper lamp"><meta property="og:image" content="https://cdn.boards.test/lamp.png">',
  '/lamp.png': PNG, '/private/lamp.png': PNG, '/plain': '<title>No picture</title>', '/fake.png': '<script>',
};
let site: Server;
beforeAll(async () => {
  // A page's picture is only read over https, so the test site needs a certificate, which nothing trusts.
  const pem = execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-subj', '/CN=boards.test', '-keyout', '-', '-out', '-'], { stdio: ['ignore', 'pipe', 'ignore'] });
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
  site = createServer({ key: pem, cert: pem }, (q, r) => { const p = PAGES[q.url!]; r.statusCode = p ? 200 : 404; r.end(p); });
  await new Promise<void>((ok) => { site.listen(0, '127.0.0.1', ok); });
});
afterAll(() => { delete process.env.NODE_TLS_REJECT_UNAUTHORIZED; site.close(); });

async function as(name?: string) {
  const { cookie } = await signedInUser(name);
  const send = (method: 'patch' | 'post' | 'delete', path: string, body?: object) => request(t.app.getHttpServer())[method](`/api/v1${path}`).set('cookie', cookie).set('origin', ORIGIN).send(body);
  const get = (path: string) => request(t.app.getHttpServer()).get(`/api/v1${path}`).set('cookie', cookie);
  const upload = (board: string, file: string, bytes: Buffer) => request(t.app.getHttpServer()).post(`/api/v1/boards/${board}/pins`).set('cookie', cookie).set('origin', ORIGIN).attach('file', bytes, file);
  const board = async (projectId?: string) => (await send('post', '/boards', { id: randomUUID(), name: 'Kitchen', projectId }).expect(201)).body.id as string;
  return { send, get, upload, board, all: async () => (await get('/boards').expect(200)).body };
}

describe('boards', () => {
  it('keeps pictures private, moves them, and deletes them with their files', async () => {
    const [me, other] = [await as(), await as('Other')];
    const [a, b, theirs] = [await me.board(), await me.board(), await other.board()];
    await me.upload(a, 'notes.md', Buffer.from('# hi')).expect(400);
    await other.upload(a, 'pan.png', PNG).expect(404);
    const pin = (await me.upload(a, 'copper pan.png', PNG).expect(201)).body;
    expect(pin).toMatchObject({ boardId: a, title: 'copper pan', tags: [], url: null });
    await other.send('patch', `/pins/${pin.id}`, { title: 'x' }).expect(404);
    await me.send('patch', `/pins/${pin.id}`, { boardId: theirs }).expect(404);
    await other.send('delete', `/pins/${pin.id}`).expect(204);
    await other.send('delete', `/boards/${a}`).expect(404);
    expect((await me.send('patch', `/pins/${pin.id}`, { boardId: b, tags: ['#Metal'] }).expect(200)).body).toMatchObject({ boardId: b, tags: ['metal'] });
    await me.send('delete', `/boards/${a}`).expect(204);
    await me.get(`/files/${pin.fileId}`).expect(200);
    await me.send('delete', `/boards/${b}`).expect(204);
    await me.get(`/files/${pin.fileId}`).expect(404);
    expect(await me.all()).toEqual({ boards: [], pins: [] });
  });

  it('gives a project one board', async () => {
    const [me, other] = [await as(), await as('Other')];
    const projectId = randomUUID();
    await me.send('post', '/projects', { id: projectId, name: 'Moss Hollow', color: 'mauve' }).expect(201);
    expect(await me.board(projectId)).toBe(await me.board(projectId));
    await other.send('post', '/boards', { id: randomUUID(), name: 'x', projectId }).expect(404);
  });

  it('copies a picture from a page or an image link, and refuses private addresses', async () => {
    const me = await as();
    const board = await me.board();
    const link = (url: string) => me.send('post', `/boards/${board}/pins/link`, { url });
    await link('http://127.0.0.1/lamp.png').expect(400);
    const prices = t.app.get(PriceService);
    prices.fetchOptions = { resolve: async () => ['127.0.0.1'], blocked: () => false, connectPort: (site.address() as AddressInfo).port };
    const pin = (await link('https://boards.test/lamp.png').expect(201)).body;
    expect(pin).toMatchObject({ url: 'https://boards.test/lamp.png' });
    expect((await link('https://boards.test/lamp').expect(201)).body).toMatchObject({ title: 'Paper lamp', url: 'https://boards.test/lamp' });
    expect(Buffer.from((await me.get(`/files/${pin.fileId}`).expect(200)).body)).toEqual(PNG);
    for (const path of ['private/lamp.png', 'plain', 'fake.png', 'gone']) await link(`https://boards.test/${path}`).expect(400);
    await link('file:///etc/passwd').expect(400);
    expect((await me.all()).pins).toHaveLength(2);
  });
});
