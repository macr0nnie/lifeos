import { expect, test } from '@playwright/test';
import { signIn } from './db';

// Recorded results stand in for Kitsu and TMDB; tests never call the real services.
const SEVERANCE = { source: 'tmdb', externalId: 'movie:201', kind: 'film', title: 'Severance', year: 2006, total: null, coverUrl: null, summary: 'A team-building trip goes wrong.' };
test.beforeEach(async ({ context }) => {
  await signIn(context);
  await context.route('**/api/v1/downtime/search?*', (r) => r.fulfill({ json: { results: r.request().url().includes('severance') ? [SEVERANCE] : [], problems: [] } }));
});

test('downtime: type a title, pick a list, rate it on the card', async ({ page }) => {
  await page.goto('/downtime');
  const title = page.getByLabel('Title', { exact: true });
  const result = page.getByRole('region', { name: 'Add a title' }).getByRole('article', { name: 'Severance' });
  await title.fill('severance');
  await expect(result.getByText('A team-building trip goes wrong.')).toBeVisible();
  await result.getByRole('button', { name: 'Watched' }).click();
  const card = page.getByRole('region', { name: 'Films' }).getByRole('article', { name: 'Severance' });
  await card.getByRole('button', { name: '8 out of 10' }).click();
  await expect(card.getByRole('button', { name: '8 out of 10' })).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(card.getByRole('button', { name: '8 out of 10' })).toHaveAttribute('aria-pressed', 'true');
  await expect(card.getByRole('button', { name: '9 out of 10' })).toHaveAttribute('aria-pressed', 'false');
  await title.fill('severance');
  await expect(result.getByRole('button', { name: 'Watched' })).toHaveAttribute('aria-pressed', 'true');
});

test('downtime: a book keeps its page, a game has nothing to count', async ({ page }) => {
  await page.goto('/downtime');
  const byHand = page.getByRole('group', { name: 'Add by hand' });
  for (const [title, kind, list] of [['The Quiet Orchard', 'Book', 'Reading'], ['Moss Kart', 'Game', 'Playing']] as const) {
    await page.getByLabel('Title', { exact: true }).fill(title);
    await byHand.getByRole('button', { name: kind }).click();
    const card = page.getByRole('region', { name: `${kind}s`, exact: true }).getByRole('article', { name: title });
    await card.getByRole('button', { name: `About ${title}` }).hover();
    await card.getByRole('button', { name: list }).click();
  }
  const now = page.getByRole('region', { name: 'On the go' });
  await expect(now.getByRole('article', { name: 'Moss Kart' }).getByRole('button', { name: 'One more' })).toHaveCount(0);
  const at = now.getByRole('article', { name: 'The Quiet Orchard' }).getByLabel('Page you are on');
  await at.fill('120');
  await at.press('Enter');
  await page.waitForLoadState('networkidle');
  await page.reload();
  await expect(at).toHaveValue('120');
});

