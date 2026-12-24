import { Body, Controller, Delete, Get, HttpCode, Inject, NotFoundException, Param, Post, Put } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { schema, type Db } from '@lifeos/db';
import { BookOrbitConnect, CONNECTION_PROVIDERS, ObsidianConnect, TmdbConnect, type ConnectionProvider } from '@lifeos/shared';
import { CONFIG, DB, type Config } from '../config';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentUser } from '../auth/session.guard';
import type { SessionUser } from '../auth/session.service';
import { ConnectionsService, publicConnection } from './connections.service';

const { connections: cn } = schema;
const Provider = new ZodPipe(z.enum(CONNECTION_PROVIDERS));

@Controller('connections')
export class ConnectionsController {
  constructor(@Inject(DB) private readonly db: Db, @Inject(CONFIG) private readonly cfg: Config, private readonly svc: ConnectionsService) {}

  @Get()
  async list(@CurrentUser() u: SessionUser) {
    const rows = await this.db.select().from(cn).where(eq(cn.userId, u.id));
    return { keySet: !!this.cfg.CONNECTIONS_KEY, connections: rows.map(publicConnection) };
  }

  // Saves the key encrypted and runs the first sync; a failed sync is kept with its error so the page can show it.
  @Put('bookorbit')
  async bookorbit(@CurrentUser() u: SessionUser, @Body(new ZodPipe(BookOrbitConnect)) b: z.infer<typeof BookOrbitConnect>) {
    return publicConnection(await this.svc.connect(u.id, 'bookorbit', b.url, b.apiKey));
  }

  @Put('tmdb')
  async tmdb(@CurrentUser() u: SessionUser, @Body(new ZodPipe(TmdbConnect)) b: z.infer<typeof TmdbConnect>) {
    return publicConnection(await this.svc.connect(u.id, 'tmdb', null, b.apiKey));
  }

  @Put('obsidian')
  async obsidian(@CurrentUser() u: SessionUser, @Body(new ZodPipe(ObsidianConnect)) b: z.infer<typeof ObsidianConnect>) {
    return publicConnection(await this.svc.connect(u.id, 'obsidian', b.url, b.apiKey, { vault: b.vault }));
  }

  @Post(':provider/sync') @HttpCode(200)
  async sync(@CurrentUser() u: SessionUser, @Param('provider', Provider) provider: ConnectionProvider) {
    const row = await this.svc.find(u.id, provider);
    if (!row) throw new NotFoundException({ code: 'not_found', message: 'That service is not connected' });
    return publicConnection(await this.svc.sync(row));
  }

  // Deletes the stored key and anything synced with it. Revoke the key at the service too.
  @Delete(':provider') @HttpCode(204)
  async disconnect(@CurrentUser() u: SessionUser, @Param('provider', Provider) provider: ConnectionProvider) {
    await this.db.delete(cn).where(and(eq(cn.userId, u.id), eq(cn.provider, provider)));
  }
}
