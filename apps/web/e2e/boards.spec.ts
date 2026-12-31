import { expect, test } from '@playwright/test';
import { signIn } from './db';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const file = (name: string) => ({ name, mimeType: 'image/png', buffer: PNG });

test('boards: add pictures, tag, find, move and delete them', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/boards');
  for (const name of ['Garden', 'Kitchen']) {
    await page.getByRole('button', { name: 'New board' }).click();
    await page.getByRole('textbox', { name: 'New board' }).fill(name);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name })).toBeVisible();
    if (name === 'Garden') await page.getByRole('button', { name: 'All boards' }).click();
  }
  await page.locator('input[type=file]').setInputFiles([file('copper pans.png'), file('oak shelf.png')]);
  const pans = page.getByRole('button', { name: 'Open copper pans' });
  const shelf = page.getByRole('button', { name: 'Open oak shelf' });
  await expect(pans).toBeVisible();
  await expect(shelf).toBeVisible();

  await pans.click();
  const panel = page.getByRole('region', { name: 'Picture' });
  await panel.getByLabel('Add a tag').fill('#Metal, warm');
  await page.keyboard.press('Enter');
  await expect(panel.getByRole('button', { name: 'Remove tag metal' })).toBeVisible();
  await panel.getByLabel('Note').fill('Above the stove');
  await panel.getByLabel('Title').click();
  await panel.getByRole('button', { name: 'Close picture' }).click();
  await expect(pans).toBeFocused();
  await page.waitForLoadState('networkidle');
  await page.reload();
  await page.getByRole('button', { name: /^Kitchen/ }).click();
  await page.getByRole('button', { name: 'metal', exact: true }).click();
  await expect(shelf).toHaveCount(0);
  await expect(pans).toBeVisible();
  await page.getByRole('button', { name: 'metal', exact: true }).click();
  await page.getByLabel('Search pictures').fill('stove');
  await expect(shelf).toHaveCount(0);
  await page.getByLabel('Search pictures').fill('');

  await pans.click();
  await panel.getByLabel('Board').selectOption({ label: 'Garden' });
  await expect(pans).toHaveCount(0);
  await shelf.click();
  await panel.getByRole('button', { name: 'Remove picture' }).click();
  await expect(shelf).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(shelf).toBeVisible();

  await page.getByRole('button', { name: 'Add pictures' }).click();
  await page.getByLabel('Save a picture from a link').fill('http://127.0.0.1/secret.png');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'No picture could be copied' })).toBeVisible();

  await page.getByRole('button', { name: 'Delete board' }).click();
  await expect(page.getByRole('button', { name: /^Kitchen/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Garden/ })).toContainText('1 picture');
  await page.getByRole('button', { name: 'All pictures' }).click();
  await expect(pans).toBeVisible();
  await expect(shelf).toHaveCount(0);
});

