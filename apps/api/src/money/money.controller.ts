import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lte } from 'drizzle-orm';
import { z } from 'zod';
import { schema, type Db } from '@lifeos/db';
import {
  addMonths, EnvelopeCreate, envelopeFor, EnvelopeLimit, EnvelopePatch, GoalCreate, GoalDeposit, GoalPatch, importKey, isMove, MoneyImport, monthRange, MonthStart, ruleWord, SubscriptionCreate,
  SubscriptionPatch, TransactionCreate, TransactionPatch, WishCreate, WishPatch, WordRuleCreate,
} from '@lifeos/shared';
import { DB } from '../config';
import { ZodPipe } from '../common/zod.pipe';
import { takeTurns, track, type Tx } from '../common/sync';
import { payActivity } from '../common/xp';
import { CurrentUser } from '../auth/session.guard';
import { PriceService } from '../prices/price.service';
import type { SessionUser } from '../auth/session.service';
import { limitIn } from './limits';

const { envelopes, envelopeLimits, goalDeposits, transactions: tx, wordRules, subscriptions, savingsGoals, wishItems } = schema;
const IdParam = new ParseUUIDPipe();
const TodayQuery = new ZodPipe(z.object({ today: z.iso.date() }));
const ENVELOPE = { id: envelopes.id, name: envelopes.name, color: envelopes.color };
const MonthParam = new ZodPipe(MonthStart);
const TX = { id: tx.id, date: tx.date, payee: tx.payee, amountCents: tx.amountCents, envelopeId: tx.envelopeId, account: tx.account, source: tx.source, importFile: tx.importFile };
const RULE = { id: wordRules.id, word: wordRules.word, envelopeId: wordRules.envelopeId };
const SUB = { id: subscriptions.id, name: subscriptions.name, amountCents: subscriptions.amountCents, nextDate: subscriptions.nextDate, account: subscriptions.account, remind: subscriptions.remind };
const GOAL = { id: savingsGoals.id, name: savingsGoals.name, targetCents: savingsGoals.targetCents, haveCents: savingsGoals.haveCents, color: savingsGoals.color };
export const WISH = {
  id: wishItems.id, title: wishItems.title, url: wishItems.url, priceCents: wishItems.priceCents, targetCents: wishItems.targetCents, currency: wishItems.currency,
  imageUrl:wishItems.imageUrl, availability:wishItems.availability, category:wishItems.category, priority:wishItems.priority,
  savingsTarget:wishItems.savingsTarget, savedCents:wishItems.savedCents,
  status: wishItems.status, goalId: wishItems.goalId, notes: wishItems.notes, tracking: wishItems.tracking, trackingStatus: wishItems.trackingStatus, priceCheckedAt: wishItems.priceCheckedAt,
};
const notFound = (what: string) => new NotFoundException({ code: 'not_found', message: `${what} not found` });

@Controller()
export class MoneyController {
  constructor(@Inject(DB) private readonly db: Db, private readonly prices: PriceService) {}

