import { expect, test } from '@playwright/test';
import { addDays, localToday } from '@lifeos/shared';
import { signIn } from './db';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

const headers = { origin: 'http://localhost:3000' };

test('phone: every change offers its own Undo, and a newer change keeps the Undo of a delete', async ({ context, page }) => {
  await signIn(context);
  const today = localToday();
  for (const [title, dueDate, dueTime] of [['Late one', addDays(today, -2), null], ['Planned one', today, '10:00']] as const)
    expect((await page.request.post('/api/v1/tasks', { data: { id: crypto.randomUUID(), title, dueDate, dueTime }, headers })).ok()).toBe(true);
  expect((await page.request.post('/api/v1/calendar/events', { data: { id: crypto.randomUUID(), title: 'Lunch', date: today, startTime: '12:00', endTime: '13:00' }, headers })).ok()).toBe(true);
  await page.goto('/');

  const event = page.locator('.plan-block', { hasText: 'Lunch' });
  await event.tap();
  await page.getByRole('dialog', { name: 'Lunch' }).getByRole('button', { name: 'Delete' }).tap();
  await page.getByRole('button', { name: 'Bring to today' }).tap();
  const messages = page.locator('.undo-toast .message');
  await expect(messages).toHaveCount(2);
  await expect(messages.last()).toContainText('Moved 1 to today');
  await messages.filter({ hasText: 'Deleted Lunch' }).getByRole('button', { name: 'Undo' }).tap();
  await expect(event).toBeAttached();
  await messages.filter({ hasText: 'Moved 1' }).getByRole('button', { name: 'Undo' }).tap();
  await expect(page.getByRole('button', { name: 'Bring to today' })).toBeVisible();

  const [first, second] = [await messages.first().boundingBox(), await messages.last().boundingBox()];
  expect(first!.y + first!.height).toBeLessThanOrEqual(second!.y);
});

test('phone: Back returns to the tab you were on, a link starts on the first', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/tasks');
  const tabs = page.getByRole('navigation', { name: 'Main pages' });
  const week = page.getByRole('tab', { name: /^Week/ });
  await week.tap();
  await tabs.getByRole('link', { name: 'Habits' }).tap();
  await expect(page).toHaveURL(/\/habits$/);
  await page.goBack();
  await expect(week).toHaveAttribute('aria-selected', 'true');
  await tabs.getByRole('link', { name: 'Habits' }).tap();
  await expect(page).toHaveURL(/\/habits$/);
  await tabs.getByRole('link', { name: 'Tasks' }).tap();
  await expect(page.getByRole('tab', { name: /^Day/ })).toHaveAttribute('aria-selected', 'true');
});

test('phone: the top bar makes room on the way down and returns on the way up', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const thought = page.getByLabel('Catch a thought');
  await page.evaluate(() => scrollTo(0, 900));
  await expect(thought).not.toBeInViewport();
  await page.evaluate(() => scrollBy(0, -60));
  await expect(thought).toBeInViewport();
});
