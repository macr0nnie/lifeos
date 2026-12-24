import { expect, test } from '@playwright/test';
import { signIn } from './db';

// Recorded results stand in for Kitsu and TMDB; tests never call the real services.
const SEVERANCE = { source: 'tmdb', externalId: 'movie:201', kind: 'film', title: 'Severance', year: 2006, total: null, coverUrl: null, summary: 'A team-building trip goes wrong.' };
test.beforeEach(async ({ context }) => {
  await signIn(context);
  await context.route('**/api/v1/downtime/search?*', (r) => r.fulfill({ json: { results: r.request().url().includes('severance') ? [SEVERANCE] : [], problems: [] } }));
});

test('downtime: search, add with details, rate, and find it again', async ({ page }) => {
  await page.goto('/downtime');
  await page.getByLabel('Title', { exact: true }).fill('severance');
  await page.getByRole('search').getByRole('button', { name: 'Search' }).click();
  await page.getByRole('button', { name: 'Want to watch Severance, Film' }).click();
  const panel = page.getByRole('region', { name: 'Downtime item', exact: true });
  await expect(panel.getByText('A team-building trip goes wrong.')).toBeVisible();
  await panel.getByRole('button', { name: '8 out of 10' }).click();
  await expect(panel.getByText('8 / 10')).toBeVisible();
  await panel.getByLabel('Notes').fill('Watch with friends');
  await panel.getByRole('button', { name: 'Close' }).click();
  await expect(panel).toBeHidden();
  await page.getByRole('button', { name: /^Severance, Film/ }).click();
  await expect(panel.getByLabel('Notes')).toHaveValue('Watch with friends'); // closing saves what was typed
  await panel.getByRole('button', { name: 'Watched' }).click();
  await expect(panel.getByLabel('Finished')).not.toHaveValue('');
  await page.reload();
  await expect(page.getByRole('region', { name: 'Watched' }).getByText('Film · ★ 8')).toBeVisible();
  await page.getByLabel('Title', { exact: true }).fill('severance');
  await page.getByRole('search').getByRole('button', { name: 'Search' }).click();
  await page.getByRole('button', { name: 'Open Severance' }).click();
  await expect(panel.getByText('8 / 10')).toBeVisible();
});

test('downtime on a phone: a title opens in view and nothing scrolls sideways', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/downtime');
  await page.getByLabel('Title', { exact: true }).fill('Dark');
  await page.getByRole('search').getByRole('button', { name: 'Search' }).click();
  await page.getByRole('button', { name: 'Add by hand' }).click();
  await expect(page.getByRole('region', { name: 'Downtime item', exact: true }).getByRole('group', { name: 'Rating' })).toBeInViewport();
  await expect(page.getByRole('region', { name: 'Downtime item', exact: true }).getByRole('button', { name: '+1' })).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
});

test('downtime: add, +1 to the end, rate, Home card', async ({ page }) => {
  await page.goto('/downtime');
  await expect(page.getByRole('link', { name: 'Connect BookOrbit' })).toBeVisible();
  await page.getByLabel('Title', { exact: true }).fill('Dandadan');
  await page.getByRole('search').getByRole('button', { name: 'Search' }).click();
  await page.getByLabel('Kind', { exact: true }).selectOption('anime');
  await page.getByRole('button', { name: 'Add by hand' }).click();
  const panel = page.getByRole('region', { name: 'Downtime item', exact: true });
  await panel.getByLabel('of', { exact: true }).fill('2');
  await panel.getByLabel('of', { exact: true }).blur();
  await panel.getByRole('button', { name: '+1' }).click();
  await expect(panel.getByRole('button', { name: 'Watching' })).toHaveAttribute('aria-pressed', 'true');
  await panel.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: '+1 episode: Dandadan' }).click();
  const finished = page.getByRole('region', { name: 'Watched' });
  await finished.getByRole('button', { name: /^Dandadan, Anime/ }).click();
  await panel.getByRole('button', { name: '9 out of 10' }).click();
  await panel.getByRole('button', { name: 'Close' }).click();
  await expect(finished.getByText('Anime · ★ 9')).toBeVisible();

  await page.getByRole('button', { name: 'Films' }).click();
  await expect(finished.getByRole('button', { name: /^Dandadan/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'All', exact: true }).click();

  await page.getByLabel('Title', { exact: true }).fill('Frieren');
  await page.getByRole('search').getByRole('button', { name: 'Search' }).click();
  await page.getByRole('button', { name: 'Add by hand' }).click();
  await panel.getByRole('button', { name: '+1' }).click();
  await page.goto('/');
  const card = page.getByRole('region', { name: 'Reading & watching' });
  await expect(card.getByText('Frieren')).toBeVisible();
  await expect(card.getByText('ep 1')).toBeVisible();
});

test('connections: keys are added on the page, and a bad address is refused', async ({ page }) => {
  await page.goto('/settings/connections');
  const card = page.getByRole('region', { name: 'BookOrbit' });
  await expect(card.getByText('Not connected')).toBeVisible();
  await card.getByRole('button', { name: 'Connect' }).click();
  await card.getByLabel('BookOrbit address').fill('ftp://nas.local');
  await card.getByLabel('API key').fill('bok_readonly1234');
  await card.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('status').last()).toBeVisible();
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
  const google = page.getByRole('region', { name: 'Google' });
  await google.getByRole('button', { name: 'Sign in with Google' }).click();
  await expect(google.getByText('http://localhost:3000/api/v1/connections/google/callback')).toBeVisible();
  await google.getByLabel('Client ID').fill('123-abc.apps.googleusercontent.com');
  await google.getByLabel('Client secret').fill('GOCSPX-secret-123');
  await google.getByRole('button', { name: 'Save and sign in' }).click();
  await page.waitForURL(/^https:\/\/accounts\.google\.com\//);
  const state = new URL(page.url()).searchParams.get('state')!;

  await page.goto(`/api/v1/connections/google/callback?state=${state}&error=access_denied`);
  await expect(page.getByRole('status').last()).toContainText('The Google sign-in did not work.');
  await expect(page).toHaveURL('/settings/connections');
  await expect(google.getByText('Not signed in yet')).toBeVisible();
  // The setup is kept, so from now on it is one click.
  await google.getByRole('button', { name: 'Sign in with Google' }).click();
  await page.waitForURL(/^https:\/\/accounts\.google\.com\//);

  await page.goto('/settings/connections');
  const posted = page.waitForRequest((r) => r.url().startsWith('https://github.com/settings/apps/new?state='));
  await page.getByRole('region', { name: 'GitHub' }).getByRole('button', { name: 'Sign in with GitHub' }).click();
  const manifest = JSON.parse(new URLSearchParams((await posted).postData()!).get('manifest')!);
  expect(manifest.default_permissions).toEqual({ metadata: 'read' });
});
