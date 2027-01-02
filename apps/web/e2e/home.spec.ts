import { expect, test, type Locator, type Page } from '@playwright/test';
import { addDays, localToday } from '@lifeos/shared';
import { pool, signIn, lastBackup } from './db';

test('Home shows real tasks and habits and acts on them', { tag: '@critical' }, async ({ context, page }) => {
  await signIn(context);
  await page.goto('/');
  const todo = page.getByRole('region', { name: 'To-do' });
  await expect(todo.getByText('Nothing due today.')).toBeVisible();
  await expect(page.getByText('No habits yet.')).toBeVisible();

  await page.goto('/tasks');
  for (const text of ['Renew library card', 'Fix the jump bug !urgent', 'Edit devlog tomorrow']) {
    await page.getByLabel('New task').fill(text);
    await page.keyboard.press('Enter');
    await expect(page.getByLabel('New task')).toHaveValue('');
  }
  await page.goto('/habits');
  await page.getByLabel('New habit').fill('Stretch every day');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Done: Stretch' })).toBeVisible();

  await page.goto('/');
  await expect(todo.getByRole('button', { name: /^Complete/ }).first()).toHaveAccessibleName('Complete Fix the jump bug');
  await expect(todo.locator('[data-later]', { hasText: 'Edit devlog' }).getByText('tomorrow')).toBeVisible();
  await todo.getByRole('button', { name: 'Complete Renew library card' }).click();
  await expect(page.locator('.undo-toast')).toContainText('Done: Renew library card · +10 XP');
  await page.getByRole('region', { name: 'Habits' }).getByRole('button', { name: 'Done: Stretch' }).click();
  await expect(page.getByRole('status')).toHaveText('Stretch · +5 XP');
  const xp = page.getByRole('region', { name: 'XP' });
  await expect(page.getByText('15 XP today')).toBeVisible();
  await expect(xp.getByRole('listitem').filter({ hasText: 'discipline' }).getByRole('img', { name: '10 of 100 XP' })).toBeVisible();
  await expect(xp.getByRole('listitem').filter({ hasText: 'vitality' }).getByRole('img', { name: '5 of 100 XP' })).toBeVisible();

  await todo.getByRole('button', { name: 'Fix the jump bug', exact: true }).click();
  await todo.getByRole('textbox', { name: 'Rename Fix the jump bug' }).fill('Fix the jump buffer bug');
  await page.keyboard.press('Enter');
  await todo.getByLabel('Add a task').fill('Call the bank');
  await page.keyboard.press('Enter');
  await expect(todo.getByRole('button', { name: 'Call the bank', exact: true })).toBeVisible();

  const res = await page.request.post('/api/v1/tasks', { data: { id: crypto.randomUUID(), title: 'Old errand', dueDate: addDays(localToday(), -2) }, headers: { origin: 'http://localhost:3000' } });
  expect(res.ok()).toBe(true);
  await page.waitForLoadState('networkidle'); // let pending saves finish
  await page.reload();
  await expect(page.getByRole('button', { name: 'Undo: Stretch' })).toBeVisible();
  await expect(todo.getByRole('button', { name: 'Fix the jump buffer bug', exact: true })).toBeVisible();
  await expect(page.getByText('1 task left from earlier days')).toBeVisible();
  await page.getByRole('button', { name: 'Bring to today' }).click();
  await expect(page.locator('.undo-toast')).toContainText('Moved 1 to today');
  await expect(page.getByText('1 task left from earlier days')).toHaveCount(0);
});