  // Everything the Money page needs for the month `today` is in; transactions from two months back so repeats can be spotted.
  @Get('money')
  async all(@CurrentUser() u: SessionUser, @Query(TodayQuery) q: { today: string }) {
    const { first, last } = monthRange(q.today);
    const year = q.today.slice(0, 4);
    const [env, txs, rules, subs, goals, wish, saved, ofYear] = await Promise.all([
      this.db.select({ ...ENVELOPE, limitCents: limitIn(first) }).from(envelopes).where(and(eq(envelopes.userId, u.id), isNull(envelopes.deletedAt))).orderBy(envelopes.createdAt),
      this.db.select(TX).from(tx).where(and(eq(tx.userId, u.id), isNull(tx.deletedAt), gte(tx.date, addMonths(first, -2)), lte(tx.date, last))).orderBy(desc(tx.date), desc(tx.createdAt)),
      this.db.select(RULE).from(wordRules).where(eq(wordRules.userId, u.id)),
      this.db.select(SUB).from(subscriptions).where(and(eq(subscriptions.userId, u.id), isNull(subscriptions.deletedAt))).orderBy(subscriptions.nextDate),
      this.db.select(GOAL).from(savingsGoals).where(and(eq(savingsGoals.userId, u.id), isNull(savingsGoals.deletedAt))).orderBy(savingsGoals.createdAt),
      this.db.select(WISH).from(wishItems).where(and(eq(wishItems.userId, u.id), isNull(wishItems.deletedAt))).orderBy(desc(wishItems.createdAt)),
      this.db.select({ cents: goalDeposits.amountCents }).from(goalDeposits).where(and(eq(goalDeposits.userId, u.id), gte(goalDeposits.date, first), lte(goalDeposits.date, last))),
      this.db.select({ date: tx.date, cents: tx.amountCents }).from(tx).where(and(eq(tx.userId, u.id), isNull(tx.deletedAt), gte(tx.date, `${year}-01-01`), lte(tx.date, `${year}-12-31`))).orderBy(asc(tx.date)),
    ]);
    const months = new Map<string, { month: string; inCents: number; outCents: number }>();
    for (const { date, cents } of ofYear) {
      const month = date.slice(0, 7);
      const m = months.get(month) ?? { month, inCents: 0, outCents: 0 };
      if (cents < 0) m.inCents -= cents; else m.outCents += cents;
      months.set(month, m);
    }
    rules.sort((a, b) => a.word.localeCompare(b.word));
    return { envelopes: env, transactions: txs, rules, subscriptions: subs, goals, wish, savedCents: saved.reduce((s, d) => s + d.cents, 0), months: [...months.values()] };
  }

  @Post('envelopes')
  async createEnvelope(@CurrentUser() u: SessionUser, @Body(new ZodPipe(EnvelopeCreate)) b: z.infer<typeof EnvelopeCreate>) {
    const { month, limitCents, ...rest } = b;
    // 0 before its first month, so a new envelope never changes an earlier budget.
    await this.db.transaction(async (t) => {
      const [row] = await t.insert(envelopes).values({ ...rest, limitCents: 0, userId: u.id }).onConflictDoNothing().returning(ENVELOPE);
      if (row) await t.insert(envelopeLimits).values({ envelopeId: row.id, month, limitCents });
    });
    await this.own(envelopes, u.id, b.id, 'Envelope');
    return (await this.db.select({ ...ENVELOPE, limitCents: limitIn(month) }).from(envelopes).where(eq(envelopes.id, b.id)))[0];
  }

