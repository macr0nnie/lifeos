import 'reflect-metadata';
import { createHash, randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach } from 'vitest';
import { createDb, schema, SEALED, useDataKey } from '@lifeos/db';
// Compiled output: Vitest's compiler drops the decorator metadata Nest needs.
import { AppModule, configureApp, loadConfig } from '../dist/main';

export const ORIGIN = 'http://localhost:3000';
export const VAULT = join(tmpdir(), 'lifeos-test-vault');
export const PROJECT_FILES = join(tmpdir(), 'lifeos-test-project-files');
export const BACKUP_STATUS = join(tmpdir(), 'lifeos-test-backup-status');
const base = { BACKUP_STATUS_DIR: BACKUP_STATUS, DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://lifeos:lifeos@localhost:5432/lifeos_test', WEB_ORIGIN: ORIGIN, RP_ID: 'localhost', UPLOAD_DIR: join(tmpdir(), 'lifeos-test-uploads'), CONNECTION_SYNC: 'off', CONNECTIONS_KEY: Buffer.alloc(32, 7).toString('base64'), OBSIDIAN_VAULT_PATH: VAULT, PROJECT_FILES_PATH: PROJECT_FILES, PRICE_CHECKS: 'off' };
export const cfg = loadConfig(base as NodeJS.ProcessEnv);
useDataKey(Buffer.alloc(32, 9).toString('base64'));
export const { db, pool } = createDb(cfg.DATABASE_URL);

// An encrypted value never equals another one, so looking for it in the database would quietly find nothing.
pool.on('connect', (client) => {
  const query = client.query.bind(client) as (...a: unknown[]) => unknown;
  client.query = ((q: { text?: string } | string, values?: unknown[], ...rest: unknown[]) => {
    const where = (typeof q === 'string' ? q : q.text ?? '').split(' where ').slice(1).join(' ');
    for (const [, n] of where.matchAll(/\$(\d+)/g)) if (String(values?.[Number(n) - 1]).includes(SEALED) && values![Number(n) - 1] !== SEALED) throw new Error(`Compares an encrypted column: ${where}`);
    return query(q, values, ...rest);
  }) as typeof client.query;
});

// A fresh app per test file, and an empty database before every test.
export function useApp(env: Record<string, string> = {}) {
  const ref: { app: INestApplication } = {} as never;
  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule.create(loadConfig({ ...base, ...env } as NodeJS.ProcessEnv), db)] }).compile();
    ref.app = configureApp(mod.createNestApplication());
    await ref.app.init();
  });
  beforeEach(async () => {
    await db.execute(sql`truncate users, connections, media_items, sessions, passkeys, auth_challenges, idempotency_keys, sync_changes, password_credentials cascade`);
  });
  afterAll(async () => {
    await ref.app.close();
    await pool.end();
  });
  return ref;
}

// Signs a user in the way a finished passkey login would: a session row and its cookie.
export async function signedInUser(name = 'Ronnie') {
  const [u] = await db.insert(schema.users).values({ displayName: name }).returning();
  const token = randomBytes(32).toString('base64url');
  await db.insert(schema.sessions).values({ tokenHash: createHash('sha256').update(token).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3_600_000) });
  return { user: u!, cookie: `lifeos_session=${token}` };
}
