import { expect, test } from '@playwright/test';
import type { NoteText, SheetTab } from '@lifeos/shared';
import { signIn } from './db';

// Google is made up here: the API's own tests cover what is sent to it.
test('a project keeps notes in Google Drive, with Docs in the site’s editor and Sheets as a grid', async ({ context, page }) => {
  await signIn(context);
  let connected = false, inDrive = false, version = 1, clash = false, signedOut = false;
  const notes = new Map<string, NoteText>();
  const folders: string[] = [], sheets: string[] = [];
  const cells = [['School', 'Fee'], ['Northfield', '75'], ['Total', '=SUM(B2:B2)']];
  const sheet = (): SheetTab => ({ tabs: ['Fees'], tab: 'Fees', more: false, rows: cells.map((r) => r.map((typed) => ({ typed, shown: typed.startsWith('=') ? cells[1]![1]! : typed }))) });
  await page.route('**/api/v1/projects/*', (r) => { inDrive = r.request().postDataJSON()?.notesIn === 'drive'; return r.fallback(); });
  await page.route('**/api/v1/projects/*/notes**', async (r) => {
    const url = new URL(r.request().url()), method = r.request().method();
    if (!connected) return r.fallback();
    if (url.searchParams.get('place') === 'vault') return r.fulfill({ json: { place: 'vault', drive: true, root: 'My vault', writable: true, folder: null, folders: [], files: [] } });
    if (signedOut) return r.fulfill({ status: 400, json: { error: { code: 'bad_request', message: 'Google Drive is not connected' } } });
    const file = (path: string, kind: string) => ({ path, sizeBytes: 1, modifiedAt: new Date().toISOString(), url: `https://docs.google.com/${kind}` });
    if (!inDrive) { const real = await r.fetch(); return r.fulfill({ json: { ...await real.json(), drive: true } }); }
    return method === 'GET' ? r.fulfill({ json: { place: 'drive', drive: true, root: 'Google Drive', writable: true, folder: 'LifeOS/College list', folders, files: [...[...notes.keys()].map((p) => file(p, 'document')), ...sheets.map((p) => file(p, 'spreadsheets'))] } }) : r.fallback();
  });
  await page.route('**/api/v1/projects/*/notes/folders', (r) => { folders.push(r.request().postDataJSON().path); return r.fulfill({ status: 204 }); });
  await page.route('**/api/v1/projects/*/notes/sheets', (r) => { sheets.push(r.request().postDataJSON().path); return r.fulfill({ status: 204 }); });
  await page.route('**/api/v1/projects/*/notes/file**', (r) => {
    if (r.request().method() === 'GET') return r.fulfill({ json: notes.get(new URL(r.request().url()).searchParams.get('path')!) });
    const { path, body } = r.request().postDataJSON() as NoteText;
    notes.set(path, { path, body, version: String(version++) });
    return r.fulfill({ json: notes.get(path) });
  });
  await page.route('**/api/v1/projects/*/notes/sheet?**', (r) => r.fulfill({ json: sheet() }));
  await page.route('**/api/v1/projects/*/notes/sheet/cell', async (r) => {
    await new Promise((done) => setTimeout(done, 400));
    const { row, column, value } = r.request().postDataJSON();
    if (clash) { cells[row]![column] = '90'; return r.fulfill({ status: 409, json: { error: { code: 'conflict', message: 'That cell now says “90”. Look at it first, then change it again' } } }); }
    cells[row]![column] = value;
    return r.fulfill({ json: sheet() });
  });

  await page.request.post('/api/v1/projects', { data: { id: crypto.randomUUID(), name: 'College list', color: 'blue' }, headers: { origin: 'http://localhost:3000' } });
  const open = async () => { await page.goto('/projects'); await page.getByRole('tab', { name: /College list/ }).click(); };
  const addNotes = () => page.getByRole('group', { name: 'Add to this page' }).getByRole('button', { name: 'Notes' }).click();
  await open();
  await addNotes();
  await expect(page.getByRole('link', { name: 'connect Google Drive' })).toBeVisible();
  connected = true;
  await open();
  await addNotes();
  await page.getByRole('button', { name: 'Use Google Drive' }).click();

  await page.getByRole('button', { name: 'New folder' }).click();
  await page.getByLabel('Folder name').fill('Résumé');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('treeitem', { name: 'Résumé', selected: true })).toBeVisible();
  await page.getByRole('button', { name: 'New note', exact: true }).click();
  await page.getByLabel('Note name').fill('Draft 1');
  await page.keyboard.press('Enter');
  const article = page.getByRole('article', { name: 'Note' });
  await page.getByRole('textbox', { name: 'Draft 1' }).click();
  await page.keyboard.type('Built a game with two friends');
  await expect(article.getByRole('status')).toHaveText('Saved');
  await expect.poll(() => notes.get('Résumé/Draft 1.md')?.body.trim()).toBe('Built a game with two friends');
  await expect(article.getByRole('link', { name: 'Open in Google Docs' })).toHaveAttribute('href', 'https://docs.google.com/document');

  await page.getByRole('button', { name: 'Back to College list' }).click();
  await page.getByRole('button', { name: 'New Sheet' }).click();
  await page.getByLabel('Sheet name').fill('Fees');
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('B3')).toHaveValue('75');
  await page.getByLabel('B2').click();
  await page.keyboard.type('80');
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('B3')).toBeFocused();
  await expect(page.getByLabel('B3')).toHaveValue('=SUM(B2:B2)');
  // The save above ends while another cell is being typed in, and changes that cell's result.
  await page.keyboard.type('half');
  await expect(article.getByRole('status')).toHaveText('Saved');
  await expect(page.getByLabel('B3')).toBeFocused();
  await expect(page.getByLabel('B3')).toHaveValue('half');
  await page.keyboard.press('Escape');
  await expect(page.getByLabel('B3')).toHaveValue('80');
  clash = true;
  await page.getByLabel('B2').click();
  await page.keyboard.type('85');
  await page.keyboard.press('Enter');
  await expect(article.getByRole('alert')).toContainText('“85” was not saved');
  await page.keyboard.press('Escape');
  await expect(page.getByLabel('B2')).toHaveValue('90');

  await page.getByRole('button', { name: 'Back to College list' }).click();
  await page.getByRole('button', { name: /^In Google Drive \/ LifeOS/ }).click();
  await expect(page.getByText('Notes already in Google Drive stay there.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Using Google Drive' })).toBeDisabled();

  // Without Google Drive there is still a way back to the vault.
  signedOut = true;
  await open();
  await expect(page.getByRole('alert').filter({ hasText: 'Google Drive is not connected' })).toBeVisible();
  await page.getByRole('button', { name: 'Change where notes live' }).click();
  await expect(page.getByRole('button', { name: 'Use the Obsidian vault' })).toBeEnabled();
});