test('customize the desktop layout; the phone keeps its own', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/');
  await page.getByRole('link', { name: 'Customize' }).click();
  await expect(page).toHaveURL(/customize=desktop/);
  await page.getByRole('button', { name: 'Remove Water' }).click();
  await page.getByRole('button', { name: 'Edit Habits' }).click();
  await page.getByRole('button', { name: 'Move Habits earlier' }).click();
  await expect(page.getByRole('status')).toHaveText('Habits moved to place 1 of 17');
  await page.getByRole('group', { name: 'Size of Habits' }).getByRole('button', { name: 'Bigger' }).click();
  await expect(page.getByRole('group', { name: 'Size of Habits' }).getByText('Two thirds')).toBeVisible();
  await page.getByRole('button', { name: 'Save layout' }).click();

  const after = ['Mood', 'Sleep', 'Training', /^\d{4} goals$/, 'This week', 'XP', 'Budget', 'Wish list', 'Reading and watching', 'Calendar', 'Countdowns', 'Sleep stages', 'REM sleep', 'Screen time'];
  const custom = ['Habits', "Today's plan", 'To-do', ...after];
  const all = ["Today's plan", 'Habits', 'To-do', 'Water', ...after];
  await expect(page).toHaveURL(/\/$/);
  await page.waitForLoadState('networkidle'); // let pending saves finish
  await page.reload();
  const headings = page.getByRole('heading', { level: 2 });
  await expect(headings).toHaveText(custom);

  await page.setViewportSize({ width: 390, height: 800 });
  await expect(headings).toHaveText(all);

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/?customize=desktop');
  page.once('dialog', (d) => void d.dismiss());
  await page.getByRole('button', { name: 'Reset to default' }).click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(headings).toHaveText(custom);
  await page.goto('/?customize=desktop');
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Reset to default' }).click();
  await expect(page.getByRole('status')).toHaveText('Desktop layout is back to the default');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(headings).toHaveText(all);
});

test('the library adds a removed widget, then a second copy that follows the same data', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/?customize=desktop');
  await page.getByRole('button', { name: 'Remove Water' }).click();
  await expect(page.getByRole('region', { name: 'Water', exact: true })).toHaveCount(0);
  const gallery = page.getByRole('complementary', { name: 'Widget library' });
  await expect(gallery.getByRole('heading', { name: 'Habits Graph' })).toBeVisible();
  await gallery.getByRole('tab', { name: 'Health' }).click();
  await expect(gallery.getByRole('heading', { name: 'Water Bottle' })).toBeVisible();
  await expect(gallery.getByRole('heading', { name: 'Habits Graph' })).toHaveCount(0);
  const add = gallery.getByRole('button', { name: 'Add Water, Bottle' });
  await add.click();
  await expect(page.getByRole('status')).toHaveText('Water added in place 18 of 18');
  await add.click();
  await expect(page.getByRole('status')).toHaveText('Water 2 added in place 19 of 19');
  await gallery.getByRole('tab', { name: 'Today' }).click();
  await gallery.getByRole('button', { name: "Add Today's plan, Timeline" }).click();
  await gallery.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Save layout' }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.reload();

  const water = page.getByRole('region', { name: 'Water' });
  await expect(water).toHaveCount(2);
  await water.first().getByRole('button', { name: 'Create Water, 2 bottles a day' }).click();
  await water.last().getByRole('button', { name: 'Add a full bottle' }).click();
  for (const n of [0, 1]) await expect(water.nth(n).getByRole('meter', { name: 'Water today' })).toHaveAttribute('aria-valuenow', '1');
  // One key press opens one draft, not one in each copy of the plan.
  await expect(page.getByRole('group', { name: "Today's timeline" })).toHaveCount(2);
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.keyboard.press('c');
  await expect(page.locator('.plan-block input')).toHaveCount(1);

  await page.goto('/?customize=desktop');
  await page.getByRole('button', { name: 'Remove Water 2' }).click();
  await page.getByRole('button', { name: 'Save layout' }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.reload();
  await expect(water).toHaveCount(1);
});

