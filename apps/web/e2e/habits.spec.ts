import { expect, test, type Page } from '@playwright/test';
import { signIn } from './db';

const add = async (page: Page, text: string) => {
  await page.getByLabel('New habit').fill(text);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: `Done: ${text.split(/ (?:\d|AM:|every)/)[0]}` }).first()).toBeVisible();
};

test.beforeEach(async ({ context, page }) => {
  await signIn(context);
  await page.goto('/habits');
});

test('tick, count up and step through habits', { tag: '@critical' }, async ({ page }) => {
  await add(page, 'Stretch every day');
  await page.getByRole('button', { name: 'Done: Stretch' }).click();
  await expect(page.getByRole('status')).toHaveText('Stretch · +5 XP');
  await expect(page.getByRole('button', { name: 'Undo: Stretch' })).toBeVisible();

  await add(page, 'Water 2 bottles');
  for (let i = 0; i < 8; i++) await page.getByRole('button', { name: /^More Water/ }).click();
  await expect(page.getByText('2 of 2 bottles')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Undo: Water/ })).toBeVisible();

  await add(page, 'Skincare AM: cleanse, spf PM: cleanse');
  const skincare = page.getByRole('group', { name: 'Skincare AM' });
  await skincare.getByRole('button', { name: 'Cleanse' }).click();
  await skincare.getByRole('button', { name: 'Spf' }).click();
  await page.getByRole('group', { name: 'Skincare PM' }).getByRole('button', { name: 'Cleanse' }).click();
  await expect(page.getByRole('button', { name: 'Undo: Skincare' })).toBeVisible();

  await page.waitForLoadState('networkidle'); // let pending saves finish

  await page.reload();
  await expect(page.getByRole('button', { name: 'Undo: Stretch' })).toBeVisible();
  await expect(page.getByText('2 of 2 bottles')).toBeVisible();
  await expect(page.getByRole('cell', { name: /Stretch, \d+ \w+, done$/ })).toHaveCount(1);
});

