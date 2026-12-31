import { Body, Controller, ConflictException, Get, Header, HttpCode, Inject, Post, Query, Req, UnauthorizedException } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { createHash } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { schema, type Db } from '@lifeos/db';
import { HabitDaySet, TaskCreate, TASK_STATUSES } from '@lifeos/shared';
import { CurrentUser, Public, type AuthedRequest } from '../auth/session.guard';
import { SessionService, type SessionUser } from '../auth/session.service';
import { DB } from '../config';
import { HabitsService } from '../habits/habits.service';
import { TasksService } from '../tasks/tasks.service';
import { ZodPipe } from '../common/zod.pipe';
import { mobileBearer, PAIR_PATTERN } from './mobile-auth';

const Today = z.object({ today: z.iso.date() });
const Id = z.uuid();
const Status = z.enum(TASK_STATUSES);
const Command = z.discriminatedUnion('type', [
  z.object({ type: z.literal('task.create'), task: TaskCreate }),
  z.object({ type: z.literal('task.complete'), taskId: Id, today: z.iso.date(), expectedStatus: Status }),
  z.object({ type: z.literal('task.reopen'), taskId: Id, expectedStatus: Status }),
  HabitDaySet.extend({ type: z.literal('habit.setDay'), habitId: Id, date: z.iso.date(),
    expectedValue: z.number().min(0).max(100_000), expectedStepsDone: z.array(z.boolean()).max(20).nullable().optional() }),
]);
const Operation = z.object({ id: Id, command: Command });
const Code = z.object({ code: z.string().regex(PAIR_PATTERN) });
const PAIR_LIMIT = { default: { limit: 12, ttl: 60_000 } };

@Controller('mobile')
export class MobileController {
  constructor(@Inject(DB) private readonly db: Db, private readonly sessions: SessionService, private readonly tasks: TasksService, private readonly habits: HabitsService) {}

  // Browser session + CSRF guard, never a mobile token. Anyone who sees a generated code can use it once.
  @Post('pair-code') @HttpCode(200) @Header('Cache-Control', 'no-store') @Throttle(PAIR_LIMIT)
  pairCode(@CurrentUser() u: SessionUser) { return this.sessions.createMobilePairingCode(u.id); }

  @Public() @Post('pair-exchange') @HttpCode(200) @Header('Cache-Control', 'no-store') @Throttle(PAIR_LIMIT)
  exchange(@Body(new ZodPipe(Code)) body: z.infer<typeof Code>) { return this.sessions.exchangeMobilePairingCode(body.code); }

  @Post('revoke') @HttpCode(200)
  async revoke(@Req() req: AuthedRequest) {
    const token = mobileBearer(req);
    if (!token) throw new UnauthorizedException('Connect the native app first');
    await this.sessions.revokeMobile(token);
    return { ok: true };
  }

  // Small single-user datasets: take an authoritative snapshot after replay rather than relying on incomplete historical change recording.
  @Get('snapshot') @Header('Cache-Control', 'no-store')
  async snapshot(@CurrentUser() u: SessionUser, @Query(new ZodPipe(Today)) { today }: z.infer<typeof Today>) {
    const [tasks, habits, routines] = await Promise.all([this.tasks.list(u.id), this.habits.list(u.id, today), this.tasks.listRoutines(u.id)]);
    return { user: u, tasks, habits, routines, today };
  }

  @Post('ops') @HttpCode(200)
  apply(@CurrentUser() user: SessionUser, @Body(new ZodPipe(Operation)) body: z.infer<typeof Operation>) {
    const key = 'mobile-op:' + body.id;
    const fingerprint = '/mobile/ops:' + createHash('sha256').update(JSON.stringify(body.command)).digest('hex');
    return this.db.transaction(async tx => {
      // The receipt and domain changes commit together. Lock identical operation IDs even on separate server processes.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${user.id + ':' + key}, 0))`);
      const [receipt] = await tx.select().from(schema.idempotencyKeys).where(and(eq(schema.idempotencyKeys.userId, user.id), eq(schema.idempotencyKeys.key, key)));
      if (receipt) {
        if (receipt.path !== fingerprint || receipt.method !== 'POST') throw new ConflictException('Operation ID used for different contents');
        return receipt.body;
      }
      const c = body.command;
      let result: unknown;
      switch (c.type) {
        case 'task.create': result = await this.tasks.create(user.id, c.task, tx); break;
        case 'task.complete': result = await this.tasks.complete(user.id, c.taskId, c.today, tx, c.expectedStatus); break;
        case 'task.reopen': result = await this.tasks.reopen(user.id, c.taskId, tx, c.expectedStatus); break;
        case 'habit.setDay': result = await this.habits.syncDay(tx, user.id, c.habitId, c.date, c.value, c.stepsDone, c.today, c.expectedValue, c.expectedStepsDone); break;
      }
      const response = { ok: true, result };
      await tx.insert(schema.idempotencyKeys).values({ userId: user.id, key, method: 'POST', path: fingerprint, status: 200, body: response });
      return response;
    });
  }
}
