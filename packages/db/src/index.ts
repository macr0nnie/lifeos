import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

export * as schema from './schema';
export { checkDataKey, encryptOldData } from './encrypt';
export { isSealedFile, openFile, openSecret, SEALED, sealFile, sealSecret, useDataKey } from './sealed';
export type Db = NodePgDatabase<typeof schema>;

export function createDb(url: string): { db: Db; pool: Pool } {
  const pool = new Pool({ connectionString: url, max: 10 });
  return { db: drizzle(pool, { schema }), pool };
}
