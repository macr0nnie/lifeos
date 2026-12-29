import type { DocRequest } from '../src/projects/google-doc';
import { FakeDoc, para } from './fake-doc';

const GOOGLE = 'application/vnd.google-apps.';
interface File { id: string; name: string; mimeType: string; parents: string[]; trashed?: boolean; appProperties?: Record<string, string>; shortcutDetails?: { targetId: string; targetMimeType: string }; body?: Buffer }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

/** The parts of Google Drive, Docs and Sheets that LifeOS calls, in memory. */
export class FakeGoogle {
  files = new Map<string, File>();
  docs = new Map<string, FakeDoc>();
  cells = new Map<string, Map<string, string>>();
  calls: string[] = [];
  /** Runs just before a Doc is written, as someone typing in Google Docs would. */
  meanwhile: (() => void) | null = null;
  private n = 0;

  add(f: Omit<File, 'id' | 'parents'> & { parents?: string[] }) {
    const id = `file${++this.n}`;
    const target = f.shortcutDetails && this.files.get(f.shortcutDetails.targetId);
    this.files.set(id, { parents: [], ...f, id, ...(target && { shortcutDetails: { targetId: target.id, targetMimeType: target.mimeType } }) });
    if (f.mimeType === `${GOOGLE}document`) this.docs.set(id, new FakeDoc([para('')], f.name));
    if (f.mimeType === `${GOOGLE}spreadsheet`) this.cells.set(id, new Map());
    return id;
  }
  byName = (name: string) => [...this.files.values()].find((f) => f.name === name)!;
  private show = ({ body, ...f }: File) => ({ ...f, modifiedTime: '2026-12-28T12:00:00.000Z', webViewLink: `https://drive.google.com/${f.id}`, ...(body && { size: String(body.length) }) });

  fetch = (async (input: string, init: RequestInit = {}) => {
    const url = new URL(input);
    const method = init.method ?? 'GET';
    this.calls.push(`${method} ${url.host}${url.pathname}`);
    const sent = () => JSON.parse(init.body as string);
    const [, id] = /\/(?:files|documents|spreadsheets|session)\/([^/:]+)/.exec(url.pathname) ?? [];
    if (url.pathname === '/token') return json({ access_token: 'a', refresh_token: 'r', expires_in: 3600, scope: 'https://www.googleapis.com/auth/drive.file' });
    if (url.pathname.endsWith('/about')) return json({ user: {} });

    if (url.host === 'docs.googleapis.com') {
      const doc = this.docs.get(id!);
      if (!doc) return json({}, 404);
      if (method === 'GET') return json(doc.json());
      this.meanwhile?.();
      this.meanwhile = null;
      const { requests, writeControl } = sent() as { requests: DocRequest[]; writeControl: { requiredRevisionId: string } };
      if (writeControl.requiredRevisionId !== `r${doc.revision}`) return json({}, 400);
      doc.apply(requests);
      return json({});
    }
    if (url.host === 'sheets.googleapis.com') {
      const cells = this.cells.get(id!);
      if (!cells) return json({}, 404);
      const range = /\/values\/(.+)$/.exec(url.pathname)?.[1];
      if (!range) return json({ sheets: [{ properties: { title: 'Fees' } }] });
      const area = decodeURIComponent(range).replace("'Fees'!", '');
      if (method === 'PUT') { cells.set(area, sent().values[0][0]); return json({}); }
      const value = (cell: string) => { const v = cells.get(cell) ?? ''; return v.startsWith('=') && url.searchParams.get('valueRenderOption') !== 'FORMULA' ? '42' : v; };
      return json({ values: area.includes(':') ? [1, 2].map((y) => ['A', 'B'].map((x) => value(`${x}${y}`))) : value(area) ? [[value(area)]] : undefined });
    }

    if (url.searchParams.get('uploadType') === 'media') { this.files.get(id!)!.body = Buffer.from(init.body as string); return json({}); }
    if (url.searchParams.get('uploadType') === 'resumable') return new Response(null, { headers: { location: `https://www.googleapis.com/session/${this.add({ mimeType: (init.headers as Record<string, string>)['x-upload-content-type'], ...sent() })}` } });
    if (url.pathname.startsWith('/session/')) { this.files.get(id!)!.body = Buffer.from(init.body as Uint8Array); return json(this.show(this.files.get(id!)!)); }
    if (method === 'POST') return json(this.show(this.files.get(this.add(sent()))!));
    if (method === 'PATCH') {
      const f = this.files.get(id!)!;
      Object.assign(f, sent());
      const to = url.searchParams.get('addParents');
      if (to) f.parents = [...f.parents.filter((p) => p !== url.searchParams.get('removeParents')), to];
      return json(this.show(f));
    }
    if (id) return url.searchParams.get('alt') === 'media' ? new Response(new Uint8Array(this.files.get(id)!.body!)) : json(this.show(this.files.get(id)!));
    const q = url.searchParams.get('q')!;
    const tag = /value='([^']+)'/.exec(q)?.[1], parent = /'([^']+)' in parents/.exec(q)?.[1], text = /fullText contains '([^']+)'/.exec(q)?.[1];
    return json({ files: [...this.files.values()].filter((f) => !f.trashed && (!tag || f.appProperties?.lifeos === tag) && (!parent || f.parents.includes(parent)) && (!text || JSON.stringify([f.name, f.body?.toString(), f]).includes(text))).map(this.show) });
  }) as typeof fetch;
}
