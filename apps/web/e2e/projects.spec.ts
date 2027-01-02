import { expect, test } from '@playwright/test';
import { addMonths, localToday } from '@lifeos/shared';
import { pool, signIn } from './db';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

test('a project with milestones, a task board, files, notes, links and a vision board', { tag: '@critical' }, async ({ context, page }) => {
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

  await page.getByRole('tab', { name: /^Calendar/ }).click();
  await page.getByRole('button', { name: 'New milestone' }).click();
  await page.getByLabel('Milestone name').fill('Vertical slice');
  await page.getByLabel('Milestone date').fill(addMonths(localToday(), 1));
  // A double submit (double click or double Enter) adds it once.
  await page.getByLabel('Milestone name').evaluate((el: HTMLInputElement) => { el.form!.requestSubmit(); el.form!.requestSubmit(); });
  await page.waitForLoadState('networkidle'); // let pending saves finish
  await page.reload();
  await page.getByRole('tab', { name: /Moss Hollow/ }).click();
  await page.getByRole('tab', { name: /^Calendar/ }).click();
  await expect(page.getByRole('button', { name: 'Milestone Vertical slice' })).toHaveCount(1);
  await page.getByRole('tab', { name: /^Tasks/ }).click();
  await page.getByRole('button', { name: 'New card in To do' }).click();
  await page.keyboard.type('Pause menu');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: /^Calendar/ }).click();
  await expect(page.getByRole('button', { name: 'Milestone Vertical slice' })).toContainText('0/1'); // the next milestone, unless another is picked
  await page.getByRole('tab', { name: /^Tasks/ }).click();
  await page.getByRole('button', { name: 'Open Pause menu' }).click();
  await page.getByRole('region', { name: 'Task details' }).getByRole('button', { name: 'Complete' }).click();
  await expect(page.locator('.undo-toast')).toContainText('Done: Pause menu · +10 XP');
  await page.getByRole('tab', { name: /^Calendar/ }).click();
  await expect(page.getByRole('region', { name: 'Task details' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Milestone Vertical slice' })).toContainText('1/1');

  await page.getByRole('button', { name: 'Milestone Vertical slice' }).click();
  const msForm = page.getByRole('form', { name: 'Milestone', exact: true });
  await expect(msForm.getByText(/1 of 1 done/)).toBeVisible();
  await msForm.getByLabel('Name').fill('Playable slice');
  await msForm.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: 'Milestone Playable slice' })).toBeVisible();
  await page.waitForLoadState('networkidle'); // let pending saves finish
  await page.reload();
  await page.getByRole('tab', { name: /Moss Hollow/ }).click();
  await page.getByRole('tab', { name: /^Calendar/ }).click();
  await expect(page.getByRole('button', { name: 'Milestone Playable slice' })).toBeVisible();

  // The calendar names the milestone on its day and opens it.
  const calendar = page.getByRole('region', { name: 'Project calendar' });
  await calendar.getByRole('button', { name: 'Next month' }).click();
  await calendar.getByRole('button', { name: 'Playable slice, milestone' }).click();
  await expect(msForm.getByLabel('Name')).toHaveValue('Playable slice');

  await page.getByRole('tab', { name: /^Files/ }).click();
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
  await expect(files.getByRole('alert')).toHaveText(/evil.html did not reach LifeOS. Allowed: PDF, PNG/);

  await page.getByLabel('Link an Obsidian note').fill('obsidian://open?vault=Games&file=Moss%20Hollow%2FLevel%20ideas');
  await page.getByRole('button', { name: 'Link' }).click();
  await expect(page.getByRole('link', { name: /Open in Obsidian/ })).toHaveAttribute('href', /^obsidian:/);
  await page.getByRole('region', { name: 'Notes' }).locator('input[type=file]').setInputFiles({ name: 'Rug.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ title: 'Rug pattern', textContent: 'Moss and acorn border', isTrashed: false })) });
  await page.getByRole('button', { name: 'Read Rug pattern' }).click();
  await expect(page.getByText('Moss and acorn border')).toBeVisible();

  await page.getByLabel('Add a link').fill('https://www.figma.com/design/AbC123/Moss-Hollow-UI');
  await expect(page.getByText('Figma', { exact: true }).last()).toBeVisible();
  await page.getByRole('region', { name: 'Links' }).getByRole('button', { name: 'Add' }).click();
  await expect(page.getByText('Moss Hollow UI').first()).toBeVisible();

  await page.getByRole('button', { name: 'Vision board' }).click();
  const board = page.getByRole('region', { name: 'Vision board' });
  await board.locator('input[type=file]').setInputFiles({ name: 'cosy lantern.png', mimeType: 'image/png', buffer: PNG });
  await expect(board.getByRole('button', { name: 'Open cosy lantern' })).toBeVisible();
  await page.getByRole('button', { name: 'Back to Moss Hollow' }).click();

  // Home holds what the project uses. It is off until it is turned on.
  await expect(page.getByRole('tab', { name: 'Home' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Tabs', exact: true }).click();
  await page.getByRole('region', { name: 'Choose tabs' }).getByLabel('Home').check();
  await page.getByRole('region', { name: 'Choose tabs' }).getByRole('button', { name: 'Close' }).click();
  await page.getByRole('tab', { name: 'Home' }).click();
  await expect(page.getByRole('region', { name: 'Project tasks' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Tables' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Milestones' }).getByRole('button', { name: 'Milestone Playable slice' })).toBeVisible();
  const links = page.getByRole('region', { name: 'Links and files' });
  await expect(links.getByRole('link', { name: 'Moss Hollow UI' })).toBeVisible();
  await links.getByRole('button', { name: 'Vision board' }).click();
  await expect(board.getByRole('button', { name: 'Open cosy lantern' })).toBeVisible();

  await page.getByRole('tab', { name: 'All projects' }).click();
  await page.getByRole('region', { name: 'Moss Hollow' }).getByRole('button', { name: /^Milestone Playable slice/ }).click();
  await expect(page.getByRole('form', { name: 'Milestone', exact: true }).getByLabel('Name')).toHaveValue('Playable slice');

  await page.getByRole('tab', { name: /^Tasks/ }).click();
  await page.getByRole('button', { name: 'Open Pause menu' }).click();
  await expect(page.getByRole('region', { name: 'Task details' }).getByLabel('Title')).toHaveValue('Pause menu');
});

test('a project is tracked as a board or a list', async ({ context, page }) => {
  await signIn(context);
  await page.request.post('/api/v1/projects', { data: { id: crypto.randomUUID(), name: 'LifeOS', color: 'blue' }, headers: { origin: 'http://localhost:3000' } });
  const open = async () => { await page.goto('/projects'); await page.getByRole('tab', { name: /LifeOS/ }).click(); };
  const level = page.getByRole('group', { name: 'How to track this project' });
  const details = page.getByRole('region', { name: 'Task details' });
  await open();
  await expect(level.getByRole('button', { name: 'Board' })).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: 'New card in To do' }).click();
  await page.keyboard.type('Search misses notes');
  await page.keyboard.press('Enter');
  const todo = page.getByRole('region', { name: 'To do' });
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Open Search misses notes' }).click();
  await details.getByRole('group', { name: 'Priority' }).getByRole('button', { name: 'High' }).click();
  await expect(todo.locator('.kc')).toContainText('High');
  await details.getByLabel('Notes').fill('Type a note name. It should be listed.');
  await details.getByRole('button', { name: 'Doing' }).click();
  await expect(page.getByRole('region', { name: 'Doing' }).locator('.kc').getByRole('img', { name: 'Has notes' })).toBeVisible();
  await details.getByRole('button', { name: 'Close' }).click();

  await open();
  await page.getByRole('button', { name: 'Open Search misses notes' }).click();
  await expect(details.getByLabel('Notes')).toHaveValue('Type a note name. It should be listed.');

  // A list keeps the same tasks, without columns.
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

test('cards go to GitHub only after saying who can read them', async ({ context, page }) => {
  await signIn(context);
  const id = crypto.randomUUID();
  const headers = { origin: 'http://localhost:3000' };
  await page.request.post('/api/v1/projects', { data: { id, name: 'LifeOS', color: 'blue' }, headers });
  await page.request.post('/api/v1/tasks', { data: { id: crypto.randomUUID(), title: 'Fix search', projectId: id }, headers });
  // GitHub itself is not reachable in tests; the API tests cover the matching.
  const github = { repo: 'me/lifeos', public: true, send: false, since: null, syncedAt: '2026-12-28T12:00:00Z', error: null };
  const sent: { repo: string; send: boolean }[] = [];
  await page.goto('/projects');
  await page.getByRole('tab', { name: /LifeOS/ }).click();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('textbox', { name: 'GitHub repository' }).fill('https://github.com/me/lifeos');
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Sign in to GitHub first');

  await page.waitForTimeout(1000); // SubmitGuard drops the same text sent twice within a second
  await page.route(`**/api/v1/projects/${id}/github`, (r) => { const b = r.request().postDataJSON(); sent.push(b); return r.fulfill({ json: { ...github, send: b.send } }); });
  await page.route(`**/api/v1/projects/${id}/github/sync`, (r) => r.fulfill({ json: { github: { ...github, send: sent.at(-1)!.send } } }));
  const feature = { id: 'pr3', title: 'Search again', branch: 'fix/7-search', url: 'https://github.com/me/lifeos/pull/3', commits: 3, pr: { number: 3, draft: false }, checks: { state: 'failed', failed: 1 }, mergedAt: null, milestone: null, issues: [7], updatedAt: '2026-12-28T12:00:00Z' };
  const merged = { ...feature, id: 'pr2', title: 'Title screen', branch: 'feature/title', issues: [], checks: { state: 'passed', failed: 0 }, mergedAt: '2026-12-27T12:00:00Z' };
  await page.route(`**/api/v1/projects/${id}/github/features*`, (r) => r.fulfill({ json: { features: [feature, merged], at: '2026-12-28T12:00:00Z' } }));
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  const features = page.getByRole('region', { name: 'All features' });
  await expect(features).toContainText('1 of 2 merged');
  await expect(features.getByRole('listitem').filter({ hasText: '1 check failed' })).toHaveCount(1);
  await expect(features.getByRole('link', { name: 'fix/7-search' })).toHaveAttribute('href', feature.url);
  const row = page.getByRole('group', { name: 'GitHub', exact: true });
  await expect(row).toContainText('Public');
  expect(sent).toEqual([{ repo: 'me/lifeos', send: false }]);
  await row.getByRole('button', { name: /Send to GitHub · off/ }).click();
  const ask = page.getByRole('group', { name: 'Send cards to GitHub?' });
  await expect(ask).toContainText('Anyone on the internet can read me/lifeos.');
  await expect(ask).toContainText('1 new card will go now.');
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await expect(ask).toHaveCount(0);
  expect(sent).toHaveLength(1);
  await row.getByRole('button', { name: /Send to GitHub · off/ }).click();
  await ask.getByRole('button', { name: 'Send, and make them public' }).click();
  await expect(row.getByRole('button', { name: /Send to GitHub · on/ })).toBeVisible();
  expect(sent.at(-1)).toEqual({ repo: 'me/lifeos', send: true });

  const db = pool();
  await db.query('update projects set github = $1 where id = $2', [JSON.stringify(github), id]);
  await db.query("update tasks set github = $1 where project_id = $2", [JSON.stringify({ repo: 'me/lifeos', number: 7, seen: { title: 'Fix search', notes: null, status: 'todo' } }), id]);
  await db.end();
  await page.reload();
  await page.getByRole('tab', { name: /LifeOS/ }).click();
  await features.getByRole('button', { name: 'Fix search' }).click(); // the card that pull request fixes
  await expect(page.getByRole('region', { name: 'Task details' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open #7 on GitHub' })).toHaveAttribute('href', 'https://github.com/me/lifeos/issues/7');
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

test('a project has the tabs you pick, in your order, and a shelved project waits on the overview', async ({ context, page }) => {
  await signIn(context);
  await page.request.post('/api/v1/projects', { data: { id: crypto.randomUUID(), name: 'Loft', color: 'mauve' }, headers: { origin: 'http://localhost:3000' } });
  const open = async () => { await page.goto('/projects'); await page.getByRole('tab', { name: /Loft/ }).click(); };
  await open();
  await page.getByRole('button', { name: 'Tabs', exact: true }).click();
  const custom = page.getByRole('region', { name: 'Choose tabs' });
  await custom.getByRole('button', { name: 'Move Tables up' }).click();
  await custom.getByLabel('Calendar', { exact: true }).uncheck();
  await expect(custom.getByLabel('Calendar', { exact: true })).not.toBeChecked();
  await page.waitForLoadState('networkidle');
  await open();
  await expect(page.getByRole('tablist', { name: 'Loft' }).getByRole('tab')).toHaveText([/^Tables/, /^Tasks/, /^Notes/, /^Milestones/, /^Files/]);
  await expect(page.getByRole('region', { name: 'Tables' })).toBeVisible();
  await page.getByRole('tab', { name: /^Milestones/ }).click();
  await expect(page.getByRole('region', { name: 'Milestones' })).toHaveCount(1);
  await expect(page.getByText('Coming up')).toHaveCount(0);

  await page.getByRole('button', { name: 'Shelve' }).click();
  await expect(page.getByRole('tab', { name: /Loft/ })).toHaveCount(0);
  const shelf = page.getByRole('region', { name: 'On the shelf' });
  await expect(shelf.getByRole('button', { name: 'Loft' })).toBeVisible();
  await page.reload();
  await shelf.getByRole('button', { name: 'Pick up again' }).click();
  await expect(shelf).toHaveCount(0);
  await expect(page.getByRole('tab', { name: /Loft/ })).toBeVisible();
});

test('the widgets on a project’s Home are moved, resized, swapped and removed, for that project only', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/projects');
  const make = (path: string, data: object) => page.request.post(`/api/v1${path}`, { data: { id: crypto.randomUUID(), ...data }, headers: { origin: 'http://localhost:3000' } });
  for (const name of ['Loft', 'Garden']) {
    const id = crypto.randomUUID();
    await make('/projects', { id, name, color: 'mauve' });
    await make('/tasks', { projectId: id, title: 'Measure the walls' });
    await make('/project-tables', { projectId: id, name: 'Paint', columns: [{ id: 'name', name: 'Name', type: 'text' }], rows: [] });
    await make('/project-links', { projectId: id, url: 'https://example.com/plan' });
    if (name === 'Loft') await make('/milestones', { projectId: id, name: 'Roof done' });
  }
  const open = async (name: string) => { await page.goto('/projects'); await page.getByRole('tab', { name: new RegExp(name) }).click(); };
  const order = () => page.locator('.page-widgets [data-widget]').evaluateAll((all) => all.map((w) => (w as HTMLElement).dataset.widget));
  await open('Loft');
  await page.getByRole('link', { name: 'Customize' }).click(); // turns Home on
  const card = (name: string) => page.getByRole('region', { name, exact: true });
  await expect(card('Milestones')).toBeVisible();
  await expect(card('GitHub features')).toHaveCount(0); // nothing in it, so no empty card
  await expect(page.getByRole('tablist', { name: 'Loft' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Remove Links and files' }).click();
  await page.getByRole('button', { name: 'Edit Calendar' }).click();
  await page.getByRole('group', { name: 'Size of Calendar' }).getByRole('button', { name: 'Bigger' }).click();
  await page.getByLabel('Style of Calendar').selectOption('Whole month');
  await page.getByRole('button', { name: 'Edit Calendar' }).click();
  // While its edge is dragged, everything in its column and the column beside it moves along.
  await page.getByRole('slider', { name: 'Size of Tasks' }).hover();
  const edge = (await page.getByRole('slider', { name: 'Size of Tasks' }).boundingBox())!;
  await page.mouse.down();
  await page.mouse.move(edge.x - 60, edge.y + edge.height / 2, { steps: 5 });
  const [top, under, beside] = await Promise.all(['Tasks', 'Tables', 'Calendar'].map((name) => card(name).boundingBox()));
  expect(Math.abs(top!.width - under!.width)).toBeLessThan(2);
  expect(beside!.x).toBeGreaterThan(top!.x + top!.width);
  await page.mouse.move(edge.x + edge.width / 2, edge.y + edge.height / 2, { steps: 5 });
  await page.mouse.up();
  await card('Calendar').locator('h2').hover(); // waits until the cards stop sliding
  const grip = (await card('Calendar').locator('h2').boundingBox())!, tasks = (await card('Tasks').boundingBox())!;
  await page.mouse.move(grip.x + 10, grip.y + 5);
  await page.mouse.down();
  await page.mouse.move(tasks.x + 60, tasks.y + 60, { steps: 12 });
  await page.mouse.move(tasks.x + 12, tasks.y + tasks.height / 2, { steps: 6 });
  await page.mouse.up();
  await page.getByRole('button', { name: 'Save layout' }).click();

  await expect(page.getByRole('tab', { name: 'Home' })).toHaveAttribute('aria-selected', 'true');
  const saved = await order();
  expect(saved.indexOf('project.calendar')).toBeLessThan(saved.indexOf('project.tasks'));
  await open('Loft');
  await expect(page.locator('.mini-cal[data-big]')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Links and files' })).toHaveCount(0);
  expect(await order()).toEqual(saved);

  await open('Garden');
  await expect(page.getByRole('tab', { name: 'Home' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Customize' }).click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('region', { name: 'Links and files' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Milestones' })).toHaveCount(0);
  await expect(page.locator('.mini-cal[data-big]')).toHaveCount(0);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('the tabs of a project fit, and its options are in one menu', async ({ context, page }) => {
    await signIn(context);
    const headers = { origin: 'http://localhost:3000' };
    const projectId = crypto.randomUUID();
    await page.request.post('/api/v1/projects', { data: { id: projectId, name: 'Kitchen redo', color: 'blue' }, headers });
    await page.request.post('/api/v1/tasks', { data: { id: crypto.randomUUID(), title: 'Pick tiles', projectId, dueDate: localToday() }, headers });
    await page.goto('/projects');
    await page.getByRole('tab', { name: 'Kitchen redo' }).tap();
    await expect(page.getByRole('region', { name: 'Project tasks' })).toBeVisible();

    await page.getByRole('tab', { name: 'Calendar 1' }).tap();
    await expect(page.getByRole('region', { name: 'Project tasks' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Pick tiles' }).tap();
    await expect(page.getByRole('region', { name: 'Task details' })).toBeInViewport();
    await page.getByRole('region', { name: 'Task details' }).getByRole('button', { name: 'Close' }).tap();

    await page.getByRole('button', { name: 'Project options' }).tap();
    await page.getByRole('button', { name: 'Shelve' }).tap();
    await expect(page.getByRole('region', { name: 'On the shelf' }).getByText('Kitchen redo')).toBeVisible();
  });
});

test('All projects shows every milestone of the next months on one timeline', async ({ context, page }) => {
  await signIn(context);
  const send = (path: string, data: object) => page.request.post(`/api/v1/${path}`, { data, headers: { origin: 'http://localhost:3000' } });
  const [loft, garden] = [crypto.randomUUID(), crypto.randomUUID()];
  await send('projects', { id: loft, name: 'Loft', color: 'mauve' });
  await send('projects', { id: garden, name: 'Garden', color: 'green' });
  await page.goto('/projects');
  const timeline = page.getByRole('region', { name: 'Milestones ahead' });
  await expect(page.getByRole('region', { name: 'Loft' })).toBeVisible();
  await expect(timeline).toHaveCount(0);
  for (const [projectId, name, months] of [[loft, 'Walls painted', 1], [garden, 'Beds planted', 3], [garden, 'First harvest', 9]] as const) {
    await send('milestones', { id: crypto.randomUUID(), projectId, name, dueDate: addMonths(localToday(), months) });
  }
  await page.reload();
  await expect(timeline.getByRole('group', { name: 'Milestones of Garden' }).getByRole('button', { name: /Milestone Beds planted/ })).toBeVisible();
  await expect(timeline.getByText('1 more is outside these six months.')).toBeVisible();
  await timeline.getByRole('button', { name: /Milestone Walls painted/ }).click();
  await expect(page.getByRole('heading', { name: 'Loft' })).toBeVisible();
  await expect(page.getByRole('form', { name: 'Milestone', exact: true }).getByLabel('Name')).toHaveValue('Walls painted');
});
