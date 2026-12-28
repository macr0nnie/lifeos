import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { addDays, type Task } from '@lifeos/shared';
import { schema } from '@lifeos/db';
import { db, ORIGIN, signedInUser, useApp } from './helpers';

const t = useApp();

async function as(name?: string) {
  const { cookie } = await signedInUser(name);
  const http = () => request(t.app.getHttpServer());
  const send = (method: 'patch' | 'post' | 'delete', path: string, body?: object) =>
    http()[method](`/api/v1${path}`).set('cookie', cookie).set('origin', ORIGIN).send(body);
  return { send, get: (path: string) => http().get(`/api/v1${path}`).set('cookie', cookie) };
}

describe('calendar', () => {
  it('creates, lists by range, edits and deletes events', async () => {
    const me = await as();
    const id = randomUUID();
    await me.send('post', '/calendar/events', { id, title: 'Dentist', date: '2026-12-16', startTime: '14:30', endTime: '15:30' }).expect(201);
    await me.send('post', '/calendar/events', { id: randomUUID(), title: 'Christmas break', date: '2026-12-24', endDate: '2027-01-03', showCountdown: true }).expect(201);
    await me.send('post', '/calendar/events', { id: randomUUID(), title: 'Bad', date: '2026-12-16', startTime: '15:00', endTime: '14:00' }).expect(400);

    const titles = async (from: string, to: string) => (await me.get(`/calendar/events?from=${from}&to=${to}`).expect(200)).body.events.map((e: { title: string }) => e.title);
    expect(await titles('2026-12-14', '2026-12-20')).toEqual(['Dentist']);
    expect(await titles('2026-12-28', '2027-01-03')).toEqual(['Christmas break']);
    expect(await titles('2027-01-04', '2027-01-10')).toEqual([]);

    expect((await me.send('patch', `/calendar/events/${id}`, { startTime: '16:00', endTime: '17:00' }).expect(200)).body.startTime).toBe('16:00');
    await me.send('patch', `/calendar/events/${id}`, { endTime: '15:00' }).expect(400);
    await (await as('Other')).send('delete', `/calendar/events/${id}`).expect(404);
    await me.send('delete', `/calendar/events/${id}`).expect(204);
    expect(await titles('2026-12-14', '2026-12-20')).toEqual([]);
  });

  it('imports an .ics file as read-only copies and replaces them on re-import', async () => {
    const me = await as();
    const events = [
      { uid: 'a', title: 'Christmas Day', date: '2026-12-25', endDate: null, startTime: null, endTime: null },
      { uid: 'b', title: 'New Year', date: '2027-01-01', endDate: null, startTime: null, endTime: null },
      { uid: 'b', title: 'New Year duplicate', date: '2027-01-01', endDate: null, startTime: null, endTime: null },
    ];
    expect((await me.send('post', '/calendar/import', { file: 'US holidays.ics', events }).expect(200)).body.imported).toBe(2);
    expect((await me.send('post', '/calendar/import', { file: 'US holidays.ics', events: events.slice(0, 1) }).expect(200)).body.imported).toBe(1);
    expect((await me.get('/calendar/files').expect(200)).body.files).toEqual([{ file: 'US holidays.ics', count: 1 }]);

    const [xmas] = (await me.get('/calendar/events?from=2026-12-25&to=2026-12-25')).body.events;
    expect(xmas).toMatchObject({ title: 'Christmas Day', sourceFile: 'US holidays.ics' });
    await me.send('patch', `/calendar/events/${xmas.id}`, { title: 'Mine' }).expect(400);
    await me.send('delete', `/calendar/events/${xmas.id}`).expect(400);

    await me.send('delete', `/calendar/files/${encodeURIComponent('US holidays.ics')}`).expect(204);
    expect((await me.get('/calendar/files')).body.files).toEqual([]);
  });

  it('makes a task of each upcoming Coursera deadline, once, and moves it only when the deadline moves', async () => {
    const me = await as();
    const day = (n: number) => addDays(new Date().toISOString().slice(0, 10), n);
    const due = (uid: string, date: string) => ({ uid, title: `Quiz ${uid}`, date, endDate: null, startTime: '23:59', endTime: '23:59' });
    const load = (file: string, ...events: object[]) => me.send('post', '/calendar/import', { file, events }).expect(200);
    const tasks = async () => Object.fromEntries(((await me.get('/tasks').expect(200)).body.tasks as Task[]).map((x) => [x.title, x]));

    await load('Holidays.ics', due('x', day(3)));
    await load('coursera.ics', due('old', day(-9)), due('a', day(3)), due('b', day(4)), due('c', day(5)));
    await db.delete(schema.tasks); // as if the calendar was synced before deadlines became tasks
    await load('coursera.ics', due('old', day(-9)), due('a', day(3)), due('b', day(4)), due('c', day(5)));
    let list = await tasks();
    expect(Object.keys(list).sort()).toEqual(['Quiz a', 'Quiz b', 'Quiz c']);
    expect(list['Quiz a']).toMatchObject({ dueDate: day(3), dueTime: '23:59', source: 'coursera', status: 'todo' });

    await me.send('patch', `/tasks/${list['Quiz a']!.id}`, { dueDate: day(1) }).expect(200);
    await me.send('post', `/tasks/${list['Quiz b']!.id}/complete`, { today: day(0) }).expect(200);
    await me.send('delete', `/tasks/${list['Quiz c']!.id}`).expect(204);
    await load('coursera.ics', due('a', day(3)), due('b', day(4)), due('c', day(5)));
    expect((await tasks())['Quiz a']!.dueDate).toBe(day(1)); // your own move stays

    await load('coursera.ics', due('a', day(10)), due('b', day(11)), due('c', day(12)));
    list = await tasks();
    expect(Object.keys(list).sort()).toEqual(['Quiz a', 'Quiz b']);
    expect(list['Quiz a']!.dueDate).toBe(day(10));
    expect(list['Quiz b']).toMatchObject({ dueDate: day(4), status: 'done' });
  });
});
