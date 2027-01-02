import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { open, readdir, rm, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { and, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { schema, type Db } from '@lifeos/db';
import {
  FolderFileQuery, folderKey, GithubLink, githubRepo, GithubSync, linkKind, LinkCreate, MAX_UPLOAD_BYTES, MilestoneCreate, MilestonePatch, NoteCreate, NotesImport, ProjectPatch, sheetType, typeByName, uploadType,
  type Features, type GithubInfo, type ProjectFolder, type SheetRows,
} from '@lifeos/shared';
import { CONFIG, DB, type Config } from '../config';
import { fileInside, walk } from '../common/folder';
import { sendBytes, sendFile } from '../common/send';
import { FILE, readUpload, storeUpload, uploadName, type Upload } from '../common/uploads';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentUser } from '../auth/session.guard';
import type { SessionUser } from '../auth/session.service';
import { ROW, TABLE } from './project-tables.controller';
import { ConnectionsService } from '../connections/connections.service';
import { DriveService, DRIVE_LINK, withDrive, type DriveRow } from '../connections/drive';
import { SignInService } from '../connections/sign-in.service';
import { GithubIssuesService } from './github-issues.service';
import { projectNamed } from '../tasks/tasks.service';

const { projects, milestones, projectLinks: links, projectNotes: notes, attachments, tasks } = schema;
const IdParam = new ParseUUIDPipe();
const PROJECT = { id: projects.id, name: projects.name, color: projects.color, kind: projects.kind, goal: projects.goal, tracking: projects.tracking, sections: projects.sections, notesIn: projects.notesIn, notesFolder: projects.notesFolder, github: projects.github, shelved: projects.shelved, archivedAt: projects.archivedAt };
const MILESTONE = { id: milestones.id, projectId: milestones.projectId, name: milestones.name, dueDate: milestones.dueDate, doneAt: milestones.doneAt };
const LINK = { id: links.id, projectId: links.projectId, kind: links.kind, url: links.url, title: links.title, info: links.info, checkedAt: links.checkedAt };
const NOTE = { id: notes.id, projectId: notes.projectId, source: notes.source, title: notes.title, url: notes.url, body: notes.body, createdAt: notes.createdAt };
const AsQuery = new ZodPipe(z.object({ as: z.enum(['file', 'sheet']).default('file') }));
const CommitWeeks = z.array(z.object({ week: z.number(), total: z.number().int().nonnegative() }));
const missing = (what: string) => new NotFoundException({ code: 'not_found', message: `${what} not found` });

// Repo facts from api.github.com, a fixed host, so a pasted link can't point the server anywhere else. Private repos need the GitHub sign-in.
async function githubInfo(url: string, token: string | null): Promise<GithubInfo> {
  const gh = githubRepo(url)!;
  const read = (path = '') => fetch(`https://api.github.com/repos/${gh.owner}/${gh.repo}${path}`, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'LifeOS', ...(token ? { authorization: `Bearer ${token}` } : {}) }, signal: AbortSignal.timeout(5000) });
  try {
    const res = await read();
    if (res.status === 401 && token) return githubInfo(url, null); // access was revoked; public repos still work
    if (res.status === 404) return { error: 'not_found' };
    if (!res.ok) return { error: 'unreachable' };
    const r = (await res.json()) as { description: string | null; stargazers_count: number; forks_count: number; open_issues_count: number; pushed_at: string };
    // GitHub answers 202 without numbers while it is still counting; the next refresh gets them.
    const weeks = await read('/stats/commit_activity').then((x) => (x.status === 200 ? x.json() : null)).then((x) => CommitWeeks.parse(x).slice(-12)).catch(() => undefined);
    return { ...(weeks?.length ? { weeks } : {}), description: r.description, stars: r.stargazers_count, forks: r.forks_count, openIssues: r.open_issues_count, pushedAt: r.pushed_at };
  } catch {
    return { error: 'unreachable' };
  }
}

@Controller()
export class ProjectsController {
  constructor(@Inject(DB) private readonly db: Db, @Inject(CONFIG) private readonly cfg: Config, private readonly connections: ConnectionsService, private readonly drive: DriveService, private readonly signIn: SignInService, private readonly issues: GithubIssuesService) {}

  private async githubToken(userId: string) {
    const row = await this.connections.find(userId, 'github');
    return row && row.status !== 'setup' ? this.connections.accessToken(row).catch(() => null) : null;
  }

