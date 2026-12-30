import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { MAX_NOTE, MAX_UPLOAD_BYTES, NOTE_TILES, noteStart, typeByName, vaultPath, type NoteFound, type NoteSave, type NotesTree, type NoteText, type SheetCell, type SheetTab } from '@lifeos/shared';
import { ConnectionsService } from '../connections/connections.service';
import { DOC, DriveService, FILES, FOLDER, SHEET, SHORTCUT, type DriveRow } from '../connections/drive';
import type { Upload } from '../common/uploads';
import { FixedPart, GoogleDoc, nextRequests, parseMarkdown, readUnits, toMarkdown } from './google-doc';

const DOCS = 'https://docs.googleapis.com/v1/documents';
const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const KEEP_LIST_MS = 10_000;
const MAX_ROWS = 500, MAX_COLUMNS = 52;
const File = z.object({
  id: z.string(), name: z.string(), mimeType: z.string(), parents: z.array(z.string()).default([]), modifiedTime: z.string(), size: z.coerce.number().default(0),
  webViewLink: z.url({ protocol: /^https$/ }).optional(), appProperties: z.object({ lifeos: z.string().optional() }).default({}), shortcutDetails: z.object({ targetId: z.string(), targetMimeType: z.string() }).optional(),
});
const FileList = z.object({ nextPageToken: z.string().optional(), files: z.array(File) });
/** `id` is what sits in the folder and `target` what it opens: the same, unless it is a shortcut. `project` is set on a project's own folder. */
interface Entry { path: string; id: string; target: string; type: string; parent: string; modifiedAt: string; sizeBytes: number; url?: string; project?: string }
interface Project { id: string; name: string }
/** The folder that holds every project's, for the Notes page. */
export const ALL: Project = { id: 'root', name: 'LifeOS' };
interface Listing { root: string; entries: Entry[]; at: number }

const versionOf = (body: string) => createHash('sha256').update(body).digest('hex');
const missing = () => new NotFoundException({ code: 'not_found', message: 'That note is not in the project’s folder any more' });
const refuse = (message: string) => new BadRequestException({ code: 'bad_request', message });
const taken = () => new ConflictException({ code: 'conflict', message: 'There is already something with that name' });
const changed = (body: string) => new ConflictException({ code: 'conflict', message: 'This note changed somewhere else', details: { body, version: versionOf(body) } });
const parentOf = (path: string) => path.split('/').slice(0, -1).join('/');
const nameOf = (path: string) => path.split('/').pop()!;
const understood = <T>(schema: z.ZodType<T>, reply: unknown) => {
  const r = schema.safeParse(reply);
  if (!r.success) throw new Error('Google sent a reply LifeOS does not understand');
  return r.data;
};
const plainName = (path: string) => nameOf(path).replace(/\.(md|sheet)$/i, '');
const column = (n: number): string => (n < 26 ? '' : column(Math.floor(n / 26) - 1)) + String.fromCharCode(65 + (n % 26));
const inTab = (tab: string, cells: string) => encodeURIComponent(`'${tab.replace(/'/g, "''")}'!${cells}`);

/** A project's notes in its own Google Drive folder. Google Docs are read and written as Markdown, in place. */
@Injectable()
export class DriveNotes {
  private readonly lists = new Map<string, Listing>();
  private readonly begins = new Map<string, { at: string; start: string }>();
  constructor(private readonly connections: ConnectionsService, private readonly drive: DriveService) {}

  async tree(row: DriveRow, project: Project): Promise<Pick<NotesTree, 'folders' | 'files' | 'url'>> {
    const { root, entries } = await this.list(row, project, true);
    return {
      url: `https://drive.google.com/drive/folders/${root}`,
      folders: entries.filter((e) => e.type === FOLDER).map((e) => e.path),
      files: entries.filter((e) => e.type !== FOLDER).map(({ path, sizeBytes, modifiedAt, url }) => ({ path, sizeBytes, modifiedAt, url })),
    };
  }

