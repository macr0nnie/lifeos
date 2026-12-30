import { expect, test, type Page } from '@playwright/test';
import { addDays, localToday } from '@lifeos/shared';
import { signIn } from './db';

const headers = { origin: 'http://localhost:3000' };
const post = async (page: Page, path: string, data: object) => expect((await page.request.post(`/api/v1${path}`, { data: { id: crypto.randomUUID(), ...data }, headers })).ok()).toBe(true);
const card = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const again = async (page: Page) => { await page.waitForLoadState('networkidle'); await page.reload(); };
const habit = { kind: 'check', schedule: 'daily', startDate: addDays(localToday(), -10), color: 'green' };

test.beforeEach(async ({ context }) => { await signIn(context); });

test('habits: a missed day can be fixed from the graph, and amounts and steps from the picked row', async ({ page }) => {
  const today = localToday();
  await post(page, '/habits', { ...habit, name: 'Stretch' });
  await post(page, '/habits', { ...habit, name: 'Read', kind: 'amount', target: 20, unit: 'pages', step: 5 });
  await post(page, '/habits', { ...habit, name: 'Skincare', kind: 'steps', steps: [{ group: 'AM', name: 'Cleanse' }, { group: 'AM', name: 'SPF' }] });
  await page.goto('/');
  const habits = card(page, 'Habits');
  const long = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long' });
  await habits.getByRole('button', { name: `Stretch, ${long(addDays(today, -1))}: missed` }).click();
  await habits.getByRole('button', { name: 'Done: Stretch' }).click();
  await expect(habits.getByText('Stretch: 5 more days to 7')).toBeVisible();
  // Older than a week is locked.
  await expect(habits.getByRole('button', { name: `Stretch, ${long(addDays(today, -8))}` })).toHaveCount(0);

  await habits.getByRole('button', { name: /^Read 20 pages/ }).click();
  const more = habits.getByRole('button', { name: 'More Read' });
  for (let i = 0; i < 4; i++) await more.click(); // quick taps add up
  await expect(habits.getByRole('button', { name: 'Undo: Read' })).toBeVisible();

  await habits.getByRole('button', { name: /^Skincare Every/ }).click();
  await habits.getByRole('button', { name: 'Cleanse' }).click();
  await expect(habits.getByRole('button', { name: 'Done: Skincare' })).toBeVisible();
  await habits.getByRole('button', { name: 'SPF' }).click();
  await expect(habits.getByRole('button', { name: 'Undo: Skincare' })).toBeVisible();
  await expect(habits.getByText('3 of 3 today')).toBeVisible();
  await again(page);
  await expect(habits.getByText('3 of 3 today')).toBeVisible();
  await expect(habits.getByText('Skincare: 6 more days to 7')).toBeVisible();
});

test('water: quarters and halves add up in the bottle', async ({ page }) => {
  await page.goto('/');
  const water = card(page, 'Water');
  await water.getByRole('button', { name: 'Create Water, 2 bottles a day' }).click();
  const meter = water.getByRole('meter', { name: 'Water today' });
  await water.getByRole('button', { name: 'Add half a bottle' }).click();
  await water.getByRole('button', { name: 'Pour a quarter bottle' }).click();
  await expect(meter).toHaveAttribute('aria-valuenow', '0.75');
  await expect(water.getByText('¾ of 2 bottles')).toBeVisible();
  await water.getByRole('button', { name: 'Take back a quarter' }).click();
  await expect(meter).toHaveAttribute('aria-valuenow', '0.5');
  await water.getByRole('button', { name: 'Add a full bottle' }).click();
  await water.getByRole('button', { name: 'Add half a bottle' }).click();
  await expect(water.getByText('All done for today!')).toBeVisible();
  await expect(meter).toHaveText('1 L');
  await again(page);
  await expect(meter).toHaveAttribute('aria-valuenow', '2');
});

test('to-do: a finished task leaves, and Undo brings it back', async ({ page }) => {
  await post(page, '/tasks', { title: 'Book dentist', dueDate: localToday() });
  await page.goto('/');
  const todo = card(page, 'To-do');
  await todo.getByRole('button', { name: 'Complete Book dentist' }).click();
  await expect(todo.getByText('all clear')).toBeVisible();
  await expect(todo.getByText('Nothing due today.')).toBeVisible();
  await page.keyboard.press('Control+z');
  await expect(todo.getByRole('button', { name: 'Complete Book dentist' })).toBeEnabled();
});

test('mood: a tap on the grid is a check-in, with Undo', async ({ page }) => {
  await page.goto('/');
  const mood = card(page, 'Mood');
  await mood.getByRole('button', { name: 'Calm: energy 2, pleasant 4' }).click();
  await expect(mood.getByText('Calm', { exact: true })).toBeVisible();
  await expect(mood.getByText('1 check-in today')).toBeVisible();
  await page.locator('.undo-toast').getByRole('button', { name: 'Undo' }).click();
  await expect(mood.getByText('How do you feel?')).toBeVisible();
  await mood.getByRole('button', { name: 'Fired up: energy 5, pleasant 5' }).click();
  await expect(mood.getByText('Fired up', { exact: true })).toBeVisible();
  await again(page);
  await expect(mood.getByText('Fired up', { exact: true })).toBeVisible();
});

