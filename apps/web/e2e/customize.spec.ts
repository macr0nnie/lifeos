import { expect, test, type Page } from '@playwright/test';
import { signIn } from './db';

const said = (page: Page, text: string) => expect(page.getByRole('status').filter({ hasText: text })).toHaveCount(1);

const order = (page: Page) => page.locator('[data-widget]').evaluateAll((all) => all.filter((el) => el.childElementCount).map((el) => (el as HTMLElement).dataset.widget));
const middle = async (page: Page, name: string) => {
  await expect.poll(() => page.evaluate(() => document.getAnimations().filter((a) => a.id === 'glide').length)).toBe(0); // at rest
  const b = (await page.getByRole('region', { name, exact: true }).boundingBox())!; return { left: b.x, x: b.x + b.width / 2, y: b.y + b.height / 2, top: b.y };
};

test('change a page other than Home: remove, move, resize, add one of Home’s widgets, and go back', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/meals');
  await page.getByRole('link', { name: 'Customize' }).click();
  await expect(page).toHaveURL(/\/meals\?customize=desktop/);
  await page.getByRole('button', { name: 'Remove Your cookbook' }).click();
  await said(page, 'Your cookbook removed');
  await page.getByRole('button', { name: 'Edit Grocery list' }).click();
  await page.getByRole('group', { name: 'Size of Grocery list' }).getByRole('button', { name: 'Smaller' }).click();
  await page.getByRole('button', { name: 'Move Grocery list later' }).click();
  const library = page.getByRole('complementary', { name: 'Widget library' });
  await library.getByRole('button', { name: /^Add Water/ }).first().click();
  await said(page, 'Water added in place 3 of 3');
  await page.getByRole('button', { name: 'Save layout' }).click();

  await expect(page).toHaveURL(/\/meals$/);
  await page.reload();
  await expect(page.locator('[data-widget="water"]').getByRole('region', { name: 'Water' })).toBeVisible();
  expect(await order(page)).toEqual(['meals.add', 'meals.groceries', 'water']);
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Habits' }).first()).toBeVisible(); // Home keeps its own layout

  await page.goto('/meals?customize=desktop');
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Reset to default' }).click();
  await said(page, 'Desktop layout is back to the default');
  await page.goto('/meals');
  await expect(page.getByRole('heading', { name: 'Your cookbook' })).toBeVisible();
  expect(await order(page)).toEqual(['meals.groceries', 'meals.add', 'meals.cookbook']);
});

test('the others make room while a widget is held, and it can go under another one', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/meals?customize=desktop');
  const from = await middle(page, 'Add a recipe'), to = await middle(page, 'Grocery list');
  await page.mouse.move(from.x, from.top + 20);
  await page.mouse.down();
  await page.mouse.move(to.left + 20, to.y, { steps: 8 });
  await expect.poll(() => order(page)).toEqual(['meals.add', 'meals.groceries', 'meals.cookbook']); // still held
  await expect(page.locator('[data-held="up"]')).toHaveAttribute('data-widget', 'meals.add');
  await page.mouse.up();
  await expect(page.locator('[data-held]')).toHaveCount(0);
  await said(page, 'Add a recipe moved to place 1 of 3');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => order(page)).toEqual(['meals.groceries', 'meals.add', 'meals.cookbook']);

  const held = await middle(page, 'Add a recipe'), list = await page.getByRole('region', { name: 'Grocery list', exact: true }).boundingBox();
  await page.mouse.move(held.x, held.top + 20);
  await page.mouse.down();
  await page.mouse.move(list!.x + list!.width / 2, list!.y + list!.height - 12, { steps: 8 });
  await expect(page.locator('.widget-column [data-widget]')).toHaveCount(2);
  await page.mouse.up();
  await page.getByRole('button', { name: 'Edit Add a recipe' }).click();
  await page.getByRole('button', { name: 'Give it its own column' }).click();
  await expect(page.locator('.widget-column')).toHaveCount(0);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test('hold a widget and move it with a finger', async ({ context, page }) => {
    await signIn(context);
    await page.goto('/meals?customize=phone');
    const from = await middle(page, 'Grocery list'), to = await middle(page, 'Add a recipe');
    const touch = await context.newCDPSession(page);
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', y = 0) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: 120, y }] });
    await send('touchStart', from.top + 20);
    await page.waitForTimeout(350); // the hold that starts a touch drag
    for (const part of [.3, .6, 1]) await send('touchMove', from.top + 20 + (to.y + 30 - from.top - 20) * part);
    await expect.poll(() => order(page)).toEqual(['meals.add', 'meals.groceries', 'meals.cookbook']);
    await send('touchEnd');
    await said(page, 'Grocery list moved to place 2 of 3');
  });
});

test('every page opens in Customize and shows its own parts', async ({ context, page }) => {
  await signIn(context);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  for (const name of ['tasks', 'habits', 'calendar', 'reset', 'tables', 'content', 'boards', 'notes', 'learning', 'money', 'health', 'meals', 'downtime']) {
    await page.goto(`/${name}?customize=desktop`);
    await expect(page.locator(`.layout-board [data-widget^="${name}"] .edit-card`).first()).toBeVisible();
  }
  expect(errors).toEqual([]);
});
