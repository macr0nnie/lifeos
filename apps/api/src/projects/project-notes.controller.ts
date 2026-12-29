import { Body, Controller, Delete, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Post, Put, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { and, eq } from 'drizzle-orm';
import type { z } from 'zod';
import { schema, type Db } from '@lifeos/db';
import { MAX_UPLOAD_BYTES, NoteMove, NotePath, NoteSave, NoteSearch, SheetCell, SheetQuery, type NoteFound, type NotesTree, type NoteText, type NoteVersion, type SheetTab, type SignInStart } from '@lifeos/shared';
import { DB } from '../config';
import { sendBytes, sendFile } from '../common/send';
import type { Upload } from '../common/uploads';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentUser } from '../auth/session.guard';
import type { SessionUser } from '../auth/session.service';
import { ConnectionsService } from '../connections/connections.service';
import { withDrive } from '../connections/drive';
import { SignInService } from '../connections/sign-in.service';
import { refuse, VaultFiles, type Place } from '../vault/vault-files';
import { DriveNotes } from './drive-notes';

const { projects } = schema;
const IdParam = new ParseUUIDPipe();
const PathQuery = new ZodPipe(NotePath);

/** A project's notes: files in the folder its owner picked in their Obsidian vault, or in the project's own folder in Google Drive. */
@Controller('projects/:id/notes')
export class ProjectNotesController {
  constructor(@Inject(DB) private readonly db: Db, private readonly connections: ConnectionsService, private readonly signIn: SignInService, private readonly drive: DriveNotes, private readonly files: VaultFiles) {}

  /** With `place=vault`, what the vault offers even while the notes are in Google Drive, for moving back. */
  @Get()
  async tree(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Query('place') place?: string): Promise<NotesTree> {
    const { folder, notesIn, name } = await this.project(u.id, id);
    if (notesIn === 'drive' && place !== 'vault') {
      const list = await this.inDrive(u.id, (row) => this.drive.tree(row, { id, name }));
      return { place: 'drive', drive: true, root: 'Google Drive', writable: true, folder: `LifeOS/${name}`, ...list };
    }
    const linked = await this.connections.find(u.id, 'drive');
    // Before a folder is picked, the vault's own folders are what there is to pick from.
    const list = await this.files.tree({ userId: u.id, folder: folder ?? '' }, !!folder);
    return { place: 'vault', drive: !!linked && linked.status !== 'setup', folder, ...list };
  }

  @Get('file')
  async read(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Query(PathQuery) q: NotePath): Promise<NoteText> {
    const p = await this.project(u.id, id);
    return p.notesIn === 'drive' ? this.inDrive(u.id, (row) => this.drive.read(row, p, q.path)) : this.files.read(this.place(u, p), q.path);
  }

  @Get('raw')
  async raw(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Query(PathQuery) q: NotePath, @Res() res: Response) {
    const p = await this.project(u.id, id);
    const name = q.path.split('/').pop()!;
    if (p.notesIn === 'drive') {
      const file = await this.inDrive(u.id, (row) => this.drive.bytes(row, p, q.path));
      return sendBytes(res, file.bytes, name, file.type);
    }
    const found = await this.files.raw(this.place(u, p), q.path);
    sendFile(res, found.file, name, found.type);
  }

  @Get('search')
  async search(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Query(new ZodPipe(NoteSearch)) { q }: z.infer<typeof NoteSearch>): Promise<NoteFound[]> {
    const p = await this.project(u.id, id);
    return p.notesIn === 'drive' ? this.inDrive(u.id, (row) => this.drive.search(row, p, q)) : this.files.search(this.place(u, p), q);
  }

  /** Saves over the text the edit started from, and nothing else: a note that changed meanwhile comes back with a 409 instead. */
  @Put('file')
  async save(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(NoteSave)) b: z.infer<typeof NoteSave>): Promise<NoteText> {
    const p = await this.project(u.id, id);
    if (p.notesIn !== 'drive') return this.files.save(this.place(u, p), b);
    return this.files.oneAtATime(() => this.inDrive(u.id, (row) => this.drive.save(row, p, b, (old) => this.files.keep(u.id, { projectId: id, path: b.path }, old))));
  }

  @Get('versions')
  async versions(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Query(PathQuery) q: NotePath): Promise<NoteVersion[]> {
    const p = await this.project(u.id, id);
    return this.files.versions(u.id, p.notesIn === 'drive' ? { projectId: id, path: q.path } : await this.files.home(this.place(u, p), q.path));
  }

  @Post('folders') @HttpCode(204)
  async addFolder(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(PathQuery) b: NotePath) {
    const p = await this.project(u.id, id);
    if (p.notesIn === 'drive') return this.inDrive(u.id, (row) => this.drive.addFolder(row, p, b.path));
    await this.files.addFolder(this.place(u, p), b.path);
  }

  @Post('files')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }))
  async upload(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Query(PathQuery) q: NotePath, @UploadedFile() file?: Upload) {
    if (!file) throw refuse('Choose a file');
    const p = await this.project(u.id, id);
    if (p.notesIn === 'drive') await this.inDrive(u.id, (row) => this.drive.upload(row, p, q.path, file));
    else await this.files.upload(this.place(u, p), q.path, file);
    return { path: q.path };
  }

  @Post('move') @HttpCode(204)
  async move(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(NoteMove)) b: z.infer<typeof NoteMove>) {
    const p = await this.project(u.id, id);
    if (p.notesIn !== 'drive') return this.files.move(this.place(u, p), b.from, b.to);
    if (b.to === b.from) return;
    if (b.to.startsWith(`${b.from}/`)) throw refuse('A folder can’t go inside itself');
    await this.files.oneAtATime(async () => {
      await this.inDrive(u.id, (row) => this.drive.move(row, p, b.from, b.to));
      await this.files.follow(u.id, { projectId: id, path: b.from }, { projectId: id, path: b.to });
      await this.files.followRows(id, b.from, b.to);
    });
  }

  /** Goes to the vault's own .trash folder, or to the trash in Google Drive. Nothing is erased. */
  @Delete() @HttpCode(204)
  async remove(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Query(PathQuery) q: NotePath) {
    const p = await this.project(u.id, id);
    if (p.notesIn === 'drive') return this.inDrive(u.id, (row) => this.drive.remove(row, p, q.path));
    await this.files.remove(this.place(u, p), q.path);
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
    return this.files.oneAtATime(() => this.inDrive(u.id, async (row) => this.drive.setCell(row, await this.driveProject(u.id, id), b)));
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

  private place(u: SessionUser, p: { folder: string | null }): Place {
    if (!p.folder) throw refuse('Pick where this project’s notes live first');
    return { userId: u.id, folder: p.folder };
  }
}

type NotePath = z.infer<typeof NotePath>;