test('sleep: drag or nudge the ends of last night, and the times are kept', async ({ page }) => {
  await page.goto('/');
  const sleep = card(page, 'Sleep');
  await expect(sleep.getByText('How long did you sleep?')).toBeVisible();
  const woke = sleep.getByRole('slider', { name: 'Woke up' });
  await woke.scrollIntoViewIfNeeded();
  const box = (await woke.boundingBox())!;
  const hour = (await woke.locator('..').boundingBox())!.width / 16;
  await page.mouse.move(box.x + 22, box.y + 22);
  await page.mouse.down();
  await page.mouse.move(box.x + 22 + hour, box.y + 22, { steps: 5 });
  await page.mouse.up();
  await expect(sleep.getByText('9h 00m', { exact: true })).toBeVisible();
  await expect(sleep.getByText('11:00 PM to 8:00 AM')).toBeVisible();
  await sleep.getByRole('slider', { name: 'Fell asleep' }).press('ArrowRight');
  await expect(sleep.getByText('11:15 PM to 8:00 AM')).toBeVisible();
  await again(page);
  await expect(sleep.getByText('11:15 PM to 8:00 AM')).toBeVisible();
  await page.request.put(`/api/v1/health-data/metrics/${localToday()}/wake_minutes`, { data: { value: null }, headers });
  await page.reload();
  await expect(sleep.getByText('The times are a guess.', { exact: false })).toBeVisible();
});

test('training: a ring logs today, ticks the gym habit and can be taken back', async ({ page }) => {
  await post(page, '/habits', { ...habit, name: 'Go to gym', autoFrom: 'gym' });
  await page.goto('/');
  const training = card(page, 'Training');
  await expect(training.getByRole('img', { name: 'Gym: 0 of 4 this week' })).toBeVisible();
  await training.getByRole('button', { name: 'Gym' }).click();
  await expect(training.getByRole('img', { name: 'Gym: 1 of 4 this week' })).toBeVisible();
  await expect(card(page, 'Habits').getByRole('button', { name: 'Undo: Go to gym' })).toBeVisible();
  await training.getByRole('button', { name: 'Yoga' }).click();
  await expect(training.getByRole('img', { name: 'Yoga or meditate: 1 of 5 this week' })).toBeVisible();
  await training.getByRole('button', { name: 'Yoga' }).click();
  await expect(training.getByRole('img', { name: 'Yoga or meditate: 0 of 5 this week' })).toBeVisible();
  await card(page, 'This week').getByRole('button', { name: 'Workouts' }).click();
  await expect(card(page, 'This week').getByText(/^1 workout so far, 1 more than this point last week/)).toBeVisible();
});

test('a yearly goal can be removed, and Undo keeps it', async ({ page }) => {
  await page.goto('/');
  const goals = page.getByRole('region', { name: /^\d{4} goals$/ });
  const mine = goals.getByRole('group', { name: 'Ship it' });
  await goals.getByRole('button', { name: 'Projects' }).click();
  await goals.getByLabel(/^Your \d{4} goal$/).fill('Ship it');
  await goals.getByRole('button', { name: 'Set goal' }).click();
  await mine.getByRole('button', { name: 'Remove the goal Ship it' }).click();
  await expect(mine).toHaveCount(0);
  await page.locator('.undo-toast').getByRole('button', { name: 'Undo' }).click();
  await expect(mine).toBeVisible();
  await mine.getByRole('button', { name: 'Remove the goal Ship it' }).click();
  await page.waitForResponse((r) => r.request().method() === 'DELETE' && r.ok(), { timeout: 10_000 });
  await page.reload();
  await expect(goals.getByRole('button', { name: 'Set goal' })).toBeVisible();
  await expect(mine).toHaveCount(0);
});

test('every row of cards ends at the edge at any width, and nothing sticks out', async ({ page }) => {
  await post(page, '/habits', { ...habit, name: 'Meditate in the garden every single morning' });
  await page.goto('/');
  await expect(page.locator('.hg-row')).toHaveCount(2);
  await page.waitForLoadState('networkidle');
  for (let width = 340; width <= 1960; width += 60) {
    await page.setViewportSize({ width, height: 900 });
    const wrong = await page.evaluate(() => {
      const grid = document.querySelector('.widgets')!.getBoundingClientRect();
      const boxes = [...document.querySelectorAll('.widgets > *')].map((el) => el.getBoundingClientRect());
      const ends = new Map<number, number>();
      boxes.forEach((b) => ends.set(Math.round(b.top), Math.max(ends.get(Math.round(b.top)) ?? 0, b.right)));
      const holes = [...ends.values()].filter((right) => Math.abs(right - grid.right) > 1).length;
      const wide = [...document.querySelectorAll('.widget')].filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.querySelector('h2')!.textContent);
      return { holes, wide, sideways: document.documentElement.scrollWidth > window.innerWidth };
    });
    expect(wrong, `${width}px`).toEqual({ holes: 0, wide: [], sideways: false });
  }
});
