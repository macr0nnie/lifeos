import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { schema } from '@lifeos/db';
import { describe, expect, it, vi } from 'vitest';
import { db, ORIGIN, signedInUser, useApp } from './helpers';

const t = useApp();
const today = '2026-12-16';

async function as(name?: string) {
  const { cookie } = await signedInUser(name);
  const http = () => request(t.app.getHttpServer());
  const send = (method: 'patch' | 'post' | 'put' | 'delete', path: string, body?: object) =>
    http()[method](`/api/v1${path}`).set('cookie', cookie).set('origin', ORIGIN).send(body);
  const upload = (name: string, body: Buffer) => http().post('/api/v1/gym-plans/images').set('cookie', cookie).set('origin', ORIGIN).attach('file', body, name);
  const status = async (path: string) => (await http().get(`/api/v1${path}`).set('cookie', cookie)).status;
  return { send, upload, status, get: async (path: string) => (await http().get(`/api/v1${path}`).set('cookie', cookie).expect(200)).body };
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
    expect(data.metrics).toEqual([{ date: today, kind: 'sleep_minutes', value: 450, source: 'typed' }]);
    expect((await (await as('Other')).get(`/health-data?today=${today}`)).workouts).toEqual([]);
  });
});

describe('training', () => {
  const now = new Date().toISOString().slice(0, 10);
  const back = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

  it('ticks the gym habit with the sessions, and keeps notes', async () => {
    const me = await as();
    const habit = randomUUID(), other = randomUUID();
    const first = randomUUID(), second = randomUUID(), old = randomUUID();
    const gym = (id: string, date: string) => me.send('post', '/health-data/workouts', { id, date, kind: 'gym', focus: 'Legs' }).expect(201);
    const values = async () => Object.fromEntries((await me.get(`/habits?today=${now}`)).days.map((d: { habitId: string; date: string; value: number }) => [`${d.habitId === habit ? 'gym' : 'other'} ${d.date}`, d.value]));

    await gym(old, back(2));
    await me.send('post', '/habits', { id: habit, name: 'Go to gym', kind: 'check', schedule: 'weekly', timesPerWeek: 3, startDate: back(3), onHealth: true, autoFrom: 'gym' }).expect(201);
    await me.send('post', '/habits', { id: other, name: 'Vitamins', kind: 'check', schedule: 'daily', startDate: back(3), onHealth: true }).expect(201);
    expect(await values()).toEqual({ [`gym ${back(2)}`]: 1 }); // sessions from before the habit count

    await gym(randomUUID(), back(5));
    await me.send('patch', `/habits/${habit}`, { startDate: back(6) }).expect(200);
    expect(await values()).toEqual({ [`gym ${back(2)}`]: 1, [`gym ${back(5)}`]: 1 }); // so do those a new start date takes in

    await me.send('post', '/health-data/workouts', { id: randomUUID(), date: now, kind: 'yoga' }).expect(201);
    expect(await values()).toEqual({ [`gym ${back(2)}`]: 1, [`gym ${back(5)}`]: 1 });
    await gym(first, now);
    await gym(second, now);
    expect(await values()).toMatchObject({ [`gym ${now}`]: 1 });
    await me.send('delete', `/health-data/workouts/${first}`).expect(204);
    expect(await values()).toMatchObject({ [`gym ${now}`]: 1 });
    await me.send('delete', `/health-data/workouts/${second}`).expect(204);
    expect(await values()).toMatchObject({ [`gym ${now}`]: 0 });
    await gym(randomUUID(), back(20)); // too old for a habit day: still logged, nothing ticked
    expect(Object.keys(await values())).toHaveLength(3);

    expect((await me.send('patch', `/health-data/workouts/${old}`, { note: ' felt strong ' }).expect(200)).body.note).toBe('felt strong');
    expect((await me.send('patch', `/health-data/workouts/${old}`, { note: '' }).expect(200)).body.note).toBeNull();
    await (await as('Other')).send('patch', `/health-data/workouts/${old}`, { note: 'x' }).expect(404);
    await me.send('post', '/habits', { id: randomUUID(), name: 'Bad', kind: 'amount', target: 2, unit: 'l', step: 1, schedule: 'daily', startDate: now, autoFrom: 'gym' }).expect(400);
  });

  it('takes one workout choice a day, keeps detailed sessions, and is private to its owner', async () => {
    const me = await as();
    const other = await as('Other');
    const habit = randomUUID();
    await me.send('post', '/habits', { id: habit, name: 'Gym', kind: 'check', schedule: 'daily', startDate: back(3), autoFrom: 'gym' }).expect(201);
    const set = (date: string, category: string, done: boolean) => me.send('put', `/health-data/checkins/${date}/${category}`, { done });
    const results = await Promise.all([set(now, 'gym', true).expect(200), set(now, 'gym', true).expect(200)]);
    expect(results[0].body.workouts[0].id).toBe(results[1].body.workouts[0].id);
    await set(now, 'pilates_yoga', true).expect(200);
    await set(back(1), 'pilates_yoga', true).expect(200);
    const all = await me.get(`/health-data?today=${now}`);
    expect(all.workouts).toHaveLength(2);
    expect(all.workouts.find((w: { date: string }) => w.date === now)).toMatchObject({ id: results[0].body.workouts[0].id, kind: 'yoga' });
    expect((await me.get(`/habits?today=${now}`)).days).toMatchObject([{ habitId: habit, date: now, value: 0 }]);
    expect((await other.get(`/health-data?today=${now}`)).workouts).toHaveLength(0);
    await set(now, 'gym', true).expect(200);
    await set(now, 'gym', false).expect(200);
    expect((await me.get(`/habits?today=${now}`)).days).toMatchObject([{ habitId: habit, date: now, value: 0 }]);
    expect((await me.get(`/health-data?today=${now}`)).workouts).toHaveLength(1);
    expect(await db.select().from(schema.xpLedger).where(eq(schema.xpLedger.sourceKey, `workout_day:${now}`))).toHaveLength(1);
    await Promise.all([set(back(1), 'gym', true).expect(200), set(back(1), 'pilates_yoga', true).expect(200)]);
    expect((await me.get(`/health-data?today=${now}`)).workouts.filter((w: { date: string }) => w.date === back(1))).toHaveLength(1);
    const legacy = randomUUID();
    await me.send('post', '/health-data/workouts', { id: legacy, date: back(2), kind: 'gym', focus: 'Arms', note: 'keep' }).expect(201);
    expect((await set(back(2), 'gym', true).expect(200)).body.workouts[0].id).toBe(legacy);
    await set(back(2), 'gym', false).expect(409);
    await set(back(2), 'pilates_yoga', true).expect(409);
    await me.send('post', '/health-data/workouts', { id: randomUUID(), date: back(3), kind: 'gym' }).expect(201);
    await me.send('post', '/health-data/workouts', { id: randomUUID(), date: back(3), kind: 'yoga' }).expect(201);
    await set(back(3), 'gym', true).expect(409);
    expect((await me.get(`/health-data?today=${now}`)).workouts.filter((w: { date: string }) => w.date === back(3))).toHaveLength(2);
    expect((await me.get(`/health-data?today=${now}`)).workouts).toEqual(expect.arrayContaining([expect.objectContaining({ id: legacy, focus: 'Arms', note: 'keep' })]));
    await set(now, 'arms', true).expect(400);
    await request(t.app.getHttpServer()).put(`/api/v1/health-data/checkins/${now}/gym`).set('origin', ORIGIN).send({ done: true }).expect(401);
  });

  it('keeps gym plans: videos and private pictures', async () => {
    const me = await as();
    const other = await as('Other');
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ title: '20 min legs' }), { status: 200 }));
    const video = (await me.send('post', '/gym-plans', { id: randomUUID(), url: 'https://youtu.be/abcDEF_12-3' }).expect(201)).body;
    expect(video).toMatchObject({ title: '20 min legs', youtubeId: 'abcDEF_12-3', fileId: null, focus: null });
    fetch.mockRejectedValue(new Error('offline'));
    expect((await me.send('post', '/gym-plans', { id: randomUUID(), url: 'https://youtu.be/abcDEF_12-4' }).expect(201)).body.title).toBe('YouTube video');
    fetch.mockClear();
    await me.send('post', '/gym-plans', { id: randomUUID(), url: 'https://example.com/watch?v=abcDEF_12-3' }).expect(400);
    expect(fetch).not.toHaveBeenCalled();
    fetch.mockRestore();

    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const image = (await me.upload('Push day.png', png).expect(201)).body;
    expect(image).toMatchObject({ title: 'Push day', youtubeId: null });
    await me.upload('plan.pdf', Buffer.from('%PDF-1.7')).expect(400);
    expect([await me.status(`/files/${image.fileId}`), await other.status(`/files/${image.fileId}`)]).toEqual([200, 404]);

    expect((await me.send('patch', `/gym-plans/${image.id}`, { focus: 'Arms' }).expect(200)).body.focus).toBe('Arms');
    await me.send('patch', `/gym-plans/${image.id}`, { focus: 'Nope' }).expect(400);
    await other.send('patch', `/gym-plans/${image.id}`, { title: 'x' }).expect(404);
    await other.send('delete', `/gym-plans/${image.id}`).expect(204);
    expect((await me.get('/gym-plans')).plans).toHaveLength(3);
    await me.send('delete', `/gym-plans/${image.id}`).expect(204);
    expect(await me.status(`/files/${image.fileId}`)).toBe(404);
    expect((await me.get('/gym-plans')).plans).toHaveLength(2);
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

  it('keeps a grocery list in order, private to its owner', async () => {
    const me = await as(), other = await as('Other');
    const [milk, eggs, tofu] = [randomUUID(), randomUUID(), randomUUID()];
    await me.send('post', '/groceries', { items: [{ id: milk, name: ' Milk ' }, { id: eggs, name: 'Eggs' }, { id: tofu, name: 'Tofu' }] }).expect(201);
    await me.send('post', '/groceries', { items: [{ id: randomUUID(), name: ' ' }] }).expect(400);
    expect((await me.send('patch', `/groceries/${milk}`, { done: true }).expect(200)).body).toEqual({ id: milk, name: 'Milk', done: true });
    await other.send('patch', `/groceries/${eggs}`, { done: true }).expect(404);
    await other.send('delete', '/groceries', { ids: [eggs] }).expect(204);
    expect((await other.get('/groceries')).items).toEqual([]);
    await me.send('delete', '/groceries', { ids: [milk] }).expect(204);
    expect((await me.get('/groceries')).items).toEqual([{ id: eggs, name: 'Eggs', done: false }, { id: tofu, name: 'Tofu', done: false }]);
  });
});

