import { expect, test } from '@playwright/test';
import { addDays, localToday } from '@lifeos/shared';
import { signIn } from './db';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test('Tasks on a phone: write with the + button, tap a name to open it, move with its button', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/tasks');
  const day = page.getByRole('region', { name: 'Day page' });
  await page.getByRole('button', { name: 'Write a to-do' }).tap();
  const write = page.getByRole('dialog', { name: 'Write a to-do' });
  await expect(write.getByLabel('New task')).toBeFocused();
  for (const title of ['Buy bread', 'Call Jo']) {
    await write.getByLabel('New task').fill(title);
    await page.keyboard.press('Enter');
    await expect(write.getByLabel('New task')).toHaveValue('');
  }
  await write.getByRole('button', { name: 'Close' }).tap();
  await expect(day.getByRole('button', { name: /^Complete/ })).toHaveCount(2);

  await day.getByRole('button', { name: 'Buy bread', exact: true }).tap();
  const panel = page.getByRole('complementary', { name: 'Task panel' });
  await expect(panel.getByRole('textbox', { name: 'Title' })).toHaveValue('Buy bread');
  await panel.getByRole('button', { name: 'Close' }).tap();

  await day.getByRole('button', { name: 'Move Call Jo' }).tap();
  await page.getByRole('dialog', { name: 'Move Call Jo' }).getByRole('button', { name: 'Tomorrow' }).tap();
  await expect(day.getByText('Call Jo')).toHaveCount(0);
  await expect.poll(async () => {
    const saved = await (await page.request.get('/api/v1/tasks')).json();
    return saved.tasks.find((t: { title: string }) => t.title === 'Call Jo')?.dueDate;
  }).toBe(addDays(localToday(), 1));
  await expect(page.locator('.undo-toast')).toContainText('Call Jo');
});
