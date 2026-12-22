import { expect, test } from '@playwright/test';
import { addMonths, localToday } from '@lifeos/shared';
import { signIn } from './db';

test('envelopes, quick add with word rules, CSV import, goals and wish list', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/money');
  await page.getByRole('button', { name: 'Set up envelopes' }).click();
  for (const [name, limit] of [['Groceries', '300'], ['Fun', '120']]) {
    await page.getByLabel('New envelope name').fill(name!);
    await page.getByLabel('New envelope monthly limit').fill(limit!);
    await page.keyboard.press('Enter');
    await expect(page.getByLabel(`Monthly limit for ${name}`)).toBeVisible();
  }
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.getByText('$420', { exact: true })).toBeVisible();

  await page.getByLabel('Add spending').fill('12.50 tesco');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toHaveText('$12.50 at Tesco');
  await page.getByLabel('Envelope for Tesco').selectOption({ label: 'Groceries' });
  await expect(page.getByRole('status')).toHaveText('New rule: “tesco” goes in Groceries');
  await page.getByLabel('Add spending').fill('8 tesco');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toHaveText('$8 at Tesco · Groceries');

  const month = localToday().slice(0, 7);
  const csv = `Date,Description,Amount\n${month}-01,STEAM GAMES,-19.99\n${month}-01,PAYMENT THANK YOU,300.00\n${month}-02,TESCO EXPRESS,-5.00\n`;
  await page.locator('input[type=file]').setInputFiles({ name: 'card.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  const panel = page.getByRole('complementary', { name: 'Money panel' });
  await expect(panel.getByText('Date, Description, Amount')).toBeVisible();
  await panel.getByRole('button', { name: 'Credit card' }).click();
  await panel.getByRole('button', { name: 'Add 2 transactions' }).click();
  await expect(page.getByRole('status')).toHaveText('Added 2 transactions from card.csv');
  await expect(page.getByText('TESCO EXPRESS')).toBeVisible();
  await page.locator('input[type=file]').setInputFiles({ name: 'card.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await expect(panel.getByRole('button', { name: 'Add 0 transactions' })).toBeDisabled();
  await panel.getByRole('button', { name: 'Cancel' }).click();

  await page.getByLabel('New goal').fill('Desk chair');
  await page.getByLabel('Goal amount').fill('250');
  await page.getByRole('button', { name: 'New goal' }).click();
  await page.getByRole('group', { name: 'Desk chair' }).getByRole('button', { name: '+ $20' }).click();
  await expect(page.getByText('$20 / $250')).toBeVisible();

  await page.getByLabel('Wish list item').fill('Drawing tablet');
  await page.getByLabel('Store link').fill('https://example.com/tablet');
  await page.getByLabel('Price', { exact: true }).fill('159');
  await page.getByLabel('Target price').fill('160');
  await page.getByRole('region', { name: 'Wish list' }).getByRole('button', { name: 'Add' }).click();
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

test('each month has its own budget, income and savings', async ({ context, page }) => {
  await signIn(context);
  await page.goto('/money');
  const stat = (name: string) => page.locator('.stats-box > div').filter({ has: page.getByText(name, { exact: true }) }).locator('dd');
  await page.getByRole('button', { name: 'Set up envelopes' }).click();
  await page.getByLabel('New envelope name').fill('Groceries');
  await page.getByLabel('New envelope monthly limit').fill('300');
  await page.keyboard.press('Enter');
  await page.getByLabel('Income from').fill('Paycheck');
  await page.getByLabel('Income amount').fill('1500');
  await page.getByRole('button', { name: 'Add income' }).click();
  await expect(stat('Income')).toHaveText('$1,500');

  await page.getByLabel('New goal').fill('Trip');
  await page.getByLabel('Goal amount').fill('1000');
  await page.getByLabel('Already saved').fill('100');
  await page.getByRole('button', { name: 'New goal' }).click();
  await page.getByLabel('Amount to add to Trip').fill('150');
  await page.getByRole('group', { name: 'Trip' }).getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('$250 / $1,000')).toBeVisible();
  await expect(stat('Saved')).toHaveText('$150');
  await expect(stat('Left over')).toHaveText('$1,350');

  // Next month starts from this month's limit, then gets its own.
  await page.getByRole('button', { name: 'Later month' }).click();
  await expect(stat('Income')).toHaveText('$0');
  await expect(stat('Saved')).toHaveText('$0');
  await expect(stat('Left in budget')).toHaveText('$300');
  await page.getByLabel('Monthly limit for Groceries').fill('250');
  await page.getByLabel('Monthly limit for Groceries').blur();
  await expect(stat('Left in budget')).toHaveText('$250');
  await expect(page.getByLabel('Income date')).toHaveValue(addMonths(`${localToday().slice(0, 7)}-01`, 1));

  await page.getByRole('button', { name: 'This month' }).click();
  await expect(stat('Left in budget')).toHaveText('$300');
  await expect(page.getByLabel('Monthly limit for Groceries')).toHaveValue('300');
  await page.getByRole('button', { name: 'Earlier month' }).click();
  await expect(stat('Left in budget')).toHaveText('–');
  await expect(stat('Income')).toHaveText('$0');

  // A delete still waiting for its undo goes through when the month changes.
  await page.getByRole('button', { name: 'This month' }).click();
  await page.getByRole('button', { name: 'Delete Paycheck $1,500' }).click();
  await page.getByRole('button', { name: 'Later month' }).click();
  await page.getByRole('button', { name: 'This month' }).click();
  await expect(stat('Left in budget')).toHaveText('$300');
  await expect(stat('Income')).toHaveText('$0');
});
