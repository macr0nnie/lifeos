import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { eq, getTableColumns, getTableName, inArray, is } from 'drizzle-orm';
import { PgTable, type PgColumn } from 'drizzle-orm/pg-core';
import { schema, type Db } from '@lifeos/db';
import { spreadsheet } from './spreadsheet';
import { Zip } from './zip';

const { attachments, connections, envelopeLimits, envelopes, routineLog, routines, users, wishItems, wishPriceHistory } = schema;

/** Left out: sign-in records, copies of changes and answers that LifeOS keeps for itself, and rules that belong to no one. */
export const NOT_EXPORTED: PgTable[] = [schema.passkeys, schema.passwordCredentials, schema.googleIdentities, schema.googleLoginFlows, schema.sessions, schema.authChallenges, schema.idempotencyKeys, schema.syncChanges, schema.rewardRules];
/** Rows that belong to a person only through another table. */
const THROUGH = [
  { table: routineLog, by: routineLog.routineId, parent: routines },
  { table: envelopeLimits, by: envelopeLimits.envelopeId, parent: envelopes },
  { table: wishPriceHistory, by: wishPriceHistory.itemId, parent: wishItems },
];

export type AccountData = Record<string, Record<string, unknown>[]>;

export async function accountData(db: Db, userId: string) {
  const data: AccountData = { users: await db.select().from(users).where(eq(users.id, userId)) };
  for (const { table, by, parent } of THROUGH) {
    data[getTableName(table)] = await db.select().from(table).where(inArray(by, db.select({ id: parent.id }).from(parent).where(eq(parent.userId, userId))));
  }
  for (const table of Object.values(schema)) {
    if (!is(table, PgTable) || NOT_EXPORTED.includes(table)) continue;
    const columns: Record<string, PgColumn> = { ...getTableColumns(table) };
    if (!columns.userId) continue;
    if (table === connections) delete columns.secret;
    if (table === attachments) delete columns.storagePath;
    data[getTableName(table)] = await db.select(columns).from(table).where(eq(columns.userId, userId));
  }
  return data;
}

/** A spreadsheet to read, data.json with everything, and the uploaded files as one zip, one file in memory at a time. */
export async function* accountZip(db: Db, uploadDir: string, userId: string): AsyncGenerator<Buffer> {
  const zip = new Zip();
  const data = await accountData(db, userId);
  yield* zip.add('LifeOS.xlsx', spreadsheet(data));
  yield* zip.add('data.json', Buffer.from(JSON.stringify(data, null, 2)));
  const files = await db.select({ id: attachments.id, fileName: attachments.fileName, path: attachments.storagePath }).from(attachments).where(eq(attachments.userId, userId));
  for (const f of files) {
    const bytes = await readFile(join(uploadDir, f.path)).catch((e: NodeJS.ErrnoException) => {
      if (e.code === 'ENOENT') return null;
      throw e;
    });
    if (bytes) yield* zip.add(`files/${f.id}-${f.fileName.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')}`, bytes);
  }
  yield zip.end();
}
