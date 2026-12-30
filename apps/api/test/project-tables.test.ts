import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { TABLE_TEMPLATES } from '@lifeos/shared';
import { ORIGIN, signedInUser, useApp } from './helpers';

const t = useApp();
async function as() {
  const { cookie } = await signedInUser();
  const http = () => request(t.app.getHttpServer());
  return {
    send: (method: 'post' | 'patch' | 'delete', path: string, body?: object) => http()[method](`/api/v1${path}`).set('cookie', cookie).set('origin', ORIGIN).send(body),
    upload: (row: string, column: string) => http().post(`/api/v1/table-rows/${row}/files?column=${column}`).set('cookie', cookie).set('origin', ORIGIN).attach('file', Buffer.from('offer'), 'offer.txt'),
    all: async () => (await http().get('/api/v1/projects/all').set('cookie', cookie).expect(200)).body,
  };
}

describe('project tables', () => {
  it('keeps typed cells, refuses what does not fit, and carries values over when a column changes', async () => {
    const me = await as();
    const [p, id, row] = [randomUUID(), randomUUID(), randomUUID()];
    await me.send('post', '/projects', { id: p, name: 'Jobs', color: 'blue' }).expect(201);
    const { columns } = TABLE_TEMPLATES[1]!;
    await me.send('post', '/project-tables', { id, projectId: p, name: 'Jobs', columns }).expect(201);
    await me.send('post', '/project-tables', { id: randomUUID(), projectId: p, name: 'Bad', columns: [{ id: 'n', name: 'N', type: 'number' }] }).expect(400);
    await me.send('post', `/project-tables/${id}/rows`, { id: row, cells: { company: 'Acme', status: 'Applied', 'job-post': 'acme.com', salary: '', contact: null }, sortOrder: 1 }).expect(201);
    expect((await me.all()).rows[0].cells).toEqual({ company: 'Acme', status: 'applied', 'job-post': 'https://acme.com' });
    // Different cells of one row at the same moment both stay.
    await Promise.all([me.send('patch', `/table-rows/${row}`, { cells: { role: 'Engineer' } }).expect(200), me.send('patch', `/table-rows/${row}`, { cells: { 'next-step': '2027-01-04' } }).expect(200)]);
    for (const cells of [{ 'next-step': 'soon' }, { 'job-post': 'javascript:1' }, { status: 'Nope' }, { nope: 'x' }]) await me.send('patch', `/table-rows/${row}`, { cells }).expect(400);
    await me.send('patch', `/table-rows/${row}`, { cells: { company: null } }).expect(200);
    expect((await me.all()).rows).toMatchObject([{ id: row, cells: { status: 'applied', role: 'Engineer', 'next-step': '2027-01-04', 'job-post': 'https://acme.com' } }]);
    const next = columns.filter((c) => c.id !== 'role').map((c) => (c.id === 'status' ? { id: c.id, name: 'Stage', type: 'text' } : c));
    const res = await me.send('patch', `/project-tables/${id}`, { columns: next, view: 'board' }).expect(200);
    expect(res.body.table.view).toBe('board');
    expect((await me.send('patch', `/project-tables/${id}`, { view: 'table' }).expect(200)).body.rows).toBeNull();
    expect(res.body.rows[0].cells).toEqual({ status: 'Applied', 'next-step': '2027-01-04', 'job-post': 'https://acme.com' });
    await me.send('delete', `/project-tables/${id}`).expect(204);
    expect(await me.all()).toMatchObject({ tables: [], rows: [] });
  });

  it('comes in whole from a file, without a project, and keeps its views', async () => {
    const me = await as();
    const id = randomUUID();
    const columns = [{ id: 'n', name: 'Name', type: 'text' }, { id: 'e', name: 'Changed', type: 'edited' }, { id: 't', name: 'Tags', type: 'tags', options: [{ id: 'r', name: 'Remote', color: 'blue' }] }];
    const made = await me.send('post', '/project-tables', { id, projectId: null, name: 'Books', columns, rows: [{ n: 'Dune', t: ['r'] }, { n: 'Emma' }] }).expect(201);
    expect(made.body.table).toMatchObject({ projectId: null, views: [] });
    expect(made.body.rows.map((r: { cells: object }) => r.cells)).toEqual([{ n: 'Dune', t: ['r'] }, { n: 'Emma' }]);
    expect((await me.send('post', '/project-tables', { id, projectId: null, name: 'Books', columns, rows: [{ n: 'Dune' }] }).expect(201)).body.rows).toHaveLength(2); // sent twice
    await me.send('post', '/project-tables', { id: randomUUID(), projectId: null, name: 'Bad', columns, rows: [{ t: 'Office' }] }).expect(400);
    const row = made.body.rows[0].id;
    await me.send('patch', `/table-rows/${row}`, { cells: { e: 'now' } }).expect(400);
    const later = (await me.send('patch', `/table-rows/${row}`, { cells: { t: [] } }).expect(200)).body;
    expect(later.cells).toEqual({ n: 'Dune' });
    expect(later.updatedAt > made.body.rows[0].updatedAt).toBe(true);
    const views = [{ id: 'v1', name: 'Remote only', as: 'table', filters: [{ column: 't', values: ['r'] }], sort: { id: 'n', down: true }, group: 't', date: null, hidden: ['e'], totals: { n: 'count' } }];
    await me.send('patch', `/project-tables/${id}`, { views, view: 'v1' }).expect(200);
    await me.send('patch', `/project-tables/${id}`, { views: [] }).expect(400);
    expect((await me.all()).tables).toMatchObject([{ view: 'v1', views }]);
  });

  it('keeps files in a cell, and deletes them with their row, column or table', async () => {
    const [me, other] = [await as(), await as()];
    const [id, a, b] = [randomUUID(), randomUUID(), randomUUID()];
    const columns = [{ id: 'n', name: 'Name', type: 'text' }, { id: 'f', name: 'Files', type: 'files' }];
    await me.send('post', '/project-tables', { id, projectId: null, name: 'Jobs', columns }).expect(201);
    for (const r of [a, b]) await me.send('post', `/project-tables/${id}/rows`, { id: r, cells: { n: r }, sortOrder: 1 }).expect(201);
    const add = async (row: string) => (await me.upload(row, 'f').expect(201)).body;
    const [one, two, three] = [await add(a), await add(a), await add(b)];
    expect(two.row.cells.f).toEqual([one.file.id, two.file.id]);
    await me.upload(a, 'n').expect(404);
    await other.upload(a, 'f').expect(404);
    await other.send('delete', `/table-rows/${a}/files/${one.file.id}`).expect(404);
    await me.send('patch', `/table-rows/${a}`, { cells: { f: [three.file.id] } }).expect(400);
    const files = async () => (await me.all()).files.map((f: { id: string }) => f.id);
    expect((await me.send('delete', `/table-rows/${a}/files/${one.file.id}`).expect(200)).body.cells.f).toEqual([two.file.id]);
    expect(await files()).toEqual([two.file.id, three.file.id]);
    await me.send('delete', `/table-rows/${a}`).expect(204);
    expect(await files()).toEqual([three.file.id]);
    await me.send('patch', `/project-tables/${id}`, { columns: columns.slice(0, 1) }).expect(200);
    expect(await files()).toEqual([]);
    await me.send('patch', `/project-tables/${id}`, { columns }).expect(200);
    await add(b);
    await me.send('delete', `/project-tables/${id}`).expect(204);
    expect(await files()).toEqual([]);
  });

  it('is private to its owner', async () => {
    const me = await as(), other = await as();
    const [p, id, row] = [randomUUID(), randomUUID(), randomUUID()];
    const columns = [{ id: 'n', name: 'Name', type: 'text' }];
    await me.send('post', '/projects', { id: p, name: 'Jobs', color: 'blue' }).expect(201);
    await me.send('post', '/project-tables', { id, projectId: p, name: 'Jobs', columns }).expect(201);
    await me.send('post', `/project-tables/${id}/rows`, { id: row, cells: { n: 'a' }, sortOrder: 1 }).expect(201);
    await other.send('post', '/project-tables', { id: randomUUID(), projectId: p, name: 'x', columns }).expect(404);
    await other.send('patch', `/project-tables/${id}`, { name: 'x' }).expect(404);
    await other.send('post', `/project-tables/${id}/rows`, { id: randomUUID(), cells: {}, sortOrder: 1 }).expect(404);
    await other.send('patch', `/table-rows/${row}`, { cells: { n: 'x' } }).expect(404);
    await other.send('delete', `/table-rows/${row}`).expect(204);
    await other.send('delete', `/project-tables/${id}`).expect(204);
    expect(await other.all()).toMatchObject({ tables: [], rows: [] });
    expect((await me.all()).rows).toHaveLength(1);
  });
});
