import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { pool } from './db';
import resetDb from './reset-db';

test.describe.configure({ mode: 'serial' });
// First run needs an empty site, whichever test files ran before this one.
test.beforeAll(resetDb);

test('pages cannot be framed by another site', async ({ request }) => {
  const res = await request.get('/login');
  expect(res.headers()['x-frame-options']).toBe('DENY');
  expect(res.headers()['content-security-policy']).toContain("frame-ancestors 'none'");
});

// Chromium's virtual authenticator stands in for a phone or security key.
async function addAuthenticator(context: BrowserContext, page: Page) {
  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true },
  });
}

test('first run: create a passkey, sign out, sign back in', async ({ page, context }) => {
  await addAuthenticator(context, page);
  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Set up LifeOS' })).toBeVisible();

  await page.getByLabel('Your name').fill('Ronnie');
  await page.getByRole('button', { name: 'Create passkey' }).click();
  await expect(page.getByRole('complementary', { name: 'Pages' }).getByText('Ronnie')).toBeVisible();

  await page.getByRole('complementary', { name: 'Pages' }).getByRole('link', { name: 'Tasks' }).click();
  await expect(page.getByRole('heading', { name: 'Tasks' })).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Pages' }).getByRole('link', { name: 'Tasks' })).toHaveAttribute('aria-current', 'page');

  await page.getByRole('button', { name: /^Account/ }).click();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();

  await page.getByRole('button', { name: 'Sign in with a passkey' }).click();
  await expect(page.getByRole('complementary', { name: 'Pages' }).getByText('Ronnie')).toBeVisible();
});

test('a second visitor cannot create an account', async ({ request }) => {
  const res = await request.post('/api/v1/auth/register/options', {
    headers: { origin: 'http://localhost:3000' },
    data: { displayName: 'Intruder' },
  });
  expect(res.status()).toBe(403);
});

test('moved to a new address: with the old passkey removed, a new one opens the same account', async ({ page, context, request }) => {
  const db = pool();
  await db.query('delete from passkeys');
  await addAuthenticator(context, page);
  await page.goto('/login');
  await page.getByRole('button', { name: 'Create passkey' }).click();
  await expect(page.getByRole('complementary', { name: 'Pages' }).getByText('Ronnie')).toBeVisible();
  expect((await db.query('select id from users')).rowCount).toBe(1);
  await db.end();

  const res = await request.post('/api/v1/auth/register/options', { headers: { origin: 'http://localhost:3000' }, data: { displayName: 'Intruder' } });
  expect(res.status()).toBe(403);
});

test('expired session: sign in again on the same page without losing what was typed', async ({ page, context }) => {
  const db = pool();
  await db.query('delete from passkeys');
  await db.end();
  await addAuthenticator(context, page);
  await page.goto('/login');
  await page.getByRole('button', { name: 'Create passkey' }).click();
  await page.getByRole('complementary', { name: 'Pages' }).getByRole('link', { name: 'Tasks' }).click();

  const input = page.getByLabel('New task');
  await expect(input).toBeVisible();
  await context.clearCookies();
  await input.fill('Renew passport');
  await input.press('Enter');
  const alert = page.getByRole('alert').filter({ hasText: "You're signed out" });
  await expect(alert).toBeVisible();
  await expect(input).toHaveValue('Renew passport');

  await alert.getByRole('button', { name: 'Sign in' }).click();
  await expect(alert).toHaveCount(0);
  await expect(input).toHaveValue('Renew passport');
  await page.waitForTimeout(1000); // SubmitGuard drops the same text sent twice within a second
  await input.press('Enter');
  await expect(page.getByRole('button', { name: 'Complete Renew passport' }).first()).toBeVisible();
});

