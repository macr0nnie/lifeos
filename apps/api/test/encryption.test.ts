import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { getTableColumns, getTableName, is, sql } from 'drizzle-orm';
import { PgCustomColumn, PgTable, type PgColumn } from 'drizzle-orm/pg-core';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { checkDataKey, encryptOldData, schema, SEALED, useDataKey } from '@lifeos/db';
import { encryptOldFiles } from '../src/common/uploads';
import { cfg, db, ORIGIN, pool, signedInUser, useApp } from './helpers';

const ref = useApp();
const id = () => crypto.randomUUID();
const tables = Object.values(schema).filter((t) => is(t, PgTable));
/** Everything in the database as Postgres keeps it, by table. */
const stored = async () => Object.fromEntries(await Promise.all(tables.map(async (t) => [getTableName(t), (await pool.query(`select t::text from "${getTableName(t)}" t`)).rows.map((r) => r.t).join('\n')] as const)));
const call = (cookie: string) => ({
  get: async (path: string) => (await request(ref.app.getHttpServer()).get(`/api/v1/${path}`).set('Cookie', cookie).expect(200)).body,
  post: async (path: string, body: object) => (await request(ref.app.getHttpServer()).post(`/api/v1/${path}`).set('Cookie', cookie).set('Origin', ORIGIN).set('idempotency-key', id()).send(body).expect((r) => expect(r.status).toBeLessThan(300))).body,
});

describe('encrypted data', () => {
  // What can still be read in the database is on the privacy page and in docs/SECURITY.md. A new column belongs in neither list by accident.
  it('leaves only these texts readable', () => {
    const readable = tables.flatMap((t) => Object.values(getTableColumns(t) as Record<string, PgColumn>)
      .filter((c) => !is(c, PgCustomColumn) && ['text', 'jsonb', 'text[]'].includes(c.getSQLType()) && !c.enumValues?.length).map((c) => `${getTableName(t)}.${c.name}`));
    expect(readable.sort()).toEqual([
      'attachments.entity', 'attachments.storage_path', 'auth_challenges.challenge', 'connections.scopes', 'connections.secret', 'dashboard_layouts.page', 'habits.attribute', 'idempotency_keys.key', 'idempotency_keys.method',
      'passkeys.id', 'passkeys.transports', 'reward_rules.rules', 'sessions.token_hash', 'sync_changes.entity', 'xp_ledger.attribute', 'xp_ledger.reason', 'xp_ledger.source_key',
    ]);
    const numbers = tables.flatMap((t) => Object.values(getTableColumns(t) as Record<string, PgColumn>)
      .filter((c) => !is(c, PgCustomColumn) && /int|numeric|double|serial/.test(c.getSQLType())).map((c) => `${getTableName(t)}.${c.name}`));
    expect(numbers.sort()).toEqual([
      'connections.failures', 'dashboard_layouts.version', 'grocery_items.seq', 'habits.times_per_week', 'habits.weekdays', 'idempotency_keys.status', 'passkeys.counter', 'reward_rules.version', 'routines.every_days', 'routines.month_day',
      'routines.weekdays', 'sync_changes.seq', 'table_rows.sort_order', 'tasks.repeat_every', 'tasks.sort_order', 'wish_items.tracking_failures', 'xp_ledger.amount', 'xp_ledger.rule_version', 'year_goals.year',
    ]);
  });

  it('never stores what someone saves as plain text, copies for syncing included', async () => {
    const { cookie } = await signedInUser();
    const { get, post } = call(cookie);
    await post('tasks', { id: id(), title: 'Call Dr Plainword', notes: 'about plainword' });
    await post('transactions', { id: id(), date: '2026-12-01', payee: 'Plainword Cafe', amountCents: 987654, account: 'Plainword Bank' });
    await post('health-data/moods', { id: id(), at: new Date().toISOString(), date: '2026-12-01', hour: 9, energy: 4, pleasant: 2, tags: ['plainword'] });
    const all = JSON.stringify(await stored());
    expect(all).not.toMatch(/plainword/i);
    expect(all).not.toContain('987654');
    expect((await get('money?today=2026-12-05')).transactions).toMatchObject([{ payee: 'Plainword Cafe', amountCents: 987654 }]);
    expect((await get('search?q=plainword')).hits.map((h: { kind: string }) => h.kind).sort()).toEqual(['task', 'transaction']);
  });

  it('encrypts what was saved before, once, and it reads the same before and after', async () => {
    const { user, cookie } = await signedInUser();
    const { get } = call(cookie);
    const [project, table, goal, habit] = [id(), id(), id(), id()];
    await pool.query(`insert into projects (id, user_id, name, color, github) values ($1, $2, 'Old plainword', 'blue', '{"repo":"me/plainword"}')`, [project, user.id]);
    await pool.query(`insert into project_tables (id, user_id, project_id, name, columns) values ($1, $2, $3, 'Old plainword', '[{"id":"a","name":"Plainword","type":"text"}]')`, [table, user.id, project]);
    for (let i = 0; i < 450; i++) await pool.query(`insert into table_rows (id, user_id, table_id, cells, sort_order) values ($1, $2, $3, $4, $5)`, [id(), user.id, table, JSON.stringify({ a: `plainword ${i}` }), i]);
    await pool.query(`insert into recipes (id, user_id, name, ingredients) values ($1, $2, 'Plainword pie', '{plainword,"two, three"}'), ($3, $2, 'Plainword tea', '{}')`, [id(), user.id, id()]);
    await pool.query(`insert into savings_goals (id, user_id, name, target_cents, have_cents) values ($1, $2, 'Plainword', 123450, 250)`, [goal, user.id]);
    await pool.query(`insert into daily_metrics (user_id, date, kind, value) values ($1, '2026-12-01', 'steps', 4321)`, [user.id]);
    const read = () => Promise.all(['projects/all', 'recipes', 'money?today=2026-12-05', 'health-data?today=2026-12-05', 'auth/me', 'page-layouts', 'habits?today=2026-12-05'].map(get));
    await pool.query(`insert into dashboard_layouts (user_id, page, breakpoint, layout) values ($1, 'money', 'desktop', '{"note":"plainword"}')`, [user.id]);
    await pool.query(`update users set display_name = 'Pat Plainword' where id = $1`, [user.id]);
    await pool.query(`insert into habits (id, user_id, name, color, kind, schedule, start_date, target) values ($1, $2, 'Plainword', 'blue', 'amount', 'daily', '2026-12-01', 2.5)`, [habit, user.id]);
    await pool.query(`insert into habit_days (user_id, habit_id, date, value, steps_done) values ($1, $2, '2026-12-01', 1.5, '["plainword"]')`, [user.id, habit]);
    const before = await read();
    expect(JSON.stringify(before)).toContain('two, three');

    expect(await encryptOldData(db)).toBe(460);
    const all = JSON.stringify(await stored());
    expect(all).not.toMatch(/plainword/i);
    expect(all).not.toMatch(/123450|4321\b/);
    expect(await read()).toEqual(before);
    expect(await encryptOldData(db)).toBe(0);
  });
});

