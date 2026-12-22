import { Body, Controller, Delete, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { schema, type Db } from '@lifeos/db';
import { InboxCreate, ResetSave, weekday, type WeeklyReset } from '@lifeos/shared';
import { DB } from '../config';
import { ZodPipe } from '../common/zod.pipe';
import { track } from '../common/sync';
import { CurrentUser } from '../auth/session.guard';
import type { SessionUser } from '../auth/session.service';

const { inboxItems, weeklyResets } = schema;
const ITEM = { id: inboxItems.id, text: inboxItems.text, createdAt: inboxItems.createdAt };
const Monday = new ZodPipe(z.iso.date().refine((d) => weekday(d) === 0, 'Weeks start on a Monday'));

@Controller()
export class ResetController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Get('inbox')
  async inbox(@CurrentUser() u: SessionUser) {
    return { items: await this.db.select(ITEM).from(inboxItems).where(eq(inboxItems.userId, u.id)).orderBy(inboxItems.createdAt) };
  }

  @Post('inbox')
  catch(@CurrentUser() u: SessionUser, @Body(new ZodPipe(InboxCreate)) body: z.infer<typeof InboxCreate>) {
    return this.db.transaction(async (tx) => {
      const [row] = await tx.insert(inboxItems).values({ ...body, userId: u.id }).onConflictDoNothing().returning(ITEM);
      if (!row) {
        const [same] = await tx.select(ITEM).from(inboxItems).where(and(eq(inboxItems.id, body.id), eq(inboxItems.userId, u.id)));
        if (!same) throw new NotFoundException({ code: 'not_found', message: 'Inbox item not found' });
        return same;
      }
      await track(tx, u.id, 'inbox_item', row.id, row);
      return row;
    });
  }

  @Delete('inbox/:id') @HttpCode(204)
  async letGo(@CurrentUser() u: SessionUser, @Param('id', new ParseUUIDPipe()) id: string) {
    await this.db.transaction(async (tx) => {
      const gone = await tx.delete(inboxItems).where(and(eq(inboxItems.id, id), eq(inboxItems.userId, u.id))).returning({ id: inboxItems.id });
      if (gone.length) await track(tx, u.id, 'inbox_item', id, null, 'delete');
    });
  }

  @Get('resets/:weekStart')
  async reset(@CurrentUser() u: SessionUser, @Param('weekStart', Monday) weekStart: string): Promise<WeeklyReset> {
    const [row] = await this.db.select().from(weeklyResets).where(and(eq(weeklyResets.userId, u.id), eq(weeklyResets.weekStart, weekStart)));
    return { weekStart, priorities: row?.priorities ?? [], finishedAt: row?.finishedAt?.toISOString() ?? null };
  }

  @Put('resets/:weekStart')
  async save(@CurrentUser() u: SessionUser, @Param('weekStart', Monday) weekStart: string, @Body(new ZodPipe(ResetSave)) body: z.infer<typeof ResetSave>): Promise<WeeklyReset> {
    const values = { priorities: body.priorities.filter(Boolean), finishedAt: body.finished ? new Date() : null, updatedAt: new Date() };
    const [row] = await this.db.insert(weeklyResets).values({ userId: u.id, weekStart, ...values })
      .onConflictDoUpdate({ target: [weeklyResets.userId, weeklyResets.weekStart], set: values }).returning();
    return { weekStart, priorities: row!.priorities, finishedAt: row!.finishedAt?.toISOString() ?? null };
  }
}
