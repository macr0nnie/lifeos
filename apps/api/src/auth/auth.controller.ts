import { Body, Controller, Delete, ForbiddenException, Get, HttpCode, Inject, Param, ParseUUIDPipe, Patch, Post, Req, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from '@simplewebauthn/server';
import type { Response } from 'express';
import { z } from 'zod';
import { ZodPipe } from '../common/zod.pipe';
import { AuthService } from './auth.service';
import { CurrentUser, Public, type AuthedRequest } from './session.guard';
import { COOKIE_PREFIX, SESSION_COOKIE, SessionService, type SessionUser } from './session.service';
import { eq } from 'drizzle-orm';
import { schema, type Db } from '@lifeos/db';
import { InviteKey, NewPassword, TypedPassword, Username, type Invite, type NewInvite } from '@lifeos/shared';
import { CONFIG, DB, type Config } from '../config';

export const CHALLENGE_COOKIE = `${COOKIE_PREFIX}_challenge`;
const RegisterStart = z.object({ displayName: z.string().trim().min(1).max(60).default('Me'), key: InviteKey.optional(), recover: z.boolean().optional() });
const RegisterFinish = z.object({ displayName: z.string().trim().min(1).max(60).default('Me'), passkeyName: z.string().trim().min(1).max(60).default('Passkey'), response: z.looseObject({ id: z.string() }), key: InviteKey.optional(), recover: z.boolean().optional() });
const Rename = z.object({ displayName: z.string().trim().min(1).max(60) });
const LoginFinish = z.object({ response: z.looseObject({ id: z.string() }), remember: z.boolean().default(true) });
const PasswordLogin = z.object({ username: z.string().trim().toLowerCase().max(64), password: TypedPassword, remember: z.boolean().default(true) });
const PasswordRegister = z.object({ displayName: z.string().trim().min(1).max(60).default('Me'), username: Username, password: NewPassword, key: InviteKey.optional(), recover: z.boolean().optional() });

export const ownerOnly = (u: SessionUser) => { if (!u.isOwner) throw new ForbiddenException({ code: 'forbidden', message: 'Only the owner of this LifeOS can manage people' }); };

// Passkey steps get a tighter rate limit than the rest of the API. Not me/status: every page load reads them.
export const PasskeyLimit = () => Throttle({ default: { limit: 20, ttl: 60_000 } });

const PasswordLimit = () => Throttle({ default: { limit: 6, ttl: 60_000 } });

/** Sign-in with a passkey, or a username and password. */
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly sessions: SessionService, @Inject(DB) private readonly db: Db, @Inject(CONFIG) private readonly cfg: Config) {}

  @Public() @Get('status')
  async status(@CurrentUser() user?: SessionUser) {
    return { hasOwner: await this.auth.hasOwner(), signedIn: !!user, user: user ?? null, ...(this.cfg.GOOGLE_LOGIN_CLIENT_ID && {googleLogin:true}) };
  }

  @Public() @PasskeyLimit() @Post('register/options') @HttpCode(200)
  async registerOptions(@Body(new ZodPipe(RegisterStart)) body: z.infer<typeof RegisterStart>, @CurrentUser() user: SessionUser | undefined, @Res({ passthrough: true }) res: Response) {
    const { options, challengeId } = await this.auth.registrationOptions(user?.id, user?.displayName ?? body.displayName, body.key, body.recover);
    this.setChallenge(res, challengeId);
    return options;
  }

  @Public() @PasskeyLimit() @Post('register/verify') @HttpCode(200)
  async registerVerify(@Body(new ZodPipe(RegisterFinish)) body: z.infer<typeof RegisterFinish>, @CurrentUser() user: SessionUser | undefined, @Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response) {
    const userId = await this.auth.verifyRegistration(req.cookies?.[CHALLENGE_COOKIE], user?.id, body.displayName, body.response as unknown as RegistrationResponseJSON, body.passkeyName, body.key, body.recover);
    res.clearCookie(CHALLENGE_COOKIE, { path: '/' });
    if (!user) await this.sessions.start(res, userId, req.headers['user-agent']);
    return { ok: true };
  }

  @Public() @PasskeyLimit() @Post('login/options') @HttpCode(200)
  async loginOptions(@Res({ passthrough: true }) res: Response) {
    const { options, challengeId } = await this.auth.loginOptions();
    this.setChallenge(res, challengeId);
    return options;
  }

  @Public() @PasskeyLimit() @Post('login/verify') @HttpCode(200)
  async loginVerify(@Body(new ZodPipe(LoginFinish)) body: z.infer<typeof LoginFinish>, @Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response) {
    const userId = await this.auth.verifyLogin(req.cookies?.[CHALLENGE_COOKIE], body.response as unknown as AuthenticationResponseJSON);
    res.clearCookie(CHALLENGE_COOKIE, { path: '/' });
    await this.sessions.start(res, userId, req.headers['user-agent'], body.remember);
    return { ok: true };
  }

  @Public() @PasswordLimit() @Post('password/login') @HttpCode(200)
  async passwordLogin(@Body(new ZodPipe(PasswordLogin)) body: z.infer<typeof PasswordLogin>, @Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response) {
    const userId = await this.auth.passwordLogin(body.username, body.password);
    await this.sessions.start(res, userId, req.headers['user-agent'], body.remember);
    return { ok: true };
  }

  @Public() @PasswordLimit() @Post('password/register') @HttpCode(200)
  async passwordRegister(@Body(new ZodPipe(PasswordRegister)) body: z.infer<typeof PasswordRegister>, @Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response) {
    const userId = await this.auth.registerPassword(body.displayName, body.username, body.password, body.key, body.recover);
    await this.sessions.start(res, userId, req.headers['user-agent']);
    return { ok: true };
  }

  @Post('logout') @HttpCode(200)
  async logout(@Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response) {
    await this.sessions.end(res, req.cookies?.[SESSION_COOKIE]);
    return { ok: true };
  }

  @Post('logout-all') @HttpCode(200)
  async logoutAll(@CurrentUser() user: SessionUser, @Res({ passthrough: true }) res: Response) {
    await this.sessions.endAll(res, user.id);
    return { ok: true };
  }

  @Get('me')
  me(@CurrentUser() user: SessionUser) {
    return user;
  }

  @Patch('me')
  async rename(@Body(new ZodPipe(Rename)) body: z.infer<typeof Rename>, @CurrentUser() user: SessionUser) {
    const [u] = await this.db.update(schema.users).set({ displayName: body.displayName }).where(eq(schema.users.id, user.id)).returning({ id: schema.users.id, displayName: schema.users.displayName });
    return u;
  }

  // The owner's keys that let someone else make an account.
  @Get('invites')
  invites(@CurrentUser() user: SessionUser): Promise<Invite[]> {
    ownerOnly(user);
    return this.auth.invites();
  }

  @Post('invites')
  invite(@CurrentUser() user: SessionUser): Promise<NewInvite> {
    ownerOnly(user);
    return this.auth.invite(user.id);
  }

  @Delete('invites/:id') @HttpCode(204)
  async withdraw(@CurrentUser() user: SessionUser, @Param('id', new ParseUUIDPipe()) id: string) {
    ownerOnly(user);
    await this.auth.withdraw(id);
  }

  private setChallenge(res: Response, id: string) {
    res.cookie(CHALLENGE_COOKIE, id, { httpOnly: true, sameSite: 'strict', maxAge: 5 * 60_000, path: '/' });
  }
}
