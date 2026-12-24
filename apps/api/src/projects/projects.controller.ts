import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { createReadStream } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { and, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { schema, type Db } from '@lifeos/db';
import {
  githubRepo, linkKind, LinkCreate, MAX_UPLOAD_BYTES, MilestoneCreate, MilestonePatch, NoteCreate, NotesImport, ProjectPatch, uploadType, type GithubInfo,
} from '@lifeos/shared';
import { CONFIG, DB, type Config } from '../config';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentUser } from '../auth/session.guard';
import type { SessionUser } from '../auth/session.service';
import { ConnectionsService } from '../connections/connections.service';

const { projects, milestones, projectLinks: links, projectNotes: notes, attachments, tasks } = schema;
const IdParam = new ParseUUIDPipe();
const KindQuery = new ZodPipe(z.object({ kind: z.enum(['file', 'pin']).default('file') }));
const PROJECT = { id: projects.id, name: projects.name, color: projects.color, kind: projects.kind, goal: projects.goal, archivedAt: projects.archivedAt };
const MILESTONE = { id: milestones.id, projectId: milestones.projectId, name: milestones.name, dueDate: milestones.dueDate, doneAt: milestones.doneAt };
const LINK = { id: links.id, projectId: links.projectId, kind: links.kind, url: links.url, title: links.title, info: links.info, checkedAt: links.checkedAt };
const NOTE = { id: notes.id, projectId: notes.projectId, source: notes.source, title: notes.title, url: notes.url, body: notes.body, createdAt: notes.createdAt };
const FILE = { id: attachments.id, entity: attachments.entity, entityId: attachments.entityId, fileName: attachments.fileName, mime: attachments.mime, sizeBytes: attachments.sizeBytes, createdAt: attachments.createdAt };
const ENTITY = { file: 'project', pin: 'project_pin' } as const;
interface Upload { originalname: string; size: number; buffer: Buffer }
const missing = (what: string) => new NotFoundException({ code: 'not_found', message: `${what} not found` });

// Repo facts from api.github.com, a fixed host, so a pasted link can't point the server anywhere else. Private repos need the GitHub sign-in.
async function githubInfo(url: string, token: string | null): Promise<GithubInfo> {
  const gh = githubRepo(url)!;
  try {
    const res = await fetch(`https://api.github.com/repos/${gh.owner}/${gh.repo}`, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'LifeOS', ...(token ? { authorization: `Bearer ${token}` } : {}) }, signal: AbortSignal.timeout(5000) });
    if (res.status === 401 && token) return githubInfo(url, null); // access was revoked; public repos still work
    if (res.status === 404) return { error: 'not_found' };
    if (!res.ok) return { error: 'unreachable' };
    const r = (await res.json()) as { description: string | null; stargazers_count: number; forks_count: number; open_issues_count: number; pushed_at: string };
    return { description: r.description, stars: r.stargazers_count, forks: r.forks_count, openIssues: r.open_issues_count, pushedAt: r.pushed_at };
  } catch {
    return { error: 'unreachable' };
  }
}

@Controller()
export class ProjectsController {
  constructor(@Inject(DB) private readonly db: Db, @Inject(CONFIG) private readonly cfg: Config, private readonly connections: ConnectionsService) {}

  private async githubToken(userId: string) {
    const row = await this.connections.find(userId, 'github');
    return row && row.status !== 'setup' ? this.connections.accessToken(row).catch(() => null) : null;
  }

  @Get('projects/all')
  async all(@CurrentUser() u: SessionUser) {
    const [p, m, l, n, f] = await Promise.all([
      this.db.select(PROJECT).from(projects).where(eq(projects.userId, u.id)).orderBy(projects.createdAt),
      this.db.select(MILESTONE).from(milestones).where(eq(milestones.userId, u.id)).orderBy(milestones.dueDate),
      this.db.select(LINK).from(links).where(eq(links.userId, u.id)).orderBy(links.createdAt),
      this.db.select(NOTE).from(notes).where(eq(notes.userId, u.id)).orderBy(notes.createdAt),
      this.db.select(FILE).from(attachments).where(and(eq(attachments.userId, u.id), inArray(attachments.entity, ['project', 'project_pin']))).orderBy(attachments.createdAt),
    ]);
    return { projects: p, milestones: m, links: l, notes: n, files: f };
  }