test('named days without "on", and more than 7 times a week', async ({ page }) => {
  await page.getByLabel('New habit').fill('Meditate monday and thursday');
  await expect(page.getByText('Mon, Thu', { exact: true })).toBeVisible();
  await page.getByLabel('New habit').fill('Swim 9x a week');
  await expect(page.getByText('7× a week is the most')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toHaveText('Swim is set to 7 times a week, which is the most');
  await expect(page.getByText('0 of 7 this week')).toBeVisible();
});

test('weekly habits, rest days and settings', async ({ page }) => {
  await add(page, 'Gym 3x a week');
  await expect(page.getByText('0 of 3 this week')).toBeVisible();
  await page.getByRole('button', { name: 'Done: Gym' }).click();
  await expect(page.getByText('1 of 3 this week')).toBeVisible();

  await page.getByRole('button', { name: 'Take a rest day' }).click();
  await expect(page.getByText('Rest day. Daily streaks are paused, nothing is missed.')).toBeVisible();
  await page.waitForLoadState('networkidle'); // let pending saves finish
  await page.reload();
  await expect(page.getByRole('button', { name: 'Resting today' })).toBeVisible();

  await page.getByRole('rowheader', { name: 'Gym' }).click();
  const panel = page.getByRole('region', { name: 'Habit', exact: true });
  await expect(panel.getByText('week streak')).toBeVisible();
  await panel.getByRole('group', { name: 'Schedule' }).getByRole('button', { name: '2×' }).click();
  await expect(page.getByText('1 of 2 this week')).toBeVisible();
  await panel.getByRole('button', { name: 'Archive' }).click();
  await expect(page.getByRole('button', { name: /Gym/ })).toHaveCount(0);
});

test('archived habits can be brought back with their history', async ({ page }) => {
  await add(page, 'Stretch every day');
  await page.getByRole('button', { name: 'Done: Stretch' }).click();
  await expect(page.getByRole('status')).toHaveText('Stretch · +5 XP');
  await page.getByRole('rowheader', { name: 'Stretch' }).click();
  await page.getByRole('button', { name: 'Archive', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Undo: Stretch' })).toHaveCount(0);
  await page.waitForLoadState('networkidle'); // let pending saves finish
  await page.reload();

  await page.getByRole('button', { name: 'Show 1 archived' }).click();
  await page.getByRole('button', { name: 'Unarchive Stretch' }).click();
  await expect(page.getByRole('button', { name: 'Undo: Stretch' })).toBeVisible();
  await expect(page.getByRole('button', { name: /archived/ })).toHaveCount(0);
  await page.waitForLoadState('networkidle'); // let pending saves finish
  await page.reload();
  await expect(page.getByRole('cell', { name: /Stretch, \d+ \w+, done$/ })).toHaveCount(1);
});

test.describe('phone daily logging', () => {
  test.use({ viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true });
  test('large check-in controls, tap and hold, scroll without accidental logging, keyboard details', async ({ page, context }) => {
    await add(page, 'Stretch every day');
    await add(page, 'Water 2 bottles');
    await add(page, 'Skincare AM: cleanse, spf PM: cleanse');
    const today = page.getByRole('region', { name: 'Today' });
    const check = today.getByRole('button', { name: 'Done: Stretch' });
    const plus = today.getByRole('button', { name: 'More Water' });
    const steps = today.getByRole('group', { name: 'Skincare AM' }).getByRole('button', { name: 'Cleanse' });
    for (const control of [plus, steps]) {
      const box = await control.boundingBox();
      expect(box?.width).toBeGreaterThanOrEqual(44);
      expect(box?.height).toBeGreaterThanOrEqual(44);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth === document.documentElement.clientWidth)).toBe(true);
    // The circle is small, the area around it counts too.
    await check.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const circle = (await check.boundingBox())!;
    await page.touchscreen.tap(circle.x - 8, circle.y + circle.height / 2);
    await expect(today.getByRole('button', { name: 'Undo: Stretch' })).toBeVisible();
    const amount = today.getByRole('group', { name: /^Water .*amount/ });
    const beforeTap = await amount.textContent();
    await plus.tap();
    await expect.poll(() => amount.textContent()).not.toBe(beforeTap);
    const beforeSwipe = await amount.textContent();
    await plus.scrollIntoViewIfNeeded();
    const box = (await plus.boundingBox())!;
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    const cdp = await context.newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - 90 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    expect(await amount.textContent()).toBe(beforeSwipe);
    await plus.scrollIntoViewIfNeeded();
    const hold = (await plus.boundingBox())!;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: hold.x + hold.width / 2, y: hold.y + hold.height / 2 }] });
    await expect.poll(() => amount.textContent()).not.toBe(beforeSwipe);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
    await steps.tap();
    await expect(steps).toHaveAttribute('aria-pressed', 'true');
    await today.getByRole('button', { name: 'Open Stretch details' }).focus();
    await page.keyboard.press('Enter');
    const sheet = page.getByRole('region', { name: 'Habit', exact: true });
    await expect(sheet).toBeInViewport();
    const at = await page.evaluate(() => scrollY);
    await sheet.getByRole('button', { name: 'Close' }).tap();
    await expect(sheet).toHaveCount(0);
    expect(await page.evaluate(() => scrollY)).toBe(at);
  });
});

for (const [look, shown] of [['Check-in list', 'Last 7 days'], ['List and week', 'Today'], ['Cards', 'Your habits']] as const) {
  test(`the ${look} look: picked in settings, kept, and it logs like the tiles`, async ({ page }) => {
    await add(page, 'Stretch every day');
    await add(page, 'Water 2 bottles');
    await add(page, 'Skincare AM: cleanse, spf PM: cleanse');
    await page.goto('/settings');
    const picker = page.getByRole('group', { name: 'Habits page' });
    await expect(picker.getByRole('radio', { name: /^Tiles/ })).toBeChecked();
    await picker.getByRole('radio', { name: look }).check();

    await page.goto('/habits');
    await expect(page.getByText(shown, { exact: true }).first()).toBeVisible();
    const today = page.getByRole('region', { name: 'Today' });
    await today.getByRole('button', { name: 'Done: Stretch' }).click();
    for (let i = 0; i < 2; i++) await today.getByRole('button', { name: 'More Water' }).click();
    await today.getByRole('group', { name: 'Skincare AM' }).getByRole('button', { name: 'Cleanse' }).click();
    await page.reload();
    await expect(today.getByRole('button', { name: 'Undo: Stretch' })).toBeVisible();
    await expect(today.getByText('0.5 of 2 bottles')).toBeVisible();
    await expect(today.getByRole('group', { name: 'Skincare AM' }).getByRole('button', { name: 'Cleanse' })).toHaveAttribute('aria-pressed', 'true');
    await today.getByRole('button', { name: 'Open Stretch details' }).click();
    await expect(page.getByRole('region', { name: 'Habit', exact: true })).toBeVisible();

    await page.setViewportSize({ width: 320, height: 640 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  });
}
