import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { ConnectionsService } from '../dist/main';
import { para } from './fake-doc';
import { FakeGoogle } from './fake-google';
import { ORIGIN, signedInUser, useApp } from './helpers';

const t = useApp();

async function setup(connected = true) {
  const { cookie } = await signedInUser();
  const http = () => request(t.app.getHttpServer());
  const send = (method: 'post' | 'put' | 'patch' | 'delete', path: string, body?: object) => http()[method](`/api/v1${path}`).set('cookie', cookie).set('origin', ORIGIN).send(body);
  const get = (path: string) => http().get(`/api/v1${path}`).set('cookie', cookie);
  const google = new FakeGoogle();
  t.app.get(ConnectionsService).fetcher = google.fetch;
  const back = async (url: string, query: Record<string, string>) => new URL((await get(`/connections/google/callback?${new URLSearchParams({ state: new URL(url).searchParams.get('state')!, ...query })}`).expect(302)).headers.location!);
  const id = randomUUID();
  await send('post', '/projects', { id, name: 'Jobs', color: 'blue' }).expect(201);
  await send('patch', `/projects/${id}`, { notesIn: 'drive' }).expect(200);
  if (connected) {
    await send('put', '/connections/drive', { clientId: '1-a.apps.googleusercontent.com', clientSecret: 'GOCSPX-secret' }).expect(200);
    await back((await send('post', '/connections/drive/sign-in').expect(200)).body.url, { code: 'c' });
  }
  const notes = `/projects/${id}/notes`;
  const paths = async () => { const { body } = await get(notes).expect(200); return [...body.folders, ...body.files.map((f: { path: string }) => f.path)].sort(); };
  return { id, send, get, google, notes, back, paths };
}