  async read(row: DriveRow, project: Project, path: string): Promise<NoteText> {
    const body = await this.text(row, await this.entry(row, project, path));
    return { path, body, version: versionOf(body) };
  }

  /** Saves the parts that changed since `version`. A Doc that changed meanwhile comes back with a 409 instead. */
  async save(row: DriveRow, project: Project, b: z.infer<typeof NoteSave>, keep: (old: string) => Promise<void>): Promise<NoteText> {
    if (b.version === null) {
      const made = await this.create(row, project, b.path, DOC);
      const body = b.body.trim() ? await this.write(row, made, b.body) : '';
      return { path: b.path, body, version: versionOf(body) };
    }
    const file = await this.entry(row, project, b.path);
    if (file.type !== DOC) {
      const old = await this.text(row, file);
      if (versionOf(old) !== b.version) throw changed(old);
      if (old !== b.body) {
        await keep(old);
        await this.connections.request('Google Drive', `${UPLOAD}/${encodeURIComponent(file.target)}?uploadType=media`, { method: 'PATCH', headers: { ...(await this.drive.auth(row)), 'content-type': 'text/markdown; charset=UTF-8' }, body: b.body }, 30);
      }
      return { path: b.path, body: b.body, version: versionOf(b.body) };
    }
    const doc = await this.doc(row, file.target);
    const old = toMarkdown(readUnits(doc));
    if (versionOf(old) !== b.version) throw changed(old);
    if (old === b.body) return { path: b.path, body: old, version: b.version };
    await keep(old);
    const body = await this.write(row, file.target, b.body, doc);
    return { path: b.path, body, version: versionOf(body) };
  }

  async search(row: DriveRow, project: Project, q: string): Promise<NoteFound[]> {
    const { entries } = await this.list(row, project, false);
    const query = new URLSearchParams({ q: `trashed=false and fullText contains '${q.replace(/[\\']/g, '\\$&')}'`, pageSize: '200', fields: 'files(id,name,mimeType,modifiedTime)' });
    const { files } = understood(FileList, await this.connections.getJson('Google Drive', `${FILES}?${query}`, await this.drive.auth(row)));
    const words = q.toLowerCase().split(/\s+/);
    return entries.filter((e) => e.type !== FOLDER && (files.some((f) => f.id === e.target) || words.every((w) => e.path.toLowerCase().includes(w)))).map((e) => ({ path: e.path, around: '' }));
  }

