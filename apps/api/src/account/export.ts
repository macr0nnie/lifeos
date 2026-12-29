import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { crc32 } from 'node:zlib';
import { eq, getTableColumns, getTableName, inArray, is } from 'drizzle-orm';
import { PgTable, type PgColumn } from 'drizzle-orm/pg-core';
import { schema, type Db } from '@lifeos/db';

const { attachments, connections, envelopeLimits, envelopes, routineLog, routines, users, wishItems, wishPriceHistory } = schema;

/** Left out: sign-in records, copies of changes and answers that LifeOS keeps for itself, and rules that belong to no one. */
export const NOT_EXPORTED: PgTable[] = [schema.passkeys, schema.passwordCredentials, schema.sessions, schema.authChallenges, schema.idempotencyKeys, schema.syncChanges, schema.rewardRules];
/** Rows that belong to a person only through another table. */
const THROUGH = [
  { table: routineLog, by: routineLog.routineId, parent: routines },
  { table: envelopeLimits, by: envelopeLimits.envelopeId, parent: envelopes },
  { table: wishPriceHistory, by: wishPriceHistory.itemId, parent: wishItems },
];

export async function accountData(db: Db, userId: string) {
  const data: Record<string, unknown[]> = { users: await db.select().from(users).where(eq(users.id, userId)) };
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

/** data.json and the uploaded files as one zip, one file in memory at a time. */
export async function* accountZip(db: Db, uploadDir: string, userId: string): AsyncGenerator<Buffer> {
  const zip = new Zip();
  yield* zip.add('data.json', Buffer.from(JSON.stringify(await accountData(db, userId), null, 2)));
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

// Files are stored as they are: uploads are mostly images and PDFs, which hardly shrink.
// shortcut: plain zip stops at 4 GB and 65,535 files, and fails loudly there; switch to zip64 when someone gets near it.
class Zip {
  private offset = 0;
  private readonly index: Buffer[] = [];

  *add(name: string, bytes: Buffer) {
    const utf8 = Buffer.from(name);
    // Version 2.0, UTF-8 names, not compressed, dated 1 January 1980 (the format's zero).
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0);
    common.writeUInt16LE(0x800, 2);
    common.writeUInt16LE(0x21, 8);
    common.writeUInt32LE(crc32(bytes), 10);
    common.writeUInt32LE(bytes.length, 14);
    common.writeUInt32LE(bytes.length, 18);
    common.writeUInt16LE(utf8.length, 22);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    common.copy(entry, 6);
    entry.writeUInt32LE(this.offset, 42);
    this.index.push(entry, utf8);
    this.offset += 30 + utf8.length + bytes.length;
    yield Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), common, utf8]);
    yield bytes;
  }

  end() {
    const index = Buffer.concat(this.index);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(this.index.length / 2, 8);
    end.writeUInt16LE(this.index.length / 2, 10);
    end.writeUInt32LE(index.length, 12);
    end.writeUInt32LE(this.offset, 16);
    return Buffer.concat([index, end]);
  }
}
