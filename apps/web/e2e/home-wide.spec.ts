import { expect, test } from '@playwright/test';
import { signIn } from './db';

test('Home fills the available width without horizontal overflow across displays', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/');
  const home = page.locator('.page.home');
  await expect(home).toBeVisible();
  for (const width of [390, 768, 1280, 1920, 2560]) {
    await page.setViewportSize({ width, height: 900 });
    const bounds = await home.evaluate((el) => {
      const page = el.getBoundingClientRect();
      const available = el.parentElement!.getBoundingClientRect();
      return { unused: available.right - page.right, overflow: document.documentElement.scrollWidth - innerWidth };
    });
    expect(bounds.unused, 'unused horizontal space at ' + width).toBeLessThanOrEqual(2);
    expect(bounds.overflow, 'horizontal overflow at ' + width).toBeLessThanOrEqual(2);
  }
});
