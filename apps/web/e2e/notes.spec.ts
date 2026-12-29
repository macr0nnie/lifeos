import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { signIn } from './db';

const VAULT = join(tmpdir(), 'lifeos-e2e-vault');

test.beforeAll(async () => {
  await rm(VAULT, { recursive: true, force: true });
  await mkdir(join(VAULT, 'Games'), { recursive: true });
  await writeFile(join(VAULT, 'Ideas.md'), 'Lanterns');
  await writeFile(join(VAULT, 'Games', 'GDD.md'), [
    '---', 'tags: hidden-tag', '---', '# Moss Hollow', '', 'Calm, see [[Games/Level ideas|the levels]] and [the art](Art%20bible.md).', '',
    '- [x] Pick a name', '- [ ] Draw the map', '', '| Level | Mood |', '|---|---|', '| Cave | Cosy |', '', '`[[code]]`', '',
    '<img src=x onerror="window.hacked = true"><b id="raw">raw</b>', '', '[bad](javascript:alert(1)) ![track](https://example.com/pixel.png)',
  ].join('\n'));
});
test.afterAll(() => rm(VAULT, { recursive: true, force: true }));

test('finds, reads and links vault notes, without running HTML inside them', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/');
  await page.getByRole('link', { name: 'Notes', exact: true }).click();
  await page.getByLabel('Obsidian folder').selectOption('');
  await page.getByLabel('Search notes').fill('calm moss');
  await expect(page.getByRole('button', { name: /Ideas/ })).toHaveCount(0);
  await page.getByRole('button', { name: /GDD.*Calm, see the levels/ }).click();

  const note = page.getByRole('article', { name: 'Note' });
  await expect(note.getByRole('heading', { name: 'Moss Hollow' })).toBeVisible();
  await expect(note.getByRole('cell', { name: 'Cosy' })).toBeVisible();
  await expect(note.getByRole('checkbox').first()).toBeChecked();
  await expect(note.getByText('[[code]]')).toBeVisible();
  await expect(note.getByText('hidden-tag')).toHaveCount(0);
  await expect(note.locator('#raw, img[src="x"], img[src*="example.com"], a[href^="javascript"]')).toHaveCount(0);
  expect(await page.evaluate(() => 'hacked' in window)).toBe(false);

  // A link opens its note here, the note says who links to it, and both are listed as recent.
  await page.getByLabel('Search notes').fill('');
  await note.getByRole('link', { name: 'the levels' }).click();
  await expect(page.getByRole('alert').or(page.getByRole('status')).filter({ hasText: 'There is no note called “Level ideas” yet' })).toBeVisible();
  await writeFile(join(VAULT, 'Games', 'Level ideas.md'), 'Cave');
  await note.getByRole('link', { name: 'the levels' }).click();
  await expect(note.getByRole('button', { name: 'Level ideas', exact: true })).toBeVisible();
  await note.getByRole('group', { name: 'Notes that link here' }).getByRole('button', { name: 'GDD' }).click();
  await expect(note.getByRole('heading', { name: 'Moss Hollow' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Recent' }).getByRole('button', { name: 'Level ideas' })).toBeVisible();
});

test('writes a note with a link and a picture, picked by name', async ({ context, page }) => {
  await signIn(context);
  // A slow computer: letters typed right after picking a note must still land in the text.
  await page.addInitScript(() => { const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (f) => raf(() => setTimeout(() => f(performance.now()), 150)); });
  await page.goto('/notes');
  await page.getByLabel('Obsidian folder').selectOption('');
  await page.getByRole('button', { name: 'New note' }).click();
  await page.getByLabel('Note name').fill('Plan');
  await page.keyboard.press('Enter');
  const editor = page.getByRole('textbox', { name: 'Plan' });
  await editor.click();
  await page.keyboard.type('Read ');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Link to a note' }).click();
  await page.getByLabel('Find a note to link to').fill('gdd');
  await page.keyboard.press('Enter');
  await expect(editor.getByRole('link', { name: 'GDD' })).toBeVisible();
  await page.keyboard.type(' first');
  await page.keyboard.press('Enter');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Picture' }).click();
  await (await chooser).setFiles({ name: 'dot.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') });
  await expect.poll(() => editor.getByRole('img').evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBe(1);
  await expect.poll(() => readFile(join(VAULT, 'Plan.md'), 'utf8')).toBe('Read [[GDD]] first\n\n![[dot.png]]');

  // A click on the title renames the file.
  await page.getByRole('button', { name: 'Plan', exact: true }).and(page.getByTitle('Click to rename')).click();
  await page.getByLabel('Note title').fill('Week plan');
  await page.keyboard.press('Enter');
  await expect.poll(() => readFile(join(VAULT, 'Week plan.md'), 'utf8').catch(() => null)).toContain('GDD');
});

test('a project shows a linked vault note inline', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/projects');
  await page.getByRole('button', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Moss Hollow');
  await page.getByRole('button', { name: 'Create' }).click();
  await page.getByRole('tab', { name: 'Notes', exact: true }).click();
  await page.getByText('Other files').click();
  await page.getByLabel('Link an Obsidian note').fill('obsidian://open?vault=lifeos-e2e-vault&file=Games%2FGDD');
  await page.getByRole('button', { name: 'Link' }).click();
  await page.getByRole('button', { name: 'Read GDD' }).click();
  await expect(page.getByRole('region', { name: 'Notes' }).getByRole('heading', { name: 'Moss Hollow' })).toBeVisible();
});

test('search opens a vault note', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/');
  // The shortcut only works once the page has loaded its scripts, so press until the box opens.
  await expect(async () => {
    await page.keyboard.press('Control+k');
    await expect(page.getByRole('dialog', { name: 'Search' })).toBeVisible({ timeout: 500 });
  }).toPass();
  await page.keyboard.type('gdd');
  await page.getByRole('option', { name: /GDD/ }).click();
  await expect(page.getByRole('article', { name: 'Note' })).toContainText('Moss Hollow');
});


test('an everyday folder is separate and persists without moving notes', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/notes');
  await expect(page.getByRole('treeitem', { name: 'Ideas' })).toHaveCount(0);
  await page.getByLabel('Obsidian folder').selectOption('Games');
  await expect(page.getByRole('treeitem', { name: 'GDD' })).toBeVisible();
  await expect(page.getByRole('treeitem', { name: 'Ideas' })).toHaveCount(0);
  await page.getByLabel('Search notes').fill('Lanterns');
  await expect(page.getByText('No note has that.')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('treeitem', { name: 'GDD' })).toBeVisible();
  await page.getByRole('button', { name: 'Change source' }).click();
  await page.getByLabel('Obsidian folder').selectOption('');
  await expect(page.getByRole('treeitem', { name: 'Ideas' })).toBeVisible();
  expect(await readFile(join(VAULT, 'Ideas.md'), 'utf8')).toBe('Lanterns');
});

test('keeps an unsaved everyday note in its original folder when switching fails', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/notes');
  await page.getByLabel('Obsidian folder').selectOption('Games');
  await page.getByRole('treeitem', { name: 'GDD', exact: true }).getByRole('button', { name: 'GDD', exact: true }).click();
  const editor = page.getByRole('textbox', { name: 'GDD' });
  await expect(editor).toBeVisible();
  await context.route('**/api/v1/vault/notes/in/*/file', route => route.request().method() === 'PUT' ? route.fulfill({ status: 503, json: { error: { message: 'Offline fixture' } } }) : route.continue());
  await editor.click();
  await page.keyboard.type('unsaved draft fixture');
  await page.getByRole('button', { name: 'Change source' }).click();
  await page.getByLabel('Obsidian folder').selectOption('');
  await expect(page.getByRole('alert').filter({ hasText: 'unsaved changes' })).toBeVisible();
  await expect(editor).toContainText('unsaved draft fixture');
});