describe('uploaded files', () => {
  it('are encrypted on the disk, also the ones from before, and download as they were', async () => {
    const { cookie } = await signedInUser();
    const project = { id: id() };
    await call(cookie).post('projects', { ...project, name: 'Files', color: 'blue' });
    const text = Buffer.from('plainword in a file');
    const up = await request(ref.app.getHttpServer()).post(`/api/v1/projects/${project.id}/files`).set('Cookie', cookie).set('Origin', ORIGIN).set('idempotency-key', id())
      .attach('file', text, 'note.txt').expect(201);
    const [row] = await db.select().from(schema.attachments);
    const path = join(cfg.UPLOAD_DIR, row!.storagePath);
    const download = async () => (await request(ref.app.getHttpServer()).get(`/api/v1/files/${up.body.id}`).set('Cookie', cookie).buffer().parse((res, done) => { const parts: Buffer[] = []; res.on('data', (c) => parts.push(c)).on('end', () => done(null, Buffer.concat(parts))); }).expect(200)).body;
    expect((await readFile(path)).includes('plainword')).toBe(false);
    expect(await download()).toEqual(text);

    await writeFile(path, text);
    expect(await download()).toEqual(text);
    expect(await encryptOldFiles(db, cfg.UPLOAD_DIR)).toBe(1);
    expect((await readFile(path)).includes('plainword')).toBe(false);
    expect(await download()).toEqual(text);
    expect(await encryptOldFiles(db, cfg.UPLOAD_DIR)).toBe(0);
  });
});

describe('the data key', () => {
  const KEY = Buffer.alloc(32, 9).toString('base64');
  afterEach(() => { useDataKey(KEY); });

  it('is refused when the database was saved with another one', async () => {
    await db.execute(sql`truncate data_key_check`);
    await checkDataKey(db);
    await checkDataKey(db);
    expect((await stored()).data_key_check).toContain(SEALED);
    useDataKey(Buffer.alloc(32, 1).toString('base64'));
    await expect(checkDataKey(db)).rejects.toThrow();
  });
});
