import { Body, Controller, Delete, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { schema, type Db } from '@lifeos/db';
import { RecipeCreate, RecipePatch } from '@lifeos/shared';
import { DB } from '../config';
import { ZodPipe } from '../common/zod.pipe';
import { payActivity } from '../common/xp';
import { CurrentUser } from '../auth/session.guard';
import type { SessionUser } from '../auth/session.service';

const { recipes: r } = schema;
const RECIPE = { id: r.id, name: r.name, url: r.url, mine: r.mine, status: r.status, rating: r.rating, favourite: r.favourite, ingredients: r.ingredients, steps: r.steps, note: r.note };
const IdParam = new ParseUUIDPipe();

@Controller('recipes')
export class MealsController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Get()
  async list(@CurrentUser() u: SessionUser) {
    return { recipes: await this.db.select(RECIPE).from(r).where(and(eq(r.userId, u.id), isNull(r.deletedAt))).orderBy(r.createdAt) };
  }

  // Your own recipes count as tried; links you found start as "to try".
  @Post()
  async add(@CurrentUser() u: SessionUser, @Body(new ZodPipe(RecipeCreate)) b: z.infer<typeof RecipeCreate>) {
    const [row] = await this.db.insert(r).values({ ...b, status: b.mine ? 'tried' : 'to_try', userId: u.id }).onConflictDoNothing().returning(RECIPE);
    return row ?? this.own(u.id, b.id);
  }

  @Patch(':id')
  async update(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(RecipePatch)) b: z.infer<typeof RecipePatch>) {
    const current = await this.own(u.id, id);
    if (b.status === 'tried' && !current.mine) await payActivity(this.db, u.id, 'recipe_tried', id);
    return (await this.db.update(r).set(b).where(eq(r.id, id)).returning(RECIPE))[0];
  }

  @Delete(':id') @HttpCode(204)
  async remove(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string) {
    await this.own(u.id, id);
    await this.db.update(r).set({ deletedAt: new Date() }).where(eq(r.id, id));
  }

  private async own(userId: string, id: string) {
    const [row] = await this.db.select(RECIPE).from(r).where(and(eq(r.id, id), eq(r.userId, userId), isNull(r.deletedAt)));
    if (!row) throw new NotFoundException({ code: 'not_found', message: 'Recipe not found' });
    return row;
  }
}
