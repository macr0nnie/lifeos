import { expect, test, type Page } from '@playwright/test';
import { addDays, addMonths, localToday, monthRange, resetWeeks } from '@lifeos/shared';
import { pool, signIn } from './db';

const post = (page: Page, path: string, data: object) =>
  page.request.post(`/api/v1${path}`, { data, headers: { origin: 'http://localhost:3000' } }).then((r) => { expect(r.ok()).toBe(true); return r.json(); });
const spend = (page: Page, date: string, amountCents: number, envelopeId: string | null = null) =>
  post(page, '/transactions', { id: crypto.randomUUID(), date, payee: 'Shop', amountCents, envelopeId });

test('Reset compares the week looked back on with the week before', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/');
  const { lookBack } = resetWeeks(localToday());
  await spend(page, lookBack, 2000);
  await spend(page, addDays(lookBack, -7), 5000);
  await post(page, '/health-data/workouts', { id: crypto.randomUUID(), date: lookBack, kind: 'gym' });
  await page.goto('/reset');
  await expect(page.getByRole('listitem').filter({ hasText: 'Spent' })).toContainText('$30 less than the week before');
  await expect(page.getByRole('listitem').filter({ hasText: 'Workouts' })).toContainText('1 more than the week before');
  await expect(page.getByRole('listitem').filter({ hasText: 'Study days' })).toHaveCount(0);
});

test('Money shows the savings rate and what changed', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/');
  const last = addMonths(monthRange(localToday()).first, -1);
  const before = addMonths(last, -1);
  const food = await post(page, '/envelopes', { id: crypto.randomUUID(), name: 'Food', limitCents: 30000, month: before });
  await spend(page, last, -100000);
  await spend(page, last, 25000, food.id);
  await spend(page, before, 10000, food.id);
  await page.goto('/money');
  await page.getByRole('button', { name: /^Earlier month/ }).click();
  const card = page.getByRole('region', { name: 'What changed' });
  await expect(card).toContainText('75%');
  await expect(card.getByRole('listitem').filter({ hasText: 'Food' })).toContainText('$150 more');
});

test('All projects shows the pace and which project went quiet', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/');
  for (const name of ['Busy', 'Stuck']) {
    const project = await post(page, '/projects', { id: crypto.randomUUID(), name, color: 'blue' });
    const task = await post(page, '/tasks', { id: crypto.randomUUID(), title: `${name} task`, projectId: project.id });
    if (name === 'Busy') {
      const done = await post(page, '/tasks', { id: crypto.randomUUID(), title: 'Finished', projectId: project.id });
      await post(page, `/tasks/${done.id}/complete`, { today: localToday() });
    } else {
      const db = pool();
      await db.query("update tasks set created_at = now() - interval '20 days' where id = $1", [task.id]);
      await db.end();
    }
  }
  await page.goto('/projects');
  const card = page.getByRole('region', { name: /^Pace/ });
  await expect(card.getByText('Quiet for 20 days')).toBeVisible();
  await expect(card.getByText('Quiet')).toHaveCount(1);
  await card.getByRole('button', { name: 'Stuck' }).click();
  await expect(page.getByRole('heading', { name: 'Stuck' })).toBeVisible();
});
