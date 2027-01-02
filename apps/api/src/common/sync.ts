import { sql } from 'drizzle-orm';
import { schema, type Db } from '@lifeos/db';

export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

// Records each write for the phone's sync in Phase 2.
export const track = (tx: Tx | Db, userId: string, entity: string, entityId: string, payload: unknown, op: 'upsert' | 'delete' = 'upsert') =>
  tx.insert(schema.syncChanges).values({ userId, entity, entityId, op, payload });

/** Makes writes of one kind take turns until the transaction ends. Encrypted values can't have a unique index, so this keeps two at once from adding the same thing. */
export const takeTurns = (tx: Tx, userId: string, what: string) => tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`${userId}:${what}`}, 0))`);
