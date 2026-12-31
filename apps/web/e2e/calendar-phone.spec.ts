import { expect, test } from '@playwright/test';
import { addDays, localToday } from '@lifeos/shared';
import { showDate } from '../lib/dates';
import { signIn } from './db';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test('calendar on a phone: one day at a time, and "Find a time" shows where the task went', async ({ context, page }) => {
  await signIn(context);
  const today = localToday();
  const post = async (path: string, data: object) => expect((await page.request.post(`/api/v1${path}`, { data: { id: crypto.randomUUID(), ...data }, headers: { origin: 'http://localhost:3000' } })).ok()).toBe(true);
  await post('/tasks', { title: 'Draft devlog', dueDate: addDays(today, 7) });
  await page.goto('/calendar');
  const name = (d: string) => showDate(d, { weekday: 'long', day: 'numeric', month: 'long' });
  await expect(page.getByRole('button', { name: name(today), pressed: true })).toBeVisible();
  await expect(page.locator('.wg-col')).toHaveCount(1);

  await page.getByRole('button', { name: 'Later' }).tap();
  await expect(page.locator('.wg-col')).toHaveAttribute('data-day', addDays(today, 7));
  await page.getByRole('button', { name: /^Not planned yet/ }).tap();
  await page.getByRole('button', { name: 'Find a time' }).tap();
  const block = page.locator('.wg-item', { hasText: 'Draft devlog' });
  await expect(block).toBeInViewport();

  await block.tap();
  const sheet = page.getByRole('region', { name: 'Calendar details' });
  await expect(sheet.getByRole('button', { name: 'Unplan' })).toBeInViewport();
  await sheet.getByRole('button', { name: 'Close' }).tap();
  await expect(sheet).toHaveCount(0);
  await expect(block).toBeInViewport();
});
