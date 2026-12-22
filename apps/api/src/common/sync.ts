import { schema, type Db } from '@lifeos/db';

export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

// Records each write for the phone's sync in Phase 2.
export const track = (tx: Tx | Db, userId: string, entity: string, entityId: string, payload: unknown, op: 'upsert' | 'delete' = 'upsert') =>
  tx.insert(schema.syncChanges).values({ userId, entity, entityId, op, payload });
