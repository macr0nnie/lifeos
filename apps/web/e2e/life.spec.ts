import { expect, test } from '@playwright/test';
import { addDays, localToday, weekOf } from '@lifeos/shared';
import { signIn } from './db';

test.beforeEach(async ({ context }) => { await signIn(context); });

test('content: ideas, pipeline, checklist and numbers', async ({ page }) => {
  await page.goto('/content');
  await page.getByLabel('New idea').fill('Jump bug in 30 seconds short');
  await page.keyboard.press('Enter');
  const ideas = page.getByRole('group', { name: 'Ideas' });
  await ideas.getByRole('button', { name: /Jump bug in 30 seconds/ }).click();
  const panel = page.getByRole('region', { name: 'Selected piece', exact: true });
  await expect(panel.getByText('short', { exact: true })).toBeVisible();
  // The answer to the first save comes back after the first tick, and must not undo it.
  let answer = () => {};
  const held = new Promise<void>((done) => { answer = done; });
  await page.route('**/api/v1/content/*', async (r) => { const response = await r.fetch(); await held; await r.fulfill({ response }); }, { times: 1 });
  await panel.getByRole('button', { name: 'Move to Making' }).click();
  const ticked = page.waitForResponse((r) => r.request().method() === 'PATCH');
  await panel.getByLabel('Script', { exact: true }).check();
  await ticked;
  answer();
  await page.waitForLoadState('networkidle');
  await panel.getByLabel('Record', { exact: true }).check();
  await expect(panel.getByText('Checklist · 2 of 7')).toBeVisible();
  await panel.getByLabel('Stage').selectOption('published');
  await panel.getByLabel('Views').fill('1200');
  await panel.getByLabel('Views').blur();
  await panel.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('region', { name: 'Last 30 days' }).getByText('1,200')).toBeVisible();
  await expect(page.getByText('No video planned').first()).toBeVisible();
});

test('learning: library, study days, topics', async ({ page }) => {
  await page.goto('/learning');
  await page.getByLabel('Add to library').fill('https://www.coursera.org/learn/sql-for-data-science');
  await expect(page.getByText('course · Coursera')).toBeVisible();
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByRole('button', { name: 'I worked on it today' }).click();
  await expect(page.getByRole('button', { name: 'Worked on it today' })).toBeVisible();
  await expect(page.getByText(/1-day streak/)).toBeVisible();
  await expect(page.getByRole('region', { name: 'This week' }).getByText('of 4 study days')).toBeVisible();
  await page.getByLabel('Add a topic').fill('Shaders');
  await page.keyboard.press('Enter');
  await page.getByLabel('Move Shaders').selectOption('now');
  await expect(page.getByRole('group', { name: 'Now' }).getByText('Shaders', { exact: true })).toBeVisible();
  await page.waitForLoadState('networkidle'); // let pending saves finish
  await page.reload();
  await expect(page.getByRole('button', { name: 'Worked on it today' })).toBeVisible();
});

test('a course in progress is on the Tasks day until you study it', async ({ page }) => {
  await page.goto('/learning');
  await page.getByLabel('Add to library').fill('https://www.coursera.org/learn/sql-for-data-science');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('button', { name: 'Start' }).click();
  await page.goto('/tasks');
  const study = page.getByRole('button', { name: 'Studied today: sql for data science' });
  await study.click();
  await expect(page.getByRole('status')).toContainText('Studied today');
  await expect(study).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(study).toBeVisible();
  await study.click();
  await expect(study).toHaveCount(0);
  await page.goto('/learning');
  await expect(page.getByRole('button', { name: 'Worked on it today' })).toBeVisible();
});