test('change the style of a widget, and add Groceries and Quick note', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/?customize=desktop');
  for (const [name, style] of [['Water', 'Round glass'], ['Mood', 'Small'], ['Habits', 'Cards']]) {
    await page.getByRole('button', { name: `Edit ${name}` }).click();
    await page.getByLabel(`Style of ${name}`).selectOption(style!);
  }
  const gallery = page.getByRole('complementary', { name: 'Widget library' });
  await gallery.getByRole('tab', { name: 'Notes and lists' }).click();
  for (const name of ['Groceries, List', 'Quick note, Box']) await gallery.getByRole('button', { name: `Add ${name}` }).click();
  await gallery.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Save layout' }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.reload();

  const water = page.getByRole('region', { name: 'Water' });
  await water.getByRole('button', { name: 'Create Water, 2 bottles a day' }).click();
  await water.getByRole('button', { name: 'Add a full bottle' }).click();
  await expect(water.getByRole('meter', { name: 'Water today' })).toHaveAttribute('aria-valuenow', '1');

  // The small style opens the whole widget from the bottom.
  const mood = page.getByRole('region', { name: 'Mood' });
  await mood.getByRole('button', { name: 'How do you feel?' }).click();
  const sheet = page.getByRole('dialog', { name: 'Mood' });
  await sheet.getByRole('button', { name: 'Bright: energy 3, pleasant 5' }).click();
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(mood.getByRole('button', { name: 'Mood, details' }).getByText('Bright')).toBeVisible(); // the sheet says it too, until it has closed

  const groceries = page.getByRole('region', { name: 'Groceries' });
  await groceries.getByLabel('Add groceries').fill('Milk, eggs');
  await page.keyboard.press('Enter');
  await groceries.getByRole('button', { name: 'Milk' }).click();
  await expect(groceries.getByText('1 to buy')).toBeVisible();
  const note = page.getByRole('region', { name: 'Quick note' });
  await note.getByRole('textbox').fill('Call the bank');
  await note.getByRole('button', { name: 'Save to inbox' }).click();
  await expect(note.getByRole('textbox')).toHaveValue('');
  await expect.poll(async () => JSON.stringify(await (await page.request.get('/api/v1/inbox')).json())).toContain('Call the bank');
});

test('water: one button adds a full bottle, Ctrl+Z takes it back, the bottle size is a setting', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/');
  const water = page.getByRole('region', { name: 'Water' });
  await water.getByRole('button', { name: 'Create Water, 2 bottles a day' }).click();
  const glass = water.getByRole('meter', { name: 'Water today' });
  await water.getByRole('button', { name: 'Add a full bottle' }).click();
  await expect(glass).toHaveAttribute('aria-valuenow', '1');
  await water.getByRole('button', { name: 'Add a full bottle' }).click();
  await expect(glass).toHaveAttribute('aria-valuenow', '2');
  await page.keyboard.press('Control+z');
  await expect(glass).toHaveAttribute('aria-valuenow', '1');
  await expect(water.getByText('0.5 L')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Habits' }).getByText('Water')).toHaveCount(0);

  await water.getByRole('button', { name: 'Water settings' }).click();
  await water.getByLabel('Bottle size').fill('750');
  await water.getByLabel('Bottle size').blur();
  await expect(water.getByText('0.75 L')).toBeVisible();
  await page.waitForLoadState('networkidle'); // let pending saves finish
  await page.reload();
  await expect(glass).toHaveAttribute('aria-valuenow', '1');
  await expect(water.getByText('0.75 L')).toBeVisible();
});

test('drag a widget to a new place while customizing', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/?customize=desktop');
  const headings = page.getByRole('heading', { level: 2 });
  await expect(headings.first()).toHaveText("Today's plan");
  await page.getByRole('region', { name: 'To-do' }).dragTo(page.getByRole('region', { name: "Today's plan" }));
  await expect(page.getByRole('status')).toHaveText(/^To-do moved to place 1 of \d+$/);
  await page.getByRole('button', { name: 'Save layout' }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.waitForLoadState('networkidle'); // let pending saves finish
  await page.reload();
  await expect(headings.first()).toHaveText('To-do');
});

test('a widget keeps its size in your hand, however tall the place under it is', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/health?customize=desktop');
  const card = page.locator('.layout-board').getByRole('region', { name: 'Sleep and recovery' }), onto = page.locator('.layout-board').getByRole('region', { name: 'Digital balance' });
  const [at, to] = [(await card.boundingBox())!, (await onto.boundingBox())!];
  await page.mouse.move(at.x + 80, at.y + 20);
  await page.mouse.down();
  await page.mouse.move(at.x + 120, at.y + 30, { steps: 3 });
  const size = () => card.evaluate((el: HTMLElement) => [el.offsetWidth, el.offsetHeight]);
  const held = await size();
  await page.mouse.move(to.x + 20, to.y + 60, { steps: 8 });
  await expect.poll(async () => (await page.locator('.layout-board [data-held="up"]').boundingBox())!.height).toBeGreaterThan(at.height * 2); // now beside a whole column
  expect(await size()).toEqual(held);
  await page.mouse.up();
  await expect(page.locator('.layout-board [data-held]')).toHaveCount(0);
  await expect(card).not.toHaveAttribute('style', /width/);
});

