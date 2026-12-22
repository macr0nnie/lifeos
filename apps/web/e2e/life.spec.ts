import { expect, test } from '@playwright/test';
import { signIn } from './db';

test.beforeEach(async ({ context }) => { await signIn(context); });

test('content: ideas, pipeline, checklist and numbers', async ({ page }) => {
  await page.goto('/content');
  await page.getByLabel('New idea').fill('Jump bug in 30 seconds short');
  await page.keyboard.press('Enter');
  const ideas = page.getByRole('group', { name: 'Ideas' });
  await ideas.getByRole('button', { name: /Jump bug in 30 seconds/ }).click();
  const panel = page.getByRole('complementary', { name: 'Selected piece' });
  await expect(panel.getByText('short', { exact: true })).toBeVisible();
  await panel.getByRole('button', { name: 'Move to Making' }).click();
  await panel.getByLabel('Script', { exact: true }).check();
  await panel.getByLabel('Record', { exact: true }).check();
  await expect(panel.getByText('Checklist · 2 of 7')).toBeVisible();
  await panel.getByLabel('Stage').selectOption('published');
  await panel.getByLabel('Views').fill('1200');
  await panel.getByLabel('Views').blur();
  await panel.getByRole('button', { name: 'Close' }).click();
  await expect(panel.getByText('1,200')).toBeVisible();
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
  await expect(page.getByRole('complementary', { name: 'Study panel' }).getByText('of 4 study days')).toBeVisible();
  await page.getByLabel('Add a topic').fill('Shaders');
  await page.keyboard.press('Enter');
  await page.getByLabel('Move Shaders').selectOption('now');
  await expect(page.getByRole('group', { name: 'Now' }).getByText('Shaders', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Worked on it today' })).toBeVisible();
});

test('health: gym, mood, typed-in sleep, and Home widgets', async ({ page }) => {
  await page.goto('/health');
  await page.getByRole('group', { name: 'What did you train?' }).getByRole('button', { name: /^Legs/ }).click();
  await expect(page.getByRole('status')).toHaveText('Logged Legs');
  await expect(page.getByRole('button', { name: /^Legs 0 d ago/ })).toBeVisible();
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
  const panel = page.getByRole('complementary', { name: 'Recipe' });
  await expect(panel.getByText('Whisk in the miso')).toBeVisible();
  await expect(panel.getByText('spring onion')).toBeVisible();
});
