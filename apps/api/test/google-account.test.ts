import request from 'supertest';
import { generateKeyPairSync, sign, createHash } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useApp, db } from './helpers';
import { schema } from '@lifeos/db';

const KEY = 'ABCDEFGHJKLMNPQRSTUV';
const origin = 'https://lifeos.example.test';
const client = 'dummy-client.apps.googleusercontent.com';
const t = useApp({ DEPLOYMENT_MODE: 'hosted', WEB_ORIGIN: origin, RP_ID: 'lifeos.example.test', SETUP_KEY: KEY, TRUST_PROXY:'1', GOOGLE_LOGIN_CLIENT_ID: client, GOOGLE_LOGIN_CLIENT_SECRET: 'dummy-secret' });
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'test', alg: 'RS256', use: 'sig' };
let visitor=0; beforeEach(()=>{visitor++;});
const http = () => request.agent(t.app.getHttpServer()).set('X-Forwarded-For','192.0.2.'+visitor);
const cookie = (r: request.Response, name: string) => (r.headers['set-cookie'] as unknown as string[]).find(s => s.startsWith(name+'='))!.split(';')[0];
const begin = async (key?: string, session?: string, password?: string) => {
  const r = await http().post('/api/v1/auth/google/start').set('Origin', origin).set('Cookie', session ?? '').send({ ...(key && { key }), ...(password && { password }), mode: session ? 'link' : key ? 'join' : 'login' }).expect(200);
  const url = new URL(r.body.url);
  expect(url.origin).toBe('https://accounts.google.com');
  expect(url.searchParams.get('scope')).toBe('openid email profile');
  expect(url.searchParams.get('code_challenge_method')).toBe('S256');
  return { state: url.searchParams.get('state')!, nonce: url.searchParams.get('nonce')!, challenge: url.searchParams.get('code_challenge')!, flow: cookie(r,'lifeos_google_flow') };
};
const claims = (nonce: string, sub = 'synthetic-google-id') => ({iss: 'https://accounts.google.com', aud: client, exp: Math.floor(Date.now()/1000)+120, iat: Math.floor(Date.now()/1000), sub, nonce, email_verified: true, email:'same@example.test', name:'Synthetic account'});
function provider(b: Awaited<ReturnType<typeof begin>>, overrides = {}, badSignature = false) {
  const payload = Buffer.from(JSON.stringify({...claims(b.nonce), ...overrides})).toString('base64url');
  const data = Buffer.from(JSON.stringify({alg:'RS256',kid:'test'})).toString('base64url') + '.' + payload;
  const jwt = data+'.'+(badSignature ? Buffer.alloc(256) : sign('RSA-SHA256',Buffer.from(data),privateKey)).toString('base64url');
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url === 'https://oauth2.googleapis.com/token') {
      const params = new URLSearchParams(init?.body as string);
      expect(createHash('sha256').update(params.get('code_verifier')!).digest('base64url')).toBe(b.challenge);
      expect(params.get('redirect_uri')).toBe(origin+'/api/v1/auth/google/callback');
      return Response.json({id_token: jwt});
    }
    if (url === 'https://www.googleapis.com/oauth2/v3/certs') return Response.json({keys:[jwk]});
    throw Error('Unexpected network endpoint');
  }));
}
const callback = (b: Awaited<ReturnType<typeof begin>>, session = '', state = b.state) => http().get('/api/v1/auth/google/callback').query({state, code:'mock-code'}).set('Cookie',[b.flow,session].filter(Boolean).join('; '));
afterEach(()=>vi.unstubAllGlobals());

it('requires the bootstrap key for Google join, consumes state once, and signs into only the mapped account', async () => {
  const unauthorised = await begin(); provider(unauthorised); await callback(unauthorised).expect(302).expect('Location','/login?google=failed');
  const b = await begin(KEY); provider(b); const joined = await callback(b).expect(302).expect('Location','/');
  const session = cookie(joined,'lifeos_session');
  const me = await http().get('/api/v1/auth/me').set('Cookie', session).expect(200);
  expect(me.body.isOwner).toBe(true);
  await callback(b).expect(302).expect('Location','/login?google=failed');
  const again = await begin(); provider(again); const returned = await callback(again).expect(302).expect('Location','/');
  expect((await http().get('/api/v1/auth/me').set('Cookie',cookie(returned,'lifeos_session')).expect(200)).body.id).toBe(me.body.id);
  expect(await db.$count(schema.users)).toBe(1);
});

it('rejects wrong state/browser, invalid signature, issuer, audience, expired or mismatched nonce', async () => {
  const b = await begin(KEY);
  await http().get('/api/v1/auth/google/callback').query({state:b.state,code:'mock-code'}).expect(302).expect('Location','/login?google=failed');
  await callback(b,'','wrong').expect(302).expect('Location','/login?google=failed');
  for (const [overrides, bad] of [[{},true],[{iss:'https://evil.test'},false],[{aud:'other'},false],[{exp:1},false],[{nonce:'wrong'},false],[{email_verified:false},false]] as const) {
    const flow=await begin(KEY); provider(flow, overrides, bad);
    await callback(flow).expect(302).expect('Location','/login?google=failed');
  }
  expect(await db.$count(schema.users)).toBe(0);
});