// The slot is taken while the widget is still held, so dragTo would keep looking for it.
async function carry(page: Page, from: Locator, to: Locator) {
  for (const end of [from, to]) await end.scrollIntoViewIfNeeded();
  const [a, b] = [(await from.boundingBox())!, (await to.boundingBox())!];
  await page.mouse.move(a.x + 20, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
  await page.mouse.up();
}

test('drag a widget from the library into an empty slot, and undo it', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/?customize=desktop');
  await page.getByRole('button', { name: 'Remove To-do' }).click();
  await page.getByRole('button', { name: 'Remove Water' }).click();
  const slot = page.getByRole('button', { name: /^Empty slot Leave it and Habits/ });
  const library = page.getByRole('complementary', { name: 'Widget library' });
  await library.getByRole('tab', { name: 'Today' }).click();
  await carry(page, library.getByRole('listitem').filter({ hasText: 'To-do' }).first().getByRole('heading'), slot);
  const status = page.getByRole('status');
  await expect(status).toHaveText('To-do added in place 3 of 17');
  await expect(slot).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(slot).toBeVisible();

  // The same without dragging: press the slot, then Add.
  await slot.click();
  await expect(library.getByText('press Add to put it in the empty slot after Habits')).toBeVisible();
  await library.getByRole('button', { name: /^Add To-do/ }).first().click();
  await expect(status).toHaveText('To-do added in place 3 of 17');
});

test('drag the edge of a widget to make it bigger; the one beside it makes room', async ({ context, page }) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await signIn(context);
  await page.goto('/?customize=desktop');
  const edge = (name: string) => page.getByRole('slider', { name: `Size of ${name}`, exact: true });
  await expect(edge('Habits')).toHaveAttribute('aria-valuetext', 'Over half');
  const grip = (await edge('Habits').boundingBox())!, row = (await page.locator('.layout-board .widgets').boundingBox())!;
  await page.mouse.move(grip.x + 10, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + 10 + row.width / 30, grip.y + grip.height / 2, { steps: 5 });
  const [left, right] = await Promise.all(['Habits', 'To-do'].map((name) => page.getByRole('region', { name, exact: true }).boundingBox()));
  expect(right!.x - left!.x - left!.width).toBeLessThan(20); // it makes room before the next size is reached
  expect(right!.x).toBeGreaterThan(left!.x + left!.width);
  await page.mouse.move(grip.x + 10 + row.width / 12, grip.y + grip.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByRole('status')).toHaveText('Habits is now two thirds');
  await expect(edge('To-do')).toHaveAttribute('aria-valuetext', 'Third');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(edge('Habits')).toHaveAttribute('aria-valuetext', 'Over half');

  await edge('Water').focus();
  await page.keyboard.press('ArrowRight');
  await expect(edge('Water')).toHaveAttribute('aria-valuetext', 'Third');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test('the library moves away while a widget is dragged out of it', async ({ context, page }) => {
    await signIn(context);
    await page.goto('/?customize=phone');
    const library = page.getByRole('complementary', { name: 'Widget library' });
    await expect(library).toHaveCount(0);
    await page.getByRole('button', { name: 'Widgets', exact: true }).click();
    const from = (await library.getByRole('listitem').first().boundingBox())!;
    const touch = await context.newCDPSession(page);
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    await send('touchStart', from.x + 120, from.y + 60);
    await page.waitForTimeout(350); // the hold that starts a touch drag
    await send('touchMove', from.x + 120, from.y - 20);
    const first = (await page.getByRole('region', { name: "Today's plan" }).boundingBox())!;
    await expect(library).not.toBeInViewport();
    await send('touchMove', 150, first.y + 30);
    await send('touchEnd');
    await expect(page.getByRole('status')).toHaveText(/^Today's plan 2 added in place 1 of \d+$/);
    await expect(library).toBeInViewport();
  });
});

