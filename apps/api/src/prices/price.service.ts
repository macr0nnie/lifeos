import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { and, asc, desc, eq, gte, isNull, lte, or } from 'drizzle-orm';
import { schema, type Db } from '@lifeos/db';
import { APP_DEFAULTS, dealShortcut, imageExtension, MAX_UPLOAD_BYTES, productLinkTitle, failureBackoffDays, MAX_PRICE_FAILURES, monthRange, priceInsight, robotsAllows, type AppSettings, type PricePoint } from '@lifeos/shared';
import { CONFIG, DB, type Config } from '../config';
import type { ProductPreview } from '@lifeos/shared';
import { extractProduct } from './extract';
import { RefusedError, safeFetch, USER_AGENT, type SafeFetchOptions } from './safe-fetch';
import { limitIn } from '../money/limits';

const { wishItems: wi, wishPriceHistory: hist, wishAlerts: alerts, saleEvents, savingsGoals, envelopes, transactions, userPreferences } = schema;
const DAY = 86_400_000;
const TICK_MS = 5 * 60_000;
const robotsCache = new Map<string, { text: string; at: number }>();
const lastHostFetch = new Map<string, number>();
export type CheckResult = { status: string; priceCents?: number; currency?: string };

// Daily price checks for tracked wish-list items, run inside the API process.
@Injectable()
export class PriceService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('PriceChecks');
  private timer: NodeJS.Timeout | null = null;
  fetchOptions: SafeFetchOptions = {}; // tests swap DNS here

  constructor(@Inject(DB) private readonly db: Db, @Inject(CONFIG) private readonly cfg: Config) {}

  onModuleInit() {
    if (this.cfg.PRICE_CHECKS === 'on') this.timer = setInterval(() => void this.tick().catch((e) => this.log.error(e)), TICK_MS);
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  // Due items, at most one request per store a minute; the rest wait for the next tick.
  async tick() {
    const due = await this.db.select({ id: wi.id, url: wi.url }).from(wi)
      .where(and(eq(wi.tracking, true), eq(wi.status, 'wanted'), isNull(wi.deletedAt), or(isNull(wi.nextCheckAt), lte(wi.nextCheckAt, new Date())))).orderBy(asc(wi.nextCheckAt)).limit(50);
    for (const item of due) {
      const host = new URL(item.url!).hostname;
      if (Date.now() - (lastHostFetch.get(host) ?? 0) < 60_000) continue;
      lastHostFetch.set(host, Date.now());
      await this.check(item.id).catch((e) => this.log.warn(`check failed: ${e}`));
    }
  }

  async preview(url:string):Promise<ProductPreview> {
    try {
      if (dealShortcut(url)) return {status:'blocked'};
      const u = new URL(url);
      if (!robotsAllows(await this.robots(u), USER_AGENT, u.pathname + u.search)) return {status:'blocked'};
      const res = await safeFetch(url, this.fetchOptions);
      if (res.status === 403 || res.status === 429 || res.status >= 500) return {status:'http_'+res.status};
      if (res.status >= 400) return {status:'not_found'};
      return extractProduct(res.body,res.url);
    } catch(e) {
      return {status:e instanceof RefusedError ? 'refused' : 'unreachable'};
    }
  }

  // The picture behind a pasted link: the image itself, or the one its page offers for previews. Null when the site gives none.
  async picture(url: string): Promise<{ bytes: Buffer; extension: string; title?: string } | null> {
    const options = { ...this.fetchOptions, maxBytes: MAX_UPLOAD_BYTES, accept: 'text/html,image/png,image/jpeg,image/webp,image/gif' };
    try {
      const u = new URL(url);
      if (!robotsAllows(await this.robots(u), USER_AGENT, u.pathname + u.search)) return null;
      let res = await safeFetch(url, options);
      let title: string | undefined;
      if (res.status === 200 && !imageExtension(res.bytes)) {
        const page = extractProduct(res.body, res.url);
        if (!page.imageUrl) return null;
        title = page.title;
        res = await safeFetch(page.imageUrl, options);
      }
      const extension = res.status === 200 && imageExtension(res.bytes);
      return extension ? { bytes: res.bytes, extension, title } : null;
    } catch (e) {
      this.log.warn(`picture failed: ${e}`);
      return null;
    }
  }

  async check(itemId: string): Promise<CheckResult> {
    const [item] = await this.db.select().from(wi).where(eq(wi.id, itemId));
    if (!item?.url) return { status: 'no_link' };
    const {status,priceCents,currency,availability,title,imageUrl} = await this.preview(item.url);
    const found = priceCents && currency ? {priceCents,currency} : null;
    if (found) {
      await this.db.insert(hist).values({ itemId, priceCents: found.priceCents, currency: found.currency, source: 'auto' });
      const firstPrice = item.priceCents == null && !item.goalId && !item.savingsTarget && item.targetCents == null;
      const sameCurrency = found.currency === item.currency || firstPrice;
      await this.db.update(wi).set({
        ...(firstPrice ? {currency:found.currency} : {}),
        ...(title && item.title === productLinkTitle(item.url) ? {title} : {}),
        ...(imageUrl && !item.imageUrl ? {imageUrl} : {}),
        ...(availability ? {availability} : {}), ...(sameCurrency ? { priceCents: found.priceCents } : {}), priceCheckedAt: new Date(), trackingStatus: sameCurrency ? 'ok' : 'other_currency', trackingFailures: 0,
        nextCheckAt: new Date(Date.now() + DAY + Math.random() * 6 * 3_600_000),
      }).where(eq(wi.id, itemId));
      if (sameCurrency) await this.evaluate(item.userId, itemId);
      return { status: sameCurrency ? 'ok' : 'other_currency', ...found };
    }
    const failures = item.trackingFailures + 1;
    if (failures >= MAX_PRICE_FAILURES) {
      await this.db.update(wi).set({ tracking: false, trackingStatus: 'disabled', trackingFailures: failures, priceCheckedAt: new Date() }).where(eq(wi.id, itemId));
      await this.db.insert(alerts).values({ userId: item.userId, itemId, rule: 'tracking_disabled', message: `We couldn't read the price for ${item.title}. Tracking paused after five attempts.` });
      return { status: 'disabled' };
    }
    await this.db.update(wi).set({ trackingStatus: status, trackingFailures: failures, priceCheckedAt: new Date(), nextCheckAt: new Date(Date.now() + failureBackoffDays(failures) * DAY) }).where(eq(wi.id, itemId));
    return { status };
  }

  // Runs the insight rules for the item's current price and records an alert if one fires.
  async evaluate(userId: string, itemId: string, now = new Date()) {
    const [item] = await this.db.select().from(wi).where(and(eq(wi.id, itemId), eq(wi.userId, userId)));
    if (!item || item.priceCents == null || item.status !== 'wanted') return null;
    const today = now.toISOString().slice(0, 10);
    const { first, last } = monthRange(today);
    const [history, sales, [lastAlert], goal, env, spend, [prefs]] = await Promise.all([
      this.db.select({ checkedAt: hist.checkedAt, priceCents: hist.priceCents, currency: hist.currency, source: hist.source }).from(hist).where(and(eq(hist.itemId, itemId), gte(hist.checkedAt, new Date(now.getTime() - 90 * DAY)))),
      this.db.select().from(saleEvents).where(eq(saleEvents.userId, userId)),
      this.db.select({ at: alerts.createdAt }).from(alerts).where(eq(alerts.itemId, itemId)).orderBy(desc(alerts.createdAt)).limit(1),
      item.goalId ? this.db.select({ have: savingsGoals.haveCents }).from(savingsGoals).where(and(eq(savingsGoals.id, item.goalId),isNull(savingsGoals.deletedAt))) : Promise.resolve([]),
      this.db.select({ limit: limitIn(first) }).from(envelopes).where(and(eq(envelopes.userId, userId), isNull(envelopes.deletedAt))),
      this.db.select({ amount: transactions.amountCents }).from(transactions).where(and(eq(transactions.userId, userId), isNull(transactions.deletedAt), gte(transactions.date, first), lte(transactions.date, last))),
      this.db.select({ app: userPreferences.app }).from(userPreferences).where(eq(userPreferences.userId, userId)),
    ]);
    const own = (prefs?.app as AppSettings | null)?.currency ?? APP_DEFAULTS.currency;
    const budget = env.reduce((s, e) => s + e.limit, 0);
    const insight = priceInsight({
      priceCents: item.priceCents, currency: item.currency, targetCents: item.targetCents, store: item.url ? new URL(item.url).hostname.replace(/^www\./, '') : null,
      history: history.map((h) => ({ ...h, checkedAt: h.checkedAt.toISOString() }) as PricePoint),
      sales: sales.map((s) => ({ id: s.id, name: s.name, startsOn: s.startsOn, endsOn: s.endsOn, stores: s.stores, recurrence: s.recurrence })),
      today, now, goalHaveCents: item.savingsTarget ? item.savedCents : item.currency === own ? goal[0]?.have ?? null : null,
      budgetLeftCents: budget && item.currency === own ? budget - spend.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0) : null,
      lastAlertAt: lastAlert?.at.toISOString() ?? null,
    });
    if (!insight) return null;
    const [row] = await this.db.insert(alerts).values({ userId, itemId, rule: insight.rule, priceCents: item.priceCents, message: `${item.title}: ${insight.message}` }).returning();
    return row;
  }

  // robots.txt per host, cached a day; a missing file allows everything.
  private async robots(u: URL) {
    const hit = robotsCache.get(u.host);
    if (hit && Date.now() - hit.at < DAY) return hit.text;
    let text = '';
    try {
      const res = await safeFetch(`${u.protocol}//${u.host}/robots.txt`, { ...this.fetchOptions, maxBytes: 512 * 1024 });
      if (res.status === 200) text = res.body;
    } catch (e) {
      if (e instanceof RefusedError) throw e;
    }
    robotsCache.set(u.host, { text, at: Date.now() });
    return text;
  }
}
