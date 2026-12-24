import { Controller, Get, Inject, Query } from '@nestjs/common';
import { and, desc, eq, ilike, isNull, ne, or, gte, sql, type SQL } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import type { z } from 'zod';
import { schema, type Db } from '@lifeos/db';
import { SearchQuery, searchWords, type SearchHit, type SearchKind } from '@lifeos/shared';
import { DB } from '../config';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentUser } from '../auth/session.guard';
import type { SessionUser } from '../auth/session.service';
import { doneSince } from '../tasks/tasks.service';

const { tasks, calendarEvents: ev, projects, habits, contentPieces, learningItems, recipes, mediaItems, transactions, wishItems } = schema;
const PER_KIND = 6;

interface Source { kind: SearchKind; from: PgTable & { id: PgColumn; userId: PgColumn }; title: PgColumn; date?: PgColumn; where?: SQL; order?: SQL }

// Only what its page can open: no deleted rows, archived habits, old finished tasks or bought wishes.
const SOURCES: Source[] = [
  { kind: 'task', from: tasks, title: tasks.title, date: tasks.dueDate, where: and(isNull(tasks.deletedAt), or(ne(tasks.status, 'done'), gte(tasks.completedAt, doneSince))), order: sql`${tasks.status} = 'done', ${tasks.dueDate}` },
  { kind: 'event', from: ev, title: ev.title, date: ev.date, where: isNull(ev.deletedAt), order: sql`abs(${ev.date} - current_date)` },
  { kind: 'project', from: projects, title: projects.name, order: sql`${projects.archivedAt} is not null` },
  { kind: 'habit', from: habits, title: habits.name, where: and(isNull(habits.deletedAt), isNull(habits.archivedAt)) },
  { kind: 'content', from: contentPieces, title: contentPieces.title, date: contentPieces.dueDate, where: isNull(contentPieces.deletedAt) },
  { kind: 'learning', from: learningItems, title: learningItems.title, where: isNull(learningItems.deletedAt) },
  { kind: 'recipe', from: recipes, title: recipes.name, where: isNull(recipes.deletedAt) },
  { kind: 'media', from: mediaItems, title: mediaItems.title, where: isNull(mediaItems.deletedAt) },
  { kind: 'transaction', from: transactions, title: transactions.payee, date: transactions.date, where: isNull(transactions.deletedAt), order: desc(transactions.date) },
  { kind: 'wish', from: wishItems, title: wishItems.title, where: and(isNull(wishItems.deletedAt), eq(wishItems.status, 'wanted')) },
];
const literal = (text: string) => text.replace(/[\\%_]/g, '\\$&');

@Controller('search')
export class SearchController {
  constructor(@Inject(DB) private readonly db: Db) {}

  // Titles that contain every word, in any order; those that start with the text come first.
  // shortcut: reads every title you have; add trigram indexes if it gets slow (tens of thousands of rows).
  @Get()
  async search(@CurrentUser() u: SessionUser, @Query(new ZodPipe(SearchQuery)) { q }: z.infer<typeof SearchQuery>): Promise<{ hits: SearchHit[] }> {
    const words = searchWords(q);
    const found = await Promise.all(SOURCES.map(({ kind, from, title, date, where, order }) => this.db
      .select({ id: sql<string>`${from.id}`, title: sql<string>`${title}`, date: date ? sql<string | null>`${date}::text` : sql<null>`null` })
      .from(from).where(and(eq(from.userId, u.id), where, ...words.map((w) => ilike(title, `%${literal(w)}%`))))
      .orderBy(desc(ilike(title, `${literal(q)}%`)), ...(order ? [order] : []), title).limit(PER_KIND)
      .then((rows) => rows.map((r) => ({ kind, ...r })))));
    const starts = (h: SearchHit) => h.title.toLowerCase().startsWith(q.toLowerCase());
    return { hits: found.flat().sort((a, b) => Number(starts(b)) - Number(starts(a))) };
  }
}
