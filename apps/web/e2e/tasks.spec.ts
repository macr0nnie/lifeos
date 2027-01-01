import { expect, test, type Page } from '@playwright/test';
import { localToday, addDays, weekday, weekOf } from '@lifeos/shared';
import { signIn } from './db';

const add = async (page: Page, text: string) => {
  await page.getByLabel('New task').fill(text);
  await page.keyboard.press('Enter');
};
const view = (page: Page, name: string) => page.getByRole('tab', { name: new RegExp(`^${name}`) }).click();

test.beforeEach(async ({ context, page }) => {
  await signIn(context);
  await page.goto('/tasks');
});

test('capture, finish and reschedule tasks', { tag: '@critical' }, async ({ page }) => {
  // Week shows only this week, so on a Sunday "tomorrow" is not in it: run that day as Saturday.
  if (new Date().getDay() === 0) {
    await page.clock.setSystemTime(Date.now() - 86_400_000);
    await page.reload();
  }
  const column = page.getByRole('complementary', { name: 'Task panel' });
  await expect(column).toHaveCount(0); // nothing open, no column
  await page.getByLabel('New task').fill('Edit devlog tomorrow #creator !high');
  await expect(page.getByText('# creator')).toBeVisible();
  await expect(page.getByText('⚑ High')).toBeVisible();
  await page.keyboard.press('Enter');
  await add(page, 'Renew library card');

  const day = page.getByRole('region', { name: 'Day page' });
  await expect(day.getByText('Renew library card')).toBeVisible();
  await expect(day.getByText('Edit devlog')).toHaveCount(0);

  await page.getByRole('button', { name: 'Complete Renew library card' }).click();
  await expect(page.locator('.undo-toast')).toContainText('Done: Renew library card · +10 XP');

  const sunday = weekday(localToday()) === 6; // tomorrow is then in next week, so the Week view doesn't have it
  await view(page, sunday ? 'Board' : 'Week');
  const task = sunday ? page.getByRole('button', { name: 'Open Edit devlog' }) : page.getByRole('region', { name: 'Week' }).getByText('Edit devlog');
  await expect(task).toBeVisible();

  await task.click();
  await page.getByRole('group', { name: 'When' }).getByRole('button', { name: 'Someday' }).click();
  await view(page, 'Someday');
  await expect(page.getByRole('button', { name: 'Edit devlog', exact: true })).toBeVisible();

  await page.waitForLoadState('networkidle'); // let pending saves finish

  await page.reload();
  await view(page, 'Someday');
  await expect(page.getByRole('button', { name: 'Edit devlog', exact: true })).toBeVisible();
});

test('drag a card across the board', async ({ page }) => {
  await add(page, 'Fix the jump buffer bug');
  await view(page, 'Board');
  const card = page.locator('.kc', { hasText: 'Fix the jump buffer bug' });
  await card.dragTo(page.getByRole('region', { name: 'Doing' }));
  await expect(page.getByRole('region', { name: 'Doing' }).getByText('Fix the jump buffer bug')).toBeVisible();

  await page.waitForLoadState('networkidle'); // let pending saves finish

  await page.reload();
  await view(page, 'Board');
  await expect(page.getByRole('region', { name: 'Doing' }).getByText('Fix the jump buffer bug')).toBeVisible();
});

