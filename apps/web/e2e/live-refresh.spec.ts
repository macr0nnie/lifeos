import { expect, test, type Browser, type Page } from '@playwright/test';
import { pool, signIn } from './db';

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

test('a task added on one device appears on the other without a refresh', { tag: '@critical' }, async ({ page, browser }) => {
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
  await phone.getByRole('tab', { name: /My own/ }).click();
  await expect(phone.getByText('Lentil soup').first()).toBeVisible({ timeout: 4000 });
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

const db = pool();
test.afterAll(() => db.end());

const post = (page: Page, path: string, data: object) => page.request.post(`/api/v1${path}`, { data: { id: crypto.randomUUID(), ...data }, headers: { origin: new URL(page.url()).origin } }).then((r) => expect(r.ok()).toBe(true));
// A save this page did not make, then wait until the page has been drawn again.
const refresh = async (page: Page) => {
  await page.locator('main.content > *').first().evaluate((el) => el.setAttribute('data-old', ''));
  await post(page, '/tasks', { title: 'From another device' });
  await comeBack(page);
  await expect(page.locator('[data-old]')).toHaveCount(0);
};

test('a project linked to GitHub syncs when it is opened, not each time the page loads again', async ({ page }) => {
  await page.goto('/projects');
  const id = crypto.randomUUID();
  await post(page, '/projects', { id, name: 'Moss Hollow', color: 'green' });
  const github = { repo: 'me/lifeos', public: true, send: false, since: null, syncedAt: '2026-12-28T12:00:00Z', error: null };
  await db.query('update projects set github = $1 where id = $2', [JSON.stringify(github), id]);
  let syncs = 0;
  await page.route(`**/api/v1/projects/${id}/github/sync`, (r) => { syncs++; return r.fulfill({ json: { github } }); });
  await page.reload();
  await page.getByRole('tab', { name: 'Moss Hollow' }).click();
  await expect(page.getByRole('button', { name: 'Sync now' })).toBeVisible();
  await expect.poll(() => syncs).toBe(1);
  await refresh(page);
  await expect(page.getByRole('button', { name: 'Sync now' })).toBeVisible();
  await page.waitForTimeout(500);
  expect(syncs).toBe(1);
});

test('a click syncs in the background and shows what came in, but keeps a menu you just opened', async ({ page }) => {
  let asks = 0;
  await page.route('**/api/v1/connections/sync', (r) => { asks++; return r.fulfill({ status: 202 }); });
  const dueDate = new Date().toLocaleDateString('en-CA');
  await page.goto('/tasks');
  await expect.poll(() => asks).toBe(1); // opening LifeOS
  await page.waitForTimeout(5100);
  const heading = page.getByRole('heading', { level: 1 });
  await heading.click();
  await heading.click();
  await expect.poll(() => asks).toBe(2);
  await post(page, '/tasks', { title: 'Came in', dueDate }); // stands in for what a sync found
  await expect(task(page, 'Came in')).toBeVisible({ timeout: 5000 });

  await page.getByRole('button', { name: /^Change theme/ }).first().click();
  const menu = page.getByRole('dialog');
  await expect(menu).toBeVisible();
  await post(page, '/tasks', { title: 'Came in later', dueDate });
  await comeBack(page);
  await page.waitForTimeout(1000);
  await expect(menu).toBeVisible();
  await expect(task(page, 'Came in later')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await comeBack(page);
  await expect(task(page, 'Came in later')).toBeVisible();
});

test('loading again keeps the chosen view on every page', async ({ page }) => {
  const tab = (name: RegExp | string) => page.getByRole('tab', { name });

  await page.goto('/tasks');
  await post(page, '/projects', { name: 'Moss Hollow', color: 'green' });
  await tab(/^Week/).click();
  await page.getByRole('button', { name: 'Next week' }).click();
  await refresh(page);
  await expect(tab(/^Week/)).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Next week', { exact: true })).toBeVisible();

  for (const [path, name] of [['/calendar', /^Month/i], ['/projects', 'Moss Hollow'], ['/learning', /^Books/], ['/meals', /^My own/]] as const) {
    await page.goto(path);
    await tab(name).click();
    await refresh(page);
    await expect(tab(name)).toHaveAttribute('aria-selected', 'true');
  }

  await page.goto('/money');
  const month = page.getByRole('group', { name: 'Month' }).locator('[aria-live]');
  const thisMonth = await month.innerText();
  await page.getByRole('button', { name: /^Earlier month/ }).click();
  await expect(month).not.toHaveText(thisMonth);
  const earlier = await month.innerText();
  await refresh(page);
  await expect(month).toHaveText(earlier);

  // Another page, and this one opened again, start on their first view.
  await page.getByRole('link', { name: 'Tasks', exact: true }).click();
  await expect(tab(/^Day/)).toHaveAttribute('aria-selected', 'true');
});

test('the top bar says when a change is not saved, and when LifeOS cannot be reached', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/');
  const bar = page.locator('.save-status');
  await expect(bar).toHaveText('Connected');
  const catchIt = async (text: string) => { await page.getByLabel('Catch a thought').fill(text); await page.keyboard.press('Enter'); };

  await page.route('**/api/v1/inbox', (r) => r.fulfill({ status: 503, json: {} }), { times: 1 });
  await catchIt('Buy stamps');
  await expect(bar).toHaveText('Not saved');
  await expect(async () => { await catchIt('Buy stamps'); await expect(bar).toHaveText('Connected', { timeout: 1000 }); }).toPass(); // a second submit right after the first is dropped

  await page.route('**/api/v1/**', (r) => r.abort());
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await expect(bar).toHaveText('Offline');
  await page.unroute('**/api/v1/**');
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(bar).toHaveText('Connected');

  await page.route('**/api/v1/inbox', async (r) => { await new Promise((done) => setTimeout(done, 1500)); await r.continue(); }, { times: 1 });
  await catchIt('Water plants');
  await expect(bar).toHaveText('Saving…');
  await expect(bar).toHaveText('Connected');
});
