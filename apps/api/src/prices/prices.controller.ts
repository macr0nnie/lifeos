import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { and, asc, desc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { schema, type Db } from '@lifeos/db';
import { ProductLink, SaleEventCreate } from '@lifeos/shared';
import { DB } from '../config';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentUser } from '../auth/session.guard';
import type { SessionUser } from '../auth/session.service';
import { PriceService } from './price.service';

const { wishItems: wi, wishPriceHistory: hist, wishAlerts: alerts, saleEvents: se } = schema;
const IdParam = new ParseUUIDPipe();
const ALERT = { id: alerts.id, itemId: alerts.itemId, rule: alerts.rule, priceCents: alerts.priceCents, message: alerts.message, createdAt: alerts.createdAt, readAt: alerts.readAt };
const SALE = { id: se.id, name: se.name, startsOn: se.startsOn, endsOn: se.endsOn, stores: se.stores, recurrence: se.recurrence };
const UnreadQuery = new ZodPipe(z.object({ unread: z.enum(['true', 'false']).optional() }));

@Controller()
export class PricesController {
  constructor(@Inject(DB) private readonly db: Db, private readonly prices: PriceService) {}

  @Post('wish/preview') @HttpCode(200)
  preview(@Body(new ZodPipe(ProductLink)) b: z.infer<typeof ProductLink>) {
    return this.prices.preview(b.url);
  }

  // Start daily checks; the first check runs now and its result comes back.
  @Post('wish/:id/track') @HttpCode(200)
  async track(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string) {
    const item = await this.own(u.id, id);
    if (!item.url) throw new BadRequestException({ code: 'bad_request', message: 'Add a store link first' });
    await this.db.update(wi).set({ tracking: true, trackingFailures: 0, trackingStatus: null, nextCheckAt: null }).where(eq(wi.id, id));
    return this.prices.check(id);
  }

  @Delete('wish/:id/track') @HttpCode(204)
  async untrack(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string) {
    await this.own(u.id, id);
    await this.db.update(wi).set({ tracking: false, trackingStatus: null }).where(eq(wi.id, id));
  }

  @Get('wish/:id/history')
  async history(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string) {
    await this.own(u.id, id);
    return { history: await this.db.select({ checkedAt: hist.checkedAt, priceCents: hist.priceCents, currency: hist.currency, source: hist.source }).from(hist).where(eq(hist.itemId, id)).orderBy(asc(hist.checkedAt)) };
  }

  @Get('wish-alerts')
  async alerts(@CurrentUser() u: SessionUser, @Query(UnreadQuery) q: { unread?: string }) {
    const where = q.unread === 'true' ? and(eq(alerts.userId, u.id), isNull(alerts.readAt)) : eq(alerts.userId, u.id);
    return { alerts: await this.db.select(ALERT).from(alerts).where(where).orderBy(desc(alerts.createdAt)).limit(50) };
  }

  @Post('wish-alerts/:id/read') @HttpCode(204)
  async read(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string) {
    await this.db.update(alerts).set({ readAt: new Date() }).where(and(eq(alerts.id, id), eq(alerts.userId, u.id)));
  }

  // Black Friday is added the first time, as an editable suggestion.
  @Get('sale-events')
  async sales(@CurrentUser() u: SessionUser) {
    let rows = await this.db.select(SALE).from(se).where(eq(se.userId, u.id)).orderBy(se.createdAt);
    if (!rows.length) {
      rows = await this.db.insert(se).values({ id: crypto.randomUUID(), userId: u.id, name: 'Black Friday', recurrence: 'black_friday', startsOn: null, endsOn: null }).returning(SALE);
    }
    return { sales: rows };
  }

  @Post('sale-events')
  async addSale(@CurrentUser() u: SessionUser, @Body(new ZodPipe(SaleEventCreate)) b: z.infer<typeof SaleEventCreate>) {
    const [row] = await this.db.insert(se).values({ ...b, userId: u.id }).onConflictDoNothing().returning(SALE);
    if (!row) throw new BadRequestException({ code: 'bad_request', message: 'Already added' });
    return row;
  }

  @Delete('sale-events/:id') @HttpCode(204)
  async removeSale(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string) {
    await this.db.delete(se).where(and(eq(se.id, id), eq(se.userId, u.id)));
  }

  private async own(userId: string, id: string) {
    const [row] = await this.db.select({ id: wi.id, url: wi.url }).from(wi).where(and(eq(wi.id, id), eq(wi.userId, userId), isNull(wi.deletedAt)));
    if (!row) throw new NotFoundException({ code: 'not_found', message: 'Wish item not found' });
    return row;
  }
}
