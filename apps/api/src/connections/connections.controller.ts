import { Body, Controller, Delete, Get, HttpCode, Inject, NotFoundException, Post, Put } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { schema, type Db } from '@lifeos/db';
import { BookOrbitConnect } from '@lifeos/shared';
import { CONFIG, DB, type Config } from '../config';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentUser } from '../auth/session.guard';
import type { SessionUser } from '../auth/session.service';
import { ConnectionsService, publicConnection } from './connections.service';

const { connections: cn } = schema;

@Controller('connections')
export class ConnectionsController {
  constructor(@Inject(DB) private readonly db: Db, @Inject(CONFIG) private readonly cfg: Config, private readonly svc: ConnectionsService) {}

  @Get()
  async list(@CurrentUser() u: SessionUser) {
    const rows = await this.db.select().from(cn).where(eq(cn.userId, u.id));
    return { keySet: !!this.cfg.CONNECTIONS_KEY, tmdb: !!this.cfg.TMDB_TOKEN, connections: rows.map(publicConnection) };
  }

  // Saves the key encrypted and runs the first sync; a failed sync is kept with its error so the page can show it.
  @Put('bookorbit')
  async bookorbit(@CurrentUser() u: SessionUser, @Body(new ZodPipe(BookOrbitConnect)) b: z.infer<typeof BookOrbitConnect>) {
    return publicConnection(await this.svc.connect(u.id, 'bookorbit', b.url, b.apiKey));
  }

  @Post('bookorbit/sync') @HttpCode(200)
  async sync(@CurrentUser() u: SessionUser) {
    const [row] = await this.db.select().from(cn).where(and(eq(cn.userId, u.id), eq(cn.provider, 'bookorbit')));
    if (!row) throw new NotFoundException({ code: 'not_found', message: 'BookOrbit is not connected' });
    return publicConnection(await this.svc.sync(row));
  }

  // Deletes the stored key and the synced books. Revoke the key in BookOrbit too.
  @Delete('bookorbit') @HttpCode(204)
  async disconnect(@CurrentUser() u: SessionUser) {
    await this.db.delete(cn).where(and(eq(cn.userId, u.id), eq(cn.provider, 'bookorbit')));
  }
}
