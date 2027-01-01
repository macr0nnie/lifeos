import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { schema } from '@lifeos/db';
import { ORIGIN, db, signedInUser, useApp } from './helpers';

const t = useApp();
const today = new Date().toISOString().slice(0, 10);
const path = '/api/v1/mobile/health';
const body = (metrics: object[]) => ({ timeZone: 'UTC', metrics });
const entry = (kind: string, value: number, date = today) => ({ date, kind, value });
const saved = (kind: string, value: number, source = 'phone') => ({ ...entry(kind, value), source });
async function pair(cookie: string) {
  const http = request(t.app.getHttpServer());
  const { body: code } = await http.post('/api/v1/mobile/pair-code').set('cookie', cookie).set('origin', ORIGIN).expect(200);
  const { body: exchange } = await http.post('/api/v1/mobile/pair-exchange').send({ code: code.code }).expect(200);
  return `Bearer ${exchange.token}`;
}

describe('mobile health daily import', () => {
  it('requires authentication and preserves the browser origin check', async () => {
    const http = request(t.app.getHttpServer());
    const { cookie } = await signedInUser();
    await http.put(path).set('origin', ORIGIN).send(body([])).expect(401);
    await http.put(path).set('cookie', cookie).set('origin', 'https://example.net').send(body([])).expect(403);
    await http.put(path).set('cookie', cookie).set('origin', ORIGIN).send(body([])).expect(401);
    await http.put(path).set('authorization', await pair(cookie)).set('origin', ORIGIN).send(body([])).expect(401);
  });

  it('retries replace rather than add; manual values win and users remain isolated', async () => {
    const http = request(t.app.getHttpServer());
    const { cookie } = await signedInUser();
    const { cookie: other } = await signedInUser('Other');
    const bearer = await pair(cookie);
    const put = (payload: object) => http.put(path).set('authorization', bearer).send(payload);
    await http.put(`/api/v1/health-data/metrics/${today}/sleep_minutes`).set('cookie', cookie).set('origin', ORIGIN).send({ value: 430 }).expect(200);
    const first = body([entry('steps', 3000), entry('sleep_minutes', 450), entry('resting_hr', 70)]);
    const firstResponse = (await put(first).expect(200)).body;
    expect(firstResponse.applied).toHaveLength(2);
    expect(firstResponse.skipped).toEqual([{ ...entry('sleep_minutes', 450), reason: 'manual_override' }]);
    await put(first).expect(200);
    await put(body([entry('steps', 3500)])).expect(200);
    const response = (await http.get(`/api/v1/health-data?today=${today}`).set('cookie', cookie).expect(200)).body;
    expect(response.metrics).toEqual(expect.arrayContaining([saved('steps', 3500), saved('sleep_minutes', 430, 'typed'), saved('resting_hr', 70)]));
    expect(response.metrics).toHaveLength(3);
    expect((await http.get(`/api/v1/health-data?today=${today}`).set('cookie', other).expect(200)).body.metrics).toEqual([]);
  });

  it('replaces Google aggregates with phone totals and notifies the web of a change', async () => {
    const http = request(t.app.getHttpServer());
    const { cookie, user } = await signedInUser();
    const bearer = await pair(cookie);
    await db.insert(schema.dailyMetrics).values({ userId: user.id, date: today, kind: 'steps', value: 1000, source: 'google' });
    const count = () => http.get('/api/v1/changes').set('cookie', cookie).expect(200);
    const before = (await count()).body.count;
    const res = await http.put(path).set('authorization', bearer).send(body([entry('steps', 2000)])).expect(200);
    expect(res.body.applied).toEqual([entry('steps', 2000)]);
    expect((await count()).body.count).toBe(before + 1);
    const web = (await http.get('/api/v1/health-data?today=' + today).set('cookie', cookie).expect(200)).body;
    expect(web.metrics).toEqual([saved('steps', 2000)]);
  });
  it('stores expanded observed values once, preserves manual entries and validates bounds', async () => {
    const http = request(t.app.getHttpServer());
    const { cookie, user } = await signedInUser();
    const bearer = await pair(cookie);
    const put = (entries: object[]) => http.put(path).set('authorization', bearer).send(body(entries));
    await db.insert(schema.dailyMetrics).values({ userId: user.id, date: today, kind: 'hrv_ms', value: 42, source: 'typed' });
    const proposed = [entry('sleep_deep_minutes', 120), entry('sleep_rem_minutes', 90), entry('bedtime_minutes', 1380), entry('wake_minutes', 420), entry('hrv_ms', 55), entry('skin_temp_delta_centi', -25), entry('distance_meters', 4200)];
    expect((await put(proposed).expect(200)).body.skipped).toEqual([{ ...entry('hrv_ms', 55), reason: 'manual_override' }]);
    await put(proposed).expect(200);
    const result = (await http.get(`/api/v1/health-data?today=${today}`).set('cookie', cookie).expect(200)).body.metrics;
    expect(result).toHaveLength(proposed.length);
    expect(result).toContainEqual(saved('hrv_ms', 42, 'typed'));
    expect(result).toContainEqual(saved('skin_temp_delta_centi', -25));
    for (const invalid of [entry('hrv_ms', 0), entry('spo2_percent', 101), entry('distance_meters', -1), entry('bedtime_minutes', 1440), entry('sleep_rem_minutes', 1441)]) await put([invalid]).expect(400);
  });
  it('rejects unsupported or malformed aggregates and duplicates', async () => {
    const { cookie } = await signedInUser();
    const bearer = await pair(cookie);
    const put = (payload: object) => request(t.app.getHttpServer()).put(path).set('authorization', bearer).send(payload);
    for (const e of [entry('screen_minutes', 1), entry('resting_hr', 0), entry('steps', 200_001), entry('sleep_minutes', 1441), entry('steps', 1.5), entry('steps', 1, '2099-01-01'), entry('steps', 1, '2020-01-01'), { ...entry('steps', 10), rawRecords: ['bad'] }]) {
      await put(body([e])).expect(400);
    }
    await put(body([entry('steps', 1), entry('steps', 2)])).expect(400);
    await put({ timeZone: 'bad-zone', metrics: [] }).expect(400);
    await put({ timeZone: 'UTC', metrics: [], userId: 'another' }).expect(400);
  });
});
