import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Post, Put, Req, Res, StreamableFile } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { AuthenticationResponseJSON } from '@simplewebauthn/server';
import type { Response } from 'express';
import { rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Readable } from 'node:stream';
import { and, eq, ne } from 'drizzle-orm';
import { z } from 'zod';
import { schema, type Db } from '@lifeos/db';
import type { Person } from '@lifeos/shared';
import { CHALLENGE_COOKIE, LoginFinish, PasskeyLimit, ownerOnly } from '../auth/auth.controller';
import { AuthService } from '../auth/auth.service';
import { CurrentUser, type AuthedRequest } from '../auth/session.guard';
import { SESSION_COOKIE, isStopped, type SessionUser } from '../auth/session.service';
import { ZodPipe } from '../common/zod.pipe';
import { CONFIG, DB, type Config } from '../config';
import { accountZip } from './export';

const { authChallenges, users } = schema;
const Stopped = z.object({ stopped: z.boolean() });

/** What people can do with their own account, and the owner with other people's. */
@Controller('account')
export class AccountController {
  constructor(private readonly auth: AuthService, @Inject(DB) private readonly db: Db, @Inject(CONFIG) private readonly cfg: Config) {}

  @Get()
  async account(@CurrentUser() u: SessionUser) {
    return { isOwner: u.isOwner, hasRecoveryKey: await this.auth.hasRecoveryKey(u.id) };
  }

  @PasskeyLimit() @Post('recovery-key')
  async recoveryKey(@CurrentUser() u: SessionUser, @Req() req: AuthedRequest, @Body(new ZodPipe(LoginFinish)) body: z.infer<typeof LoginFinish>) {
    await this.confirm(u, req, body);
    return this.auth.makeRecoveryKey(u.id);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } }) @Get('export')
  export(@CurrentUser() u: SessionUser) {
    return new StreamableFile(Readable.from(accountZip(this.db, this.cfg.UPLOAD_DIR, u.id)), { type: 'application/zip', disposition: 'attachment; filename="lifeos-data.zip"' });
  }

  @PasskeyLimit() @Delete() @HttpCode(204)
  async remove(@CurrentUser() u: SessionUser, @Req() req: AuthedRequest, @Body(new ZodPipe(LoginFinish)) body: z.infer<typeof LoginFinish>, @Res({ passthrough: true }) res: Response) {
    // Without the owner's account, the next oldest one would become the owner and reach this computer's folders.
    if (u.isOwner) throw new BadRequestException({ code: 'bad_request', message: 'You run this LifeOS, so your account can’t be deleted here' });
    await this.confirm(u, req, body);
    await this.db.transaction(async (tx) => {
      await tx.delete(authChallenges).where(eq(authChallenges.userId, u.id));
      await tx.delete(users).where(eq(users.id, u.id));
    });
    await rm(resolve(this.cfg.UPLOAD_DIR, u.id), { recursive: true, force: true });
    res.clearCookie(SESSION_COOKIE, { path: '/' });
  }

  @Get('people')
  async people(@CurrentUser() u: SessionUser): Promise<Person[]> {
    ownerOnly(u);
    const rows = await this.db.select({ id: users.id, displayName: users.displayName, createdAt: users.createdAt, stopped: isStopped }).from(users).where(ne(users.id, u.id)).orderBy(users.createdAt);
    return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
  }

  @Put('people/:id') @HttpCode(204)
  async setStopped(@CurrentUser() u: SessionUser, @Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodPipe(Stopped)) body: z.infer<typeof Stopped>) {
    ownerOnly(u);
    const [person] = await this.db.select({ id: users.id }).from(users).where(and(eq(users.id, id), ne(users.id, u.id)));
    if (!person) throw new NotFoundException({ code: 'not_found', message: 'Person not found' });
    await this.auth.setStopped(id, body.stopped);
  }

  /** A signed-in browser left open is not enough for these: the person shows their passkey again. */
  private async confirm(u: SessionUser, req: AuthedRequest, body: z.infer<typeof LoginFinish>) {
    const userId = await this.auth.verifyLogin(req.cookies?.[CHALLENGE_COOKIE], body.response as unknown as AuthenticationResponseJSON);
    if (userId !== u.id) throw new ForbiddenException({ code: 'forbidden', message: 'That passkey belongs to another account' });
  }
}
