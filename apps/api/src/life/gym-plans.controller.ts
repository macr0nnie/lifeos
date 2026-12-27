import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Patch, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { schema, type Db } from '@lifeos/db';
import { GymPlanPatch, GymVideoCreate, MAX_UPLOAD_BYTES, youtubeId } from '@lifeos/shared';
import { CONFIG, DB, type Config } from '../config';
import { storeUpload, type Upload } from '../common/uploads';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentUser } from '../auth/session.guard';
import type { SessionUser } from '../auth/session.service';

const { gymPlans: g, attachments } = schema;
const PLAN = { id: g.id, title: g.title, focus: g.focus, youtubeId: g.youtubeId, fileId: g.fileId };
const IdParam = new ParseUUIDPipe();

// YouTube's public oEmbed address gives a video's title without a key. The host is fixed and only the checked id is sent.
async function videoTitle(id: string) {
  try {
    const res = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`, { signal: AbortSignal.timeout(5000) });
    const title = res.ok ? ((await res.json()) as { title?: unknown }).title : null;
    if (typeof title === 'string' && title.trim()) return title.trim().slice(0, 120);
  } catch { /* offline or slow: the owner can name it */ }
  return 'YouTube video';
}

@Controller('gym-plans')
export class GymPlansController {
  constructor(@Inject(DB) private readonly db: Db, @Inject(CONFIG) private readonly cfg: Config) {}

  @Get()
  async all(@CurrentUser() u: SessionUser) {
    return { plans: await this.db.select(PLAN).from(g).where(eq(g.userId, u.id)).orderBy(desc(g.createdAt)) };
  }

  @Post()
  async addVideo(@CurrentUser() u: SessionUser, @Body(new ZodPipe(GymVideoCreate)) b: z.infer<typeof GymVideoCreate>) {
    const video = youtubeId(b.url);
    if (!video) throw new BadRequestException({ code: 'bad_request', message: 'Paste a link to one YouTube video' });
    const [row] = await this.db.insert(g).values({ id: b.id, userId: u.id, title: await videoTitle(video), youtubeId: video }).onConflictDoNothing().returning(PLAN);
    if (!row) throw new BadRequestException({ code: 'bad_request', message: 'Already saved' });
    return row;
  }

  @Post('images')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }))
  async addImage(@CurrentUser() u: SessionUser, @UploadedFile() upload?: Upload) {
    const id = crypto.randomUUID();
    return this.db.transaction(async (tx) => {
      const file = await storeUpload(tx, this.cfg.UPLOAD_DIR, u.id, 'gym_plan', id, upload, 'Gym plans');
      const title = file.fileName.replace(/\.\w+$/, '').trim().slice(0, 120) || 'Gym plan';
      const [row] = await tx.insert(g).values({ id, userId: u.id, title, fileId: file.id }).returning(PLAN);
      return row;
    });
  }

  @Patch(':id')
  async update(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(GymPlanPatch.refine((p) => Object.keys(p).length > 0, 'Nothing to change'))) b: z.infer<typeof GymPlanPatch>) {
    const [row] = await this.db.update(g).set(b).where(and(eq(g.id, id), eq(g.userId, u.id))).returning(PLAN);
    if (!row) throw new NotFoundException({ code: 'not_found', message: 'Plan not found' });
    return row;
  }

  @Delete(':id') @HttpCode(204)
  async remove(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string) {
    const [plan] = await this.db.delete(g).where(and(eq(g.id, id), eq(g.userId, u.id))).returning(PLAN);
    if (!plan?.fileId) return;
    const [f] = await this.db.delete(attachments).where(eq(attachments.id, plan.fileId)).returning({ path: attachments.storagePath });
    if (f) await rm(resolve(this.cfg.UPLOAD_DIR, f.path), { force: true });
  }
}