test('the Health cards, milestones and commits work on Home', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/?customize=desktop');
  await page.getByRole('button', { name: 'Edit Training' }).click();
  await page.getByLabel('Style of Training').selectOption('Check-ins');
  const library = page.getByRole('complementary', { name: 'Widget library' });
  for (const name of ['Health goals, Cards', 'Milestones, Timeline', 'Commits, Chart']) await library.getByRole('button', { name: `Add ${name}` }).click();
  await page.getByRole('button', { name: 'Save layout' }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.reload();
  const checkins = page.getByRole('region', { name: 'Workout check-ins' });
  const gym = checkins.getByRole('button', { name: /gym/i }).last();
  await gym.click();
  await expect(gym).toHaveAttribute('aria-pressed', 'true');
  await expect(checkins.getByRole('group', { name: 'Day' }).getByRole('button', { name: /gym/i })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Health goals' }).getByRole('link', { name: /Sleep/ })).toHaveAttribute('href', '/health#aim-sleep');
  await expect(page.getByRole('region', { name: 'Milestones ahead' })).toContainText('No milestones with a date yet');
  await expect(page.getByRole('region', { name: 'Commits' })).toContainText('Link a GitHub repo');
});

test('a page left open past midnight moves to the new day', async ({ context, page }) => {
  await signIn(context);
  await page.clock.install({ time: new Date(2026, 11, 31, 23, 59, 30) });
  await page.goto('/');
  await expect(page.getByRole('banner').getByText('Thursday, December 31')).toBeVisible();
  await page.clock.fastForward('01:00');
  await expect(page.getByRole('banner').getByText('Friday, January 1')).toBeVisible();
});

test('pick a Catppuccin flavour, and Home uses a wide screen', async ({ context, page }) => {
  await signIn(context);
  await page.setViewportSize({ width: 1920, height: 1000 });
  await page.goto('/');
  const html = page.locator('html');
  await page.getByRole('button', { name: /^Change theme/ }).click();
  await page.getByRole('radio', { name: 'Mocha' }).click();
  await expect(html).toHaveAttribute('data-theme', 'mocha');
  await page.waitForLoadState('networkidle'); // let pending saves finish
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'mocha');
  await page.getByRole('button', { name: 'Change theme: Mocha' }).click();
  await expect(page.getByRole('radio', { name: 'Mocha' })).toBeChecked();
  await page.getByRole('radio', { name: 'Latte' }).click();
  await expect(html).toHaveAttribute('data-theme', 'latte');
  expect((await page.locator('.widgets').boundingBox())!.width).toBeGreaterThan(1500);
});

for (const width of [390, 700, 820]) test(`no page scrolls sideways at ${width}px`, async ({ context, page }) => {
  await signIn(context);
  await page.setViewportSize({ width, height: 844 });
  await page.goto('/habits');
  await page.getByLabel('New habit').fill('Meditate in the garden every single morning');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: /^Done: Meditate/ })).toBeVisible();
  for (const path of ['/', '/tasks', '/habits', '/calendar', '/reset', '/projects', '/content', '/learning', '/money', '/health', '/meals']) {
    await page.goto(path);
    await page.waitForLoadState('networkidle'); // content that arrives late can widen the page
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), { message: path }).toBe(0);
    if (path === '/') {
      const spilling = await page.locator('.widget .w-head:not(.sr-only)').evaluateAll((heads) => heads.filter((h) => h.scrollWidth > h.clientWidth).map((h) => h.textContent));
      expect(spilling, 'card headers wider than their card').toEqual([]);
    }
    if (path === '/reset' && width < 700) await page.locator('.look-short').click();
    if (path === '/reset') expect((await page.getByRole('rowheader', { name: /^Meditate/ }).boundingBox())!.width).toBeGreaterThan(80);
  }
});

