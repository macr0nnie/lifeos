import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { ORIGIN, signedInUser, useApp } from './helpers';

const t = useApp();

async function as(name?: string) {
  const { cookie } = await signedInUser(name);
  const http = () => request(t.app.getHttpServer());
  return {
    post: async (path: string, body: object) => { const id = randomUUID(); await http().post(`/api/v1${path}`).set('cookie', cookie).set('origin', ORIGIN).send({ id, ...body }).expect(201); return id; },
    remove: (path: string) => http().delete(`/api/v1${path}`).set('cookie', cookie).set('origin', ORIGIN).expect(204),
    find: async (q: string) => (await http().get('/api/v1/search').query({ q }).set('cookie', cookie).expect(200)).body.hits as { kind: string; id: string; title: string; date: string | null }[],
    get: (path: string) => http().get(`/api/v1${path}`).set('cookie', cookie),
  };
}

describe('search', () => {
  it('finds every kind of item by the words in its title', async () => {
    const me = await as();
    await me.post('/tasks', { title: 'Buy moss for the diorama', dueDate: '2026-12-18' });
    await me.post('/calendar/events', { title: 'Moss Hollow playtest', date: '2026-12-20', startTime: '10:00', endTime: '11:00' });
    await me.post('/projects', { name: 'Moss Hollow', color: 'green' });
    await me.post('/content', { title: 'Devlog: moss shader' });
    await me.post('/learning/items', { title: 'Moss care', kind: 'video' });
    await me.post('/downtime/items', { title: 'Moss', kind: 'manga' });
    const hits = await me.find('MOSS');
    expect(hits.map((h) => h.kind).sort()).toEqual(['content', 'event', 'learning', 'media', 'project', 'task']);
    expect(hits.slice(-2).map((h) => h.title).sort()).toEqual(['Buy moss for the diorama', 'Devlog: moss shader']);
    expect(hits.find((h) => h.kind === 'event')!.date).toBe('2026-12-20');
    expect((await me.find('playtest moss')).map((h) => h.kind)).toEqual(['event']);
  });

  it('keeps to your own rows, skips deleted ones and takes % and _ as they are', async () => {
    const me = await as();
    const id = await me.post('/tasks', { title: 'Save 100% of it' });
    await me.post('/tasks', { title: 'Save 1000 of it' });
    expect((await me.find('100%')).map((h) => h.title)).toEqual(['Save 100% of it']);
    expect(await me.find('_')).toEqual([]);
    expect(await (await as('Other')).find('save')).toEqual([]);
    await me.remove(`/tasks/${id}`);
    expect(await me.find('100%')).toEqual([]);
    await me.get('/search?q=%20').expect(400);
    await request(t.app.getHttpServer()).get('/api/v1/search?q=save').expect(401);
  });
});
