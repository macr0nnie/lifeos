import { ForbiddenException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
  type AuthenticationResponseJSON, type AuthenticatorTransport, type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { and, count, eq, gt } from 'drizzle-orm';
import { schema, type Db } from '@lifeos/db';
import { CONFIG, DB, type Config } from '../config';

const CHALLENGE_TTL_MS = 5 * 60_000;

@Injectable()
export class AuthService {
  constructor(@Inject(DB) private readonly db: Db, @Inject(CONFIG) private readonly cfg: Config) {}

  async hasPasskey(): Promise<boolean> {
    const [r] = await this.db.select({ n: count() }).from(schema.passkeys);
    return (r?.n ?? 0) > 0;
  }

  // Registration is open only while there is no passkey, or to add one while signed in. Nothing in the app removes the last
  // passkey: the owner does that on the server after moving to a new address, where the old one can't work.
  async registrationOptions(currentUserId: string | undefined, displayName: string) {
    if (!currentUserId && (await this.hasPasskey())) throw new ForbiddenException({ code: 'forbidden', message: 'LifeOS already has an owner. Sign in to add a passkey.' });
    const existing = currentUserId ? await this.db.select().from(schema.passkeys).where(eq(schema.passkeys.userId, currentUserId)) : [];
    const options = await generateRegistrationOptions({
      rpName: this.cfg.RP_NAME, rpID: this.cfg.RP_ID, userName: displayName, userDisplayName: displayName, attestationType: 'none',
      excludeCredentials: existing.map((p) => ({ id: p.id, transports: p.transports })),
      authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
    });
    const challengeId = await this.saveChallenge(options.challenge, 'register', currentUserId);
    return { options, challengeId };
  }

  async verifyRegistration(challengeId: string | undefined, currentUserId: string | undefined, displayName: string, response: RegistrationResponseJSON, passkeyName: string) {
    const ch = await this.takeChallenge(challengeId, 'register');
    if (!currentUserId && (await this.hasPasskey())) throw new ForbiddenException({ code: 'forbidden', message: 'LifeOS already has an owner.' });
    const v = await verifyRegistrationResponse({ response, expectedChallenge: ch.challenge, expectedOrigin: this.cfg.WEB_ORIGIN, expectedRPID: this.cfg.RP_ID });
    if (!v.verified) throw new UnauthorizedException({ code: 'unauthorized', message: 'Passkey could not be verified' });
    const { credential, credentialDeviceType, credentialBackedUp } = v.registrationInfo;
    return this.db.transaction(async (tx) => {
      const [owner] = currentUserId ? [] : await tx.select({ id: schema.users.id }).from(schema.users).orderBy(schema.users.createdAt).limit(1);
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
