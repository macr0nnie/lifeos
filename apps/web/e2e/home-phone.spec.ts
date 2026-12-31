import { expect, test } from '@playwright/test';
import { localToday } from '@lifeos/shared';
import { signIn } from './db';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test('Home on a phone: circles, three to-dos, small cards that open, and a plan you can tap', async ({ context, page }) => {
  await signIn(context);
  const today = localToday();
  const post = async (path: string, data: object) => expect((await page.request.post(`/api/v1${path}`, { data: { id: crypto.randomUUID(), ...data }, headers: { origin: 'http://localhost:3000' } })).ok()).toBe(true);
  await post('/habits', { name: 'Stretch', kind: 'check', schedule: 'daily', startDate: today, color: 'green' });
  const waterId = crypto.randomUUID();
  await post('/habits', { id: waterId, name: 'Water', kind: 'amount', target: 3, unit: 'L', step: 0.25, schedule: 'daily', startDate: today, color: 'sky' });
  await page.request.put('/api/v1/preferences', { data: { waterHabitId: waterId }, headers: { origin: 'http://localhost:3000' } });
  for (const title of ['One', 'Two', 'Three', 'Four', 'Five']) await post('/tasks', { title, dueDate: today });
  await post('/calendar/events', { title: 'Dentist', date: today, startTime: '12:00', endTime: '12:15' });
  await page.goto('/');

  await page.getByRole('button', { name: 'Done: Stretch' }).tap();
  await expect(page.getByRole('button', { name: 'Undo: Stretch' })).toBeVisible();

  const todo = page.getByRole('region', { name: 'To-do' });
  await expect(todo.getByRole('button', { name: /^Complete/ })).toHaveCount(3);
  await todo.getByRole('button', { name: 'Show 2 more' }).tap();
  await expect(todo.getByRole('button', { name: /^Complete/ })).toHaveCount(5);

  // The habit counts litres, so a bottle of 500 ml is half a litre of three.
  const water = page.getByRole('region', { name: 'Water' });
  await water.getByRole('button', { name: 'Add a bottle' }).tap();
  await expect(water.getByText('0.5 L')).toBeVisible();
  await expect(water.getByText('of 3 L')).toBeVisible();

  const mood = page.getByRole('region', { name: 'Mood' });
  await mood.getByRole('button', { name: 'How do you feel?' }).tap();
  await page.getByRole('dialog', { name: 'Mood' }).getByRole('button', { name: /^Bright/ }).tap();
  await expect(page.getByRole('dialog', { name: 'Mood' })).toHaveCount(0);
  await expect(mood.getByText('Bright')).toBeVisible();

  const event = page.locator('.plan-block', { hasText: 'Dentist' });
  await expect(event.getByRole('button', { name: /^Delete/ })).toBeHidden();
  await event.tap();
  const sheet = page.getByRole('dialog', { name: 'Dentist' });
  await expect(sheet.getByRole('link', { name: 'Open in Calendar' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await event.tap();
  await sheet.getByRole('button', { name: 'Delete' }).tap();
  await expect(event).toHaveCount(0);
  await expect(page.locator('.undo-toast')).toContainText('Deleted Dentist');
});
