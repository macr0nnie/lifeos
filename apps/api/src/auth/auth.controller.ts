import { Body, Controller, Get, HttpCode, Inject, Patch, Post, Req, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from '@simplewebauthn/server';
import type { Response } from 'express';
import { z } from 'zod';
import { ZodPipe } from '../common/zod.pipe';
import { AuthService } from './auth.service';
import { CurrentUser, Public, type AuthedRequest } from './session.guard';
import { SESSION_COOKIE, SessionService, type SessionUser } from './session.service';
import { eq } from 'drizzle-orm';
import { schema, type Db } from '@lifeos/db';
import { DB } from '../config';

const CHALLENGE_COOKIE = 'lifeos_challenge';
const RegisterStart = z.object({ displayName: z.string().trim().min(1).max(60).default('Me') });
const RegisterFinish = z.object({ displayName: z.string().trim().min(1).max(60).default('Me'), passkeyName: z.string().trim().min(1).max(60).default('Passkey'), response: z.looseObject({ id: z.string() }) });
const Rename = z.object({ displayName: z.string().trim().min(1).max(60) });
const LoginFinish = z.object({ response: z.looseObject({ id: z.string() }) });

// Passkey steps get a tighter rate limit than the rest of the API. Not me/status: every page load reads them.
const PasskeyLimit = () => Throttle({ default: { limit: 20, ttl: 60_000 } });

/** Passkey sign-in. */
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly sessions: SessionService, @Inject(DB) private readonly db: Db) {}

  @Public() @Get('status')
  async status(@CurrentUser() user?: SessionUser) {
    return { hasOwner: await this.auth.hasPasskey(), signedIn: !!user, user: user ?? null };
  }

  @Public() @PasskeyLimit() @Post('register/options') @HttpCode(200)
  async registerOptions(@Body(new ZodPipe(RegisterStart)) body: z.infer<typeof RegisterStart>, @CurrentUser() user: SessionUser | undefined, @Res({ passthrough: true }) res: Response) {
    const { options, challengeId } = await this.auth.registrationOptions(user?.id, user?.displayName ?? body.displayName);
    this.setChallenge(res, challengeId);
    return options;
  }

  @Public() @PasskeyLimit() @Post('register/verify') @HttpCode(200)
  async registerVerify(@Body(new ZodPipe(RegisterFinish)) body: z.infer<typeof RegisterFinish>, @CurrentUser() user: SessionUser | undefined, @Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response) {
    const userId = await this.auth.verifyRegistration(req.cookies?.[CHALLENGE_COOKIE], user?.id, body.displayName, body.response as unknown as RegistrationResponseJSON, body.passkeyName);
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

  private setChallenge(res: Response, id: string) {
    res.cookie(CHALLENGE_COOKIE, id, { httpOnly: true, sameSite: 'strict', maxAge: 5 * 60_000, path: '/' });
  }
}
