import { expect, test, type Page } from '@playwright/test';
import { signIn } from './db';

test.beforeEach(({ context }) => signIn(context));

const send = async (page: Page, box: string, text: string) => {
  await page.locator('input').and(page.getByLabel(box)).first().fill(text);
  await page.keyboard.press('Enter');
};

for (const [path, box] of [['/tasks', 'New task'], ['/', 'Add a task'], ['/habits', 'New habit']] as const) {
  test(`${box}: the text comes back when the save fails, and can be sent again`, async ({ page, context }) => {
    await page.goto(path);
    const input = page.locator('input').and(page.getByLabel(box)).first();
    await expect(input).toBeVisible();
    await context.setOffline(true);
    await send(page, box, 'Buy milk');
    await expect(page.getByRole('status')).toHaveText("Can't reach LifeOS. Check your connection and try again.");
    await expect(input).toHaveValue('Buy milk');

    await context.setOffline(false);
    await page.waitForTimeout(1000); // SubmitGuard drops the same text sent twice within a second
    await input.press('Enter');
    await expect(page.getByRole('button', { name: /^(Complete|Done:) Buy milk/ }).first()).toBeVisible();
    await expect(input).toHaveValue('');
  });
}

test('routine boxes keep the text when the save fails', async ({ page, context }) => {
  await page.goto('/tasks');
  await page.getByRole('tab', { name: /^Routines/ }).click();
  await context.setOffline(true);
  for (const box of ['New routine', 'New area']) {
    await send(page, box, 'Kitchen');
    await expect(page.locator('input').and(page.getByLabel(box)).first()).toHaveValue('Kitchen');
    await expect(page.getByRole('status')).toHaveText(/Can't reach LifeOS/);
  }
});

test('an hour of the day keeps the text when the save fails', async ({ page, context }) => {
  await page.goto('/tasks');
  await page.getByLabel("Today's schedule").click({ position: { x: 100, y: 14 * 40 } });
  await context.setOffline(true);
  await page.keyboard.type('Call Sam');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toHaveText(/Can't reach LifeOS/);
  await expect(page.getByLabel(/^New task at/)).toHaveValue('Call Sam');
});

test('a new board card keeps its name when the save fails', async ({ page, context }) => {
  await page.goto('/tasks');
  await page.getByRole('tab', { name: /^Board/ }).click();
  await page.getByRole('button', { name: 'New card in Doing' }).click();
  await context.setOffline(true);
  await page.keyboard.type('Call Sam');
  await page.getByRole('heading', { name: 'Tasks', level: 1 }).click();
  await expect(page.getByRole('status')).toHaveText(/Can't reach LifeOS/);
  await expect(page.getByLabel('Card name')).toHaveValue('Call Sam');
});

test('text typed while a save is failing is kept too', async ({ page }) => {
  await page.goto('/tasks');
  let fail = () => {};
  const waiting = new Promise<void>((r) => { fail = r; });
  await page.route('**/api/v1/tasks', async (r) => { if (r.request().method() !== 'POST') return r.continue(); await waiting; await r.abort(); });
  await send(page, 'New task', 'Buy milk');
  await page.getByLabel('New task').fill('Call mum');
  fail();
  await expect(page.getByLabel('New task')).toHaveValue('Buy milk Call mum');
});

test('a refused save says what is wrong', async ({ page }) => {
  await page.goto('/tasks');
  await send(page, 'New task', 'Pay rent every 500 days');
  await expect(page.getByRole('status')).toHaveText('A repeat can be every 1 to 365 days, weeks or months');
  await expect(page.getByLabel('New task')).toHaveValue('Pay rent every 500 days');
  await send(page, 'New task', 'Call mum at 9:75');
  await expect(page.getByRole('button', { name: 'Complete Call mum at 9:75' }).first()).toBeVisible();

  await page.goto('/habits');
  await send(page, 'New habit', 'Run 0 km');
  await expect(page.getByRole('status')).toHaveText('The amount must be more than 0');
  await expect(page.getByLabel('New habit')).toHaveValue('Run 0 km');
});
