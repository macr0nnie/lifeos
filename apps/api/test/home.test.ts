import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { APP_DEFAULTS, CALENDAR_DEFAULTS, NEW_ACCOUNT, WIDGETS } from '@lifeos/shared';
import { ORIGIN, signedInUser, useApp } from './helpers';

const t = useApp();
const today = new Date().toISOString().slice(0, 10);

async function as(name?: string) {
  const { cookie } = await signedInUser(name);
  const http = () => request(t.app.getHttpServer());
  const send = (method: 'put' | 'post' | 'delete', path: string, body?: object) =>
    http()[method](`/api/v1${path}`).set('cookie', cookie).set('origin', ORIGIN).send(body);
  return { send, get: (path: string) => http().get(`/api/v1${path}`).set('cookie', cookie) };
}

const layout = (items: { id: string; span: number; hidden?: boolean }[]) => ({ v: 2, items });

describe('home layout', () => {
  it('starts from the default, saves per breakpoint and refuses a stale save', async () => {
    const me = await as();
    const start = (await me.get('/home/layout?breakpoint=desktop').expect(200)).body;
    expect(start.version).toBe(0);
    expect(start.layout.items.map((i: { id: string }) => i.id)).toEqual(WIDGETS.map((w) => w.id));

    const mine = layout([{ id: 'habits', span: 12 }, { id: 'water', span: 12 }, { id: 'sleep', span: 4 }]);
    const saved = (await me.send('put', '/home/layout?breakpoint=desktop', { layout: mine, baseVersion: 0 }).expect(200)).body;
    expect(saved.version).toBe(1);
    expect(saved.layout.items.slice(0, 3)).toEqual([{ id: 'habits', span: 12, hidden: false }, { id: 'water', span: 6, hidden: false }, { id: 'sleep', span: 4, hidden: false }]);
    expect(saved.layout.items.slice(3).every((i: { hidden: boolean }) => i.hidden)).toBe(true);

    const stale = await me.send('put', '/home/layout?breakpoint=desktop', { layout: mine, baseVersion: 0 }).expect(409);
    expect(stale.body.error.details.version).toBe(1);
    expect((await me.get('/home/layout?breakpoint=phone')).body.version).toBe(0);

    await me.send('delete', '/home/layout?breakpoint=desktop').expect(204);
    expect((await me.get('/home/layout?breakpoint=desktop')).body.version).toBe(0);
    await me.send('put', '/home/layout?breakpoint=desktop', { layout: mine, baseVersion: 1 }).expect(409);
  });

  it('keeps a layout per page, apart from Home and from other users', async () => {
    const me = await as();
    const other = await as('Other');
    const url = '/home/layout?page=money&breakpoint=desktop';
    const start = (await me.get(url).expect(200)).body;
    expect(start.layout.items[0]).toMatchObject({ id: 'money.add', hidden: false });
    const items = [{ id: 'water', span: 3 }, { id: 'money.goals', span: 6 }, { id: 'money.year', span: 6, under: true }, { id: 'money.add', span: 12, hidden: true }];
    const saved = (await me.send('put', url, { layout: { v: 2, items }, baseVersion: 0 }).expect(200)).body;
    expect(saved.layout.items.slice(0, 4)).toMatchObject(items);
    expect((await me.get('/home/layout?breakpoint=desktop')).body.version).toBe(0);
    expect((await me.get('/page-layouts').expect(200)).body).toMatchObject([{ page: 'money', breakpoint: 'desktop', version: 1 }]);
    expect((await other.get('/page-layouts')).body).toEqual([]);
    await me.send('delete', url).expect(204);
    expect((await me.get('/page-layouts')).body).toEqual([]);
    await me.get('/home/layout?page=admin&breakpoint=desktop').expect(400);
  });

  it('refuses bad layouts and keeps users apart', async () => {
    const owner = await as('Owner');
    const other = await as('Other');
    await owner.send('put', '/home/layout?breakpoint=watch', { layout: layout([]), baseVersion: 0 }).expect(400);
    await owner.send('put', '/home/layout?breakpoint=desktop', { layout: layout([{ id: 'water', span: 3 }, { id: 'water', span: 4 }]), baseVersion: 0 }).expect(400);
    await owner.send('put', '/home/layout?breakpoint=desktop', { layout: layout([{ id: 'water', span: 3 }]), baseVersion: 0 }).expect(200);
    expect((await other.get('/home/layout?breakpoint=desktop')).body.version).toBe(0);
  });
});

