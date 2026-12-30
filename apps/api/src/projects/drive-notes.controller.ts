import { Body, Controller, Delete, Get, HttpCode, Inject, Post, Put, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { and, eq } from 'drizzle-orm';
import type { z } from 'zod';
import { schema, type Db } from '@lifeos/db';
import { MAX_UPLOAD_BYTES, NoteMove, NotePath, NoteSave, NoteSearch, SheetCell, SheetQuery, type NoteFound, type NotesTree, type NoteText, type NoteVersion, type SheetTab, type SignInStart } from '@lifeos/shared';
import { DB } from '../config';
import { sendBytes } from '../common/send';
import type { Upload } from '../common/uploads';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentUser } from '../auth/session.guard';
import type { SessionUser } from '../auth/session.service';
import { ConnectionsService } from '../connections/connections.service';
import { withDrive, type DriveRow } from '../connections/drive';
import { SignInService } from '../connections/sign-in.service';
import { refuse, VaultFiles, type Home } from '../vault/vault-files';
import { ALL, DriveNotes } from './drive-notes';

const { projects } = schema;
const PathQuery = new ZodPipe(NotePath);

/** The Notes page on Google Drive: everything in the LifeOS folder there, with each project's own folder. The routes match those of the vault. */
@Controller('drive/notes')
export class DriveNotesController {
  constructor(@Inject(DB) private readonly db: Db, private readonly connections: ConnectionsService, private readonly signIn: SignInService, private readonly drive: DriveNotes, private readonly files: VaultFiles) {}

  @Get()
  async tree(@CurrentUser() u: SessionUser): Promise<NotesTree> {
    const list = await this.inDrive(u, (row) => this.drive.tree(row, ALL));
    return { place: 'drive', drive: true, root: 'Google Drive', writable: true, folder: 'LifeOS', ...list };
  }

  @Get('file') read(@CurrentUser() u: SessionUser, @Query(PathQuery) q: NotePath): Promise<NoteText> { return this.inDrive(u, (row) => this.drive.read(row, ALL, q.path)); }
  @Get('search') search(@CurrentUser() u: SessionUser, @Query(new ZodPipe(NoteSearch)) { q }: z.infer<typeof NoteSearch>): Promise<NoteFound[]> { return this.inDrive(u, (row) => this.drive.search(row, ALL, q)); }
  @Get('starts') starts(@CurrentUser() u: SessionUser): Promise<NoteFound[]> { return this.inDrive(u, (row) => this.drive.starts(row, ALL)); }

  @Get('raw')
  async raw(@CurrentUser() u: SessionUser, @Query(PathQuery) q: NotePath, @Res() res: Response) {
    const file = await this.inDrive(u, (row) => this.drive.bytes(row, ALL, q.path));
    sendBytes(res, file.bytes, q.path.split('/').pop()!, file.type);
  }

  /** Saves over the text the edit started from, and nothing else: a note that changed meanwhile comes back with a 409 instead. */
  @Put('file')
  save(@CurrentUser() u: SessionUser, @Body(new ZodPipe(NoteSave)) b: z.infer<typeof NoteSave>): Promise<NoteText> {
    return this.files.oneAtATime(() => this.inDrive(u, (row) => this.drive.save(row, ALL, b, async (old) => this.files.keep(u.id, await this.home(row, b.path), old))));
  }

  @Get('versions') versions(@CurrentUser() u: SessionUser, @Query(PathQuery) q: NotePath): Promise<NoteVersion[]> { return this.inDrive(u, async (row) => this.files.versions(u.id, await this.home(row, q.path))); }

  @Post('folders') @HttpCode(204) addFolder(@CurrentUser() u: SessionUser, @Body(PathQuery) b: NotePath) { return this.inDrive(u, (row) => this.drive.addFolder(row, ALL, b.path)); }
  @Post('sheets') @HttpCode(204) addSheet(@CurrentUser() u: SessionUser, @Body(PathQuery) b: NotePath) { return this.inDrive(u, (row) => this.drive.addSheet(row, ALL, b.path)); }

  @Post('files')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }))
  async upload(@CurrentUser() u: SessionUser, @Query(PathQuery) q: NotePath, @UploadedFile() file?: Upload) {
    if (!file) throw refuse('Choose a file');
    await this.inDrive(u, (row) => this.drive.upload(row, ALL, q.path, file));
    return { path: q.path };
  }

  @Post('move') @HttpCode(204)
  async move(@CurrentUser() u: SessionUser, @Body(new ZodPipe(NoteMove)) b: z.infer<typeof NoteMove>) {
    if (b.to === b.from) return;
    if (b.to.startsWith(`${b.from}/`)) throw refuse('A folder can’t go inside itself');
    await this.files.oneAtATime(() => this.inDrive(u, async (row) => {
      const from = await this.home(row, b.from);
      await this.drive.move(row, ALL, b.from, b.to);
      const to = await this.home(row, b.to);
      await this.files.follow(u.id, from, to);
      if (from.projectId) await this.files.followRows(from.projectId, from.path, to.projectId === from.projectId ? to.path : null);
    }));
  }

  /** Goes to the trash in Google Drive. */
  @Delete() @HttpCode(204) remove(@CurrentUser() u: SessionUser, @Query(PathQuery) q: NotePath) { return this.inDrive(u, (row) => this.drive.remove(row, ALL, q.path)); }

  @Get('sheet') sheet(@CurrentUser() u: SessionUser, @Query(new ZodPipe(SheetQuery)) q: z.infer<typeof SheetQuery>): Promise<SheetTab> { return this.inDrive(u, (row) => this.drive.sheet(row, ALL, q.path, q.tab)); }
  @Put('sheet/cell') setCell(@CurrentUser() u: SessionUser, @Body(new ZodPipe(SheetCell)) b: z.infer<typeof SheetCell>): Promise<SheetTab> { return this.files.oneAtATime(() => this.inDrive(u, (row) => this.drive.setCell(row, ALL, b))); }

  /** Google's own picker, for Docs and Sheets you already have. */
  @Post('pick') @HttpCode(200) pick(@CurrentUser() u: SessionUser): Promise<SignInStart> { return this.signIn.start(u.id, 'drive', { projectId: null, into: 'notes' }); }

  private inDrive<T>(u: SessionUser, work: (row: DriveRow) => Promise<T>) { return withDrive(this.connections, u.id, work); }

  // The same earlier versions show here and on the project's page. A name in the vault can't hold a colon, so the two never mix.
  private async home(row: DriveRow, path: string): Promise<Home> {
    const own = await this.drive.inProject(row, path);
    const [project] = own ? await this.db.select({ id: projects.id }).from(projects).where(and(eq(projects.id, own.projectId), eq(projects.userId, row.userId), eq(projects.notesIn, 'drive'))) : [];
    return project ? own! : { projectId: null, path: `drive:${path}` };
  }
}

type NotePath = z.infer<typeof NotePath>;