  /** How the newest notes begin, for their tiles. Kept while a note is unchanged, so an open page doesn't read them all again and again. */
  async starts(row: DriveRow, project: Project): Promise<NoteFound[]> {
    const { entries } = await this.list(row, project, false);
    const newest = entries.filter((e) => /\.md$/i.test(e.path)).sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt)).slice(0, NOTE_TILES);
    return Promise.all(newest.map(async (file) => {
      const known = this.begins.get(file.target);
      if (known?.at === file.modifiedAt) return { path: file.path, around: known.start };
      const start = noteStart(file.path, await this.text(row, file).catch(() => ''));
      this.begins.set(file.target, { at: file.modifiedAt, start });
      return { path: file.path, around: start };
    }));
  }

  /** The project whose folder this is in, seen from the Notes page, and its path there. */
  async inProject(row: DriveRow, path: string) {
    const { entries } = await this.list(row, ALL, false);
    const [own] = entries.filter((e) => e.project && path.startsWith(`${e.path}/`)).sort((a, b) => b.path.length - a.path.length);
    return own ? { projectId: own.project!, path: path.slice(own.path.length + 1) } : null;
  }

  async bytes(row: DriveRow, project: Project, path: string) {
    const file = await this.entry(row, project, path);
    const type = typeByName(path);
    if (!type || file.type.startsWith('application/vnd.google-apps')) throw missing();
    if (file.sizeBytes > MAX_UPLOAD_BYTES) throw refuse('That file is too big to show here. Open it in Google Drive.');
    return { type, bytes: Buffer.from(await (await this.download(row, file.target)).arrayBuffer()) };
  }

  async addFolder(row: DriveRow, project: Project, path: string) { await this.create(row, project, path, FOLDER); }
  async addSheet(row: DriveRow, project: Project, path: string) { await this.create(row, project, path, SHEET); }

  async upload(row: DriveRow, project: Project, path: string, file: Upload) {
    const parent = await this.freePlace(row, project, path);
    await this.drive.upload(row, project, { name: nameOf(path), type: typeByName(path) ?? 'application/octet-stream', bytes: file.buffer }, false, parent);
    this.forget(row);
  }

  async move(row: DriveRow, project: Project, from: string, to: string) {
    const file = await this.entry(row, project, from, true);
    const parent = await this.freePlace(row, project, to, file.id);
    const google = file.type === DOC || file.type === SHEET;
    const moved: Record<string, string> = parent === file.parent ? {} : { addParents: parent, removeParents: file.parent };
    await this.drive.send(row, `${FILES}/${encodeURIComponent(file.id)}?${new URLSearchParams({ fields: 'id', ...moved })}`, { name: google ? plainName(to) : nameOf(to) }, {}, 'PATCH');
    this.forget(row);
  }

  /** To the trash in Drive, where Google keeps it for 30 days. A file you picked only loses its shortcut here. */
  async remove(row: DriveRow, project: Project, path: string) {
    const file = await this.entry(row, project, path, true);
    if (file.project) throw refuse('That folder belongs to a project. Delete it in Google Drive if you are sure');
    await this.drive.send(row, `${FILES}/${encodeURIComponent(file.id)}?fields=id`, { trashed: true }, {}, 'PATCH');
    this.forget(row);
  }

  async sheet(row: DriveRow, project: Project, path: string, tab?: string): Promise<SheetTab> {
    return this.readSheet(row, await this.sheetId(row, project, path), tab);
  }

  /** Changes one cell, unless it no longer holds what the change started from. */
  async setCell(row: DriveRow, project: Project, b: z.infer<typeof SheetCell>): Promise<SheetTab> {
    const id = await this.sheetId(row, project, b.path);
    const cell = `${column(b.column)}${b.row + 1}`;
    const [[now = ''] = []] = await this.values(row, id, b.tab, cell, 'FORMULA');
    if (now !== b.was) throw new ConflictException({ code: 'conflict', message: `That cell now says “${now.slice(0, 60)}”. Look at it first, then change it again` });
    await this.drive.send(row, `${SHEETS}/${encodeURIComponent(id)}/values/${inTab(b.tab, cell)}?valueInputOption=USER_ENTERED`, { values: [[b.value]] }, {}, 'PUT', 'Google Sheets');
    return this.readSheet(row, id, b.tab);
  }

  private async sheetId(row: DriveRow, project: Project, path: string) {
    const file = await this.entry(row, project, path);
    if (file.type !== SHEET) throw missing();
    return file.target;
  }

  private async readSheet(row: DriveRow, id: string, wanted?: string): Promise<SheetTab> {
    const about = understood(z.object({ sheets: z.array(z.object({ properties: z.object({ title: z.string(), sheetType: z.string().default('GRID') }) })) }),
      await this.connections.getJson('Google Sheets', `${SHEETS}/${encodeURIComponent(id)}?fields=sheets.properties(title,sheetType)`, await this.drive.auth(row)));
    const tabs = about.sheets.filter((s) => s.properties.sheetType === 'GRID').map((s) => s.properties.title);
    const tab = wanted && tabs.includes(wanted) ? wanted : tabs[0];
    if (!tab) throw missing();
    // One more of each than is shown, to know whether there is more.
    const area = `A1:${column(MAX_COLUMNS)}${MAX_ROWS + 1}`;
    const [shown, typed] = await Promise.all([this.values(row, id, tab, area, 'FORMATTED_VALUE'), this.values(row, id, tab, area, 'FORMULA')]);
    const height = Math.max(shown.length, typed.length), width = Math.max(0, ...shown.map((r) => r.length), ...typed.map((r) => r.length));
    return {
      tabs, tab, more: height > MAX_ROWS || width > MAX_COLUMNS,
      rows: Array.from({ length: Math.min(height, MAX_ROWS) }, (_, y) => Array.from({ length: Math.min(width, MAX_COLUMNS) }, (_, x) => ({ shown: shown[y]?.[x] ?? '', typed: typed[y]?.[x] ?? '' }))),
    };
  }

  private async values(row: DriveRow, id: string, tab: string, cells: string, how: 'FORMULA' | 'FORMATTED_VALUE') {
    const query = new URLSearchParams({ valueRenderOption: how, ...(how === 'FORMULA' && { dateTimeRenderOption: 'FORMATTED_STRING' }) });
    const reply = await this.connections.getJson('Google Sheets', `${SHEETS}/${encodeURIComponent(id)}/values/${inTab(tab, cells)}?${query}`, await this.drive.auth(row));
    return understood(z.object({ values: z.array(z.array(z.union([z.string(), z.number(), z.boolean()]).transform((v) => (typeof v === 'boolean' ? String(v).toUpperCase() : String(v))))).default([]) }), reply).values;
  }

  private async text(row: DriveRow, file: Entry) {
    if (file.type === DOC) return toMarkdown(readUnits(await this.doc(row, file.target)));
    if (file.type.startsWith('application/vnd.google-apps') || !/\.md$/i.test(file.path)) throw missing();
    if (file.sizeBytes > MAX_NOTE) throw refuse('That note is over 2 MB. Open it in Google Drive.');
    return (await this.download(row, file.target)).text();
  }

  private async download(row: DriveRow, id: string) {
    return this.connections.request('Google Drive', `${FILES}/${encodeURIComponent(id)}?alt=media`, { headers: await this.drive.auth(row) }, 60);
  }

  private async doc(row: DriveRow, id: string) {
    return understood(GoogleDoc, await this.connections.getJson('Google Docs', `${DOCS}/${encodeURIComponent(id)}`, await this.drive.auth(row)));
  }

  // Google refuses a write when the Doc is no longer the one that was read, so nothing typed there meanwhile is lost.
  private async write(row: DriveRow, id: string, markdown: string, read?: GoogleDoc): Promise<string> {
    const blocks = parseMarkdown(markdown);
    let doc = read ?? await this.doc(row, id);
    for (let pass = 0; pass < 10; pass++) {
      let requests;
      try { requests = nextRequests(doc, blocks); } catch (e) {
        throw e instanceof FixedPart ? refuse('Pictures, chips, joined cells and a table of contents can only be changed in Google Docs') : e;
      }
      if (!requests.length) return toMarkdown(readUnits(doc));
      const url = `${DOCS}/${encodeURIComponent(id)}:batchUpdate`;
      try {
        await this.drive.send(row, url, { requests, writeControl: { requiredRevisionId: doc.revisionId } }, {}, 'POST', 'Google Docs');
      } catch (e) {
        const now = await this.doc(row, id).catch(() => null);
        throw now && now.revisionId !== doc.revisionId ? changed(toMarkdown(readUnits(now))) : e;
      }
      doc = await this.doc(row, id);
    }
    throw refuse('Google Docs could not take all of this change');
  }

  private async create(row: DriveRow, project: Project, path: string, mimeType: string) {
    const parent = await this.freePlace(row, project, path);
    const made = await this.drive.send(row, `${FILES}?fields=id`, { name: mimeType === FOLDER ? nameOf(path) : plainName(path), mimeType, parents: [parent] });
    this.forget(row);
    return understood(z.object({ id: z.string() }), await made.json().catch(() => null)).id;
  }

  /** The folder a new file goes in. Drive allows two files with one name; here each needs its own. */
  private async freePlace(row: DriveRow, project: Project, path: string, own?: string) {
    const { root, entries } = await this.list(row, project, true);
    if (entries.some((e) => e.path.toLowerCase() === path.toLowerCase() && e.id !== own)) throw taken();
    const parent = parentOf(path);
    if (!parent) return root;
    const folder = entries.find((e) => e.path === parent && e.type === FOLDER);
    if (!folder) throw refuse('That folder is not there any more');
    return folder.id;
  }

  private async entry(row: DriveRow, project: Project, path: string, fresh = false) {
    const find = async (again: boolean) => (await this.list(row, project, again)).entries.find((e) => e.path === path);
    const found = (await find(fresh)) ?? (fresh ? undefined : await find(true));
    if (!found) throw missing();
    return found;
  }

  // The Notes page lists every project's files too, so all of this person's lists are read again.
  private forget(row: DriveRow) { for (const key of this.lists.keys()) if (key.startsWith(`${row.userId}:`)) this.lists.delete(key); }

  // LifeOS can only see files it made or you picked, so one list of them all is quicker than asking folder by folder.
  private async list(row: DriveRow, project: Project, fresh: boolean): Promise<Listing> {
    const key = `${row.userId}:${project.id}`;
    const known = this.lists.get(key);
    if (known && !fresh && Date.now() - known.at < KEEP_LIST_MS) return known;
    const root = await (project.id === ALL.id ? this.drive.topFolder(row) : this.drive.projectFolder(row, project));
    const files: z.infer<typeof File>[] = [];
    let pageToken: string | undefined;
    do {
      const query = new URLSearchParams({ q: 'trashed=false', pageSize: '1000', fields: 'nextPageToken,files(id,name,mimeType,parents,modifiedTime,size,webViewLink,appProperties,shortcutDetails(targetId,targetMimeType))', ...(pageToken && { pageToken }) });
      const page = understood(FileList, await this.connections.getJson('Google Drive', `${FILES}?${query}`, await this.drive.auth(row)));
      files.push(...page.files);
      pageToken = page.nextPageToken;
    } while (pageToken);

    const entries: Entry[] = [];
    const seen = new Set<string>();
    const visit = (parent: string, folder: string) => {
      if (seen.has(parent)) return;
      seen.add(parent);
      const names = new Set<string>();
      for (const f of files.filter((x) => x.parents.includes(parent)).sort((a, b) => a.id.localeCompare(b.id))) {
        const type = f.shortcutDetails?.targetMimeType ?? f.mimeType;
        if (f.mimeType === SHORTCUT && type === FOLDER) continue; // LifeOS can't see inside a folder it didn't make
        const ext = type === DOC ? '.md' : type === SHEET ? '.sheet' : '';
        const safe = f.name.replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '').slice(0, 150);
        const base = safe && vaultPath(safe + ext) ? safe : 'Untitled';
        let name = base + ext;
        const dot = ext ? base.length : Math.max(base.lastIndexOf('.'), 0) || base.length;
        for (let n = 2; names.has(name.toLowerCase()); n++) name = `${base.slice(0, dot)} (${n})${base.slice(dot)}${ext}`;
        names.add(name.toLowerCase());
        const path = folder ? `${folder}/${name}` : name;
        entries.push({ path, id: f.id, target: f.shortcutDetails?.targetId ?? f.id, type, parent, modifiedAt: (files.find((x) => x.id === f.shortcutDetails?.targetId) ?? f).modifiedTime, sizeBytes: f.size, url: f.webViewLink, project: f.mimeType === FOLDER ? f.appProperties.lifeos : undefined });
        if (f.mimeType === FOLDER) visit(f.id, path);
      }
    };
    visit(root, '');
    const listing = { root, entries, at: Date.now() };
    this.lists.set(key, listing);
    return listing;
  }
}
