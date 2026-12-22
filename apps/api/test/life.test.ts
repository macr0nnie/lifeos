import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { ORIGIN, signedInUser, useApp } from './helpers';

const t = useApp();
const today = '2026-12-16';

async function as(name?: string) {
  const { cookie } = await signedInUser(name);
  const http = () => request(t.app.getHttpServer());
  const send = (method: 'patch' | 'post' | 'put' | 'delete', path: string, body?: object) =>
    http()[method](`/api/v1${path}`).set('cookie', cookie).set('origin', ORIGIN).send(body);
  return { send, get: async (path: string) => (await http().get(`/api/v1${path}`).set('cookie', cookie).expect(200)).body };
}

describe('content', () => {
  it('moves a piece through the pipeline and keeps its numbers', async () => {
    const me = await as();
    const id = randomUUID();
    await me.send('post', '/content', { id, title: 'Devlog #4', dueDate: '2026-12-18' }).expect(201);
    await me.send('patch', `/content/${id}`, { checklist: [true, true, false] }).expect(200);
    const out = (await me.send('patch', `/content/${id}`, { stage: 'published', publishedOn: today }).expect(200)).body;
    expect(out).toMatchObject({ stage: 'published', publishedOn: today, checklist: [true, true, false], kind: 'video' });
    expect((await me.send('patch', `/content/${id}`, { stats: { views: 1200, subscribers: 14 } }).expect(200)).body.stats).toEqual({ views: 1200, subscribers: 14 });
    expect((await me.send('patch', `/content/${id}`, { stage: 'ready' }).expect(200)).body.publishedOn).toBeNull();
    await me.send('patch', `/content/${id}`, { stats: { views: -1 } }).expect(400);
    await (await as('Other')).send('delete', `/content/${id}`).expect(404);
    expect((await me.get('/content')).pieces).toHaveLength(1);
  });
});

describe('learning', () => {
  it('records study days, starts saved items and keeps topics and goals', async () => {
    const me = await as();
    const id = randomUUID();
    await me.send('post', '/learning/items', { id, title: 'SQL for Data Science', kind: 'course', provider: 'Coursera', url: 'https://www.coursera.org/learn/sql' }).expect(201);
    await me.send('put', `/learning/items/${id}/days`, { date: today, worked: true }).expect(200);
    await me.send('put', `/learning/items/${id}/days`, { date: '2026-12-15', worked: true }).expect(200);
    await me.send('put', `/learning/items/${id}/days`, { date: '2026-12-15', worked: false }).expect(200);
    const topic = randomUUID();
    await me.send('post', '/learning/topics', { id: topic, name: 'Shaders' }).expect(201);
    await me.send('patch', `/learning/topics/${topic}`, { column: 'now' }).expect(200);
    await me.send('put', '/learning/prefs', { targetRole: 'Gameplay programmer', studyDaysGoal: 5 }).expect(200);
    const data = await me.get('/learning');
    expect(data.items[0].status).toBe('active');
    expect(data.days).toEqual([{ itemId: id, date: today }]);
    expect(data.topics).toEqual([{ id: topic, name: 'Shaders', column: 'now' }]);
    expect([data.targetRole, data.studyDaysGoal]).toEqual(['Gameplay programmer', 5]);
    await (await as('Other')).send('put', `/learning/items/${id}/days`, { date: today, worked: true }).expect(404);
  });
});

describe('health', () => {
  it('logs workouts, mood check-ins and typed-in daily numbers', async () => {
    const me = await as();
    await me.send('post', '/health-data/workouts', { id: randomUUID(), date: today, kind: 'gym', focus: 'Legs' }).expect(201);
    await me.send('post', '/health-data/moods', { id: randomUUID(), at: '2026-12-16T09:30:00Z', date: today, hour: 9, energy: 4, pleasant: 5, tags: ['motivated'] }).expect(201);
    await me.send('post', '/health-data/moods', { id: randomUUID(), at: '2026-12-16T09:30:00Z', date: today, hour: 9, energy: 6, pleasant: 3 }).expect(400);
    await me.send('put', `/health-data/metrics/${today}/sleep_minutes`, { value: 440 }).expect(200);
    await me.send('put', `/health-data/metrics/${today}/sleep_minutes`, { value: 450 }).expect(200);
    await me.send('put', `/health-data/metrics/${today}/sleep_minutes`, { value: 2000 }).expect(400);
    await me.send('put', `/health-data/metrics/${today}/blood`, { value: 1 }).expect(400);
    await me.send('put', `/health-data/metrics/${today}/steps`, { value: 7680 }).expect(200);
    await me.send('put', `/health-data/metrics/${today}/steps`, { value: null }).expect(200);
    const data = await me.get(`/health-data?today=${today}`);
    expect(data.workouts).toMatchObject([{ kind: 'gym', focus: 'Legs' }]);
    expect(data.moods).toMatchObject([{ energy: 4, pleasant: 5, tags: ['motivated'] }]);
    expect(data.metrics).toEqual([{ date: today, kind: 'sleep_minutes', value: 450 }]);
    expect((await (await as('Other')).get(`/health-data?today=${today}`)).workouts).toEqual([]);
  });
});

describe('meals', () => {
  it('saves links to try and your own recipes, then rates them', async () => {
    const me = await as();
    const found = randomUUID();
    await me.send('post', '/recipes', { id: found, name: 'Creamy tomato pasta', url: 'https://www.bbcgoodfood.com/recipes/creamy-tomato-pasta' }).expect(201);
    expect((await me.send('post', '/recipes', { id: randomUUID(), name: 'Miso soup', mine: true, steps: ['Warm stock', 'Whisk in miso'], ingredients: ['miso', 'tofu'] }).expect(201)).body.status).toBe('tried');
    await me.send('post', '/recipes', { id: randomUUID(), name: 'Bad', url: 'javascript:alert(1)' }).expect(400);
    expect((await me.send('patch', `/recipes/${found}`, { status: 'tried', rating: 4, favourite: true }).expect(200)).body).toMatchObject({ status: 'tried', rating: 4, favourite: true });
    await me.send('patch', `/recipes/${found}`, { rating: 6 }).expect(400);
    expect((await me.get('/recipes')).recipes).toHaveLength(2);
  });
});
