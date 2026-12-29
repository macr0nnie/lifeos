import { Controller, Get, Inject } from '@nestjs/common';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '@lifeos/db';
import { STALE_BACKUP_DAYS, STALE_OTHER_DAYS, type BackupStatus } from '@lifeos/shared';
import { CONFIG, DB, type Config } from '../config';
import { CurrentUser, Public } from '../auth/session.guard';
import type { SessionUser } from '../auth/session.service';

const LastBackup = z.object({ at: z.iso.datetime(), copied: z.boolean() });
const OtherBackup = z.object({ at: z.iso.datetime().nullable() });
const daysSince = (at: string) => Math.max(0, Math.floor((Date.now() - Date.parse(at)) / 86_400_000));

@Controller('health')
export class HealthController {
  constructor(@Inject(DB) private readonly db: Db, @Inject(CONFIG) private readonly cfg: Config) {}
  @Public() @Get()
  async check() {
    await this.db.execute(sql`select 1`);
    return { ok: true };
  }

  // Written by infra/backup.sh. A missing or damaged file counts as no backup, so it warns.
  @Get('backup')
  async backup(@CurrentUser() u: SessionUser): Promise<BackupStatus> {
    if (!this.cfg.BACKUP_STATUS_DIR || !u.isOwner) return { on: false, days: null, copied: false, stale: false };
    const last = await readFile(join(this.cfg.BACKUP_STATUS_DIR, 'last.json'), 'utf8').then((t) => LastBackup.parse(JSON.parse(t)), () => null).catch(() => null);
    const days = last && daysSince(last.at);
    const other = await readFile(join(this.cfg.BACKUP_STATUS_DIR, 'other.json'), 'utf8').then((t) => OtherBackup.parse(JSON.parse(t))).catch(() => null);
    const otherDays = other?.at ? daysSince(other.at) : null;
    return { on: true, days, copied: last?.copied ?? false, stale: days === null || days >= STALE_BACKUP_DAYS, ...(other && { other: { days: otherDays, stale: otherDays === null || otherDays >= STALE_OTHER_DAYS } }) };
  }
}
