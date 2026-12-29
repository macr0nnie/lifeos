import { expect, test } from '@playwright/test';
import { localToday } from '@lifeos/shared';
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

test('gym is on the Tasks day until you train, and ticking it logs the session', async ({ page }) => {
  await page.goto('/tasks');
  const day = page.getByRole('region', { name: 'Day page' });
  await expect(day.getByText('0 of 4 this week')).toBeVisible();
  await day.getByLabel('What to train').selectOption('Back');
  await day.getByRole('button', { name: 'Trained today: Back' }).click();
  await expect(page.getByRole('status')).toContainText('Logged Back');
  await expect(day.getByLabel('What to train')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await day.getByRole('button', { name: 'Trained today: Legs' }).click();
  await expect(day.getByLabel('What to train')).toHaveCount(0);
  await page.goto('/health');
  await expect(page.getByText('1 session this week · gym 1 of 4')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Legs today/ })).toHaveAttribute('aria-pressed', 'true');
});

test('health: gym, mood, typed-in sleep, and Home widgets', async ({ page }) => {
  await page.goto('/health');
  await page.getByRole('group', { name: 'What did you train?' }).getByRole('button', { name: /^Legs/ }).click();
  await expect(page.getByRole('status')).toHaveText('Logged Legs');
  await expect(page.getByRole('button', { name: /^Legs today/ })).toHaveAttribute('aria-pressed', 'true');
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

test('training: a session ticks the gym habit on both pages, past days and notes work', async ({ page }) => {
  await page.goto('/health');
  await page.getByRole('group', { name: 'Add a health habit' }).getByRole('button', { name: /Go to gym/ }).click();
  const gym = page.getByRole('group', { name: 'Go to gym' });
  await expect(gym.getByText('0 of 3 this week')).toBeVisible();
  const tiles = page.getByRole('group', { name: 'What did you train?' });
  await tiles.getByRole('button', { name: /^Back/ }).click();
  await expect(gym.getByRole('button', { name: 'Undo: Go to gym' })).toBeVisible();
  await page.getByLabel('Note for Back').fill('felt strong');
  await page.getByLabel('Note for Back').press('Enter');
  await expect(page.getByRole('status')).toHaveText('Note saved');

  await page.getByRole('group', { name: 'Day', exact: true }).getByRole('button').nth(5).click();
  await tiles.getByRole('button', { name: /^Yoga/ }).click();
  await expect(tiles.getByRole('button', { name: /^Yoga yesterday/ })).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('button', { name: /Take vitamins/ }).click();
  await page.getByRole('button', { name: 'Done: Take vitamins' }).click();
  await expect(page.getByRole('button', { name: 'Undo: Take vitamins' })).toBeVisible();
  await page.goto('/habits');
  await expect(page.getByRole('button', { name: 'Undo: Go to gym' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Undo: Take vitamins' })).toBeVisible();

  await page.goto('/health');
  await expect(page.getByLabel('Note for Back')).toHaveValue('felt strong');
  await page.getByRole('button', { name: 'Remove Back, Today' }).click();
  await expect(gym.getByRole('button', { name: 'Done: Go to gym' })).toBeVisible({ timeout: 10_000 });
});

test('gym plans: save a picture and a video, set a focus, log it and remove it', async ({ page }) => {
  await page.goto('/health');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await page.getByLabel('Add picture').setInputFiles({ name: 'Leg day.png', mimeType: 'image/png', buffer: png });
  const view = page.getByRole('region', { name: 'Gym plan', exact: true });
  await expect(view.getByRole('img', { name: 'Leg day' })).toBeVisible();
  await view.getByRole('button', { name: 'Legs' }).click();
  await expect(view.getByRole('button', { name: 'Legs' })).toHaveAttribute('aria-pressed', 'true');
  await view.getByRole('button', { name: 'Did this today' }).click();
  await expect(page.getByLabel('Note for Legs')).toHaveValue('Leg day');

  await page.getByLabel('YouTube link').fill('https://example.com/video');
  await page.getByRole('button', { name: 'Save video' }).click();
  await expect(page.getByRole('status')).toHaveText('Paste a link to one YouTube video');
  await page.getByLabel('YouTube link').fill('https://youtu.be/abcDEF_12-3');
  await page.getByRole('button', { name: 'Save video' }).click();
  await expect(view.locator('iframe')).toHaveAttribute('src', /youtube-nocookie\.com\/embed\/abcDEF_12-3/);
  await view.getByLabel('Plan name').fill('Morning yoga');
  await view.getByLabel('Plan name').press('Enter');
  await expect(page.getByRole('button', { name: 'Open Morning yoga' })).toBeVisible();
  await view.getByRole('button', { name: 'Close' }).click();
  await expect(view).toHaveCount(0);

  await page.getByRole('group', { name: 'Show plans for' }).getByRole('button', { name: 'Legs' }).click();
  await expect(page.getByRole('button', { name: 'Open Morning yoga' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Open Leg day' }).click();
  await view.getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByRole('button', { name: 'Open Leg day' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Open Morning yoga' })).toBeVisible();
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

test('meals collection: edit a saved link, search ingredients, select groceries, cook and retain original data', async ({page})=>{
  await page.goto('/meals');
  await page.getByLabel('Recipe link').fill('https://example.test/recipes/lentil-salad');
  await page.getByRole('button',{name:'Save to try'}).click();
  await page.getByRole('button',{name:'Lentil salad',exact:true}).click();
  let recipe=page.getByRole('region',{name:'Recipe',exact:true});
  await recipe.getByRole('button',{name:'Edit recipe'}).click();
  await recipe.getByLabel('Recipe title').fill('Warm lentil salad');
  await recipe.getByLabel('Recipe ingredients').fill('Lentils, rinsed\nParsley\nLemon');
  await recipe.getByLabel('Recipe steps').fill('Warm lentils\nToss with herbs');
  await recipe.getByRole('button',{name:'Save changes'}).click();
  await expect(recipe.getByRole('heading',{name:'Warm lentil salad'})).toBeVisible();
  await recipe.getByLabel('Lemon',{exact:true}).uncheck();
  await recipe.getByRole('button',{name:'Add selected to grocery list'}).click();
  const groceries=page.getByRole('region',{name:'Grocery list'});
  await expect(groceries.getByRole('button',{name:'Lentils, rinsed',exact:true})).toBeVisible();
  await expect(groceries.getByRole('button',{name:'Lemon',exact:true})).toHaveCount(0);
  await recipe.getByRole('button',{name:/Warm lentils/}).click();
  await expect(recipe.getByRole('button',{name:/Warm lentils/})).toHaveAttribute('aria-pressed','true');
  await expect(recipe.getByRole('link',{name:'Open original'})).toHaveAttribute('href','https://example.test/recipes/lentil-salad');
  await recipe.getByRole('button',{name:'Close'}).click();
  await page.getByLabel('Search recipes').fill('parsley');
  await expect(page.getByRole('button',{name:'Warm lentil salad',exact:true})).toBeVisible();
  await page.getByLabel('Search recipes').fill('nonexistent');
  await expect(page.getByText(/No matches/)).toBeVisible();
  await page.getByRole('button',{name:'Clear search'}).click();
  await page.reload();
  await page.getByRole('button',{name:'Warm lentil salad',exact:true}).click();
  recipe=page.getByRole('region',{name:'Recipe',exact:true});
  await expect(recipe.getByText('Lentils, rinsed',{exact:true})).toBeVisible();
  await expect(recipe.getByText('Toss with herbs',{exact:true})).toBeVisible();
});
