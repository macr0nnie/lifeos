import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { schema } from '@lifeos/db';
import { ORIGIN, signedInUser, useApp, db } from './helpers';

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

describe('weekly life review', () => {
  it('requires a session and scopes bounded metrics, study and project completion to the owner and local week', async () => {
    const me = await signedInUser('Review owner');
    const other = await signedInUser('Other owner');
    const path = '/api/v1/weekly-life-review?today=2026-12-28&timeZone=America%2FNew_York';
    const http = () => request(t.app.getHttpServer());
    await http().get(path).expect(401);
    await http().get('/api/v1/weekly-life-review?today=2026-12-28&timeZone=invalid').set('cookie', me.cookie).expect(400);
    await db.insert(schema.dailyMetrics).values([
      { userId: me.user.id, date: '2026-12-21', kind: 'sleep_minutes', value: 420 },
      { userId: me.user.id, date: '2026-12-22', kind: 'sleep_minutes', value: 480 },
      { userId: me.user.id, date: '2026-12-21', kind: 'screen_minutes', value: 0 },
      { userId: me.user.id, date: '2026-12-28', kind: 'steps', value: 1000 },
      { userId: other.user.id, date: '2026-12-21', kind: 'steps', value: 9000 },
    ]);
    const project = randomUUID();
    const item = randomUUID();
    await db.insert(schema.projects).values({ id: project, userId: me.user.id, name: 'Demo project', color: 'mauve' });
    await db.insert(schema.learningItems).values({ id: item, userId: me.user.id, title: 'Demo course', kind: 'course' });
    await db.insert(schema.studyDays).values({ itemId: item, userId: me.user.id, date: '2026-12-21' });
    await db.insert(schema.tasks).values([
      { id: randomUUID(), userId: me.user.id, projectId: project, title: 'Sunday completed', status: 'done', completedAt: new Date('2026-12-28T02:30:00Z') },
      { id: randomUUID(), userId: me.user.id, projectId: project, title: 'Monday completed', status: 'done', completedAt: new Date('2026-12-28T06:00:00Z') },
    ]);
    const review = (await http().get(path).set('cookie', me.cookie).expect(200)).body;
    expect(review.current).toMatchObject({ start: '2026-12-21', studyDays: 1, projectTasks: 1, projects: [{ id: project, name: 'Demo project', count: 1 }] });
    expect(review.current.metrics).toEqual([{ kind: 'sleep_minutes', days: 2, average: 450 }, { kind: 'steps', days: 0, average: null }, { kind: 'screen_minutes', days: 1, average: 0 }]);
    expect((await http().get(path).set('cookie', other.cookie).expect(200)).body.current).toMatchObject({ projectTasks: 0, studyDays: 0, projects: [] });
  });
});
