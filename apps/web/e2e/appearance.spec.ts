import { expect, test } from '@playwright/test';
import { signIn } from './db';

test('appearance applies to the app and survives navigation and reload', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/settings');
  const settings = page.getByRole('navigation', { name: 'Settings', exact: true });
  await expect(settings.getByRole('link', { name: 'Pages', exact: true })).toHaveAttribute('href', '/settings/pages');
  await expect(settings.getByRole('link', { name: 'Connections', exact: true })).toHaveAttribute('href', '/settings/connections');
  await expect(page.getByRole('button', { name: /^Change theme:/ })).toBeVisible();
  await expect(page.getByText('Dev site')).toBeVisible();
  const card = page.locator('.preview-home .card');
  await expect(page.getByLabel('Home card backgrounds')).toBeChecked();
  await expect(card).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(page.locator('.appearance-controls')).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  const originalFont = await page.locator('body').evaluate((el) => getComputedStyle(el).fontFamily);
  for (const [id, font] of [['nunito', 'Nunito Sans'], ['dm', 'DM Sans'], ['manrope', 'Manrope'], ['jakarta', 'Plus Jakarta Sans'], ['lexend', 'Lexend']] as const) {
    await page.getByRole('radio', { name: new RegExp(font) }).check();
    await expect(page.locator('html')).toHaveAttribute('data-font', id);
    await expect.poll(() => page.locator('body').evaluate((el) => getComputedStyle(el).fontFamily)).not.toBe(originalFont);
  }
  await page.getByLabel('Text size').selectOption('large');
  await page.getByLabel('Reading spacing').selectOption('spacious');
  await page.getByLabel('Card corners').selectOption('rounded');
  await page.getByLabel('Heading style').selectOption('journal');
  await expect(card).toHaveCSS('border-radius', '20px');
  await expect.poll(() => page.locator('body').evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeCloseTo(16, 2);
  await expect.poll(() => card.locator('h2').evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(/journal/);
  await page.getByLabel('Home card backgrounds').uncheck();
  await expect(card).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await page.reload();
  await expect(page.getByLabel('Text size')).toHaveValue('large');
  await expect(page.getByLabel('Heading style')).toHaveValue('journal');
  await expect(page.getByLabel('Home card backgrounds')).not.toBeChecked();
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'To-do', exact: true })).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(page.locator('.home .day-sky')).toHaveCSS('background-image', /gradient/); // its text is light in every theme
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Reset appearance' }).click();
  await expect(page.getByLabel('Text size')).toHaveValue('small');
  await expect(page.getByLabel('Home card backgrounds')).toBeChecked();
  await expect(page.getByLabel('Card corners')).toHaveValue('original');
  await expect(page.getByLabel('Heading style')).toHaveValue('match');
});

test('settings fit a phone at the largest text size in light and dark themes', async ({ context, page }) => {
  await signIn(context);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/settings');
  await page.getByLabel('Text size').selectOption('large');
  await page.getByRole('radio', { name: /Plus Jakarta Sans/ }).check();
  for (const theme of ['latte', 'mocha']) {
    await page.evaluate((value) => { document.documentElement.dataset.theme = value; }, theme);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});
