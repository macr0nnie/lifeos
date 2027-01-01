import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, HttpCode, Inject, Logger, NotFoundException, Param, Post, Put, Query, Redirect } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { schema, type Db } from '@lifeos/db';
import { BookOrbitConnect, CONNECTION_PROVIDERS, CourseraConnect, DekuConnect, GoogleSetup, isGoogle, ObsidianConnect, PexelsConnect, PixabayConnect, PlaylistChoice, RawgConnect, SerpApiConnect, SIGN_IN_PROVIDERS, SteamSetup, TmdbConnect, type ConnectionProvider, type ConnectionList, type SignInProvider } from '@lifeos/shared';
import { CONFIG, DB, type Config } from '../config';
import { NotASave } from '../common/changes';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentUser } from '../auth/session.guard';
import type { SessionUser } from '../auth/session.service';
import { ConnectionsService, publicConnection } from './connections.service';
import { googleEventsOf, readPlaylists } from './google';
import { googleMetricsOf } from './google-health';
import { SignInExpired, SignInService } from './sign-in.service';

const { connections: cn } = schema;
const Provider = new ZodPipe(z.enum(CONNECTION_PROVIDERS));
const SignIn = new ZodPipe(z.enum(SIGN_IN_PROVIDERS));
const CallbackQuery = new ZodPipe(z.record(z.string(), z.string()));
const notConnected = () => new NotFoundException({ code: 'not_found', message: 'That service is not connected' });
// These take any address, also on the home network, so anyone else could use them to look around in it.
const ownerOnly = (u: SessionUser) => { if (!u.isOwner) throw new ForbiddenException({ code: 'forbidden', message: 'Only the owner of this LifeOS can connect that' }); };

@Controller('connections')
export class ConnectionsController {
  private readonly log = new Logger('Connections');
  constructor(@Inject(DB) private readonly db: Db, @Inject(CONFIG) private readonly cfg: Config, private readonly svc: ConnectionsService, private readonly signIn: SignInService) {}

  @Get()
  async list(@CurrentUser() u: SessionUser): Promise<ConnectionList> {
    const rows = await this.db.select().from(cn).where(eq(cn.userId, u.id));
    return { isOwner: u.isOwner, googleReady: !!this.cfg.CONNECTIONS_KEY && !!(await this.signIn.googleClient(u.id)), keySet: !!this.cfg.CONNECTIONS_KEY, connections: rows.map(publicConnection),
      managedConnections: this.cfg.MANAGED_CONNECTIONS === 'on', disabledProviders: this.svc.disabledProviders(), catalogs: await this.svc.catalogAvailability(u.isOwner, rows) };
  }

  private sharedSetup(u: SessionUser) {
    if (this.cfg.MANAGED_CONNECTIONS === 'on' && !u.isOwner) throw new ForbiddenException({ code: 'forbidden', message: 'The LifeOS administrator manages this app setup. Sign in when it is ready.' });
  }

  // Saves the key encrypted and runs the first sync; a failed sync is kept with its error so the page can show it.
  @Put('bookorbit')
  async bookorbit(@CurrentUser() u: SessionUser, @Body(new ZodPipe(BookOrbitConnect)) b: z.infer<typeof BookOrbitConnect>) {
    ownerOnly(u);
    return publicConnection(await this.svc.connect(u.id, 'bookorbit', b.url, b.apiKey));
  }

  @Put('tmdb')
  async tmdb(@CurrentUser() u: SessionUser, @Body(new ZodPipe(TmdbConnect)) b: z.infer<typeof TmdbConnect>) {
    this.sharedSetup(u);
    return publicConnection(await this.svc.connect(u.id, 'tmdb', null, b.apiKey));
  }

  @Put('pexels')
  async pexels(@CurrentUser() u: SessionUser, @Body(new ZodPipe(PexelsConnect)) b: z.infer<typeof PexelsConnect>) {
    this.sharedSetup(u);
    return publicConnection(await this.svc.connect(u.id, 'pexels', null, b.apiKey));
  }

