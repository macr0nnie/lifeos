import { expect, test, type Page } from '@playwright/test';
import { addDays, localToday, resetWeeks, reviewWeeks } from '@lifeos/shared';
import { signIn } from './db';

const post = (page: Page, path: string, data: object) =>
  page.request.post(`/api/v1${path}`, { data, headers: { origin: 'http://localhost:3000' } }).then((r) => { expect(r.ok()).toBe(true); return r.json(); });

test('look back, clear your head and plan the week', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/');
  const today = localToday();
  const { lookBack } = resetWeeks(today);
  await post(page, '/tasks', { id: crypto.randomUUID(), title: 'Renew library card', dueDate: addDays(lookBack, 1) });
  await post(page, '/tasks', { id: crypto.randomUUID(), title: 'Post devlog teaser', dueDate: addDays(lookBack, 2) });
  const done = await post(page, '/tasks', { id: crypto.randomUUID(), title: 'Water the plants', dueDate: lookBack });
  await post(page, `/tasks/${done.id}/complete`, { today });
  await post(page, '/routines', { id: crypto.randomUUID(), name: 'Laundry', everyDays: 7 });

  await page.goto('/reset');
  await expect(page.getByText('1 of 3')).toBeVisible();
  await page.getByRole('button', { name: 'Pick a day' }).first().click();
  await page.getByRole('group', { name: 'Pick a day for Renew library card' }).getByRole('button').first().click();
  await expect(page.getByText(/^moved to/)).toBeVisible();
  await page.getByRole('button', { name: 'Let go' }).first().click();
  await expect(page.getByText('let go', { exact: true })).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'Look back (done)' })).toBeVisible();

  await page.keyboard.press('Control+j');
  await page.keyboard.type('Call mum every fri');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Call mum every fri')).toBeVisible();
  await page.getByLabel('Empty your head').fill('Idea one\nIdea two');
  await page.getByRole('button', { name: 'Send 2 to the inbox' }).click();
  await expect(page.getByText('3 to sort')).toBeVisible();
  await page.getByRole('button', { name: 'Task', exact: true }).first().click();
  await page.getByRole('button', { name: 'Let go' }).first().click();
  await page.getByRole('button', { name: 'Let go' }).first().click();
  await expect(page.getByText(/Inbox clear\. 1 new task added to Tasks\. 2 let go\./)).toBeVisible();

  await page.getByRole('button', { name: 'Done: Laundry' }).click();
  await expect(page.getByRole('button', { name: 'Done today: Laundry' })).toBeVisible();

  await page.getByLabel('Priority 1').fill('Ship the playtest');
  await page.getByRole('button', { name: 'Finish the reset' }).click();
  await expect(page.getByRole('status')).toHaveText('Reset done. Your priorities are on Home.');
  await page.waitForLoadState('networkidle'); // let pending saves finish
  await page.reload();
  await expect(page.getByLabel('Priority 1')).toHaveValue('Ship the playtest');

  const { tasks } = await (await page.request.get('/api/v1/tasks')).json();
  expect(tasks.find((t: { title: string }) => t.title === 'Call mum')).toMatchObject({ dueDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), repeatEvery: 1, repeatUnit: 'week' });
  // On a Sunday the reset plans next week, which Home shows from Monday.
  if (new Date().getDay() !== 0) {
    await page.goto('/');
    await expect(page.getByRole('region', { name: 'This week' }).getByText('Ship the playtest')).toBeVisible();
  }
});

test('weekly review compares complete weeks and distinguishes missing health data', async ({ context, page }) => {
  await signIn(context);
  const { current, previous } = reviewWeeks(localToday());
  const set = (date: string, kind: string, value: number) =>
    page.request.put(`/api/v1/health-data/metrics/${date}/${kind}`, { data: { value }, headers: { origin: 'http://localhost:3000' } });
  for (let i = 0; i < 7; i++) {
    expect((await set(addDays(current, i), 'steps', 7000)).ok()).toBe(true);
    expect((await set(addDays(previous, i), 'steps', 6000)).ok()).toBe(true);
  }
  expect((await set(current, 'screen_minutes', 0)).ok()).toBe(true);
  await page.goto('/reset');
  const review = page.getByRole('region', { name: 'How your week went' });
  await expect(review.getByRole('row', { name: /Steps per day/ })).toContainText('+1,000');
  const screen = review.getByRole('row', { name: /Screen time per day/ });
  await expect(screen).toContainText('0m');
  await expect(screen).toContainText('1/7 days recorded');
  await expect(screen).toContainText('Not logged');
  await expect(screen).toContainText('Incomplete logs');
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
