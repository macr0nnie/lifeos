import { expect, test } from '@playwright/test';
import { signIn } from './db';

test("one person's tasks stay invisible to another", { tag: '@critical' }, async ({ browser }) => {
  const [mine, theirs] = [await browser.newContext(), await browser.newContext()];
  await signIn(mine, 'Me');
  await signIn(theirs, 'Someone else');
  const headers = { origin: 'http://localhost:3000' };
  const id = crypto.randomUUID();
  expect((await mine.request.post('/api/v1/tasks', { data: { id, title: 'Only for me' }, headers })).ok()).toBe(true);
  expect(await (await mine.request.get('/api/v1/tasks')).text()).toContain('Only for me');

  expect(await (await theirs.request.get('/api/v1/tasks')).text()).not.toContain('Only for me');
  expect((await theirs.request.patch(`/api/v1/tasks/${id}`, { data: { title: 'Changed' }, headers })).status()).toBe(404);
  expect((await theirs.request.delete(`/api/v1/tasks/${id}`, { headers })).status()).not.toBe(200);
  expect(await (await mine.request.get('/api/v1/tasks')).text()).toContain('Only for me');
  const page = await theirs.newPage();
  await page.goto('/tasks');
  await expect(page.getByRole('heading', { name: 'Tasks', exact: true })).toBeVisible();
  await expect(page.getByText('Only for me')).toHaveCount(0);
  await Promise.all([mine.close(), theirs.close()]);
});
