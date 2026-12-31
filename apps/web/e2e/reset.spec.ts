import { expect, test, type Page } from '@playwright/test';
import { addDays, localToday, resetWeeks } from '@lifeos/shared';
import { pool, signIn } from './db';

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

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('the look back starts short, with what to decide on the first screen', async ({ context, page }) => {
    await signIn(context);
    const { lookBack } = resetWeeks(localToday());
    await post(page, '/tasks', { id: crypto.randomUUID(), title: 'Renew library card', dueDate: addDays(lookBack, 1) });
    await page.goto('/reset');
    await expect(page.getByText('Renew library card')).toBeInViewport();
    await expect(page.getByRole('heading', { name: 'Money and body' })).toHaveCount(0);
    await page.getByRole('button', { name: /^0\/1 tasks/ }).tap();
    await expect(page.getByRole('heading', { name: 'Money and body' })).toBeVisible();
  });
 });

test('the look back sets sleep next to the week before and counts what each project finished', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/');
  const { lookBack } = resetWeeks(localToday());
  for (const [day, value] of [[lookBack, 450], [addDays(lookBack, -7), 420]] as const) {
    const saved = await page.request.put(`/api/v1/health-data/metrics/${day}/sleep_minutes`, { data: { value }, headers: { origin: 'http://localhost:3000' } });
    expect(saved.ok()).toBe(true);
  }
  const project = await post(page, '/projects', { id: crypto.randomUUID(), name: 'Garden', color: 'green' });
  const task = await post(page, '/tasks', { id: crypto.randomUUID(), title: 'Plant beans', projectId: project.id });
  await post(page, `/tasks/${task.id}/complete`, { today: localToday() });
  const db = pool();
  await db.query('update tasks set completed_at = $1 where id = $2', [`${addDays(lookBack, 2)}T12:00:00Z`, task.id]);
  await db.end();

  await page.goto('/reset');
  await expect(page.getByRole('listitem').filter({ hasText: 'Sleep a night' })).toContainText('0h 30m more than the week before');
  await expect(page.getByLabel('Finished in each project')).toHaveText('Garden1 finished');
});