it('requires explicit password proof to link and never silently associates another account with an existing Google subject', async () => {
  const owner = await http().post('/api/v1/auth/password/register').set('Origin',origin).send({key:KEY,username:'owner',displayName:'Owner',password:'a strong test password'}).expect(200);
  const ownerCookie=cookie(owner,'lifeos_session');
  await http().post('/api/v1/auth/google/start').set('Origin',origin).set('Cookie',ownerCookie).send({mode:'link'}).expect(403);
  const b=await begin(undefined,ownerCookie,'a strong test password'); provider(b);
  await callback(b,ownerCookie).expect(302).expect('Location','/settings/account?google=linked');
  const invite=(await http().post('/api/v1/auth/invites').set('Origin',origin).set('Cookie',ownerCookie).expect(201)).body.key;
  const member=await http().post('/api/v1/auth/password/register').set('Origin',origin).send({key:invite,username:'member',displayName:'Member',password:'a second test password'}).expect(200);
  const memberCookie=cookie(member,'lifeos_session');
  const other=await begin(undefined,memberCookie,'a second test password'); provider(other);
  await callback(other,memberCookie).expect(302).expect('Location','/settings/account?google=failed');
  expect((await http().get('/api/v1/auth/google/settings').set('Cookie',memberCookie).expect(200)).body.linked).toBe(false);
  const login=await begin(); provider(login);
  const r=await callback(login).expect(302).expect('Location','/');
  const me=(await http().get('/api/v1/auth/me').set('Cookie',cookie(r,'lifeos_session')).expect(200)).body;
  expect(me.displayName).toBe('Owner');
  await http().delete('/api/v1/auth/google/link').set('Origin',origin).set('Cookie',ownerCookie).send({password:'a strong test password'}).expect(204);
  const after=await begin();provider(after);await callback(after).expect(302).expect('Location','/login?google=failed');
});

it('rejects a link callback after the initiating session signs out',async()=>{
  const owner=await http().post('/api/v1/auth/password/register').set('Origin',origin).send({key:KEY,username:'owner',displayName:'Owner',password:'strong owner password'}).expect(200);
  const session=cookie(owner,'lifeos_session');
  const b=await begin(undefined,session,'strong owner password');provider(b);
  await http().post('/api/v1/auth/logout').set('Origin',origin).set('Cookie',session).expect(200);
  await callback(b,session).expect(302).expect('Location','/login?google=failed');
  expect(await db.$count(schema.googleIdentities)).toBe(0);
});

it('atomically consumes state during concurrent callbacks and does not allow a reused setup key', async()=>{
  const b=await begin(KEY);provider(b);
  const r=await Promise.all([callback(b),callback(b)]);
  expect(r.map(x=>x.headers.location).sort()).toEqual(['/','/login?google=failed']);
  const second=await begin(KEY);provider(second,{sub:'different-subject'});
  await callback(second).expect(302).expect('Location','/login?google=failed');
  expect(await db.$count(schema.users)).toBe(1);
  expect(await db.$count(schema.googleIdentities)).toBe(1);
});

it('requires an invite after initial setup, and identical verified emails do not combine different Google subjects',async()=>{
 const first=await begin(KEY);provider(first);const owner=await callback(first).expect(302).expect('Location','/');
 const ownerCookie=cookie(owner,'lifeos_session');
 const invite=(await http().post('/api/v1/auth/invites').set('Origin',origin).set('Cookie',ownerCookie).expect(201)).body.key;
 const second=await begin(invite);provider(second,{sub:'different-subject',name:'Second person'});
 const member=await callback(second).expect(302).expect('Location','/');
 const memberCookie=cookie(member,'lifeos_session');
 const me=(await http().get('/api/v1/auth/me').set('Cookie',memberCookie).expect(200)).body;
 expect(me.isOwner).toBe(false);
 const ownerMe=(await http().get('/api/v1/auth/me').set('Cookie',ownerCookie).expect(200)).body;
 expect(me.id).not.toBe(ownerMe.id);
 const again=await begin(invite);provider(again,{sub:'third-id'});await callback(again).expect(302).expect('Location','/login?google=failed');
 await http().put('/api/v1/account/people/'+me.id).set('Origin',origin).set('Cookie',ownerCookie).send({stopped:true}).expect(204);
 const stopped=await begin();provider(stopped,{sub:'different-subject'});await callback(stopped).expect(302).expect('Location','/login?google=failed');
 expect(await db.$count(schema.users)).toBe(2);
});

it('keeps a fallback path for a Google-only account and revokes Google access on recovery',async()=>{
 const flow=await begin(KEY);provider(flow);const joined=await callback(flow).expect(302).expect('Location','/');
 const session=cookie(joined,'lifeos_session');
 await http().delete('/api/v1/auth/google/link').set('Origin',origin).set('Cookie',session).send({}).expect(403);
 const recover=(await http().post('/api/v1/account/recovery-key').set('Origin',origin).set('Cookie',session).send({}).expect(201)).body.key;
 await http().put('/api/v1/account/password').set('Origin',origin).set('Cookie',session).send({username:'owner',newPassword:'fallback password long'}).expect(204);
 await http().post('/api/v1/auth/password/login').set('Origin',origin).send({username:'owner',password:'fallback password long'}).expect(200);
 await http().post('/api/v1/auth/password/register').set('Origin',origin).send({displayName:'Synthetic',username:'replacement',password:'replacement password',key:recover,recover:true}).expect(200);
 await http().get('/api/v1/auth/me').set('Cookie',session).expect(401);
 const again=await begin();provider(again);await callback(again).expect(302).expect('Location','/login?google=failed');
 expect(await db.$count(schema.googleIdentities)).toBe(0);
});