test('optional workout attendance in Tasks stays in sync with Health', async ({ page }) => {
  await page.goto('/tasks');
  const day = page.getByRole('region', { name: 'Day page' });
  const checkins = day.getByRole('group', { name: 'Optional workout check-ins' });
  const gym = checkins.getByRole('button', { name: 'Went to gym', exact: true });
  const yoga = checkins.getByRole('button', { name: 'Went to Pilates/yoga', exact: true });
  await expect(day.getByLabel('What to train')).toHaveCount(0);
  await gym.click();
  await expect(gym).toHaveAttribute('aria-pressed', 'true');
  await yoga.click();
  await expect(yoga).toHaveAttribute('aria-pressed', 'true');
  await gym.click();
  await expect(gym).toHaveAttribute('aria-pressed', 'false');
  await page.goto('/health');
  await expect(page.getByRole('group', { name: 'Went to Pilates/yoga' }).getByRole('button').filter({ hasText: 'Today' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('group', { name: 'Went to gym' }).getByRole('button').filter({ hasText: 'Today' })).toHaveAttribute('aria-pressed', 'false');
});

test('health: gym, mood, typed-in sleep, and Home widgets', async ({ page }) => {
  await page.goto('/health');
  const gym = page.getByRole('group', { name: 'Went to gym' }).getByRole('button').filter({ hasText: 'Today' });
  await gym.click();
  await expect(page.getByRole('status')).toHaveText('Went to gym logged');
  await expect(gym).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Energy 4, pleasant 5' }).click();
  await page.getByRole('group', { name: 'Feelings' }).getByRole('button', { name: 'motivated' }).click();
  await page.getByRole('button', { name: 'Add check-in' }).click();
  await expect(page.getByText(/energy 4 · pleasant 5 · motivated/)).toBeVisible();
  const sleep = page.getByRole('region', { name: 'Sleep' });
  await sleep.getByRole('button', { name: 'Log sleep' }).click();
  await sleep.getByLabel('Sleep today').fill('7:20');
  await sleep.getByRole('button', { name: 'Save' }).click();
  await expect(sleep.getByText('7h 20m', { exact: true })).toBeVisible();
  await sleep.getByRole('button', { name: 'Edit sleep' }).click();
  await expect(sleep.getByLabel('Sleep today')).toHaveValue('7h 20m');
  await sleep.getByLabel('Sleep today').fill('');
  await sleep.getByRole('button', { name: 'Save' }).click();
  await expect(sleep.getByText('nothing logged yet')).toBeVisible();
  await sleep.getByRole('button', { name: 'Log sleep' }).click();
  await sleep.getByLabel('Sleep today').fill('7:20');
  await sleep.getByLabel('Sleep today').press('Enter');
  await expect(sleep.getByText('7h 20m', { exact: true })).toBeVisible();
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Mood' }).getByText('motivated')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Sleep' }).getByText('7h 20m').first()).toBeVisible();
});

