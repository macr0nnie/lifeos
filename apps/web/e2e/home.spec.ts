import { expect, test } from '@playwright/test';
import { addDays, localToday } from '@lifeos/shared';
import { pool, signIn } from './db';

test('Home shows real tasks and habits and acts on them', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/');
  const todo = page.getByRole('region', { name: 'To-do' });
  await expect(todo.getByText('Nothing due today.')).toBeVisible();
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
  await expect(todo.getByRole('button', { name: /^Complete/ }).first()).toHaveAccessibleName('Complete Fix the jump bug');
  await expect(todo.getByText('Edit devlog')).toHaveCount(0);
  await todo.getByRole('button', { name: 'Complete Renew library card' }).click();
  await expect(page.getByRole('status')).toHaveText('Done: Renew library card · +10 XP');
  await page.getByRole('region', { name: 'Habits' }).getByRole('button', { name: 'Done: Stretch' }).click();
  await expect(page.getByRole('status')).toHaveText('Stretch · +5 XP');

  await todo.getByRole('button', { name: 'Fix the jump bug', exact: true }).click();
  await todo.getByRole('textbox', { name: 'Rename Fix the jump bug' }).fill('Fix the jump buffer bug');
  await page.keyboard.press('Enter');
  await todo.getByLabel('Add a task').fill('Call the bank');
  await page.keyboard.press('Enter');
  await expect(todo.getByRole('button', { name: 'Call the bank', exact: true })).toBeVisible();

  const res = await page.request.post('/api/v1/tasks', { data: { id: crypto.randomUUID(), title: 'Old errand', dueDate: addDays(localToday(), -2) }, headers: { origin: 'http://localhost:3000' } });
  expect(res.ok()).toBe(true);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Undo: Stretch' })).toBeVisible();
  await expect(todo.getByRole('button', { name: 'Fix the jump buffer bug', exact: true })).toBeVisible();
  await expect(page.getByText('1 task left from earlier days')).toBeVisible();
  await page.getByRole('button', { name: 'Bring to today' }).click();
  await expect(page.getByRole('status')).toHaveText('Moved 1 to today');
  await expect(page.getByText('1 task left from earlier days')).toHaveCount(0);
});

test('customize the desktop layout; the phone keeps its own', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/');
  await page.getByRole('link', { name: 'Customize' }).click();
  await expect(page).toHaveURL(/customize=desktop/);
  await page.getByRole('button', { name: 'Hide Water' }).click();
  await page.getByRole('button', { name: 'Move Habits earlier' }).click();
  await expect(page.getByRole('status')).toHaveText('Habits moved to place 1 of 9');
  await page.getByRole('group', { name: 'Width of Habits' }).getByRole('button', { name: 'Wider' }).click();
  await expect(page.getByRole('group', { name: 'Width of Habits' }).getByText('4 of 12')).toBeVisible();
  await page.getByRole('button', { name: 'Save layout' }).click();

  const custom = ['Habits', 'To-do', 'This week', 'Sleep', 'Budget', 'Countdowns', 'Mood', 'Upcoming', 'Wish list'];
  const all = ['To-do', 'Habits', 'Water', 'This week', 'Sleep', 'Budget', 'Countdowns', 'Mood', 'Upcoming', 'Wish list'];
  await expect(page).toHaveURL(/\/$/);
  await page.reload();
  const headings = page.getByRole('heading', { level: 2 });
  await expect(headings).toHaveText(custom);

  await page.setViewportSize({ width: 390, height: 800 });
  await expect(headings).toHaveText(all);

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/?customize=desktop');
  page.once('dialog', (d) => void d.dismiss());
  await page.getByRole('button', { name: 'Reset to default' }).click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(headings).toHaveText(custom);
  await page.goto('/?customize=desktop');
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Reset to default' }).click();
  await expect(page.getByRole('status')).toHaveText('Desktop layout is back to the default');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(headings).toHaveText(all);
});

test('water: one button adds a full bottle, Ctrl+Z takes it back, the bottle size is a setting', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/');
  const water = page.getByRole('region', { name: 'Water' });
  await water.getByRole('button', { name: 'Create Water, 2 bottles a day' }).click();
  const glass = water.getByRole('meter', { name: 'Water today' });
  await water.getByRole('button', { name: 'Add a full bottle' }).click();
  await expect(glass).toHaveAttribute('aria-valuenow', '1');
  await water.getByRole('button', { name: 'Add a full bottle' }).click();
  await expect(glass).toHaveAttribute('aria-valuenow', '2');
  await page.keyboard.press('Control+z');
  await expect(glass).toHaveAttribute('aria-valuenow', '1');
  await expect(water.getByText('0.5 L')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Habits' }).getByText('Water')).toHaveCount(0);

  await water.getByRole('button', { name: 'Water settings' }).click();
  await water.getByLabel('Bottle size').fill('750');
  await water.getByLabel('Bottle size').blur();
  await expect(water.getByText('0.75 L')).toBeVisible();
  await page.reload();
  await expect(glass).toHaveAttribute('aria-valuenow', '1');
  await expect(water.getByText('0.75 L')).toBeVisible();
});

test('drag a widget to a new place while customizing', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/?customize=desktop');
  const headings = page.getByRole('heading', { level: 2 });
  await expect(headings.first()).toHaveText('To-do');
  await page.getByRole('region', { name: 'Upcoming' }).dragTo(page.getByRole('region', { name: 'To-do' }));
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

test('pick a Catppuccin flavour, and Home uses a wide screen', async ({ context, page }) => {
  await signIn(context);
  await page.setViewportSize({ width: 1920, height: 1000 });
  await page.goto('/');
  const html = page.locator('html');
  await page.getByRole('button', { name: /^Account/ }).click();
  await page.getByLabel('Theme').selectOption('frappe');
  await expect(html).toHaveAttribute('data-theme', 'frappe');
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'frappe');
  await page.getByRole('button', { name: /^Account/ }).click();
  await expect(page.getByLabel('Theme')).toHaveValue('frappe');
  await page.getByLabel('Theme').selectOption('latte');
  await expect(html).toHaveAttribute('data-theme', 'latte');
  expect((await page.locator('.widgets').boundingBox())!.width).toBeGreaterThan(1500);
});

test('no page scrolls sideways on a phone', async ({ context, page }) => {
  await signIn(context);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ['/', '/tasks', '/habits', '/calendar', '/reset', '/projects', '/content', '/learning', '/money', '/health', '/meals']) {
    await page.goto(path);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), { message: path }).toBe(0);
  }
});

test('the account menu holds the theme and both sign-outs, and asks before signing out everywhere', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/');
  const account = page.getByRole('button', { name: /^Account/ });
  await expect(page.getByRole('button', { name: 'Sign out', exact: true })).toHaveCount(0);
  await account.click();
  await expect(page.getByRole('group', { name: 'Account' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('group', { name: 'Account' })).toHaveCount(0);
  await account.click();
  page.once('dialog', (d) => void d.dismiss());
  await page.getByRole('button', { name: /Sign out on every device/ }).click();
  await expect(page).toHaveURL(/\/$/);
});
