import { BadRequestException, Body, Controller, Delete, Get, HttpCode, HttpException, Inject, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { and, desc, eq, inArray, or } from 'drizzle-orm';
import type { z } from 'zod';
import { schema, type Db } from '@lifeos/db';
import { BoardCreate, BoardPatch, googlePictures, imageExtension, MAX_UPLOAD_BYTES, PexelsReply, pexelsPhotos, PHOTO_SITES, PhotoPin, PhotoQuery, PHOTOS_A_PAGE, PinLink, PinPatch, PixabayReply, pixabayPhotos, productLinkTitle, SerpApiReply, type FoundPhotos, type PhotoSite } from '@lifeos/shared';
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
  // Pixabay asks apps to keep each search for 24 hours. A kept Google search isn't paid for twice.
  private readonly searches = new Map<string, { until: number; found: FoundPhotos }>();

  constructor(@Inject(DB) private readonly db: Db, @Inject(CONFIG) private readonly cfg: Config, private readonly prices: PriceService, private readonly connections: ConnectionsService) {}

  @Get('boards')
  async all(@CurrentUser() u: SessionUser) {
    const [b, p, photoSites] = await Promise.all([
      this.db.select(BOARD).from(boards).where(eq(boards.userId, u.id)).orderBy(boards.createdAt),
      this.db.select(PIN).from(pins).where(eq(pins.userId, u.id)).orderBy(desc(pins.createdAt)),
      this.photoSites(u.id),
    ]);
    return { boards: b, pins: p, photoSites };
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
    return this.copy(u.id, id, url, { url }, 'No picture could be copied from that link. Save the picture yourself and drop it here.');
  }

  private async copy(userId: string, boardId: string, from: string, about: { title?: string; url: string; note?: string }, refused: string) {
    const found = await this.prices.picture(from);
    if (!found) throw new BadRequestException({ code: 'bad_request', message: refused });
    const { bytes, extension, title } = found;
    return this.addPin(userId, boardId, { originalname: `picture.${extension}`, mimetype: '', size: bytes.length, buffer: bytes }, { ...about, title: about.title ?? title ?? productLinkTitle(about.url) });
  }

  @Get('boards/photos')
  async photos(@CurrentUser() u: SessionUser, @Query(new ZodPipe(PhotoQuery)) { site, q, page }: z.infer<typeof PhotoQuery>): Promise<FoundPhotos> {
    const key = await this.photoKey(u.id, site);
    if (!key) throw new BadRequestException({ code: 'bad_request', message: `Connect ${PHOTO_SITES[site].name} in Settings → Connections first` });
    const at = `${site} ${page} ${q.toLowerCase()}`;
    const kept = this.searches.get(at);
    if (kept && kept.until > Date.now()) return kept.found;
    const found = await told(() => this[site](key, q, page));
    // shortcut: kept in memory, so a restart forgets them; move to the database if a service's limit is ever reached.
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

  private async serpapi(key: Key, q: string, page: number) {
    const query = new URLSearchParams({ engine: 'google_images', q, ijn: String(page - 1), safe: 'active', api_key: this.connections.open(key) });
    const reply = SerpApiReply.safeParse(await this.connections.getJson('SerpApi', `https://serpapi.com/search.json?${query}`, {}, 30));
    if (!reply.success) throw new Error('SerpApi sent a reply LifeOS does not understand');
    if (reply.data.error && !reply.data.error.includes('any results')) throw new Error(`SerpApi could not search: ${reply.data.error.slice(0, 200)}`);
    return googlePictures(reply.data);
  }

  // As in Downtime's search, the owner's key also searches for everyone else, except on Google, where every search is counted.
  private photoKey(userId: string, site: PhotoSite) {
    return site === 'serpapi' ? this.connections.find(userId, site) : this.connections.findOrOwners(userId, site);
  }

  // Pexels only stands in for Pixabay.
  private async photoSites(userId: string): Promise<PhotoSite[]> {
    const [pixabay, pexels, google] = await Promise.all((['pixabay', 'pexels', 'serpapi'] as const).map((s) => this.photoKey(userId, s)));
    return [...(pixabay ? ['pixabay' as const] : pexels ? ['pexels' as const] : []), ...(google ? ['serpapi' as const] : [])];
  }

  @Post('boards/:id/pins/photo')
  async photo(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(PhotoPin)) { site, url, src, title, credit }: z.infer<typeof PhotoPin>) {
    await this.ownBoard(u.id, id);
    // Google's pictures can be on any site, so they are read the careful way pasted links are.
    if (site === 'serpapi') return this.copy(u.id, id, src, { title, url, note: `From ${credit}, found on Google` }, 'That site does not let its picture be copied. Open its page and save the picture yourself, or pick another.');
    const { name } = PHOTO_SITES[site];
    const bytes = await told(async () => Buffer.from(await (await this.connections.request(name, src, {}, 20)).arrayBuffer()));
    const extension = imageExtension(bytes);
    if (!extension || bytes.length > MAX_UPLOAD_BYTES) throw new BadRequestException({ code: 'bad_request', message: 'That photo could not be saved' });
    return this.addPin(u.id, id, { originalname: `picture.${extension}`, mimetype: '', size: bytes.length, buffer: bytes }, { title, url, note: `Photo by ${credit} on ${name}` });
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
