import { test, expect } from '@playwright/test';

// This test uses a dedicated HTTPS localhost fixture with the mock-google-provider.cjs
// preload. The normal self-hosted suite verifies the control is absent.
test('Google sign-in is opt-in, invites are required, and the mock callback joins and returns to the same account', async ({page,context})=>{
 const mocked=process.env.GOOGLE_LOGIN_BROWSER_TEST==='1';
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
});
