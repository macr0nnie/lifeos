import { expect, test } from '@playwright/test';
import type { ConnectionList } from '@lifeos/shared';
import { signIn } from './db';

const empty: ConnectionList = {
  isOwner: false, googleReady: false, keySet: true, connections: [], managedConnections: true,
  disabledProviders: ['googlehealth', 'bookorbit', 'obsidian'],
  catalogs: { tmdb: 'available', rawg: 'unavailable', pixabay: 'error', pexels: 'unavailable' },
};

test('hosted members see catalog and OAuth readiness instead of shared API keys', async ({ page, context }) => {
  await signIn(context, 'Member');
  await page.setViewportSize({ width: 390, height: 844 });
  let googleReady = false;
  await page.route('**/api/v1/connections', r => r.fulfill({ json: { ...empty, googleReady } }));
  await page.route('**/api/v1/connections/google/sign-in', r => r.fulfill({ json: { url: 'https://accounts.google.com/o/oauth2/v2/auth?state=fixture' } }));
  await context.route('https://accounts.google.com/**', r => r.fulfill({ contentType: 'text/html', body: '<h1>Provider sign-in fixture</h1>' }));

  await page.goto('/settings/connections');
  const google = page.getByRole('region', { name: 'Google Calendar', exact: true });
  await expect(google.getByText('Awaiting administrator')).toBeVisible();
  await expect(google.getByRole('button', { name: 'Sign in with Google Calendar' })).toBeDisabled();
  await expect(google.getByLabel('Client ID')).toHaveCount(0);
  const tmdb = page.getByRole('region', { name: 'TMDB', exact: true });
  await expect(tmdb.getByText('Available')).toBeVisible();
  await expect(tmdb.getByRole('button', { name: /Connect|Replace|Sync now/ })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'RAWG', exact: true }).getByText('Awaiting administrator')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Pixabay', exact: true }).getByText('Needs administrator attention')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Google Health', exact: true }).getByText('Unavailable')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Steam', exact: true }).getByText('Requires your personal key')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  await page.screenshot({ path: test.info().outputPath('hosted-member-mobile.png'), fullPage: true });
  googleReady = true;
  await page.reload();
  await google.getByRole('button', { name: 'Sign in with Google Calendar' }).click();
  await expect(page.getByRole('heading', { name: 'Provider sign-in fixture' })).toBeVisible();
});

test('hosted administrator saves shared Google setup without authorizing their personal account', async ({ page, context }) => {
  await signIn(context, 'Administrator');
  await page.setViewportSize({ width: 1440, height: 900 });
  let configured = false, signInRequests = 0;
  await page.route('**/api/v1/connections', r => r.fulfill({ json: {
    ...empty, isOwner: true, googleReady: configured, connections: configured ? [{ provider: 'google', status: 'setup', url: null, lastSyncAt: null, lastError: null, playlistId: null }] : [],
  } }));
  await page.route('**/api/v1/connections/google', async r => {
    expect(r.request().method()).toBe('PUT');
    configured = true;
    await r.fulfill({ json: { provider: 'google', status: 'setup' } });
  });
  await page.route('**/api/v1/connections/google/sign-in', r => {
    signInRequests++;
    return r.fulfill({ json: { url: 'https://accounts.google.com/o/oauth2/v2/auth?state=fixture' } });
  });
  await page.goto('/settings/connections');
  const google = page.getByRole('region', { name: 'Google Calendar', exact: true });
  await google.getByRole('button', { name: 'Set up Google Calendar' }).click();
  await google.getByLabel('Client ID').fill('example-app.apps.googleusercontent.com');
  await google.getByLabel('Client secret').fill('GOCSPX-example-only');
  await google.getByRole('button', { name: 'Save setup' }).click();
  await expect(google.getByText('Not signed in yet')).toBeVisible();
  await expect(google.getByRole('button', { name: 'Sign in with Google Calendar' })).toBeEnabled();
  expect(signInRequests).toBe(0);
  await expect(page).toHaveURL(/\/settings\/connections$/);
  await page.screenshot({ path: test.info().outputPath('hosted-admin-desktop.png'), fullPage: true });
});