test('health: one press connects Google Health, and opening the page brings in new numbers', async ({ page }) => {
  const google = page.getByRole('region', { name: 'Google Health' });
  await page.goto('/health');
  await expect(google.getByRole('link', { name: 'Set up Google Health' })).toHaveAttribute('href', '/settings/connections');

  const headers = { origin: 'http://localhost:3000' };
  await page.request.put('/api/v1/connections/google', { data: { clientId: '1-a.apps.googleusercontent.com', clientSecret: 'GOCSPX-secret' }, headers });
  await page.route('https://accounts.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: 'Google' }));
  await page.reload();
  await google.getByRole('button', { name: 'Connect Google Health' }).click();
  await expect(page).toHaveURL(/^https:\/\/accounts\.google\.com\/.*googlehealth\.sleep\.readonly/);

  // Connected, as after the sign-in; the service itself is made up.
  const row = { provider: 'googlehealth', status: 'connected', url: null, lastSyncAt: '2026-01-01T08:00:00Z', lastError: null, playlistId: null };
  await page.route('**/api/v1/connections', (r) => r.fulfill({ json: { googleReady: true, keySet: true, connections: [row] } }));
  await page.route('**/api/v1/connections/googlehealth/sync', async (r) => {
    await page.request.put(`/api/v1/health-data/metrics/${localToday()}/steps`, { data: { value: 8430 }, headers });
    await r.fulfill({ json: { ...row, lastSyncAt: new Date().toISOString() } });
  });
  await page.goto('/health');
  await expect(page.getByRole('region', { name: 'Steps' }).getByText('8,430', { exact: true })).toBeVisible();
  await expect(google.getByText(/last updated/)).toBeVisible();
});

test('workout calendar tracks both activities independently and keeps the gym habit', async ({ page }) => {
  await page.goto('/health');
  await page.getByRole('group', { name: 'Add a health habit' }).getByRole('button', { name: /Go to gym/ }).click();
  const habit = page.getByRole('group', { name: 'Go to gym' });
  const gym = page.getByRole('group', { name: 'Went to gym' }).getByRole('button').filter({ hasText: 'Today' });
  const yoga = page.getByRole('group', { name: 'Went to Pilates/yoga' }).getByRole('button').filter({ hasText: 'Today' });
  await gym.click();
  await expect(habit.getByRole('button', { name: 'Undo: Go to gym' })).toBeVisible();
  await yoga.click();
  await expect(yoga).toHaveAttribute('aria-pressed', 'true');
  const prev = addDays(localToday(), -1);
  if (!weekOf(localToday()).includes(prev)) await page.getByRole('button', { name: 'Previous workout week' }).click();
  const previousYoga = page.getByRole('group', { name: 'Went to Pilates/yoga' }).getByRole('button', {
    name: `Went to Pilates/yoga, ${new Date(`${prev}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}`
  });
  await previousYoga.click();
  await expect(previousYoga).toHaveAttribute('aria-pressed', 'true');
  await page.goto('/habits');
  await expect(page.getByRole('button', { name: 'Undo: Go to gym' })).toBeVisible();
  await page.goto('/health');
  await expect(gym).toHaveAttribute('aria-pressed', 'true');
  await gym.click();
  await expect(habit.getByRole('button', { name: 'Done: Go to gym' })).toBeVisible();
  await expect(yoga).toHaveAttribute('aria-pressed', 'true');
});

test('legacy body-part entries and plans are preserved, not active check-in controls', async ({ page }) => {
  const id = crypto.randomUUID();
  await page.goto('/health');
  await page.request.post('/api/v1/health-data/workouts', { headers: { origin: new URL(page.url()).origin }, data: { id, date: localToday(), kind: 'gym', focus: 'Legs', note: 'historic' } });
  await page.reload();
  const gym = page.getByRole('group', { name: 'Went to gym' }).getByRole('button').filter({ hasText: 'Today' });
  await expect(gym).toHaveAttribute('aria-pressed', 'true');
  await expect(gym).toBeDisabled();
  await expect(page.getByRole('region', { name: 'Workout check-ins' }).getByText('Previous detailed workout history (kept)')).toBeVisible();
  await page.getByText('Previous detailed workout history (kept)').click();
  await expect(page.getByText('historic', { exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Gym plan', exact: true })).toHaveCount(0);
});

test('meals: save a link, write your own, rate and favourite', async ({ page }) => {
  await page.goto('/meals');
  await page.getByLabel('Recipe link').fill('https://www.bbcgoodfood.com/recipes/creamy-tomato-pasta');
  await expect(page.getByText('Creamy tomato pasta · bbcgoodfood.com')).toBeVisible();
  await page.getByRole('button', { name: 'Save to try' }).click();
  await page.getByRole('button', { name: 'I made it' }).click();
  await page.getByRole('tab', { name: /^Tried/ }).click();
  await page.getByRole('group', { name: 'Rating for Creamy tomato pasta' }).getByRole('button', { name: '4 stars' }).click();
  await page.getByRole('button', { name: 'Add to favourites: Creamy tomato pasta' }).click();
  await page.getByRole('tab', { name: /^Favourites/ }).click();
  await expect(page.getByRole('button', { name: 'Creamy tomato pasta', exact: true })).toBeVisible();

  await page.getByRole('tab', { name: 'Write your own' }).click();
  await page.getByLabel('Recipe name').fill('Miso soup');
  await page.getByLabel('Steps').fill('Warm the stock\nWhisk in the miso');
  await page.getByLabel('Ingredients').fill('miso, tofu, spring onion');
  await page.getByRole('button', { name: 'Save recipe' }).click();
  await page.getByRole('button', { name: 'Miso soup', exact: true }).click();
  const panel = page.getByRole('region', { name: 'Recipe', exact: true });
  await expect(panel.getByText('Whisk in the miso')).toBeVisible();
  await expect(panel.getByText('spring onion')).toBeVisible();
  await panel.getByRole('button', { name: 'Add to grocery list' }).click();
  await expect(page.getByRole('region', { name: 'Grocery list' }).getByRole('listitem')).toHaveText(['miso', 'tofu', 'spring onion']);
});

test('groceries on a phone: add, tick, survive a lost connection, clear', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/meals');
  const list = page.getByRole('region', { name: 'Grocery list' });
  await list.getByLabel('Add groceries').fill('Milk, eggs, bread, milk');
  await page.keyboard.press('Enter');
  await expect(list.getByText('3 left')).toBeVisible();
  const milk = list.getByRole('button', { name: 'Milk', exact: true });
  await milk.click();
  await expect(list.getByText('2 left')).toBeVisible();
  await expect(list.getByRole('listitem').last()).toHaveText('Milk');

  await page.route('**/api/v1/groceries/*', (r) => r.abort(), { times: 1 });
  await list.getByRole('button', { name: 'eggs', exact: true }).click();
  await expect(page.getByRole('status')).toContainText("Can't reach LifeOS");
  await expect(list.getByText('2 left')).toBeVisible();

  // Added on the laptop while the phone was locked.
  await page.request.post('/api/v1/groceries', { data: { items: [{ id: crypto.randomUUID(), name: 'Rice' }] }, headers: { origin: 'http://localhost:3000' } });
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(list.getByRole('button', { name: 'Rice', exact: true })).toBeVisible();

  await list.getByRole('button', { name: 'Clear ticked' }).click();
  await expect(milk).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(milk).toBeVisible();
  await list.getByRole('button', { name: 'Clear ticked' }).click();
  await page.goto('/meals'); // leaving sends the delete at once
  await expect(list.getByText('3 left')).toBeVisible();
  await expect(milk).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
