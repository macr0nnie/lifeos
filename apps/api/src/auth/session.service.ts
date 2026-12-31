import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import type { Response } from 'express';
import { and, desc, eq, gt, lt, ne, not, sql } from 'drizzle-orm';
import { schema, type Db } from '@lifeos/db';
import { deviceName, type Device } from '@lifeos/shared';
import { MOBILE_TOKEN_PATTERN, PAIR_PATTERN } from '../mobile/mobile-auth';
import { CONFIG, DB, type Config } from '../config';

// Browsers share cookies between the ports of one address, so the test site next to the live one needs names of its own.
export const COOKIE_PREFIX = process.env.COOKIE_PREFIX || 'lifeos';
export const SESSION_COOKIE = `${COOKIE_PREFIX}_session`;
const PAIRING = 'LifeOS mobile pairing code';
const SEEN_MS = 10 * 60_000; // how exact "last used" is, so that not every request writes
const hash = (token: string) => createHash('sha256').update(token).digest('hex');

/** The owner is whoever set LifeOS up: the oldest account. Only they reach the folders and network of the computer it runs on. */
export interface SessionUser { id: string; displayName: string; isOwner: boolean }
export const isStopped = sql<boolean>`exists (select 1 from auth_challenges c where c.kind = 'stopped' and c.user_id = users.id)`;
export const isOwner = sql<boolean>`${schema.users.id} = (select id from users order by created_at limit 1)`;

@Injectable()
export class SessionService {
  constructor(@Inject(DB) private readonly db: Db, @Inject(CONFIG) private readonly cfg: Config) {}

  /** Creates a session and sets its cookie. Only a hash of the token is stored.
   * Without `remember` the browser drops the cookie when it closes; some reopen with it, so the session also ends after a day. */
  async start(res: Response, userId: string, userAgent?: string, remember = true): Promise<void> {
    const session = await this.issue(this.db,userId,userAgent,remember);
    this.setCookie(res,session);
  }

  async issue(db: Pick<Db,'insert'>,userId:string,userAgent?:string,remember=true) {
    const token=randomBytes(32).toString('base64url'), ttlMs=(remember?this.cfg.SESSION_TTL_DAYS:1)*86_400_000;
    await db.insert(schema.sessions).values({tokenHash:hash(token),userId,userAgent:userAgent?.slice(0,300),expiresAt:new Date(Date.now()+ttlMs)});
    return {token,ttlMs,remember};
  }

  setCookie(res:Response,{token,ttlMs,remember}:{token:string;ttlMs:number;remember:boolean}) {
    res.cookie(SESSION_COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: this.cfg.secureCookies, maxAge: remember ? ttlMs : undefined, path: '/' });
  }

  async resolve(token: string | undefined): Promise<SessionUser | null> {
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
    return this.resolveToken(token);
  }

  async resolveMobile(token: string): Promise<SessionUser | null> {
    return MOBILE_TOKEN_PATTERN.test(token) ? this.resolveToken(token) : null;
  }

  async createMobilePairingCode(userId: string) {
    const code = 'pair_' + randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + 5 * 60_000);
    await this.db.insert(schema.sessions).values({ tokenHash: hash(code), userId, expiresAt, userAgent: PAIRING });
    return { code, expiresAt };
  }

  async exchangeMobilePairingCode(code: string) {
    if (!PAIR_PATTERN.test(code)) throw new UnauthorizedException('Invalid pairing code');
    const token = 'mobile_' + randomBytes(32).toString('base64url');
    return this.db.transaction(async (tx) => {
      const [pair] = await tx.delete(schema.sessions)
        .where(and(eq(schema.sessions.tokenHash, hash(code)), gt(schema.sessions.expiresAt, new Date()))).returning({ userId: schema.sessions.userId });
      if (!pair) throw new UnauthorizedException('Pairing code expired or already used');
      const [user] = await tx.select({ id: schema.users.id, displayName: schema.users.displayName }).from(schema.users).where(eq(schema.users.id, pair.userId));
      if (!user) throw new UnauthorizedException('Pairing account no longer exists');
      await tx.insert(schema.sessions).values({ tokenHash: hash(token), userId: user.id,
        expiresAt: new Date(Date.now() + this.cfg.SESSION_TTL_DAYS * 86_400_000), userAgent: 'LifeOS Android' });
      return { token, user };
    });
  }

  async revokeMobile(token: string) {
    if (MOBILE_TOKEN_PATTERN.test(token)) await this.db.delete(schema.sessions).where(eq(schema.sessions.tokenHash, hash(token)));
  }

  private async resolveToken(token: string): Promise<SessionUser | null> {
    const rows = await this.db
      .select({ id: schema.users.id, displayName: schema.users.displayName, isOwner, lastSeenAt: schema.sessions.lastSeenAt })
      .from(schema.sessions)
      .innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
      .where(and(eq(schema.sessions.tokenHash, hash(token)), gt(schema.sessions.expiresAt, new Date()), not(isStopped)))
      .limit(1);
    if (!rows[0]) return null;
    const { lastSeenAt, ...user } = rows[0];
    if (Date.now() - lastSeenAt.getTime() > SEEN_MS) await this.db.update(schema.sessions).set({ lastSeenAt: new Date() }).where(eq(schema.sessions.tokenHash, hash(token)));
    return user;
  }

  async end(res: Response, token: string | undefined): Promise<void> {
    if (token) await this.db.delete(schema.sessions).where(eq(schema.sessions.tokenHash, hash(token)));
    res.clearCookie(SESSION_COOKIE, { path: '/' });
  }

  /** For a lost phone or laptop: every device has to sign in again with a passkey. */
  async endAll(res: Response, userId: string): Promise<void> {
    await this.db.delete(schema.sessions).where(eq(schema.sessions.userId, userId));
    res.clearCookie(SESSION_COOKIE, { path: '/' });
  }

  /** After a password change, whoever else was signed in has to know the new one. */
  async endOthers(userId: string, token: string): Promise<void> {
    await this.db.delete(schema.sessions).where(and(eq(schema.sessions.userId, userId), ne(schema.sessions.tokenHash, hash(token))));
  }

  async devices(userId: string, token: string): Promise<Device[]> {
    const { tokenHash, userAgent, createdAt, lastSeenAt } = schema.sessions;
    const rows = await this.db.select({ tokenHash, userAgent, createdAt, lastSeenAt }).from(schema.sessions)
      .where(and(eq(schema.sessions.userId, userId), gt(schema.sessions.expiresAt, new Date()))).orderBy(desc(lastSeenAt));
    return rows.filter((r) => r.userAgent !== PAIRING).map((r) => ({ id: r.tokenHash, name: deviceName(r.userAgent), signedInAt: r.createdAt.toISOString(), lastSeenAt: r.lastSeenAt.toISOString(), current: r.tokenHash === hash(token) }));
  }

  async endOne(userId: string, id: string): Promise<void> {
    await this.db.delete(schema.sessions).where(and(eq(schema.sessions.userId, userId), eq(schema.sessions.tokenHash, id)));
  }

  async purgeExpired(): Promise<void> {
    await this.db.delete(schema.sessions).where(lt(schema.sessions.expiresAt, new Date()));
  }
}
