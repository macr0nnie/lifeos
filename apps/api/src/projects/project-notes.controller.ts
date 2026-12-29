import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Post, Put, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { access, mkdir, readdir, readFile, realpath, rename, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { and, desc, eq, inArray, like, notInArray, or, sql } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import type { z } from 'zod';
import { schema, type Db } from '@lifeos/db';
import { MAX_NOTE, MAX_UPLOAD_BYTES, NoteMove, NotePath, NoteSave, SheetCell, SheetQuery, typeByName, uploadType, type NotesFile, type NotesTree, type NoteText, type NoteVersion, type SheetTab, type SignInStart } from '@lifeos/shared';
import { CONFIG, DB, type Config } from '../config';
import { fileInside } from '../common/folder';
import type { Upload } from '../common/uploads';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentUser } from '../auth/session.guard';
import type { SessionUser } from '../auth/session.service';
import { ConnectionsService } from '../connections/connections.service';
import { withDrive } from '../connections/drive';
import { SignInService } from '../connections/sign-in.service';
import { DriveNotes } from './drive-notes';
import { sendBytes, sendFile } from './projects.controller';

const { projects, noteVersions: versions, projectTables: tables, tableRows: rows } = schema;
const IdParam = new ParseUUIDPipe();
const PathQuery = new ZodPipe(NotePath);
const KEEP_VERSIONS = 30;
const VERSION_EVERY_MS = 10 * 60_000;
const versionOf = (body: string | Buffer) => createHash('sha256').update(body).digest('hex');
const missing = () => new NotFoundException({ code: 'not_found', message: 'That note is not in the project’s folder any more' });
const refuse = (message: string) => new BadRequestException({ code: 'bad_request', message });
const taken = () => new ConflictException({ code: 'conflict', message: 'There is already something with that name' });
const exists = (path: string) => stat(path).then(() => true, () => false);

/** A project's notes: files in the folder its owner picked in their Obsidian vault, or in the project's own folder in Google Drive. Every write stays inside that folder. */
@Controller('projects/:id/notes')
export class ProjectNotesController {
  private readonly vault: string;
  private readonly name: string | null;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(@Inject(DB) private readonly db: Db, @Inject(CONFIG) cfg: Config, private readonly connections: ConnectionsService, private readonly signIn: SignInService, private readonly drive: DriveNotes) {
    this.vault = cfg.VAULT_DIR || cfg.OBSIDIAN_VAULT_PATH;
    this.name = cfg.OBSIDIAN_VAULT_PATH.split(/[\\/]/).filter(Boolean).pop() ?? null;
  }

  /** With `place=vault`, what the vault offers even while the notes are in Google Drive, for moving back. */
  @Get()
  async tree(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Query('place') place?: string): Promise<NotesTree> {
    const { folder, notesIn, name } = await this.project(u.id, id);
    if (notesIn === 'drive' && place !== 'vault') {
      const list = await this.inDrive(u.id, (row) => this.drive.tree(row, { id, name }));
      return { place: 'drive', drive: true, root: 'Google Drive', writable: true, folder: `LifeOS/${name}`, ...list };
    }
    const linked = await this.connections.find(u.id, 'drive');
    const base = { place: 'vault' as const, drive: !!linked && linked.status !== 'setup', folder };
    if (!this.name) return { ...base, root: null, writable: false, folders: [], files: [] };
    const writable = await access(this.vault, constants.W_OK).then(() => true, () => false);
    // Before a folder is picked, the vault's own folders are what there is to pick from.
    const { folders, files } = await this.scan(folder ? resolve(this.vault, folder) : this.vault, !!folder).catch(() => ({ folders: [], files: [] }));
    return { ...base, root: this.name, writable, folders, files };
  }

