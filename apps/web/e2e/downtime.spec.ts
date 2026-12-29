import { expect, test } from '@playwright/test';
import { signIn } from './db';

// Recorded results stand in for Kitsu and TMDB; tests never call the real services.
const SEVERANCE = { source: 'tmdb', externalId: 'movie:201', kind: 'film', title: 'Severance', year: 2006, total: null, coverUrl: null, summary: 'A team-building trip goes wrong.' };
test.beforeEach(async ({ context }) => {
  await signIn(context);
  await context.route('**/api/v1/downtime/search?*', (r) => r.fulfill({ json: { results: r.request().url().includes('severance') ? [SEVERANCE] : [], problems: [] } }));
});

test('downtime: type a title, pick a list, rate it on the card', async ({ page }) => {
  await page.goto('/downtime');
  const title = page.getByLabel('Title', { exact: true });
  const result = page.getByRole('region', { name: 'Add a title' }).getByRole('article', { name: 'Severance' });
  await title.fill('severance');
  await expect(result.getByText('A team-building trip goes wrong.')).toBeVisible();
  await result.getByRole('button', { name: 'Watched' }).click();
  const card = page.getByRole('region', { name: 'The screen collection' }).getByRole('article', { name: 'Severance' });
  await card.getByLabel('Manage Severance').click();
  await card.getByRole('button', { name: '8 out of 10' }).click();
  await expect(card.getByRole('button', { name: '8 out of 10' })).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await card.getByLabel('Manage Severance').click();
  await expect(card.getByRole('button', { name: '8 out of 10' })).toHaveAttribute('aria-pressed', 'true');
  await expect(card.getByRole('button', { name: '9 out of 10' })).toHaveAttribute('aria-pressed', 'false');
  await card.getByRole('button', { name: '8 out of 10' }).click();
  await expect(card.getByRole('button', { name: '8 out of 10' })).toHaveAttribute('aria-pressed', 'false');
  await card.getByRole('button', { name: '8 out of 10' }).click();
  await title.fill('severance');
  await expect(result.getByRole('button', { name: 'Watched' })).toHaveAttribute('aria-pressed', 'true');
});

