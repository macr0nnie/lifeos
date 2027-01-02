import { setTimeout as wait } from 'node:timers/promises';
import { and, eq, getTableColumns, is, isNotNull, or, sql, type SQL } from 'drizzle-orm';
import { getTableConfig, PgCustomColumn, PgTable, type PgColumn } from 'drizzle-orm/pg-core';
import type { Db } from './index';
import * as schema from './schema';
import { SEALED } from './sealed';

const BATCH = 200;
const NOT_SEALED: Record<string, (c: PgColumn) => SQL> = {
  text: (c) => sql`not starts_with(${c}, ${SEALED})`,
  jsonb: (c) => sql`not starts_with(${c} #>> '{}', ${SEALED})`,
  'text[]': (c) => sql`not starts_with(${c}[1], ${SEALED})`, // null, so left alone, for an empty list
};

/** Refuses a key that this database was not saved with. Run it before anything is read or written. */
export async function checkDataKey(db: Db) {
  await db.transaction(async (tx) => {
    await tx.execute(sql`lock table ${schema.dataKeyCheck} in exclusive mode`);
    if (!(await tx.select().from(schema.dataKeyCheck)).length) await tx.insert(schema.dataKeyCheck).values({ word: 'LifeOS' }); // reading it with another key fails
  });
}

/** Encrypts what was saved before LifeOS did that. It works beside normal use and can stop at any point: both forms can be read. Answers how many rows it changed. */
export async function encryptOldData(db: Db) {
  let total = 0;
  for (const table of Object.values(schema)) {
    if (!is(table, PgTable)) continue;
    const { name, primaryKeys } = getTableConfig(table);
    const columns: Record<string, PgColumn> = getTableColumns(table);
    const key = primaryKeys[0]?.columns.map((c) => c.name);
    const ids = Object.keys(columns).filter((k) => (key ? key.includes(columns[k]!.name) : columns[k]!.primary));
    const sealed = Object.keys(columns).filter((k) => is(columns[k], PgCustomColumn) && columns[k].getSQLType() in NOT_SEALED);
    if (!sealed.length || !ids.length) continue;
    const old = or(...sealed.map((k) => and(isNotNull(columns[k]!), NOT_SEALED[columns[k]!.getSQLType()]!(columns[k]!))))!;
    const only = <T>(keys: string[], from: Record<string, T>) => Object.fromEntries(keys.map((k) => [k, from[k]!]));
    let changed = 0;
    for (;;) {
      const rows = await db.transaction(async (tx) => {
        // Locked while it is rewritten, so a save made at the same moment is never undone. A row in use waits for the next round.
        const found = await tx.select(only([...ids, ...sealed], columns)).from(table).where(old).limit(BATCH).for('update', { skipLocked: true });
        for (const row of found) await tx.update(table).set(only(sealed, row)).where(and(...ids.map((k) => eq(columns[k]!, row[k]))));
        return found.length;
      });
      changed += rows;
      if (rows) continue;
      if (!(await db.select({ one: sql`1` }).from(table).where(old).limit(1)).length) break;
      await wait(1000);
    }
    // An update leaves the old row in the database's files until they are rewritten.
    if (changed) await db.execute(sql`vacuum full ${sql.identifier(name)}`);
    total += changed;
  }
  return total;
}
