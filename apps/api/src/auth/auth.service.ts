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

const CHALLENGE_TTL_MS = 5 * 60_000;
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32, without I, O, 0 and 1, which look alike
const hash = (key: string) => createHash('sha256').update(key).digest('hex');
const liveInvite = () => and(eq(schema.authChallenges.kind, 'invite'), gt(schema.authChallenges.expiresAt, new Date()));
const closed = (key?: string) => new ForbiddenException({ code: 'forbidden', message: key ? 'That key was already used, withdrawn or has expired. Ask for a new one.' : 'You need a key to join this LifeOS.' });

@Injectable()
export class AuthService {
  constructor(@Inject(DB) private readonly db: Db, @Inject(CONFIG) private readonly cfg: Config) {}

  async hasPasskey(): Promise<boolean> {
    const [r] = await this.db.select({ n: count() }).from(schema.passkeys);
    return (r?.n ?? 0) > 0;
  }

  // Registration is open only while there is no passkey, to add one while signed in, or with an invite key. Nothing in the app removes the last
  // passkey: the owner does that on the server after moving to a new address, where the old one can't work.
  async registrationOptions(currentUserId: string | undefined, displayName: string, key?: string) {
    if (!currentUserId && (await this.hasPasskey())) {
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

  async verifyRegistration(challengeId: string | undefined, currentUserId: string | undefined, displayName: string, response: RegistrationResponseJSON, passkeyName: string, key?: string) {
    const ch = await this.takeChallenge(challengeId, 'register');
    const joining = !currentUserId && (await this.hasPasskey());
    const v = await verifyRegistrationResponse({ response, expectedChallenge: ch.challenge, expectedOrigin: this.cfg.WEB_ORIGIN, expectedRPID: this.cfg.RP_ID });
    if (!v.verified) throw new UnauthorizedException({ code: 'unauthorized', message: 'Passkey could not be verified' });
    const { credential, credentialDeviceType, credentialBackedUp } = v.registrationInfo;
    return this.db.transaction(async (tx) => {
      // Deleting the key is what uses it up, so two people can't join with the same one.
      if (joining && !(key && (await tx.delete(schema.authChallenges).where(and(liveInvite(), eq(schema.authChallenges.challenge, hash(key)))).returning()).length)) throw closed(key);
      const [owner] = currentUserId || joining ? [] : await tx.select({ id: schema.users.id }).from(schema.users).orderBy(schema.users.createdAt).limit(1);
      const userId = currentUserId ?? owner?.id ?? (await tx.insert(schema.users).values({ displayName }).returning({ id: schema.users.id }))[0]!.id;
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
    return pk.userId;
  }

  async invites() {
    const rows = await this.db.select({ id: schema.authChallenges.id, expiresAt: schema.authChallenges.expiresAt }).from(schema.authChallenges).where(liveInvite()).orderBy(schema.authChallenges.expiresAt);
    return rows.map((r) => ({ ...r, expiresAt: r.expiresAt.toISOString() }));
  }

  /** The key itself is in this answer only; the database keeps its hash. */
  async invite(userId: string) {
    const letters = [...randomBytes(20)].map((b) => LETTERS[b % 32]).join('');
    const [row] = await this.db.insert(schema.authChallenges).values({ challenge: hash(letters), kind: 'invite', userId, expiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000) })
      .returning({ id: schema.authChallenges.id, expiresAt: schema.authChallenges.expiresAt });
    return { id: row!.id, expiresAt: row!.expiresAt.toISOString(), key: letters.match(/.{5}/g)!.join('-') };
  }

  async withdraw(id: string) {
    await this.db.delete(schema.authChallenges).where(and(liveInvite(), eq(schema.authChallenges.id, id)));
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
