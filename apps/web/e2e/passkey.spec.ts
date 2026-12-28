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
