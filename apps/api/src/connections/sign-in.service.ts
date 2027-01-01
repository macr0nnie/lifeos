import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { schema, type Db } from '@lifeos/db';
import { GOOGLE_PROVIDERS, isGoogle, type ConnectionProvider, type SignInProvider, type SignInStart } from '@lifeos/shared';
import { DOC, DriveService, SHEET, linkPicked } from './drive';
import { CONFIG, DB, type Config } from '../config';
import { ConnectionsService, GOOGLE_SCOPES } from './connections.service';

const { connections: cn } = schema;
const STEAM = 'https://steamcommunity.com/openid/login';
const OPENID = 'http://specs.openid.net/auth/2.0';
const STATE_MINUTES = 30;
interface Pending { userId: string; provider: SignInProvider; makingApp: boolean; connectionId?: string; pick?: Pick; expires: number }
/** What the files chosen in Google's picker are for: links on a project, its notes, or the Notes page. */
type Pick = { projectId: string; into: 'links' | 'notes' } | { projectId: null; into: 'notes' };
type Query = Record<string, string>;

export class SignInExpired extends Error {}

// "Sign in with…": sends the browser to the service and handles its return. The one-time state ties the return to the user who started it.
@Injectable()
export class SignInService {
  // shortcut: kept in memory, so restarting LifeOS halfway through a sign-in means pressing the button again; store it if the API ever runs as several processes.
  private readonly pending = new Map<string, Pending>();

  constructor(@Inject(DB) private readonly db: Db, @Inject(CONFIG) private readonly cfg: Config, private readonly connections: ConnectionsService, private readonly drive: DriveService) {}

  // Every Google sign-in returns to the same address, so your Google client needs only one.
  private callback(provider: SignInProvider) { return `${this.cfg.WEB_ORIGIN}/api/v1/connections/${isGoogle(provider) ? 'google' : provider}/callback`; }

  private newState(userId: string, provider: SignInProvider, extra: Partial<Pending> = {}) {
    for (const [k, p] of this.pending) if (p.expires < Date.now()) this.pending.delete(k);
    const state = randomBytes(24).toString('base64url');
    this.pending.set(state, { userId, provider, makingApp: false, expires: Date.now() + STATE_MINUTES * 60_000, ...extra });
    return state;
  }

  /** With `pick`, Google also shows your files, and the ones you choose are added to that project. */
  async start(userId: string, provider: SignInProvider, pick?: Pick): Promise<SignInStart> {
    this.connections.ensureProviderEnabled(provider);
    const row = (await this.connections.find(userId, provider)) ?? (isGoogle(provider) ? await this.borrowGoogleClient(userId, provider) : null);
    const callback = this.callback(provider);
    if (!row) {
      if (provider !== 'github') throw new BadRequestException({ code: 'bad_request', message: this.cfg.MANAGED_CONNECTIONS === 'on' && isGoogle(provider) ? 'The LifeOS administrator needs to configure Google first.' : 'Do the one-time setup first' });
      // GitHub makes an app that belongs to you and can work with issues and read branches, pull requests and checks in the repos you choose, then hands LifeOS its id and secret.
      const manifest = {
        name: `LifeOS ${randomBytes(4).toString('hex')}`, url: this.cfg.WEB_ORIGIN, redirect_url: callback, callback_urls: [callback],
        public: false, request_oauth_on_install: true, default_permissions: { metadata: 'read', issues: 'write', pull_requests: 'read', contents: 'read', checks: 'read' },
      };
      return { url: `https://github.com/settings/apps/new?state=${this.newState(userId, provider, { makingApp: true })}`, manifest: JSON.stringify(manifest) };
    }
    const state = this.newState(userId, provider, { pick, connectionId: row.id });
    if (provider === 'steam') {
      const id = `${OPENID}/identifier_select`;
      return { url: `${STEAM}?${new URLSearchParams({ 'openid.ns': OPENID, 'openid.mode': 'checkid_setup', 'openid.return_to': `${callback}?state=${state}`, 'openid.realm': this.cfg.WEB_ORIGIN, 'openid.identity': id, 'openid.claimed_id': id })}` };
    }
    const query = { client_id: this.connections.secretOf(row).clientId!, redirect_uri: callback, state };
    if (provider === 'github') return { url: `https://github.com/login/oauth/authorize?${new URLSearchParams(query)}` };
    // Offline access and a fresh consent are what make Google send a refresh token.
    // Google asks which account each time, because each service can use another one.
    const picker: Record<string, string> = pick ? { prompt: 'consent', trigger_onepick: 'true', allow_multiple: 'true', mimetypes: pick.into === 'notes' ? `${DOC},${SHEET}` : SHEET } : {};
    return { url: `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({ ...query, response_type: 'code', scope: GOOGLE_SCOPES[provider], access_type: 'offline', prompt: 'select_account consent', ...picker })}` };
  }

  startedFor(state = '') { return this.pending.get(state)?.provider; }

  cancel(userId: string, provider: ConnectionProvider) {
    for (const [state, pending] of this.pending) {
      if (pending.userId === userId && pending.provider === provider) this.pending.delete(state);
    }
  }

