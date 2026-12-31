import { expect, test } from '@playwright/test';
import { localToday } from '@lifeos/shared';
import { pool, signIn } from './db';

test('screen time by app names the apps and says when a typed total differs', async ({ context, page }) => {
  await signIn(context);
  const headers = { origin: 'http://localhost:3000' };
  expect((await page.request.put(`/api/v1/health-data/metrics/${localToday()}/screen_minutes`, { data: { value: 30 }, headers })).ok()).toBe(true);
  const db = pool();
  const apps = [{ packageName: 'com.instagram.android', label: null, category: 'social', seconds: 3600 }, { packageName: 'org.example.reader', label: 'My reader', category: null, seconds: 20 }];
  await db.query("insert into screen_usage_days (user_id, date, time_zone, observed_at, apps, total_seconds) select id, $1, 'UTC', now(), $2, 3620 from users order by created_at limit 1", [localToday(), JSON.stringify(apps)]);
  await db.end();
  await page.goto('/health');
  await expect(page.getByRole('heading', { name: 'Top apps, Today' })).toBeVisible();
  await expect(page.getByText('You typed 0h 30m. Your phone saw 1h 00m.')).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'Instagram' })).toContainText('1h 00m');
  await expect(page.getByRole('listitem').filter({ hasText: 'My reader' })).toContainText('under 1m');
});

test('on a phone the habit month opens at today with the habit names in place', async ({ context, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(context);
  await page.request.post('/api/v1/habits', { data: { id: crypto.randomUUID(), name: 'Stretch', kind: 'check', schedule: 'daily', color: 'green', startDate: localToday() }, headers: { origin: 'http://localhost:3000' } });
  await page.goto('/habits');
  const month = page.getByRole('table');
  await expect(month.getByRole('rowheader', { name: 'Stretch' })).toBeInViewport({ ratio: 1 });
  await expect(month.locator('button.today')).toBeInViewport({ ratio: 1 });
});
