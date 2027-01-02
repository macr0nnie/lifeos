import { createHash, randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Pool } from 'pg';
import type { BrowserContext, Page, Request } from '@playwright/test';
import { BACKUP_STATUS_DIR } from '../playwright.config';

export const pool = () => new Pool({ connectionString: process.env.E2E_DATABASE_URL ?? 'postgres://lifeos:lifeos@localhost:5432/lifeos_e2e' });

// Signs the browser in as a fresh user, the way a finished passkey login would. The oldest account is the owner, so each one starts out older than the last.
export async function signIn(context: BrowserContext, name = 'Tester') {
  const db = pool();
  const { rows } = await db.query<{ id: string }>("insert into users (display_name, created_at) select $1, coalesce(min(created_at), now()) - interval '1 second' from users returning id", [name]);
  const token = randomBytes(32).toString('base64url');
  await db.query("insert into sessions (token_hash, user_id, expires_at) values ($1, $2, now() + interval '1 hour')", [createHash('sha256').update(token).digest('hex'), rows[0]!.id]);
  await db.end();
  await context.addCookies([{ name: 'lifeos_session', value: token, url: 'http://localhost:3000' }]);
  context.pages().forEach(saveBeforeLeaving);
  context.on('page', saveBeforeLeaving);
  return rows[0]!.id;
}

// The app shows a change before the server has it, so a test that reloads at once can read the old data.
// This makes reload and goto wait until every save has been answered and none has followed for a moment.
function saveBeforeLeaving(page: Page) {
  const saving = new Set<Request>();
  let changed = 0;
  const track = (r: Request, on: boolean) => { if (r.method() === 'GET') return; if (on) saving.add(r); else saving.delete(r); changed = Date.now(); };
  page.on('request', (r) => track(r, true));
  page.on('requestfinished', (r) => track(r, false));
  page.on('requestfailed', (r) => track(r, false));
  const saved = async () => {
    const giveUp = Date.now() + 5000;
    await page.waitForTimeout(50);
    while ((saving.size || Date.now() - changed < 100) && Date.now() < giveUp) await page.waitForTimeout(25);
  };
  const { reload, goto } = page;
  page.reload = async (...a) => { await saved(); return reload.apply(page, a); };
  page.goto = async (...a) => { await saved(); return goto.apply(page, a); };
}

/** A new account's welcome, without choosing anything. */
export async function skipWelcome(page: Page) {
  for (const name of ['Skip for now', 'Next', 'Next', 'Open LifeOS']) await page.getByRole('button', { name, exact: true }).click();
}

// What infra/backup.sh leaves after a finished backup.
export async function lastBackup(hoursAgo: number, copied = false) {
  await mkdir(BACKUP_STATUS_DIR, { recursive: true });
  await writeFile(join(BACKUP_STATUS_DIR, 'last.json'), JSON.stringify({ at: new Date(Date.now() - hoursAgo * 3_600_000).toISOString(), copied }));
}
