import { Controller, Get, Inject } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { Db } from '@lifeos/db';
import { DB } from '../config';
import { Public } from '../auth/session.guard';

@Controller('health')
export class HealthController {
  constructor(@Inject(DB) private readonly db: Db) {}
  @Public() @Get()
  async check() {
    await this.db.execute(sql`select 1`);
    return { ok: true };
  }
}
