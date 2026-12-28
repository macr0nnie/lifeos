import { Body, Controller, Delete, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { schema, type Db } from '@lifeos/db';
import { LearningCreate, LearningPatch, LearningPrefs, StudyDay, TopicCreate, TopicPatch } from '@lifeos/shared';
import { DB } from '../config';
import { ZodPipe } from '../common/zod.pipe';
import { payActivity } from '../common/xp';
import { CurrentUser } from '../auth/session.guard';
import type { SessionUser } from '../auth/session.service';

const { learningItems: li, studyDays: sd, learningTopics: lt, userPreferences: up } = schema;
const ITEM = { id: li.id, title: li.title, kind: li.kind, provider: li.provider, url: li.url, topic: li.topic, status: li.status };
const TOPIC = { id: lt.id, name: lt.name, column: lt.column };
const IdParam = new ParseUUIDPipe();
const notFound = (w: string) => new NotFoundException({ code: 'not_found', message: `${w} not found` });

@Controller('learning')
export class LearningController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Get()
  async all(@CurrentUser() u: SessionUser) {
    const [items, days, topics, [prefs]] = await Promise.all([
      this.db.select(ITEM).from(li).where(and(eq(li.userId, u.id), isNull(li.deletedAt))).orderBy(li.createdAt),
      this.db.select({ itemId: sd.itemId, date: sd.date }).from(sd).where(eq(sd.userId, u.id)),
      this.db.select(TOPIC).from(lt).where(eq(lt.userId, u.id)).orderBy(lt.createdAt),
      this.db.select({ targetRole: up.targetRole, studyDaysGoal: up.studyDaysGoal }).from(up).where(eq(up.userId, u.id)),
    ]);
    return { items, days, topics, targetRole: prefs?.targetRole ?? null, studyDaysGoal: prefs?.studyDaysGoal ?? 4 };
  }

  @Put('prefs')
  async prefs(@CurrentUser() u: SessionUser, @Body(new ZodPipe(LearningPrefs)) b: z.infer<typeof LearningPrefs>) {
    const [row] = await this.db.insert(up).values({ userId: u.id, ...b }).onConflictDoUpdate({ target: up.userId, set: { ...b, updatedAt: new Date() } })
      .returning({ targetRole: up.targetRole, studyDaysGoal: up.studyDaysGoal });
    return row;
  }

  @Post('items')
  async add(@CurrentUser() u: SessionUser, @Body(new ZodPipe(LearningCreate)) b: z.infer<typeof LearningCreate>) {
    const [row] = await this.db.insert(li).values({ ...b, userId: u.id }).onConflictDoNothing().returning(ITEM);
    return row ?? this.own(u.id, b.id);
  }

  @Patch('items/:id')
  async update(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(LearningPatch)) b: z.infer<typeof LearningPatch>) {
    await this.own(u.id, id);
    return (await this.db.update(li).set(b).where(eq(li.id, id)).returning(ITEM))[0];
  }

  @Delete('items/:id') @HttpCode(204)
  async remove(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string) {
    await this.own(u.id, id);
    await this.db.update(li).set({ deletedAt: new Date() }).where(eq(li.id, id));
  }

  // "I worked on it" for a day; starting work on a saved item makes it active.
  @Put('items/:id/days')
  async day(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(StudyDay)) b: z.infer<typeof StudyDay>) {
    const item = await this.own(u.id, id);
    if (b.worked) {
      await this.db.insert(sd).values({ itemId: id, userId: u.id, date: b.date }).onConflictDoNothing();
      await payActivity(this.db, u.id, 'study_day', b.date);
      if (item.status === 'saved') await this.db.update(li).set({ status: 'active' }).where(eq(li.id, id));
    } else await this.db.delete(sd).where(and(eq(sd.itemId, id), eq(sd.date, b.date)));
    return { itemId: id, date: b.date, worked: b.worked };
  }

  @Post('topics')
  async addTopic(@CurrentUser() u: SessionUser, @Body(new ZodPipe(TopicCreate)) b: z.infer<typeof TopicCreate>) {
    const [row] = await this.db.insert(lt).values({ ...b, userId: u.id }).onConflictDoNothing().returning(TOPIC);
    if (!row) throw notFound('Topic');
    return row;
  }

  @Patch('topics/:id')
  async moveTopic(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(TopicPatch)) b: z.infer<typeof TopicPatch>) {
    const [row] = await this.db.update(lt).set(b).where(and(eq(lt.id, id), eq(lt.userId, u.id))).returning(TOPIC);
    if (!row) throw notFound('Topic');
    return row;
  }

  @Delete('topics/:id') @HttpCode(204)
  async removeTopic(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string) {
    await this.db.delete(lt).where(and(eq(lt.id, id), eq(lt.userId, u.id)));
  }

  private async own(userId: string, id: string) {
    const [row] = await this.db.select(ITEM).from(li).where(and(eq(li.id, id), eq(li.userId, userId), isNull(li.deletedAt)));
    if (!row) throw notFound('Item');
    return row;
  }
}
