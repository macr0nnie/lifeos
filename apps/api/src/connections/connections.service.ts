import { isDeepStrictEqual } from 'node:util';
import { BadRequestException, ForbiddenException, Inject, Injectable, Logger, NotFoundException, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { z } from 'zod';
import { and, eq, inArray, isNull, lte, ne, or } from 'drizzle-orm';
import { schema, type Db } from '@lifeos/db';
import { BookOrbitReading, courseraDeadlines, dekuGames, DekuReply, GoogleSetup, isSharedCatalog, SHARED_CATALOG_PROVIDERS, steamRecent, SteamGamesReply, type Connection, type ConnectionProvider, type CatalogAvailability, type SharedCatalogProvider, type CourseraDeadline, type SignInProvider } from '@lifeos/shared';
import { countChange } from '../common/changes';
import { CONFIG, DB, type Config } from '../config';
import { addDeadlines, tickHandedIn } from '../tasks/coursera';
import { TasksService } from '../tasks/tasks.service';
import { syncCalendar, syncPlaylist, type GoogleGet } from './google';
import { syncHealth } from './google-health';
import { openSecret, sealSecret } from './secret';

const { connections: cn } = schema;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const LONGEST_WAIT = 6 * HOUR;
// What you change during the day comes in sooner than the rest.
const OFTEN = new Set<string>(['google', 'googlehealth', 'youtube']);
/** When to sync again: at the service's own pace, twice as long after each failure in a row, but at least every 6 hours. */
export const nextSync = (provider: string, failures: number) =>
  new Date(Date.now() + Math.min((OFTEN.has(provider) ? 15 * MINUTE : HOUR) * 2 ** Math.max(failures - 1, 0), LONGEST_WAIT));
// Services whose data is kept here; the others are read when a page needs them.
const KEPT = new Set<string>([...OFTEN, 'bookorbit', 'steam', 'dekudeals', 'coursera']);
/** How long a click leaves a service alone after a sync, so many clicks can't run into its limits. */
const clickGap = (provider: string) => (OFTEN.has(provider) ? MINUTE : 5 * MINUTE);
type Row = typeof cn.$inferSelect;
export const publicConnection = (r: Row): Connection => ({ provider: r.provider, status: r.status, url: r.url, lastSyncAt: r.lastSyncAt?.toISOString() ?? null, lastError: r.lastError, playlistId: (r.data as { playlistId?: string } | null)?.playlistId ?? null });

/** What is sealed for a service you sign in to: your app there, then what the sign-in gave. */
export interface SignInSecret { clientId?: string; clientSecret?: string; apiKey?: string; steamId?: string; access?: string; refresh?: string; expiresAt?: number }
export const TOKEN_URL = { google: 'https://oauth2.googleapis.com/token', youtube: 'https://oauth2.googleapis.com/token', drive: 'https://oauth2.googleapis.com/token', googlehealth: 'https://oauth2.googleapis.com/token', github: 'https://github.com/login/oauth/access_token' };
// Drive reaches only files LifeOS made or you picked. Google's file picker refuses to share a sign-in with any other scope.
export const GOOGLE_SCOPES = {
  google: 'https://www.googleapis.com/auth/calendar.readonly', youtube: 'https://www.googleapis.com/auth/youtube.readonly', drive: 'https://www.googleapis.com/auth/drive.file',
  googlehealth: ['activity_and_fitness', 'sleep', 'health_metrics_and_measurements'].map((s) => `https://www.googleapis.com/auth/googlehealth.${s}.readonly`).join(' '),
};
const REFUSED: Record<string, string> = {
  TMDB: ' Use the long “API Read Access Token”.',
  'Google Calendar': ' Turn on the Google Calendar API in your Google project, or sign in again.',
  YouTube: ' Turn on the YouTube Data API v3 in your Google project, or sign in again.',
  'Google Drive': ' Turn on the Google Drive API in your Google project, or sign in again.',
  'Google Health': ' Turn on the Google Health API in your Google project, or sign in again.',
  'Google Docs': ' Turn on the Google Docs API in your Google project, or sign in again.',
  'Google Sheets': ' Turn on the Google Sheets API in your Google project, or sign in again.',
  GitHub: ' Sign in again.',
};

// Google's services every 15 minutes, the others every hour, plus "Sync now"; failures back off to 6 hours.
@Injectable()
export class ConnectionsService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Connections');
  private timer: NodeJS.Timeout | null = null;
  private readonly syncing = new Set<string>();
  private readonly refreshing = new Map<string, Promise<string>>();
  fetcher: typeof fetch = (...a) => fetch(...a); // tests swap in recorded responses

  constructor(@Inject(DB) private readonly db: Db, @Inject(CONFIG) private readonly cfg: Config, private readonly tasks: TasksService) {}

  onModuleInit() {
    if (this.cfg.CONNECTION_SYNC === 'on') this.timer = setInterval(() => void this.tick().catch((e) => this.log.error(e)), 5 * MINUTE);
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async tick() {
    const due = await this.db.select().from(cn).where(and(ne(cn.status, 'setup'), or(isNull(cn.nextSyncAt), lte(cn.nextSyncAt, new Date()))));
    for (const row of due) await this.syncQuietly(row);
  }

  /** You clicked in LifeOS: syncs what hasn't just synced. After a failure the usual wait stands. */
  async clicked(userId: string) {
    if (this.cfg.CONNECTION_SYNC === 'off') return;
    const rows = await this.db.select().from(cn).where(and(eq(cn.userId, userId), eq(cn.status, 'connected')));
    await Promise.all(rows.filter((r) => KEPT.has(r.provider) && Date.now() - (r.lastSyncAt?.getTime() ?? 0) >= clickGap(r.provider)).map((r) => this.syncQuietly(r)));
  }

  // Nobody waits for this one, so open pages are told only when it brought something new.
  private async syncQuietly(row: Row) {
    if (this.syncing.has(row.id) || this.disabledProviders().includes(row.provider)) return;
    this.syncing.add(row.id);
    try {
      if ((await this.run(row)).changed) countChange(row.userId);
    } catch (e) {
      this.log.warn(`sync failed: ${e}`);
    } finally {
      this.syncing.delete(row.id);
    }
  }

  disabledProviders(): ConnectionProvider[] {
    if (this.cfg.MANAGED_CONNECTIONS !== 'on') return [];
    return ['obsidian', 'bookorbit', ...(this.cfg.HOSTED_GOOGLE_HEALTH_VERIFIED === 'on' ? [] : ['googlehealth' as const])];
  }

  ensureProviderEnabled(provider: ConnectionProvider) {
    if (!this.disabledProviders().includes(provider)) return;
    throw new ForbiddenException({ code: 'forbidden', message: provider === 'googlehealth'
      ? 'Google Health is waiting for hosted-app verification. Manual and phone health tracking still work.'
      : 'Local-network integrations are not available on hosted LifeOS.' });
  }

  async catalogAvailability(isOwner: boolean, ownRows: Row[]): Promise<Record<SharedCatalogProvider, CatalogAvailability>> {
    // Do not return the owner's rows, only the availability of its application-level catalog keys.
    let ownerRows: Pick<Row, 'provider' | 'status'>[] = [];
    if (!isOwner) {
      const [owner] = await this.db.select({ id: schema.users.id }).from(schema.users).orderBy(schema.users.createdAt).limit(1);
      if (owner) ownerRows = await this.db.select({ provider: cn.provider, status: cn.status }).from(cn).where(and(eq(cn.userId, owner.id), inArray(cn.provider, [...SHARED_CATALOG_PROVIDERS])));
    }
    return Object.fromEntries(SHARED_CATALOG_PROVIDERS.map((provider) => {
      const row = ownRows.find((r) => r.provider === provider) ?? ownerRows.find((r) => r.provider === provider);
      const status: CatalogAvailability = !this.cfg.CONNECTIONS_KEY || !row || row.status === 'setup' ? 'unavailable' : row.status === 'connected' ? 'available' : 'error';
      return [provider, status];
    })) as Record<SharedCatalogProvider, CatalogAvailability>;
  }

  private key() {
    if (!this.cfg.CONNECTIONS_KEY) throw new BadRequestException({ code: 'bad_request', message: 'LifeOS could not make its encryption key. See “Connections” in the README.' });
    return this.cfg.CONNECTIONS_KEY;
  }

  async connect(userId: string, provider: Row['provider'], url: string | null, secret: string, data: Row['data'] = null) {
    this.ensureProviderEnabled(provider);
    const values = { url, secret: sealSecret(this.key(), secret), scopes: ['read'], status: 'connected' as const, lastError: null, failures: 0, nextSyncAt: null, data };
    const [row] = await this.db.insert(cn).values({ userId, provider, ...values }).onConflictDoUpdate({ target: [cn.userId, cn.provider], set: values }).returning();
    return this.sync(row!);
  }

  // Your app at the service, kept until the sign-in is finished. Nothing is synced yet.
  async setUp(userId: string, provider: SignInProvider, secret: SignInSecret, url: string | null = null) {
    this.ensureProviderEnabled(provider);
    const values = { url, secret: this.seal(secret), scopes: [], status: 'setup' as const, lastError: null, failures: 0, nextSyncAt: null };
    const [row] = await this.db.insert(cn).values({ userId, provider, ...values }).onConflictDoUpdate({ target: [cn.userId, cn.provider], set: values }).returning();
    return row!;
  }

  async signedIn(row: Row, secret: SignInSecret, scopes: string[]) {
    const [out] = await this.db.update(cn).set({ secret: this.seal(secret), scopes, status: 'connected', lastError: null, failures: 0 }).where(eq(cn.id, row.id)).returning();
    if (!out) throw new Error('It was disconnected while signing in');
    return this.sync(out);
  }

  private seal(secret: SignInSecret) { return sealSecret(this.key(), JSON.stringify(secret)); }
  secretOf(row: Row) { return JSON.parse(this.open(row)) as SignInSecret; }

  // Preserve app credentials only, never the administrator's personal access or refresh tokens.
  retainedGoogleSetup(row: Row): string | null {
    try {
      const setup = GoogleSetup.safeParse(this.secretOf(row));
      return setup.success ? this.seal(setup.data) : null;
    } catch {
      return null;
    }
  }

  // One refresh at a time: GitHub's refresh token works once, so a second one at the same moment would sign you out.
  accessToken(row: Row) {
    const running = this.refreshing.get(row.id) ?? this.freshToken(row).finally(() => this.refreshing.delete(row.id));
    this.refreshing.set(row.id, running);
    return running;
  }

  private async freshToken({ id }: Row) {
    const [row] = await this.db.select().from(cn).where(eq(cn.id, id));
    const secret = row && this.secretOf(row);
    if (!secret?.access) throw new Error('Sign in again.');
    if (!secret.expiresAt || secret.expiresAt > Date.now() + 60_000) return secret.access;
    if (!secret.refresh) throw new Error('The sign-in has expired. Sign in again.');
    const { tokens } = await this.exchange(row!.provider as keyof typeof TOKEN_URL, secret, { grant_type: 'refresh_token', refresh_token: secret.refresh });
    await this.db.update(cn).set({ secret: this.seal({ ...secret, ...tokens }) }).where(eq(cn.id, id));
    return tokens.access;
  }

  // Swaps a sign-in code or a refresh token for an access token. Google sends no new refresh token when refreshing.
  async exchange(provider: keyof typeof TOKEN_URL, app: SignInSecret, grant: Record<string, string>) {
    const name = provider === 'github' ? 'GitHub' : 'Google';
    const res = await this.fetcher(TOKEN_URL[provider], {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8_000), headers: { accept: 'application/json' },
      body: new URLSearchParams({ client_id: app.clientId!, client_secret: app.clientSecret!, ...grant }),
    }).catch(() => { throw new Error(`Could not reach ${name}`); });
    const r = await res.json().catch(() => ({})) as { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; error?: string };
    // GitHub answers 200 even when it refuses.
    if (!r.access_token) throw new Error(res.status >= 500 ? `${name} answered ${res.status}` : r.error === 'invalid_client' || r.error === 'incorrect_client_credentials' ? `${name} refused the client ID or secret.` : `${name} ended the sign-in. Sign in again.`);
    return {
      tokens: { access: r.access_token, ...(r.refresh_token ? { refresh: r.refresh_token } : {}), expiresAt: r.expires_in ? Date.now() + r.expires_in * 1000 : undefined },
      scopes: r.scope?.split(/[ ,]+/).filter(Boolean) ?? [],
    };
  }

  async find(userId: string, provider: Row['provider']) {
    if (this.disabledProviders().includes(provider)) return null;
    const [row] = await this.db.select().from(cn).where(and(eq(cn.userId, userId), eq(cn.provider, provider)));
    return row ?? null;
  }

  /** Someone's own connection, or else the one the owner set up. */
  async findOrOwners(userId: string, provider: Row['provider']) {
    const own = await this.find(userId, provider);
    // Only public catalogs may borrow application credentials. Never borrow a personal OAuth token or LAN key.
    if (!isSharedCatalog(provider)) return own;
    const ready = (row: Row | null) => this.cfg.MANAGED_CONNECTIONS === 'on' && row?.status !== 'connected' ? null : row;
    if (own) return ready(own);
    const [owner] = await this.db.select({ id: schema.users.id }).from(schema.users).orderBy(schema.users.createdAt).limit(1);
    return ready(owner ? await this.find(owner.id, provider) : null);
  }

  open(row: Row) {
    try { return openSecret(this.key(), row.secret); } catch (e) {
      if (e instanceof BadRequestException) throw e;
      throw new Error('The saved key can’t be opened any more. Enter it again in Settings → Connections.');
    }
  }

  // What a sync keeps with the connection, if anything, and whether it changed rows elsewhere. TMDB, RAWG, Pexels, Pixabay, SerpApi, Obsidian, GitHub and Drive are read on demand, so theirs only checks that the key still works.
  private async read(row: Row, secret: string): Promise<{ data?: Row['data']; changed?: boolean }> {
    let changed = false;
    if (row.provider === 'bookorbit') return { data: await this.readBookOrbit(row.url!, secret) };
    if (row.provider === 'tmdb') await this.getJson('TMDB', 'https://api.themoviedb.org/3/configuration', { authorization: `Bearer ${secret}` });
    if (row.provider === 'rawg') await this.getJson('RAWG', `https://api.rawg.io/api/games?${new URLSearchParams({ key: secret, page_size: '1' })}`);
    if (row.provider === 'pexels') await this.getJson('Pexels', 'https://api.pexels.com/v1/search?query=home&per_page=1', { authorization: secret });
    if (row.provider === 'pixabay') await this.getJson('Pixabay', `https://pixabay.com/api/?${new URLSearchParams({ key: secret, q: 'home', per_page: '3' })}`);
    // SerpApi doesn't count this one as a search.
    if (row.provider === 'serpapi') await this.getJson('SerpApi', `https://serpapi.com/account?${new URLSearchParams({ api_key: secret })}`);
    if (row.provider === 'obsidian') await (await this.obsidian(row, '')).body?.cancel();
    if (row.provider === 'github') await this.getJson('GitHub', 'https://api.github.com/user', { authorization: `Bearer ${await this.accessToken(row)}` });
    if (row.provider === 'google') changed = await this.readGoogle(row, (get) => syncCalendar(this.db, row, get), GOOGLE_SCOPES.google, 'your calendar');
    if (row.provider === 'youtube') {
      const playlistId = publicConnection(row).playlistId;
      changed = await this.readGoogle(row, (get) => (playlistId ? syncPlaylist(this.db, row, playlistId, get) : null), GOOGLE_SCOPES.youtube, 'YouTube');
    }
    if (row.provider === 'googlehealth') {
      changed = await this.readGoogle(row, () => syncHealth(this.db, row, async (url, body) => {
        const headers = { accept: 'application/json', authorization: `Bearer ${await this.accessToken(row)}` };
        const res = await this.request('Google Health', url, body ? { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body) } : { headers });
        return res.json();
      }), GOOGLE_SCOPES.googlehealth, 'your steps, sleep and heart rate');
    }
    if (row.provider === 'drive') await this.getJson('Google Drive', 'https://www.googleapis.com/drive/v3/about?fields=user', { authorization: `Bearer ${await this.accessToken(row)}` });
    if (row.provider === 'steam') return { data: await this.readSteam(this.secretOf(row)) };
    if (row.provider === 'dekudeals') {
      const list = DekuReply.safeParse(await this.getJson('Deku Deals', `${row.url}.json`, {}));
      if (!list.success) throw new Error('Deku Deals sent a reply LifeOS does not understand (has its export changed?)');
      return { data: { games: dekuGames(list.data) } };
    }
    if (row.provider === 'coursera') return { data: await this.readCoursera(row, secret) };
    return { changed };
  }

  private async readCoursera(row: Row, link: string) {
    const { timeZone, deadlines: before = [] } = row.data as { timeZone: string; deadlines?: CourseraDeadline[] };
    const deadlines = courseraDeadlines(await (await this.request('Coursera', link, { headers: { accept: 'text/calendar' } })).text(), timeZone);
    if (!deadlines) throw new Error('Coursera sent a reply LifeOS does not understand');
    await addDeadlines(this.db, row.userId, before, deadlines);
    await tickHandedIn(this.db, this.tasks, row.userId, before, deadlines);
    return { timeZone, deadlines };
  }

  private async readGoogle(row: Row, sync: (get: GoogleGet) => Promise<boolean> | null, scope: string, what: string) {
    if (!scope.split(' ').every((s) => row.scopes.includes(s))) throw new Error(`Google did not give access to ${what}. Sign in again and tick every box.`);
    return (await sync(async (name, url) => this.getJson(name, url, { authorization: `Bearer ${await this.accessToken(row)}` }))?.catch((e: Error) => {
      throw e instanceof z.ZodError ? new Error('Google sent a reply LifeOS does not understand') : e;
    })) ?? false;
  }

  private async readSteam({ apiKey, steamId }: SignInSecret) {
    const q = new URLSearchParams({ key: apiKey!, steamid: steamId!, include_appinfo: 'true', include_played_free_games: 'true' });
    const reply = SteamGamesReply.safeParse(await this.getJson('Steam', `https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/?${q}`, {}));
    if (!reply.success) throw new Error('Steam sent a reply LifeOS does not understand');
    const games = steamRecent(reply.data);
    if (!games) throw new Error('Steam hides your games. In Steam, open your profile → Edit Profile → Privacy Settings and set Game details to Public.');
    return { games };
  }

  async getJson(name: string, url: string, headers: Record<string, string> = {}, seconds?: number): Promise<unknown> {
    const res = await this.request(name, url, { headers: { accept: 'application/json', ...headers } }, seconds);
    return res.json().catch(() => { throw new Error(`${name} sent a reply LifeOS does not understand`); });
  }

  // `path` is relative to the vault; a folder ends in "/". Only ever a GET, though the plugin's key could also write.
  obsidian(row: Row, path: string) {
    return this.request('Obsidian', `${row.url}/vault/${path.split('/').map(encodeURIComponent).join('/')}`, { headers: { accept: path === '' || path.endsWith('/') ? 'application/json' : 'text/markdown', authorization: `Bearer ${this.open(row)}` } });
  }

  async request(name: string, url: string, init: RequestInit, seconds = 8) {
    let res: Response;
    try {
      res = await this.fetcher(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(seconds * 1000) });
    } catch {
      throw new Error(name === 'Obsidian' ? 'Could not reach Obsidian. It has to be open, with the Local REST API plugin on.' : `Could not reach ${name}`);
    }
    if (res.status === 401 || res.status === 403) throw new Error(`${name} refused the ${name in REFUSED && name !== 'TMDB' ? 'request' : 'key'}.${REFUSED[name] ?? ''}`);
    if (res.status === 400 && name === 'Pixabay') throw new Error('Pixabay refused the key.');
    if (res.status === 404) throw new NotFoundException({ code: 'not_found', message: `${name} does not have that` });
    if (res.status === 429 && name === 'SerpApi') throw new Error('Your SerpApi key has no Google searches left for this hour or this month.');
    if (res.status === 429) throw new Error(`${name} is busy. Try again in a minute.`);
    if (!res.ok) {
      if (name === 'Google Health' && (await res.text()).includes('ACCOUNT_NOT_LINKED')) throw new Error('This Google account has no Google Health yet. Open the Google Health app on your phone, sign in with the same account, then try again.');
      throw new Error(`${name} answered ${res.status}`);
    }
    return res;
  }

  async sync(row: Row) { return (await this.run(row)).row!; }

  private async run(row: Row) {
    this.ensureProviderEnabled(row.provider);
    let changed = false;
    let patch: Partial<Row>;
    try {
      const got = await this.read(row, this.open(row));
      changed = !!got.changed;
      patch = { data: got.data, status: 'connected', lastSyncAt: new Date(), lastError: null, failures: 0, nextSyncAt: nextSync(row.provider, 0) };
    } catch (e) {
      const failures = row.failures + 1;
      patch = { status: 'error', lastError: e instanceof Error ? e.message : String(e), failures, nextSyncAt: nextSync(row.provider, failures) };
    }
    const [out] = await this.db.update(cn).set(patch).where(and(eq(cn.id, row.id), eq(cn.userId, row.userId), ne(cn.status, 'setup'))).returning();
    return { row: out, changed: changed || (!!out && (out.status !== row.status || !isDeepStrictEqual(out.data, row.data))) };
  }

  // The owner's own server, often on the LAN or Tailscale, so private addresses are allowed (unlike price checks). No redirects, so the key goes nowhere else.
  private async readBookOrbit(base: string, apiKey: string) {
    let res: Response;
    try {
      res = await this.fetcher(`${base}/api/v1/dashboard/widgets/currently-reading`, { headers: { authorization: `Bearer ${apiKey}`, accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(10_000) });
    } catch {
      throw new Error(`Could not reach BookOrbit at ${base}`);
    }
    if (res.status === 401 || res.status === 403) throw new Error('BookOrbit refused the API key. It may have expired or been revoked; make a new one with Read access.');
    if (!res.ok) throw new Error(`BookOrbit answered ${res.status}`);
    const text = await res.text();
    if (text.length > 2_000_000) throw new Error('BookOrbit sent too much data');
    let parsed;
    try { parsed = BookOrbitReading.safeParse(JSON.parse(text)); } catch { parsed = null; }
    if (!parsed?.success) throw new Error('BookOrbit sent a reply LifeOS does not understand (has its API changed?)');
    return parsed.data;
  }
}
