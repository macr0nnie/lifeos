import { BadRequestException, Body, Controller, Delete, Get, HttpCode, HttpException, Inject, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { and, desc, eq, inArray, or } from 'drizzle-orm';
import type { z } from 'zod';
import { schema, type Db } from '@lifeos/db';
import { BoardCreate, BoardPatch, imageExtension, MAX_UPLOAD_BYTES, PexelsReply, pexelsPhotos, PHOTO_SITES, PhotoPin, PhotoQuery, photoSite, PHOTOS_A_PAGE, PinLink, PinPatch, PixabayReply, pixabayPhotos, productLinkTitle, type FoundPhotos, type PhotoSite } from '@lifeos/shared';
import { CONFIG, DB, type Config } from '../config';
import { storeUpload, uploadName, type Upload } from '../common/uploads';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentUser } from '../auth/session.guard';
import type { SessionUser } from '../auth/session.service';
import { ConnectionsService } from '../connections/connections.service';
import { PriceService } from '../prices/price.service';

const { boards, pins, attachments, projects } = schema;
const IdParam = new ParseUUIDPipe();
const BOARD = { id: boards.id, name: boards.name, projectId: boards.projectId };
const PIN = { id: pins.id, boardId: pins.boardId, fileId: pins.fileId, title: pins.title, url: pins.url, note: pins.note, tags: pins.tags, createdAt: pins.createdAt };
const missing = (what: string) => new NotFoundException({ code: 'not_found', message: `${what} not found` });

// What went wrong at the other service, in words the page can show.
const told = <T>(request: () => Promise<T>) => request().catch((e: Error) => { throw e instanceof HttpException ? e : new BadRequestException({ code: 'bad_request', message: e.message }); });

type Key = NonNullable<Awaited<ReturnType<ConnectionsService['find']>>>;

@Controller()
export class BoardsController {
  // Pixabay asks apps to keep each search for 24 hours, as long as its picture addresses work.
  private readonly searches = new Map<string, { until: number; found: FoundPhotos }>();

  constructor(@Inject(DB) private readonly db: Db, @Inject(CONFIG) private readonly cfg: Config, private readonly prices: PriceService, private readonly connections: ConnectionsService) {}

  @Get('boards')
  async all(@CurrentUser() u: SessionUser) {
    const [b, p, key] = await Promise.all([
      this.db.select(BOARD).from(boards).where(eq(boards.userId, u.id)).orderBy(boards.createdAt),
      this.db.select(PIN).from(pins).where(eq(pins.userId, u.id)).orderBy(desc(pins.createdAt)),
      this.photoKey(u.id),
    ]);
    return { boards: b, pins: p, photoSite: (key?.provider ?? null) as PhotoSite | null };
  }

  // A project has one board, so asking for a second gives the first.
  @Post('boards')
  async add(@CurrentUser() u: SessionUser, @Body(new ZodPipe(BoardCreate)) b: z.infer<typeof BoardCreate>) {
    if (b.projectId) {
      const [project] = await this.db.select({ id: projects.id }).from(projects).where(and(eq(projects.id, b.projectId), eq(projects.userId, u.id)));
      if (!project) throw missing('Project');
    }
    const [row] = await this.db.insert(boards).values({ ...b, userId: u.id }).onConflictDoNothing().returning(BOARD);
    if (row) return row;
    const [have] = await this.db.select(BOARD).from(boards).where(and(eq(boards.userId, u.id), or(eq(boards.id, b.id), b.projectId ? eq(boards.projectId, b.projectId) : undefined)));
    if (!have) throw missing('Board');
    return have;
  }

