import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { z } from 'zod';
import { isImage, MAX_UPLOAD_BYTES, NoteLink, NoteMove, NotePath, NoteSave, NoteSearch, vaultPath, typeByName, type NoteFound, type NotesTree, type NoteText, type NoteVersion } from '@lifeos/shared';
import { sendFile } from '../common/send';
import type { Upload } from '../common/uploads';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentUser } from '../auth/session.guard';
import type { SessionUser } from '../auth/session.service';
import { DriveService, FILES, FOLDER, withDrive } from '../connections/drive';
import { SignInService } from '../connections/sign-in.service';
import { ConnectionsService } from '../connections/connections.service';
import { refuse, VaultFiles, type Place } from './vault-files';

const PathQuery = new ZodPipe(NotePath);
const LinkQuery = new ZodPipe(NoteLink);
const all = (u: SessionUser, scope?: string, vaultName?: string | null): Place => {
  if (!scope) return { userId: u.id, folder: '' };
  if (scope.length > 3000 || !/^[A-Za-z0-9_-]+$/.test(scope)) throw refuse('Choose an existing folder in the vault');
  const decoded = Buffer.from(scope, 'base64url').toString('utf8');
  const [name, folder, ...extra] = decoded.split('\n');
  if (Buffer.from(decoded).toString('base64url') !== scope || name !== vaultName || !folder || extra.length || !vaultPath(folder)) throw refuse('Choose an existing folder in the vault');
  return { userId: u.id, folder, existingOnly: true };
};

/** The Notes page: every note in the mounted vault. The routes match a project's notes, so both pages share one tree and editor. */
@Controller(['vault/notes', 'vault/notes/in/:scope'])
export class VaultNotesController {
  constructor(private readonly files: VaultFiles, private readonly connections: ConnectionsService, private readonly drive: DriveService, private readonly signIn: SignInService) {}

  /** `root` is null when there is no vault folder to write in, or Obsidian is connected to a different vault. The page then only reads. */
  @Get()
  async tree(@CurrentUser() u: SessionUser, @Param('scope') scope: string | undefined): Promise<NotesTree> {
    const app = await this.connections.find(u.id, 'obsidian');
    const other = !!app && (app.data as { vault: string }).vault !== this.files.name;
    const list = other ? { root: null, writable: false, folders: [], files: [] } : await this.files.tree(all(u, scope, this.files.name));
    return { place: 'vault', drive: false, folder: scope ? all(u, scope, this.files.name).folder : null, ...list };
  }

  @Get('folders') async folders(@CurrentUser() u: SessionUser): Promise<Pick<NotesTree, 'root' | 'writable' | 'folders'>> {
    const app = await this.connections.find(u.id, 'obsidian');
    if (app && (app.data as { vault: string }).vault !== this.files.name) return { root: null, writable: false, folders: [] };
    const { root, writable, folders } = await this.files.tree(all(u), false);
    return { root, writable, folders };
  }

  /** Google grants only files explicitly picked or created by LifeOS. All actions below are read-only. */
  @Get('drive-folders') async driveFolders(@CurrentUser() u: SessionUser) {
    const connection = await this.connections.find(u.id, 'drive');
    if (!connection || connection.status === 'setup') return { connected: false, folders: [] };
    return withDrive(this.connections, u.id, async (row) => {
      const query = new URLSearchParams({ q: `mimeType='${FOLDER}' and trashed=false`, fields: 'nextPageToken,files(id,name)', pageSize: '1000' });
      const reply = z.object({ files: z.array(z.object({ id: z.string(), name: z.string() })), nextPageToken: z.string().optional() }).parse(await this.connections.getJson('Google Drive', `${FILES}?${query}`, await this.drive.auth(row)));
      return { connected: true, folders: reply.files, more: !!reply.nextPageToken };
    });
  }

  @Post('drive-pick') @HttpCode(200) pickDriveFolder(@CurrentUser() u: SessionUser) {
    return this.signIn.start(u.id, 'drive', { into: 'everyday-notes' });
  }

