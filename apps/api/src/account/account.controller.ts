import { Body, Controller, ForbiddenException, Get, HttpCode, Inject, Put, Req } from '@nestjs/common';
import type { AuthenticationResponseJSON } from '@simplewebauthn/server';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { schema, type Db } from '@lifeos/db';
import { NewPassword, TypedPassword, Username, type Account } from '@lifeos/shared';
import { CHALLENGE_COOKIE, PasskeyLimit } from '../auth/auth.controller';
import { AuthService } from '../auth/auth.service';
import { CurrentUser, type AuthedRequest } from '../auth/session.guard';
import { SESSION_COOKIE, SessionService, type SessionUser } from '../auth/session.service';
import { ZodPipe } from '../common/zod.pipe';
import { DB } from '../config';

const { passkeys, passwordCredentials } = schema;
/** The person's passkey or current password. */
const Proof = z.object({ response: z.looseObject({ id: z.string() }).optional(), password: TypedPassword.optional() });
const PasswordSet = Proof.extend({ username: Username, newPassword: NewPassword });

/** What people can do with their own account. */
@Controller('account')
export class AccountController {
  constructor(private readonly auth: AuthService, private readonly sessions: SessionService, @Inject(DB) private readonly db: Db) {}

  @Get()
  async account(@CurrentUser() u: SessionUser): Promise<Account> {
    const [password] = await this.db.select({ username: passwordCredentials.username }).from(passwordCredentials).where(eq(passwordCredentials.userId, u.id));
    return { username: password?.username ?? null, passkeys: await this.db.$count(passkeys, eq(passkeys.userId, u.id)) };
  }

  @PasskeyLimit() @Put('password') @HttpCode(204)
  async password(@CurrentUser() u: SessionUser, @Req() req: AuthedRequest, @Body(new ZodPipe(PasswordSet)) body: z.infer<typeof PasswordSet>) {
    await this.confirm(u, req, body);
    await this.auth.setPassword(u.id, body.username, body.newPassword);
    await this.sessions.endOthers(u.id, req.cookies[SESSION_COOKIE]);
  }

  /** A signed-in browser left open is not enough for this: the person shows their passkey or password again. */
  private async confirm(u: SessionUser, req: AuthedRequest, body: z.infer<typeof Proof>) {
    if (body.password !== undefined) {
      // Not 401: that would tell the page they are signed out.
      if (!(await this.auth.isPasswordOf(u.id, body.password))) throw new ForbiddenException({ code: 'forbidden', message: 'That is not your current password' });
      return;
    }
    const userId = await this.auth.verifyLogin(req.cookies?.[CHALLENGE_COOKIE], body.response as unknown as AuthenticationResponseJSON);
    if (userId !== u.id) throw new ForbiddenException({ code: 'forbidden', message: 'That passkey belongs to another account' });
  }
}
