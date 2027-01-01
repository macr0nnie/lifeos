import { expect, test } from '@playwright/test';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { signIn } from './db';

const VAULT = join(tmpdir(), 'lifeos-e2e-vault');
const DIR = join(VAULT, 'Projects', 'Job hunt');
const text = (path: string) => readFile(join(DIR, path), 'utf8').catch(() => null);

test.beforeEach(async () => {
  await rm(VAULT, { recursive: true, force: true });
  await mkdir(VAULT, { recursive: true });
});
test.afterAll(() => rm(VAULT, { recursive: true, force: true }));

test('a project keeps notes in folders in the vault, written in the site’s own editor', async ({ context, page }) => {
  await signIn(context);
  await page.request.post('/api/v1/projects', { data: { id: crypto.randomUUID(), name: 'Job hunt', color: 'blue' }, headers: { origin: 'http://localhost:3000' } });
  const open = async () => { await page.goto('/projects'); await page.getByRole('tab', { name: /Job hunt/ }).click(); };
  await open();
  await page.getByRole('group', { name: 'Add to this page' }).getByRole('button', { name: 'Notes' }).click();
  await expect(page.getByLabel(/Folder in your Obsidian vault/)).toHaveValue('Projects/Job hunt');
  await page.getByRole('button', { name: 'Use the Obsidian vault' }).click();

  // A note added while its folder is still being saved goes inside it.
  await page.route('**/notes/folders', async (r) => { await new Promise((done) => setTimeout(done, 500)); await r.continue(); });
  await page.getByRole('button', { name: 'New folder' }).click();
  await page.getByLabel('Folder name').fill('Acme');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'New note' }).click();
  await page.getByLabel('Note name').fill('Interview prep');
  await page.keyboard.press('Enter');

  // The slash menu, the toolbar and Markdown shortcuts.
  const editor = page.getByRole('textbox', { name: 'Interview prep' });
  const status = page.getByRole('article', { name: 'Note' }).getByRole('status');
  await editor.click();
  await page.keyboard.type('/big');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Questions');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Bold' }).click();
  await page.keyboard.type('Pay');
  await page.getByRole('button', { name: 'Bold' }).click();
  await page.keyboard.type(' and hours');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Checklist' }).click();
  await page.keyboard.type('Send CV');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/tab');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Round');
  await page.getByRole('toolbar', { name: 'Table' }).getByRole('button', { name: 'Add row' }).click();
  await expect(editor.locator('tr')).toHaveCount(4);
  await editor.getByRole('checkbox').check();
  await expect(status).toHaveText('Saved');
  await expect.poll(() => text('Acme/Interview prep.md')).toMatch(/^# Questions\n\n\*\*Pay\*\* and hours\n\n- \[x\] Send CV\n\n\| Round/);

  // Offline: kept on this device through a reload, then joined with an edit made in Obsidian.
  await context.route('**/api/v1/projects/*/notes/file*', (r) => r.abort());
  await editor.getByText('Pay and hours').click();
  await page.keyboard.press('End');
  await page.keyboard.type(' each week');
  await expect(status).toHaveText('Saved on this device, will sync');
  await writeFile(join(DIR, 'Acme', 'Interview prep.md'), (await text('Acme/Interview prep.md'))!.replace('# Questions', '# Questions to ask'));
  await open();
  await expect(page.getByRole('button', { name: 'Interview prep not saved', exact: true })).toBeVisible();
  // Sync sends it without opening the note.
  await context.unroute('**/api/v1/projects/*/notes/file*');
  await page.getByRole('button', { name: 'Sync', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Interview prep not saved', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Interview prep', exact: true }).first().click();
  await expect(status).toHaveText('Saved');
  await expect(editor.getByRole('heading', { name: 'Questions to ask' })).toBeVisible();
  await expect.poll(() => text('Acme/Interview prep.md')).toMatch(/^# Questions to ask\n\n\*\*Pay\*\* and hours each week\n/);

  // The same line changed in both places: nothing is saved until a version is picked.
  await context.route('**/api/v1/projects/*/notes/file*', (r) => (r.request().method() === 'GET' ? r.abort() : r.continue()));
  await writeFile(join(DIR, 'Acme', 'Interview prep.md'), (await text('Acme/Interview prep.md'))!.replace('each week', 'per month'));
  await editor.getByText('Pay and hours').click();
  await page.keyboard.press('End');
  await page.keyboard.type('!');
  await expect(status).toHaveText('Needs your choice');
  expect(await text('Acme/Interview prep.md')).toContain('per month');
  await page.getByRole('button', { name: 'Keep both' }).click();
  await expect(status).toHaveText('Saved');
  await expect.poll(() => text('Acme/Interview prep.md')).toMatch(/each week!\n\n\*\*Pay\*\* and hours per month/);
  await context.unroute('**/api/v1/projects/*/notes/file*');

  // An open note has the page to itself, with a way back.
  await expect(page.getByRole('complementary', { name: 'At a glance' })).toBeHidden();
  await page.getByRole('button', { name: 'Back to Job hunt' }).click();
  await expect(page.getByRole('complementary', { name: 'At a glance' })).toBeVisible();

  // Rename, drag out of the folder, delete to the trash.
  const row = page.getByRole('treeitem', { name: 'Interview prep' });
  await row.hover();
  await page.getByRole('button', { name: 'Rename Interview prep' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Prep');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('treeitem', { name: 'Prep', exact: true })).toBeVisible();
  const tree = page.getByRole('tree', { name: 'Folders and notes' });
  const box = (await tree.boundingBox())!;
  const targetPosition = { x: Math.min(60, box.width / 2), y: box.height - 12 };
  // Drop in the root's empty padding rather than on a row whose height depends on the theme or touch targets.
  expect(await tree.evaluate((el, pos) => {
    const bounds = el.getBoundingClientRect();
    return document.elementFromPoint(bounds.x + pos.x, bounds.y + pos.y)?.closest('[data-folder]') === el;
  }, targetPosition)).toBe(true);
  await page.getByRole('treeitem', { name: 'Prep' }).dragTo(tree, { targetPosition });
  await expect.poll(() => text('Prep.md')).toContain('Pay');
  await expect(page.getByRole('treeitem', { name: 'Acme' }).getByRole('treeitem', { name: 'Prep' })).toHaveCount(0); // the page knows the new place too
  await page.getByRole('treeitem', { name: 'Prep' }).hover();
  await page.getByRole('button', { name: 'Delete Prep' }).click();
  await expect(page.getByRole('treeitem', { name: 'Prep' })).toHaveCount(0);
  expect(await readFile(join(VAULT, '.trash', 'Prep.md'), 'utf8')).toContain('Pay');
});