test('add a card in a board column, with its details picked by clicking', async ({ page }) => {
  await page.request.post('/api/v1/projects', { data: { id: crypto.randomUUID(), name: 'Moss Hollow', color: 'green' }, headers: { origin: 'http://localhost:3000' } });
  await add(page, 'Already there');
  await page.reload();
  await view(page, 'Board');
  await expect(page.getByLabel('New task')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^New card in/ })).toHaveCount(3); // not in Done

  const doing = page.getByRole('region', { name: 'Doing' });
  const name = page.getByRole('textbox', { name: 'Card name' });
  await doing.getByRole('button', { name: 'New card in Doing' }).click();
  await expect(name).toBeFocused();
  await page.keyboard.type('Plan friday demo');
  await doing.getByLabel('When').selectOption('Tomorrow');
  await doing.getByLabel('Project').selectOption('Moss Hollow');
  await doing.getByLabel('Priority').selectOption('high');
  await doing.getByRole('button', { name: 'Add', exact: true }).click();
  const card = doing.locator('.kc', { hasText: 'Plan friday demo' }); // the words are the name, not a date
  await expect(card).toContainText('Moss Hollow');
  await expect(card).toContainText('Tomorrow');

  // The next card is ready to name; clicking away keeps it, and an empty one or Escape adds nothing.
  await expect(name).toBeFocused();
  await expect(name).toHaveValue('');
  await page.keyboard.type('Second card');
  await page.getByRole('heading', { name: 'Tasks', level: 1 }).click();
  await expect(name).toHaveCount(0);
  await expect(doing.locator('.kc .t')).toHaveText(['Second card', 'Plan friday demo']);
  await page.keyboard.press('n');
  await expect(name).toBeFocused();
  await page.keyboard.type('Never mind');
  await page.keyboard.press('Escape');
  await expect(name).toHaveCount(0);

  const todo = page.getByRole('region', { name: 'To do' });
  await todo.getByRole('button', { name: 'New card in To do' }).click();
  await page.keyboard.type('On top');
  await page.keyboard.press('Enter');
  await expect(todo.locator('.kc .t').first()).toHaveText('On top');

  await page.waitForLoadState('networkidle'); // let pending saves finish
  await page.reload();
  await view(page, 'Board');
  await expect(doing.locator('.kc .t')).toHaveText(['Second card', 'Plan friday demo']);
  await expect(todo.locator('.kc .t').first()).toHaveText('On top');
  await expect(page.getByText('Never mind')).toHaveCount(0);
});

test('routines come back after the set days, and a tick can be undone', async ({ page }) => {
  await view(page, 'Routines');
  await page.getByLabel('New routine').fill('Laundry every 7 days');
  await page.keyboard.press('Enter');
  const routines = page.getByRole('region', { name: 'Routines' });
  await expect(routines.getByText('due today', { exact: true })).toBeVisible();
  await routines.getByRole('button', { name: 'Done: Laundry' }).click();
  await expect(routines.getByText('done today')).toBeVisible();
  await page.keyboard.press('Control+z');
  await expect(routines.getByText('due today', { exact: true })).toBeVisible();
});

test('own areas with an icon, and routines that can be edited, snoozed and skipped', async ({ page }) => {
  await view(page, 'Routines');
  await page.getByRole('textbox', { name: 'New area' }).fill('Career');
  await page.keyboard.press('Enter');
  const panel = page.getByRole('complementary', { name: 'Edit area' });
  await panel.getByRole('button', { name: 'career' }).click();
  await panel.getByRole('button', { name: 'Close' }).click();

  const career = page.getByRole('region', { name: 'Career' });
  await career.getByRole('textbox', { name: 'Add to Career' }).fill('Update resume every 3 months');
  await page.keyboard.press('Enter');
  await career.getByRole('button', { name: 'Update resume', exact: true }).click();
  const editor = page.getByRole('complementary', { name: 'Edit routine' });
  await expect(editor.getByLabel('How many')).toHaveValue('3');
  await editor.getByRole('button', { name: 'Snooze 3 days' }).click();
  await expect(career.getByText('in 3 days')).toBeVisible();
  await editor.getByLabel('Unit').selectOption('weeks');
  await expect(career.getByText('due today')).toBeVisible();
  await editor.getByRole('button', { name: 'Skip this time' }).click();
  await expect(career.getByText('in 21 days')).toBeVisible();

  await page.reload();
  await view(page, 'Routines');
  await expect(career.getByText('in 21 days')).toBeVisible();
  await career.getByRole('button', { name: 'Edit area Career' }).click();
  await expect(panel.getByRole('button', { name: 'career' })).toHaveAttribute('aria-pressed', 'true');
});

test('a routine moves to another day with the keyboard', async ({ page }) => {
  await view(page, 'Routines');
  await page.getByLabel('New routine').fill('Clear out Downloads #computer');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: 'Computer' }).getByText('Clear out Downloads')).toBeVisible();
  await page.getByRole('tab', { name: 'Next 7 days' }).click();
  await page.locator('[data-day="0"]').getByRole('button', { name: 'Clear out Downloads', exact: true }).press('Alt+ArrowRight');
  await expect(page.locator('[data-day="1"]').getByText('Clear out Downloads')).toBeVisible();
});

