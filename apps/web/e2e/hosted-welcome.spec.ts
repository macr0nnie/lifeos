import { expect, test } from '@playwright/test';
import { pool, signIn } from './db';
import resetDb from './reset-db';

test('a lost starter-task response can be retried without duplication, then opens Home', async ({ page, context, browser }) => {
  await signIn(context, 'Slow welcome');
  const db = pool();
  await db.query("insert into user_preferences (user_id, app) select id, $1 from users where display_name = 'Slow welcome'", [JSON.stringify({ welcome: true, pages: ['tasks', 'habits'], currency: 'USD', plain: true, gymDays: 0 })]);
  await db.end();
  await page.goto('/welcome');
  await page.getByRole('button', { name: 'Skip for now' }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByLabel('Something to do today').fill('A single task');
  let posted = 0;
  await page.route('**/api/v1/tasks', async route => {
    if (route.request().method() !== 'POST' || ++posted !== 1) return route.continue();
    const response = await route.fetch();
    expect(response.ok()).toBe(true);
    await route.abort(); // database commit occurred, but the response was lost
  });
  await page.getByRole('button', { name: 'Open LifeOS' }).click();
  await expect(page.getByRole('alert').filter({ hasText: "Can't reach LifeOS" })).toContainText("Can't reach LifeOS");
  await page.route('**/api/v1/preferences', async route => {
    if (route.request().method() === 'PUT') await new Promise(resolve => setTimeout(resolve, 900));
    await route.continue();
  });
  await page.getByRole('button', { name: 'Open LifeOS' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saving' })).toContainText('Saving');
  await expect(page.getByRole('complementary', { name: 'Pages' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Complete A single task', exact: true })).toHaveCount(1);
  expect((await page.request.get('/api/v1/tasks').then(r => r.json())).tasks.filter((t: { title: string }) => t.title === 'A single task')).toHaveLength(1);
  const otherContext = await browser.newContext();
  try {
    const other = await otherContext.newPage();
    await signIn(otherContext, 'Other visitor');
    await other.goto('/');
    await expect(other.getByRole('complementary', { name: 'Pages' })).toBeVisible();
    await expect(other.getByText('A single task', { exact: true })).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('button', { name: 'Complete A single task', exact: true })).toHaveCount(1);
  } finally {
    await otherContext.close();
  }
});

test('password setup with a slow response has a waiting state and opens Welcome', async ({ page }) => {
  await resetDb();
  await page.goto('/login');
  await page.getByRole('button', { name: 'Use a password instead' }).click();
  await page.getByLabel('Your name').fill('New visitor');
  await page.getByLabel('Username').fill('newvisitor');
  await page.getByLabel('New password', { exact: true }).fill('seven synthetic paper lamps');
  await page.getByLabel('New password again').fill('seven synthetic paper lamps');
  let registrations = 0;
  await page.route('**/api/v1/auth/password/register', async route => {
    registrations++;
    await new Promise(resolve => setTimeout(resolve, 1200));
    await route.continue();
  });
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Working on your sign-in' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Create account' })).toBeDisabled();
  await expect(page).toHaveURL(/\/welcome$/);
  await expect(page.getByRole('heading', { name: 'Welcome, New visitor' })).toBeVisible();
  expect(registrations).toBe(1);
});
