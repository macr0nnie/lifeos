import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { ORIGIN, signedInUser, useApp } from './helpers';

const t = useApp();

async function as(name?: string) {
  const { cookie } = await signedInUser(name);
  const http = () => request(t.app.getHttpServer());
  const send = (method: 'put' | 'post' | 'delete', path: string, body?: object) =>
    http()[method](`/api/v1${path}`).set('cookie', cookie).set('origin', ORIGIN).send(body);
  return { send, get: (path: string) => http().get(`/api/v1${path}`).set('cookie', cookie) };
}

describe('inbox', () => {
  it('catches thoughts once per id, lists them oldest first and lets them go', async () => {
    const me = await as();
    const other = await as('Other');
    const a = randomUUID();
    await me.send('post', '/inbox', { id: a, text: '  Buy a birthday card ' }).expect(201);
    await me.send('post', '/inbox', { id: a, text: 'Buy a birthday card' }).expect(201);
    await me.send('post', '/inbox', { id: randomUUID(), text: 'Idea: sticker pack' }).expect(201);
    await me.send('post', '/inbox', { id: randomUUID(), text: '   ' }).expect(400);
    expect((await me.get('/inbox').expect(200)).body.items.map((i: { text: string }) => i.text)).toEqual(['Buy a birthday card', 'Idea: sticker pack']);

    await other.send('delete', `/inbox/${a}`).expect(204);
    await other.send('post', '/inbox', { id: a, text: 'Mine now' }).expect(404);
    expect((await me.get('/inbox')).body.items).toHaveLength(2);
    await me.send('delete', `/inbox/${a}`).expect(204);
    expect((await me.get('/inbox')).body.items).toHaveLength(1);
  });
});

describe('weekly reset', () => {
  it('saves up to three priorities per Monday and the finish time', async () => {
    const me = await as();
    expect((await me.get('/resets/2026-12-21').expect(200)).body).toEqual({ weekStart: '2026-12-21', priorities: [], finishedAt: null });
    await me.get('/resets/2026-12-22').expect(400);
    await me.send('put', '/resets/2026-12-21', { priorities: ['a', 'b', 'c', 'd'], finished: false }).expect(400);

    const saved = (await me.send('put', '/resets/2026-12-21', { priorities: ['Ship the playtest', '', 'Publish devlog'], finished: true }).expect(200)).body;
    expect(saved.priorities).toEqual(['Ship the playtest', 'Publish devlog']);
    expect(saved.finishedAt).not.toBeNull();
    expect((await me.get('/resets/2026-12-21')).body.priorities).toEqual(['Ship the playtest', 'Publish devlog']);
    expect((await (await as('Other')).get('/resets/2026-12-21')).body.priorities).toEqual([]);
  });
});
