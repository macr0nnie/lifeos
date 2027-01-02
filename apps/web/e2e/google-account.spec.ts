import { test, expect } from '@playwright/test';

// This test uses a dedicated HTTPS localhost fixture with the mock-google-provider.cjs
// preload. The normal self-hosted suite verifies the control is absent.
test('Google sign-in is opt-in, invites are required, and the mock callback joins and returns to the same account', async ({page,context,browser})=>{
 const mocked=process.env.GOOGLE_LOGIN_BROWSER_TEST==='1';
 if (mocked) test.setTimeout(90_000);
 await page.goto('/login');
 if(!mocked){await expect(page.getByRole('button',{name:'Continue with Google'})).toHaveCount(0);return;}
 await context.route('https://accounts.google.com/o/oauth2/v2/auth?**',async route=>{
  const url=new URL(route.request().url());
  const redirect=new URL(url.searchParams.get('redirect_uri')!);
  const code=Buffer.from(JSON.stringify({nonce:url.searchParams.get('nonce'),challenge:url.searchParams.get('code_challenge')})).toString('base64url');
  redirect.search=new URLSearchParams({state:url.searchParams.get('state')!,code}).toString();
  await route.fulfill({status:302,headers:{location:redirect.toString()}});
 });
 await page.getByRole('button',{name:'Continue with Google'}).click();
 await expect(page.getByRole('alert')).toContainText('Google sign-in did not finish');
 await page.getByRole('button',{name:'I have a key to join'}).click();
 await page.getByLabel('Your key').fill('ABCDEFGHJKLMNPQRSTUV');
 await page.getByRole('button',{name:'Join with Google'}).click();
 await expect(page).toHaveURL(/\/welcome$/);
 const me=await page.request.get('/api/v1/auth/me');
 expect(me.ok()).toBe(true);
 const joined=await me.json();
 expect(joined.displayName).toBe('Browser tester');
 await page.request.post('/api/v1/auth/logout',{headers:{origin:new URL(page.url()).origin}});
 await page.goto('/login');
 await page.getByRole('button',{name:'Continue with Google'}).click();
 await expect(page).toHaveURL(/\/welcome$/);
 expect((await (await page.request.get('/api/v1/auth/me')).json()).id).toBe(joined.id);
 for (const name of ['Skip for now', 'Next', 'Next', 'Open LifeOS']) await page.getByRole('button', { name, exact: true }).click();
 await expect(page.getByRole('complementary', { name: 'Pages' })).toBeVisible();
 const origin = new URL(page.url()).origin;
 const invite = await page.request.post('/api/v1/auth/invites', { headers: { origin } });
 expect(invite.ok()).toBe(true);
 const visitor = await browser.newContext({ignoreHTTPSErrors:true});
 try {
  const made = await visitor.request.post(origin+'/api/v1/auth/password/register', { headers: {origin}, data: {key:(await invite.json()).key, username:'mockvisitor', displayName:'Mock visitor', password:'synthetic fallback passphrase'} });
  expect(made.ok()).toBe(true);
 } finally { await visitor.close(); }
 await page.goto('/settings/people');
 await page.getByRole('button',{name:'Reset link for Mock visitor'}).click();
 await expect(page.getByLabel('Reset link')).toBeVisible();
});