test('downtime on a phone: nothing scrolls sideways', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/downtime');
  await page.getByLabel('Title', { exact: true }).fill('Dark');
  await page.getByRole('group', { name: 'Add by hand' }).getByRole('button', { name: 'Show' }).click();
  await expect(page.getByRole('article', { name: 'Dark' }).getByRole('button', { name: '10 out of 10' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
});

test('downtime: add by hand, count episodes, Home card', async ({ page }) => {
  await page.goto('/downtime');
  await expect(page.getByRole('link', { name: 'Connect BookOrbit' })).toBeVisible();
  await page.getByLabel('Title', { exact: true }).fill('Frieren');
  await page.getByRole('group', { name: 'Add by hand' }).getByRole('button', { name: 'Anime' }).click();
  const card = page.getByRole('article', { name: 'Frieren' });
  await expect(page.getByRole('region', { name: 'Anime' }).getByRole('article', { name: 'Frieren' })).toBeVisible();
  await card.getByRole('button', { name: 'About Frieren' }).hover();
  await card.getByRole('button', { name: 'Watching' }).click();
  await card.getByRole('button', { name: 'One more' }).click();
  await expect(card.getByText('ep 1')).toBeVisible();
  await expect(page.getByRole('region', { name: 'On the go' }).getByRole('article', { name: 'Frieren' })).toBeVisible();
  await page.goto('/');
  const home = page.getByRole('region', { name: 'Reading and watching' });
  await expect(home.getByText('Frieren')).toBeVisible();
  await expect(home.getByText('ep 1')).toBeVisible();
});

test('connections: keys are added on the page, and a bad address is refused', async ({ page }) => {
  await page.goto('/settings/connections');
  const card = page.getByRole('region', { name: 'BookOrbit' });
  await expect(card.getByText('Not connected')).toBeVisible();
  await card.getByRole('button', { name: 'Connect' }).click();
  await card.getByLabel('BookOrbit address').fill('not an address');
  await card.getByLabel('API key').fill('bok_readonly1234');
  await card.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('status').last()).toHaveText('Type the full address, such as http://192.168.1.20:6060');
  await expect(card.getByText('Not connected')).toBeVisible();

  // Nothing listens on this port, so the key is saved and the card says why Obsidian can't be read.
  const obsidian = page.getByRole('region', { name: 'Obsidian' });
  await obsidian.getByRole('button', { name: 'Connect' }).click();
  await obsidian.getByLabel('Vault name').fill('Games');
  await obsidian.getByLabel('Obsidian address').fill('http://127.0.0.1:9');
  await obsidian.getByLabel('API key').fill('obsidian-key-0123456789');
  await obsidian.getByRole('button', { name: 'Save' }).click();
  await expect(obsidian.getByText(/It has to be open/)).toBeVisible();
  await obsidian.getByRole('button', { name: 'Replace the key' }).click();
  await expect(obsidian.getByLabel('API key')).toHaveValue('');
  await obsidian.getByRole('button', { name: 'Disconnect' }).click();
  await expect(obsidian.getByText('Not connected')).toBeVisible();
});

test('connections: sign-in buttons lead to the service, and coming back says how it went', async ({ page, context }) => {
  // Stand-ins for the services' own sign-in pages.
  await context.route(/^https:\/\/(accounts\.google\.com|github\.com|steamcommunity\.com)\//, (r) => r.fulfill({ contentType: 'text/html', body: '<h1>Their sign-in page</h1>' }));
  await page.goto('/settings/connections');
  const google = page.getByRole('region', { name: 'Google Calendar', exact: true });
  await google.getByRole('button', { name: 'Sign in with Google Calendar' }).click();
  await expect(google.getByText('http://localhost:3000/api/v1/connections/google/callback')).toBeVisible();
  await google.getByLabel('Client ID').fill('123-abc.apps.googleusercontent.com');
  await google.getByLabel('Client secret').fill('GOCSPX-secret-123');
  await google.getByRole('button', { name: 'Save and sign in' }).click();
  await page.waitForURL(/^https:\/\/accounts\.google\.com\//);
  const state = new URL(page.url()).searchParams.get('state')!;

  await page.goto(`/api/v1/connections/google/callback?state=${state}&error=access_denied`);
  await expect(page.getByRole('status').last()).toContainText('The Google Calendar sign-in did not work.');
  await expect(page).toHaveURL('/settings/connections');
  await expect(google.getByText('Not signed in yet')).toBeVisible();
  // The setup is kept, so from now on it is one click.
  await google.getByRole('button', { name: 'Sign in with Google Calendar' }).click();
  await page.waitForURL(/^https:\/\/accounts\.google\.com\//);

  // YouTube and Drive use the same setup.
  await page.goto('/settings/connections');
  await page.getByRole('button', { name: 'Sign in with YouTube' }).click();
  await page.waitForURL((u) => u.searchParams.get('scope') === 'https://www.googleapis.com/auth/youtube.readonly');
  await page.goto('/settings/connections');
  await page.getByRole('button', { name: 'Sign in with Google Drive' }).click();
  await page.waitForURL((u) => u.searchParams.get('scope') === 'https://www.googleapis.com/auth/drive.file');

  await page.goto('/settings/connections');
  const posted = page.waitForRequest((r) => r.url().startsWith('https://github.com/settings/apps/new?state='));
  await page.getByRole('region', { name: 'GitHub' }).getByRole('button', { name: 'Sign in with GitHub' }).click();
  const manifest = JSON.parse(new URLSearchParams((await posted).postData()!).get('manifest')!);
  expect(manifest.default_permissions).toEqual({ metadata: 'read', issues: 'write', pull_requests: 'read', contents: 'read', checks: 'read' });
});
