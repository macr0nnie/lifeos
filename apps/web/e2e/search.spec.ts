import { expect, test, type Page } from '@playwright/test';
import { addDays, localToday } from '@lifeos/shared';
import { signIn } from './db';

const post = async (page: Page, path: string, data: object) => expect(await page.request.post(`/api/v1${path}`, { data: { id: crypto.randomUUID(), ...data }, headers: { origin: 'http://localhost:3000' } })).toBeOK();

test('search: Ctrl+K finds things on every page and opens them, on the same page too', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/');
  const later = addDays(localToday(), 40);
  await post(page, '/tasks', { title: 'Zebra permit' });
  await post(page, '/tasks', { title: 'Zebra feed' });
  await post(page, '/calendar/events', { title: 'Zebra vet', date: later, startTime: '10:00', endTime: '11:00' });
  await post(page, '/projects', { name: 'Zebra park', color: 'green' });
  await post(page, '/habits', { name: 'Zebra walk', kind: 'check', schedule: 'daily', startDate: localToday() });
  await post(page, '/content', { title: 'Zebra vlog' });
  await post(page, '/learning/items', { title: 'Zebra biology', kind: 'book' });
  await post(page, '/recipes', { name: 'Zebra cake', mine: true });
  await post(page, '/downtime/items', { title: 'Zebra film', kind: 'film' });

  const box = page.getByRole('dialog', { name: 'Search' });
  const input = box.getByRole('combobox');
  const open = async (text: string) => {
    await page.keyboard.press('Control+k');
    await expect(input).toBeFocused();
    await page.keyboard.type(text); // Enter at once, before the results are in
    await page.keyboard.press('Enter');
    await expect(box).toBeHidden();
  };

  await page.getByRole('button', { name: 'Search' }).click();
  await expect(box.getByRole('option').first()).toContainText('Home');
  await page.keyboard.type('zebra');
  await expect(box.getByRole('option')).toHaveCount(9);
  await page.keyboard.press('ArrowDown');
  await expect(box.getByRole('option').nth(1)).toHaveAttribute('aria-selected', 'true');
  await input.fill('unicorn');
  await expect(box.getByRole('status')).toHaveText('Nothing called “unicorn”.');
  await page.keyboard.press('Escape');
  await expect(box).toBeHidden();

  const panelTitle = page.locator('.panel .title-input');
  await open('zebra permit');
  await expect(page).toHaveURL(/\/tasks$/);
  await expect(panelTitle).toHaveValue('Zebra permit');
  await open('zebra feed');
  await expect(panelTitle).toHaveValue('Zebra feed');
  await page.keyboard.press('Control+k');
  await page.keyboard.press('Escape');
  await expect(panelTitle).toHaveValue('Zebra feed');

  // This week's events arrive after the event's own week, and must not replace it.
  await page.route((url) => url.pathname.endsWith('/calendar/events') && url.searchParams.get('from')! <= localToday(), async (route) => { await new Promise((r) => setTimeout(r, 1000)); await route.continue(); });
  await open('zebra vet');
  await page.waitForTimeout(1500);
  await expect(page.getByRole('button', { name: 'Event: Zebra vet, 10:00 AM to 11:00 AM' })).toBeVisible();
  await expect(page.getByLabel('Date')).toHaveValue(later);
  await open('zebra park');
  await expect(page.getByRole('heading', { name: 'Zebra park' })).toBeVisible();
  await open('zebra walk');
  await expect(page.locator('.details').getByLabel('Name')).toHaveValue('Zebra walk');
  await open('zebra vlog');
  await expect(page.locator('.details')).toBeVisible();
  await expect(page.locator('.kcard[aria-current="true"]')).toContainText('Zebra vlog');
  await open('zebra biology');
  await expect(page.locator('[data-id]', { hasText: 'Zebra biology' })).toBeInViewport();
  await open('zebra cake');
  await expect(page.getByLabel('Recipe name')).toHaveValue('Zebra cake');
  await open('zebra film');
  await expect(page.getByRole('article', { name: 'Zebra film' })).toBeInViewport();
});

test('search opens a transaction in its own month, and works at phone width', async ({ context, page }) => {
  await signIn(context);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await post(page, '/transactions', { payee: 'Zebra shop', amountCents: 1250, date: addDays(localToday(), -70), account: 'Cash' });
  await page.getByRole('button', { name: 'Search' }).click();
  await page.keyboard.type('zebra shop');
  await page.getByRole('dialog', { name: 'Search' }).getByRole('option', { name: /Zebra shop/ }).click();
  await expect(page.getByRole('button', { name: 'Edit Zebra shop' })).toBeInViewport();
});
