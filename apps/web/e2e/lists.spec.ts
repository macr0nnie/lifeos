import { expect, test } from '@playwright/test';
import { signIn } from './db';

test('a long list shows 20 first, and search still opens a row that is further down', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/learning');
  await expect(page.getByText('Courses, videos and books you want to learn from are kept here.')).toBeVisible();
  await page.getByRole('button', { name: 'Add the first one' }).click();
  await expect(page.getByLabel('Add to library')).toBeFocused();

  const headers = { origin: 'http://localhost:3000' };
  const ids = Array.from({ length: 25 }, () => crypto.randomUUID());
  for (const [i, id] of ids.entries()) expect((await page.request.post('/api/v1/learning/items', { headers, data: { id, kind: 'book', title: `Book ${i + 1}` } })).ok()).toBe(true);
  await page.reload();
  await page.getByRole('tab', { name: /^Books/ }).click();
  const rows = page.locator('.lib-row');
  await expect(rows).toHaveCount(20);
  await page.getByRole('button', { name: 'Show all 25' }).click();
  await expect(rows).toHaveCount(25);

  await page.goto(`/learning?open=${ids[24]}`);
  await expect(page.locator(`[data-id="${ids[24]}"]`)).toBeInViewport();
});