test('undo and redo with Ctrl+Z; a delete waits and can be undone', async ({ page }) => {
  await add(page, 'Water the plants');
  const bar = page.locator('.undo-toast');
  await page.getByLabel('New task').fill('half typed');
  await page.getByLabel('New task').press('Control+z');
  await expect(bar).not.toContainText('Undone');

  await page.getByRole('button', { name: 'Complete Water the plants' }).click();
  await expect(page.locator('.undo-toast')).toContainText('Done: Water the plants · +10 XP');
  await page.keyboard.press('Control+z');
  await expect(bar).toContainText('Undone: Finish Water the plants');
  await expect(page.getByRole('button', { name: 'Complete Water the plants' })).toBeVisible();
  await page.keyboard.press('Control+Shift+z');
  await expect(bar).toContainText('Redone: Finish Water the plants');
  await expect(page.getByRole('button', { name: 'Complete Water the plants' })).toHaveCount(0);
  await page.keyboard.press('Control+z');
  await expect(page.getByRole('button', { name: 'Complete Water the plants' })).toBeVisible();

  const day = page.getByRole('region', { name: 'Day page' });
  await day.getByRole('button', { name: 'Open Water the plants' }).click();
  await page.getByRole('button', { name: 'Delete task' }).click();
  await expect(bar).toContainText('Deleted Water the plants');
  await expect(day.getByText('Water the plants')).toHaveCount(0);
  await bar.getByRole('button', { name: 'Undo' }).click();
  await expect(day.getByText('Water the plants')).toBeVisible();
  await page.waitForLoadState('networkidle'); // let pending saves finish
  await page.reload();
  await expect(day.getByText('Water the plants')).toBeVisible();

  await day.getByRole('button', { name: 'Open Water the plants' }).click();
  await page.getByRole('button', { name: 'Delete task' }).click();
  await page.waitForTimeout(5500);
  await page.waitForLoadState('networkidle'); // let pending saves finish
  await page.reload();
  await expect(day.getByRole('button', { name: /Water the plants/ })).toHaveCount(0);
});

test('reorder cards on the board by drag and by keyboard; the order is kept', async ({ page }) => {
  // A slow save must not let the next task overtake it.
  await page.route('**/api/v1/tasks', async (route) => {
    if (route.request().postData()?.includes('"Second"')) await new Promise((r) => setTimeout(r, 500));
    await route.continue();
  });
  for (const t of ['First', 'Second', 'Third']) await add(page, t);
  await view(page, 'Board');
  const todo = page.getByRole('region', { name: 'To do' });
  const order = () => todo.locator('.kc .t').allTextContents();
  await expect.poll(order).toEqual(['First', 'Second', 'Third']);

  await todo.locator('.kc', { hasText: 'Third' }).dragTo(todo.locator('.kc', { hasText: 'First' }), { targetPosition: { x: 10, y: 2 } });
  await expect.poll(order).toEqual(['Third', 'First', 'Second']);
  await todo.getByRole('button', { name: 'Open First' }).focus();
  await page.keyboard.press('Alt+ArrowDown');
  await expect.poll(order).toEqual(['Third', 'Second', 'First']);

  await page.waitForLoadState('networkidle'); // let pending saves finish

  await page.reload();
  await view(page, 'Board');
  await expect.poll(order).toEqual(['Third', 'Second', 'First']);
});

