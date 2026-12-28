import { Body, Controller, Delete, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { schema, type Db } from '@lifeos/db';
import { ContentCreate, ContentPatch } from '@lifeos/shared';
import { DB } from '../config';
import { ZodPipe } from '../common/zod.pipe';
import { payActivity } from '../common/xp';
import { CurrentUser } from '../auth/session.guard';
import type { SessionUser } from '../auth/session.service';

const { contentPieces: c } = schema;
const PIECE = { id: c.id, title: c.title, kind: c.kind, stage: c.stage, dueDate: c.dueDate, checklist: c.checklist, stats: c.stats, publishedOn: c.publishedOn };
const IdParam = new ParseUUIDPipe();

@Controller('content')
export class ContentController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Get()
  async list(@CurrentUser() u: SessionUser) {
    return { pieces: await this.db.select(PIECE).from(c).where(and(eq(c.userId, u.id), isNull(c.deletedAt))).orderBy(c.createdAt) };
  }

  @Post()
  async create(@CurrentUser() u: SessionUser, @Body(new ZodPipe(ContentCreate)) b: z.infer<typeof ContentCreate>) {
    const [row] = await this.db.insert(c).values({ ...b, userId: u.id }).onConflictDoNothing().returning(PIECE);
    return row ?? this.own(u.id, b.id);
  }

  // Publishing stamps the day it went out, so the 30-day totals can count it.
  @Patch(':id')
  async update(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(ContentPatch)) b: z.infer<typeof ContentPatch>) {
    const current = await this.own(u.id, id);
    if (b.stage === 'published') await payActivity(this.db, u.id, 'content_published', id);
    const publishedOn = b.stage === 'published' && !current.publishedOn ? (b.publishedOn ?? new Date().toISOString().slice(0, 10)) : b.stage && b.stage !== 'published' ? null : b.publishedOn;
    return (await this.db.update(c).set({ ...b, ...(publishedOn !== undefined ? { publishedOn } : {}) }).where(eq(c.id, id)).returning(PIECE))[0];
  }

  @Delete(':id') @HttpCode(204)
  async remove(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string) {
    await this.own(u.id, id);
    await this.db.update(c).set({ deletedAt: new Date() }).where(eq(c.id, id));
  }

  private async own(userId: string, id: string) {
    const [row] = await this.db.select(PIECE).from(c).where(and(eq(c.id, id), eq(c.userId, userId), isNull(c.deletedAt)));
    if (!row) throw new NotFoundException({ code: 'not_found', message: 'Piece not found' });
    return row;
  }
}
