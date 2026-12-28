import { mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { signIn } from './db';

const ROOT = join(tmpdir(), 'lifeos-e2e-project-files');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

test.beforeAll(async () => { await rm(ROOT, { recursive: true, force: true }); await mkdir(ROOT); });
test.afterAll(() => rm(ROOT, { recursive: true, force: true }));

test('a project shows the files in its own Drive folder', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/projects');
  await page.getByRole('button', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Cosy Cave');
  await page.getByRole('button', { name: 'Create' }).click();
  await page.getByRole('tab', { name: 'Notes', exact: true }).click();
  await page.getByText('Saved in LifeOS').click();
  const folder = page.getByRole('region', { name: 'Drive folder' });
  await expect(folder.getByText(/Make a folder named “Cosy Cave”/)).toBeVisible();

  await mkdir(join(ROOT, 'Cosy Cave', 'Art'), { recursive: true });
  await writeFile(join(ROOT, 'Cosy Cave', 'Art', 'Lantern.png'), PNG);
  await writeFile(join(ROOT, 'Cosy Cave', 'Plan.md'), 'Warm light only.');
  await writeFile(join(ROOT, 'Cosy Cave', 'Budget.gsheet'), '{}');
  await folder.getByRole('button', { name: 'Check the folder again' }).click();
  await expect(folder.getByText('1 other file not shown.')).toBeVisible();
  await folder.getByRole('button', { name: 'Preview Plan.md' }).click();
  const panel = page.getByRole('region', { name: 'Project details', exact: true });
  await expect(panel.getByText('Warm light only.')).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Remove' })).toHaveCount(0);
  await folder.getByRole('button', { name: 'Preview Lantern.png' }).click();
  await expect(panel.getByRole('img', { name: 'Lantern.png' })).toHaveJSProperty('naturalWidth', 1);
});