test('the account menu holds the theme and both sign-outs, and asks before signing out everywhere', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/');
  const account = page.getByRole('button', { name: /^Account/ });
  await expect(page.getByRole('button', { name: 'Sign out', exact: true })).toHaveCount(0);
  await account.click();
  await expect(page.getByRole('group', { name: 'Account' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('group', { name: 'Account' })).toHaveCount(0);
  await account.click();
  page.once('dialog', (d) => void d.dismiss());
  await page.getByRole('button', { name: /Sign out on every device/ }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("today's plan: drag a block, stretch it, click empty time to add and name an event", async ({ context, page }) => {
  await signIn(context);
  await page.goto('/');
  const today = localToday();
  const post = (path: string, data: object) => page.request.post(`/api/v1${path}`, { data, headers: { origin: 'http://localhost:3000' } });
  expect((await post('/calendar/events', { id: crypto.randomUUID(), title: 'Standup', date: today, startTime: '10:00', endTime: '11:00' })).ok()).toBe(true);
  expect((await post('/tasks', { id: crypto.randomUUID(), title: 'Write devlog', dueDate: today, dueTime: '13:00', estimateMinutes: 60 })).ok()).toBe(true);
  await page.waitForLoadState('networkidle'); // let pending saves finish
  await page.reload();
  const plan = page.getByRole('region', { name: "Today's plan" });
  const track = plan.getByRole('group', { name: "Today's timeline" });
  // Only a narrow screen scrolls the plan, and only sideways.
  expect(await plan.locator('.plan-scroll').evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0);
  const hour = (await track.boundingBox())!.width / 15;
  const standup = plan.locator('.plan-block', { hasText: 'Standup' });
  await expect(standup).toHaveAttribute('aria-label', 'Event: Standup, 10:00 AM to 11:00 AM');

  const box = (await standup.boundingBox())!;
  await page.mouse.move(box.x + box.width - 20, box.y + box.height - 6);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 20 + hour / 2, box.y + box.height - 6, { steps: 4 });
  await page.mouse.move(box.x + box.width - 20 + hour, box.y + box.height - 6, { steps: 4 });
  await page.mouse.up();
  await expect(standup).toHaveAttribute('aria-label', 'Event: Standup, 11:00 AM to 12:00 PM');

  const moved = (await standup.boundingBox())!;
  await page.mouse.move(moved.x + moved.width - 3, moved.y + moved.height / 2);
  await page.mouse.down();
  await page.mouse.move(moved.x + moved.width - 3 + hour / 4, moved.y + moved.height / 2, { steps: 4 });
  await page.mouse.move(moved.x + moved.width - 3 + hour / 2, moved.y + moved.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect(standup).toHaveAttribute('aria-label', 'Event: Standup, 11:00 AM to 12:30 PM');

  const t = (await track.boundingBox())!;
  await page.mouse.click(t.x + hour * 7 + 4, t.y + t.height - 4);
  const name = plan.getByRole('textbox', { name: 'New event name' });
  await expect(name).toBeFocused();
  await name.fill('Call the bank');
  await name.press('Enter');
  await expect(plan.locator('.plan-block', { hasText: 'Call the bank' })).toHaveAttribute('aria-label', 'Event: Call the bank, 3:00 PM to 4:00 PM');
  await page.waitForLoadState('networkidle'); // let pending saves finish
  await page.reload();
  await expect(plan.locator('.plan-block', { hasText: 'Standup' })).toHaveAttribute('aria-label', 'Event: Standup, 11:00 AM to 12:30 PM');
  await expect(plan.locator('.plan-block', { hasText: 'Call the bank' })).toBeVisible();
});

test('a stray click saves no event; Delete, R and Ctrl+Z work on what you point at', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/');
  const posts: string[] = [];
  page.on('request', (r) => { if (r.method() === 'POST' && r.url().includes('/calendar/events')) posts.push(r.url()); });
  const plan = page.getByRole('region', { name: "Today's plan" });
  const track = plan.getByRole('group', { name: "Today's timeline" });
  const blocks = plan.locator('.plan-block');
  const bar = page.locator('.undo-toast');
  const name = plan.getByRole('textbox', { name: 'New event name' });

  for (const x of [300, 500, 700]) await track.click({ position: { x, y: 50 } });
  await expect(blocks).toHaveCount(1);
  await name.press('Escape');
  await expect(blocks).toHaveCount(0);
  await page.keyboard.press('c');
  await name.press('Enter');
  await expect(blocks).toHaveCount(0);
  expect(posts).toEqual([]);

  await page.keyboard.press('c');
  await name.fill('Dentist');
  await name.press('Enter');
  await expect(bar).toContainText('Added Dentist');
  await page.keyboard.press('Control+z');
  await expect(bar).toContainText('Undone: Add Dentist');
  await expect(blocks).toHaveCount(0);
  await page.keyboard.press('Control+Shift+z');
  await expect(blocks).toHaveCount(1);

  await blocks.hover();
  await page.keyboard.press('r');
  await plan.getByRole('textbox', { name: 'Rename Dentist' }).fill('Dentist, bring forms');
  await page.keyboard.press('Enter');
  await expect(blocks).toContainText('Dentist, bring forms');
  await blocks.hover();
  await page.keyboard.press('Delete');
  await expect(blocks).toHaveCount(0);
  await expect(bar).toContainText('Deleted Dentist, bring forms');
  await page.waitForResponse((r) => r.request().method() === 'DELETE' && r.ok(), { timeout: 10_000 });
  // The event is gone for good, so the older steps about it are too.
  await page.keyboard.press('Control+z');
  await expect(bar).toContainText('Nothing to undo');

  const todo = page.getByRole('region', { name: 'To-do' });
  await page.keyboard.press('n');
  await page.keyboard.type('Call mum');
  await page.keyboard.press('Enter');
  await todo.getByText('Call mum').hover();
  await page.keyboard.press('Escape');
  await page.keyboard.press('x');
  await expect(todo.getByText('Call mum')).toHaveCount(0);
  await page.keyboard.press('Control+z');
  await expect(todo.getByText('Call mum')).toBeVisible();
  await todo.getByText('Call mum').hover();
  await page.keyboard.press('Delete');
  await expect(todo.getByText('Call mum')).toHaveCount(0);
  await bar.getByRole('button', { name: 'Undo' }).click();
  await expect(todo.getByText('Call mum')).toBeVisible();

  await page.keyboard.press('?');
  const help = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
  await expect(help).toBeVisible();
  await page.keyboard.press('n');
  await expect(todo.getByLabel('Add a task')).not.toBeFocused();
  await page.keyboard.press('Escape');
  await expect(help).toBeHidden();
  await page.keyboard.press('g');
  await page.keyboard.press('c');
  await expect(page).toHaveURL(/\/calendar$/);
  await expect(page.getByPlaceholder("What's happening?")).toHaveCount(0);
});

test('yearly goals: one row per area, progress counted from its page', async ({ context, page }) => {
  await signIn(context);
  const post = (path: string, data: object) => page.request.post(`/api/v1${path}`, { data, headers: { origin: 'http://localhost:3000' } });
  await page.goto('/');
  const goals = page.getByRole('region', { name: /^\d{4} goals$/ });
  await goals.getByLabel(/^Your \d{4} goal$/).fill('Save for a new laptop');
  await goals.getByLabel('Amount to save').fill('2000');
  await goals.getByRole('button', { name: 'Set goal' }).click();
  const money = goals.getByRole('group', { name: 'Save for a' });
  await expect(money.getByText(/\$0 of \$2,000/)).toBeVisible();

  expect((await post('/goals', { id: crypto.randomUUID(), name: 'Laptop', targetCents: 200000, haveCents: 50000, color: 'green' })).ok()).toBe(true);
  await goals.getByRole('group', { name: 'What the goal is about' }).getByRole('button', { name: 'Projects' }).click();
  await goals.getByLabel(/^Your \d{4} goal$/).fill('Ship Study Sim');
  await goals.getByRole('button', { name: 'Set goal' }).click();
  await page.waitForLoadState('networkidle'); // let pending saves finish
  await page.reload();
  await expect(money.getByText(/\$500 of \$2,000/)).toBeVisible();
  await money.getByRole('button', { name: 'Save for a new laptop', exact: true }).click();
  await money.getByRole('textbox').fill('Save for a laptop and a desk');
  await page.keyboard.press('Enter');
  await page.waitForLoadState('networkidle'); // let pending saves finish
  await page.reload();
  await expect(money.getByRole('button', { name: 'Save for a laptop and a desk', exact: true })).toBeVisible();
  await expect(goals.getByRole('group', { name: 'Ship Study Sim' }).getByText('0 of 0 milestones')).toBeVisible();
});

test('Home and Reset keep the #project of a new task', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/');
  const post = (path: string, data: object) => page.request.post(`/api/v1${path}`, { data: { id: crypto.randomUUID(), ...data }, headers: { origin: 'http://localhost:3000' } });
  await post('/projects', { name: 'Moss Hollow', color: 'green' });
  await post('/inbox', { text: 'Paint moss #moss' });
  await page.reload();
  await page.getByLabel('Add a task', { exact: true }).fill('Fix lantern #mo');
  await page.getByRole('option', { name: 'Moss Hollow' }).click();
  await page.keyboard.press('Enter');
  await expect(page.locator('.todo-row', { hasText: 'Fix lantern' }).getByText('Moss Hollow')).toBeVisible();
  await page.goto('/reset');
  await page.getByRole('button', { name: 'Task', exact: true }).click();
  await expect.poll(async () => (await (await page.request.get('/api/v1/tasks')).json()).tasks.filter((t: { projectId: string | null }) => t.projectId).length).toBe(2);
});

test('the last backup is in the account menu, and an old one warns on every page', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/');
  const warning = page.getByText('LifeOS is not being backed up.');
  await page.getByRole('button', { name: /^Account/ }).click();
  await expect(page.getByText('Last backup: in the last day, only on the computer running LifeOS')).toBeVisible();
  await expect(warning).toHaveCount(0);

  try {
    await lastBackup(73, true);
    await page.goto('/tasks');
    await expect(warning).toBeVisible();
    await expect(page.getByText(/Last backup: 3 days ago/)).toBeVisible();
  } finally {
    await lastBackup(1);
  }
});

test('a click anywhere on a card opens its page, and a row opens its item', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/');
  const today = localToday();
  const post = async (path: string, data: object) => expect((await page.request.post(`/api/v1${path}`, { data: { id: crypto.randomUUID(), ...data }, headers: { origin: 'http://localhost:3000' } })).ok()).toBe(true);
  await post('/calendar/events', { title: 'Trip to Oslo', date: addDays(today, 40), showCountdown: true });
  await post('/tasks', { title: 'Post the parcel', dueDate: today });
  await post('/wish', { title: 'Desk lamp' });
  const card = (name: string) => page.getByRole('region', { name, exact: true });
  const home = async () => { await page.goto('/'); await page.waitForLoadState('networkidle'); };

  for (const [name, path] of [['Sleep', '/health'], ['Budget', '/money'], ['Mood', '/health'], ['Water', '/habits'], ['This week', '/reset'], ['Reading and watching', '/downtime'], ['To-do', '/tasks'], ["Today's plan", '/calendar']] as const) {
    await home();
    await card(name).click({ position: { x: 6, y: 6 } });
    await expect(page, name).toHaveURL(new RegExp(`${path}$`));
  }

  await home();
  await card('Countdowns').getByText('Trip to Oslo').click();
  await expect(page).toHaveURL(/\/calendar$/);
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('Trip to Oslo');

  await home();
  await card('Wish list').getByText('Desk lamp').click();
  await expect(page).toHaveURL(/\/money$/);
  await expect(page.locator('.wish-product', { hasText: 'Desk lamp' })).toBeInViewport();

  // Finishing a rename by clicking away stays on Home; the next click opens the task.
  await home();
  const row = card('To-do').locator('.todo-row', { hasText: 'Post the parcel' });
  await row.getByRole('button', { name: 'Post the parcel', exact: true }).click();
  await card('To-do').getByRole('textbox', { name: 'Rename Post the parcel' }).fill('Post the big parcel');
  await card('To-do').click({ position: { x: 6, y: 6 } });
  await expect(card('To-do').getByRole('button', { name: 'Post the big parcel', exact: true })).toBeVisible();
  await expect(page).toHaveURL(/3000\/$/);
  await card('To-do').locator('.todo-row', { hasText: 'Post the big parcel' }).getByRole('link').click();
  await expect(page).toHaveURL(/\/tasks$/);
  await expect(page.locator('.panel[data-open]')).toBeVisible();
});

test('nothing on a laptop shows a scrollbar it does not need', async ({ context, page }) => {
  await signIn(context);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.clock.setFixedTime(new Date().setHours(22, 59)); // the dot for the current time is at the end of its line
  for (const path of ['/', '/tasks', '/habits', '/calendar']) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    const scrolling = await page.evaluate(() => [...document.querySelectorAll('body *')].filter((e) => {
      const { overflowX, overflowY, scrollbarWidth } = getComputedStyle(e);
      const scrolls = (overflow: string) => overflow === 'auto' || overflow === 'scroll';
      return scrollbarWidth !== 'none' && ((scrolls(overflowX) && e.scrollWidth > e.clientWidth) || (scrolls(overflowY) && e.scrollHeight > e.clientHeight));
    }).map((e) => e.className));
    expect(scrolling, path).toEqual([]);
  }
});
