import { expect, test } from '@playwright/test';
import { localToday } from '@lifeos/shared';
import { signIn } from './db';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test('Home on a phone: water in its own unit', async ({ context, page }) => {
  await signIn(context);
  const today = localToday();
  const post = async (path: string, data: object) => expect((await page.request.post(`/api/v1${path}`, { data: { id: crypto.randomUUID(), ...data }, headers: { origin: 'http://localhost:3000' } })).ok()).toBe(true);
  await post('/habits', { name: 'Stretch', kind: 'check', schedule: 'daily', startDate: today, color: 'green' });
  const waterId = crypto.randomUUID();
  await post('/habits', { id: waterId, name: 'Water', kind: 'amount', target: 3, unit: 'L', step: 0.25, schedule: 'daily', startDate: today, color: 'sky' });
  await page.request.put('/api/v1/preferences', { data: { waterHabitId: waterId }, headers: { origin: 'http://localhost:3000' } });
  await page.goto('/');

  await page.getByRole('button', { name: 'Done: Stretch' }).tap();
  await expect(page.getByRole('button', { name: 'Undo: Stretch' })).toBeVisible();

  // The habit counts litres, so a bottle of 500 ml is half a litre of three.
  const water = page.getByRole('region', { name: 'Water' });
  await water.getByRole('button', { name: 'Add a full bottle' }).tap();
  await expect(water.getByText('0.5 L')).toBeVisible();
  await expect(water.getByText('of 3 L')).toBeVisible();
});
