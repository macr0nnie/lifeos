import { ForbiddenException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
  type AuthenticationResponseJSON, type AuthenticatorTransport, type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { and, count, eq, gt } from 'drizzle-orm';
import { schema, type Db } from '@lifeos/db';
import { INVITE_DAYS } from '@lifeos/shared';
import { CONFIG, DB, type Config } from '../config';
import { isStopped } from './session.service';

const NEVER = new Date('9999-12-31');
const CHALLENGE_TTL_MS = 5 * 60_000;
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32, without I, O, 0 and 1, which look alike
const hash = (key: string) => createHash('sha256').update(key).digest('hex');
const newLetters = () => [...randomBytes(20)].map((b) => LETTERS[b % 32]).join('');
const dashed = (letters: string) => letters.match(/.{5}/g)!.join('-');
const liveInvite = () => and(eq(schema.authChallenges.kind, 'invite'), gt(schema.authChallenges.expiresAt, new Date()));
const recovery = (key: string) => and(eq(schema.authChallenges.kind, 'recover'), eq(schema.authChallenges.challenge, hash(key)));
const noRecovery = () => new ForbiddenException({ code: 'forbidden', message: 'That recovery key is not right, was already used or was replaced by a newer one.' });
const stopped = () => new ForbiddenException({ code: 'forbidden', message: 'This account is stopped. Ask the person who runs this LifeOS.' });
const closed = (key?: string) => new ForbiddenException({ code: 'forbidden', message: key ? 'That key was already used, withdrawn or has expired. Ask for a new one.' : 'You need a key to join this LifeOS.' });

@Injectable()
export class AuthService {
  constructor(@Inject(DB) private readonly db: Db, @Inject(CONFIG) private readonly cfg: Config) {}

  async hasPasskey(): Promise<boolean> {
    const [r] = await this.db.select({ n: count() }).from(schema.passkeys);
    return (r?.n ?? 0) > 0;
  }

  // Registration is open only while there is no passkey, to add one while signed in, with an invite key, or with a recovery key. Nothing in the app removes the last
  // passkey: the owner does that on the server after moving to a new address, where the old one can't work.
  async registrationOptions(currentUserId: string | undefined, displayName: string, key?: string, recover = false) {
    if (!currentUserId && recover) {
      const user = key ? await this.recovering(this.db, key) : undefined;
      if (!user) throw noRecovery();
      displayName = user.displayName;
    } else if (!currentUserId && (await this.hasPasskey())) {
      const [invite] = key ? await this.db.select({ id: schema.authChallenges.id }).from(schema.authChallenges).where(and(liveInvite(), eq(schema.authChallenges.challenge, hash(key)))) : [];
      if (!invite) throw closed(key);
    }
    const existing = currentUserId ? await this.db.select().from(schema.passkeys).where(eq(schema.passkeys.userId, currentUserId)) : [];
    const options = await generateRegistrationOptions({
      rpName: this.cfg.RP_NAME, rpID: this.cfg.RP_ID, userName: displayName, userDisplayName: displayName, attestationType: 'none',
      excludeCredentials: existing.map((p) => ({ id: p.id, transports: p.transports })),
      authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
    });
    const challengeId = await this.saveChallenge(options.challenge, 'register', currentUserId);
    return { options, challengeId };
  }

  async verifyRegistration(challengeId: string | undefined, currentUserId: string | undefined, displayName: string, response: RegistrationResponseJSON, passkeyName: string, key?: string, recover = false) {
    const ch = await this.takeChallenge(challengeId, 'register');
    const recovering = !currentUserId && recover;
    const joining = !currentUserId && !recovering && (await this.hasPasskey());
    const v = await verifyRegistrationResponse({ response, expectedChallenge: ch.challenge, expectedOrigin: this.cfg.WEB_ORIGIN, expectedRPID: this.cfg.RP_ID });
    if (!v.verified) throw new UnauthorizedException({ code: 'unauthorized', message: 'Passkey could not be verified' });
    const { credential, credentialDeviceType, credentialBackedUp } = v.registrationInfo;
    return this.db.transaction(async (tx) => {
      let back: string | undefined;
      if (recovering) {
        back = key && (await this.recovering(tx, key))?.id;
        if (!back || !(await tx.delete(schema.authChallenges).where(recovery(key!)).returning()).length) throw noRecovery();
        // The lost device may be in someone else's hands, so what it held stops working.
        await tx.delete(schema.passkeys).where(eq(schema.passkeys.userId, back));
        await tx.delete(schema.sessions).where(eq(schema.sessions.userId, back));
      }
      // Deleting the key is what uses it up, so two people can't join with the same one.
      if (joining && !(key && (await tx.delete(schema.authChallenges).where(and(liveInvite(), eq(schema.authChallenges.challenge, hash(key)))).returning()).length)) throw closed(key);
      const [owner] = currentUserId || back || joining ? [] : await tx.select({ id: schema.users.id }).from(schema.users).orderBy(schema.users.createdAt).limit(1);
      const userId = currentUserId ?? back ?? owner?.id ?? (await tx.insert(schema.users).values({ displayName }).returning({ id: schema.users.id }))[0]!.id;
      await tx.insert(schema.passkeys).values({
        id: credential.id, userId, publicKey: Buffer.from(credential.publicKey), counter: credential.counter,
        transports: credential.transports ?? [], deviceType: credentialDeviceType, backedUp: credentialBackedUp, name: passkeyName,
      });
      return userId;
    });
  }

  async loginOptions() {
    const options = await generateAuthenticationOptions({ rpID: this.cfg.RP_ID, userVerification: 'preferred' });
    const challengeId = await this.saveChallenge(options.challenge, 'login');
    return { options, challengeId };
  }

  async verifyLogin(challengeId: string | undefined, response: AuthenticationResponseJSON): Promise<string> {
    const ch = await this.takeChallenge(challengeId, 'login');
    const [pk] = await this.db.select().from(schema.passkeys).where(eq(schema.passkeys.id, response.id)).limit(1);
    if (!pk) throw new UnauthorizedException({ code: 'unauthorized', message: 'Unknown passkey' });
    const v = await verifyAuthenticationResponse({
      response, expectedChallenge: ch.challenge, expectedOrigin: this.cfg.WEB_ORIGIN, expectedRPID: this.cfg.RP_ID,
      credential: { id: pk.id, publicKey: new Uint8Array(pk.publicKey), counter: pk.counter, transports: pk.transports as AuthenticatorTransport[] },
    });
    if (!v.verified) throw new UnauthorizedException({ code: 'unauthorized', message: 'Passkey could not be verified' });
    await this.db.update(schema.passkeys).set({ counter: v.authenticationInfo.newCounter, lastUsedAt: new Date() }).where(eq(schema.passkeys.id, pk.id));
    const [barred] = await this.db.select({ id: schema.users.id }).from(schema.users).where(and(eq(schema.users.id, pk.userId), isStopped));
    if (barred) throw stopped();
    return pk.userId;
  }

  async invites() {
    const rows = await this.db.select({ id: schema.authChallenges.id, expiresAt: schema.authChallenges.expiresAt }).from(schema.authChallenges).where(liveInvite()).orderBy(schema.authChallenges.expiresAt);
    return rows.map((r) => ({ ...r, expiresAt: r.expiresAt.toISOString() }));
  }

  /** The key itself is in this answer only; the database keeps its hash. */
  async invite(userId: string) {
    const letters = newLetters();
    const [row] = await this.db.insert(schema.authChallenges).values({ challenge: hash(letters), kind: 'invite', userId, expiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000) })
      .returning({ id: schema.authChallenges.id, expiresAt: schema.authChallenges.expiresAt });
    return { id: row!.id, expiresAt: row!.expiresAt.toISOString(), key: dashed(letters) };
  }

  async withdraw(id: string) {
    await this.db.delete(schema.authChallenges).where(and(liveInvite(), eq(schema.authChallenges.id, id)));
  }

  /** Lets this person back in without a passkey, once. A new key replaces the old one; the database keeps only its hash. */
  async makeRecoveryKey(userId: string) {
    const letters = newLetters();
    await this.db.transaction(async (tx) => {
      await tx.delete(schema.authChallenges).where(and(eq(schema.authChallenges.kind, 'recover'), eq(schema.authChallenges.userId, userId)));
      await tx.insert(schema.authChallenges).values({ challenge: hash(letters), kind: 'recover', userId, expiresAt: NEVER });
    });
    return { key: dashed(letters) };
  }

  async hasRecoveryKey(userId: string): Promise<boolean> {
    return (await this.db.$count(schema.authChallenges, and(eq(schema.authChallenges.kind, 'recover'), eq(schema.authChallenges.userId, userId)))) > 0;
  }

  /** A stopped account keeps its data; it just can't be opened. */
  async setStopped(userId: string, stop: boolean) {
    await this.db.transaction(async (tx) => {
      await tx.delete(schema.authChallenges).where(and(eq(schema.authChallenges.kind, 'stopped'), eq(schema.authChallenges.userId, userId)));
      if (!stop) return;
      await tx.insert(schema.authChallenges).values({ challenge: '', kind: 'stopped', userId, expiresAt: NEVER });
      await tx.delete(schema.sessions).where(eq(schema.sessions.userId, userId));
    });
  }

  private async recovering(db: Pick<Db, 'select'>, key: string) {
    const [user] = await db.select({ id: schema.users.id, displayName: schema.users.displayName, isStopped }).from(schema.authChallenges)
      .innerJoin(schema.users, eq(schema.users.id, schema.authChallenges.userId)).where(recovery(key));
    if (user?.isStopped) throw stopped();
    return user;
  }

  private async saveChallenge(challenge: string, kind: 'register' | 'login', userId?: string): Promise<string> {
    const [row] = await this.db.insert(schema.authChallenges).values({ challenge, kind, userId, expiresAt: new Date(Date.now() + CHALLENGE_TTL_MS) }).returning({ id: schema.authChallenges.id });
    return row!.id;
  }

  // A challenge can be used once, and only before it expires.
  private async takeChallenge(id: string | undefined, kind: 'register' | 'login') {
    if (!id) throw new UnauthorizedException({ code: 'unauthorized', message: 'Start again: the sign-in request expired' });
    const [row] = await this.db.delete(schema.authChallenges)
      .where(and(eq(schema.authChallenges.id, id), eq(schema.authChallenges.kind, kind), gt(schema.authChallenges.expiresAt, new Date())))
      .returning();
    if (!row) throw new UnauthorizedException({ code: 'unauthorized', message: 'Start again: the sign-in request expired' });
    return row;
  }
}
