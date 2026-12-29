import { ConflictException, ForbiddenException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
  type AuthenticationResponseJSON, type AuthenticatorTransport, type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { and, eq, gt, ne } from 'drizzle-orm';
import { schema, type Db } from '@lifeos/db';
import { CONFIG, DB, type Config } from '../config';
import { passwordMatches, sealPassword } from './password';

const CHALLENGE_TTL_MS = 5 * 60_000;

@Injectable()
export class AuthService {
  constructor(@Inject(DB) private readonly db: Db, @Inject(CONFIG) private readonly cfg: Config) {}

  async hasSignIn(): Promise<boolean> {
    return (await this.db.$count(schema.passkeys)) + (await this.db.$count(schema.passwordCredentials)) > 0;
  }

  // Registration is open only while nobody can sign in, or to add one while signed in. Nothing in the app removes the last
  // passkey: the owner does that on the server after moving to a new address, where the old one can't work.
  async registrationOptions(currentUserId: string | undefined, displayName: string) {
    if (!currentUserId && (await this.hasSignIn())) throw new ForbiddenException({ code: 'forbidden', message: 'LifeOS already has an owner. Sign in to add a passkey.' });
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
    if (!currentUserId && (await this.hasSignIn())) throw new ForbiddenException({ code: 'forbidden', message: 'LifeOS already has an owner.' });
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

  async setPassword(userId: string, username: string, password: string) {
    const [other] = await this.db.select({ id: schema.passwordCredentials.userId }).from(schema.passwordCredentials)
      .where(and(eq(schema.passwordCredentials.username, username), ne(schema.passwordCredentials.userId, userId)));
    if (other) throw new ConflictException({ code: 'conflict', message: 'That username is taken' });
    const sealed = await sealPassword(password);
    await this.db.insert(schema.passwordCredentials).values({ userId, username, ...sealed })
      .onConflictDoUpdate({ target: schema.passwordCredentials.userId, set: { username, ...sealed, updatedAt: new Date() } });
  }

  async passwordLogin(username: string, password: string): Promise<string> {
    const [row] = await this.db.select().from(schema.passwordCredentials).where(eq(schema.passwordCredentials.username, username));
    if (!(await passwordMatches(password, row))) throw new UnauthorizedException({ code: 'unauthorized', message: 'Wrong username or password' });
    return row!.userId;
  }

  async isPasswordOf(userId: string, password: string): Promise<boolean> {
    const [row] = await this.db.select().from(schema.passwordCredentials).where(eq(schema.passwordCredentials.userId, userId));
    return passwordMatches(password, row);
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
