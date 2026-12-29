import { expect, test, type Page } from '@playwright/test';
import { addMonths, localToday } from '@lifeos/shared';
import { signIn } from './db';

const left = (page: Page) => page.locator('.hero-num');
const stat = (page: Page, name: string) => page.locator(`[data-stat="${name}"] .roll`);

async function newEnvelope(page: Page, name: string, limit: string) {
  await page.getByRole('button', { name: 'New envelope' }).click();
  await page.getByLabel('Envelope name').fill(name);
  await page.getByLabel('Monthly limit').fill(limit);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: `Edit ${name}` })).toBeVisible();
}

test('envelopes, quick add with word rules, CSV import, goals and wish list', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/money');
  await page.getByRole('button', { name: 'Groceries', exact: true }).click(); // an idea, so only the limit is left to type
  await page.getByLabel('Monthly limit').fill('300');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'New envelope' }).click();
  await page.getByLabel('Envelope name').fill('Fun');
  await page.getByLabel('Monthly limit').fill('110');
  await page.getByRole('button', { name: '$10 more' }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(left(page)).toHaveText('$420');

  await page.getByLabel('Add spending').fill('12.50 tesco');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toHaveText('$12.50 at Tesco');
  await page.getByRole('group', { name: 'Envelope for Tesco' }).getByRole('button', { name: 'Groceries' }).click();
  await expect(page.getByRole('status')).toHaveText('New rule: “tesco” goes in Groceries');
  await page.getByLabel('Add spending').fill('tesco 8');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toHaveText('$8 at Tesco · Groceries');

  const month = localToday().slice(0, 7);
  await page.getByRole('link', { name: 'Import CSV' }).click();
  const csv = `Date,Description,Amount\n${month}-01,STEAM GAMES,-19.99\n${month}-01,PAYMENT THANK YOU,300.00\n${month}-02,TESCO EXPRESS,-5.00\n`;
  await page.locator('input[type=file]').setInputFiles({ name: 'card.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  const panel = page.getByRole('region', { name: 'Import from your bank' });
  await expect(panel.getByText('Date, Description, Amount')).toBeVisible();
  await panel.getByRole('button', { name: 'Credit card' }).click();
  await panel.getByRole('button', { name: 'Add 2 transactions' }).click();
  await expect(page.getByRole('status')).toHaveText('Added 2 transactions from card.csv');
  await expect(page.getByRole('button', { name: 'Edit TESCO EXPRESS' })).toBeVisible();
  await page.locator('input[type=file]').setInputFiles({ name: 'card.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await expect(panel.getByRole('button', { name: 'Add 0 transactions' })).toBeDisabled();
  await panel.getByRole('button', { name: 'Cancel' }).click();

  await page.getByRole('button', { name: 'New goal' }).click();
  await page.getByLabel('Saving for').fill('Desk chair');
  await page.getByLabel('Goal amount').fill('250');
  await page.getByRole('button', { name: 'Add goal' }).click();
  await page.getByRole('group', { name: 'Desk chair' }).getByRole('button', { name: '+ $20' }).click();
  await expect(page.getByRole('group', { name: 'Desk chair' })).toContainText('$20 / $250');

  await page.getByLabel('Wish list item').fill('Drawing tablet');
  await page.getByLabel('Store link').fill('https://example.com/tablet');
  await page.getByLabel('Price', { exact: true }).fill('159');
  await page.getByLabel('Target price').fill('160');
  // Exercise the manual tracking toggle even when a preview queued daily checks.
  const addWish = page.getByRole('region', { name: 'Wish list' }).getByRole('button', { name: 'Add' });
  await expect(addWish).toBeEnabled({ timeout: 25000 });
  await page.getByLabel(/Check daily/).uncheck();
  await addWish.click();
  await expect(page.getByText('Target reached')).toBeVisible();
  // The daily check reads the real page; offline or online, it reports what happened instead of guessing a price.
  await page.getByLabel('Check the price of Drawing tablet daily').check();
  await expect(page.getByRole('status')).toHaveText(/^Drawing tablet: .*(again later|Checking daily)\.$/, { timeout: 30_000 });
  await expect(page.getByText(/price check: /)).toBeVisible();
  await page.getByRole('button', { name: 'Bought' }).click();
  await expect(page.getByText('1 bought or dropped')).toBeVisible();

  await page.getByLabel('Sale name').fill('Winter sale');
  await page.getByLabel('Sale starts').fill('2027-01-02');
  await page.getByRole('button', { name: 'Add sale' }).click();
  await expect(page.getByText('2027-01-02')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Delete sale Black Friday' })).toBeVisible();

  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Budget' }).getByText('left of $420')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Wish list' }).getByText('Drawing tablet: $159 is at or under your target of $160.')).toBeVisible();
});

test('wishlist: pasted product metadata is staged, then saved with its real currency and image', async ({ context, page }) => {
  await signIn(context);
  const link = 'https://shop.test/camera';
  const image = 'https://images.shop.test/camera.png';
  await page.route('**/api/v1/wish/preview', route => route.fulfill({json:{status:'ok',title:'Compact camera',priceCents:24995,currency:'CAD',imageUrl:image,availability:'In Stock'}}));
  await page.route(image, route => route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="purple"/></svg>'}));
  await page.goto('/money');
  const wish = page.getByRole('region', { name:'Wish list' });
  const form = wish.locator('.wish-form');
  await form.getByLabel('Store link').fill(link);
  await expect(form.getByLabel('Wish list item')).toHaveValue('Compact camera');
  await expect(form.getByLabel('Price', {exact:true})).toHaveValue('249.95');
  await expect(form.getByLabel('Currency')).toHaveValue('CAD');
  await expect(form.locator('img')).toHaveAttribute('src',image);
  await expect(wish.locator('article')).toHaveCount(0);
  const saved = page.waitForResponse(r => new URL(r.url()).pathname === '/api/v1/wish' && r.request().method() === 'POST');
  await form.getByRole('button',{name:'Add',exact:true}).click();
  expect((await saved).status()).toBe(201);
  const card = wish.locator('article').filter({hasText:'Compact camera'});
  await expect(card).toContainText('CA$249.95');
  await page.reload();
  await expect(card).toContainText('CA$249.95');
  await expect(card.locator('img')).toHaveAttribute('src',image);
  const money = await page.request.get('/api/v1/money?today='+localToday());
  expect((await money.json()).wish).toMatchObject([{title:'Compact camera',url:link,priceCents:24995,currency:'CAD',imageUrl:image}]);
});

test('wishlist: late previews never replace another link or manual edits', async ({ context,page }) => {
  await signIn(context);
  let release!: () => void;
  const held = new Promise<void>(resolve => { release=resolve; });
  let oldSeen!: () => void;
  const seen = new Promise<void>(resolve => { oldSeen=resolve; });
  let oldDone!: () => void;
  const done = new Promise<void>(resolve => { oldDone=resolve; });
  await page.route('**/api/v1/wish/preview', async route => {
    const {url}=route.request().postDataJSON();
    if(url.endsWith('/old')) {
      oldSeen();
      await held;
      await route.fulfill({json:{status:'ok', title:'Old camera',priceCents:10000,currency:'CAD',imageUrl:'https://images.shop.test/old.png'}});
      oldDone();
    } else {
      await route.fulfill({json:{status:'ok', title:'New camera',priceCents:25000,currency:'USD',imageUrl:'https://images.shop.test/new.png'}});
    }
  });
  await page.route('https://images.shop.test/**', route => route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"/>'}));
  await page.goto('/money');
  const form = page.getByRole('region',{name:'Wish list'}).locator('.wish-form');
  await form.getByLabel('Store link').fill('https://shop.test/old');
  await seen;
  await form.getByLabel('Store link').fill('https://shop.test/new');
  await form.getByLabel('Wish list item').fill('My camera');
  await form.getByLabel('Price',{exact:true}).fill('199.50');
  await expect(form.locator('img')).toHaveAttribute('src','https://images.shop.test/new.png');
  release();
  await done;
  await expect(form.getByLabel('Wish list item')).toHaveValue('My camera');
  await expect(form.getByLabel('Price',{exact:true})).toHaveValue('199.50');
  await expect(form.getByLabel('Currency')).toHaveValue('USD');
  await expect(form.locator('img')).toHaveAttribute('src','https://images.shop.test/new.png');
  await form.getByRole('button',{name:'Add',exact:true}).click();
  await expect(page.getByRole('region',{name:'Wish list'}).locator('article')).toContainText('My camera');
});

test('wishlist: blocked links stay unknown, invalid amounts keep the unsaved form', async ({ context,page }) => {
  await signIn(context);
  let previews=0;
  await page.route('**/api/v1/wish/preview', route => {
    previews++;
    return route.fulfill({json: route.request().postDataJSON().url.endsWith('/previous') ? {status:'ok',title:'Previous product',priceCents:1999,currency:'USD'} : {status:'http_403'}});
  });
  await page.goto('/money');
  const wish = page.getByRole('region',{name:'Wish list'});
  const form = wish.locator('.wish-form');
  await form.getByLabel('Store link').fill('https://shop.test/previous');
  await expect(form.getByLabel('Price',{exact:true})).toHaveValue('19.99');
  await form.getByLabel('Store link').fill('https://shop.test/blocked-camera');
  await expect(form.getByText(/The store refused the request/)).toBeVisible();
  await expect(form.getByLabel('Wish list item')).toHaveValue('blocked camera');
  await expect(form.getByLabel('Price',{exact:true})).toHaveValue('');
  await expect(form.getByLabel(/Check daily/)).not.toBeChecked();
  await form.getByLabel('Price',{exact:true}).fill('abc');
  await form.getByRole('button',{name:'Add',exact:true}).click();
  await expect(form.getByRole('alert')).toContainText('Price: enter a valid amount');
  await expect(form.getByLabel('Price',{exact:true})).toHaveValue('abc');
  await expect(wish.locator('article')).toHaveCount(0);
  await form.getByLabel('Price',{exact:true}).fill('');
  await form.getByLabel('Target price').fill('12.345');
  await form.getByRole('button',{name:'Add',exact:true}).click();
  await expect(form.getByRole('alert')).toContainText('Target price: enter a valid amount');
  await expect(form.getByLabel('Target price')).toHaveValue('12.345');
  await form.getByLabel('Target price').fill('');
  await form.getByRole('button',{name:'Add',exact:true}).click();
  await expect(wish.locator('article')).toContainText('Price unknown');
  await form.getByLabel('Store link').fill('https://www.amazon.com/dp/B012345678');
  await expect(form.getByText(/saved as a bookmark. No price was fetched/)).toBeVisible();
  await expect(form.getByLabel('Price',{exact:true})).toHaveValue('');
  expect(previews).toBe(2);
});

test('each month has its own budget, income and savings', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/money');
  await newEnvelope(page, 'Groceries', '300');
  await page.getByLabel('Add spending').fill('+1,500 paycheck');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toHaveText('$1,500 in from Paycheck');
  await expect(stat(page, 'Income')).toHaveText('$1,500');

  await page.getByRole('button', { name: 'New goal' }).click();
  await page.getByLabel('Saving for').fill('Trip');
  await page.getByLabel('Goal amount').fill('1000');
  await page.getByLabel('Already saved').fill('100');
  await page.getByRole('button', { name: 'Add goal' }).click();
  const trip = page.getByRole('group', { name: 'Trip' });
  await page.getByLabel('Other amount for Trip').fill('150');
  await page.keyboard.press('Enter');
  await expect(trip).toContainText('$250 / $1,000');
  await trip.getByRole('button', { name: '+ $50' }).click();
  await expect(trip).toContainText('$300 / $1,000');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(trip).toContainText('$250 / $1,000');
  await expect(stat(page, 'Saved')).toHaveText('$150');
  await expect(stat(page, 'Left over')).toHaveText('$1,350');

  // Next month starts from this month's limit, then gets its own; the paycheck is one tap away.
  await page.getByRole('button', { name: 'Later month' }).click();
  await expect(stat(page, 'Income')).toHaveText('$0');
  await expect(stat(page, 'Saved')).toHaveText('$0');
  await expect(left(page)).toHaveText('$300');
  await page.getByRole('button', { name: 'Edit Groceries' }).click();
  await page.getByLabel('Monthly limit').fill('250');
  await page.keyboard.press('Enter');
  await expect(left(page)).toHaveText('$250');
  await expect(page.getByLabel('Date', { exact: true })).toHaveValue(addMonths(`${localToday().slice(0, 7)}-01`, 1));
  await page.getByRole('tab', { name: 'Income' }).click();
  await page.getByRole('group', { name: 'Add again' }).getByRole('button', { name: 'Paycheck' }).click();
  await expect(stat(page, 'Income')).toHaveText('$1,500');

  await page.getByRole('button', { name: 'Back to this month' }).click();
  await expect(left(page)).toHaveText('$300');
  await page.getByRole('button', { name: 'Earlier month' }).click();
  await expect(stat(page, 'Income')).toHaveText('$0');
  await expect(page.getByRole('button', { name: 'Edit Groceries' })).toBeHidden(); // no limit back then

  // A delete still waiting for its undo goes through when the month changes.
  await page.getByRole('button', { name: 'Back to this month' }).click();
  await page.getByRole('button', { name: 'Delete Paycheck $1,500' }).click();
  await page.getByRole('button', { name: 'Later month' }).click();
  await expect(left(page)).toHaveText('$250');
  await page.getByRole('button', { name: 'Back to this month' }).click();
  await expect(left(page)).toHaveText('$300');
  await expect(stat(page, 'Income')).toHaveText('$0');
});

test('sort with number keys, drag onto an envelope, edit in place and undo an add', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/money');
  await newEnvelope(page, 'Groceries', '300');
  await newEnvelope(page, 'Fun', '100');
  const add = async (text: string) => { await page.getByLabel('Add spending').fill(text); await page.keyboard.press('Enter'); await expect(page.getByLabel('Add spending')).toHaveValue(''); };
  await add('12 aldi north');
  await add('9 aldi south');
  await add('20 cinema');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(stat(page, 'Spent')).toHaveText('$21');

  // One key files this one and everything else from the same payee.
  await page.getByRole('heading', { name: 'Money' }).click();
  await page.keyboard.press('1');
  await expect(page.getByRole('status')).toHaveText('New rule: “aldi” goes in Groceries · 1 more sorted');
  await expect(page.getByRole('region', { name: 'Where does this go?' })).toBeHidden();

  const row = page.locator('.tx', { hasText: 'Aldi north' });
  const tile = page.locator('.env-row', { hasText: 'Fun' });
  await row.scrollIntoViewIfNeeded();
  const [from, to] = [(await row.boundingBox())!, (await tile.boundingBox())!];
  await page.mouse.move(from.x + 40, from.y + 20);
  await page.mouse.down();
  await page.mouse.move(to.x + 60, to.y + 60, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByRole('status')).toHaveText('Aldi north moved to Fun');

  await page.getByRole('button', { name: 'Edit Aldi north' }).click();
  await page.getByLabel('Payee').fill('Arcade');
  await page.getByLabel('Amount', { exact: true }).fill('15.50');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Edit Arcade' })).toBeVisible();
  await expect(stat(page, 'Spent')).toHaveText('$24.50');

  // A tile shows only its own spending.
  await tile.getByRole('button', { name: /^Fun/ }).click();
  await expect(page.getByRole('button', { name: 'Edit Aldi south' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Edit Arcade' })).toBeVisible();
});
