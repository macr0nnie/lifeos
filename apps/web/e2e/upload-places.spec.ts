import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { signIn } from './db';

// Google is made up here: the API's own tests cover what is sent to it.
test('files upload together to the chosen place, and a Sheet can be read', async ({ context, page }) => {
  await signIn(context);
  let connected = false, running = 0, most = 0, projectId = '';
  await page.route('**/api/v1/connections', (r) => r.fulfill({ json: { isOwner: true, keySet: true, connections: connected ? [{ provider: 'drive', status: 'connected' }] : [] } }));
  await page.route('**/api/v1/project-links/*/sheet', (r) => r.fulfill({ json: { rows: [['Item', 'Cost', 'Bought'], ['Lantern', '$40', 'yes'], ['Moss rug', '$85', 'no'], ['Oak shelf', '$120', 'no']], more: false } }));
  await page.route('**/api/v1/projects/*/drive-files?**', async (r) => {
    most = Math.max(most, ++running);
    await new Promise((done) => setTimeout(done, 300));
    running--;
    const name = /filename="([^"]+)"/.exec(r.request().postDataBuffer()!.toString('latin1'))![1]!;
    projectId = r.request().url().split('/projects/')[1]!.split('/')[0]!;
    if (name === 'huge.zip') return r.fulfill({ status: 502, json: { error: { code: 'upstream', message: 'Google Drive answered 503' } } });
    const kind = r.request().url().includes('as=sheet') ? 'sheet' : 'drive';
    return r.fulfill({ status: 201, json: { id: randomUUID(), projectId, kind, url: 'https://docs.google.com/x', title: kind === 'sheet' ? name.replace(/\.\w+$/, '') : name, info: { fileId: 'x', sizeBytes: 48_000 }, checkedAt: null } });
  });

  const openFiles = async () => {
    await page.goto('/projects');
    await page.getByRole('tab', { name: /Cosy Cave uploads/ }).click();
    await page.getByRole('button', { name: 'Add links and files' }).click();
  };
  await page.goto('/projects');
  await page.getByRole('button', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Cosy Cave uploads');
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByRole('heading', { name: 'Cosy Cave uploads' })).toBeVisible();
  await openFiles();
  const files = page.getByRole('region', { name: 'Files' });
  await expect(files.getByRole('link', { name: 'Connect Google Drive' })).toBeVisible();
  await expect(files.getByRole('button', { name: 'Google Drive', exact: true })).toBeDisabled();

  connected = true;
  await openFiles();
  const input = files.locator('input[type=file]');
  const text = (name: string) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(`About ${name}`) });
  await files.getByRole('group', { name: 'Send new files to' }).getByRole('button', { name: 'LifeOS and Google Drive', exact: true }).click();
  await input.setInputFiles(['Story.md', 'Level ideas.md', 'Credits.txt'].map(text));
  await expect(files.getByText('6 of 6 uploaded')).toBeVisible();
  expect(most).toBeGreaterThan(1);
  await expect(files.getByRole('button', { name: /^Preview/ })).toHaveCount(3);
  const drive = page.getByRole('region', { name: 'Google Drive', exact: true });
  await expect(drive.getByText('Level ideas.md')).toBeVisible();

  await files.getByRole('group', { name: 'Send new files to' }).getByRole('button', { name: 'Google Sheets', exact: true }).click();
  await input.setInputFiles(text('Room budget.csv'));
  await expect(files.getByText('1 of 1 uploaded')).toBeVisible();
  await files.getByRole('group', { name: 'Send new files to' }).getByRole('button', { name: 'Google Drive', exact: true }).click();
  await input.setInputFiles(['Trailer.zip', 'huge.zip'].map(text));
  await expect(files.getByRole('alert')).toHaveText('huge.zip did not reach Google Drive. Google Drive answered 503');
  await expect(files.getByText('1 of 2 uploaded')).toBeVisible();
  await drive.getByRole('button', { name: 'Show Room budget' }).click();
  await expect(drive.getByRole('cell', { name: 'Moss rug' })).toBeVisible();
  await page.goto(`/projects?open=${projectId}&tab=files`); // where Google's picker returns to
  await expect(files).toBeVisible();
});
