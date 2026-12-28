import { Body, Controller, Delete, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { and, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { schema, type Db } from '@lifeos/db';
import { GroceryAdd, GroceryPatch, GroceryRemove } from '@lifeos/shared';
import { DB } from '../config';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentUser } from '../auth/session.guard';
import type { SessionUser } from '../auth/session.service';

const { groceryItems: g } = schema;
const ITEM = { id: g.id, name: g.name, done: g.done };

@Controller('groceries')
export class GroceriesController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Get()
  async list(@CurrentUser() u: SessionUser) {
    return { items: await this.db.select(ITEM).from(g).where(eq(g.userId, u.id)).orderBy(g.seq) };
  }

  @Post()
  async add(@CurrentUser() u: SessionUser, @Body(new ZodPipe(GroceryAdd)) b: z.infer<typeof GroceryAdd>) {
    return { items: await this.db.insert(g).values(b.items.map((i) => ({ ...i, userId: u.id }))).onConflictDoNothing().returning(ITEM) };
  }

  @Patch(':id')
  async tick(@CurrentUser() u: SessionUser, @Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodPipe(GroceryPatch)) b: z.infer<typeof GroceryPatch>) {
    const [row] = await this.db.update(g).set({ done: b.done }).where(and(eq(g.id, id), eq(g.userId, u.id))).returning(ITEM);
    if (!row) throw new NotFoundException({ code: 'not_found', message: 'That is no longer on the list' });
    return row;
  }

  @Delete() @HttpCode(204)
  async remove(@CurrentUser() u: SessionUser, @Body(new ZodPipe(GroceryRemove)) b: z.infer<typeof GroceryRemove>) {
    await this.db.delete(g).where(and(inArray(g.id, b.ids), eq(g.userId, u.id)));
  }
}
