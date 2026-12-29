import { Inject, Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import type { Response } from 'express';
import { and, desc, eq, gt, lt, ne, not, sql } from 'drizzle-orm';
import { schema, type Db } from '@lifeos/db';
import { deviceName, type Device } from '@lifeos/shared';
import { CONFIG, DB, type Config } from '../config';

export const SESSION_COOKIE = 'lifeos_session';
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
    const token = randomBytes(32).toString('base64url');
    const ttlMs = (remember ? this.cfg.SESSION_TTL_DAYS : 1) * 86_400_000;
    await this.db.insert(schema.sessions).values({ tokenHash: hash(token), userId, userAgent: userAgent?.slice(0, 300), expiresAt: new Date(Date.now() + ttlMs) });
    res.cookie(SESSION_COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: this.cfg.secureCookies, maxAge: remember ? ttlMs : undefined, path: '/' });
  }

  async resolve(token: string | undefined): Promise<SessionUser | null> {
    if (!token) return null;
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
    return rows.map((r) => ({ id: r.tokenHash, name: deviceName(r.userAgent), signedInAt: r.createdAt.toISOString(), lastSeenAt: r.lastSeenAt.toISOString(), current: r.tokenHash === hash(token) }));
  }

  async endOne(userId: string, id: string): Promise<void> {
    await this.db.delete(schema.sessions).where(and(eq(schema.sessions.userId, userId), eq(schema.sessions.tokenHash, id)));
  }

  async purgeExpired(): Promise<void> {
    await this.db.delete(schema.sessions).where(lt(schema.sessions.expiresAt, new Date()));
  }
}
