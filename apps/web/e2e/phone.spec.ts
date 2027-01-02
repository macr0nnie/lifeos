import { expect, test } from '@playwright/test';
import { signIn } from './db';

test.use({ viewport: { width: 390, height: 844 } });

test('LifeOS can be installed as an app, before signing in', async ({ page }) => {
  await page.goto('/login');
  const brand = page.locator('.brand');
  await expect(brand).toHaveText('LifeOS');
  await expect(brand.locator('img')).toHaveAttribute('alt', '');
  expect(await brand.locator('img').evaluate(async (image: HTMLImageElement) => {
    await image.decode();
    return image.naturalWidth;
  })).toBe(192);
  const touch = await page.locator('link[rel=apple-touch-icon]').getAttribute('href');
  expect((await page.request.get(touch!)).ok()).toBe(true);
  const href = await page.locator('link[rel=manifest]').getAttribute('href');
  const manifest = await (await page.request.get(href!)).json() as { display: string; start_url: string; icons: { src: string; sizes: string }[] };
  expect(manifest).toMatchObject({ display: 'standalone', start_url: '/' });
  for (const { src, sizes } of manifest.icons) {
    const size = await page.evaluate(async (url) => { const i = new Image(); i.src = url; await i.decode(); return `${i.naturalWidth}x${i.naturalHeight}`; }, src);
    expect(size, src).toBe(sizes);
  }
});

test('phone: tabs open the main pages, More opens the rest', { tag: '@critical' }, async ({ context, page }) => {
  await signIn(context);
  await page.goto('/');
  const tabs = page.getByRole('navigation', { name: 'Main pages' });
  const pages = page.getByRole('complementary', { name: 'Pages' });
  await expect(pages).toBeHidden();
  await tabs.getByRole('link', { name: 'Tasks' }).click();
  await expect(page).toHaveURL(/\/tasks$/);
  await expect(tabs.getByRole('link', { name: 'Tasks' })).toHaveAttribute('aria-current', 'page');

  await tabs.getByRole('button', { name: 'More' }).click();
  await expect(pages.getByRole('button', { name: /^Account/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(pages).toBeHidden();
  await tabs.getByRole('button', { name: 'More' }).click();
  await pages.getByRole('link', { name: 'Money' }).click();
  await expect(page).toHaveURL(/\/money$/);
  await expect(pages).toBeHidden();

  // An opened task and the undo message stay clear of the tabs.
  await page.goto('/tasks');
  await page.getByLabel('New task').fill('Buy stamps');
  await page.keyboard.press('Enter');
  const undo = page.getByRole('button', { name: 'Undo', exact: true });
  await expect(undo).toBeVisible();
  const [bar, box] = [await tabs.boundingBox(), await undo.boundingBox()];
  expect(box!.y + box!.height).toBeLessThan(bar!.y);

  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(tabs).toBeHidden();
  await expect(pages).toBeVisible();
});

test('the account menu leads to the steps for a phone, with this site’s address', async ({ context, page }) => {
  await signIn(context);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await page.getByRole('button', { name: /^Account/ }).click();
  await page.getByRole('link', { name: 'LifeOS on your phone' }).click();
  const main = page.getByRole('main');
  await expect(main.getByText('This address won’t work on a phone')).toBeVisible();

  // The same LifeOS, opened the way it is through Tailscale.
  const site = 'https://lifeos.example.ts.net';
  const [session] = await context.cookies();
  await context.addCookies([{ name: session!.name, value: session!.value, url: site }]);
  await page.route(`${site}/**`, async (route) => route.fulfill({ response: await route.fetch({ url: route.request().url().replace(site, 'http://localhost:3000') }) }));
  await page.goto(`${site}/settings/phone`);
  await expect(main.getByRole('img', { name: `QR code for ${site}` })).toBeVisible();
  await expect(main.getByLabel('LifeOS address')).toHaveValue(site);
  await expect(main.getByText('Turn on Tailscale on the phone.')).toBeVisible();
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/laptop.png` });

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(main.getByRole('heading', { name: 'iPhone, in Safari' })).toBeVisible();
  await expect(main.getByRole('img')).toBeHidden();
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/phone.png`, fullPage: true });
  await page.unrouteAll({ behavior: 'ignoreErrors' }); // the page keeps asking for changes while the test ends
});