  /** Finishes a sign-in. Returns the next page when the service has one more step, null when it is done. */
  async finish(userId: string, returned: SignInProvider, query: Query): Promise<string | null> {
    const pending = this.pending.get(query.state ?? '');
    if (!pending || pending.userId !== userId || this.callback(pending.provider) !== this.callback(returned) || pending.expires < Date.now()) throw new SignInExpired('That sign-in was not started here, or is too old');
    this.pending.delete(query.state!);
    const { provider, pick } = pending;
    this.connections.ensureProviderEnabled(provider);
    const project = pick && (pick.projectId === null ? `${this.cfg.WEB_ORIGIN}/notes?place=drive` : `${this.cfg.WEB_ORIGIN}/projects?${new URLSearchParams({ open: pick.projectId, tab: pick.into === 'notes' ? 'notes' : 'files' })}`);
    if (project && query.error === 'access_denied') return project; // closed the picker
    if (pending.makingApp) return this.saveGithubApp(userId, query.code);

    const row = await this.connections.find(userId, provider);
    if (!row || (pending.connectionId && row.id !== pending.connectionId)) throw new SignInExpired('Disconnected while signing in');
    const app = this.connections.secretOf(row);
    if (provider === 'steam') {
      await this.connections.signedIn(row, { ...app, steamId: await this.steamId(query, `${this.callback('steam')}?state=${query.state}`) }, ['read']);
      return null;
    }
    if (!query.code) throw new Error(`No access was given (${query.error ?? 'no code'})`);
    const { tokens, scopes } = await this.connections.exchange(provider, app, { grant_type: 'authorization_code', code: query.code, redirect_uri: this.callback(provider) });
    const signedIn = await this.connections.signedIn(row, { clientId: app.clientId!, clientSecret: app.clientSecret!, ...tokens }, scopes);
    if (project) {
      const ids = (query.picked_file_ids ?? '').split(',').filter(Boolean);
      if (pick.into === 'notes') await this.drive.addShortcuts(signedIn, pick.projectId, ids);
      else await linkPicked(this.db, this.connections, signedIn, pick.projectId, ids);
      return project;
    }
    return provider === 'googlehealth' ? `${this.cfg.WEB_ORIGIN}/health` : null;
  }

  // The one-time Google setup is the same for all of them, so doing it for one is enough. Other people use the owner's: it only says which app is
  // asking. What they sign in to, and the access Google gives for it, stays in their own row.
  private async borrowGoogleClient(userId: string, provider: SignInProvider) {
    const row = await this.googleClient(userId);
    if (!row) return null;
    const { clientId, clientSecret } = this.connections.secretOf(row);
    return this.connections.setUp(userId, provider, { clientId: clientId!, clientSecret: clientSecret! });
  }

  async googleClient(userId: string) {
    const google = (id: string) => and(eq(cn.userId, id), inArray(cn.provider, [...GOOGLE_PROVIDERS]));
    const [own] = await this.db.select().from(cn).where(google(userId)).limit(1);
    if (own) return own;
    const [owner] = await this.db.select({ id: schema.users.id }).from(schema.users).orderBy(schema.users.createdAt).limit(1);
    const [theirs] = owner ? await this.db.select().from(cn).where(google(owner.id)).limit(1) : [];
    return theirs ?? null;
  }

  private async saveGithubApp(userId: string, code = '') {
    const res = await this.connections.fetcher(`https://api.github.com/app-manifests/${encodeURIComponent(code)}/conversions`, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8_000), headers: { accept: 'application/vnd.github+json' },
    });
    if (!res.ok) throw new Error(`GitHub answered ${res.status} when making the app`);
    const app = await res.json() as { client_id: string; client_secret: string; slug: string };
    const install = `https://github.com/apps/${encodeURIComponent(app.slug)}/installations/new`;
    await this.connections.setUp(userId, 'github', { clientId: app.client_id, clientSecret: app.client_secret }, install);
    return `${install}?state=${this.newState(userId, 'github')}`;
  }

  // OpenID 2.0: Steam must confirm it signed this answer, for this sign-in, and that the id is among the signed fields.
  private async steamId(query: Query, returnTo: string) {
    const answer = Object.fromEntries(Object.entries(query).filter(([k]) => k.startsWith('openid.')));
    const signed = (answer['openid.signed'] ?? '').split(',');
    const id = answer['openid.claimed_id']?.match(/^https:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/)?.[1];
    if (!id || answer['openid.mode'] !== 'id_res' || answer['openid.op_endpoint'] !== STEAM || answer['openid.return_to'] !== returnTo
      || !['claimed_id', 'return_to', 'op_endpoint', 'response_nonce'].every((f) => signed.includes(f))) throw new Error('Steam did not confirm the sign-in');
    const res = await this.connections.fetcher(STEAM, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8_000), body: new URLSearchParams({ ...answer, 'openid.mode': 'check_authentication' }) });
    if (!res.ok || !/^is_valid:true$/m.test(await res.text())) throw new Error('Steam did not confirm the sign-in');
    return id;
  }
}
