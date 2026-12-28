import { mkdir, rm, writeFile } from 'node:fs/promises';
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

test('finds and reads vault notes, without running HTML inside them', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/');
  await page.getByRole('link', { name: 'Notes', exact: true }).click();
  await expect(page.getByText(/lifeos-e2e-vault · 2 notes/)).toBeVisible();
  await page.getByLabel('Find a note by title').fill('gdd');
  await expect(page.getByRole('button', { name: /Ideas/ })).toHaveCount(0);
  await page.getByRole('button', { name: /GDD/ }).click();

  const note = page.getByRole('article', { name: 'Note' });
  await expect(note.getByRole('heading', { name: 'Moss Hollow' })).toBeVisible();
  await expect(note.getByRole('link', { name: 'the levels' })).toHaveAttribute('href', 'obsidian://open?vault=lifeos-e2e-vault&file=Games%2FLevel%20ideas');
  await expect(note.getByRole('link', { name: 'the art' })).toHaveAttribute('href', 'obsidian://open?vault=lifeos-e2e-vault&file=Art%20bible.md');
  await expect(note.getByRole('cell', { name: 'Cosy' })).toBeVisible();
  await expect(note.getByRole('checkbox').first()).toBeChecked();
  await expect(note.getByText('[[code]]')).toBeVisible();
  await expect(note.getByText('hidden-tag')).toHaveCount(0);
  await expect(note.locator('#raw, img, a[href^="javascript"]')).toHaveCount(0);
  expect(await page.evaluate(() => 'hacked' in window)).toBe(false);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
});

test('a project shows a linked vault note inline', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/projects');
  await page.getByRole('button', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Moss Hollow');
  await page.getByRole('button', { name: 'Create' }).click();
  await page.getByRole('tab', { name: 'Notes', exact: true }).click();
  await page.getByText('Saved in LifeOS').click();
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
  await expect(page.getByRole('article', { name: 'Note' })).toContainText('GDD');
});
