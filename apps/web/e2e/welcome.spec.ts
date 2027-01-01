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
  await expect(menu.getByRole('link')).toHaveText(['Home', 'Tasks', 'Habits', 'Money', 'Settings', 'Pages', 'Connections']);
  const home = page.getByRole('main');
  await expect(home.getByText('Call the dentist')).toBeVisible();
  await expect(home.getByRole('button', { name: 'Done: Go for a walk' })).toBeVisible();
  await expect(home.getByRole('heading', { level: 2 })).toHaveText(['Habits', 'To-do', 'Budget']);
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

test('pages explain themselves and start simple for a new person', async ({ page, context }) => {
  await signIn(context, 'Kim');
  const db = pool();
  await db.query("insert into user_preferences (user_id, app) select id, $1 from users where display_name = 'Kim'", [JSON.stringify({ welcome: false, pages: ['tasks', 'habits', 'reset', 'money', 'health'], currency: 'USD', plain: true, gymDays: 0 })]);
  await db.end();
  const main = page.getByRole('main');
  const guide = page.getByRole('complementary', { name: 'How this page works' });

  await page.goto('/habits');
  await expect(guide).toContainText('Tick what you did today');
  if (process.env.SHOT) await page.screenshot({ path: shot('new-habits')! });
  await main.getByRole('button', { name: 'Go for a walk' }).click();
  await expect(main.getByText('0 of 1 done')).toBeVisible();
  await expect(main.getByRole('group', { name: 'Ready-made habits' }).getByRole('button')).toHaveCount(4);
  await guide.getByRole('button', { name: 'Got it' }).click();
  await expect(guide).toHaveCount(0);
  await page.reload();
  await expect(main.getByText('0 of 1 done')).toBeVisible();
  await expect(guide).toHaveCount(0);

  await page.getByRole('link', { name: 'Weekly review', exact: true }).click();
  await expect(main.getByRole('heading', { name: 'Weekly review' })).toBeVisible();
  await expect(main.getByText(/reset/i)).toHaveCount(0);

  await page.goto('/health');
  await main.getByRole('button', { name: 'Count glasses of water, 8 a day' }).click();
  await expect(main.getByText('of 8 glasses')).toBeVisible();
  await main.getByRole('button', { name: /^Walk/ }).click();
  await expect(main.getByRole('button', { name: /^Walk/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(main.getByRole('button', { name: /^Legs/ })).toHaveCount(0);
  if (process.env.SHOT) await page.screenshot({ path: shot('new-health')! });

  await page.goto('/money');
  await expect(main.getByRole('button', { name: 'Expand' })).toBeVisible();
  if (process.env.SHOT) await page.screenshot({ path: shot('new-money')!, fullPage: true });

  await page.goto('/settings/connections');
  await expect(main.getByText('All of these are optional.')).toBeVisible();
  await expect(main.getByRole('heading', { level: 3 })).toHaveText(['Google Health', 'Coursera']);
  if (process.env.SHOT) await page.screenshot({ path: shot('new-connections')! });

  await page.goto('/settings/pages');
  await page.getByRole('button', { name: 'Show the page guides again' }).click();
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/habits');
  await expect(guide).toBeVisible();
  if (process.env.SHOT) await page.screenshot({ path: shot('new-phone')! });
});

test('an account from before the welcome keeps every page', async ({ page, context }) => {
  await signIn(context);
  await page.goto('/');
  await expect(page.getByRole('complementary', { name: 'Pages' }).getByRole('link')).toHaveCount(18);
  await expect(page.getByRole('heading', { name: /^\d{4} goals$/ })).toBeVisible();
  await page.goto('/reset');
  await expect(page.getByRole('heading', { name: 'Reset', exact: true })).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'How this page works' })).toHaveCount(0);
  await page.goto('/settings/pages');
  await page.getByRole('button', { name: /^Meals/ }).click();
  await expect(page.getByRole('complementary', { name: 'Pages' }).getByRole('link')).toHaveCount(17);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /^\d{4} goals$/ })).toBeVisible();
});
