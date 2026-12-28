import { schema, type Db } from '@lifeos/db';
import { ACTIVITY_XP, XP_RULE_VERSION, type IsoDate } from '@lifeos/shared';
import type { Tx } from './sync';

// Pays once per source ("task_done:<id>") and returns what was paid.
export async function payXp(db: Tx | Db, userId: string, attribute: string, amount: number, sourceKey: string) {
  const paid = await db.insert(schema.xpLedger)
    .values({ userId, attribute, amount, reason: sourceKey.split(':')[0]!, sourceKey, ruleVersion: XP_RULE_VERSION })
    .onConflictDoNothing().returning({ amount: schema.xpLedger.amount });
  return paid.length ? amount : 0;
}

// `source` is a day for the *_day activities, so logging twice in a day pays once.
export const payActivity = (db: Tx | Db, userId: string, activity: keyof typeof ACTIVITY_XP, source: IsoDate | string) =>
  payXp(db, userId, ACTIVITY_XP[activity].attribute, ACTIVITY_XP[activity].amount, `${activity}:${source}`);
