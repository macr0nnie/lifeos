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
  await expect(html).toHaveAttribute('data-theme', 'pink-cat-boo');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Change theme: Pink Cat Boo' })).toBeFocused();
  await expect(page.getByRole('dialog', { name: 'Appearance' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Change theme: Pink Cat Boo' }).click();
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

test('new palettes apply to full app and persist across reload', async ({ context,page }) => {
  await signIn(context);
  await page.goto('/');
  const html=page.locator('html');
  const cases=[['Coffee & Cream','coffee-cream','#f7f0e6','light'],['Rosé Pine','rose-pine','#191724','dark'],['Rosé Pine Dawn','rose-pine-dawn','#faf4ed','light'],['Pink Cat Boo','pink-cat-boo','#202330','dark'],['Forest','forest','#17271f','dark'],['Pink Macaron','pink-macaron','#fff3f3','light'],['Cloud','cloud','#eff7fc','light']];
  for(const [label,id,base,scheme] of cases){
    await page.getByRole('button',{name:/^Change theme/}).click();
    await page.getByRole('radio',{name:label!,exact:true}).click();
    await expect(html).toHaveAttribute('data-theme',id!);
    expect(await html.evaluate(el=>getComputedStyle(el).getPropertyValue('--base').trim())).toBe(base);
    expect(await html.evaluate(el=>getComputedStyle(el).colorScheme)).toBe(scheme);
    await page.reload();
    await expect(html).toHaveAttribute('data-theme',id!);
  }
});


test('retired stored palettes render their canonical theme before and after hydration', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/');
  for (const [old, current, label] of [['frappe','mocha','Mocha'], ['macchiato','mocha','Mocha'], ['rose-pine-moon','rose-pine','Ros\u00e9 Pine']]) {
    await page.evaluate(id => localStorage.setItem('lifeos-theme', id!), old);
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', current!);
    await page.getByRole('button', { name: `Change theme: ${label}` }).click();
    await expect(page.getByRole('radio', { name: label!, exact: true })).toBeChecked();
    await expect(page.getByRole('radio')).toHaveCount(10);
    await page.keyboard.press('Escape');
  }
});
