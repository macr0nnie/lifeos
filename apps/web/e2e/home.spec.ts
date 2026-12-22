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

test('customize the desktop layout; the phone keeps its own', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/');
  await page.getByRole('link', { name: 'Customize' }).click();
  await expect(page).toHaveURL(/customize=desktop/);
  await page.getByRole('button', { name: 'Hide Water' }).click();
  await page.getByRole('button', { name: 'Move Habits earlier' }).click();
  await expect(page.getByRole('status')).toHaveText('Habits moved to place 3 of 10');
  await page.getByRole('group', { name: 'Width of Habits' }).getByRole('button', { name: 'Wider' }).click();
  await expect(page.getByRole('group', { name: 'Width of Habits' }).getByText('5 of 12')).toBeVisible();
  await page.getByRole('button', { name: 'Save layout' }).click();

  await expect(page).toHaveURL(/\/$/);
  await page.reload();
  const headings = page.getByRole('heading', { level: 2 });
  await expect(headings).toHaveText(['This week', 'Habits', 'Next up', 'Upcoming', 'Countdowns', 'Budget', 'Mood', 'Sleep', 'Wish list']);

  await page.setViewportSize({ width: 390, height: 800 });
  await expect(headings).toHaveText(['This week', 'Next up', 'Habits', 'Water', 'Upcoming', 'Countdowns', 'Budget', 'Mood', 'Sleep', 'Wish list']);

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/?customize=desktop');
  page.once('dialog', (d) => void d.dismiss());
  await page.getByRole('button', { name: 'Reset to default' }).click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(headings).toHaveText(['This week', 'Habits', 'Next up', 'Upcoming', 'Countdowns', 'Budget', 'Mood', 'Sleep', 'Wish list']);
  await page.goto('/?customize=desktop');
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Reset to default' }).click();
  await expect(page.getByRole('status')).toHaveText('Desktop layout is back to the default');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(headings).toHaveText(['This week', 'Next up', 'Habits', 'Water', 'Upcoming', 'Countdowns', 'Budget', 'Mood', 'Sleep', 'Wish list']);
});

test('link a water habit and add to it', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/');
  const water = page.getByRole('region', { name: 'Water' });
  await water.getByRole('button', { name: 'Create Water, 2 bottles a day' }).click();
  for (let i = 0; i < 4; i++) await water.getByRole('button', { name: 'Add 0.25 bottles' }).click();
  await expect(water.getByText('of 2 bottles today')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Habits' }).getByText('1 / 2 bottles')).toBeVisible();
  await page.reload();
  await expect(water.locator('.water-big')).toHaveText('1');
});

test('drag a widget to a new place while customizing', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/?customize=desktop');
  const headings = page.getByRole('heading', { level: 2 });
  await expect(headings.first()).toHaveText('Welcome');
  await page.getByRole('region', { name: 'Upcoming' }).dragTo(page.getByRole('region', { name: 'Welcome' }));
  await expect(page.getByRole('status')).toHaveText(/^Upcoming moved to place 1 of \d+$/);
  await page.getByRole('button', { name: 'Save layout' }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.reload();
  await expect(headings.first()).toHaveText('Upcoming');
});

test('a page left open past midnight moves to the new day', async ({ context, page }) => {
  await signIn(context);
  await page.clock.install({ time: new Date(2026, 11, 31, 23, 59, 30) });
  await page.goto('/');
  await expect(page.getByRole('banner').getByText('Thursday, December 31')).toBeVisible();
  await page.clock.fastForward('01:00');
  await expect(page.getByRole('banner').getByText('Friday, January 1')).toBeVisible();
});
