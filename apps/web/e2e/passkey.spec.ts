import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { pool, skipWelcome } from './db';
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

test('first run: create a passkey, sign out, sign back in', { tag: '@critical' }, async ({ page, context }) => {
  await addAuthenticator(context, page);
  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Set up LifeOS' })).toBeVisible();

  await page.getByLabel('Your name').fill('Ronnie');
  await page.getByRole('button', { name: 'Create passkey' }).click();
  await skipWelcome(page);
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
  await skipWelcome(friend);
  await friend.getByRole('button', { name: 'Account: Sam' }).click();
  await expect(friend.getByRole('link', { name: 'People' })).toHaveCount(0);
  await friend.goto('/tasks');
  await expect(friend.getByRole('heading', { name: 'Tasks' })).toBeVisible();
  await expect(friend.getByText('Renew passport')).toHaveCount(0);
  await friend.goto('/settings/people');
  await expect(friend.getByRole('heading', { name: "This page doesn't exist" })).toBeVisible();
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
  await db.query("delete from passkeys; delete from users where id <> (select id from users order by created_at limit 1)");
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

  // Joining starts with saving a recovery key.
  const old = await browser.newContext();
  const lost = await old.newPage();
  await addAuthenticator(old, lost);
  await lost.goto(link);
  await lost.getByLabel('Your name').fill('Sam');
  await lost.getByRole('button', { name: 'Create passkey' }).click();
  await lost.getByRole('button', { name: 'Make my recovery key' }).click();
  const key = await lost.getByLabel('Recovery key').inputValue();
  for (const name of ['I saved it', 'Next', 'Next', 'Open LifeOS']) await lost.getByRole('button', { name, exact: true }).click();
  await expect(lost.getByRole('button', { name: 'Account: Sam' })).toBeVisible();
  if (process.env.SHOT) await lost.screenshot({ path: `${process.env.SHOT}/account.png` });

  const fresh = await browser.newContext();
  const friend = await fresh.newPage();
  friend.on('dialog', (d) => void d.accept());
  await addAuthenticator(fresh, friend);
  await friend.goto('/login');
  await friend.getByRole('button', { name: 'I can’t sign in' }).click();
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
  const { rows: [sam] } = await db.query<{ id: string }>('select id from users order by created_at desc limit 1');
  expect((await db.query('select id from passkeys where user_id = $1', [sam!.id])).rowCount).toBe(1);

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
  expect((await db.query('select id from users where id = $1', [sam!.id])).rowCount).toBe(0);
  await fresh.close();
  await db.end();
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

  // Someone else joins with a password and no passkey, and confirms with it.
  await page.goto('/settings/people');
  await page.getByRole('button', { name: 'Make a key' }).click();
  const theirs = await browser.newContext();
  const friend = await theirs.newPage();
  friend.on('dialog', (d) => void d.accept());
  await friend.goto(await page.getByLabel('Invite link').inputValue());
  await friend.getByRole('button', { name: 'Use a password instead' }).click();
  await friend.getByLabel('Your name').fill('Alex');
  await friend.getByLabel('Username').fill('alex');
  await friend.getByLabel('New password', { exact: true }).fill('seven quiet paper lamps');
  await friend.getByLabel('New password again').fill('seven quiet paper lamps');
  if (process.env.SHOT) await friend.screenshot({ path: `${process.env.SHOT}/join.png` });
  await friend.getByRole('button', { name: 'Create account' }).click();
  await skipWelcome(friend);
  await expect(friend.getByRole('button', { name: 'Account: Alex' })).toBeVisible();
  await friend.goto('/settings/account');
  await friend.getByRole('button', { name: 'Make a recovery key' }).click();
  await friend.getByLabel('Current password').fill('seven quiet paper lamps');
  await friend.getByRole('button', { name: 'Continue' }).click();
  await expect(friend.getByLabel('Recovery key')).toHaveValue(/^.{5}-.{5}-.{5}-.{5}$/);

  // Alex lost the password and the key: the owner makes a link, and Alex is told so.
  await page.goto('/settings/people');
  await page.getByRole('button', { name: 'Reset link for Alex' }).click();
  await page.getByLabel('Current password').fill('four small green boats');
  await page.getByRole('button', { name: 'Continue' }).click();
  const link = await page.getByLabel('Reset link', { exact: true }).inputValue();
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/reset-made.png` });
  await friend.context().clearCookies();
  await friend.goto('/privacy');
  await expect(friend.getByRole('heading', { name: 'Who can see it' })).toBeVisible();
  if (process.env.SHOT) await friend.screenshot({ path: `${process.env.SHOT}/privacy.png`, fullPage: true });
  await friend.goto(link);
  await expect(friend.getByRole('heading', { name: 'Choose a new password' })).toBeVisible();
  await friend.getByLabel('Username').fill('alex');
  await friend.getByLabel('New password', { exact: true }).fill('nine loud paper lamps');
  await friend.getByLabel('New password again').fill('nine loud paper lamps');
  await friend.getByRole('button', { name: 'Show what I type' }).first().click();
  await expect(friend.getByLabel('New password', { exact: true })).toHaveAttribute('type', 'text');
  if (process.env.SHOT) await friend.screenshot({ path: `${process.env.SHOT}/reset-used.png` });
  await friend.getByRole('button', { name: 'Save password' }).click();
  const told = friend.getByText('A reset link was made for your account');
  await expect(told).toBeVisible();
  await expect(friend.getByText('this device', { exact: false }).first()).toBeVisible();
  if (process.env.SHOT) await friend.screenshot({ path: `${process.env.SHOT}/devices.png` });
  await friend.getByRole('button', { name: 'Got it' }).click();
  await expect(told).toHaveCount(0);
  await friend.reload();
  await expect(friend.getByRole('heading', { name: 'Where you’re signed in' })).toBeVisible();
  await expect(told).toHaveCount(0);

  const { rows: [alex] } = await db.query<{ id: string }>('select id from users order by created_at desc limit 1');
  await friend.getByRole('button', { name: 'Delete my account…' }).click();
  await friend.getByLabel('Current password').fill('nine loud paper lamps');
  await friend.getByRole('button', { name: 'Continue' }).click();
  await expect(friend).toHaveURL(/\/login$/);
  expect((await db.query('select id from users where id = $1', [alex!.id])).rowCount).toBe(0);
  await theirs.close();
  await db.end();
});
