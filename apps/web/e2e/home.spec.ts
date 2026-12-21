import { expect, test } from '@playwright/test';
import { signIn } from './db';

test('Home shows real tasks and habits and acts on them', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Nothing due today.' })).toBeVisible();
  await expect(page.getByText('No habits for today.')).toBeVisible();

  await page.goto('/tasks');
  for (const text of ['Renew library card', 'Fix the jump bug !urgent', 'Edit devlog tomorrow']) {
    await page.getByLabel('New task').fill(text);
    await page.keyboard.press('Enter');
    await expect(page.getByLabel('New task')).toHaveValue('');
  }
  await page.goto('/habits');
  await page.getByLabel('New habit').fill('Stretch every day');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Done: Stretch' })).toBeVisible();

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Two things matter today.' })).toBeVisible();
  const next = page.getByRole('region', { name: 'Next up' });
  await expect(next.getByRole('button', { name: /^Complete/ }).first()).toHaveAccessibleName('Complete Fix the jump bug');
  await expect(next.getByText('Edit devlog')).toHaveCount(0);

  await next.getByRole('button', { name: 'Complete Renew library card' }).click();
  await expect(page.getByRole('status')).toHaveText('Done: Renew library card · +10 XP');
  await page.getByRole('region', { name: 'Habits' }).getByRole('button', { name: 'Done: Stretch' }).click();
  await expect(page.getByRole('status')).toHaveText('Stretch · +5 XP');

  await page.reload();
  await expect(page.getByRole('heading', { name: 'One thing matters today.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Undo: Stretch' })).toBeVisible();
  await expect(page.getByRole('definition').filter({ hasText: '+15' })).toBeVisible();
});
