import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { SignInProvider, SignInStart } from '@lifeos/shared';
import { CONFIG, type Config } from '../config';
import { ConnectionsService, GOOGLE_SCOPES } from './connections.service';

const STEAM = 'https://steamcommunity.com/openid/login';
const OPENID = 'http://specs.openid.net/auth/2.0';
const STATE_MINUTES = 30;
interface Pending { userId: string; provider: SignInProvider; makingApp: boolean; expires: number }
type Query = Record<string, string>;

export class SignInExpired extends Error {}

// "Sign in with…": sends the browser to the service and handles its return. The one-time state ties the return to the user who started it.
@Injectable()
export class SignInService {
  // shortcut: kept in memory, so restarting LifeOS halfway through a sign-in means pressing the button again; store it if the API ever runs as several processes.
  private readonly pending = new Map<string, Pending>();

  constructor(@Inject(CONFIG) private readonly cfg: Config, private readonly connections: ConnectionsService) {}

  private callback(provider: SignInProvider) { return `${this.cfg.WEB_ORIGIN}/api/v1/connections/${provider}/callback`; }

  private newState(userId: string, provider: SignInProvider, makingApp = false) {
    for (const [k, p] of this.pending) if (p.expires < Date.now()) this.pending.delete(k);
    const state = randomBytes(24).toString('base64url');
    this.pending.set(state, { userId, provider, makingApp, expires: Date.now() + STATE_MINUTES * 60_000 });
    return state;
  }

  async start(userId: string, provider: SignInProvider): Promise<SignInStart> {
    const row = await this.connections.find(userId, provider);
    const callback = this.callback(provider);
    if (!row) {
      if (provider !== 'github') throw new BadRequestException({ code: 'bad_request', message: 'Do the one-time setup first' });
      // GitHub makes an app that belongs to you and can only read repository details, then hands LifeOS its id and secret.
      const manifest = {
        name: `LifeOS ${randomBytes(4).toString('hex')}`, url: this.cfg.WEB_ORIGIN, redirect_url: callback, callback_urls: [callback],
        public: false, request_oauth_on_install: true, default_permissions: { metadata: 'read' },
      };
      return { url: `https://github.com/settings/apps/new?state=${this.newState(userId, provider, true)}`, manifest: JSON.stringify(manifest) };
    }
    const state = this.newState(userId, provider);
    if (provider === 'steam') {
      const id = `${OPENID}/identifier_select`;
      return { url: `${STEAM}?${new URLSearchParams({ 'openid.ns': OPENID, 'openid.mode': 'checkid_setup', 'openid.return_to': `${callback}?state=${state}`, 'openid.realm': this.cfg.WEB_ORIGIN, 'openid.identity': id, 'openid.claimed_id': id })}` };
    }
    const query = { client_id: this.connections.secretOf(row).clientId!, redirect_uri: callback, state };
    if (provider === 'github') return { url: `https://github.com/login/oauth/authorize?${new URLSearchParams(query)}` };
    // Offline access and a fresh consent are what make Google send a refresh token.
    return { url: `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({ ...query, response_type: 'code', scope: Object.values(GOOGLE_SCOPES).join(' '), access_type: 'offline', prompt: 'consent' })}` };
  }

  /** Finishes a sign-in. Returns the next page when the service has one more step, null when it is done. */
  async finish(userId: string, provider: SignInProvider, query: Query): Promise<string | null> {
    const pending = this.pending.get(query.state ?? '');
    if (!pending || pending.userId !== userId || pending.provider !== provider || pending.expires < Date.now()) throw new SignInExpired('That sign-in was not started here, or is too old');
    this.pending.delete(query.state!);
    if (pending.makingApp) return this.saveGithubApp(userId, query.code);

    const row = await this.connections.find(userId, provider);
    if (!row) throw new SignInExpired('Disconnected while signing in');
    const app = this.connections.secretOf(row);
    if (provider === 'steam') {
      await this.connections.signedIn(row, { ...app, steamId: await this.steamId(query, `${this.callback('steam')}?state=${query.state}`) }, ['read']);
      return null;
    }
    if (!query.code) throw new Error(`No access was given (${query.error ?? 'no code'})`);
    const { tokens, scopes } = await this.connections.exchange(provider, app, { grant_type: 'authorization_code', code: query.code, redirect_uri: this.callback(provider) });
    await this.connections.signedIn(row, { clientId: app.clientId!, clientSecret: app.clientSecret!, ...tokens }, scopes);
    return null;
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
