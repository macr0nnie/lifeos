import { expect, test, type Page } from '@playwright/test';
import { addDays, localToday, resetWeeks, weekOf } from '@lifeos/shared';
import { signIn } from './db';

const today = localToday();
const send = async (page: Page, method: 'post' | 'put' | 'get', path: string, data?: object) => {
  const r = await page.request[method](`/api/v1${path}`, { data, headers: { origin: 'http://localhost:3000' } });
  expect(r.ok()).toBe(true);
  return r.json();
};
const post = (page: Page, path: string, data: object) => send(page, 'post', path, { id: crypto.randomUUID(), ...data });
// Every save takes a moment, as on a phone.
const slowSaves = (page: Page) => page.route('**/api/v1/**', async (r) => { if (r.request().method() !== 'GET') await new Promise((done) => setTimeout(done, 400)); await r.continue(); });
const refuse = (page: Page, path: string, method: string) => page.route(path, (r) => (r.request().method() === method ? r.abort() : r.continue()));

test.beforeEach(async ({ context }) => { await signIn(context); });

test('reset never saves over priorities it could not load', async ({ page }) => {
  const plan = `/resets/${resetWeeks(today).plan}`;
  await send(page, 'put', plan, { priorities: ['Ship the playtest', 'Call the bank'], finished: true });
  await page.route('**/api/v1/resets/*', (r) => (r.request().method() === 'GET' ? r.abort() : r.continue()));
  await page.goto('/reset');
  const first = page.getByLabel('Priority 1');
  await expect(page.getByRole('heading', { name: /Plan the week/ })).toBeVisible();
  if (await first.isEnabled()) { await first.fill('Oops'); await first.blur(); }
  await page.waitForTimeout(500);
  expect(await send(page, 'get', plan)).toMatchObject({ priorities: ['Ship the playtest', 'Call the bank'], finishedAt: expect.any(String) });
  await page.unroute('**/api/v1/resets/*');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(first).toHaveValue('Ship the playtest');
});

