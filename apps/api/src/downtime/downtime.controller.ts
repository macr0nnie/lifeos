import { BadGatewayException, Body, Controller, Delete, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { schema, type Db } from '@lifeos/db';
import { AniListImport, anilistRows, MediaCreate, MediaImport, MediaPatch, type AniListEntry, type Book } from '@lifeos/shared';
import { DB } from '../config';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentUser } from '../auth/session.guard';
import type { SessionUser } from '../auth/session.service';
import { ConnectionsService, publicConnection } from '../connections/connections.service';

const { mediaItems: m, connections: cn } = schema;
const ITEM = {
  id: m.id, kind: m.kind, title: m.title, status: m.status, progress: m.progress, total: m.total, rating: m.rating, startedOn: m.startedOn, finishedOn: m.finishedOn,
  coverUrl: m.coverUrl, notes: m.notes, source: m.source, externalId: m.externalId,
};
const IdParam = new ParseUUIDPipe();
const ANILIST_QUERY = `query ($user: String, $type: MediaType, $chunk: Int) {
  MediaListCollection(userName: $user, type: $type, chunk: $chunk, perChunk: 500) {
    hasNextChunk
    lists { entries { status progress score(format: POINT_10) notes startedAt { year month day } completedAt { year month day }
      media { id type title { english romaji } episodes chapters coverImage { medium } } } }
  }
}`;

@Controller('downtime')
export class DowntimeController {
  constructor(@Inject(DB) private readonly db: Db, private readonly connections: ConnectionsService) {}

  // Your list plus the books BookOrbit last reported as currently reading (read-only).
  @Get()
  async list(@CurrentUser() u: SessionUser) {
    const [items, [bo]] = await Promise.all([
      this.db.select(ITEM).from(m).where(and(eq(m.userId, u.id), isNull(m.deletedAt))).orderBy(asc(m.title)),
      this.db.select().from(cn).where(and(eq(cn.userId, u.id), eq(cn.provider, 'bookorbit'))),
    ]);
    return { items, bookorbit: bo ? { ...publicConnection(bo), books: ((bo.data as { books?: Book[] } | null)?.books ?? []) } : null };
  }

  @Post('items')
  async create(@CurrentUser() u: SessionUser, @Body(new ZodPipe(MediaCreate)) b: z.infer<typeof MediaCreate>) {
    const [row] = await this.db.insert(m).values({ ...b, userId: u.id }).onConflictDoNothing().returning(ITEM);
    return row ?? this.own(u.id, b.id);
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

  // One-time imports. Rows already imported (even ones deleted since) are skipped, so re-running adds nothing.
  @Post('import') @HttpCode(200)
  async import(@CurrentUser() u: SessionUser, @Body(new ZodPipe(MediaImport)) b: z.infer<typeof MediaImport>) {
    return this.insert(u.id, b.source, b.items);
  }

  // AniList public lists need no sign-in, so nothing is stored but the imported rows.
  @Post('import/anilist') @HttpCode(200)
  async anilist(@CurrentUser() u: SessionUser, @Body(new ZodPipe(AniListImport)) b: z.infer<typeof AniListImport>) {
    const entries: AniListEntry[] = [];
    for (const type of ['ANIME', 'MANGA'] as const) {
      for (let chunk = 1; chunk <= 20; chunk++) {
        const page = await this.anilistPage(b.username, type, chunk);
        entries.push(...page.lists.flatMap((l) => l.entries));
        if (!page.hasNextChunk) break;
      }
    }
    // An entry can sit in a custom list as well as its status list.
    const rows = [...new Map(anilistRows(entries).map((r) => [r.externalId, r])).values()];
    return this.insert(u.id, 'anilist', MediaImport.parse({ source: 'anilist', items: rows }).items);
  }

  private async anilistPage(user: string, type: 'ANIME' | 'MANGA', chunk: number) {
    let body: { data?: { MediaListCollection: { hasNextChunk: boolean; lists: { entries: AniListEntry[] }[] } | null }; errors?: { message: string }[] };
    try {
      const res = await this.connections.fetcher('https://graphql.anilist.co', {
        method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ query: ANILIST_QUERY, variables: { user, type, chunk } }), signal: AbortSignal.timeout(20_000),
      });
      body = await res.json() as typeof body;
    } catch {
      throw new BadGatewayException({ code: 'upstream', message: 'Could not reach AniList. Try again in a minute.' });
    }
    const list = body.data?.MediaListCollection;
    if (!list) throw new BadGatewayException({ code: 'upstream', message: `AniList: ${body.errors?.[0]?.message ?? 'no list found'}. Is the list public?` });
    return list;
  }

  private async insert(userId: string, source: 'imdb' | 'anilist', items: z.infer<typeof MediaImport>['items']) {
    let added = 0;
    for (let i = 0; i < items.length; i += 1000) {
      const rows = items.slice(i, i + 1000).map((r) => ({ ...r, id: crypto.randomUUID(), userId, source }));
      added += (await this.db.insert(m).values(rows).onConflictDoNothing().returning({ id: m.id })).length;
    }
    return { added, skipped: items.length - added };
  }

  private async own(userId: string, id: string) {
    const [row] = await this.db.select(ITEM).from(m).where(and(eq(m.id, id), eq(m.userId, userId), isNull(m.deletedAt)));
    if (!row) throw new NotFoundException({ code: 'not_found', message: 'Not on your list' });
    return row;
  }
}
