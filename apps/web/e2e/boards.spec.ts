import { expect, test } from '@playwright/test';
import { signIn } from './db';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const file = (name: string) => ({ name, mimeType: 'image/png', buffer: PNG });

test('boards: add pictures, tag, find, move and delete them', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/boards');
  for (const name of ['Garden', 'Kitchen']) {
    await page.getByRole('button', { name: 'New board' }).click();
    await page.getByRole('textbox', { name: 'New board' }).fill(name);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name })).toBeVisible();
    if (name === 'Garden') await page.getByRole('button', { name: 'All boards' }).click();
  }
  await page.locator('input[type=file]').setInputFiles([file('copper pans.png'), file('oak shelf.png')]);
  const pans = page.getByRole('button', { name: 'Open copper pans' });
  const shelf = page.getByRole('button', { name: 'Open oak shelf' });
  await expect(pans).toBeVisible();
  await expect(shelf).toBeVisible();

  await pans.click();
  const panel = page.getByRole('region', { name: 'Picture' });
  await panel.getByLabel('Add a tag').fill('#Metal, warm');
  await page.keyboard.press('Enter');
  await expect(panel.getByRole('button', { name: 'Remove tag metal' })).toBeVisible();
  await panel.getByLabel('Note').fill('Above the stove');
  await panel.getByLabel('Title').click();
  await panel.getByRole('button', { name: 'Close picture' }).click();
  await expect(pans).toBeFocused();
  await page.waitForLoadState('networkidle');
  await page.reload();
  await page.getByRole('button', { name: /^Kitchen/ }).click();
  await page.getByRole('button', { name: 'metal', exact: true }).click();
  await expect(shelf).toHaveCount(0);
  await expect(pans).toBeVisible();
  await page.getByRole('button', { name: 'metal', exact: true }).click();
  await page.getByLabel('Search pictures').fill('stove');
  await expect(shelf).toHaveCount(0);
  await page.getByLabel('Search pictures').fill('');

  await pans.click();
  await panel.getByLabel('Board').selectOption({ label: 'Garden' });
  await expect(pans).toHaveCount(0);
  await shelf.click();
  await panel.getByRole('button', { name: 'Remove picture' }).click();
  await expect(shelf).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(shelf).toBeVisible();

  await page.getByRole('button', { name: 'Add pictures' }).click();
  await page.getByLabel('Save a picture from a link').fill('http://127.0.0.1/secret.png');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'No picture could be copied' })).toBeVisible();

  await page.getByRole('button', { name: 'Delete board' }).click();
  await expect(page.getByRole('button', { name: /^Kitchen/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Garden/ })).toContainText('1 picture');
  await page.getByRole('button', { name: 'All pictures' }).click();
  await expect(pans).toBeVisible();
  await expect(shelf).toHaveCount(0);
});