test('an empty add explains itself, and a delete can be undone until it is sent', async ({ page }) => {
  await page.getByLabel('New task').press('Enter');
  await expect(page.getByRole('alert').filter({ hasText: 'Type a task first' })).toBeVisible();

  await add(page, 'Old gym plan');
  const day = page.getByRole('region', { name: 'Day page' });
  const open = () => day.getByRole('button', { name: 'Open Old gym plan' }).click();
  await open();
  await page.getByRole('button', { name: 'Delete task' }).click();
  await expect(day.getByText('Old gym plan')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(day.getByText('Old gym plan')).toBeVisible();

  const deleted = page.waitForResponse((r) => r.request().method() === 'DELETE' && r.url().includes('/tasks/'), { timeout: 10_000 });
  await open();
  await page.getByRole('button', { name: 'Delete task' }).click();
  await deleted;
  await page.waitForLoadState('networkidle'); // let pending saves finish
  await page.reload();
  await expect(page.getByRole('region', { name: 'Day page' }).getByText('Old gym plan')).toHaveCount(0);
});

test('click a task title to rename it; Escape cancels', async ({ page }) => {
  await add(page, 'Draft devlog');
  const day = page.getByRole('region', { name: 'Day page' });
  await day.getByRole('button', { name: 'Draft devlog', exact: true }).click();
  const field = day.getByRole('textbox', { name: 'Rename Draft devlog' });
  await field.fill('Draft devlog #5');
  await field.press('Enter');
  await expect(day.getByRole('button', { name: 'Draft devlog #5', exact: true })).toBeVisible();
  await day.getByRole('button', { name: 'Draft devlog #5', exact: true }).click();
  await day.getByRole('textbox', { name: 'Rename Draft devlog #5' }).fill('Nope');
  await page.keyboard.press('Escape');
  await page.waitForLoadState('networkidle'); // let pending saves finish
  await page.reload();
  await expect(page.getByRole('region', { name: 'Day page' }).getByRole('button', { name: 'Draft devlog #5', exact: true })).toBeVisible();
});

test('on the day page, drag a timed task to a new time, stretch it, and nudge it with Alt+arrows', async ({ page }) => {
  const today = localToday();
  const res = await page.request.post('/api/v1/tasks', { data: { id: crypto.randomUUID(), title: 'Stretch', dueDate: today, dueTime: '10:00', estimateMinutes: 60 }, headers: { origin: 'http://localhost:3000' } });
  expect(res.ok()).toBe(true);
  await page.waitForLoadState('networkidle'); // let pending saves finish
  await page.reload();
  const block = page.getByRole('button', { name: /^Stretch, / });
  await expect(block).toHaveAccessibleName('Stretch, 10:00 AM, 60 minutes');
  const box = (await block.boundingBox())!;
  await page.mouse.move(box.x + 10, box.y + 6);
  await page.mouse.down();
  await page.mouse.move(box.x + 10, box.y + 46, { steps: 4 });
  await page.mouse.move(box.x + 10, box.y + 86, { steps: 4 });
  await page.mouse.up();
  await expect(block).toHaveAccessibleName('Stretch, 12:00 PM, 60 minutes');

  const moved = (await block.boundingBox())!;
  await page.mouse.move(moved.x + 10, moved.y + moved.height - 2);
  await page.mouse.down();
  await page.mouse.move(moved.x + 10, moved.y + moved.height + 20, { steps: 4 });
  await page.mouse.move(moved.x + 10, moved.y + moved.height + 40, { steps: 4 });
  await page.mouse.up();
  await expect(block).toHaveAccessibleName('Stretch, 12:00 PM, 120 minutes');

  await block.focus();
  await page.keyboard.press('Alt+ArrowDown');
  await expect(block).toHaveAccessibleName('Stretch, 12:15 PM, 120 minutes');
  await page.waitForLoadState('networkidle'); // let pending saves finish
  await page.reload();
  await expect(page.getByRole('button', { name: /^Stretch, / })).toHaveAccessibleName('Stretch, 12:15 PM, 120 minutes');
});

test('row shortcuts: rename, move to tomorrow, finish, delete, switch view', async ({ page }) => {
  for (const t of ['Alpha', 'Beta']) await add(page, t);
  const day = page.getByRole('region', { name: 'Day page' });
  await page.getByLabel('New task').blur();
  await day.getByText('Alpha').hover();
  await page.keyboard.press('r');
  await day.getByRole('textbox', { name: 'Rename Alpha' }).fill('Alpha two');
  await page.keyboard.press('Enter');
  await day.getByText('Alpha two').hover();
  await page.keyboard.press('s');
  await expect(day.getByText('Alpha two')).toHaveCount(0);
  await page.keyboard.press('Control+z');
  await expect(day.getByText('Alpha two')).toBeVisible();

  // The open task wins over the one under the pointer.
  await day.getByRole('button', { name: 'Open Beta' }).click();
  await day.getByText('Alpha two').hover();
  await page.keyboard.press('Delete');
  await expect(day.getByText('Beta')).toHaveCount(0);
  await expect(day.getByText('Alpha two')).toBeVisible();
  await day.getByText('Alpha two').hover();
  await page.keyboard.press('x');
  await expect(page.locator('.undo-toast')).toContainText('Done: Alpha two · +10 XP');
  await page.keyboard.press('3');
  await expect(page.getByRole('tab', { name: /^Board/ })).toHaveAttribute('aria-selected', 'true');
});

test('on a phone, titles are readable and an opened task is on screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await add(page, 'Renew library card');
  const day = page.getByRole('region', { name: 'Day page' });
  expect((await day.locator('.ln .title', { hasText: 'Renew library card' }).boundingBox())!.width).toBeGreaterThan(150);
  await day.getByRole('button', { name: 'Open Renew library card' }).click();
  const panel = page.getByRole('complementary', { name: 'Task panel' });
  await expect(panel.getByRole('textbox', { name: 'Title' })).toBeInViewport();
  await panel.getByRole('button', { name: 'Close' }).click();
  await expect(panel).toHaveCount(0);
});

