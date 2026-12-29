import { expect, test } from '@playwright/test';
import { pool, signIn } from './db';

const shot = (name: string) => process.env.SHOT && `${process.env.SHOT}/${name}.png`;

test('a new person chooses pages, basics and a first thing, and changes them later', async ({ page, context }) => {
  await signIn(context, 'Sam');
  const db = pool();
  await db.query("insert into user_preferences (user_id, app) select id, $1 from users where display_name = 'Sam'", [JSON.stringify({ welcome: true, pages: ['tasks', 'habits', 'calendar'], currency: 'USD', plain: true, gymDays: 0 })]);
  await db.end();
  await page.goto('/money');
  await expect(page).toHaveURL(/\/welcome$/);
  await page.getByRole('button', { name: 'Make my recovery key' }).click();
  await expect(page.getByLabel('Recovery key')).toHaveValue(/^.{5}-.{5}-.{5}-.{5}$/);
  if (process.env.SHOT) await page.screenshot({ path: shot('welcome-1')! });
  await page.getByRole('button', { name: 'I saved it' }).click();

  await page.getByRole('button', { name: /^Money/ }).click();
  await page.getByRole('button', { name: /^Calendar/ }).click();
  if (process.env.SHOT) await page.screenshot({ path: shot('welcome-2')! });
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: 'Sunday', exact: true }).click();
  await page.getByLabel('Your currency').selectOption('GBP');
  if (process.env.SHOT) await page.screenshot({ path: shot('welcome-3')! });
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByLabel('Something to do today').fill('Call the dentist');
  await page.getByRole('button', { name: 'Go for a walk' }).click();
  if (process.env.SHOT) await page.screenshot({ path: shot('welcome-4')! });
  await page.getByRole('button', { name: 'Open LifeOS' }).click();

  const menu = page.getByRole('complementary', { name: 'Pages' });
  await expect(menu.getByRole('link')).toHaveText(['Home', 'Tasks', 'Habits', 'Money', 'Pages', 'Connections']);
  const home = page.getByRole('main');
  await expect(home.getByText('Call the dentist')).toBeVisible();
  await expect(home.getByText('Go for a walk')).toBeVisible();
  await expect(home.getByRole('heading', { level: 2 })).toHaveText(['To-do', 'Habits', 'Budget']);
  if (process.env.SHOT) await page.screenshot({ path: shot('welcome-home')! });
  await page.goto('/tasks');
  await expect(page.getByRole('region', { name: 'Day page' }).getByText('Call the dentist')).toBeVisible();
  await expect(page.getByLabel('What to train')).toHaveCount(0);
  await page.goto('/money');
  await expect(page.getByText('£0').first()).toBeVisible();
  await expect(page.getByText('$0')).toHaveCount(0);

  await menu.getByRole('link', { name: 'Pages' }).click();
  await page.getByRole('button', { name: /^Health/ }).click();
  await expect(menu.getByRole('link', { name: 'Health' })).toBeVisible();
  await page.getByLabel('Gym days a week').selectOption('2');
  if (process.env.SHOT) await page.screenshot({ path: shot('pages')!, fullPage: true });
  await page.goto('/tasks');
  await expect(page.getByText('0 of 2 this week')).toBeVisible();
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(page.getByRole('navigation', { name: 'Main pages' }).getByRole('link')).toHaveText(['Home', 'Tasks', 'Habits', 'Money']);
  if (process.env.SHOT) { await page.goto('/'); await page.waitForTimeout(400); await page.screenshot({ path: shot('welcome-phone')! }); }
});

test('an account from before the welcome keeps every page', async ({ page, context }) => {
  await signIn(context);
  await page.goto('/');
  await expect(page.getByRole('complementary', { name: 'Pages' }).getByRole('link')).toHaveCount(16);
  await expect(page.getByRole('heading', { name: 'Make more money' })).toBeVisible();
  await page.goto('/settings/pages');
  await page.getByRole('button', { name: /^Meals/ }).click();
  await expect(page.getByRole('complementary', { name: 'Pages' }).getByRole('link')).toHaveCount(15);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Make more money' })).toBeVisible();
});
