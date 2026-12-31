import { ConflictException, ForbiddenException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
  type AuthenticationResponseJSON, type AuthenticatorTransport, type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { and, eq, gt, inArray, ne, sql } from 'drizzle-orm';
import { schema, type Db } from '@lifeos/db';
import { INVITE_DAYS, NEW_ACCOUNT, RESET_HOURS } from '@lifeos/shared';
import { CONFIG, DB, type Config } from '../config';
import type { Tx } from '../common/sync';
import { passwordMatches, sealPassword } from './password';
import { SessionService, isStopped } from './session.service';

const NEVER = new Date('9999-12-31');
const CHALLENGE_TTL_MS = 5 * 60_000;
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32, without I, O, 0 and 1, which look alike
const hash = (key: string) => createHash('sha256').update(key).digest('hex');
const newLetters = () => [...randomBytes(20)].map((b) => LETTERS[b % 32]).join('');
const dashed = (letters: string) => letters.match(/.{5}/g)!.join('-');
const liveInvite = () => and(eq(schema.authChallenges.kind, 'invite'), gt(schema.authChallenges.expiresAt, new Date()));
/** The person's own recovery key, or a reset link from the owner. */
const recovery = (key: string) => and(inArray(schema.authChallenges.kind, ['recover', 'reset']), gt(schema.authChallenges.expiresAt, new Date()), eq(schema.authChallenges.challenge, hash(key)));
const noRecovery = () => new ForbiddenException({ code: 'forbidden', message: 'That key is not right, was already used or is too old.' });
const stopped = () => new ForbiddenException({ code: 'forbidden', message: 'This account is stopped. Ask the person who runs this LifeOS.' });
const closed = (key?: string) => new ForbiddenException({ code: 'forbidden', message: key ? 'That key was already used, withdrawn or has expired. Ask for a new one.' : 'You need a key to join this LifeOS.' });

@Injectable()
export class AuthService {
  constructor(@Inject(DB) private readonly db: Db, @Inject(CONFIG) private readonly cfg: Config, private readonly sessions: SessionService) {}

  async hasSignIn(db: Pick<Db, '$count'> = this.db): Promise<boolean> {
    return (await db.$count(schema.passkeys)) + (await db.$count(schema.passwordCredentials)) + (await db.$count(schema.googleIdentities)) > 0;
  }

  /** With a setup key, a copy nobody owns yet doesn't say so to visitors. */
  async hasOwner() { return !!this.cfg.SETUP_KEY || this.hasSignIn(); }

  private checkSetupKey(key?: string) {
    if (this.cfg.SETUP_KEY && key !== this.cfg.SETUP_KEY) throw closed(key);
  }

  // Registration is open only while nobody can sign in (with SETUP_KEY, if one is set), to add a passkey while signed in, with an invite key, or with a recovery key. Nothing in the app
  // removes the last passkey: the owner does that on the server after moving to a new address, where the old one can't work.
  async registrationOptions(currentUserId: string | undefined, displayName: string, key?: string, recover = false) {
    if (!currentUserId && recover) {
      const user = key ? await this.recovering(this.db, key) : undefined;
      if (!user) throw noRecovery();
      displayName = user.displayName;
    } else if (!currentUserId && (await this.hasSignIn())) {
      const [invite] = key ? await this.db.select({ id: schema.authChallenges.id }).from(schema.authChallenges).where(and(liveInvite(), eq(schema.authChallenges.challenge, hash(key)))) : [];
      if (!invite) throw closed(key);
    } else if (!currentUserId) {
      this.checkSetupKey(key);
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
    const v = await verifyRegistrationResponse({ response, expectedChallenge: ch.challenge, expectedOrigin: this.cfg.WEB_ORIGIN, expectedRPID: this.cfg.RP_ID });
    if (!v.verified) throw new UnauthorizedException({ code: 'unauthorized', message: 'Passkey could not be verified' });
    const { credential, credentialDeviceType, credentialBackedUp } = v.registrationInfo;
    return this.db.transaction(async (tx) => {
      const userId = currentUserId ?? (await this.newcomer(tx, displayName, key, recover));
      await tx.insert(schema.passkeys).values({
        id: credential.id, userId, publicKey: Buffer.from(credential.publicKey), counter: credential.counter,
        transports: credential.transports ?? [], deviceType: credentialDeviceType, backedUp: credentialBackedUp, name: passkeyName,
      });
      return userId;
    });
  }

  /** The account that someone who isn't signed in gets a new passkey or password for. */
  private async newcomer(tx: Tx, displayName: string, key?: string, recover = false, hashedKey?: string): Promise<string> {
    // The first account's credential must exist before another request can check whether this copy is unclaimed.
    await tx.execute(sql`select pg_advisory_xact_lock(1790605279, 1)`);
    if (recover) {
      const user = key ? await this.recovering(tx, key) : undefined;
      if (!user || !(await tx.delete(schema.authChallenges).where(recovery(key!)).returning()).length) throw noRecovery();
      // The lost device or password may be in someone else's hands, so every old way in stops working.
      await tx.delete(schema.authChallenges).where(and(eq(schema.authChallenges.kind, 'reset'), eq(schema.authChallenges.userId, user.id)));
      await tx.delete(schema.passkeys).where(eq(schema.passkeys.userId, user.id));
      await tx.delete(schema.passwordCredentials).where(eq(schema.passwordCredentials.userId, user.id));
      await tx.delete(schema.googleIdentities).where(eq(schema.googleIdentities.userId, user.id));
      await tx.delete(schema.googleLoginFlows).where(eq(schema.googleLoginFlows.userId, user.id));
      await tx.delete(schema.sessions).where(eq(schema.sessions.userId, user.id));
      return user.id;
    }
    if (await this.hasSignIn(tx)) {
      // Deleting the key is what uses it up, so two people can't join with the same one.
      if (!(hashedKey || key) || !(await tx.delete(schema.authChallenges).where(and(liveInvite(), eq(schema.authChallenges.challenge, hashedKey ?? hash(key!)))).returning()).length) throw closed(key);
    } else {
      if (hashedKey) { if (!this.cfg.SETUP_KEY || hashedKey !== hash(this.cfg.SETUP_KEY)) throw closed('key'); } else this.checkSetupKey(key);
      const [owner] = await tx.select({ id: schema.users.id }).from(schema.users).orderBy(schema.users.createdAt).limit(1);
      if (owner) return owner.id;
    }
    const [user] = await tx.insert(schema.users).values({ displayName }).returning({ id: schema.users.id });
    await tx.insert(schema.userPreferences).values({ userId: user!.id, app: NEW_ACCOUNT });
    return user!.id;
  }

  /** Google subject is the identity, never email. Newcomer and link run under the same account-creation lock. */
  async acceptGoogle(identity:{subject:string;displayName:string},mode:'login'|'join'|'link',inviteHash:string|null,userId:string|null,sessionHash:string|null,userAgent?:string) {
    return this.db.transaction(async tx=>{
      await tx.execute(sql`select pg_advisory_xact_lock(1790605279, 1)`);
      const [existing]=await tx.select().from(schema.googleIdentities).where(eq(schema.googleIdentities.subject,identity.subject));
      if(mode==='login'){
        if(!existing) throw closed();
        const [barred]=await tx.select({id:schema.users.id}).from(schema.users).where(and(eq(schema.users.id,existing.userId),isStopped));
        if(barred) throw stopped();
        return this.sessions.issue(tx,existing.userId,userAgent);
      }
      if(existing) throw closed();
      let id:string;
      if(mode==='link'){
        if(!userId||!sessionHash) throw closed();
        const [valid]=await tx.select({id:schema.users.id}).from(schema.sessions).innerJoin(schema.users,eq(schema.sessions.userId,schema.users.id)).where(and(eq(schema.sessions.tokenHash,sessionHash),eq(schema.sessions.userId,userId),gt(schema.sessions.expiresAt,new Date()),sql`not ${isStopped}`));
        if(!valid || await tx.$count(schema.googleIdentities,eq(schema.googleIdentities.userId,userId))) throw closed();
        id=userId;
      }else{
        if(!inviteHash) throw closed();
        id=await this.newcomer(tx,identity.displayName,undefined,false,inviteHash);
      }
      await tx.insert(schema.googleIdentities).values({subject:identity.subject,userId:id});
      return mode==='link'?null:this.sessions.issue(tx,id,userAgent);
    });
  }

  async registerPassword(displayName: string, username: string, password: string, key?: string, recover?: boolean): Promise<string> {
    const sealed = await sealPassword(password);
    return this.db.transaction(async (tx) => {
      const userId = await this.newcomer(tx, displayName, key, recover);
      await this.savePassword(tx, userId, username, sealed);
      return userId;
    });
  }

  async setPassword(userId: string, username: string, password: string) {
    await this.savePassword(this.db, userId, username, await sealPassword(password));
  }

  private async savePassword(db: Pick<Db, 'insert' | 'select'>, userId: string, username: string, sealed: { salt: Buffer; digest: Buffer }) {
    const taken = new ConflictException({ code: 'conflict', message: 'That username is taken' });
    const [other] = await db.select({ id: schema.passwordCredentials.userId }).from(schema.passwordCredentials)
      .where(and(eq(schema.passwordCredentials.username, username), ne(schema.passwordCredentials.userId, userId)));
    if (other) throw taken;
    await db.insert(schema.passwordCredentials).values({ userId, username, ...sealed })
      .onConflictDoUpdate({ target: schema.passwordCredentials.userId, set: { username, ...sealed, updatedAt: new Date() } });
  }

  async passwordLogin(username: string, password: string): Promise<string> {
    const [row] = await this.db.select().from(schema.passwordCredentials).where(eq(schema.passwordCredentials.username, username));
    if (!(await passwordMatches(password, row))) throw new UnauthorizedException({ code: 'unauthorized', message: 'Wrong username or password' });
    return this.open(row!.userId);
  }

  async isPasswordOf(userId: string, password: string): Promise<boolean> {
    const [row] = await this.db.select().from(schema.passwordCredentials).where(eq(schema.passwordCredentials.userId, userId));
    return passwordMatches(password, row);
  }

  private async open(userId: string): Promise<string> {
    const [barred] = await this.db.select({ id: schema.users.id }).from(schema.users).where(and(eq(schema.users.id, userId), isStopped));
    if (barred) throw stopped();
    return userId;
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
    return this.open(pk.userId);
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

  /** For someone who lost their password and recovery key. They are told that the owner made one. */
  async makeResetKey(userId: string) {
    const letters = newLetters();
    await this.db.transaction(async (tx) => {
      await tx.delete(schema.authChallenges).where(and(inArray(schema.authChallenges.kind, ['reset', 'told']), eq(schema.authChallenges.userId, userId)));
      await tx.insert(schema.authChallenges).values([
        { challenge: hash(letters), kind: 'reset', userId, expiresAt: new Date(Date.now() + RESET_HOURS * 3_600_000) },
        { challenge: new Date().toISOString(), kind: 'told', userId, expiresAt: NEVER },
      ]);
    });
    return { key: dashed(letters) };
  }

  async resetMadeAt(userId: string): Promise<string | null> {
    const [row] = await this.db.select({ at: schema.authChallenges.challenge }).from(schema.authChallenges).where(and(eq(schema.authChallenges.kind, 'told'), eq(schema.authChallenges.userId, userId)));
    return row?.at ?? null;
  }

  async resetSeen(userId: string) {
    await this.db.delete(schema.authChallenges).where(and(eq(schema.authChallenges.kind, 'told'), eq(schema.authChallenges.userId, userId)));
  }

  async hasRecoveryKey(userId: string): Promise<boolean> {
    return (await this.db.$count(schema.authChallenges, and(eq(schema.authChallenges.kind, 'recover'), eq(schema.authChallenges.userId, userId)))) > 0;
  }

  /** A stopped account keeps its data; it just can't be opened. */
  async setStopped(userId: string, stop: boolean) {
    await this.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(1790605279, 1)`);
      await tx.delete(schema.authChallenges).where(and(eq(schema.authChallenges.kind, 'stopped'), eq(schema.authChallenges.userId, userId)));
      if (!stop) return;
      await tx.insert(schema.authChallenges).values({ challenge: '', kind: 'stopped', userId, expiresAt: NEVER });
      await tx.delete(schema.sessions).where(eq(schema.sessions.userId, userId));
      await tx.delete(schema.googleLoginFlows).where(eq(schema.googleLoginFlows.userId, userId));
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