test('an invited person makes their own account with a key that works once', async ({ page, context, browser }) => {
  const db = pool();
  await db.query('delete from passkeys');
  await addAuthenticator(context, page);
  await page.goto('/login');
  await page.getByRole('button', { name: 'Create passkey' }).click();
  await page.getByRole('button', { name: /^Account/ }).click();
  await page.getByRole('link', { name: 'People' }).click();
  await page.getByRole('button', { name: 'Make a key' }).click();
  const link = await page.getByLabel('Invite link').inputValue();
  await expect(page.getByRole('button', { name: 'Withdraw' })).toBeVisible();
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/invite.png` });

  const theirs = await browser.newContext();
  const friend = await theirs.newPage();
  await addAuthenticator(theirs, friend);
  await friend.goto(link);
  await expect(friend.getByRole('heading', { name: 'Join LifeOS' })).toBeVisible();
  await friend.getByLabel('Your name').fill('Sam');
  if (process.env.SHOT) await friend.screenshot({ path: `${process.env.SHOT}/join.png` });
  await friend.getByRole('button', { name: 'Create passkey' }).click();
  await friend.getByRole('button', { name: 'Account: Sam' }).click();
  await expect(friend.getByRole('link', { name: 'People' })).toHaveCount(0);
  await friend.goto('/tasks');
  await expect(friend.getByRole('heading', { name: 'Tasks' })).toBeVisible();
  await expect(friend.getByText('Renew passport')).toHaveCount(0);
  await friend.goto('/settings/people');
  await expect(friend.getByText(/not found|could not be found|doesn’t exist/i).first()).toBeVisible();
  await expect(friend.getByRole('button', { name: 'Make a key' })).toHaveCount(0);
  await friend.goto('/notes');
  await expect(friend.getByText('only its owner can use it')).toBeVisible();
  expect((await db.query('select id from users')).rowCount).toBe(2);
  await db.end();
  await theirs.close();

  const again = await (await browser.newContext()).newPage();
  await again.goto(link);
  await again.getByRole('button', { name: 'Create passkey' }).click();
  await expect(again.getByRole('alert').filter({ hasText: 'already used' })).toBeVisible();
  await again.context().close();
});

test('people keep control of their own account', async ({ page, context, browser }) => {
  page.on('dialog', (d) => void d.accept());
  const db = pool();
  await db.query("delete from passkeys; delete from users where display_name = 'Sam'");
  await addAuthenticator(context, page);
  await page.goto('/login');
  await page.getByRole('button', { name: 'Create passkey' }).click();
  await expect(page.getByRole('button', { name: /^Account/ })).toBeVisible();
  await page.goto('/settings/account');
  await expect(page.getByRole('link', { name: 'Download' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Delete my account…' })).toHaveCount(0);
  await page.goto('/settings/people');
  await page.getByRole('button', { name: 'Make a key' }).click();
  const link = await page.getByLabel('Invite link').inputValue();

  // Joining ends on the account page, where they save a recovery key.
  const old = await browser.newContext();
  const lost = await old.newPage();
  await addAuthenticator(old, lost);
  await lost.goto(link);
  await lost.getByLabel('Your name').fill('Sam');
  await lost.getByRole('button', { name: 'Create passkey' }).click();
  await lost.getByRole('button', { name: 'Make a recovery key' }).click();
  const key = await lost.getByLabel('Recovery key').inputValue();
  if (process.env.SHOT) await lost.screenshot({ path: `${process.env.SHOT}/account.png` });

  const fresh = await browser.newContext();
  const friend = await fresh.newPage();
  friend.on('dialog', (d) => void d.accept());
  await addAuthenticator(fresh, friend);
  await friend.goto('/login');
  await friend.getByRole('button', { name: 'I lost my passkey' }).click();
  await friend.getByLabel('Your recovery key').fill(key);
  if (process.env.SHOT) await friend.screenshot({ path: `${process.env.SHOT}/recover.png` });
  await friend.getByRole('button', { name: 'Create passkey' }).click();
  await expect(friend.getByRole('button', { name: 'Account: Sam' })).toBeVisible();
  await expect(friend.getByRole('button', { name: 'Make a recovery key' })).toBeVisible();
  await lost.goto('/tasks');
  await expect(lost).toHaveURL(/\/login$/);
  await lost.getByRole('button', { name: 'Sign in with a passkey' }).click();
  await expect(lost.getByRole('alert').filter({ hasText: 'Unknown passkey' })).toBeVisible();
  await old.close();
  expect((await db.query("select p.id from passkeys p join users u on u.id = p.user_id where u.display_name = 'Sam'")).rowCount).toBe(1);

  await page.goto('/settings/people');
  await page.getByRole('button', { name: 'Stop account' }).click();
  await expect(page.getByRole('button', { name: 'Turn back on' })).toBeVisible();
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/people.png` });
  await friend.goto('/tasks');
  await expect(friend).toHaveURL(/\/login$/);
  await friend.getByRole('button', { name: 'Sign in with a passkey' }).click();
  await expect(friend.getByRole('alert').filter({ hasText: 'This account is stopped' })).toBeVisible();
  await page.getByRole('button', { name: 'Turn back on' }).click();
  await expect(page.getByRole('button', { name: 'Stop account' })).toBeVisible();
  await friend.getByRole('button', { name: 'Sign in with a passkey' }).click();
  await expect(friend.getByRole('button', { name: 'Account: Sam' })).toBeVisible();

  await friend.goto('/settings/account');
  const download = friend.waitForEvent('download');
  await friend.getByRole('link', { name: 'Download' }).click();
  expect((await download).suggestedFilename()).toBe('lifeos-data.zip');
  await friend.getByRole('button', { name: 'Delete my account…' }).click();
  await expect(friend).toHaveURL(/\/login$/);
  expect((await db.query("select id from users where display_name = 'Sam'")).rowCount).toBe(0);
  await fresh.close();
  await db.end();
});
