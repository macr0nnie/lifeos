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

test('sign in with a username and password, remembered or not', async ({ page, context, browser }) => {
  const db = pool();
  await db.query('delete from passkeys');
  await addAuthenticator(context, page);
  await page.goto('/login');
  await page.getByRole('button', { name: 'Create passkey' }).click();
  await expect(page.getByRole('button', { name: /^Account/ })).toBeVisible();

  // A password can be added after the passkey is shown.
  await page.goto('/settings/account');
  await page.getByRole('button', { name: 'Add a password' }).click();
  await page.getByLabel('Username').fill('Ronnie');
  await page.getByLabel('New password', { exact: true }).fill('four small green boats');
  await page.getByLabel('New password again').fill('four small green boats');
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page.getByText('Username ronnie and a password, or a passkey.')).toBeVisible();
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/account.png` });

  const phone = await browser.newContext();
  const tab = await phone.newPage();
  const session = async () => (await phone.cookies()).find((c) => c.name === 'lifeos_session');
  await tab.goto('/login');
  await tab.getByLabel('Username').fill('ronnie');
  await tab.getByLabel('Password').fill('not this one');
  await tab.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(tab.getByRole('alert').filter({ hasText: 'Wrong username or password' })).toBeVisible();
  await tab.getByLabel('Password').fill('four small green boats');
  await expect(tab.getByLabel('Remember me on this device')).toBeChecked();
  if (process.env.SHOT) await tab.screenshot({ path: `${process.env.SHOT}/sign-in.png` });
  await tab.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(tab.getByRole('button', { name: 'Account: Ronnie' })).toBeVisible();
  expect((await session())!.expires).toBeGreaterThan(Date.now() / 1000 + 29 * 86_400);

  // Signed out in the middle of something: the password works there too, and the username is still filled in.
  await tab.goto('/tasks');
  await phone.clearCookies();
  await tab.getByLabel('New task').fill('Water the plants');
  await tab.getByLabel('New task').press('Enter');
  const alert = tab.getByRole('alert').filter({ hasText: "You're signed out" });
  await alert.getByRole('button', { name: 'Use my password' }).click();
  await expect(alert.getByLabel('Username')).toHaveValue('ronnie');
  await alert.getByLabel('Password').fill('four small green boats');
  await alert.getByLabel('Remember me on this device').uncheck();
  await alert.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(alert).toHaveCount(0);
  await expect(tab.getByLabel('New task')).toHaveValue('Water the plants');
  expect((await session())!.expires).toBe(-1);
  await phone.clearCookies();
  await tab.goto('/login');
  await expect(tab.getByLabel('Username')).toHaveValue('');
  await phone.close();

  await db.end();
});