test('thoughts sent to the inbox are not sent twice after a failure', async ({ page }) => {
  let sent = 0;
  await page.route('**/api/v1/inbox', (r) => (r.request().method() === 'POST' && ++sent === 2 ? r.abort() : r.continue()));
  await page.goto('/reset');
  await page.getByLabel('Empty your head').fill('Idea one\nIdea two\nIdea three');
  await page.getByRole('button', { name: 'Send 3 to the inbox' }).click();
  await expect(page.getByRole('status')).toHaveText(/Can't reach LifeOS/);
  await page.getByRole('button', { name: /^Send \d to the inbox/ }).click();
  await expect(page.getByLabel('Empty your head')).toHaveValue('');
  expect((await send(page, 'get', '/inbox')).items.map((i: { text: string }) => i.text)).toEqual(['Idea one', 'Idea two', 'Idea three']);
});

test('quick taps all count: water, episodes and study days', async ({ page }) => {
  const habit = await post(page, '/habits', { name: 'Drink water', kind: 'amount', schedule: 'daily', target: 8, unit: 'glasses', step: 1, startDate: today });
  await send(page, 'put', '/preferences', { waterHabitId: habit.id });
  const show = await post(page, '/downtime/items', { kind: 'show', title: 'Frieren', status: 'current' });
  for (const title of ['Shaders', 'Rust']) await post(page, '/learning/items', { title, kind: 'course', provider: null, url: null });
  await page.goto('/learning');
  await page.getByRole('button', { name: 'Start' }).first().click();
  await expect(page.getByRole('button', { name: 'I worked on it today' })).toHaveCount(1);
  await page.getByRole('button', { name: 'Start' }).first().click();
  await expect(page.getByRole('button', { name: 'I worked on it today' })).toHaveCount(2);

  await slowSaves(page);
  await page.getByRole('article', { name: 'Shaders' }).getByRole('button', { name: 'I worked on it today' }).click();
  await page.getByRole('article', { name: 'Rust' }).getByRole('button', { name: 'I worked on it today' }).click();
  await expect(page.getByRole('button', { name: 'Worked on it today', exact: true })).toHaveCount(2);

  await page.goto('/health');
  const glass = page.getByRole('button', { name: '+1 glass' }).first();
  for (let i = 0; i < 3; i++) await glass.click();
  await expect(page.getByText('5 to go')).toBeVisible();

  await page.goto('/downtime');
  const more = page.getByRole('article', { name: 'Frieren' }).getByRole('button', { name: 'One more' });
  for (let i = 0; i < 3; i++) await more.click();
  await expect(page.getByRole('article', { name: 'Frieren' }).getByText(/ 3$/)).toBeVisible();
  await page.goto('/health');
  await expect(page.getByText('5 to go')).toBeVisible();
  const { items } = await send(page, 'get', '/downtime');
  expect(items.find((m: { id: string }) => m.id === show.id).progress).toBe(3);
});

test('sorting with number keys files each purchase once', async ({ page }) => {
  for (const name of ['Food', 'Fun']) await post(page, '/envelopes', { name, limitCents: 10000, month: `${today.slice(0, 8)}01` });
  await post(page, '/transactions', { date: today, payee: 'Alpha', amountCents: 1000 });
  await post(page, '/transactions', { date: today, payee: 'Bravo', amountCents: 2000 });
  await page.goto('/money');
  const sorter = page.getByRole('region', { name: 'Where does this go?' });
  const first = await sorter.locator('b').first().textContent();
  await slowSaves(page);
  await page.keyboard.press('1');
  await page.keyboard.press('2');
  await expect(sorter).toHaveCount(0);
  await page.waitForTimeout(700);
  const { transactions, envelopes } = await send(page, 'get', `/money?today=${today}`);
  const inEnvelope = (payee: string) => envelopes.find((e: { id: string }) => e.id === transactions.find((t: { payee: string }) => t.payee === payee).envelopeId)?.name;
  expect(inEnvelope(first!)).toBe('Food');
  expect(inEnvelope(first === 'Alpha' ? 'Bravo' : 'Alpha')).toBe('Fun');
});

test('a deleted event stays away when its week is loaded again', async ({ page }) => {
  await post(page, '/calendar/events', { title: 'Dentist visit', date: weekOf(today)[0], startTime: '10:00', endTime: '11:00' });
  await page.goto('/calendar');
  const event = page.getByRole('button', { name: /Dentist visit/ });
  await event.click();
  await page.getByRole('button', { name: /^Delete/ }).click();
  await expect(event).toHaveCount(0);
  await page.getByRole('button', { name: 'Later', exact: true }).click();
  const again = page.waitForResponse(/calendar\/events\?from/);
  await page.getByRole('button', { name: 'Earlier', exact: true }).click();
  await again;
  await page.waitForTimeout(200);
  await expect(event).toHaveCount(0);
});

test('a refused change does not stay on screen', async ({ page }) => {
  await post(page, '/content', { title: 'Devlog', kind: 'video' });
  await post(page, '/wish', { title: 'Lamp', url: 'https://example.com/lamp', tracking: true });
  await page.goto('/content');
  await page.getByRole('button', { name: /Devlog/ }).first().click();
  await refuse(page, '**/api/v1/content/*', 'PATCH');
  await page.getByLabel('Planned for').fill(addDays(today, 3));
  await expect(page.getByRole('status')).toHaveText(/Can't reach LifeOS/);
  await expect(page.getByLabel('Planned for')).toHaveValue('');

  await page.goto('/money');
  const daily = page.getByLabel('Check the price of Lamp daily');
  await expect(daily).toBeChecked();
  await refuse(page, '**/api/v1/wish/*/track', 'DELETE');
  await daily.click();
  await expect(page.getByRole('status')).toHaveText(/Can't reach LifeOS/);
  await expect(daily).toBeChecked();
});

test('a name can be changed, a chore unticked, and an amount that makes no sense is refused', async ({ page }) => {
  await page.goto('/settings/account');
  await page.getByLabel('Your name').fill('Robin');
  await page.getByRole('button', { name: 'Save name' }).click();
  await expect(page.getByRole('complementary').getByText('Robin')).toBeVisible();

  const chore = await post(page, '/routines', { name: 'Vacuum', everyDays: 7 });
  await page.goto('/reset');
  await page.getByRole('button', { name: 'Done: Vacuum' }).click();
  await page.getByRole('button', { name: 'Done today: Vacuum' }).click();
  await expect(page.getByRole('button', { name: 'Done: Vacuum' })).toBeVisible();
  const { routines } = await send(page, 'get', '/routines');
  expect(routines.find((r: { id: string }) => r.id === chore.id)).toMatchObject({ lastDoneOn: null });

  await post(page, '/goals', { name: 'Trip', targetCents: 100000, haveCents: 0, color: 'blue' });
  await page.goto('/money');
  const amount = page.getByPlaceholder('other, or -50');
  for (const [text, fine] of [['abc', false], ['-', false], ['0', false], ['-50', true], ['$1,200.50', true]] as const) {
    await amount.fill(text);
    expect(await amount.evaluate((e: HTMLInputElement) => e.checkValidity()), text).toBe(fine);
  }
});

test('two quick edits to a task both stay on screen when the first save is slow', async ({ page }) => {
  await post(page, '/tasks', { title: 'Call Jo', dueDate: today });
  await page.goto('/tasks');
  await page.getByRole('tab', { name: /^Board/ }).click();
  await page.getByRole('button', { name: 'Open Call Jo' }).click();
  const details = page.getByRole('complementary', { name: 'Task panel' });
  let first = true;
  await page.route('**/api/v1/tasks/*', async (r) => { if (first) { first = false; await new Promise((done) => setTimeout(done, 600)); } await r.continue(); });
  await details.getByLabel('Notes').fill('Ask about Friday');
  await details.getByRole('button', { name: 'Doing' }).click();
  await page.waitForTimeout(1000);
  await expect(page.getByRole('region', { name: 'Doing' }).getByRole('img', { name: 'Has notes' })).toBeVisible();
});
