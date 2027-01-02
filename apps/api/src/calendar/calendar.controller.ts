import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { and, asc, eq, gte, isNull, isNotNull, lte, or } from 'drizzle-orm';
import { z } from 'zod';
import { schema, type Db } from '@lifeos/db';
import { EventCreate, EventPatch, GOOGLE_SOURCE, IcsImport, timesValid, type CalendarEvent } from '@lifeos/shared';
import { DB } from '../config';
import { ZodPipe } from '../common/zod.pipe';
import { removeEventsFrom } from '../common/imported-events';
import { track } from '../common/sync';
import { CurrentUser } from '../auth/session.guard';
import type { SessionUser } from '../auth/session.service';

const { calendarEvents: ev } = schema;
const COLUMNS = {
  id: ev.id, title: ev.title, date: ev.date, endDate: ev.endDate, startTime: ev.startTime, endTime: ev.endTime,
  notes: ev.notes, showCountdown: ev.showCountdown, sourceFile: ev.sourceFile,
};
const RangeQuery = new ZodPipe(z.object({ from: z.iso.date(), to: z.iso.date() }).refine((q) => q.to >= q.from, 'to comes after from'));
const IdParam = new ParseUUIDPipe();
const mine = (userId: string) => and(eq(ev.userId, userId), isNull(ev.deletedAt));

@Controller('calendar')
export class CalendarController {
  constructor(@Inject(DB) private readonly db: Db) {}

  // Events that touch the range, multi-day ones included.
  @Get('events')
  async list(@CurrentUser() u: SessionUser, @Query(RangeQuery) q: { from: string; to: string }): Promise<{ events: CalendarEvent[] }> {
    const events = await this.db.select(COLUMNS).from(ev)
      .where(and(mine(u.id), lte(ev.date, q.to), or(gte(ev.date, q.from), gte(ev.endDate, q.from))))
      .orderBy(asc(ev.date));
    return { events: events.sort((a, b) => a.date.localeCompare(b.date) || (a.startTime ?? '').localeCompare(b.startTime ?? '')) };
  }

  @Post('events')
  create(@CurrentUser() u: SessionUser, @Body(new ZodPipe(EventCreate)) body: EventCreate) {
    return this.db.transaction(async (tx) => {
      const [row] = await tx.insert(ev).values({ ...body, userId: u.id }).onConflictDoNothing().returning(COLUMNS);
      if (!row) return this.own(u.id, body.id);
      await track(tx, u.id, 'calendar_event', row.id, row);
      return row;
    });
  }

  @Patch('events/:id')
  async update(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(EventPatch)) body: EventPatch) {
    const current = await this.own(u.id, id);
    const merged = { ...current, ...body };
    if (!timesValid(merged)) {
      throw new BadRequestException({ code: 'bad_request', message: 'An event ends after it starts' });
    }
    return this.db.transaction(async (tx) => {
      const [row] = await tx.update(ev).set({ ...body, updatedAt: new Date() }).where(eq(ev.id, id)).returning(COLUMNS);
      await track(tx, u.id, 'calendar_event', id, row);
      return row!;
    });
  }

  @Delete('events/:id') @HttpCode(204)
  async remove(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string) {
    await this.own(u.id, id);
    await this.db.transaction(async (tx) => {
      await tx.update(ev).set({ deletedAt: new Date() }).where(eq(ev.id, id));
      await track(tx, u.id, 'calendar_event', id, null, 'delete');
    });
  }

  // Importing a file again replaces what came from it before.
  @Post('import') @HttpCode(200)
  async import(@CurrentUser() u: SessionUser, @Body(new ZodPipe(IcsImport)) body: z.infer<typeof IcsImport>) {
    const unique = [...new Map(body.events.map((e) => [e.uid, e])).values()];
    await this.db.transaction(async (tx) => {
      await removeEventsFrom(tx, u.id, (file) => file === body.file);
      for (let i = 0; i < unique.length; i += 500) {
        await tx.insert(ev).values(unique.slice(i, i + 500).map(({ uid, ...e }) => ({ ...e, id: crypto.randomUUID(), userId: u.id, sourceFile: body.file, sourceUid: uid })));
      }
    });
    return { file: body.file, imported: unique.length };
  }

  @Get('files')
  async files(@CurrentUser() u: SessionUser) {
    const counts = new Map<string, number>();
    for (const { file } of await this.db.select({ file: ev.sourceFile }).from(ev).where(and(mine(u.id), isNotNull(ev.sourceFile)))) counts.set(file!, (counts.get(file!) ?? 0) + 1);
    return { files: [...counts].map(([file, count]) => ({ file, count })).sort((a, b) => a.file.localeCompare(b.file)) };
  }

  @Delete('files/:file') @HttpCode(204)
  async removeFile(@CurrentUser() u: SessionUser, @Param('file') file: string) {
    if (file.startsWith(GOOGLE_SOURCE)) throw new BadRequestException({ code: 'bad_request', message: 'The next sync would bring it back. Untick the calendar in Google Calendar, or disconnect Google.' });
    await this.db.transaction((tx) => removeEventsFrom(tx, u.id, (from) => from === file));
  }

  private async own(userId: string, id: string) {
    const [row] = await this.db.select({ ...COLUMNS }).from(ev).where(and(mine(userId), eq(ev.id, id)));
    if (!row) throw new NotFoundException({ code: 'not_found', message: 'Event not found' });
    if (row.sourceFile) throw new BadRequestException({ code: 'bad_request', message: `It comes from ${row.sourceFile}; it can't be changed here` });
    return row;
  }
}