test('boards: search photos on Pixabay and save one', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/boards');
  await page.getByRole('button', { name: 'New board' }).click();
  await page.getByRole('textbox', { name: 'New board' }).fill('Lamps');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('link', { name: 'Connect Google Images or Pixabay' })).toHaveAttribute('href', '/settings/connections');

  // Recorded replies stand in for Pixabay; tests never call the real service.
  const photo = (n: number) => ({ url: `https://pixabay.com/photos/lamp-${n}/`, src: `https://pixabay.com/get/${n}.png`, thumb: `https://pixabay.com/get/${n}-small.png`, title: `Paper lamp ${n}`, credit: 'Kim Li', creditUrl: 'https://pixabay.com/users/kim-1/', width: 2, height: 3, color: null });
  await context.route('https://pixabay.com/get/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  await context.route('**/api/v1/boards', async (r) => { const res = await r.fetch(); await r.fulfill({ response: res, json: { ...(await res.json()), photoSites: ['pixabay'] } }); });
  await context.route('**/api/v1/boards/photos?*', (r) => { const n = Number(new URL(r.request().url()).searchParams.get('page')); return r.fulfill({ json: { photos: [photo(n)], more: n < 2 } }); });
  await context.route('**/api/v1/boards/*/pins/photo', (r) => {
    const { url, title, credit } = r.request().postDataJSON();
    return r.fulfill({ status: 201, json: { id: crypto.randomUUID(), boardId: r.request().url().split('/').at(-3), fileId: crypto.randomUUID(), title, url, note: `Photo by ${credit} on Pixabay`, tags: [], createdAt: new Date().toISOString() } });
  });
  await page.reload();
  await page.getByRole('button', { name: /^Lamps/ }).click();
  await page.getByLabel('Search photos on Pixabay').fill('paper lamp');
  await page.keyboard.press('Enter');
  const found = page.getByRole('region', { name: 'Photos from Pixabay' });
  await expect(found.getByRole('link', { name: 'Photos provided by Pixabay' })).toBeVisible();
  await found.getByRole('button', { name: 'Show more' }).click();
  await found.getByRole('button', { name: 'Save Paper lamp 2' }).click();
  await expect(found.getByRole('button', { name: 'Saved Paper lamp 2' })).toBeVisible();
  await expect(found.getByRole('link', { name: 'Photo by Kim Li' })).toHaveCount(2);
  await page.getByRole('button', { name: 'Add pictures' }).click();
  await expect(found).toHaveCount(0);
  await page.getByRole('button', { name: 'Open Paper lamp 2' }).click();
  await expect(page.getByLabel('Note')).toHaveValue('Photo by Kim Li on Pixabay');
});

test('boards: search Google Images, and save one of two pictures from a page', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/boards');
  await page.getByRole('button', { name: 'New board' }).click();
  await page.getByRole('textbox', { name: 'New board' }).fill('Nooks');
  await page.keyboard.press('Enter');

  // Recorded replies stand in for SerpApi; tests never call the real service.
  const picture = (n: number) => ({ url: 'https://home.example/nooks', src: `https://home.example/${n}.png`, thumb: `https://serpapi.com/searches/x/${n}.png`, title: `Reading nook ${n}`, credit: 'Home Example', creditUrl: 'https://home.example/nooks', width: 2, height: 3, color: null });
  const searches: string[] = [];
  await context.route('https://serpapi.com/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  await context.route('**/api/v1/boards', async (r) => { const res = await r.fetch(); await r.fulfill({ response: res, json: { ...(await res.json()), photoSites: ['pixabay', 'serpapi'] } }); });
  await context.route('**/api/v1/boards/photos?*', (r) => { searches.push(new URL(r.request().url()).search); return r.fulfill({ json: { photos: [picture(1), picture(2)], more: true } }); });
  await context.route('**/api/v1/boards/*/pins/photo', (r) => {
    const { site, url, title, credit } = r.request().postDataJSON();
    if (title === 'Reading nook 2') return r.fulfill({ status: 400, json: { error: { code: 'bad_request', message: 'That site does not let its picture be copied.' } } });
    return r.fulfill({ status: 201, json: { id: crypto.randomUUID(), boardId: r.request().url().split('/').at(-3), fileId: crypto.randomUUID(), title, url, note: `From ${credit}, found on ${site}`, tags: [], createdAt: new Date().toISOString() } });
  });
  await page.reload();
  await page.getByRole('button', { name: /^Nooks/ }).click();
  await expect(page.getByRole('button', { name: 'Pixabay' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Google Images' }).click();
  await page.getByLabel('Search Google Images').fill('reading nook');
  expect(searches).toEqual([]);
  await page.keyboard.press('Enter');
  const found = page.getByRole('region', { name: 'Photos from Google Images' });
  await found.getByRole('button', { name: 'Save Reading nook 1' }).click();
  await expect(found.getByRole('button', { name: 'Saved Reading nook 1' })).toBeVisible();
  await found.getByRole('button', { name: 'Save Reading nook 2' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'That site does not let its picture be copied.' })).toHaveCount(1);
  await expect(found.getByRole('button', { name: 'Save Reading nook 2' })).toBeVisible();
  expect(searches).toEqual(['?site=serpapi&q=reading+nook&page=1']);
});
