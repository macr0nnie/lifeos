import { createHash, randomBytes } from 'node:crypto';
import { Pool } from 'pg';
import type { BrowserContext } from '@playwright/test';

export const pool = () => new Pool({ connectionString: process.env.E2E_DATABASE_URL ?? 'postgres://lifeos:lifeos@localhost:5432/lifeos_e2e' });

// Signs the browser in as a fresh user, the way a finished passkey login would.
export async function signIn(context: BrowserContext, name = 'Tester') {
  const db = pool();
  const { rows } = await db.query<{ id: string }>('insert into users (display_name) values ($1) returning id', [name]);
  const token = randomBytes(32).toString('base64url');
  await db.query("insert into sessions (token_hash, user_id, expires_at) values ($1, $2, now() + interval '1 hour')", [createHash('sha256').update(token).digest('hex'), rows[0]!.id]);
  await db.end();
  await context.addCookies([{ name: 'lifeos_session', value: token, url: 'http://localhost:3000' }]);
}
