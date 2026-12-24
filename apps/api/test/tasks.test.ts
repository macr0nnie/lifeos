import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { schema } from '@lifeos/db';
import { ORIGIN, db, signedInUser, useApp } from './helpers';

const t = useApp();
const TODAY = '2026-12-16';

async function as(name?: string) {
  const { cookie, user } = await signedInUser(name);
  const http = () => request(t.app.getHttpServer());
  const send = (method: 'post' | 'patch' | 'delete', path: string, body?: object) =>
    http()[method](`/api/v1${path}`).set('cookie', cookie).set('origin', ORIGIN).send(body);
  return { user, get: (path: string) => http().get(`/api/v1${path}`).set('cookie', cookie), post: send.bind(null, 'post'), patch: send.bind(null, 'patch'), del: send.bind(null, 'delete') };
}

describe('tasks', () => {
  it('creates, lists, edits and deletes', async () => {
    const me = await as();
    const id = randomUUID();
    const created = await me.post('/tasks', { id, title: 'Renew library card', dueDate: TODAY }).expect(201);
    expect(created.body).toMatchObject({ id, title: 'Renew library card', status: 'todo', priority: 'normal', dueDate: TODAY });

    await me.patch(`/tasks/${id}`, { status: 'doing', notes: 'Bring ID' }).expect(200);
    expect((await me.get('/tasks').expect(200)).body.tasks).toMatchObject([{ id, status: 'doing', notes: 'Bring ID' }]);

    await me.del(`/tasks/${id}`).expect(204);
    expect((await me.get('/tasks')).body.tasks).toEqual([]);
  });

  it('returns the stored task when the same id is sent twice', async () => {
    const me = await as();
    const id = randomUUID();
    await me.post('/tasks', { id, title: 'First' }).expect(201);
    expect((await me.post('/tasks', { id, title: 'Second' }).expect(201)).body.title).toBe('First');
  });

  it('pays XP once and never through a plain edit', async () => {
    const me = await as();
    const id = randomUUID();
    await me.post('/tasks', { id, title: 'Fix jump bug', priority: 'urgent', estimateMinutes: 45 });
    await me.patch(`/tasks/${id}`, { status: 'done' }).expect(400);

    expect((await me.post(`/tasks/${id}/complete`, { today: TODAY }).expect(200)).body).toMatchObject({ task: { status: 'done' }, xp: 25, next: null });
    expect((await me.post(`/tasks/${id}/complete`, { today: TODAY }).expect(200)).body.xp).toBe(0);
    await me.post(`/tasks/${id}/reopen`).expect(200);
    expect((await me.post(`/tasks/${id}/complete`, { today: TODAY })).body.xp).toBe(0);

    const ledger = await db.select().from(schema.xpLedger).where(eq(schema.xpLedger.userId, me.user.id));
    expect(ledger.map((r) => r.amount)).toEqual([25]);
  });

  it('creates the next copy of a repeating task once, after today', async () => {
    const me = await as();
    const id = randomUUID();
    await me.post('/tasks', { id, title: 'Water plants', dueDate: '2026-12-10', repeatEvery: 3, repeatUnit: 'day' });
    const [a, b] = await Promise.all([me.post(`/tasks/${id}/complete`, { today: TODAY }), me.post(`/tasks/${id}/complete`, { today: TODAY })]);
    const nexts = [a.body.next, b.body.next].filter(Boolean);
    expect(nexts).toHaveLength(1);
    expect(nexts[0]).toMatchObject({ title: 'Water plants', status: 'todo', dueDate: '2026-12-19', repeatEvery: 3 });
  });

  it("keeps one person's tasks and projects away from another", async () => {
    const owner = await as('Owner');
    const other = await as('Other');
    const projectId = randomUUID();
    const taskId = randomUUID();
    await owner.post('/projects', { id: projectId, name: 'Moss Hollow' }).expect(201);
    await owner.post('/tasks', { id: taskId, title: 'Secret', projectId }).expect(201);

    expect((await other.get('/tasks')).body.tasks).toEqual([]);
    await other.patch(`/tasks/${taskId}`, { title: 'Mine now' }).expect(404);
    await other.post(`/tasks/${taskId}/complete`, { today: TODAY }).expect(404);
    await other.post('/tasks', { id: randomUUID(), title: 'x', projectId }).expect(404);
  });

  it('reuses a project with the same name', async () => {
    const me = await as();
    const a = await me.post('/projects', { id: randomUUID(), name: 'Home', color: 'green' }).expect(201);
    const b = await me.post('/projects', { id: randomUUID(), name: 'home' }).expect(201);
    expect(b.body.id).toBe(a.body.id);
  });

  it('records writes for phone sync', async () => {
    const me = await as();
    const id = randomUUID();
    await me.post('/tasks', { id, title: 'Sync me' });
    await me.del(`/tasks/${id}`);
    const rows = await db.select().from(schema.syncChanges).where(eq(schema.syncChanges.entityId, id)).orderBy(schema.syncChanges.seq);
    expect(rows.map((r) => r.op)).toEqual(['upsert', 'delete']);
  });
});