test('write on the day page: under the list or on an hour, with projects suggested after #', async ({ page }) => {
  const project = (name: string) => page.request.post('/api/v1/projects', { data: { id: crypto.randomUUID(), name, color: 'green' }, headers: { origin: 'http://localhost:3000' } });
  for (const name of ['Homework', 'Moss Hollow', 'Home']) await project(name);
  await page.reload();
  const day = page.getByRole('region', { name: 'Day page' });
  const line = day.getByLabel('New task', { exact: true });
  const picks = page.getByRole('listbox', { name: 'Projects' });
  await expect(page.getByRole('complementary', { name: 'Task panel' })).toHaveCount(0);

  // Empty paper below the list is the line's own click area.
  await day.locator('.day-list').click({ position: { x: 300, y: 400 } });
  await expect(line).toBeFocused();
  await page.keyboard.type('Draw the map #');
  await expect(picks.getByRole('option')).toHaveCount(3);
  await page.keyboard.type('hol');
  await expect(picks.getByRole('option')).toHaveText(['Moss Hollow']);
  await page.keyboard.press('Enter');
  await expect(line).toHaveValue('Draw the map #MossHollow ');
  await expect(day.getByText('# Moss Hollow')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(day.locator('.ln', { hasText: 'Draw the map' }).getByTitle('Moss Hollow')).toBeVisible();
  await expect(line).toBeFocused();

  // A full name needs one Enter; Escape closes the list and keeps the text; a new name says so.
  await page.keyboard.type('Sweep #home');
  await expect(picks.getByRole('option')).toHaveText(['Home', 'Homework']);
  await page.keyboard.press('Enter');
  await expect(day.locator('.ln', { hasText: 'Sweep' }).getByTitle('Home', { exact: true })).toBeVisible();
  await page.keyboard.type('Read #h');
  await page.keyboard.press('Escape');
  await expect(picks).toHaveCount(0);
  await expect(line).toHaveValue('Read #h');
  await line.fill('Read #garden');
  await expect(day.getByText('# garden · new project')).toBeVisible();
  await line.fill('');
  await page.keyboard.press('Enter');
  await expect(day.getByRole('alert')).toHaveText('Type a task first');

  // Click an hour: the grid starts at 08:00 with 40px an hour.
  const hours = day.getByLabel("Today's schedule");
  await hours.click({ position: { x: 100, y: 6 * 40 } });
  await expect(page.getByLabel('New task at 2:00 PM')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('.hour-draft')).toHaveCount(0);
  await hours.click({ position: { x: 100, y: 14 * 40 } });
  await page.keyboard.type('Call Sam #home');
  await picks.getByRole('option', { name: 'Homework' }).click();
  await page.keyboard.press('Enter');
  await expect(page.locator('.hour-draft')).toHaveCount(0);
  await expect(hours.getByRole('button', { name: 'Call Sam, 10:00 PM, 30 minutes' })).toBeVisible();
});

test('in the week, drag a task to another day, or move it with Alt+arrows', async ({ page }) => {
  const [monday, tuesday, , thursday] = weekOf(localToday());
  const res = await page.request.post('/api/v1/tasks', { data: { id: crypto.randomUUID(), title: 'Water the ferns', dueDate: monday }, headers: { origin: 'http://localhost:3000' } });
  expect(res.ok()).toBe(true);
  await page.reload();
  await view(page, 'Week');
  const day = (d?: string) => page.locator(`.week-cols > [data-day="${d}"]`);
  const on = (d?: string) => day(d).getByRole('button', { name: 'Water the ferns', exact: true });

  await on(monday).dragTo(day(thursday));
  await expect(on(thursday)).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Task panel' })).toHaveCount(0); // a drag is not a click

  await on(thursday).focus();
  await page.keyboard.press('Alt+ArrowLeft');
  await page.keyboard.press('Alt+ArrowLeft'); // it keeps the focus
  await expect(on(tuesday)).toBeVisible();

  await page.waitForLoadState('networkidle'); // let pending saves finish
  await page.reload();
  await view(page, 'Week');
  await expect(on(tuesday)).toBeVisible();

  await on(tuesday).focus();
  for (const _ of [1, 2]) await page.keyboard.press('Alt+ArrowLeft'); // past Monday, into the week before
  await expect(on(addDays(monday!, -1))).toBeFocused();
});

test('a slow reply to an older change does not undo a newer one', async ({ page }) => {
  const [monday, tuesday, wednesday] = weekOf(localToday());
  const res = await page.request.post('/api/v1/tasks', { data: { id: crypto.randomUUID(), title: 'Water the ferns', dueDate: monday }, headers: { origin: 'http://localhost:3000' } });
  expect(res.ok()).toBe(true);
  await page.reload();
  await view(page, 'Week');
  const replies: string[] = [];
  await page.route('**/api/v1/tasks/*', async (route) => {
    const { dueDate } = route.request().postDataJSON() as { dueDate: string };
    const response = await route.fetch();
    if (dueDate === tuesday) await expect.poll(() => replies).toEqual([wednesday]);
    await route.fulfill({ response });
    replies.push(dueDate);
  });
  const on = (d?: string) => page.locator(`.week-cols > [data-day="${d}"]`).getByRole('button', { name: 'Water the ferns', exact: true });
  await on(monday).focus();
  for (const _ of [1, 2]) await page.keyboard.press('Alt+ArrowRight');
  await expect.poll(() => replies).toEqual([wednesday, tuesday]);
  await page.waitForTimeout(200); // time to draw the late reply, if it were used
  await expect(on(wednesday)).toBeFocused();
});

for (const width of [1280, 390]) test(`in the week at ${width}px, hold a dragged task at the edge to reach next week`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const [monday] = weekOf(localToday());
  const res = await page.request.post('/api/v1/tasks', { data: { id: crypto.randomUUID(), title: 'Renew passport', dueDate: monday }, headers: { origin: 'http://localhost:3000' } });
  expect(res.ok()).toBe(true);
  await page.reload();
  await view(page, 'Week');
  const task = page.locator('.week-cols').getByRole('button', { name: 'Renew passport', exact: true });
  await task.scrollIntoViewIfNeeded();
  const from = (await task.boundingBox())!;
  const week = (await page.locator('.week-cols').boundingBox())!;
  await page.mouse.move(from.x + 20, from.y + 10);
  await page.mouse.down();
  await page.mouse.move(week.x + week.width - 10, from.y + 14, { steps: 6 });
  const nextMonday = page.locator(`.week-cols > [data-day="${addDays(monday!, 7)}"]`);
  await expect(nextMonday).toHaveCount(1, { timeout: 15_000 });
  await page.mouse.move(week.x + 60, from.y + 14, { steps: 6 });
  await expect(nextMonday).toHaveAttribute('data-over', '');
  const box = (await task.boundingBox())!;
  expect(Math.abs(box.x + 20 - (week.x + 60))).toBeLessThan(4); // still under the pointer
  await page.mouse.up();
  await expect(nextMonday.getByRole('button', { name: 'Renew passport', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'This week' }).click();
  await expect(task).toHaveCount(0);
});

test('in the week, write a task with a #tag on a day, look at other weeks and come back', async ({ page }) => {
  const [monday] = weekOf(localToday());
  const day = (d: string) => page.locator(`.week-cols > [data-day="${d}"]`);
  const next = addDays(monday!, 9);
  await view(page, 'Week');
  await page.getByRole('button', { name: 'Next week' }).click();
  await day(next).getByRole('combobox').fill('Record intro #creator at 5pm');
  await page.keyboard.press('Enter');
  await expect(day(next).getByRole('button', { name: 'Record intro', exact: true })).toBeVisible();
  await expect(day(next).getByText('creator', { exact: true })).toBeVisible();
  await expect(day(next).getByText('5:00 PM')).toBeVisible();

  await day(next).getByRole('button', { name: 'Complete Record intro' }).click();
  await expect(day(next).getByRole('button', { name: 'Reopen Record intro' })).toBeVisible();

  for (const _ of [1, 2]) await page.getByRole('button', { name: 'Previous week' }).click();
  await expect(page.getByText('Last week')).toBeVisible();
  await expect(day(addDays(monday!, -7))).toBeVisible();
  await page.getByRole('button', { name: 'This week' }).click();
  await expect(day(localToday())).toHaveClass('today');
});
