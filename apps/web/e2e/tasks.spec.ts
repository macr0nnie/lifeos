import { expect, test, type Page } from '@playwright/test';
import { signIn } from './db';

const add = async (page: Page, text: string) => {
  await page.getByLabel('New task').fill(text);
  await page.keyboard.press('Enter');
};
const view = (page: Page, name: string) => page.getByRole('tab', { name: new RegExp(`^${name}`) }).click();

test.beforeEach(async ({ context, page }) => {
  await signIn(context);
  await page.goto('/tasks');
});

test('capture, finish and reschedule tasks', async ({ page }) => {
  await page.getByLabel('New task').fill('Edit devlog tomorrow #creator !high');
  await expect(page.getByText('# creator')).toBeVisible();
  await expect(page.getByText('⚑ High')).toBeVisible();
  await page.keyboard.press('Enter');
  await add(page, 'Renew library card');

  const day = page.getByRole('region', { name: 'Day page' });
  await expect(day.getByText('Renew library card')).toBeVisible();
  await expect(day.getByText('Edit devlog')).toHaveCount(0);

  await page.getByRole('button', { name: 'Complete Renew library card' }).click();
  await expect(page.getByRole('status')).toHaveText('Done: Renew library card · +10 XP');

  await view(page, 'Week');
  await expect(page.getByRole('region', { name: 'Week' }).getByText('Edit devlog')).toBeVisible();

  await page.getByRole('region', { name: 'Week' }).getByText('Edit devlog').click();
  await page.getByRole('group', { name: 'When' }).getByRole('button', { name: 'Someday' }).click();
  await view(page, 'Someday');
  await expect(page.getByRole('button', { name: 'Edit devlog', exact: true })).toBeVisible();

  await page.reload();
  await view(page, 'Someday');
  await expect(page.getByRole('button', { name: 'Edit devlog', exact: true })).toBeVisible();
});

test('drag a card across the board', async ({ page }) => {
  await add(page, 'Fix the jump buffer bug');
  await view(page, 'Board');
  const card = page.getByRole('button', { name: /Fix the jump buffer bug/ });
  await card.dragTo(page.getByRole('region', { name: 'Doing' }));
  await expect(page.getByRole('region', { name: 'Doing' }).getByText('Fix the jump buffer bug')).toBeVisible();

  await page.reload();
  await view(page, 'Board');
  await expect(page.getByRole('region', { name: 'Doing' }).getByText('Fix the jump buffer bug')).toBeVisible();
});

test('routines come back after the set days', async ({ page }) => {
  await view(page, 'Routines');
  await page.getByLabel('New routine').fill('Laundry every 7 days');
  await page.keyboard.press('Enter');
  const routines = page.getByRole('region', { name: 'Routines' });
  await expect(routines.getByText('due today')).toBeVisible();
  await routines.getByRole('button', { name: 'Done' }).click();
  await expect(routines.getByText('in 7 d')).toBeVisible();
});

test('an empty add explains itself, and a delete can be undone until it is sent', async ({ page }) => {
  await page.getByRole('button', { name: /^Add/ }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Type a task first' })).toBeVisible();

  await add(page, 'Old gym plan');
  const day = page.getByRole('region', { name: 'Day page' });
  const open = () => day.getByRole('button', { name: 'Old gym plan', exact: true }).click();
  await open();
  await page.getByRole('button', { name: 'Delete task' }).click();
  await expect(day.getByText('Old gym plan')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(day.getByText('Old gym plan')).toBeVisible();

  const deleted = page.waitForResponse((r) => r.request().method() === 'DELETE' && r.url().includes('/tasks/'), { timeout: 10_000 });
  await open();
  await page.getByRole('button', { name: 'Delete task' }).click();
  await deleted;
  await page.reload();
  await expect(page.getByRole('region', { name: 'Day page' }).getByText('Old gym plan')).toHaveCount(0);
});