  @Patch('projects/:id')
  async update(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(ProjectPatch)) b: z.infer<typeof ProjectPatch>) {
    await this.ownProject(u.id, id);
    const { archived, ...fields } = b;
    const set = archived === undefined ? fields : { ...fields, archivedAt: archived ? new Date() : null };
    return (await this.db.update(projects).set(set).where(eq(projects.id, id)).returning(PROJECT))[0];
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

  // Files and vision-board images: allowed types only, checked against their first bytes, kept on the server's disk.
  @Post('projects/:id/files')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }))
  async upload(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Query(KindQuery) q: { kind: 'file' | 'pin' }, @UploadedFile() file?: Upload) {
    await this.ownProject(u.id, id);
    if (!file) throw new BadRequestException({ code: 'bad_request', message: 'No file was sent' });
    const name = Buffer.from(file.originalname, 'latin1').toString('utf8').replace(/[\\/\0]/g, '_').slice(0, 200);
    const mime = uploadType(name, file.buffer);
    if (!mime || (q.kind === 'pin' && !mime.startsWith('image/'))) {
      throw new BadRequestException({ code: 'bad_request', message: q.kind === 'pin' ? 'Vision board takes PNG, JPG, GIF or WebP images' : 'Allowed: PDF, PNG, JPG, GIF, WebP, Markdown and text files' });
    }
    const fileId = crypto.randomUUID();
    const dir = resolve(this.cfg.UPLOAD_DIR, u.id);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, fileId), file.buffer);
    const [row] = await this.db.insert(attachments).values({ id: fileId, userId: u.id, entity: ENTITY[q.kind], entityId: id, fileName: name, mime, sizeBytes: file.size, storagePath: join(u.id, fileId) }).returning(FILE);
    return row;
  }

  @Get('files/:id')
  async download(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Res() res: Response) {
    const [f] = await this.db.select({ ...FILE, storagePath: attachments.storagePath }).from(attachments).where(and(eq(attachments.id, id), eq(attachments.userId, u.id)));
    if (!f) throw missing('File');
    const inline = f.mime.startsWith('image/') || f.mime === 'application/pdf' || f.mime.startsWith('text/');
    res.setHeader('content-type', f.mime.startsWith('text/') ? 'text/plain; charset=utf-8' : f.mime);
    res.setHeader('content-disposition', `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.fileName)}`);
    res.setHeader('cache-control', 'private, max-age=3600');
    res.setHeader('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'");
    createReadStream(resolve(this.cfg.UPLOAD_DIR, f.storagePath)).on('error', () => res.status(404).end()).pipe(res);
  }

  @Delete('files/:id') @HttpCode(204)
  async removeFile(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string) {
    const [f] = await this.db.delete(attachments).where(and(eq(attachments.id, id), eq(attachments.userId, u.id))).returning({ path: attachments.storagePath });
    if (f) await rm(resolve(this.cfg.UPLOAD_DIR, f.path), { force: true });
  }

  private async ownProject(userId: string, id: string) {
    const [p] = await this.db.select({ id: projects.id }).from(projects).where(and(eq(projects.id, id), eq(projects.userId, userId)));
    if (!p) throw missing('Project');
  }

  private async ownMilestone(userId: string, id: string) {
    const [m] = await this.db.select(MILESTONE).from(milestones).where(and(eq(milestones.id, id), eq(milestones.userId, userId)));
    if (!m) throw missing('Milestone');
    return m;
  }
}

