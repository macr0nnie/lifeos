import { Body, Controller, Delete, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { schema, type Db } from '@lifeos/db';
import { CatalogQuery, KitsuReply, kitsuRows, MediaCreate, MediaPatch, rankCatalog, TmdbReply, tmdbRows, type Book, type CatalogSearch, type DekuGame, type SteamGame } from '@lifeos/shared';
import { DB } from '../config';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentUser } from '../auth/session.guard';
import type { SessionUser } from '../auth/session.service';
import { ConnectionsService, publicConnection } from '../connections/connections.service';

const { mediaItems: m } = schema;
const ITEM = {
  id: m.id, kind: m.kind, title: m.title, status: m.status, progress: m.progress, total: m.total, rating: m.rating, startedOn: m.startedOn, finishedOn: m.finishedOn,
  coverUrl: m.coverUrl, year: m.year, summary: m.summary, notes: m.notes, source: m.source, externalId: m.externalId,
};
const IdParam = new ParseUUIDPipe();

@Controller('downtime')
export class DowntimeController {
  constructor(@Inject(DB) private readonly db: Db, private readonly connections: ConnectionsService) {}

  // Your list plus the books BookOrbit last reported as currently reading (read-only).
  @Get()
  async list(@CurrentUser() u: SessionUser) {
    const [items, bo, tmdb, steam, deku] = await Promise.all([
      this.db.select(ITEM).from(m).where(and(eq(m.userId, u.id), isNull(m.deletedAt))).orderBy(asc(m.title)),
      this.connections.find(u.id, 'bookorbit'),
      this.connections.findOrOwners(u.id, 'tmdb'),
      this.connections.find(u.id, 'steam'),
      this.connections.find(u.id, 'dekudeals'),
    ]);
    return { items, tmdb: !!tmdb, bookorbit: bo ? { ...publicConnection(bo), books: ((bo.data as { books?: Book[] } | null)?.books ?? []) } : null,
      steam: steam ? { ...publicConnection(steam), games: (steam.data as { games?: SteamGame[] } | null)?.games ?? [] } : null,
      dekudeals: deku ? { ...publicConnection(deku), games: (deku.data as { games?: DekuGame[] } | null)?.games ?? [] } : null };
  }

  @Post('items')
  async create(@CurrentUser() u: SessionUser, @Body(new ZodPipe(MediaCreate)) b: z.infer<typeof MediaCreate>) {
    if (b.source === 'manual') {
      const [row] = await this.db.insert(m).values({ ...b, userId: u.id }).onConflictDoNothing().returning(ITEM);
      return row ?? this.own(u.id, b.id);
    }
    const total = b.source === 'tmdb' && b.kind === 'show' ? await this.episodes(u.id, b.externalId!) : b.total;
    // Adding a title again gives back the one you had, with its rating and progress, even if it was deleted.
    const [row] = await this.db.insert(m).values({ ...b, total, userId: u.id })
      .onConflictDoUpdate({ target: [m.userId, m.source, m.externalId], set: { deletedAt: null, updatedAt: new Date() } }).returning(ITEM);
    return row;
  }

  // One catalog being down or not set up never hides the other's results.
  @Get('search')
  async search(@CurrentUser() u: SessionUser, @Query(new ZodPipe(CatalogQuery)) { q }: z.infer<typeof CatalogQuery>): Promise<CatalogSearch> {
    const kitsu = (type: 'anime' | 'manga') => this.connections.getJson('Kitsu', `https://kitsu.app/api/edge/${type}?${new URLSearchParams({ 'filter[text]': q, 'page[limit]': '8' })}`, { accept: 'application/vnd.api+json' })
      .then((r) => kitsuRows(KitsuReply.parse(r)));
    const tmdb = () => this.tmdb(u.id, `search/multi?${new URLSearchParams({ query: q, include_adult: 'false' })}`).then((r) => (r ? tmdbRows(TmdbReply.parse(r)) : []));
    const found = await Promise.allSettled([tmdb(), kitsu('anime'), kitsu('manga')]);
    const problems = found.flatMap((f) => (f.status === 'fulfilled' ? [] : [f.reason instanceof z.ZodError ? 'A catalog sent a reply LifeOS does not understand' : (f.reason as Error).message]));
    return { results: rankCatalog(found.flatMap((f) => (f.status === 'fulfilled' ? f.value : [])), q), problems: [...new Set(problems)] };
  }

  @Patch('items/:id')
  async update(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(MediaPatch)) b: z.infer<typeof MediaPatch>) {
    await this.own(u.id, id);
    return (await this.db.update(m).set({ ...b, updatedAt: new Date() }).where(eq(m.id, id)).returning(ITEM))[0];
  }

  @Delete('items/:id') @HttpCode(204)
  async remove(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string) {
    await this.own(u.id, id);
    await this.db.update(m).set({ deletedAt: new Date() }).where(eq(m.id, id));
  }

  // The owner's key also searches for everyone else, but never leaves the server. Null when TMDB isn't connected.
  private async tmdb(userId: string, path: string) {
    const row = await this.connections.findOrOwners(userId, 'tmdb');
    return row && this.connections.getJson('TMDB', `https://api.themoviedb.org/3/${path}`, { authorization: `Bearer ${this.connections.open(row)}` });
  }

  // A missing count stays unknown; it can be typed in later.
  private async episodes(userId: string, externalId: string) {
    const r = await this.tmdb(userId, externalId.replace(':', '/')).catch(() => null) as { number_of_episodes?: unknown } | null;
    const n = r?.number_of_episodes;
    return typeof n === 'number' && Number.isInteger(n) && n > 0 && n <= 100_000 ? n : null;
  }

  private async own(userId: string, id: string) {
    const [row] = await this.db.select(ITEM).from(m).where(and(eq(m.id, id), eq(m.userId, userId), isNull(m.deletedAt)));
    if (!row) throw new NotFoundException({ code: 'not_found', message: 'Not on your list' });
    return row;
  }
}
