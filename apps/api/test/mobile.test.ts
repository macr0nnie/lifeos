import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { schema } from '@lifeos/db';
import { useApp, signedInUser, ORIGIN, db } from './helpers';

const today = new Date().toISOString().slice(0, 10);
const route = '/api/v1/mobile';
describe('native pairing and offline replay', () => {
  const ref = useApp();
  async function paired() {
    const auth = await signedInUser();
    const a = request(ref.app.getHttpServer());
    const { body } = await a.post(route + '/pair-code').set('Cookie', auth.cookie).set('Origin', ORIGIN).expect(200);
    const { body: mobile } = await a.post(route + '/pair-exchange').send({ code: body.code }).expect(200);
    return { a, auth, code: body.code, mobile, bearer: 'Bearer ' + mobile.token };
  }
  it('requires browser CSRF and issues one-use, scope-limited, revocable native tokens', async () => {
    const a = request(ref.app.getHttpServer());
    await a.post(route + '/pair-code').set('Origin', ORIGIN).expect(401);
    const { auth, code, mobile, bearer } = await paired();
    await a.post(route + '/pair-exchange').send({ code }).expect(401);
    await a.post(route + '/pair-code').set('Cookie', auth.cookie).expect(403);
    await a.post(route + '/pair-code').set('Authorization', bearer).set('Origin', ORIGIN).expect(401);
    await a.post(route + '/PAIR-CODE/').set('Authorization', bearer).expect(403);
    await a.get('/api/v1/tasks').set('Authorization', bearer).expect(401);
    await a.get('/api/v1/tasks').set('Cookie', 'lifeos_session=' + mobile.token).expect(401);
    await a.get(route + '/snapshot').query({ today }).set('Authorization', bearer).expect(200);
    await a.get(route + '/snapshot').query({ today }).set('Cookie', auth.cookie).expect(401);
    await a.post(route + '/revoke').set('Authorization', bearer).expect(200);
    await a.get(route + '/snapshot').query({ today }).set('Authorization', bearer).expect(401);
  });
  it('replays task operations atomically, rejects a changed replay, and uses browser logout all', async () => {
    const { a, auth, bearer } = await paired();
    const id = crypto.randomUUID();
    const post = (body: unknown) => a.post(route + '/ops').set('Authorization', bearer).send(body);
    await post({ id: crypto.randomUUID(), command: { type: 'task.create', task: { id, title: 'one', dueDate: today, repeatEvery: 1, repeatUnit: 'day' } } }).expect(200);
    const op = { id: crypto.randomUUID(), command: { type: 'task.complete', taskId: id, today, expectedStatus: 'todo' } };
    const [first, retry] = await Promise.all([post(op).expect(200), post(op).expect(200)]);
    expect(first.body).toEqual(retry.body);
    expect((await db.select().from(schema.tasks).where(eq(schema.tasks.userId, auth.user.id)))).toHaveLength(2);
    expect((await db.select().from(schema.xpLedger).where(eq(schema.xpLedger.userId, auth.user.id)))).toHaveLength(1);
    await post({ ...op, command: { type: 'task.reopen', taskId: id, expectedStatus: 'done' } }).expect(409);
    await a.post('/api/v1/auth/logout-all').set('Origin', ORIGIN).set('Cookie', auth.cookie).expect(200);
    await a.get(route + '/snapshot').query({ today }).set('Authorization', bearer).expect(401);
  });
  it('sends routines, so the phone can remind about them', async () => {
    const { a, auth, bearer } = await paired();
    await a.post('/api/v1/routines').set('Origin', ORIGIN).set('Cookie', auth.cookie).send({ id: crypto.randomUUID(), name: 'Bins', everyDays: 7 }).expect(201);
    const { body } = await a.get(route + '/snapshot').query({ today }).set('Authorization', bearer).expect(200);
    expect(body.routines).toEqual([expect.objectContaining({ name: 'Bins', everyDays: 7, lastDoneOn: null })]);
  });
  it('does not overwrite a day logged elsewhere', async () => {
    const { a, auth, bearer } = await paired();
    const id = crypto.randomUUID();
    await a.post('/api/v1/habits').set('Origin', ORIGIN).set('Cookie', auth.cookie)
      .send({ id, name: 'Water', kind: 'amount', target: 5, unit: 'bottle', step: 1, schedule: 'daily', startDate: today }).expect(201);
    await a.put('/api/v1/habits/' + id + '/days/' + today).set('Origin', ORIGIN).set('Cookie', auth.cookie).send({ today, value: 2 }).expect(200);
    const post = (body: unknown) => a.post(route + '/ops').set('Authorization', bearer).send(body);
    const command = { type: 'habit.setDay', habitId: id, date: today, today, value: 1, expectedValue: 0 };
    await post({ id: crypto.randomUUID(), command }).expect(409);
    const update = { id: crypto.randomUUID(), command: { ...command, value: 3, expectedValue: 2 } };
    const first = await post(update).expect(200);
    expect((await post(update).expect(200)).body).toEqual(first.body);
  });
});