describe('water preference', () => {
  it('links one of your own amount habits', async () => {
    const owner = await as('Owner');
    const other = await as('Other');
    const habit = async (who: typeof owner, body: object) => {
      const id = randomUUID();
      await who.send('post', '/habits', { id, name: 'Water', kind: 'check', schedule: 'daily', startDate: today, ...body }).expect(201);
      return id;
    };
    const water = await habit(owner, { kind: 'amount', target: 2, unit: 'bottles', step: 0.25 });
    expect((await owner.get('/preferences').expect(200)).body).toEqual({ waterHabitId: null, waterBottleMl: 500, calendar: CALENDAR_DEFAULTS, app: APP_DEFAULTS });
    await owner.send('put', '/preferences', { waterHabitId: await habit(owner, {}) }).expect(400);
    await owner.send('put', '/preferences', { waterHabitId: await habit(other, { kind: 'amount', target: 2, unit: 'l', step: 1 }) }).expect(400);
    await owner.send('put', '/preferences', { waterHabitId: water }).expect(200);
    expect((await owner.get('/preferences')).body).toEqual({ waterHabitId: water, waterBottleMl: 500, calendar: CALENDAR_DEFAULTS, app: APP_DEFAULTS });
    await owner.send('put', '/preferences', { waterBottleMl: 750 }).expect(200);
    await owner.send('put', '/preferences', { waterBottleMl: 20 }).expect(400);
    expect((await owner.get('/preferences')).body).toEqual({ waterHabitId: water, waterBottleMl: 750, calendar: CALENDAR_DEFAULTS, app: APP_DEFAULTS });
    const calendar = { ...CALENDAR_DEFAULTS, dayStart: 6, weekStart: 6 };
    await owner.send('put', '/preferences', { calendar }).expect(200);
    await owner.send('put', '/preferences', { calendar: { dayEnd: 7 } }).expect(400);
    await owner.send('put', '/preferences', { calendar: { gap: 45 } }).expect(200);
    expect((await owner.get('/preferences')).body).toEqual({ waterHabitId: water, waterBottleMl: 750, calendar: { ...calendar, gap: 45 }, app: APP_DEFAULTS });
    expect((await other.get('/preferences')).body.calendar).toEqual(CALENDAR_DEFAULTS);
    await owner.send('put', '/preferences', { waterHabitId: null, calendar: CALENDAR_DEFAULTS }).expect(200);
    expect((await owner.get('/preferences')).body).toEqual({ waterHabitId: null, waterBottleMl: 750, calendar: CALENDAR_DEFAULTS, app: APP_DEFAULTS });
  });
});

it('chosen pages and basics: changed one at a time, own account only, and the first Home follows them', async () => {
  const mine = await as('Sam');
  const other = await as('Other');
  await mine.send('put', '/preferences', { app: { pages: ['money'], currency: 'GBP' } }).expect(200);
  await mine.send('put', '/preferences', { app: { gymDays: 2 } }).expect(200);
  expect((await mine.get('/preferences')).body.app).toEqual({ welcome: false, pages: ['money'], currency: 'GBP', plain: false, gymDays: 2, goals: APP_DEFAULTS.goals, looks: {} });
  const goals = { ...APP_DEFAULTS.goals, steps: 10_000 };
  await mine.send('put', '/preferences', { app: { goals } }).expect(200);
  expect((await mine.get('/preferences')).body.app).toMatchObject({ gymDays: 2, goals });
  await mine.send('put', '/preferences', { app: { looks: { habits: 'week' } } }).expect(200);
  await mine.send('put', '/preferences', { app: { looks: {} } }).expect(200);
  expect((await mine.get('/preferences')).body.app).toMatchObject({ gymDays: 2, looks: { habits: 'week' } });
  await mine.send('put', '/preferences', { app: { looks: { habits: 'neon' } } }).expect(400);
  await mine.send('put', '/preferences', { app: { goals: { ...goals, sleep: 5 } } }).expect(400);
  expect((await other.get('/preferences')).body.app).toEqual(APP_DEFAULTS);
  const shown = (await mine.get('/home/layout?breakpoint=desktop')).body.layout.items.filter((i: { hidden: boolean }) => !i.hidden).map((i: { id: string }) => i.id);
  expect(shown).toContain('budget');
  expect(shown).not.toContain('habits');
  // Reopening the welcome would let a stolen session make a recovery key without the password.
  await mine.send('put', '/preferences', { app: { welcome: true } }).expect(400);
  await mine.send('put', '/preferences', { app: { pages: ['admin'] } }).expect(400);
  await mine.send('put', '/preferences', { app: { currency: 'POUND' } }).expect(400);
  expect(NEW_ACCOUNT.welcome).toBe(true);
});

describe('year goals', () => {
  it('saves one goal per area and year, only for its owner', async () => {
    const me = await as();
    const other = await as('Other');
    expect((await me.get('/year-goals?year=2027').expect(200)).body).toEqual([]);
    await me.send('put', '/year-goals/2027/money', { title: 'Save $5,000', target: 5000 }).expect(200);
    await me.send('put', '/year-goals/2027/money', { title: 'Save $6,000', target: 6000 }).expect(200);
    await me.send('put', '/year-goals/2027/travel', { title: 'Nope', target: 1 }).expect(400);
    await me.send('put', '/year-goals/2027/content', { title: '', target: 12 }).expect(400);
    expect((await me.get('/year-goals?year=2027')).body).toEqual([{ area: 'money', year: 2027, title: 'Save $6,000', target: 6000 }]);
    expect((await other.get('/year-goals?year=2027')).body).toEqual([]);
    await other.send('delete', '/year-goals/2027/money').expect(204);
    expect((await me.get('/year-goals?year=2027')).body).toHaveLength(1);
    await me.send('delete', '/year-goals/2027/money').expect(204);
    expect((await me.get('/year-goals?year=2027')).body).toEqual([]);
  });
});

it('counts a save as a change for its own account only', async () => {
  const [owner, other] = [await as(), await as('Other')];
  const count = async (c: typeof owner) => (await c.get('/changes').expect(200)).body.count;
  await owner.send('put', '/preferences', { waterBottleMl: 750 }).expect(200);
  expect([await count(owner), await count(other)]).toEqual([1, 0]);
});