  @Get('projects/all')
  async all(@CurrentUser() u: SessionUser) {
    const [p, m, l, n, f, t, r] = await Promise.all([
      this.db.select(PROJECT).from(projects).where(eq(projects.userId, u.id)).orderBy(projects.createdAt),
      this.db.select(MILESTONE).from(milestones).where(eq(milestones.userId, u.id)).orderBy(milestones.dueDate),
      this.db.select(LINK).from(links).where(eq(links.userId, u.id)).orderBy(links.createdAt),
      this.db.select(NOTE).from(notes).where(eq(notes.userId, u.id)).orderBy(notes.createdAt),
      this.db.select(FILE).from(attachments).where(and(eq(attachments.userId, u.id), inArray(attachments.entity, ['project', 'table_row']))).orderBy(attachments.createdAt),
      this.db.select(TABLE).from(schema.projectTables).where(eq(schema.projectTables.userId, u.id)).orderBy(schema.projectTables.createdAt),
      this.db.select(ROW).from(schema.tableRows).where(eq(schema.tableRows.userId, u.id)).orderBy(schema.tableRows.sortOrder),
    ]);
    return { projects: p, milestones: m, links: l, notes: n, files: f, tables: t, rows: r };
  }

  @Patch('projects/:id')
  async update(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(ProjectPatch)) b: z.infer<typeof ProjectPatch>) {
    await this.ownProject(u.id, id);
    const { archived, shelved, ...fields } = b;
    const away = archived ?? shelved;
    const set = away === undefined ? fields : { ...fields, archivedAt: away ? new Date() : null, shelved: away && !!shelved };
    return this.db.transaction(async (t) => {
      const same = fields.name && await projectNamed(t, u.id, fields.name);
      if (same && same.id !== id) throw new ConflictException({ code: 'conflict', message: `You already have a project called ${same.name}` });
      return (await t.update(projects).set(set).where(eq(projects.id, id)).returning(PROJECT))[0];
    });
  }

  @Put('projects/:id/github')
  async linkGithub(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(GithubLink)) b: z.infer<typeof GithubLink>) {
    await this.ownProject(u.id, id);
    return this.issues.link(u.id, id, b);
  }

  // The cards stay here and the issues stay on GitHub; they only stop following each other.
  @Delete('projects/:id/github') @HttpCode(204)
  async unlinkGithub(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string) {
    await this.ownProject(u.id, id);
    await this.issues.unlink(u.id, id);
  }

  @Get('projects/:id/github/features')
  async features(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Query('fresh') fresh?: string): Promise<Features> {
    await this.ownProject(u.id, id);
    return this.issues.features(u.id, id, fresh === '1');
  }

  @Post('projects/:id/github/sync') @HttpCode(200)
  async syncGithub(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(GithubSync)) b: z.infer<typeof GithubSync>) {
    await this.ownProject(u.id, id);
    return { github: await this.issues.sync(u.id, id, b.today) };
  }

  @Post('milestones')
  async addMilestone(@CurrentUser() u: SessionUser, @Body(new ZodPipe(MilestoneCreate)) b: z.infer<typeof MilestoneCreate>) {
    await this.ownProject(u.id, b.projectId);
    const [row] = await this.db.insert(milestones).values({ ...b, userId: u.id }).onConflictDoNothing().returning(MILESTONE);
    return row ?? (await this.ownMilestone(u.id, b.id));
  }

  @Patch('milestones/:id')
  async updateMilestone(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(MilestonePatch)) b: z.infer<typeof MilestonePatch>) {
    await this.ownMilestone(u.id, id);
    const { done, ...fields } = b;
    const set = done === undefined ? fields : { ...fields, doneAt: done ? new Date() : null };
    return (await this.db.update(milestones).set(set).where(eq(milestones.id, id)).returning(MILESTONE))[0];
  }

  @Delete('milestones/:id') @HttpCode(204)
  async removeMilestone(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string) {
    await this.ownMilestone(u.id, id);
    await this.db.transaction(async (t) => {
      await t.update(tasks).set({ milestoneId: null }).where(eq(tasks.milestoneId, id));
      await t.delete(milestones).where(eq(milestones.id, id));
    });
  }

  @Post('project-links')
  async addLink(@CurrentUser() u: SessionUser, @Body(new ZodPipe(LinkCreate)) b: z.infer<typeof LinkCreate>) {
    await this.ownProject(u.id, b.projectId);
    const { kind, title } = linkKind(b.url);
    const info = kind === 'github' ? await githubInfo(b.url, await this.githubToken(u.id)) : null;
    const [row] = await this.db.insert(links).values({ id: b.id, projectId: b.projectId, userId: u.id, url: b.url, kind, title: b.title || title, info, checkedAt: info ? new Date() : null })
      .onConflictDoNothing().returning(LINK);
    if (!row) throw new BadRequestException({ code: 'bad_request', message: 'That link was already added' });
    return row;
  }

  @Post('project-links/:id/refresh') @HttpCode(200)
  async refresh(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string) {
    const [link] = await this.db.select(LINK).from(links).where(and(eq(links.id, id), eq(links.userId, u.id)));
    if (!link) throw missing('Link');
    if (link.kind !== 'github') return link;
    return (await this.db.update(links).set({ info: await githubInfo(link.url, await this.githubToken(u.id)), checkedAt: new Date() }).where(eq(links.id, id)).returning(LINK))[0];
  }

  @Delete('project-links/:id') @HttpCode(204)
  async removeLink(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string) {
    await this.db.delete(links).where(and(eq(links.id, id), eq(links.userId, u.id)));
  }

  @Post('project-notes')
  async addNote(@CurrentUser() u: SessionUser, @Body(new ZodPipe(NoteCreate)) b: z.infer<typeof NoteCreate>) {
    await this.ownProject(u.id, b.projectId);
    const [row] = await this.db.insert(notes).values({ ...b, userId: u.id }).onConflictDoNothing().returning(NOTE);
    if (!row) throw new BadRequestException({ code: 'bad_request', message: 'That note was already added' });
    return row;
  }

  // Keep notes from a Takeout export, parsed in the browser.
  @Post('project-notes/import') @HttpCode(200)
  async importNotes(@CurrentUser() u: SessionUser, @Body(new ZodPipe(NotesImport)) b: z.infer<typeof NotesImport>) {
    await this.ownProject(u.id, b.projectId);
    if (!b.notes.length) return { notes: [] };
    return { notes: await this.db.insert(notes).values(b.notes.map((n) => ({ ...n, projectId: b.projectId, userId: u.id }))).onConflictDoNothing().returning(NOTE) };
  }

  @Delete('project-notes/:id') @HttpCode(204)
  async removeNote(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string) {
    await this.db.delete(notes).where(and(eq(notes.id, id), eq(notes.userId, u.id)));
  }

  @Post('projects/:id/files')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }))
  async upload(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @UploadedFile() file?: Upload) {
    await this.ownProject(u.id, id);
    return storeUpload(this.db, this.cfg.UPLOAD_DIR, u.id, 'project', id, file);
  }

  // Sends a file on to Google Drive, or has Google turn it into a Sheet. LifeOS keeps only a link to it.
  @Post('projects/:id/drive-files')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }))
  async uploadToDrive(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Query(AsQuery) q: { as: 'file' | 'sheet' }, @UploadedFile() file?: Upload) {
    const project = await this.ownProject(u.id, id);
    if (!file) throw new BadRequestException({ code: 'bad_request', message: 'No file was sent' });
    const name = uploadName(file);
    const type = q.as === 'sheet' ? sheetType(name) : /^[\w.+-]+\/[\w.+-]+$/.test(file.mimetype) ? file.mimetype : 'application/octet-stream';
    if (!type) throw new BadRequestException({ code: 'bad_request', message: 'Google Sheets takes CSV, TSV, Excel and ODS files' });
    return this.withDrive(u.id, async (row) => {
      const made = await this.drive.upload(row, project, { name, type, bytes: file.buffer }, q.as === 'sheet');
      return (await this.db.insert(links).values(DRIVE_LINK(u.id, id, made)).returning(LINK))[0];
    });
  }

  @Post('projects/:id/sheets/pick') @HttpCode(200)
  async pickSheets(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string) {
    await this.ownProject(u.id, id);
    return this.signIn.start(u.id, 'drive', { projectId: id, into: 'links' });
  }

  @Get('project-links/:id/sheet')
  async sheet(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string): Promise<SheetRows> {
    const [link] = await this.db.select(LINK).from(links).where(and(eq(links.id, id), eq(links.userId, u.id), eq(links.kind, 'sheet')));
    if (!link?.info?.fileId) throw missing('Sheet');
    return this.withDrive(u.id, (row) => this.drive.rows(row, link.info!.fileId!));
  }

  private withDrive<T>(userId: string, work: (row: DriveRow) => Promise<T>) {
    return withDrive(this.connections, userId, work);
  }

  @Get('files/:id')
  async download(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Res() res: Response) {
    const [f] = await this.db.select({ ...FILE, storagePath: attachments.storagePath }).from(attachments).where(and(eq(attachments.id, id), eq(attachments.userId, u.id)));
    if (!f) throw missing('File');
    const bytes = await readUpload(this.cfg.UPLOAD_DIR, f.storagePath);
    if (!bytes) throw missing('File');
    sendBytes(res, bytes, f.fileName, f.mime);
  }

  @Delete('files/:id') @HttpCode(204)
  async removeFile(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string) {
    const [f] = await this.db.delete(attachments).where(and(eq(attachments.id, id), eq(attachments.userId, u.id))).returning({ path: attachments.storagePath });
    if (f) await rm(resolve(this.cfg.UPLOAD_DIR, f.path), { force: true });
  }

  // The project's subfolder in the owner's project files folder. Nothing here writes, and Docker mounts the folder read-only.
  @Get('projects/:id/folder')
  async folder(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string): Promise<ProjectFolder> {
    const { name } = await this.ownProject(u.id, id);
    const root = this.cfg.PROJECT_FILES_PATH.split(/[\\/]/).filter(Boolean).pop() ?? null;
    if (!root || !u.isOwner) return { root: null, folder: null, files: [], hidden: 0 };
    const dir = await this.projectDir(name);
    if (!dir) return { root, folder: null, files: [], hidden: 0 };
    // shortcut: reads the whole subfolder each time; cache it if a project folder ever holds tens of thousands of files.
    const paths = (await walk(dir.path)).filter((p) => !/(^|\/)(desktop\.ini|thumbs\.db)$/i.test(p));
    const files = await Promise.all(paths.flatMap((path) => {
      const mime = typeByName(path);
      // A file can vanish mid-sync, so a failed stat drops it.
      return mime ? [stat(join(dir.path, path)).then((s) => ({ path, mime, sizeBytes: s.size, modifiedAt: s.mtime.toISOString() }), () => null)] : [];
    }));
    const shown = files.filter((f) => f !== null).sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt) || a.path.localeCompare(b.path));
    return { root, folder: dir.name, files: shown, hidden: paths.length - files.length };
  }

  @Get('projects/:id/folder/file')
  async folderFile(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Query(new ZodPipe(FolderFileQuery)) q: z.infer<typeof FolderFileQuery>, @Res() res: Response) {
    const { name } = await this.ownProject(u.id, id);
    const dir = this.cfg.PROJECT_FILES_PATH && u.isOwner ? await this.projectDir(name) : null;
    const found = dir && (await fileInside(dir.path, q.path));
    if (!found) throw missing('File');
    const handle = await open(found.file);
    const head = Buffer.alloc(8192);
    const { bytesRead } = await handle.read(head, 0, head.length, 0).finally(() => handle.close());
    const mime = uploadType(q.path, head.subarray(0, bytesRead));
    if (!mime) throw new BadRequestException({ code: 'bad_request', message: 'LifeOS can’t show that kind of file' });
    sendFile(res, found.file, q.path.split('/').pop()!, mime);
  }

  private async projectDir(projectName: string) {
    const root = resolve(this.cfg.PROJECT_FILES_DIR || this.cfg.PROJECT_FILES_PATH);
    const entries = await readdir(root, { withFileTypes: true }).catch(() => {
      throw new NotFoundException({ code: 'not_found', message: 'The project files folder can’t be read. Check PROJECT_FILES_PATH.' });
    });
    const key = folderKey(projectName);
    const dir = key && entries.find((e) => e.isDirectory() && !e.name.startsWith('.') && folderKey(e.name) === key);
    return dir ? { name: dir.name, path: join(root, dir.name) } : null;
  }

  private async ownProject(userId: string, id: string) {
    const [p] = await this.db.select({ id: projects.id, name: projects.name }).from(projects).where(and(eq(projects.id, id), eq(projects.userId, userId)));
    if (!p) throw missing('Project');
    return p;
  }

  private async ownMilestone(userId: string, id: string) {
    const [m] = await this.db.select(MILESTONE).from(milestones).where(and(eq(milestones.id, id), eq(milestones.userId, userId)));
    if (!m) throw missing('Milestone');
    return m;
  }
}

