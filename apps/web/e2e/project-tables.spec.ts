import { expect, test } from '@playwright/test';
import { mkdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { signIn } from './db';

const VAULT = join(tmpdir(), 'lifeos-e2e-vault');
test.beforeEach(async () => { await rm(VAULT, { recursive: true, force: true }); await mkdir(VAULT, { recursive: true }); });
test.afterAll(() => rm(VAULT, { recursive: true, force: true }));

test('job applications are tracked in a table that is also a board', async ({ context, page }) => {
  await signIn(context);
  const project = crypto.randomUUID();
  const headers = { origin: 'http://localhost:3000' };
  await page.request.post('/api/v1/projects', { data: { id: project, name: 'Job hunt', color: 'blue' }, headers });
  await page.request.patch(`/api/v1/projects/${project}`, { data: { notesFolder: 'Projects/Job hunt' }, headers });
  const open = async () => { await page.goto('/projects'); await page.getByRole('tab', { name: /Job hunt/ }).click(); };
  await open();
  await page.getByRole('group', { name: 'Add to this page' }).getByRole('button', { name: 'Table' }).click();
  await page.getByRole('button', { name: 'Job applications' }).click();
  await expect(page.getByRole('region', { name: 'Project tasks' })).toHaveCount(0); // nothing in it, and the table is what this project is for

  for (const company of ['Acme', 'Birch']) {
    await page.getByLabel('New company').fill(company);
    await page.keyboard.press('Enter');
    await expect(page.getByLabel(`Company of ${company}`)).toHaveValue(company);
  }
  await page.getByLabel('Role of Acme').fill('Engineer');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Status of Acme: none' }).click();
  await page.getByRole('menuitemradio', { name: 'Interview' }).click();
  await expect(page.getByRole('button', { name: 'Status of Acme: Interview' })).toBeFocused();
  const now = new Date();
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  await page.getByLabel('Next step of Acme').fill(date);
  await page.getByLabel('Job post of Acme').fill('not a link');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status').filter({ hasText: 'doesn’t fit in Job post' })).toHaveCount(1);
  await page.getByLabel('Job post of Acme').fill('acme.com/jobs');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('link', { name: 'Open Job post of Acme' })).toHaveAttribute('href', 'https://acme.com/jobs');

  // Sort and find.
  const companies = page.getByLabel(/^Company of/);
  await page.getByRole('button', { name: 'Company', exact: true }).click();
  await page.getByRole('button', { name: 'Company', exact: true }).click();
  await expect(companies.first()).toHaveValue('Birch');
  await page.getByLabel('Find in Job applications').fill('engineer');
  await expect(companies).toHaveCount(1);
  await page.getByLabel('Find in Job applications').fill('');

  // Columns are the owner's to change.
  await page.getByRole('button', { name: 'Edit column Contact' }).click();
  const card = page.getByRole('region', { name: 'Column Contact' });
  await card.getByLabel('Name').fill('Recruiter');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Recruiter', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Edit column Salary' }).click();
  await page.getByRole('button', { name: /Delete column/ }).click();
  await expect(page.getByRole('button', { name: 'Salary', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).last().click();
  await expect(page.getByRole('button', { name: 'Salary', exact: true })).toBeVisible();
  // A type that would clear values asks first.
  await page.getByRole('button', { name: 'Edit column Role' }).click();
  await page.getByRole('region', { name: 'Column Role' }).getByRole('group', { name: 'Type' }).getByRole('button', { name: 'Number' }).click();
  await expect(page.getByText('1 value doesn’t fit in Number')).toBeVisible();
  await page.getByRole('button', { name: 'Keep as Text' }).click();

  // The same rows as a board: dragging a card changes its status.
  await page.getByRole('button', { name: 'Board', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Interview' }).getByText('Engineer')).toBeVisible();
  await page.getByRole('region', { name: 'Applied' }).scrollIntoViewIfNeeded();
  const from = (await page.getByRole('button', { name: 'Birch', exact: true }).boundingBox())!;
  const to = (await page.getByRole('region', { name: 'Applied' }).boundingBox())!;
  await page.mouse.move(from.x + 10, from.y + 5);
  await page.mouse.down();
  await page.mouse.move(to.x + 60, to.y + 60, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByRole('region', { name: 'Applied' }).getByRole('button', { name: 'Birch', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'New card in Saved' }).click();
  await page.getByLabel('Card name').fill('Cedar');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: 'Saved' }).getByRole('button', { name: 'Cedar', exact: true })).toBeVisible();

  // A row's note is a file in the project's notes.
  await page.getByRole('button', { name: 'Acme', exact: true }).click();
  await page.getByRole('button', { name: 'Add a note' }).click();
  await page.getByRole('textbox', { name: 'Acme' }).click();
  await page.keyboard.type('Ask about the team');
  await expect.poll(() => readFile(join(VAULT, 'Projects/Job hunt/Job applications/Acme.md'), 'utf8').catch(() => '')).toBe('Ask about the team');

  // Its dates are on the calendar, and lead back to the row.
  await open();
  await expect(page.getByRole('region', { name: 'Applied' }).getByRole('button', { name: 'Birch', exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Acme · Next step/ }).click();
  await expect(page.getByRole('region', { name: 'Row details' }).getByLabel('Role')).toHaveValue('Engineer');
});

test('a table keeps its own views, and a Notion export becomes a table', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/tables');
  const csv = 'Company,Status,Tags,Next step,Salary\nAcme,Applied,"Remote, Games","January 8, 2027","$90,000"\nBirch,Applied,Remote,"January 12, 2027","$80,000"\nCedar,Offer,"Games, Office",,"$100,000"\nDune,Offer,Office,,\n';
  await page.getByLabel('From Notion or a CSV file').setInputFiles({ name: `Job hunt ${'0a'.repeat(16)}.csv`, mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await expect(page.getByRole('heading', { name: 'Job hunt' })).toBeVisible();
  await expect(page.getByLabel('Salary of Acme')).toHaveValue('$90,000');
  const companies = page.getByLabel(/^Company of/);
  const view = page.getByRole('group', { name: 'This view' });

  // A view of its own, with a filter, groups, a total and a hidden column.
  await page.getByRole('button', { name: 'View', exact: true }).click();
  await page.getByLabel('View name').fill('Remote or games');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await view.getByRole('button', { name: 'Filter' }).click();
  await page.getByRole('group', { name: 'Filter by' }).getByRole('button', { name: 'Tags' }).click();
  const tags = page.getByRole('group', { name: 'Tags is' });
  await tags.getByRole('button', { name: 'Remote' }).click();
  await tags.getByRole('button', { name: 'Games' }).click();
  await expect(companies).toHaveCount(3);
  await view.getByRole('button', { name: 'Group' }).click();
  await page.getByRole('group', { name: 'Group by' }).getByRole('button', { name: 'Status' }).click();
  await expect(page.getByRole('rowgroup', { name: 'Offer' }).getByLabel(/^Company of/)).toHaveCount(1);
  await view.getByRole('button', { name: 'Columns' }).click();
  await page.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Next step' }).click();
  await page.getByRole('button', { name: 'Total of Salary: Total' }).click();
  await page.getByRole('menuitemradio', { name: 'Average' }).click();
  await expect(page.getByRole('button', { name: 'Total of Salary: Average $90,000' })).toBeVisible();
  await page.goto('/tables');
  await page.getByRole('button', { name: /Job hunt/ }).click();
  await expect(page.getByRole('button', { name: 'Remote or games' })).toHaveAttribute('aria-pressed', 'true');
  await expect(companies).toHaveCount(3);
  await expect(page.getByRole('button', { name: 'Next step', exact: true })).toHaveCount(0);

  // Several tags at once, a new one, and a file.
  await page.getByRole('button', { name: 'Tags of Birch: Remote' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Games' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Office' }).click();
  await page.getByLabel('New tag').fill('Part-time');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Tags of Birch: Remote, Games, Office, Part-time' })).toBeVisible();
  await page.getByRole('button', { name: 'Add a column' }).click();
  await page.getByRole('group', { name: 'Type' }).getByRole('button', { name: 'Files' }).click();
  await page.getByLabel('Add files to New column of Acme').setInputFiles({ name: 'offer.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
  await expect(page.getByRole('link', { name: 'offer.txt' })).toBeVisible();

  // The first view is untouched, and the calendar moves a row to another day.
  await page.getByRole('button', { name: 'Table', exact: true }).click();
  await expect(companies).toHaveCount(4);
  await page.getByRole('button', { name: 'Calendar', exact: true }).click();
  const day = (name: string) => page.locator(`.tcal-day[data-date="${name}"]`);
  for (let i = 0; i < 24 && !(await day('2027-01-08').count()); i++) await page.getByRole('button', { name: new Date() < new Date('2027-01-01') ? 'Later month' : 'Earlier month' }).click();
  const from = (await day('2027-01-08').getByRole('button', { name: 'Acme' }).boundingBox())!;
  const to = (await day('2027-01-13').boundingBox())!;
  await page.mouse.move(from.x + 10, from.y + 5);
  await page.mouse.down();
  await page.mouse.move(to.x + 30, to.y + 50, { steps: 8 });
  await page.mouse.up();
  await expect(day('2027-01-13').getByRole('button', { name: 'Acme' })).toBeVisible();
  await page.goto('/tables');
  await page.getByRole('button', { name: /Job hunt/ }).click();
  await page.getByRole('button', { name: 'Table', exact: true }).click();
  await expect(page.getByLabel('Next step of Acme')).toHaveValue('2027-01-13');
});