test('downtime on a phone: nothing scrolls sideways', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/downtime');
  await page.getByLabel('Title', { exact: true }).fill('Dark');
  await page.getByRole('group', { name: 'Add by hand' }).getByRole('button', { name: 'Show' }).click();
  await page.getByRole('article', { name: 'Dark' }).getByLabel('Manage Dark').click();
  await expect(page.getByRole('article', { name: 'Dark' }).getByRole('button', { name: '10 out of 10' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
});

test('downtime: add by hand, count episodes, filter, Home card', async ({ page }) => {
  await page.goto('/downtime');
  await expect(page.getByRole('link', { name: 'Connect BookOrbit' })).toBeVisible();
  await page.getByLabel('Title', { exact: true }).fill('Frieren');
  await page.getByRole('group', { name: 'Add by hand' }).getByRole('button', { name: 'Anime' }).click();
  const card = page.getByRole('article', { name: 'Frieren' });
  await card.getByLabel('Manage Frieren').click();
  await card.getByRole('button', { name: 'Watching' }).click();
  await card.getByRole('button', { name: 'One more' }).click();
  await expect(card.getByText('ep 1')).toBeVisible();
  await expect(page.getByRole('region', { name: 'The screen collection' }).getByRole('article', { name: 'Frieren' })).toBeVisible();
  await page.getByRole('button', { name: 'Films' }).click();
  await expect(card).toHaveCount(0);
  await page.goto('/');
  const home = page.getByRole('region', { name: 'Reading & watching' });
  await expect(home.getByText('Frieren')).toBeVisible();
  await expect(home.getByText('ep 1')).toBeVisible();
});

test('downtime: search owned Switch games and books, filter shelves, persist play status', async ({ page, context }) => {
  await context.route('**/api/v1/downtime/search?*', r => {
    const kind = new URL(r.request().url()).searchParams.get('kind');
    const results = kind === 'game' ? [{ kind:'game', title:'Sample Switch adventure', source:'wikidata', externalId:'game:Q12345', year:2023, coverUrl:null, total:null, summary:'Nintendo Switch' }] : kind === 'book' ? [{kind:'book',title:'Sample library book',source:'openlibrary',externalId:'book:OL888W',year:2021,coverUrl:null,total:null,summary:'Sample author'}] : [];
    return r.fulfill({json:{results,problems:[]}});
  });
  await page.goto('/downtime');
  await page.getByRole('button',{name:'Games',exact:true}).click();
  await page.getByLabel('Title',{exact:true}).fill('switch');
  await page.getByRole('region',{name:'Add a title'}).getByRole('article',{name:'Sample Switch adventure'}).getByRole('button',{name:'Owned backlog'}).click();
  const game=page.getByRole('region',{name:'My Switch collection'}).getByRole('article',{name:'Sample Switch adventure'});
  await game.getByLabel('Manage Sample Switch adventure').click();
  await game.getByRole('button',{name:'Playing'}).click();
  await game.getByRole('button',{name:'8 out of 10'}).click();
  await page.reload();
  await game.getByLabel('Manage Sample Switch adventure').click();
  await expect(game.getByRole('button',{name:'Playing'})).toHaveAttribute('aria-pressed','true');
  await expect(game.getByRole('button',{name:'8 out of 10'})).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'Books',exact:true}).click();
  await page.getByLabel('Title',{exact:true}).fill('book');
  await page.getByRole('region',{name:'Add a title'}).getByRole('article',{name:'Sample library book'}).getByRole('button',{name:'Reading'}).click();
  await page.getByRole('region',{name:'The bookshelf'}).getByRole('article',{name:'Sample library book'}).getByLabel('Manage Sample library book').click();
  await expect(page.getByRole('region',{name:'The bookshelf'}).getByRole('article',{name:'Sample library book'}).getByRole('button',{name:'Reading'})).toHaveAttribute('aria-pressed','true');
  await page.setViewportSize({width:390,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBe(0);
});

test('connections: keys are added on the page, and a bad address is refused', async ({ page }) => {
  await page.goto('/settings/connections');
  const card = page.getByRole('region', { name: 'BookOrbit' });
  await expect(card.getByText('Not connected')).toBeVisible();
  await card.getByRole('button', { name: 'Connect' }).click();
  await card.getByLabel('BookOrbit address').fill('not an address');
  await card.getByLabel('API key').fill('bok_readonly1234');
  await card.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('status').last()).toHaveText('Type the full address, such as http://192.168.1.20:6060');
  await expect(card.getByText('Not connected')).toBeVisible();

  // Nothing listens on this port, so the key is saved and the card says why Obsidian can't be read.
  const obsidian = page.getByRole('region', { name: 'Obsidian' });
  await obsidian.getByRole('button', { name: 'Connect' }).click();
  await obsidian.getByLabel('Vault name').fill('Games');
  await obsidian.getByLabel('Obsidian address').fill('http://127.0.0.1:9');
  await obsidian.getByLabel('API key').fill('obsidian-key-0123456789');
  await obsidian.getByRole('button', { name: 'Save' }).click();
  await expect(obsidian.getByText(/It has to be open/)).toBeVisible();
  await obsidian.getByRole('button', { name: 'Replace the key' }).click();
  await expect(obsidian.getByLabel('API key')).toHaveValue('');
  await obsidian.getByRole('button', { name: 'Disconnect' }).click();
  await expect(obsidian.getByText('Not connected')).toBeVisible();
});

test('connections: sign-in buttons lead to the service, and coming back says how it went', async ({ page, context }) => {
  // Stand-ins for the services' own sign-in pages.
  await context.route(/^https:\/\/(accounts\.google\.com|github\.com|steamcommunity\.com)\//, (r) => r.fulfill({ contentType: 'text/html', body: '<h1>Their sign-in page</h1>' }));
  await page.goto('/settings/connections');
  const google = page.getByRole('region', { name: 'Google Calendar', exact: true });
  await google.getByRole('button', { name: 'Sign in with Google Calendar' }).click();
  await expect(google.getByText('http://localhost:3000/api/v1/connections/google/callback')).toBeVisible();
  await google.getByLabel('Client ID').fill('123-abc.apps.googleusercontent.com');
  await google.getByLabel('Client secret').fill('GOCSPX-secret-123');
  await google.getByRole('button', { name: 'Save and sign in' }).click();
  await page.waitForURL(/^https:\/\/accounts\.google\.com\//);
  const state = new URL(page.url()).searchParams.get('state')!;

  await page.goto(`/api/v1/connections/google/callback?state=${state}&error=access_denied`);
  await expect(page.getByRole('status').last()).toContainText('The Google Calendar sign-in did not work.');
  await expect(page).toHaveURL('/settings/connections');
  await expect(google.getByText('Not signed in yet')).toBeVisible();
  // The setup is kept, so from now on it is one click.
  await google.getByRole('button', { name: 'Sign in with Google Calendar' }).click();
  await page.waitForURL(/^https:\/\/accounts\.google\.com\//);

  // YouTube and Drive use the same setup.
  await page.goto('/settings/connections');
  await page.getByRole('button', { name: 'Sign in with YouTube' }).click();
  await page.waitForURL((u) => u.searchParams.get('scope') === 'https://www.googleapis.com/auth/youtube.readonly');
  await page.goto('/settings/connections');
  await page.getByRole('button', { name: 'Sign in with Google Drive' }).click();
  await page.waitForURL((u) => u.searchParams.get('scope') === 'https://www.googleapis.com/auth/drive.file');

  await page.goto('/settings/connections');
  const posted = page.waitForRequest((r) => r.url().startsWith('https://github.com/settings/apps/new?state='));
  await page.getByRole('region', { name: 'GitHub' }).getByRole('button', { name: 'Sign in with GitHub' }).click();
  const manifest = JSON.parse(new URLSearchParams((await posted).postData()!).get('manifest')!);
  expect(manifest.default_permissions).toEqual({ metadata: 'read', issues: 'write' });
});