  @Put('pixabay')
  async pixabay(@CurrentUser() u: SessionUser, @Body(new ZodPipe(PixabayConnect)) b: z.infer<typeof PixabayConnect>) {
    this.sharedSetup(u);
    return publicConnection(await this.svc.connect(u.id, 'pixabay', null, b.apiKey));
  }

  @Put('serpapi')
  async serpapi(@CurrentUser() u: SessionUser, @Body(new ZodPipe(SerpApiConnect)) b: z.infer<typeof SerpApiConnect>) {
    return publicConnection(await this.svc.connect(u.id, 'serpapi', null, b.apiKey));
  }

  @Put('rawg')
  async rawg(@CurrentUser() u: SessionUser, @Body(new ZodPipe(RawgConnect)) b: z.infer<typeof RawgConnect>) {
    this.sharedSetup(u);
    return publicConnection(await this.svc.connect(u.id, 'rawg', null, b.apiKey));
  }

  @Put('obsidian')
  async obsidian(@CurrentUser() u: SessionUser, @Body(new ZodPipe(ObsidianConnect)) b: z.infer<typeof ObsidianConnect>) {
    ownerOnly(u);
    return publicConnection(await this.svc.connect(u.id, 'obsidian', b.url, b.apiKey, { vault: b.vault }));
  }

  // A public link, not a key; it is sealed like one only because every connection has a secret.
  @Put('dekudeals')
  async dekudeals(@CurrentUser() u: SessionUser, @Body(new ZodPipe(DekuConnect)) b: z.infer<typeof DekuConnect>) {
    return publicConnection(await this.svc.connect(u.id, 'dekudeals', b.url, b.url));
  }

  // The link opens the owner's deadlines without a sign-in, so it is kept only as the secret and never shown.
  @Put('coursera')
  async coursera(@CurrentUser() u: SessionUser, @Body(new ZodPipe(CourseraConnect)) b: z.infer<typeof CourseraConnect>) {
    return publicConnection(await this.svc.connect(u.id, 'coursera', null, b.url, { timeZone: b.timeZone }));
  }

  @Put('google')
  async google(@CurrentUser() u: SessionUser, @Body(new ZodPipe(GoogleSetup)) b: z.infer<typeof GoogleSetup>) {
    this.sharedSetup(u);
    return publicConnection(await this.svc.setUp(u.id, 'google', b));
  }

  @Put('youtube')
  async youtube(@CurrentUser() u: SessionUser, @Body(new ZodPipe(GoogleSetup)) b: z.infer<typeof GoogleSetup>) {
    this.sharedSetup(u);
    return publicConnection(await this.svc.setUp(u.id, 'youtube', b));
  }

  @Put('drive')
  async drive(@CurrentUser() u: SessionUser, @Body(new ZodPipe(GoogleSetup)) b: z.infer<typeof GoogleSetup>) {
    this.sharedSetup(u);
    return publicConnection(await this.svc.setUp(u.id, 'drive', b));
  }

  @Put('googlehealth')
  async googlehealth(@CurrentUser() u: SessionUser, @Body(new ZodPipe(GoogleSetup)) b: z.infer<typeof GoogleSetup>) {
    this.sharedSetup(u);
    return publicConnection(await this.svc.setUp(u.id, 'googlehealth', b));
  }

  @Put('steam')
  async steam(@CurrentUser() u: SessionUser, @Body(new ZodPipe(SteamSetup)) b: z.infer<typeof SteamSetup>) {
    return publicConnection(await this.svc.setUp(u.id, 'steam', b));
  }

