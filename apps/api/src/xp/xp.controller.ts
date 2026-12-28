import { Controller, Get, Inject, Query } from '@nestjs/common';
import { eq, gte, sql, sum } from 'drizzle-orm';
import { z } from 'zod';
import { schema, type Db } from '@lifeos/db';
import { ATTRIBUTES, type XpTotals } from '@lifeos/shared';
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
  async totals(@CurrentUser() u: SessionUser, @Query(SinceQuery) q: { since: string }): Promise<XpTotals> {
    const rows = await this.db.select({
      attribute: xpLedger.attribute,
      total: sum(xpLedger.amount).mapWith(Number),
      today: sql`coalesce(${sum(xpLedger.amount)} filter (where ${gte(xpLedger.createdAt, new Date(q.since))}), 0)`.mapWith(Number),
    }).from(xpLedger).where(eq(xpLedger.userId, u.id)).groupBy(xpLedger.attribute);
    return {
      today: rows.reduce((n, r) => n + r.today, 0),
      categories: Object.fromEntries(ATTRIBUTES.map((a) => [a, rows.find((r) => r.attribute === a)?.total ?? 0])) as XpTotals['categories'],
    };
  }
}
