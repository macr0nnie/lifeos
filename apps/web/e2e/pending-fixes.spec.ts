import { expect, test } from '@playwright/test';
import { localToday } from '@lifeos/shared';
import { signIn } from './db';

test('wishlist preserves entries typed while product metadata is loading and saves the preview picture', async ({ context, page }) => {
  await signIn(context);
  await page.route('**/api/v1/wish/preview', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1200));
    await route.fulfill({ json: { status:'ok', title:'Store name', priceCents:5999, currency:'USD', imageUrl:'https://cdn.test/wish.png' } });
  });
  await page.route('https://cdn.test/wish.png', (route) => route.fulfill({ status:200, contentType:'image/png', body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aP6gAAAAASUVORK5CYII=', 'base64') }));
  await page.goto('/money');
  await page.getByRole('button', { name: 'New wish' }).click();
  await page.getByLabel('Store link').fill('https://example.com/wish');
  await page.getByLabel('Wish list item').fill('My title');
  await page.getByLabel('Price', { exact:true }).fill('42');
  await expect(page.getByText('Store price found; your entered price was kept.')).toBeVisible();
  await expect(page.getByLabel('Wish list item')).toHaveValue('My title');
  await expect(page.getByLabel('Price', { exact:true })).toHaveValue('42');
  await page.getByLabel(/Check daily/).uncheck();
  await page.getByRole('region', {name:'Wish list'}).getByRole('button', {name:'Add',exact:true}).click();
  await expect.poll(async () => (await page.request.get('/api/v1/money?today='+localToday()).then(r=>r.json())).wish).toContainEqual(expect.objectContaining({title:'My title',priceCents:4200,imageUrl:'https://cdn.test/wish.png'}));
});

test('calendar previews an import and cancelling never creates or replaces data', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/calendar');
  await page.getByRole('button', { name: 'Calendars' }).click();
  const panel=page.getByRole('region',{name:'Calendar details',exact:true});
  await panel.locator('input[type=file]').setInputFiles({name:'review.ics',mimeType:'text/calendar',buffer:Buffer.from('BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:one\r\nDTSTART;VALUE=DATE:'+localToday().replace(/-/g,'')+'\r\nSUMMARY:Review event\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n')});
  const preview=page.getByRole('region',{name:'Calendar import preview'});
  await expect(preview).toContainText('1 readable event(s)');
  await preview.getByRole('button',{name:'Cancel',exact:true}).click();
  expect((await page.request.get('/api/v1/calendar/files').then(r=>r.json())).files).toEqual([]);
  await panel.locator('input[type=file]').setInputFiles({name:'review.ics',mimeType:'text/calendar',buffer:Buffer.from('BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:one\r\nDTSTART;VALUE=DATE:'+localToday().replace(/-/g,'')+'\r\nSUMMARY:Review event\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n')});
  await preview.getByRole('button',{name:'Import 1 event(s)'}).click();
  await expect(page.getByRole('status')).toHaveText('Imported 1 events from review.ics');
  expect((await page.request.get('/api/v1/calendar/files').then(r=>r.json())).files).toEqual([{file:'review.ics',count:1}]);
});

test('money import refuses an unclosed quoted CSV before preview or save', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/money');
  await page.getByRole('link', {name:'Import CSV'}).click();
  const panel=page.getByRole('region',{name:'Import from your bank'});
  await panel.locator('input[type=file]').setInputFiles({name:'card.csv',mimeType:'text/csv',buffer:Buffer.from('Date,Description,Amount\n'+localToday()+',"Broken,25.00')});
  await expect(panel.getByText('The file has an unclosed quoted field.',{exact:false})).toBeVisible();
  expect((await page.request.get('/api/v1/money?today='+localToday()).then(r=>r.json())).transactions).toEqual([]);
});
