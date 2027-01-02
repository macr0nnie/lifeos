import { expect, test } from '@playwright/test';
import { signIn } from './db';

test('the Notes folder view keeps original paths, protects unrelated notes, and remembers each source independently', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/notes');
  const origin = new URL(page.url()).origin;
  for (const path of ['Everyday', 'Everyday-old', 'Second Brain']) {
    expect((await page.request.post('/api/v1/vault/notes/folders', { data:{path}, headers:{origin} })).ok()).toBe(true);
  }
  for (const [path, body] of [['Everyday/Coffee.md','Morning topic'],['Everyday-old/Old.md','Morning topic'],['Second Brain/Archive.md','Morning topic']]) {
    expect((await page.request.put('/api/v1/vault/notes/file', { data:{path, body,version:null}, headers:{origin} })).ok()).toBe(true);
  }
  await page.reload();
  const focus=page.getByLabel('Show notes from');
  await focus.selectOption('Everyday');
  await expect(page.getByRole('treeitem',{name:'Coffee'})).toBeVisible();
  await expect(page.getByRole('treeitem',{name:'Everyday-old'})).toHaveCount(0);
  await expect(page.getByRole('treeitem',{name:'Second Brain'})).toHaveCount(0);
  await expect(page.getByLabel('Goes in')).toHaveValue('Everyday');

  await page.getByLabel('Search notes').fill('Morning topic');
  await expect(page.getByRole('group',{name:'Notes found'}).getByRole('button',{name:/Coffee/})).toBeVisible();
  await expect(page.getByRole('group',{name:'Notes found'}).getByRole('button',{name:/Old|Archive/})).toHaveCount(0);
  await page.getByLabel('Search notes').clear();
  await page.getByRole('button',{name:'New note',exact:true}).click();
  await page.getByLabel('Note name').fill('Daily plan');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await page.request.get('/api/v1/vault/notes/file?path=Everyday%2FDaily%20plan.md')).status()).toBe(200);
  expect((await page.request.get('/api/v1/vault/notes/file?path=Second%20Brain%2FArchive.md').then(r=>r.json())).body).toBe('Morning topic');

  // Only the already-authorized Drive tree is mocked; no actual Google login or files.
  const file = (path:string)=>({path,sizeBytes:1,modifiedAt:new Date().toISOString(),url:'https://docs.google.com/document/1'});
  await page.route('**/api/v1/drive/notes',r=>r.fulfill({json:{place:'drive',drive:true,root:'Google Drive',writable:true,folder:'LifeOS',url:'https://drive.google.com/drive/folders/1',folders:['Journal','Projects'],files:[file('Journal/Week.md'),file('Projects/Private.md')]}}));
  await page.route('**/api/v1/drive/notes/starts',r=>r.fulfill({json:[]}));
  await page.getByRole('button',{name:'Google Drive',exact:true}).click();
  await focus.selectOption('Journal');
  await expect(page.getByRole('treeitem',{name:'Week'})).toBeVisible();
  await expect(page.getByRole('treeitem',{name:'Projects'})).toHaveCount(0);
  await page.getByRole('button',{name:'Obsidian',exact:true}).click();
  await expect(focus).toHaveValue('Everyday');
  await page.getByRole('button',{name:'Google Drive',exact:true}).click();
  await expect(focus).toHaveValue('Journal');
  await page.reload();
  await expect(focus).toHaveValue('Journal');
  await focus.selectOption('');
  await expect(page.getByRole('treeitem',{name:'Projects'})).toBeVisible();
});
