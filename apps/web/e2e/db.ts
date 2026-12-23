import { createHash, randomBytes } from 'node:crypto';
import { Pool } from 'pg';
import type { BrowserContext, Page, Request } from '@playwright/test';

export const pool = () => new Pool({ connectionString: process.env.E2E_DATABASE_URL ?? 'postgres://lifeos:lifeos@localhost:5432/lifeos_e2e' });

// Signs the browser in as a fresh user, the way a finished passkey login would.
export async function signIn(context: BrowserContext, name = 'Tester') {
  const db = pool();
  const { rows } = await db.query<{ id: string }>('insert into users (display_name) values ($1) returning id', [name]);
  const token = randomBytes(32).toString('base64url');
  await db.query("insert into sessions (token_hash, user_id, expires_at) values ($1, $2, now() + interval '1 hour')", [createHash('sha256').update(token).digest('hex'), rows[0]!.id]);
  await db.end();
  await context.addCookies([{ name: 'lifeos_session', value: token, url: 'http://localhost:3000' }]);
  context.pages().forEach(saveBeforeLeaving);
  context.on('page', saveBeforeLeaving);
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
