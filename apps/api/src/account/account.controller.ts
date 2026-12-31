import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Post, Put, Req, Res, StreamableFile } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { AuthenticationResponseJSON } from '@simplewebauthn/server';
import type { Response } from 'express';
import { createHash } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Readable } from 'node:stream';
import { and, eq, ne, gt } from 'drizzle-orm';
import { z } from 'zod';
import { schema, type Db } from '@lifeos/db';
import { NewPassword, TypedPassword, Username, type Account, type AppSettings, type Person } from '@lifeos/shared';
import { CHALLENGE_COOKIE, PasskeyLimit, ownerOnly } from '../auth/auth.controller';
import { AuthService } from '../auth/auth.service';
import { CurrentUser, type AuthedRequest } from '../auth/session.guard';
import { SESSION_COOKIE, SessionService, isStopped, type SessionUser } from '../auth/session.service';
import { ZodPipe } from '../common/zod.pipe';
import { CONFIG, DB, type Config } from '../config';
import { accountZip } from './export';

const { authChallenges, passkeys, passwordCredentials, userPreferences, users } = schema;
/** The person's passkey or current password. */
const Proof = z.object({ response: z.looseObject({ id: z.string() }).optional(), password: TypedPassword.optional() });
const PasswordSet = Proof.extend({ username: Username, newPassword: NewPassword });
const Stopped = z.object({ stopped: z.boolean() });

/** What people can do with their own account, and the owner with other people's. */
@Controller('account')
export class AccountController {
  constructor(private readonly auth: AuthService, private readonly sessions: SessionService, @Inject(DB) private readonly db: Db, @Inject(CONFIG) private readonly cfg: Config) {}

  @Get()
  async account(@CurrentUser() u: SessionUser): Promise<Account> {
    const [password] = await this.db.select({ username: passwordCredentials.username }).from(passwordCredentials).where(eq(passwordCredentials.userId, u.id));
    return { isOwner: u.isOwner, hasRecoveryKey: await this.auth.hasRecoveryKey(u.id), username: password?.username ?? null, passkeys: await this.db.$count(passkeys, eq(passkeys.userId, u.id)) };
  }

  @PasskeyLimit() @Put('password') @HttpCode(204)
  async password(@CurrentUser() u: SessionUser, @Req() req: AuthedRequest, @Body(new ZodPipe(PasswordSet)) body: z.infer<typeof PasswordSet>) {
    await this.confirm(u, req, body);
    await this.auth.setPassword(u.id, body.username, body.newPassword);
    await this.sessions.endOthers(u.id, req.cookies[SESSION_COOKIE]);
  }

  @PasskeyLimit() @Post('recovery-key')
  async recoveryKey(@CurrentUser() u: SessionUser, @Req() req: AuthedRequest, @Body(new ZodPipe(Proof)) body: z.infer<typeof Proof>) {
    if (!(await this.isJoining(u.id))) await this.confirm(u, req, body);
    return this.auth.makeRecoveryKey(u.id);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } }) @Get('export')
  export(@CurrentUser() u: SessionUser) {
    return new StreamableFile(Readable.from(accountZip(this.db, this.cfg.UPLOAD_DIR, u.id)), { type: 'application/zip', disposition: 'attachment; filename="lifeos-data.zip"' });
  }

  @PasskeyLimit() @Delete() @HttpCode(204)
  async remove(@CurrentUser() u: SessionUser, @Req() req: AuthedRequest, @Body(new ZodPipe(Proof)) body: z.infer<typeof Proof>, @Res({ passthrough: true }) res: Response) {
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

  @Get('devices')
  devices(@CurrentUser() u: SessionUser, @Req() req: AuthedRequest) {
    return this.sessions.devices(u.id, req.cookies[SESSION_COOKIE]);
  }

  @Delete('devices/:id') @HttpCode(204)
  async signOutDevice(@CurrentUser() u: SessionUser, @Param('id') id: string) {
    await this.sessions.endOne(u.id, id);
  }

  /** When the owner last made a reset link for this account, until the person has seen that. */
  @Get('reset-notice')
  async resetNotice(@CurrentUser() u: SessionUser) {
    return { at: await this.auth.resetMadeAt(u.id) };
  }

  @Delete('reset-notice') @HttpCode(204)
  async resetSeen(@CurrentUser() u: SessionUser) {
    await this.auth.resetSeen(u.id);
  }

  @PasskeyLimit() @Post('people/:id/reset')
  async resetLink(@CurrentUser() u: SessionUser, @Req() req: AuthedRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body(new ZodPipe(Proof)) body: z.infer<typeof Proof>) {
    ownerOnly(u);
    await this.confirm(u, req, body);
    await this.person(u, id);
    return this.auth.makeResetKey(id);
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
    await this.person(u, id);
    await this.auth.setStopped(id, body.stopped);
  }

  /** Someone in the welcome steps typed their password a moment ago, and can make their first key without it. */
  private async isJoining(userId: string) {
    const [row] = await this.db.select({ app: userPreferences.app }).from(userPreferences).where(eq(userPreferences.userId, userId));
    return !!(row?.app as AppSettings | null)?.welcome && !(await this.auth.hasRecoveryKey(userId));
  }

  private async person(u: SessionUser, id: string) {
    const [person] = await this.db.select({ id: users.id }).from(users).where(and(eq(users.id, id), ne(users.id, u.id)));
    if (!person) throw new NotFoundException({ code: 'not_found', message: 'Person not found' });
  }

  /** A signed-in browser left open is not enough for these: the person shows their passkey or password again. */
  private async confirm(u: SessionUser, req: AuthedRequest, body: z.infer<typeof Proof>) {
    if (body.password === undefined && !body.response && await this.db.$count(schema.googleIdentities,eq(schema.googleIdentities.userId,u.id)) && !(await this.db.$count(passkeys,eq(passkeys.userId,u.id))) && !(await this.db.$count(passwordCredentials,eq(passwordCredentials.userId,u.id)))) {
      const token=req.cookies?.[SESSION_COOKIE];
      if(typeof token==='string' && await this.db.$count(schema.sessions,and(eq(schema.sessions.userId,u.id),eq(schema.sessions.tokenHash,createHash('sha256').update(token).digest('hex')),gt(schema.sessions.createdAt,new Date(Date.now()-5*60_000))))) return;
      throw new ForbiddenException({code:'forbidden',message:'Sign out and sign back in with Google, then try again within five minutes.'});
    }
    if (body.password !== undefined) {
      // Not 401: that would tell the page they are signed out.
      if (!(await this.auth.isPasswordOf(u.id, body.password))) throw new ForbiddenException({ code: 'forbidden', message: 'That is not your current password' });
      return;
    }
    const userId = await this.auth.verifyLogin(req.cookies?.[CHALLENGE_COOKIE], body.response as unknown as AuthenticationResponseJSON);
    if (userId !== u.id) throw new ForbiddenException({ code: 'forbidden', message: 'That passkey belongs to another account' });
  }
}