describe('project notes in Google Drive', () => {
  it('keeps notes as Google Docs in the project’s own folder, moves them and puts deleted ones in the trash', async () => {
    const { send, get, google, notes, paths } = await setup();
    await send('post', `${notes}/folders`, { path: 'Acme' }).expect(204);
    await send('post', `${notes}/folders`, { path: 'acme' }).expect(409);
    const made = (await send('put', `${notes}/file`, { path: 'Acme/Prep.md', body: '# Prep\n\n- one\n- two', version: null }).expect(200)).body;
    expect(made.body).toBe('# Prep\n\n- one\n- two\n');
    await send('put', `${notes}/file`, { path: 'Acme/Prep.md', body: '', version: null }).expect(409);
    expect(google.byName('Prep')).toMatchObject({ mimeType: 'application/vnd.google-apps.document', parents: [google.byName('Acme').id] });
    expect(google.byName('Acme').parents).toEqual([google.byName('Jobs').id]);
    expect((await get(notes).expect(200)).body).toMatchObject({ place: 'drive', folder: 'LifeOS/Jobs', files: [{ path: 'Acme/Prep.md', url: expect.stringContaining('https://') }] });
    expect((await get(`${notes}/file?path=Acme/Prep.md`).expect(200)).body).toEqual(made);
    expect((await get(`${notes}/search?q=prep`).expect(200)).body).toEqual([{ path: 'Acme/Prep.md', around: '' }]);
    expect((await get(`${notes}/search?q=${encodeURIComponent("o'clock")}`).expect(200)).body).toEqual([]);

    await send('put', `${notes}/file`, { path: 'Acme/Prep.md', body: made.body.replace('two', 'three'), version: made.version }).expect(200);
    await send('post', `${notes}/move`, { from: 'Acme/Prep.md', to: 'Ready.md' }).expect(204);
    expect(await paths()).toEqual(['Acme', 'Ready.md']);
    expect((await get(`${notes}/versions?path=Ready.md`).expect(200)).body).toMatchObject([{ body: made.body }]);
    await send('delete', `${notes}?path=Ready.md`).expect(204);
    expect(await paths()).toEqual(['Acme']);
    expect(google.byName('Ready').trashed).toBe(true);
    await get(`${notes}/file?path=Ready.md`).expect(404);
  });

  it('never writes over what was typed in Google Docs meanwhile', async () => {
    const { send, get, google, notes } = await setup();
    const { version } = (await send('put', `${notes}/file`, { path: 'A.md', body: 'one', version: null }).expect(200)).body;
    const doc = google.docs.get(google.byName('A').id)!;
    const typed = (text: string) => () => { doc.els.push(para(text)); doc.revision++; };
    typed('from Google')();
    const clash = (await send('put', `${notes}/file`, { path: 'A.md', body: 'two', version }).expect(409)).body.error.details;
    expect(clash.body).toBe('one\n\nfrom Google\n');
    // Typed between LifeOS reading the Doc and writing it.
    google.meanwhile = typed('and more');
    const late = (await send('put', `${notes}/file`, { path: 'A.md', body: 'two\n\nfrom Google', version: clash.version }).expect(409)).body.error.details;
    expect(late.body).toBe('one\n\nfrom Google\n\nand more\n');
    await send('put', `${notes}/file`, { path: 'A.md', body: late.body.replace('one', 'two'), version: late.version }).expect(200);
    expect((await get(`${notes}/file?path=A.md`).expect(200)).body.body).toBe('two\n\nfrom Google\n\nand more\n');
  });

  it('adds files you pick as shortcuts, so they stay where they are', async () => {
    const { id, send, google, notes, back, paths } = await setup();
    await paths();
    const mine = google.add({ name: 'Résumé: 2026', mimeType: 'application/vnd.google-apps.document', parents: ['elsewhere'] });
    for (let i = 0; i < 2; i++) {
      const { url } = (await send('post', `${notes}/pick`).expect(200)).body;
      expect(new URL(url).searchParams.get('scope')).toBe('https://www.googleapis.com/auth/drive.file');
      expect((await back(url, { code: 'c', picked_file_ids: mine })).href).toBe(`${ORIGIN}/projects?open=${id}&tab=notes`);
    }
    expect(await paths()).toEqual(['Résumé 2026.md']);
    await send('delete', `${notes}?path=${encodeURIComponent('Résumé 2026.md')}`).expect(204);
    expect([await paths(), google.files.get(mine)!.trashed]).toEqual([[], undefined]);
  });

  it('edits a Sheet a cell at a time, unless the cell changed', async () => {
    const { send, get, google, notes } = await setup();
    await send('post', `${notes}/sheets`, { path: 'Costs.sheet' }).expect(204);
    const cells = google.cells.get(google.byName('Costs').id)!;
    const cell = { path: 'Costs.sheet', tab: 'Fees', row: 1, column: 1, value: '=6*7', was: '' };
    expect((await send('put', `${notes}/sheet/cell`, cell).expect(200)).body.rows[1][1]).toEqual({ shown: '42', typed: '=6*7' });
    cells.set('B2', '9');
    expect((await send('put', `${notes}/sheet/cell`, { ...cell, value: '1', was: '=6*7' }).expect(409)).body.error.message).toContain('“9”');
    expect(cells.get('B2')).toBe('9');
    expect((await get(`${notes}/sheet?path=Costs.sheet`).expect(200)).body).toMatchObject({ tabs: ['Fees'], tab: 'Fees', more: false });
  });

  it('uploads files, and says so when Drive is not connected', async () => {
    const { send, get, notes, paths } = await setup();
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    await send('post', `${notes}/files?path=a.png`).attach('file', png, 'a.png').expect(201);
    expect(await paths()).toEqual(['a.png']);
    expect(Buffer.compare((await get(`${notes}/raw?path=a.png`).expect(200).expect('content-type', 'image/png')).body, png)).toBe(0);
    const off = await setup(false);
    expect((await off.get(off.notes).expect(400)).body.error.message).toMatch(/not connected/);
    expect((await off.get(`${off.notes}?place=vault`).expect(200)).body).toMatchObject({ place: 'vault', drive: false });
  });

  it('shows everything in the LifeOS folder on the Notes page, with the same versions as each project', async () => {
    const { id, send, get, google, notes, paths } = await setup();
    const all = '/drive/notes';
    await send('put', `${notes}/file`, { path: 'Prep.md', body: '# Prep\n\nAsk about pay', version: null }).expect(200);
    await send('put', `${all}/file`, { path: 'Diary.md', body: 'Rain', version: null }).expect(200);
    const tree = (await get(all).expect(200)).body;
    expect(tree).toMatchObject({ place: 'drive', folder: 'LifeOS', folders: ['Jobs'], url: expect.stringContaining(google.byName('LifeOS').id) });
    expect(tree.files.map((f: { path: string }) => f.path).sort()).toEqual(['Diary.md', 'Jobs/Prep.md']);
    expect((await get(`${all}/starts`).expect(200)).body).toContainEqual({ path: 'Jobs/Prep.md', around: 'Ask about pay' });

    const { body, version } = (await get(`${all}/file?path=Jobs/Prep.md`).expect(200)).body;
    await send('put', `${all}/file`, { path: 'Jobs/Prep.md', body: body.replace('pay', 'hours'), version }).expect(200);
    await send('put', `${all}/file`, { path: 'Jobs/Prep.md', body: 'old', version }).expect(409);
    const past = async (url: string, path: string) => (await get(`${url}/versions?path=${path}`).expect(200)).body.map((v: { body: string }) => v.body);
    expect(await past(notes, 'Prep.md')).toEqual([body]);

    // A table row follows its note inside the project, and lets go of it when it leaves.
    const [table, row] = [randomUUID(), randomUUID()];
    await send('post', '/project-tables', { id: table, projectId: id, name: 'T', columns: [{ id: 'n', name: 'Name', type: 'text' }] }).expect(201);
    await send('post', `/project-tables/${table}/rows`, { id: row, cells: {}, sortOrder: 1 }).expect(201);
    await send('patch', `/table-rows/${row}`, { notePath: 'Prep.md' }).expect(200);
    const linked = async () => (await get('/projects/all').expect(200)).body.rows[0].notePath;
    await send('post', `${all}/move`, { from: 'Jobs/Prep.md', to: 'Jobs/Ready.md' }).expect(204);
    expect(await linked()).toBe('Ready.md');
    await send('post', `${all}/move`, { from: 'Jobs/Ready.md', to: 'Ready.md' }).expect(204);
    expect(await linked()).toBeNull();
    expect(await past(all, 'Ready.md')).toEqual([body]);
    expect(await paths()).toEqual([]);

    await send('delete', `${all}?path=Jobs`).expect(400);
    expect(google.byName('Jobs').trashed).toBeFalsy();
  });

  it('adds picked files to the Notes page, for the person signed in only', async () => {
    const { send, get, google, back } = await setup();
    const mine = google.add({ name: 'Old ideas', mimeType: 'application/vnd.google-apps.document', parents: ['elsewhere'] });
    const { url } = (await send('post', '/drive/notes/pick').expect(200)).body;
    expect((await back(url, { code: 'c', picked_file_ids: mine })).href).toBe(`${ORIGIN}/notes?place=drive`);
    expect((await get('/drive/notes').expect(200)).body.files.map((f: { path: string }) => f.path)).toEqual(['Old ideas.md']);
    const off = await setup(false);
    expect((await off.get('/drive/notes').expect(400)).body.error.message).toMatch(/not connected/);
    await request(t.app.getHttpServer()).get('/api/v1/drive/notes').expect(401);
  });
});
