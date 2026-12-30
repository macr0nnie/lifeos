import { BadGatewayException, BadRequestException, HttpException, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { schema, type Db } from '@lifeos/db';
import { parseCsv, type SheetRows } from '@lifeos/shared';
import { ConnectionsService } from './connections.service';

const { projectLinks: links } = schema;
export type DriveRow = typeof schema.connections.$inferSelect;
export const SHEET = 'application/vnd.google-apps.spreadsheet';
export const DOC = 'application/vnd.google-apps.document';
export const FOLDER = 'application/vnd.google-apps.folder';
export const SHORTCUT = 'application/vnd.google-apps.shortcut';
export const FILES = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const FIELDS = 'id,name,mimeType,webViewLink,size';
const DriveFile = z.object({ id: z.string(), name: z.string(), mimeType: z.string(), webViewLink: z.url({ protocol: /^https$/ }), size: z.coerce.number().optional() });
type DriveFile = z.infer<typeof DriveFile>;
const MAX_ROWS = 200, MAX_COLUMNS = 30;

export const DRIVE_LINK = (userId: string, projectId: string, f: DriveFile) => ({
  id: crypto.randomUUID(), projectId, userId, kind: f.mimeType === SHEET ? 'sheet' as const : 'drive' as const, url: f.webViewLink, title: f.name.slice(0, 200),
  info: { fileId: f.id, ...(f.size === undefined ? {} : { sizeBytes: f.size }) }, checkedAt: new Date(),
});

function driveFile(reply: unknown) {
  const f = DriveFile.safeParse(reply);
  if (!f.success) throw new Error('Google Drive sent a reply LifeOS does not understand');
  return f.data;
}

/** Files go to LifeOS/<project> in the owner's Drive. LifeOS can only reach what it made there or what the owner picked. */
@Injectable()
export class DriveService {
  private readonly folders = new Map<string, Promise<string>>();
  constructor(private readonly connections: ConnectionsService) {}

  async upload(row: DriveRow, project: { id: string; name: string }, file: { name: string; type: string; bytes: Buffer }, asSheet: boolean, into?: string) {
    const parent = into ?? await this.projectFolder(row, project);
    const start = await this.send(row, `${UPLOAD}?${new URLSearchParams({ uploadType: 'resumable', fields: FIELDS })}`, {
      name: asSheet ? file.name.replace(/\.\w+$/, '') : file.name, parents: [parent], ...(asSheet ? { mimeType: SHEET } : {}),
    }, { 'x-upload-content-type': file.type });
    const session = start.headers.get('location');
    if (!session?.startsWith('https://www.googleapis.com/')) throw new Error('Google Drive did not accept the upload');
    const done = await this.connections.request('Google Drive', session, { method: 'PUT', headers: { 'content-type': file.type }, body: new Uint8Array(file.bytes) }, 120);
    return driveFile(await done.json().catch(() => null));
  }

  // Google's CSV export holds the first tab only.
  async rows(row: DriveRow, fileId: string): Promise<SheetRows> {
    const res = await this.connections.request('Google Drive', `${FILES}/${encodeURIComponent(fileId)}/export?mimeType=text%2Fcsv`, { headers: await this.auth(row) }, 30);
    const rows = parseCsv(await res.text());
    return { rows: rows.slice(0, MAX_ROWS).map((r) => r.slice(0, MAX_COLUMNS)), more: rows.length > MAX_ROWS || rows.some((r) => r.length > MAX_COLUMNS) };
  }

  /** Files you picked stay where they are in Drive; the project's folder gets a shortcut to each. */
  async addShortcuts(row: DriveRow, projectId: string | null, ids: string[]) {
    const parent = await (projectId ? this.projectFolder(row, { id: projectId, name: 'Project' }) : this.topFolder(row));
    const there = await this.connections.getJson('Google Drive', `${FILES}?${new URLSearchParams({ q: `'${parent}' in parents and mimeType='${SHORTCUT}' and trashed=false`, fields: 'files(shortcutDetails(targetId))', pageSize: '1000' })}`, await this.auth(row)) as { files?: { shortcutDetails?: { targetId?: string } }[] };
    for (const id of ids.filter((x) => !there.files?.some((f) => f.shortcutDetails?.targetId === x))) {
      const file = driveFile(await this.connections.getJson('Google Drive', `${FILES}/${encodeURIComponent(id)}?fields=${FIELDS}`, await this.auth(row)));
      await this.send(row, `${FILES}?fields=id`, { name: file.name, mimeType: SHORTCUT, parents: [parent], shortcutDetails: { targetId: id } });
    }
  }

  projectFolder(row: DriveRow, project: { id: string; name: string }) {
    return this.once(`${row.userId}:${project.id}`, async () => this.folder(row, project.id, project.name, await this.topFolder(row)));
  }

  /** LifeOS's own folder, which holds the one of every project. */
  topFolder(row: DriveRow) { return this.once(row.userId, () => this.folder(row, 'root', 'LifeOS')); }

  // Files uploaded together share one lookup, so they don't each make the folder. It is kept for a minute, in case Drive is slow to list a new one.
  private once(key: string, find: () => Promise<string>) {
    const known = this.folders.get(key);
    if (known) return known;
    const finding = find();
    this.folders.set(key, finding);
    const forget = () => this.folders.delete(key);
    finding.then(() => setTimeout(forget, 60_000).unref(), forget);
    return finding;
  }

  // Found by a private tag, not by name, so renaming or moving the folder in Drive is fine.
  private async folder(row: DriveRow, tag: string, name: string, parent?: string) {
    const q = `appProperties has { key='lifeos' and value='${tag}' } and mimeType='${FOLDER}' and trashed=false`;
    const found = z.object({ files: z.array(z.object({ id: z.string() })) }).safeParse(await this.connections.getJson('Google Drive', `${FILES}?${new URLSearchParams({ q, fields: 'files(id)' })}`, await this.auth(row)));
    if (!found.success) throw new Error('Google Drive sent a reply LifeOS does not understand');
    if (found.data.files[0]) return found.data.files[0].id;
    const made = await this.send(row, `${FILES}?fields=${FIELDS}`, { name, mimeType: FOLDER, appProperties: { lifeos: tag }, ...(parent ? { parents: [parent] } : {}) });
    return driveFile(await made.json().catch(() => null)).id;
  }

  async send(row: DriveRow, url: string, body: object, headers: Record<string, string> = {}, method = 'POST', service = 'Google Drive') {
    return this.connections.request(service, url, { method, headers: { ...(await this.auth(row)), 'content-type': 'application/json; charset=UTF-8', ...headers }, body: JSON.stringify(body) }, 20);
  }

  async auth(row: DriveRow) { return { authorization: `Bearer ${await this.connections.accessToken(row)}` }; }
}

export async function withDrive<T>(connections: ConnectionsService, userId: string, work: (row: DriveRow) => Promise<T>) {
  const row = await connections.find(userId, 'drive');
  if (!row || row.status === 'setup') throw new BadRequestException({ code: 'bad_request', message: 'Google Drive is not connected. Sign in under Settings → Connections.' });
  return work(row).catch((e: unknown) => { throw e instanceof HttpException ? e : new BadGatewayException({ code: 'upstream', message: (e as Error).message }); });
}

/** Links the Sheets chosen in Google's picker to a project; one that is already there stays as it is. */
export async function linkPicked(db: Db, connections: ConnectionsService, row: DriveRow, projectId: string, ids: string[]) {
  for (const id of ids) {
    const file = driveFile(await connections.getJson('Google Drive', `${FILES}/${encodeURIComponent(id)}?fields=${FIELDS}`, { authorization: `Bearer ${await connections.accessToken(row)}` }));
    const [have] = await db.select({ id: links.id }).from(links).where(and(eq(links.projectId, projectId), eq(links.url, file.webViewLink)));
    if (!have) await db.insert(links).values(DRIVE_LINK(row.userId, projectId, file));
  }
}