describe('XP from activities', () => {
  it('pays each category once, however often it is logged', async () => {
    const me = await as();
    const [course, piece, found, own, goal] = [randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    await me.send('post', '/learning/items', { id: course, title: 'SQL', kind: 'course' }).expect(201);
    await me.send('post', '/content', { id: piece, title: 'Devlog' }).expect(201);
    await me.send('post', '/recipes', { id: found, name: 'Pasta' }).expect(201);
    await me.send('post', '/recipes', { id: own, name: 'Soup', mine: true }).expect(201);
    await me.send('post', '/goals', { id: goal, name: 'Trip', targetCents: 100000 }).expect(201);
    for (let i = 0; i < 2; i++) {
      await me.send('put', `/learning/items/${course}/days`, { date: today, worked: true }).expect(200);
      await me.send('put', `/learning/items/${course}/days`, { date: today, worked: false }).expect(200);
      await me.send('post', '/health-data/workouts', { id: randomUUID(), date: today, kind: 'yoga' }).expect(201);
      await me.send('patch', `/content/${piece}`, { stage: 'published' }).expect(200);
      await me.send('patch', `/content/${piece}`, { stage: 'ready' }).expect(200);
      await me.send('patch', `/recipes/${found}`, { status: 'tried' }).expect(200);
      await me.send('patch', `/recipes/${own}`, { status: 'tried' }).expect(200);
      await me.send('post', `/goals/${goal}/deposits`, { id: randomUUID(), date: today, amountCents: 500 }).expect(201);
      await me.send('post', `/goals/${goal}/deposits`, { id: randomUUID(), date: '2026-12-15', amountCents: -100 }).expect(201);
    }
    expect((await me.get(`/xp?since=${new Date(Date.now() - 60_000).toISOString()}`)).categories)
      .toEqual({ vitality: 10, discipline: 0, intelligence: 10, creativity: 25, financial: 10, exploration: 10 });
  });
});
