import { expect, test } from '@playwright/test';
import { signIn } from './db';

test('preview, daily tracking, card and list views and individual savings', async ({ context, page }) => {
  await signIn(context);
  await page.route('**/api/v1/wish/preview', (route) =>
    route.fulfill({
      json: { status: 'ok', title: 'Pocket Camera', priceCents: 24995, currency: 'CAD', availability: 'In Stock' },
    }),
  );
  await page.goto('/money');
  const wish = page.getByRole('region', { name: 'Wish list' });
  await wish.getByLabel('Store link').fill('https://shop.example/camera');
  await expect(wish.getByLabel('Wish list item')).toHaveValue('Pocket Camera');
  await expect(wish.getByLabel('Price', { exact: true })).toHaveValue('249.95');
  await expect(wish.getByLabel(/Check daily/)).toBeChecked();
  await wish.getByRole('combobox', { name: 'Savings' }).selectOption('personal');
  await wish.getByLabel('Already saved').fill('50');
  await wish.getByRole('button', { name: 'Add', exact: true }).click();
  const product = wish.getByRole('article');
  await expect(product.getByRole('progressbar')).toHaveAttribute('value', '5000');
  await wish.getByRole('button', { name: 'Cards' }).click();
  await expect(wish.locator('.cards article')).toHaveCount(1);
  await product.getByRole('button', { name: 'Edit' }).click();
  await product.getByLabel('Already saved').fill('105');
  await product.getByRole('button', { name: 'Save changes' }).click();
  await expect(product.getByRole('progressbar')).toHaveAttribute('value', '10500');
  await page.reload();
  await expect(product.getByRole('progressbar')).toHaveAttribute('value', '10500');
  await expect(product.getByRole('checkbox')).toBeChecked();
  await wish.getByRole('button', { name: 'List' }).click();
  await product.getByText('Price history').click();
  await expect(product.getByText(/Lowest/)).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await wish.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
});
