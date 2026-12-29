import { expect, test, type Browser, type Page } from '@playwright/test';
import { signIn } from './db';

// The same person signed in on a second device.
async function secondDevice(browser: Browser, page: Page, path: string) {
  const context = await browser.newContext({ storageState: await page.context().storageState(), viewport: { width: 390, height: 844 } });
  const phone = await context.newPage();
  await phone.goto(path);
  return phone;
}
const add = async (page: Page, title: string) => {
  const box = page.locator('input').and(page.getByLabel('New task'));
  await box.fill(title);
  await box.press('Enter');
  await expect(box).toHaveValue('');
};
// What the browser reports when the phone is unlocked or the tab is opened again.
const comeBack = (page: Page) => page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });
const task = (page: Page, title: string) => page.getByRole('button', { name: new RegExp(`^(Complete|Done:) ${title}`) }).first();

test.beforeEach(({ context }) => signIn(context));

test('a task added on one device appears on the other without a refresh', async ({ page, browser }) => {
  await page.goto('/tasks');
  const phone = await secondDevice(browser, page, '/tasks');
  const box = phone.locator('input').and(phone.getByLabel('New task'));
  await expect(box).toBeVisible();

  await add(page, 'Buy milk');
  await expect(task(phone, 'Buy milk')).toBeVisible({ timeout: 15_000 });

  // Text that is not saved yet stays, and the other change follows once it is.
  await box.fill('Half typed');
  await add(page, 'Call Sam');
  await comeBack(phone);
  await phone.waitForTimeout(1500);
  await expect(box).toHaveValue('Half typed');
  await expect(task(phone, 'Call Sam')).toHaveCount(0);
  await box.press('Enter');
  await expect(task(phone, 'Half typed')).toBeVisible();
  await expect(async () => {
    await comeBack(phone);
    await expect(task(phone, 'Call Sam')).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 12_000 }); // after the Undo message for the new task is gone
  await phone.context().close();
});

test('coming back to a page that loads in the browser shows changes at once', async ({ page, browser }) => {
  await page.goto('/meals');
  const phone = await secondDevice(browser, page, '/meals');
  await expect(phone.getByRole('region', { name: 'Grocery list' })).toBeVisible();
  await page.request.post('/api/v1/recipes', { data: { id: crypto.randomUUID(), name: 'Lentil soup', mine: true }, headers: { origin: new URL(page.url()).origin } });
  await comeBack(phone);
  // Loading again puts the page back on its first tab, so a click made before that is lost.
  await expect(async () => {
    await phone.getByRole('tab', { name: /My own/ }).click();
    await expect(phone.getByText('Lentil soup').first()).toBeVisible({ timeout: 500 });
  }).toPass({ timeout: 6000 }); // sooner than the 10-second check
  await phone.context().close();
});

test("a page's own saves do not load it again", async ({ page }) => {
  await page.goto('/tasks');
  await add(page, 'Mine');
  let loads = 0;
  page.on('request', (r) => { if (r.headers()['rsc'] && !r.headers()['next-router-prefetch'] && new URL(r.url()).pathname === '/tasks') loads++; });
  await page.waitForTimeout(18_000);
  expect(loads).toBe(0);
});