  @Patch('envelopes/:id')
  async updateEnvelope(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(EnvelopePatch)) b: z.infer<typeof EnvelopePatch>) {
    await this.own(envelopes, u.id, id, 'Envelope');
    return (await this.db.update(envelopes).set(b).where(eq(envelopes.id, id)).returning(ENVELOPE))[0];
  }

  @Put('envelopes/:id/limits/:month')
  async setLimit(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Param('month', MonthParam) month: string, @Body(new ZodPipe(EnvelopeLimit)) b: z.infer<typeof EnvelopeLimit>) {
    await this.own(envelopes, u.id, id, 'Envelope');
    await this.db.insert(envelopeLimits).values({ envelopeId: id, month, ...b })
      .onConflictDoUpdate({ target: [envelopeLimits.envelopeId, envelopeLimits.month], set: b });
    return b;
  }

  @Delete('envelopes/:id') @HttpCode(204)
  async removeEnvelope(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string) {
    await this.own(envelopes, u.id, id, 'Envelope');
    await this.db.transaction(async (t) => {
      await t.update(envelopes).set({ deletedAt: new Date() }).where(eq(envelopes.id, id));
      await t.update(tx).set({ envelopeId: null }).where(eq(tx.envelopeId, id));
      await t.delete(wordRules).where(eq(wordRules.envelopeId, id));
    });
  }

  @Post('transactions')
  async addTransaction(@CurrentUser() u: SessionUser, @Body(new ZodPipe(TransactionCreate)) b: z.infer<typeof TransactionCreate>) {
    if (b.envelopeId) await this.own(envelopes, u.id, b.envelopeId, 'Envelope');
    return this.db.transaction(async (t) => {
      const [row] = await t.insert(tx).values({ ...b, userId: u.id, source: 'manual' }).onConflictDoNothing().returning(TX);
      if (!row) {
        await this.own(tx, u.id, b.id, 'Transaction');
        return (await t.select(TX).from(tx).where(eq(tx.id, b.id)))[0];
      }
      await track(t, u.id, 'transaction', row.id, row);
      return row;
    });
  }

  // Picking an envelope can teach a word rule, which also files everything from that payee still waiting for an envelope.
  @Patch('transactions/:id')
  async updateTransaction(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(TransactionPatch)) b: z.infer<typeof TransactionPatch>) {
    await this.own(tx, u.id, id, 'Transaction');
    const [current] = await this.db.select(TX).from(tx).where(eq(tx.id, id));
    if (b.envelopeId) await this.own(envelopes, u.id, b.envelopeId, 'Envelope');
    return this.db.transaction(async (t) => {
      const { addRule, ...changes } = b;
      const [row] = Object.keys(changes).length ? await t.update(tx).set(changes).where(eq(tx.id, id)).returning(TX) : [current];
      const word = ruleWord(row!.payee);
      let filed: string[] = [];
      let rule = null;
      if (addRule && b.envelopeId && word) {
        rule = await this.saveRule(t, u.id, { id: crypto.randomUUID(), word, envelopeId: b.envelopeId });
        const unfiled = and(eq(tx.userId, u.id), isNull(tx.deletedAt), isNull(tx.envelopeId));
        const found = (await t.select(TX).from(tx).where(unfiled)).filter((x) => x.amountCents > 0 && x.payee.toLowerCase().includes(word));
        const others: typeof found = [];
        for (let i = 0; i < found.length; i += 1000) others.push(...await t.update(tx).set({ envelopeId: b.envelopeId }).where(and(unfiled, inArray(tx.id, found.slice(i, i + 1000).map((x) => x.id)))).returning(TX));
        for (const o of others) await track(t, u.id, 'transaction', o.id, o);
        filed = others.map((o) => o.id);
      }
      await track(t, u.id, 'transaction', id, row);
      return { transaction: row!, rule, filed };
    });
  }

  @Delete('transactions/:id') @HttpCode(204)
  async removeTransaction(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string) {
    await this.own(tx, u.id, id, 'Transaction');
    await this.db.transaction(async (t) => {
      await t.update(tx).set({ deletedAt: new Date() }).where(eq(tx.id, id));
      await track(t, u.id, 'transaction', id, null, 'delete');
    });
  }

  // CSV rows parsed in the browser. Without `commit` it only counts what would happen.
  @Post('money/import') @HttpCode(200)
  async import(@CurrentUser() u: SessionUser, @Body(new ZodPipe(MoneyImport)) b: z.infer<typeof MoneyImport>) {
    const rules = await this.db.select(RULE).from(wordRules).where(eq(wordRules.userId, u.id));
    const seen = new Map<string, number>();
    const env = await this.db.select({ id: envelopes.id, name: envelopes.name }).from(envelopes).where(and(eq(envelopes.userId, u.id), isNull(envelopes.deletedAt)));
    const card = b.account === 'Credit card';
    // On a card, money in is a payment from your bank, never income.
    const keyed = b.rows.filter((r) => !isMove(r.payee, r.category) && !(card && r.amountCents < 0)).map((r) => {
      const base = importKey(b.account, r);
      const n = (seen.get(base) ?? 0) + 1;
      seen.set(base, n);
      return { ...r, key: n > 1 ? `${base}#${n}` : base }; // two identical coffees on one day are both real
    });
    const importedBefore = async (db: Db | Tx) => new Set((await db.select({ k: tx.importKey }).from(tx).where(and(eq(tx.userId, u.id), isNotNull(tx.importKey)))).map((r) => r.k));
    const existing = await importedBefore(this.db);
    const fresh = keyed.filter((r) => !existing.has(r.key));
    const counts = {
      rows: b.rows.length, fresh: fresh.length, duplicates: keyed.length - fresh.length, moves: b.rows.length - keyed.length,
      income: fresh.filter((r) => r.amountCents < 0).length, uncategorized: fresh.filter((r) => r.amountCents > 0 && !envelopeFor(r, rules, env)).length, added: 0,
    };
    if (!b.commit || !fresh.length) return counts;
    await this.db.transaction(async (t) => {
      await takeTurns(t, u.id, 'money-import');
      const now = await importedBefore(t); // the same file, sent twice at once
      const rows = fresh.filter((r) => !now.has(r.key));
      for (let i = 0; i < rows.length; i += 500) {
        await t.insert(tx).values(rows.slice(i, i + 500).map((r) => ({
          id: crypto.randomUUID(), userId: u.id, date: r.date, payee: r.payee, amountCents: r.amountCents, account: b.account, source: 'csv' as const,
          importFile: b.file, importKey: r.key, envelopeId: r.amountCents > 0 ? envelopeFor(r, rules, env) : null,
        })));
      }
    });
    return { ...counts, added: fresh.length };
  }

  @Post('word-rules')
  async addRule(@CurrentUser() u: SessionUser, @Body(new ZodPipe(WordRuleCreate)) b: z.infer<typeof WordRuleCreate>) {
    await this.own(envelopes, u.id, b.envelopeId, 'Envelope');
    return this.db.transaction((t) => this.saveRule(t, u.id, b));
  }

  // One rule a word: teaching it again only changes the envelope.
  private async saveRule(t: Tx, userId: string, rule: { id: string; word: string; envelopeId: string }) {
    await takeTurns(t, userId, 'word-rule');
    const same = (await t.select(RULE).from(wordRules).where(eq(wordRules.userId, userId))).find((r) => r.word === rule.word);
    const [row] = same ? await t.update(wordRules).set({ envelopeId: rule.envelopeId }).where(eq(wordRules.id, same.id)).returning(RULE)
      : await t.insert(wordRules).values({ ...rule, userId }).returning(RULE);
    return row!;
  }

  @Delete('word-rules/:id') @HttpCode(204)
  async removeRule(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string) {
    await this.db.delete(wordRules).where(and(eq(wordRules.id, id), eq(wordRules.userId, u.id)));
  }

  @Post('subscriptions')
  async addSub(@CurrentUser() u: SessionUser, @Body(new ZodPipe(SubscriptionCreate)) b: z.infer<typeof SubscriptionCreate>) {
    const [row] = await this.db.insert(subscriptions).values({ ...b, userId: u.id }).onConflictDoNothing().returning(SUB);
    if (row) return row;
    await this.own(subscriptions, u.id, b.id, 'Subscription');
    return (await this.db.select(SUB).from(subscriptions).where(eq(subscriptions.id, b.id)))[0];
  }

  @Patch('subscriptions/:id')
  async updateSub(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(SubscriptionPatch)) b: z.infer<typeof SubscriptionPatch>) {
    await this.own(subscriptions, u.id, id, 'Subscription');
    return (await this.db.update(subscriptions).set(b).where(eq(subscriptions.id, id)).returning(SUB))[0];
  }

  @Delete('subscriptions/:id') @HttpCode(204)
  async removeSub(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string) {
    await this.own(subscriptions, u.id, id, 'Subscription');
    await this.db.update(subscriptions).set({ deletedAt: new Date() }).where(eq(subscriptions.id, id));
  }

  @Post('goals')
  async addGoal(@CurrentUser() u: SessionUser, @Body(new ZodPipe(GoalCreate)) b: z.infer<typeof GoalCreate>) {
    const [row] = await this.db.insert(savingsGoals).values({ ...b, userId: u.id }).onConflictDoNothing().returning(GOAL);
    if (row) return row;
    await this.own(savingsGoals, u.id, b.id, 'Goal');
    return (await this.db.select(GOAL).from(savingsGoals).where(eq(savingsGoals.id, b.id)))[0];
  }

  @Patch('goals/:id')
  async updateGoal(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(GoalPatch)) b: z.infer<typeof GoalPatch>) {
    await this.own(savingsGoals, u.id, id, 'Goal');
    return (await this.db.update(savingsGoals).set(b).where(eq(savingsGoals.id, id)).returning(GOAL))[0];
  }

  @Post('goals/:id/deposits')
  async deposit(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(GoalDeposit)) b: z.infer<typeof GoalDeposit>) {
    await this.own(savingsGoals, u.id, id, 'Goal');
    return this.db.transaction(async (t) => {
      const added = await t.insert(goalDeposits).values({ ...b, goalId: id, userId: u.id }).onConflictDoNothing().returning({ id: goalDeposits.id });
      if (!added.length) return (await t.select(GOAL).from(savingsGoals).where(eq(savingsGoals.id, id)))[0];
      const [goal] = await t.select(GOAL).from(savingsGoals).where(eq(savingsGoals.id, id)).for('update');
      const haveCents = goal!.haveCents + b.amountCents;
      if (haveCents < 0) throw new BadRequestException({ code: 'bad_request', message: 'That is more than the goal has' });
      const [row] = await t.update(savingsGoals).set({ haveCents }).where(eq(savingsGoals.id, id)).returning(GOAL);
      if (b.amountCents > 0) await payActivity(t, u.id, 'saving_day', b.date);
      return row;
    });
  }

  @Delete('goals/:id') @HttpCode(204)
  async removeGoal(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string) {
    await this.own(savingsGoals, u.id, id, 'Goal');
    await this.db.update(savingsGoals).set({ deletedAt: new Date() }).where(eq(savingsGoals.id, id));
  }

  @Post('wish')
  async addWish(@CurrentUser() u: SessionUser, @Body(new ZodPipe(WishCreate)) b: z.infer<typeof WishCreate>) {
    if (b.goalId) await this.own(savingsGoals, u.id, b.goalId, 'Goal');
    const [row] = await this.db.insert(wishItems).values({ ...b, tracking: Boolean(b.url && b.tracking), userId: u.id }).onConflictDoNothing().returning(WISH);
    if (row) {
      if (row.priceCents != null) {
        await this.db.insert(schema.wishPriceHistory).values({ itemId: row.id, priceCents: row.priceCents, currency: row.currency, source: 'manual' });
        await this.prices.evaluate(u.id, row.id);
      }
      return row;
    }
    await this.own(wishItems, u.id, b.id, 'Wish item');
    return (await this.db.select(WISH).from(wishItems).where(eq(wishItems.id, b.id)))[0];
  }

  @Patch('wish/:id')
  async updateWish(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(WishPatch)) b: z.infer<typeof WishPatch>) {
    await this.own(wishItems, u.id, id, 'Wish item');
    if (b.goalId) await this.own(savingsGoals, u.id, b.goalId, 'Goal');
    const [before] = await this.db.select({ priceCents: wishItems.priceCents, currency: wishItems.currency }).from(wishItems).where(eq(wishItems.id, id));
    const [row] = await this.db.update(wishItems).set({ ...b,
      ...(b.url !== undefined || (b.status && b.status !== 'wanted') ? {tracking:Boolean(b.url && b.tracking && (!b.status || b.status==='wanted')),trackingStatus:null,priceCheckedAt:null,trackingFailures:0,nextCheckAt:null} : {}),
      updatedAt: new Date() }).where(eq(wishItems.id, id)).returning(WISH);
    // A price typed in by hand counts like a checked one: it joins the history and the rules run.
    if (b.priceCents != null && b.priceCents !== before!.priceCents) {
      await this.db.insert(schema.wishPriceHistory).values({ itemId: id, priceCents: b.priceCents, currency: row!.currency, source: 'manual' });
      await this.prices.evaluate(u.id, id);
    }
    return row;
  }

  @Delete('wish/:id') @HttpCode(204)
  async removeWish(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string) {
    await this.own(wishItems, u.id, id, 'Wish item');
    await this.db.update(wishItems).set({ deletedAt: new Date() }).where(eq(wishItems.id, id));
  }

  // 404 unless the row is this user's and not deleted.
  private async own(table: typeof envelopes | typeof tx | typeof subscriptions | typeof savingsGoals | typeof wishItems, userId: string, id: string, what: string) {
    const [row] = await this.db.select({ id: table.id }).from(table as typeof envelopes).where(and(eq(table.id, id), eq(table.userId, userId), isNull(table.deletedAt)));
    if (!row) throw notFound(what);
  }
}
