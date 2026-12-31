import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:https';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ConnectionsService, PriceService } from '../dist/main';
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
  const send = (method: 'patch' | 'post' | 'put' | 'delete', path: string, body?: object) => request(t.app.getHttpServer())[method](`/api/v1${path}`).set('cookie', cookie).set('origin', ORIGIN).send(body);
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
    expect(await me.all()).toEqual({ boards: [], pins: [], photoSites: [] });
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

  it('searches Pexels with the key, and saves a chosen photo with its credit', async () => {
    const me = await as();
    const board = await me.board();
    await me.get('/boards/photos?site=pexels&q=lamp').expect(400);
    const photo = { url: 'https://www.pexels.com/photo/lamp-1/', width: 400, height: 600, alt: '', avg_color: '#aabbcc', photographer: 'Kim Li', photographer_url: 'https://www.pexels.com/@kim',
      src: { large2x: 'https://images.pexels.com/photos/1/lamp.jpeg?dpr=2', medium: 'https://images.pexels.com/photos/1/lamp.jpeg?h=350' } };
    const calls: { url: string; key?: string }[] = [];
    let image: Buffer = PNG;
    let status = 200;
    t.app.get(ConnectionsService).fetcher = (async (url: string, init?: RequestInit) => {
      calls.push({ url, key: (init?.headers as Record<string, string> | undefined)?.authorization });
      return url.startsWith('https://images.') ? new Response(new Uint8Array(image)) : new Response(JSON.stringify({ photos: [photo], next_page: 'x' }), { status });
    }) as typeof fetch;
    expect((await me.send('put', '/connections/pexels', { apiKey: 'pexels-key-0123456789' }).expect(200)).body).toMatchObject({ provider: 'pexels', status: 'connected' });
    expect((await me.all()).photoSites).toEqual(['pexels']);
    const found = (await me.get('/boards/photos?site=pexels&q=paper%20lamp&page=2').expect(200)).body;
    expect(found).toMatchObject({ more: true, photos: [{ title: 'Photo by Kim Li', credit: 'Kim Li', src: photo.src.large2x, thumb: photo.src.medium }] });
    expect(calls.at(-1)).toEqual({ url: 'https://api.pexels.com/v1/search?query=paper+lamp&page=2&per_page=30', key: 'pexels-key-0123456789' });
    const { url, src, title, credit } = found.photos[0];
    const save = (body: object = {}) => me.send('post', `/boards/${board}/pins/photo`, { site: 'pexels', url, src, title, credit, ...body });
    expect((await save().expect(201)).body).toMatchObject({ boardId: board, url, title, note: 'Photo by Kim Li on Pexels' });
    expect(calls.at(-1)).toEqual({ url: src, key: undefined });
    await (await as('Other')).send('post', `/boards/${board}/pins/photo`, { site: 'pexels', url, src, title, credit }).expect(404);
    for (const bad of ['https://images.pexels.com.evil.test/x', 'http://images.pexels.com/x', 'https://127.0.0.1/x']) await save({ src: bad }).expect(400);
    image = Buffer.from('<html>');
    await save().expect(400);
    status = 429;
    expect((await me.get('/boards/photos?site=pexels&q=other').expect(400)).body.error.message).toBe('Pexels is busy. Try again in a minute.');
    expect((await me.all()).pins).toHaveLength(1);
  });

  it('searches Pixabay before Pexels, asks once a day for the same words, and copies the chosen photo', async () => {
    const me = await as();
    const board = await me.board();
    const hit = { pageURL: 'https://pixabay.com/photos/lamp-7/', tags: 'lamp, paper', webformatURL: 'https://pixabay.com/get/7_640.jpg', webformatWidth: 640, webformatHeight: 360, largeImageURL: 'https://pixabay.com/get/7_1280.jpg', user: 'Kim Li', user_id: 9 };
    const calls: string[] = [];
    let status = 400;
    t.app.get(ConnectionsService).fetcher = (async (url: string) => {
      calls.push(url);
      return url.includes('/get/') ? new Response(new Uint8Array(PNG)) : new Response(JSON.stringify({ totalHits: 31, hits: [hit] }), { status });
    }) as typeof fetch;
    const connect = () => me.send('put', '/connections/pixabay', { apiKey: '1234567-0123456789abcdef' }).expect(200);
    expect((await connect()).body).toMatchObject({ status: 'error', lastError: 'Pixabay refused the key.' });
    status = 200;
    expect((await connect()).body).toMatchObject({ provider: 'pixabay', status: 'connected' });
    await me.send('put', '/connections/pexels', { apiKey: 'pexels-key-0123456789' }).expect(200);
    expect((await me.all()).photoSites).toEqual(['pixabay']);
    calls.length = 0;
    const found = (await me.get('/boards/photos?site=pixabay&q=Paper%20lamp').expect(200)).body;
    expect((await me.get('/boards/photos?site=pixabay&q=paper%20lamp').expect(200)).body).toEqual(found);
    expect(calls).toEqual(['https://pixabay.com/api/?key=1234567-0123456789abcdef&q=Paper+lamp&page=1&per_page=30&image_type=photo&safesearch=true']);
    expect(found).toEqual({ more: true, photos: [{ url: hit.pageURL, src: hit.largeImageURL, thumb: hit.webformatURL, title: 'Lamp, paper', credit: 'Kim Li', creditUrl: 'https://pixabay.com/users/Kim%20Li-9/', width: 640, height: 360, color: null }] });
    expect((await me.get('/boards/photos?site=pixabay&q=paper%20lamp&page=2').expect(200)).body.more).toBe(false);
    const { url, src, title, credit } = found.photos[0];
    expect((await me.send('post', `/boards/${board}/pins/photo`, { site: 'pixabay', url, src, title, credit }).expect(201)).body).toMatchObject({ url, title, note: 'Photo by Kim Li on Pixabay' });
    expect(calls.at(-1)).toBe(src);
  });

  it('searches Google Images only with your own key, once for the same words, and copies through the link guard', async () => {
    const me = await as();
    const board = await me.board();
    const item = { link: 'https://home.test/nooks', original: 'https://home.test/nook.png', thumbnail: 'https://serpapi.com/searches/x/1.jpeg', title: 'Reading nook', source: 'Home Test', original_width: 900, original_height: 600 };
    const calls: string[] = [];
    let status = 401;
    let reply: object = { images_results: [item, { ...item, original: undefined }], serpapi_pagination: { next: 'https://serpapi.com/search.json?ijn=1' } };
    t.app.get(ConnectionsService).fetcher = (async (url: string) => { calls.push(url); return new Response(JSON.stringify(reply), { status }); }) as typeof fetch;
    const connect = () => me.send('put', '/connections/serpapi', { apiKey: '0123456789abcdef0123' }).expect(200);
    expect((await connect()).body).toMatchObject({ status: 'error', lastError: 'SerpApi refused the key.' });
    status = 200;
    expect((await connect()).body).toMatchObject({ provider: 'serpapi', status: 'connected' });
    expect(calls.every((c) => c.startsWith('https://serpapi.com/account?'))).toBe(true);
    expect((await me.all()).photoSites).toEqual(['serpapi']);
    const other = await as('Other');
    expect((await other.all()).photoSites).toEqual([]);
    await other.get('/boards/photos?site=serpapi&q=nook').expect(400);
    calls.length = 0;
    const search = (q: string, page = 1) => me.get(`/boards/photos?site=serpapi&q=${q}&page=${page}`);
    const found = (await search('Nook').expect(200)).body;
    expect((await search('nook').expect(200)).body).toEqual(found);
    expect(calls).toEqual(['https://serpapi.com/search.json?engine=google_images&q=Nook&ijn=0&safe=active&api_key=0123456789abcdef0123']);
    expect(found).toEqual({ more: true, photos: [{ url: item.link, src: item.original, thumb: item.thumbnail, title: 'Reading nook', credit: 'Home Test', creditUrl: item.link, width: 900, height: 600, color: null }] });
    reply = { error: "Google hasn't returned any results for this query." };
    expect((await search('zzqx').expect(200)).body).toEqual({ more: false, photos: [] });
    reply = { error: 'Something else' };
    await search('broken').expect(400);
    status = 429;
    expect((await search('another').expect(400)).body.error.message).toContain('no Google searches left');

    const save = (src: string) => me.send('post', `/boards/${board}/pins/photo`, { site: 'serpapi', url: item.link, src, title: 'Reading nook', credit: 'Home Test' });
    const prices = t.app.get(PriceService);
    prices.fetchOptions = {};
    await save('http://169.254.169.254/latest').expect(400);
    await save('file:///etc/passwd').expect(400);
    prices.fetchOptions = { resolve: async () => ['127.0.0.1'], blocked: () => false, connectPort: (site.address() as AddressInfo).port };
    await save('https://boards.test/private/lamp.png').expect(400);
    expect((await save('https://boards.test/lamp.png').expect(201)).body).toMatchObject({ boardId: board, url: item.link, title: 'Reading nook', note: 'From Home Test, found on Google' });
  });
});
