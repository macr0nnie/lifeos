import { expect, test, type Page } from '@playwright/test';
import { localToday } from '@lifeos/shared';
import { signIn } from './db';

test.beforeEach(({ context }) => signIn(context));

const control = (page: Page) => page.getByRole('button', { name: /^Sync status:/ });
const panel = (page: Page) => page.getByRole('region', { name: 'Sync details' });
async function open(page: Page) {
  if (!(await panel(page).isVisible())) await control(page).click();
  await expect(panel(page)).toBeVisible();
}
const values = (page: Page) => panel(page).locator('dd');
const input = (page: Page) => page.locator('input').and(page.getByLabel('New task'));
const addFromAnotherDevice = async (page: Page, title: string) => {
  const res = await page.request.post('/api/v1/tasks', { headers: { origin: new URL(page.url()).origin }, data: { id: crypto.randomUUID(), title, dueDate: localToday() } });
  expect(res.ok()).toBe(true);
};

test('server checks and actual write acknowledgements stay distinct, including a pending write', async ({ page }) => {
  await page.goto('/tasks');
  await expect(control(page)).toHaveAccessibleName('Sync status: Connected');
  await open(page);
  await expect(values(page).nth(0).locator('time')).toBeVisible();
  await expect(values(page).nth(1)).toHaveText('None in this visit');
  await expect(values(page).nth(3)).toHaveText('0');
  let release!: () => void;
  let seen!: () => void;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  const received = new Promise<void>(resolve => { seen = resolve; });
  await page.route('**/api/v1/tasks', async route => {
    if (route.request().method() !== 'POST') return route.continue();
    seen();
    await waiting;
    await route.continue();
  });
  await input(page).fill('A pending save');
  await input(page).press('Enter');
  await received;
  await expect(control(page)).toHaveAccessibleName('Sync status: Sending (1)');
  await open(page);
  await expect(values(page).nth(3)).toHaveText('1');
  await expect(values(page).nth(1)).toHaveText('None in this visit');
  release();
  await expect(page.getByRole('button', { name: 'Complete A pending save' }).first()).toBeVisible();
  await expect(values(page).nth(3)).toHaveText('0');
  await expect(values(page).nth(1).locator('time')).toBeVisible();
});

test('offline writes are not replayed; reconnect checks but keeps the unsaved draft and waits on newer data', async ({ page, context }) => {
  await page.goto('/tasks');
  await expect(control(page)).toHaveAccessibleName('Sync status: Connected');
  await open(page);
  const before = await values(page).nth(0).locator('time').getAttribute('datetime');
  let writes = 0;
  page.on('request', request => { if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/v1/tasks') writes++; });
  await context.setOffline(true);
  await expect(control(page)).toHaveAccessibleName('Sync status: Offline');
  await expect(panel(page).getByRole('button', { name: 'Retry server check' })).toBeDisabled();
  await input(page).fill('Keep this draft');
  await input(page).press('Enter');
  await expect(input(page)).toHaveValue('Keep this draft');
  await open(page);
  await expect(panel(page).getByText('A write lost its connection.', { exact: false })).toBeVisible();
  await expect(values(page).nth(3)).toHaveText('0');
  await expect(values(page).nth(1)).toHaveText('None in this visit');
  const attempted = writes;
  await context.setOffline(false);
  await expect.poll(() => values(page).nth(0).locator('time').getAttribute('datetime')).not.toBe(before);
  await expect(input(page)).toHaveValue('Keep this draft');
  expect(writes).toBe(attempted);
  await addFromAnotherDevice(page, 'From the phone');
  await panel(page).getByRole('button', { name: 'Check for changes' }).click();
  await expect(panel(page).getByText(/New server changes are waiting/)).toBeVisible();
  await expect(input(page)).toHaveValue('Keep this draft');
  await expect(page.getByRole('button', { name: 'Complete From the phone' })).toHaveCount(0);
  expect(writes).toBe(attempted);
  await panel(page).getByRole('button', { name: 'Dismiss notice' }).click();
  // Clearing the draft is an explicit action; the next read-only check may now safely refresh.
  // The panel closes on clicking outside it; open it again to check.
  await input(page).fill('');
  await open(page);
  await panel(page).getByRole('button', { name: 'Check for changes' }).click();
  await expect(page.getByRole('button', { name: 'Complete From the phone' }).first()).toBeVisible({ timeout: 15_000 });
  expect(writes).toBe(attempted);
});

test('an unanswered check times out rather than claiming sync; a retry recovers on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let release!: () => void;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/v1/changes', async route => { await waiting; await route.abort().catch(() => {}); });
  await page.goto('/tasks');
  await expect(control(page)).toHaveAccessibleName('Sync status: Check failed', { timeout: 15_000 });
  await open(page);
  await expect(values(page).nth(0)).toHaveText('Not checked yet');
  await expect(values(page).nth(1)).toHaveText('None in this visit');
  await expect(panel(page).getByText(/Could not check for changes/)).toBeVisible();
  const bounds = await panel(page).boundingBox();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(390);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  release();
  await page.unroute('**/api/v1/changes');
  await panel(page).getByRole('button', { name: 'Retry server check' }).click();
  await expect(control(page)).toHaveAccessibleName('Sync status: Connected');
  await expect(values(page).nth(0).locator('time')).toBeVisible();
  await expect(values(page).nth(1)).toHaveText('None in this visit');
});

test('manual server checks do not flush deletions still inside the Undo window', async ({ page }) => {
  await page.goto('/tasks');
  await input(page).fill('Keep this task');
  await input(page).press('Enter');
  const task = page.getByRole('button', { name: 'Complete Keep this task' }).first();
  await expect(task).toBeVisible();
  await page.getByRole('button', { name: 'Open Keep this task' }).click();
  let deletes = 0;
  page.on('request', r => { if (r.method() === 'DELETE' && new URL(r.url()).pathname.startsWith('/api/v1/tasks/')) deletes++; });
  await page.getByRole('button', { name: 'Delete task' }).click();
  await open(page);
  await expect(values(page).nth(4)).toHaveText('1');
  await expect(values(page).nth(3)).toHaveText('0');
  await addFromAnotherDevice(page, 'Another change');
  await panel(page).getByRole('button', { name: 'Check for changes' }).click();
  await expect(panel(page).getByText(/New server changes are waiting/)).toBeVisible();
  expect(deletes).toBe(0);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(task).toBeVisible();
  await open(page);
  await expect(values(page).nth(4)).toHaveText('0');
  expect(deletes).toBe(0);
});
