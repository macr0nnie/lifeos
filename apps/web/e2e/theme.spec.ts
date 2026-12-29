import { expect, test } from '@playwright/test';
import { signIn } from './db';

test('theme palette is direct, keyboard accessible, and follows system when selected', async ({ context, page }) => {
  await signIn(context);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-theme', 'latte');
  await page.getByRole('button', { name: 'Change theme: System' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('radio', { name: 'System' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('radio', { name: 'Latte' })).toBeChecked();
  await page.keyboard.press('End');
  await expect(html).toHaveAttribute('data-theme', 'mocha');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Change theme: Mocha' })).toBeFocused();
  await expect(page.getByRole('dialog', { name: 'Appearance' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Change theme: Mocha' }).click();
  await page.getByRole('radio', { name: 'System' }).click();
  await expect(html).toHaveAttribute('data-theme', 'latte');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(html).toHaveAttribute('data-theme', 'mocha');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Change theme: System' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('lifeos-theme'))).toBeNull();
});

test('mobile More palette fits and closes without hiding the navigation', async ({ context, page }) => {
  await signIn(context);
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto('/');
  await page.getByRole('button', { name: 'More' }).click();
  const trigger = page.getByRole('button', { name: /^Change theme/ });
  const triggerBounds = await trigger.boundingBox();
  expect(triggerBounds!.y + triggerBounds!.height).toBeLessThanOrEqual(640);
  await trigger.click();
  await expect(page.getByRole('dialog', { name: 'Appearance' })).toBeVisible();
  const bounds = await page.getByRole('dialog', { name: 'Appearance' }).boundingBox();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(390);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Appearance' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'More' })).toHaveAttribute('aria-expanded', 'true');
});