describe('routines', () => {
  it('creates, marks done, undoes it and deletes', async () => {
    const me = await as();
    const id = randomUUID();
    expect((await me.post('/routines', { id, name: 'Laundry', everyDays: 7 }).expect(201)).body)
      .toMatchObject({ id, name: 'Laundry', everyDays: 7, areaId: null, weekdays: null, monthDay: null, movedTo: null, lastDoneOn: null });
    await me.patch(`/routines/${id}`, { movedTo: '2026-12-18' }).expect(200);
    await me.post(`/routines/${id}/done`, { today: '2026-12-08' }).expect(200);
    expect((await me.post(`/routines/${id}/done`, { today: TODAY }).expect(200)).body).toMatchObject({ lastDoneOn: TODAY, movedTo: null });
    expect((await me.get(`/routines/${id}/log`)).body.days).toEqual([TODAY, '2026-12-08']);
    expect((await me.post(`/routines/${id}/undo-done`, { day: TODAY, movedTo: '2026-12-18' }).expect(200)).body).toMatchObject({ lastDoneOn: '2026-12-08', movedTo: '2026-12-18' });
    await me.del(`/routines/${id}`).expect(204);
    expect((await me.get('/routines')).body.routines).toEqual([]);
  });

  it('keeps routines when their area is deleted', async () => {
    const me = await as();
    const [area, id] = [randomUUID(), randomUUID()];
    await me.post('/routine-areas', { id: area, name: 'Computer', icon: 'computer' }).expect(201);
    await me.patch(`/routine-areas/${area}`, { icon: 'nope' }).expect(400);
    expect((await me.patch(`/routine-areas/${area}`, { name: 'Laptop', icon: 'games' }).expect(200)).body).toEqual({ id: area, name: 'Laptop', icon: 'games' });
    await me.post('/routines', { id, name: 'Back up photos', everyDays: 30, areaId: area }).expect(201);
    await me.patch(`/routines/${id}`, { weekdays: [0], monthDay: 1 }).expect(400);
    await me.del(`/routine-areas/${area}`).expect(204);
    expect((await me.get('/routines')).body).toMatchObject({ routines: [{ id, areaId: null }], areas: [] });
  });

  it("never touches another person's routines or areas", async () => {
    const [me, other] = [await as(), await as('Other')];
    const [area, id] = [randomUUID(), randomUUID()];
    await me.post('/routine-areas', { id: area, name: 'Career' });
    await me.post('/routines', { id, name: 'Update resume', everyDays: 90, areaId: area });
    await other.post('/routines', { id: randomUUID(), name: 'x', everyDays: 7, areaId: area }).expect(404);
    await other.patch(`/routine-areas/${area}`, { name: 'x' }).expect(404);
    await other.del(`/routine-areas/${area}`).expect(404);
    await other.patch(`/routines/${id}`, { name: 'x' }).expect(404);
    await other.post(`/routines/${id}/done`, { today: TODAY }).expect(404);
    await other.post(`/routines/${id}/undo-done`, { day: TODAY, movedTo: null }).expect(404);
    expect((await other.get(`/routines/${id}/log`)).body.days).toEqual([]);
  });
});
