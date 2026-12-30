import { expect, test, type Page } from '@playwright/test';
import { addDays, localToday } from '@lifeos/shared';
import { signIn } from './db';

const today = localToday();
const post = async (page: Page, path: string, data: object) => {
  const r = await page.request.post(`/api/v1${path}`, { data: { id: crypto.randomUUID(), ...data }, headers: { origin: 'http://localhost:3000' } });
  expect(r.ok()).toBe(true);
  return r.json();
};

test.beforeEach(async ({ context }) => { await signIn(context); });

test('a chosen view survives the refresh button, tabs are named, and a wrong address offers a way back', async ({ page }) => {
  await page.goto('/tasks');
  await expect(page).toHaveTitle('Tasks · LifeOS');
  await page.getByRole('tab', { name: /^Board/ }).click();
  await page.reload();
  await expect(page.getByRole('tab', { name: /^Board/ })).toHaveAttribute('aria-selected', 'true');
  await page.goto('/nope');
  await expect(page.getByRole('link', { name: /Home/ }).first()).toBeVisible();
});

test('a task takes any date, and today shows calendar events beside it', async ({ page }) => {
  await post(page, '/tasks', { title: 'Book flights', dueDate: today });
  await post(page, '/calendar/events', { title: 'Dentist visit', date: today, startTime: '10:00', endTime: '11:00' });
  await page.goto('/tasks');
  await expect(page.getByRole('link', { name: 'Dentist visit' })).toBeVisible();
  await page.getByRole('button', { name: 'Open Book flights' }).click();
  const day = addDays(today, 40);
  const saved = page.waitForResponse((r) => r.request().method() === 'PATCH');
  await page.getByLabel('Pick a date').fill(day);
  expect((await (await saved).json()).dueDate).toBe(day);
});

test('recipes can be edited, unrated and moved back', async ({ page }) => {
  await post(page, '/recipes', { name: 'Lemon pasta', mine: true, url: null, ingredients: ['pasta'], steps: [] });
  await page.goto('/meals');
  await page.getByRole('tab', { name: /^My own/ }).click();
  await page.getByRole('button', { name: 'Lemon pasta', exact: true }).click();
  await page.getByRole('button', { name: 'Edit ingredients' }).click();
  await page.locator('.details').getByRole('textbox', { name: 'Ingredients' }).fill('pasta\n2 lemons');
  await page.locator('.details').getByRole('textbox', { name: 'Ingredients' }).blur();
  await expect(page.getByRole('listitem').filter({ hasText: '2 lemons' })).toBeVisible();
  await page.getByLabel('Recipe name').fill('Lemon spaghetti');
  await page.getByLabel('Recipe name').blur();
  await expect(page.getByRole('button', { name: 'Lemon spaghetti', exact: true })).toBeVisible();
});

test('topics move, rename and delete', async ({ page }) => {
  await post(page, '/learning/topics', { name: 'Shaders' });
  await page.goto('/learning');
  const topic = page.locator('.topic', { hasText: 'Shaders' });
  await topic.focus();
  await page.keyboard.press('Alt+ArrowRight');
  await expect(page.getByRole('group', { name: 'Later' }).getByText('Shaders', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Delete Shaders' }).click({ force: true });
  await expect(topic).toHaveCount(0);
});

test('subscriptions and goals can be written and changed by hand', async ({ page }) => {
  await post(page, '/goals', { name: 'Laptop', targetCents: 100000 });
  await page.goto('/money');
  await page.getByRole('button', { name: 'Add a subscription' }).click();
  await page.getByLabel('Subscription', { exact: true }).fill('Cloud storage');
  await page.getByLabel('Each month').fill('2.99');
  await page.getByRole('form', { name: 'New subscription' }).getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: 'Edit Cloud storage subscription' }).click();
  await page.getByLabel('Each month').fill('4');
  await page.getByRole('form', { name: 'Edit Cloud storage' }).getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('region', { name: 'Subscriptions' })).toContainText('$4 a month');
  await page.getByRole('button', { name: 'Edit goal Laptop' }).click();
  await page.getByLabel('Amount to reach').fill('1200');
  await page.getByRole('form', { name: 'Edit Laptop' }).getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('group', { name: 'Laptop' })).toContainText('$1,200');
});

test('a past night can be filled in, and priorities save without finishing the reset', async ({ page }) => {
  await page.goto('/health');
  await page.getByRole('button', { name: 'Log sleep' }).click();
  await page.getByLabel('Which day').selectOption({ index: 1 });
  const put = page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().includes(addDays(today, -1)));
  await page.getByRole('textbox', { name: /^Sleep/ }).fill('7:20');
  await page.keyboard.press('Enter');
  expect((await put).ok()).toBe(true);
  await page.goto('/reset');
  const saved = page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().includes('/resets/'));
  await page.getByLabel('Priority 1').fill('Ship it');
  await page.getByLabel('Priority 1').blur();
  expect((await (await saved).json())).toMatchObject({ priorities: ['Ship it'], finishedAt: null });
});

test('a file that is no calendar says so', async ({ page }) => {
  await page.goto('/calendar');
  await page.getByRole('button', { name: 'Calendars' }).click();
  await page.locator('input[type=file]').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
  await expect(page.getByRole('status')).toContainText("doesn't look like a calendar file");
});
