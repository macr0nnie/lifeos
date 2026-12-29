import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { extractPrice, PriceService, RefusedError, safeFetch } from '../dist/main';
import { ORIGIN, signedInUser, useApp } from './helpers';

const t = useApp();
const pages: Record<string, { status?: number; body?: string; location?: string }> = {};
const hits: string[] = [];
let server: Server;
let port = 0;

beforeAll(async () => {
  server = createServer((req, res) => {
    hits.push(req.url!);
    const p = pages[req.url!] ?? { status: 404 };
    if (p.location) res.writeHead(302, { location: p.location }).end();
    else res.writeHead(p.status ?? 200, { 'content-type': 'text/html' }).end(p.body ?? '');
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  port = (server.address() as AddressInfo).port;
});
afterAll(() => new Promise<void>((ok) => server.close(() => ok())));

const product = (price: string, currency = 'USD') => `<html><head><script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Tablet","offers":{"@type":"Offer","price":"${price}","priceCurrency":"${currency}"}}</script></head></html>`;

describe('price extraction', () => {
  it('reads JSON-LD offers, aggregate offers, @graph and meta tags', () => {
    expect(extractPrice(product('159.00'))).toEqual({ priceCents: 15900, currency: 'USD' });
    expect(extractPrice('<script type="application/ld+json">{"@graph":[{"@type":"WebPage"},{"@type":"Product","offers":{"@type":"AggregateOffer","lowPrice":48,"priceCurrency":"gbp"}}]}</script>')).toEqual({ priceCents: 4800, currency: 'GBP' });
    expect(extractPrice('<script type="application/ld+json">[{"@type":"Product","offers":[{"price":"1,299.99","priceCurrency":"CAD"}]}]</script>')).toEqual({ priceCents: 129999, currency: 'CAD' });
    expect(extractPrice('<meta property="product:price:amount" content="115.00"><meta property="product:price:currency" content="USD">')).toEqual({ priceCents: 11500, currency: 'USD' });
    expect(extractPrice('<script type="application/ld+json">{broken</script><p>$99 sale</p>')).toBeNull();
    expect(extractPrice('<script type="application/ld+json">{"@type":"Product","offers":{"price":"0","priceCurrency":"USD"}}</script>')).toBeNull();
  });
});

describe('public structured product previews', () => {
  it('reads local JSON-LD graph references and explicitly marked microdata without guessing', () => {
    const graph = {'@graph': [
      {'@type':'Product', name:'Recommended accessory', offers:{price:12, priceCurrency:'USD'}},
      {'@type':'WebPage', mainEntity:{'@id':'#camera'}},
      {'@id':'#camera','@type':'https://schema.org/Product', name:'Camera', offers:{'@id':'#offer'}},
      {'@id':'#offer','@type':'Offer', priceSpecification:{'@id':'#price'}},
      {'@id':'#price','@type':'UnitPriceSpecification', price:'249.95', priceCurrency:'CAD'},
    ]};
    expect(extractPrice('<script type="application/ld+json">'+JSON.stringify(graph)+'</script>')).toEqual({priceCents:24995,currency:'CAD'});
    expect(extractPrice('<span itemprop="price">49.<b>95</b></span><meta itemprop="priceCurrency" content="USD">')).toEqual({priceCents:4995,currency:'USD'});
    expect(extractPrice('<data itemprop="price" value="15.50">15 dollars</data><meta itemprop="priceCurrency" content="USD">')).toEqual({priceCents:1550,currency:'USD'});
    expect(extractPrice('<span itemprop="price">49.95</span><p>$99 USD</p>')).toBeNull();
    expect(extractPrice('<p>$49.95</p><meta itemprop="priceCurrency" content="USD">')).toBeNull();
  });
});

describe('SSRF guard', () => {
  it('refuses links that resolve to private addresses, without sending a request', async () => {
    const before = hits.length;
    for (const ip of ['127.0.0.1', '10.0.0.5', '169.254.169.254', '::1', '100.64.1.1', '192.168.1.1']) {
      await expect(safeFetch(`http://shop.test:${80}/p`, { resolve: async () => [ip] })).rejects.toBeInstanceOf(RefusedError);
    }
    await expect(safeFetch(`http://127.0.0.1:${port}/p`)).rejects.toBeInstanceOf(RefusedError);
    await expect(safeFetch('http://127.0.0.1/p')).rejects.toBeInstanceOf(RefusedError);
    await expect(safeFetch('file:///etc/passwd')).rejects.toBeInstanceOf(RefusedError);
    await expect(safeFetch('http://mixed.test/p', { resolve: async () => ['93.184.216.34', '10.0.0.1'] })).rejects.toBeInstanceOf(RefusedError);
    expect(hits.length).toBe(before);
  });

  it('checks every redirect again', async () => {
    // Our test server stands in for a public store; its redirect points at a private address.
    pages['/hop'] = { location: 'http://internal.test/admin' };
    const opts = { resolve: async (h: string) => (h === 'store.test' ? ['127.0.0.1'] : ['10.0.0.9']), blocked: (ip: string) => ip !== '127.0.0.1', connectPort: port };
    await expect(safeFetch(`http://store.test/hop`, opts)).rejects.toBeInstanceOf(RefusedError);
    expect(hits.at(-1)).toBe('/hop');
  });
});

describe('price tracking', () => {
  it('previews store metadata, preserves separate savings and stops tracking on purchase', async () => {
    const prices = t.app.get(PriceService);
    prices.fetchOptions = { resolve: async () => ['127.0.0.1'], blocked: () => false, connectPort: port };
    const { cookie } = await signedInUser();
    const send = (path:string,body:object) => request(t.app.getHttpServer()).post('/api/v1'+path).set('cookie',cookie).set('origin',ORIGIN).send(body);
    pages['/robots.txt']={body:'User-agent: *\nDisallow: /private'};
    pages['/camera']={body:'<meta property="og:image" content="https://cdn.test/camera.png">'+product('249,95','CAD').replace('Tablet','Camera').replace('"price":','"availability":"https://schema.org/InStock","price":')};
    const url='http://shop.test/camera';
    expect((await send('/wish/preview',{url}).expect(200)).body).toMatchObject({title:'Camera',priceCents:24995,currency:'CAD',availability:'In Stock',imageUrl:'https://cdn.test/camera.png'});
    expect((await send('/wish/preview',{url:'http://shop.test/private'})).body.status).toBe('blocked');
    const id=randomUUID();
    expect((await send('/wish',{id,title:'Camera',url,priceCents:24995,currency:'CAD',imageUrl:'https://cdn.test/camera.png',savingsTarget:25000,savedCents:1800,tracking:true}).expect(201)).body).toMatchObject({tracking:true,savedCents:1800,priceCents:24995,currency:'CAD',imageUrl:'https://cdn.test/camera.png'});
    const bought=await request(t.app.getHttpServer()).patch('/api/v1/wish/'+id).set('cookie',cookie).set('origin',ORIGIN).send({status:'bought'}).expect(200);
    expect(bought.body.tracking).toBe(false);
  });
  it('returns only available metadata and honors unavailable, rate-limited and bookmark-only stores', async () => {
    const prices = t.app.get(PriceService);
    prices.fetchOptions = { resolve: async () => ['127.0.0.1'], blocked: () => false, connectPort: port };
    const {cookie} = await signedInUser();
    const preview = (url:string) => request(t.app.getHttpServer()).post('/api/v1/wish/preview').set('cookie',cookie).set('origin',ORIGIN).send({url}).expect(200);
    pages['/robots.txt']={body:'User-agent: *\nDisallow: /private'};
    pages['/no-price']={body:'<meta property="og:title" content="Camera bag"><meta property="og:image:secure_url" content="https://cdn.test/bag.png"><p>$99</p>'};
    expect((await preview('http://partial.test/no-price')).body).toEqual({status:'no_price_found',title:'Camera bag',imageUrl:'https://cdn.test/bag.png'});
    pages['/blocked-price']={status:403, body:product('99.00')};
    pages['/slow-price']={status:429, body:product('99.00')};
    expect((await preview('http://partial.test/blocked-price')).body).toEqual({status:'http_403'});
    expect((await preview('http://partial.test/slow-price')).body).toEqual({status:'http_429'});
    const count = hits.length;
    expect((await preview('https://www.amazon.com/dp/B012345678')).body).toEqual({status:'blocked'});
    expect(hits).toHaveLength(count);
  });
  it('checks a store page, keeps history, raises alerts, and stops after 5 failures', async () => {
    const prices = t.app.get(PriceService);
    // The test server plays the store, reached through the pinned address.
    prices.fetchOptions = { resolve: async () => ['127.0.0.1'], blocked: () => false, connectPort: port };
    const { cookie } = await signedInUser();
    const send = (method: 'post' | 'patch' | 'delete', path: string, body?: object) => request(t.app.getHttpServer())[method](`/api/v1${path}`).set('cookie', cookie).set('origin', ORIGIN).send(body);
    const get = (path: string) => request(t.app.getHttpServer()).get(`/api/v1${path}`).set('cookie', cookie);

    pages['/robots.txt'] = { body: 'User-agent: *\nDisallow: /cart\n' };
    pages['/tablet'] = { body: product('159.00') };
    const id = randomUUID();
    await send('post', '/wish', { id, title: 'Drawing tablet', url: `http://store.test/tablet`, priceCents: 17000, targetCents: 16000 }).expect(201);
    expect((await send('post', `/wish/${id}/track`).expect(200)).body).toEqual({ status: 'ok', priceCents: 15900, currency: 'USD' });
    expect((await get(`/wish/${id}/history`).expect(200)).body.history.map((h: { priceCents: number; source: string }) => [h.priceCents, h.source])).toEqual([[17000, 'manual'], [15900, 'auto']]);
    const [alert] = (await get('/wish-alerts?unread=true').expect(200)).body.alerts;
    expect(alert).toMatchObject({ rule: 'target_reached', message: 'Drawing tablet: $159 is at or under your target of $160.' });
    await send('post', `/wish-alerts/${alert.id}/read`).expect(204);
    expect((await get('/wish-alerts?unread=true')).body.alerts).toEqual([]);
    expect((await prices.check(id)).status).toBe('ok');
    expect((await get('/wish-alerts')).body.alerts).toHaveLength(1); // throttled: one alert per item per 3 days

    const cart = randomUUID();
    await send('post', '/wish', { id: cart, title: 'Cart thing', url: `http://store.test/cart/1` }).expect(201);
    expect((await send('post', `/wish/${cart}/track`).expect(200)).body.status).toBe('blocked');
    expect(hits.includes('/cart/1')).toBe(false);

    pages['/gone'] = { status: 503 };
    const gone = randomUUID();
    await send('post', '/wish', { id: gone, title: 'Keyboard', url: `http://store.test/gone` }).expect(201);
    for (let i = 0; i < 4; i++) expect((await prices.check(gone)).status).toBe('http_503');
    expect((await prices.check(gone)).status).toBe('disabled');
    const wish = (await get('/money?today=2026-12-16')).body.wish.find((w: { id: string }) => w.id === gone);
    expect(wish).toMatchObject({ tracking: false, trackingStatus: 'disabled' });
    expect((await get('/wish-alerts')).body.alerts.some((a: { rule: string }) => a.rule === 'tracking_disabled')).toBe(true);
  });

  it('runs the rules for a price typed in by hand and seeds Black Friday', async () => {
    const { cookie } = await signedInUser('Other');
    const send = (method: 'post' | 'patch', path: string, body?: object) => request(t.app.getHttpServer())[method](`/api/v1${path}`).set('cookie', cookie).set('origin', ORIGIN).send(body);
    const id = randomUUID();
    await send('post', '/wish', { id, title: 'Chair', priceCents: 30000, targetCents: 25000 }).expect(201);
    await send('patch', `/wish/${id}`, { priceCents: 24000 }).expect(200);
    const alerts = (await request(t.app.getHttpServer()).get('/api/v1/wish-alerts').set('cookie', cookie)).body.alerts;
    expect(alerts.map((a: { rule: string }) => a.rule)).toEqual(['target_reached']);
    const sales = (await request(t.app.getHttpServer()).get('/api/v1/sale-events').set('cookie', cookie)).body.sales;
    expect(sales).toMatchObject([{ name: 'Black Friday', recurrence: 'black_friday' }]);
    await send('post', '/sale-events', { id: randomUUID(), name: 'Winter sale', startsOn: '2027-01-02', endsOn: '2026-12-30' }).expect(400);
  });
});
