import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { signIn } from './db';

test.beforeEach(async ({ context }) => { await signIn(context); });

test('downtime: add, +1 to the end, rate, import IMDb once, Home card', async ({ page }) => {
  await page.goto('/downtime');
  await expect(page.getByRole('link', { name: 'connect BookOrbit' })).toBeVisible();
  await page.getByLabel('Title', { exact: true }).fill('Dandadan');
  await page.getByLabel('Kind', { exact: true }).selectOption('anime');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const panel = page.getByRole('complementary', { name: 'Downtime item' });
  await panel.getByLabel('of').fill('2');
  await panel.getByLabel('of').blur();
  await panel.getByRole('button', { name: '+1' }).click();
  await expect(panel.getByLabel('Status')).toHaveValue('current');
  await panel.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: '+1 episode: Dandadan' }).click();
  const finished = page.getByRole('region', { name: 'Finished' });
  await finished.getByRole('button', { name: /^Dandadan, Anime, ep 2 \/ 2/ }).click();
  await panel.getByLabel('Rating').selectOption('9');
  await panel.getByRole('button', { name: 'Close' }).click();
  await expect(finished.getByText('Anime · ep 2 / 2 · ★ 9')).toBeVisible();

  const csv = join(__dirname, '../../../packages/shared/src/fixtures/imdb-ratings.csv');
  await panel.getByLabel('IMDb ratings or watchlist CSV').setInputFiles(csv);
  await expect(page.getByRole('status')).toHaveText(/added 2/);
  await panel.getByLabel('IMDb ratings or watchlist CSV').setInputFiles(csv);
  await expect(page.getByRole('status')).toHaveText(/added 0, 2 already here/);
  await expect(finished.getByRole('button', { name: /^Breaking Bad, Show/ })).toBeVisible();
  await page.getByRole('button', { name: 'Films' }).click();
  await expect(finished.getByRole('button', { name: /^Breaking Bad/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'All', exact: true }).click();

  await page.getByLabel('Title', { exact: true }).fill('Frieren');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await panel.getByRole('button', { name: '+1' }).click();
  await page.goto('/');
  const card = page.getByRole('region', { name: 'Reading & watching' });
  await expect(card.getByText('Frieren')).toBeVisible();
  await expect(card.getByText('ep 1')).toBeVisible();
});

test('connections: BookOrbit shows not connected and checks the address', async ({ page }) => {
  await page.goto('/settings/connections');
  await expect(page.getByText('Not connected')).toBeVisible();
  await page.getByLabel('BookOrbit address').fill('ftp://nas.local');
  await page.getByLabel('API key').fill('bok_readonly1234');
  await page.getByRole('button', { name: 'Connect' }).click();
  await expect(page.getByRole('status').last()).toBeVisible();
  await expect(page.getByText('Not connected')).toBeVisible();
});
