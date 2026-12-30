import { Body, Controller, Delete, Get, HttpCode, Post, Put, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import type { z } from 'zod';
import { isImage, MAX_UPLOAD_BYTES, NoteLink, NoteMove, NotePath, NoteSave, NoteSearch, typeByName, type NoteFound, type NotesTree, type NoteText, type NoteVersion } from '@lifeos/shared';
import { sendFile } from '../common/send';
import type { Upload } from '../common/uploads';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentUser } from '../auth/session.guard';
import type { SessionUser } from '../auth/session.service';
import { ConnectionsService } from '../connections/connections.service';
import { refuse, VaultFiles, type Place } from './vault-files';

const PathQuery = new ZodPipe(NotePath);
const LinkQuery = new ZodPipe(NoteLink);
const all = (u: SessionUser): Place => ({ userId: u.id, folder: '' });

/** The Notes page: every note in the mounted vault. The routes match a project's notes, so both pages share one tree and editor. */
@Controller('vault/notes')
export class VaultNotesController {
  constructor(private readonly files: VaultFiles, private readonly connections: ConnectionsService) {}

  /** `root` is null when there is no vault folder to write in, or Obsidian is connected to a different vault. The page then only reads. */
  @Get()
  async tree(@CurrentUser() u: SessionUser): Promise<NotesTree> {
    const app = await this.connections.find(u.id, 'obsidian');
    const other = !!app && (app.data as { vault: string }).vault !== this.files.name;
    const list = other ? { root: null, writable: false, folders: [], files: [] } : await this.files.tree(all(u));
    return { place: 'vault', drive: false, folder: null, ...list };
  }

  @Get('file') read(@CurrentUser() u: SessionUser, @Query(PathQuery) q: NotePath): Promise<NoteText> { return this.files.read(all(u), q.path); }

  @Get('raw')
  async raw(@CurrentUser() u: SessionUser, @Query(PathQuery) q: NotePath, @Res() res: Response) {
    const found = await this.files.raw(all(u), q.path);
    sendFile(res, found.file, q.path.split('/').pop()!, found.type);
  }

  @Get('search') search(@CurrentUser() u: SessionUser, @Query(new ZodPipe(NoteSearch)) { q }: z.infer<typeof NoteSearch>): Promise<NoteFound[]> { return this.files.search(all(u), q); }
  @Get('starts') starts(@CurrentUser() u: SessionUser): Promise<NoteFound[]> { return this.files.starts(all(u)); }
  @Get('linked') linked(@CurrentUser() u: SessionUser, @Query(PathQuery) q: NotePath): Promise<string[]> { return this.files.linkedFrom(u.id, q.path); }
  @Get('find') async find(@CurrentUser() u: SessionUser, @Query(LinkQuery) q: NoteLink): Promise<NotePath> { return { path: await this.files.find(u.id, q.from, q.file) }; }

  /** A picture shown inside the note at `from`. */
  @Get('picture')
  async picture(@CurrentUser() u: SessionUser, @Query(LinkQuery) q: NoteLink, @Res() res: Response) {
    const path = await this.files.find(u.id, q.from, q.file);
    if (!isImage(typeByName(path) ?? '')) throw refuse('That is not a picture LifeOS can show');
    await this.raw(u, { path }, res);
  }

  /** Saves over the text the edit started from, and nothing else: a note that changed meanwhile comes back with a 409 instead. */
  @Put('file') save(@CurrentUser() u: SessionUser, @Body(new ZodPipe(NoteSave)) b: z.infer<typeof NoteSave>): Promise<NoteText> { return this.files.save(all(u), b); }

  @Get('versions') async versions(@CurrentUser() u: SessionUser, @Query(PathQuery) q: NotePath): Promise<NoteVersion[]> { return this.files.versions(u.id, await this.files.home(all(u), q.path)); }

  @Post('folders') @HttpCode(204) addFolder(@CurrentUser() u: SessionUser, @Body(PathQuery) b: NotePath) { return this.files.addFolder(all(u), b.path); }

  @Post('files')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }))
  async upload(@CurrentUser() u: SessionUser, @Query(PathQuery) q: NotePath, @UploadedFile() file?: Upload) {
    if (!file) throw refuse('Choose a file');
    await this.files.upload(all(u), q.path, file);
    return { path: q.path };
  }

  @Post('move') @HttpCode(204) move(@CurrentUser() u: SessionUser, @Body(new ZodPipe(NoteMove)) b: z.infer<typeof NoteMove>) { return this.files.move(all(u), b.from, b.to); }
  @Delete() @HttpCode(204) remove(@CurrentUser() u: SessionUser, @Query(PathQuery) q: NotePath) { return this.files.remove(all(u), q.path); }
}

type NotePath = z.infer<typeof NotePath>;
type NoteLink = z.infer<typeof NoteLink>;