  @Patch('boards/:id')
  async rename(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(BoardPatch)) b: z.infer<typeof BoardPatch>) {
    await this.ownBoard(u.id, id);
    return (await this.db.update(boards).set(b).where(eq(boards.id, id)).returning(BOARD))[0];
  }

  @Delete('boards/:id') @HttpCode(204)
  async remove(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string) {
    await this.ownBoard(u.id, id);
    const files = await this.db.transaction(async (t) => {
      const on = t.select({ id: pins.fileId }).from(pins).where(eq(pins.boardId, id));
      const gone = await t.delete(attachments).where(inArray(attachments.id, on)).returning({ path: attachments.storagePath });
      await t.delete(boards).where(eq(boards.id, id));
      return gone;
    });
    await this.removeFiles(files);
  }

  @Post('boards/:id/pins')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }))
  async upload(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @UploadedFile() file?: Upload) {
    await this.ownBoard(u.id, id);
    return this.addPin(u.id, id, file, { title: (file && uploadName(file).replace(/\.\w+$/, '').trim()) || 'Picture' });
  }

  @Post('boards/:id/pins/link')
  async link(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(PinLink)) { url }: z.infer<typeof PinLink>) {
    await this.ownBoard(u.id, id);
    const found = await this.prices.picture(url);
    if (!found) throw new BadRequestException({ code: 'bad_request', message: 'No picture could be copied from that link. Save the picture yourself and drop it here.' });
    const { bytes, extension, title } = found;
    return this.addPin(u.id, id, { originalname: `picture.${extension}`, mimetype: '', size: bytes.length, buffer: bytes }, { title: title ?? productLinkTitle(url), url });
  }

  // As in Downtime's search, the owner's key also searches for everyone else.
  @Get('boards/photos')
  async photos(@CurrentUser() u: SessionUser, @Query(new ZodPipe(PhotoQuery)) { q, page }: z.infer<typeof PhotoQuery>): Promise<FoundPhotos> {
    const key = await this.photoKey(u.id);
    if (!key) throw new BadRequestException({ code: 'bad_request', message: 'Connect Pixabay in Settings → Connections first' });
    const at = `${key.provider} ${page} ${q.toLowerCase()}`;
    const kept = this.searches.get(at);
    if (kept && kept.until > Date.now()) return kept.found;
    const found = await told(() => (key.provider === 'pixabay' ? this.pixabay(key, q, page) : this.pexels(key, q, page)));
    // shortcut: kept in memory, so a restart forgets them; move to the database if Pixabay's limit is ever reached.
    if (this.searches.size >= 500) this.searches.delete(this.searches.keys().next().value!);
    this.searches.set(at, { until: Date.now() + 86_400_000, found });
    return found;
  }

  private async pixabay(key: Key, q: string, page: number) {
    const query = new URLSearchParams({ key: this.connections.open(key), q, page: String(page), per_page: String(PHOTOS_A_PAGE), image_type: 'photo', safesearch: 'true' });
    const reply = PixabayReply.safeParse(await this.connections.getJson('Pixabay', `https://pixabay.com/api/?${query}`));
    if (!reply.success) throw new Error('Pixabay sent a reply LifeOS does not understand');
    return pixabayPhotos(reply.data, page);
  }

  private async pexels(key: Key, q: string, page: number) {
    const query = new URLSearchParams({ query: q, page: String(page), per_page: String(PHOTOS_A_PAGE) });
    const reply = PexelsReply.safeParse(await this.connections.getJson('Pexels', `https://api.pexels.com/v1/search?${query}`, { authorization: this.connections.open(key) }));
    if (!reply.success) throw new Error('Pexels sent a reply LifeOS does not understand');
    return pexelsPhotos(reply.data);
  }

  private async photoKey(userId: string) {
    return (await this.connections.findOrOwners(userId, 'pixabay')) ?? this.connections.findOrOwners(userId, 'pexels');
  }

  @Post('boards/:id/pins/photo')
  async photo(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(PhotoPin)) { url, src, title, credit }: z.infer<typeof PhotoPin>) {
    await this.ownBoard(u.id, id);
    const site = PHOTO_SITES[photoSite(url)].name;
    const bytes = await told(async () => Buffer.from(await (await this.connections.request(site, src, {}, 20)).arrayBuffer()));
    const extension = imageExtension(bytes);
    if (!extension || bytes.length > MAX_UPLOAD_BYTES) throw new BadRequestException({ code: 'bad_request', message: 'That photo could not be saved' });
    return this.addPin(u.id, id, { originalname: `picture.${extension}`, mimetype: '', size: bytes.length, buffer: bytes }, { title, url, note: `Photo by ${credit} on ${site}` });
  }

  @Patch('pins/:id')
  async update(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(PinPatch)) b: z.infer<typeof PinPatch>) {
    if (b.boardId) await this.ownBoard(u.id, b.boardId);
    const mine = and(eq(pins.id, id), eq(pins.userId, u.id));
    const [row] = Object.keys(b).length ? await this.db.update(pins).set(b).where(mine).returning(PIN) : await this.db.select(PIN).from(pins).where(mine);
    if (!row) throw missing('Picture');
    return row;
  }

  @Delete('pins/:id') @HttpCode(204)
  async removePin(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string) {
    const file = this.db.select({ id: pins.fileId }).from(pins).where(and(eq(pins.id, id), eq(pins.userId, u.id)));
    await this.removeFiles(await this.db.delete(attachments).where(inArray(attachments.id, file)).returning({ path: attachments.storagePath }));
  }

  private addPin(userId: string, boardId: string, file: Upload | undefined, about: { title: string; url?: string; note?: string }) {
    const id = crypto.randomUUID();
    return this.db.transaction(async (t) => {
      const { id: fileId } = await storeUpload(t, this.cfg.UPLOAD_DIR, userId, 'pin', id, file, 'Boards');
      return (await t.insert(pins).values({ id, userId, boardId, fileId, ...about }).returning(PIN))[0];
    });
  }

  private removeFiles(files: { path: string }[]) {
    return Promise.all(files.map((f) => rm(resolve(this.cfg.UPLOAD_DIR, f.path), { force: true })));
  }

  private async ownBoard(userId: string, id: string) {
    const [row] = await this.db.select({ id: boards.id }).from(boards).where(and(eq(boards.id, id), eq(boards.userId, userId)));
    if (!row) throw missing('Board');
  }
}
