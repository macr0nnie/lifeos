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
    expect(res.body.rows[0].cells).toEqual({ status: 'Applied', 'next-step': '2027-01-04', 'job-post': 'https://acme.com' });
    await me.send('delete', `/project-tables/${id}`).expect(204);
    expect(await me.all()).toMatchObject({ tables: [], rows: [] });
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
