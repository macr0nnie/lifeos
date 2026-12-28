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
  await page.getByRole('button', { name: 'New card in To do' }).click();
  await page.keyboard.type('Pause menu');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: 'To do' }).locator('.kc')).toContainText('Vertical slice'); // the next milestone, unless another is picked
  await expect(page.getByText(/0 of 1 tasks/)).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Open Pause menu' }).click();
  await page.getByRole('region', { name: 'Task details' }).getByRole('button', { name: 'Complete' }).click();
  await expect(page.getByRole('status')).toContainText('Done: Pause menu · +10 XP');
  await expect(page.getByText(/1 of 1 tasks/)).toBeVisible();
  await page.getByRole('region', { name: 'Task details' }).getByRole('button', { name: 'Close' }).click();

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
  await page.getByRole('region', { name: 'Vision board' }).locator('input[type=file]').setInputFiles({ name: 'cosy lantern.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.getByRole('img', { name: 'cosy lantern.png' })).toBeVisible();
  await page.getByRole('button', { name: 'Remove cosy lantern.png' }).click();
  await expect(page.getByRole('img', { name: 'cosy lantern.png' })).toHaveCount(0);

  await page.getByRole('tab', { name: 'All projects' }).click();
  await page.getByRole('region', { name: 'Roadmap across projects' }).getByRole('button', { name: /^Milestone Playable slice/ }).click();
  await expect(page.getByRole('form', { name: 'Milestone', exact: true }).getByLabel('Name')).toHaveValue('Playable slice');

  await page.getByRole('button', { name: 'Open Pause menu' }).click();
  await expect(page.getByRole('region', { name: 'Task details' }).getByLabel('Title')).toHaveValue('Pause menu');
});

test('a project is tracked as a list, a board or tickets', async ({ context, page }) => {
  await signIn(context);
  await page.request.post('/api/v1/projects', { data: { id: crypto.randomUUID(), name: 'LifeOS', color: 'blue' }, headers: { origin: 'http://localhost:3000' } });
  const open = async () => { await page.goto('/projects'); await page.getByRole('tab', { name: /LifeOS/ }).click(); };
  const level = page.getByRole('group', { name: 'How to track this project' });
  const details = page.getByRole('region', { name: 'Task details' });
  await open();
  await expect(level.getByRole('button', { name: 'Board' })).toHaveAttribute('aria-pressed', 'true');

  await level.getByRole('button', { name: 'Tickets' }).click();
  await page.getByRole('button', { name: 'New card in To do' }).click();
  await page.keyboard.type('Search misses notes');
  await page.getByLabel('Type').selectOption('bug');
  await page.getByLabel('Priority').selectOption('high');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const todo = page.getByRole('region', { name: 'To do' });
  await expect(todo.locator('.kc')).toContainText('Bug');
  await expect(todo.locator('.kc')).toContainText('High');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Open Search misses notes' }).click();
  await details.getByLabel('Description').fill('Type a note name. It should be listed.');
  await details.getByLabel('Estimate (minutes)').fill('45');
  await details.getByRole('button', { name: 'Doing' }).click();
  await expect(page.getByRole('region', { name: 'Doing' }).locator('.kc')).toContainText('45 min');
  await details.getByRole('button', { name: 'Close' }).click();

  await open();
  await page.getByRole('button', { name: 'Open Search misses notes' }).click();
  await expect(details.getByLabel('Description')).toHaveValue('Type a note name. It should be listed.');
  await expect(details.getByRole('group', { name: 'Type' }).getByRole('button', { name: 'Bug' })).toHaveAttribute('aria-pressed', 'true');

  // A list keeps the same tasks, without columns or ticket details.
  await level.getByRole('button', { name: 'List' }).click();
  await expect(page.getByRole('region', { name: 'Doing' })).toHaveCount(0);
  await page.getByLabel('Add a task to this project').fill('Write the readme');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Complete Write the readme' }).click();
  await expect(page.getByRole('button', { name: 'Reopen Write the readme' })).toBeVisible();
  await open();
  await expect(level.getByRole('button', { name: 'List' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Complete Search misses notes' })).toBeVisible();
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
