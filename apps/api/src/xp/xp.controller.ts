import { Controller, Get, Inject, Query } from '@nestjs/common';
import { and, eq, gte, sum } from 'drizzle-orm';
import { z } from 'zod';
import { schema, type Db } from '@lifeos/db';
import { DB } from '../config';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentUser } from '../auth/session.guard';
import type { SessionUser } from '../auth/session.service';

const { xpLedger } = schema;
// The browser sends its own local midnight, so "today" matches the user's clock.
const SinceQuery = new ZodPipe(z.object({ since: z.iso.datetime({ offset: true }) }));

@Controller()
export class XpController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Get('xp')
  async total(@CurrentUser() u: SessionUser, @Query(SinceQuery) q: { since: string }) {
    const [row] = await this.db.select({ total: sum(xpLedger.amount).mapWith(Number) }).from(xpLedger)
      .where(and(eq(xpLedger.userId, u.id), gte(xpLedger.createdAt, new Date(q.since))));
    return { total: row?.total ?? 0 };
  }
}