  @Get('youtube/playlists')
  async playlists(@CurrentUser() u: SessionUser) {
    const row = await this.signedInYoutube(u.id);
    try {
      return { playlists: await readPlaylists(async (name, url) => this.svc.getJson(name, url, { authorization: `Bearer ${await this.svc.accessToken(row)}` })) };
    } catch (e) {
      throw new BadRequestException({ code: 'bad_request', message: e instanceof z.ZodError ? 'YouTube sent a reply LifeOS does not understand' : (e as Error).message });
    }
  }

  @Put('youtube/playlist')
  async playlist(@CurrentUser() u: SessionUser, @Body(new ZodPipe(PlaylistChoice)) b: z.infer<typeof PlaylistChoice>) {
    const { id } = await this.signedInYoutube(u.id);
    const [row] = await this.db.update(cn).set({ data: b }).where(eq(cn.id, id)).returning();
    if (!row) throw notConnected();
    return publicConnection(await this.svc.sync(row));
  }

  private async signedInYoutube(userId: string) {
    const row = await this.svc.find(userId, 'youtube');
    if (!row || row.status === 'setup') throw notConnected();
    return row;
  }

  @Post(':provider/sign-in') @HttpCode(200)
  startSignIn(@CurrentUser() u: SessionUser, @Param('provider', SignIn) provider: SignInProvider) {
    return this.signIn.start(u.id, provider);
  }

  // The service sends the browser back here. It is a GET, so the Origin check can't cover it; the one-time state does.
  @Get(':provider/callback') @Redirect()
  async callback(@CurrentUser() u: SessionUser, @Param('provider', SignIn) returned: SignInProvider, @Query(CallbackQuery) query: Record<string, string>) {
    const provider = this.signIn.startedFor(query.state) ?? returned; // Google's services share one return address
    const page = (result: string) => ({ url: `${this.cfg.WEB_ORIGIN}/settings/connections?${new URLSearchParams({ service: provider, result })}`, statusCode: 302 });
    try {
      const next = await this.signIn.finish(u.id, returned, query);
      return next ? { url: next, statusCode: 302 } : page('done');
    } catch (e) {
      this.log.warn(`${provider} sign-in failed: ${(e as Error).message}`);
      return page(e instanceof SignInExpired ? 'expired' : 'failed');
    }
  }

  // Answers at once; what comes in is counted as a change, which open pages look for.
  @Post('sync') @HttpCode(202) @NotASave()
  clicked(@CurrentUser() u: SessionUser) {
    void this.svc.clicked(u.id).catch((e) => this.log.error(e));
  }

  @Post(':provider/sync') @HttpCode(200)
  async sync(@CurrentUser() u: SessionUser, @Param('provider', Provider) provider: ConnectionProvider) {
    this.svc.ensureProviderEnabled(provider);
    const row = await this.svc.find(u.id, provider);
    if (!row || row.status === 'setup') throw notConnected();
    return publicConnection(await this.svc.sync(row));
  }

  // Deletes the stored key and what was synced with it. YouTube videos stay: they are part of your library, with your study days.
  // Revoke the key at the service too.
  @Delete(':provider') @HttpCode(204)
  async disconnect(@CurrentUser() u: SessionUser, @Param('provider', Provider) provider: ConnectionProvider) {
    this.signIn.cancel(u.id, provider);
    await this.db.transaction(async (tx) => {
      const [row] = await tx.delete(cn).where(and(eq(cn.userId, u.id), eq(cn.provider, provider))).returning();
      if (row && this.cfg.MANAGED_CONNECTIONS === 'on' && u.isOwner && isGoogle(provider) && row.status !== 'setup' && !this.svc.disabledProviders().includes(provider)) {
        const secret = this.svc.retainedGoogleSetup(row);
        if (secret) await tx.insert(cn).values({ userId: u.id, provider, secret, status: 'setup' });
      }
      if (provider === 'google') await tx.delete(schema.calendarEvents).where(googleEventsOf(u.id));
      if (provider === 'googlehealth') await tx.delete(schema.dailyMetrics).where(googleMetricsOf(u.id));
    });
  }
}
