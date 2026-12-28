import { expect, test } from '@playwright/test';
import { addMonths, localToday } from '@lifeos/shared';
import { pool, signIn } from './db';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

test('a project with milestones, a task board, files, notes, links and a vision board', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/projects');
  await page.getByRole('button', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Moss Hollow');
  await page.getByRole('button', { name: 'Sapphire' }).click();
  await expect(page.getByText('Colour · Sapphire')).toBeVisible();
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByRole('heading', { name: 'Moss Hollow' })).toBeVisible();
  await page.getByRole('heading', { name: 'Moss Hollow' }).getByRole('button').click();
  await page.getByRole('textbox', { name: 'Rename project' }).fill('Moss Hollow game');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Moss Hollow game' })).toBeVisible();
  await page.getByRole('heading', { name: 'Moss Hollow game' }).getByRole('button').click();
  await page.getByRole('textbox', { name: 'Rename project' }).fill('Moss Hollow');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Edit' }).click();
  await expect(page.getByRole('button', { name: 'Sapphire' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Green' }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: 'Edit' }).click();
  await expect(page.getByRole('button', { name: 'Green' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Cancel' }).click();

  await page.getByLabel('Milestone name').fill('Vertical slice');
  await page.getByLabel('Milestone date').fill(addMonths(localToday(), 1));
  // A double submit (double click or double Enter) adds it once.
  await page.getByLabel('Milestone name').evaluate((el: HTMLInputElement) => { el.form!.requestSubmit(); el.form!.requestSubmit(); });
  await page.waitForLoadState('networkidle'); // let pending saves finish
  await page.reload();
  await page.getByRole('tab', { name: /Moss Hollow/ }).click();
  await expect(page.getByRole('button', { name: 'Vertical slice', exact: true })).toHaveCount(1);
  await expect(page.getByText(/no tasks linked/)).toBeVisible();
  await page.getByLabel('Add a task to this project').fill('Pause menu');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('group', { name: 'To do' }).getByText('Pause menu', { exact: true })).toBeVisible();
  await expect(page.getByText(/0 of 1 tasks/)).toBeVisible();
  await page.getByLabel('Move Pause menu').selectOption('done');
  await expect(page.getByRole('status')).toHaveText('Done: Pause menu · +10 XP');
  await expect(page.getByText(/1 of 1 tasks/)).toBeVisible();

  await page.getByRole('button', { name: 'Vertical slice', exact: true }).click();
  const msForm = page.getByRole('form', { name: 'Milestone', exact: true });
  await expect(msForm.getByText(/1 of 1 done/)).toBeVisible();
  await msForm.getByLabel('Name').fill('Playable slice');
  await msForm.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: 'Playable slice', exact: true })).toBeVisible();
  await page.waitForLoadState('networkidle'); // let pending saves finish
  await page.reload();
  await page.getByRole('tab', { name: /Moss Hollow/ }).click();
  await expect(page.getByRole('button', { name: 'Playable slice', exact: true })).toBeVisible();

  await page.getByRole('tab', { name: 'Files & notes' }).click();
  const files = page.getByRole('region', { name: 'Files' });
  await files.locator('input[type=file]').setInputFiles([
    { name: 'Level 2.png', mimeType: 'image/png', buffer: PNG },
    { name: 'GDD v3.md', mimeType: 'text/markdown', buffer: Buffer.from('# Moss Hollow\n\nCalm, never punishing.') },
  ]);
  await page.getByRole('button', { name: 'Preview GDD v3.md' }).click();
  const panel = page.getByRole('region', { name: 'Project details', exact: true });
  await expect(panel.getByText('Calm, never punishing.')).toBeVisible();
  await page.getByRole('button', { name: 'Preview Level 2.png' }).click();
  await expect(panel.getByRole('img', { name: 'Level 2.png' })).toBeVisible();
  await panel.getByRole('button', { name: 'Close preview' }).click();
  await files.locator('input[type=file]').setInputFiles({ name: 'evil.html', mimeType: 'text/html', buffer: Buffer.from('<script>') });
  await expect(page.getByRole('status')).toHaveText(/Allowed: PDF, PNG/);

  await page.getByLabel('Link an Obsidian note').fill('obsidian://open?vault=Games&file=Moss%20Hollow%2FLevel%20ideas');
  await page.getByRole('button', { name: 'Link' }).click();
  await expect(page.getByRole('link', { name: /Open in Obsidian/ })).toHaveAttribute('href', /^obsidian:/);
  await page.getByRole('region', { name: 'Notes' }).locator('input[type=file]').setInputFiles({ name: 'Rug.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ title: 'Rug pattern', textContent: 'Moss and acorn border', isTrashed: false })) });
  await page.getByRole('button', { name: 'Read Rug pattern' }).click();
  await expect(page.getByText('Moss and acorn border')).toBeVisible();

  await page.getByRole('tab', { name: 'Links' }).click();
  await page.getByLabel('Add a link').fill('https://www.figma.com/design/AbC123/Moss-Hollow-UI');
  await expect(page.getByText('Figma', { exact: true }).last()).toBeVisible();
  await page.getByRole('button', { name: 'Add' }).click();
  await expect(page.getByText('Moss Hollow UI')).toBeVisible();

  await page.getByRole('tab', { name: 'Vision board' }).click();
  const board = page.getByRole('region', { name: 'Vision board' });
  for (const name of ['cosy lantern.png', 'mossy path.png']) {
    await board.locator('input[type=file]').setInputFiles({ name, mimeType: 'image/png', buffer: PNG });
    await expect(board.getByRole('button', { name: `Preview ${name}` })).toBeVisible();
  }
  await expect(board.getByRole('button', { name: /^Preview/ }).first()).toHaveAccessibleName('Preview mossy path.png');
  await board.getByRole('button', { name: 'Preview cosy lantern.png' }).click();
  await expect(panel.getByRole('img', { name: 'cosy lantern.png' })).toBeVisible();
  await panel.getByRole('button', { name: 'Remove' }).click();
  await expect(board.getByRole('button', { name: 'Preview cosy lantern.png' })).toHaveCount(0);

  await page.getByRole('tab', { name: 'All projects' }).click();
  await page.getByRole('region', { name: 'Roadmap across projects' }).getByRole('button', { name: /^Milestone Playable slice/ }).click();
  await expect(page.getByRole('form', { name: 'Milestone', exact: true }).getByLabel('Name')).toHaveValue('Playable slice');

  await page.getByRole('group', { name: 'Done' }).getByRole('link', { name: 'Pause menu' }).click();
  await expect(page).toHaveURL(/\/tasks\?task=/);
  await expect(page.getByRole('complementary', { name: 'Task panel' }).getByLabel('Title')).toHaveValue('Pause menu');
});

test('a server fault shows an error page, not an empty account', async ({ context, page }) => {
  await signIn(context);
  const db = pool();
  await db.query('alter table project_links rename to project_links_off');
  try {
    await page.goto('/projects');
    await expect(page.getByRole('heading', { name: 'This page could not load' })).toBeVisible();
  } finally {
    await db.query('alter table project_links_off rename to project_links');
    await db.end();
  }
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'All projects' })).toBeVisible();
});