  @Get('drive-folder/:id') async driveFolder(@CurrentUser() u: SessionUser, @Param('id') id: string) {
    if (!/^[A-Za-z0-9_-]{1,200}$/.test(id)) throw refuse('Choose a Google Drive folder');
    return withDrive(this.connections, u.id, async (row) => {
      const headers = await this.drive.auth(row);
      const folder = z.object({ id: z.string(), name: z.string(), mimeType: z.literal(FOLDER), trashed: z.literal(false) }).parse(await this.connections.getJson('Google Drive', `${FILES}/${encodeURIComponent(id)}?fields=id,name,mimeType,trashed`, headers));
      const query = new URLSearchParams({ q: `'${id}' in parents and trashed=false`, fields: 'nextPageToken,files(id,name,mimeType)', pageSize: '1000' });
      const reply = z.object({ files: z.array(z.object({ id: z.string(), name: z.string(), mimeType: z.string() })), nextPageToken: z.string().optional() }).parse(await this.connections.getJson('Google Drive', `${FILES}?${query}`, headers));
      return { id: folder.id, name: folder.name, files: reply.files, more: !!reply.nextPageToken };
    });
  }

  @Get('file') read(@CurrentUser() u: SessionUser, @Param('scope') scope: string | undefined, @Query(PathQuery) q: NotePath): Promise<NoteText> { return this.files.read(all(u, scope, this.files.name), q.path); }

  @Get('raw')
  async raw(@CurrentUser() u: SessionUser, @Param('scope') scope: string | undefined, @Query(PathQuery) q: NotePath, @Res() res: Response) {
    const found = await this.files.raw(all(u, scope, this.files.name), q.path);
    sendFile(res, found.file, q.path.split('/').pop()!, found.type);
  }

  @Get('search') search(@CurrentUser() u: SessionUser, @Param('scope') scope: string | undefined, @Query(new ZodPipe(NoteSearch)) { q }: z.infer<typeof NoteSearch>): Promise<NoteFound[]> { return this.files.search(all(u, scope, this.files.name), q); }
  @Get('linked') linked(@CurrentUser() u: SessionUser, @Param('scope') scope: string | undefined, @Query(PathQuery) q: NotePath): Promise<string[]> { return this.files.linkedFrom(u.id, q.path, all(u, scope, this.files.name)); }
  @Get('find') async find(@CurrentUser() u: SessionUser, @Param('scope') scope: string | undefined, @Query(LinkQuery) q: NoteLink): Promise<NotePath> { return { path: await this.files.find(u.id, q.from, q.file, all(u, scope, this.files.name)) };  }

  /** A picture shown inside the note at `from`. */
  @Get('picture')
  async picture(@CurrentUser() u: SessionUser, @Param('scope') scope: string | undefined, @Query(LinkQuery) q: NoteLink, @Res() res: Response) {
    const path = await this.files.find(u.id, q.from, q.file, all(u, scope, this.files.name));
    if (!isImage(typeByName(path) ?? '')) throw refuse('That is not a picture LifeOS can show');
    await this.raw(u, scope, { path }, res);
  }

  /** Saves over the text the edit started from, and nothing else: a note that changed meanwhile comes back with a 409 instead. */
  @Put('file') save(@CurrentUser() u: SessionUser, @Param('scope') scope: string | undefined, @Body(new ZodPipe(NoteSave)) b: z.infer<typeof NoteSave>): Promise<NoteText> { return this.files.save(all(u, scope, this.files.name), b); }

  @Get('versions') async versions(@CurrentUser() u: SessionUser, @Param('scope') scope: string | undefined, @Query(PathQuery) q: NotePath): Promise<NoteVersion[]> { return this.files.versions(u.id, await this.files.home(all(u, scope, this.files.name), q.path)); }

  @Post('folders') @HttpCode(204) addFolder(@CurrentUser() u: SessionUser, @Param('scope') scope: string | undefined, @Body(PathQuery) b: NotePath) { return this.files.addFolder(all(u, scope, this.files.name), b.path); }

  @Post('files')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }))
  async upload(@CurrentUser() u: SessionUser, @Param('scope') scope: string | undefined, @Query(PathQuery) q: NotePath, @UploadedFile() file?: Upload) {
    if (!file) throw refuse('Choose a file');
    await this.files.upload(all(u, scope, this.files.name), q.path, file);
    return { path: q.path };
  }

  @Post('move') @HttpCode(204) move(@CurrentUser() u: SessionUser, @Param('scope') scope: string | undefined, @Body(new ZodPipe(NoteMove)) b: z.infer<typeof NoteMove>) { return this.files.move(all(u, scope, this.files.name), b.from, b.to); }
  @Delete() @HttpCode(204) remove(@CurrentUser() u: SessionUser, @Param('scope') scope: string | undefined, @Query(PathQuery) q: NotePath) { return this.files.remove(all(u, scope, this.files.name), q.path); }
}

type NotePath = z.infer<typeof NotePath>;
type NoteLink = z.infer<typeof NoteLink>;