  @Get('file')
  async read(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Query(PathQuery) q: NotePath): Promise<NoteText> {
    const p = await this.project(u.id, id);
    if (p.notesIn === 'drive') return this.inDrive(u.id, (row) => this.drive.read(row, p, q.path));
    const found = await fileInside(await this.base(u.id, id), q.path);
    if (!found) throw missing();
    if (found.size > MAX_NOTE) throw refuse('That note is over 2 MB. Open it in Obsidian.');
    const body = await readFile(found.file, 'utf8');
    return { path: q.path, body, version: versionOf(body) };
  }

  @Get('raw')
  async raw(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Query(PathQuery) q: NotePath, @Res() res: Response) {
    const p = await this.project(u.id, id);
    if (p.notesIn === 'drive') {
      const file = await this.inDrive(u.id, (row) => this.drive.bytes(row, p, q.path));
      return sendBytes(res, file.bytes, q.path.split('/').pop()!, file.type);
    }
    const found = await fileInside(await this.base(u.id, id), q.path);
    const type = typeByName(q.path);
    if (!found || !type) throw missing();
    sendFile(res, found.file, q.path.split('/').pop()!, type);
  }

  /** Saves over the text the edit started from, and nothing else: a note that changed meanwhile comes back with a 409 instead. */
  @Put('file')
  async save(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(NoteSave)) b: z.infer<typeof NoteSave>): Promise<NoteText> {
    const p = await this.project(u.id, id);
    if (p.notesIn === 'drive') return this.oneAtATime(() => this.inDrive(u.id, (row) => this.drive.save(row, p, b, (old) => this.keep(u.id, id, b.path, old))));
    const base = await this.base(u.id, id);
    return this.oneAtATime(async () => {
      if (b.version === null) {
        await writeFile(await this.target(base, b.path), b.body, { flag: 'wx' }).catch((e: NodeJS.ErrnoException) => { throw e.code === 'EEXIST' ? taken() : e; });
        return { path: b.path, body: b.body, version: versionOf(b.body) };
      }
      const found = await fileInside(base, b.path);
      if (!found) throw missing();
      const old = await readFile(found.file, 'utf8');
      if (versionOf(old) !== b.version) {
        throw new ConflictException({ code: 'conflict', message: 'This note changed somewhere else', details: { body: old, version: versionOf(old) } });
      }
      if (old !== b.body) {
        await this.keep(u.id, id, b.path, old);
        await writeFile(found.file, b.body);
      }
      return { path: b.path, body: b.body, version: versionOf(b.body) };
    });
  }

  @Get('versions')
  async versions(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Query(PathQuery) q: NotePath): Promise<NoteVersion[]> {
    const rows = await this.db.select({ id: versions.id, body: versions.body, createdAt: versions.createdAt }).from(versions)
      .where(and(eq(versions.userId, u.id), eq(versions.projectId, id), eq(versions.path, q.path))).orderBy(desc(versions.createdAt));
    return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
  }

  @Post('folders') @HttpCode(204)
  async addFolder(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(PathQuery) b: NotePath) {
    const p = await this.project(u.id, id);
    if (p.notesIn === 'drive') return this.inDrive(u.id, (row) => this.drive.addFolder(row, p, b.path));
    const path = await this.target(await this.base(u.id, id), b.path);
    await mkdir(path).catch((e: NodeJS.ErrnoException) => { throw e.code === 'EEXIST' ? taken() : e; });
  }

  @Post('files')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }))
  async upload(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Query(PathQuery) q: NotePath, @UploadedFile() file?: Upload) {
    if (!file) throw refuse('Choose a file');
    const p = await this.project(u.id, id);
    if (p.notesIn === 'drive') { await this.inDrive(u.id, (row) => this.drive.upload(row, p, q.path, file)); return { path: q.path }; }
    if (!uploadType(q.path, file.buffer)) throw refuse('Only PDF, images, Markdown and text files can be added');
    const path = await this.target(await this.base(u.id, id), q.path);
    await writeFile(path, file.buffer, { flag: 'wx' }).catch((e: NodeJS.ErrnoException) => { throw e.code === 'EEXIST' ? taken() : e; });
    return { path: q.path };
  }

  @Post('move') @HttpCode(204)
  async move(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(NoteMove)) b: z.infer<typeof NoteMove>) {
    if (b.to === b.from) return;
    if (b.to.startsWith(`${b.from}/`)) throw refuse('A folder can’t go inside itself');
    const p = await this.project(u.id, id);
    if (p.notesIn === 'drive') return this.oneAtATime(async () => {
      await this.inDrive(u.id, (row) => this.drive.move(row, p, b.from, b.to));
      await this.moved(id, b.from, b.to);
    });
    const base = await this.base(u.id, id);
    await this.oneAtATime(async () => {
      const from = await this.inside(base, b.from);
      const to = await this.target(base, b.to);
      // On a disk that ignores case, "ideas" and "Ideas" are the same file, and that rename is fine.
      if (b.to.toLowerCase() !== b.from.toLowerCase() && await exists(to)) throw taken();
      await rename(from, to);
      await this.moved(id, b.from, b.to);
    });
  }

  /** What LifeOS keeps about notes follows them to their new place. */
  private async moved(id: string, from: string, to: string) {
    const now = (path: AnyPgColumn) => sql`${to}::text || substr(${path}, char_length(${from}::text) + 1)`;
    const under = (path: AnyPgColumn) => or(eq(path, from), like(path, `${from.replace(/[%_]/g, '\\$&')}/%`));
    await this.db.update(versions).set({ path: now(versions.path) }).where(and(eq(versions.projectId, id), under(versions.path)));
    const own = this.db.select({ id: tables.id }).from(tables).where(eq(tables.projectId, id));
    await this.db.update(rows).set({ notePath: now(rows.notePath) }).where(and(inArray(rows.tableId, own), under(rows.notePath)));
  }

  /** Goes to the vault's own .trash folder, where Obsidian also puts deleted notes, or to the trash in Google Drive. Nothing is erased. */
  @Delete() @HttpCode(204)
  async remove(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Query(PathQuery) q: NotePath) {
    const p = await this.project(u.id, id);
    if (p.notesIn === 'drive') return this.inDrive(u.id, (row) => this.drive.remove(row, p, q.path));
    const base = await this.base(u.id, id);
    await this.oneAtATime(async () => {
      const from = await this.inside(base, q.path);
      const trash = join(this.vault, '.trash');
      await mkdir(trash, { recursive: true });
      const name = q.path.split('/').pop()!;
      const dot = name.lastIndexOf('.');
      const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
      let to = join(trash, name);
      for (let n = 2; await exists(to); n++) to = join(trash, `${stem} ${n}${ext}`);
      await rename(from, to);
    });
  }

  // Google only: Sheets, and files you already have in Drive.
  @Post('sheets') @HttpCode(204)
  async addSheet(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(PathQuery) b: NotePath) {
    await this.inDrive(u.id, async (row) => this.drive.addSheet(row, await this.driveProject(u.id, id), b.path));
  }

  @Get('sheet')
  async sheet(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Query(new ZodPipe(SheetQuery)) q: z.infer<typeof SheetQuery>): Promise<SheetTab> {
    return this.inDrive(u.id, async (row) => this.drive.sheet(row, await this.driveProject(u.id, id), q.path, q.tab));
  }

  @Put('sheet/cell')
  async setCell(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(SheetCell)) b: z.infer<typeof SheetCell>): Promise<SheetTab> {
    return this.oneAtATime(() => this.inDrive(u.id, async (row) => this.drive.setCell(row, await this.driveProject(u.id, id), b)));
  }

  @Post('pick') @HttpCode(200)
  async pick(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string): Promise<SignInStart> {
    await this.driveProject(u.id, id);
    return this.signIn.start(u.id, 'drive', { projectId: id, into: 'notes' });
  }

  private inDrive<T>(userId: string, work: Parameters<typeof withDrive<T>>[2]) { return withDrive(this.connections, userId, work); }

  private async driveProject(userId: string, id: string) {
    const p = await this.project(userId, id);
    if (p.notesIn !== 'drive') throw refuse('This project’s notes are not in Google Drive');
    return p;
  }

  private async project(userId: string, id: string) {
    const [p] = await this.db.select({ id: projects.id, name: projects.name, notesIn: projects.notesIn, folder: projects.notesFolder }).from(projects).where(and(eq(projects.id, id), eq(projects.userId, userId)));
    if (!p) throw new NotFoundException({ code: 'not_found', message: 'Project not found' });
    return p;
  }

  /** The project's folder, made the first time it is needed. */
  private async base(userId: string, id: string) {
    const { folder } = await this.project(userId, id);
    if (!this.name) throw refuse('No Obsidian vault folder is set up');
    if (!folder) throw refuse('Pick where this project’s notes live first');
    const path = resolve(this.vault, folder);
    try {
      if (!(await exists(this.vault))) throw new Error('no vault');
      await mkdir(path, { recursive: true });
      const [vault, real] = await Promise.all([realpath(this.vault), realpath(path)]);
      if (!real.startsWith(vault + sep)) throw new Error('outside the vault');
      return real;
    } catch {
      throw refuse('LifeOS can’t write in that folder of your vault');
    }
  }

  /** An existing file or folder inside `base`. */
  private async inside(base: string, path: string) {
    const real = await realpath(resolve(base, path)).catch(() => { throw missing(); });
    if (!real.startsWith(base + sep)) throw missing();
    return real;
  }

  /** Where a new file or folder goes. Its parent has to be a real folder inside `base`, so no symlink leads out. */
  private async target(base: string, path: string) {
    const parent = await realpath(dirname(resolve(base, path))).catch(() => { throw refuse('That folder is not there any more'); });
    if (parent !== base && !parent.startsWith(base + sep)) throw missing();
    return join(parent, path.split('/').pop()!);
  }

  // shortcut: reads the whole folder each time; cache it if a project ever holds tens of thousands of files.
  private async scan(root: string, withFiles: boolean, folder = ''): Promise<{ folders: string[]; files: NotesFile[] }> {
    const out = { folders: [] as string[], files: [] as NotesFile[] };
    for (const e of (await readdir(resolve(root, folder), { withFileTypes: true })).filter((x) => !x.name.startsWith('.'))) {
      const path = folder + e.name;
      if (e.isDirectory()) {
        const below = await this.scan(root, withFiles, `${path}/`).catch(() => ({ folders: [], files: [] }));
        out.folders.push(path, ...below.folders);
        out.files.push(...below.files);
      } else if (withFiles && e.isFile()) {
        const info = await stat(resolve(root, path)).catch(() => null);
        if (info) out.files.push({ path, sizeBytes: info.size, modifiedAt: info.mtime.toISOString() });
      }
    }
    return out;
  }

  private async keep(userId: string, projectId: string, path: string, body: string) {
    const same = and(eq(versions.projectId, projectId), eq(versions.path, path));
    const [last] = await this.db.select({ at: versions.createdAt }).from(versions).where(same).orderBy(desc(versions.createdAt)).limit(1);
    if (last && Date.now() - last.at.getTime() < VERSION_EVERY_MS) return;
    await this.db.insert(versions).values({ userId, projectId, path, body });
    const newest = this.db.select({ id: versions.id }).from(versions).where(same).orderBy(desc(versions.createdAt)).limit(KEEP_VERSIONS);
    await this.db.delete(versions).where(and(same, notInArray(versions.id, newest)));
  }

  // Two saves of one note must not both read the old text before either writes.
  private oneAtATime<T>(job: () => Promise<T>): Promise<T> {
    const next = this.queue.then(job, job);
    this.queue = next.catch(() => undefined);
    return next;
  }
}

type NotePath = z.infer<typeof NotePath>;
