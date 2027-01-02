import { createPublicKey, verify } from 'node:crypto';
import { z } from 'zod';

const Header = z.object({ alg: z.literal('RS256'), kid: z.string().min(1).max(128) });
const Claims = z.object({ iss: z.enum(['accounts.google.com','https://accounts.google.com']), aud: z.string(), azp: z.string().optional(), sub: z.string().min(1).max(255), exp: z.number().int(), iat: z.number().int(), nonce: z.string(), email_verified: z.literal(true), name: z.string().max(300).optional() });
const Keys = z.object({keys: z.array(z.object({kid:z.string(), kty:z.literal('RSA'), alg:z.literal('RS256').optional(), use:z.literal('sig').optional(), n:z.string(), e:z.string()})).max(20)});
const decode = (part: string) => JSON.parse(Buffer.from(part,'base64url').toString('utf8')) as unknown;
async function json(url: string, init: RequestInit = {}) {
  const response = await fetch(url, { ...init, redirect:'error', signal: AbortSignal.timeout(8_000) });
  if (!response.ok) throw new Error('Google sign-in request failed');
  const text = await response.text();
  if (text.length > 100_000) throw new Error('Google response too large');
  return JSON.parse(text) as unknown;
}
export async function googleIdentity(clientId: string, secret: string, redirect: string, code: string, verifier: string, nonce: string) {
  const result = z.object({id_token:z.string().min(1).max(20_000)}).parse(await json('https://oauth2.googleapis.com/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({code,client_id:clientId,client_secret:secret,redirect_uri:redirect,grant_type:'authorization_code',code_verifier:verifier}).toString()}));
  const parts = result.id_token.split('.');
  if (parts.length !== 3 || !parts.every(p=>/^[A-Za-z0-9_-]+$/.test(p))) throw new Error('Invalid Google ID token');
  const [h,p,s] = parts as [string,string,string];
  const header=Header.parse(decode(h));
  const keys=Keys.parse(await json('https://www.googleapis.com/oauth2/v3/certs'));
  const key=keys.keys.find(k=>k.kid===header.kid);
  if (!key || !verify('RSA-SHA256',Buffer.from(h+'.'+p),createPublicKey({key:{kty:'RSA',n:key.n,e:key.e},format:'jwk'}), Buffer.from(s,'base64url'))) throw new Error('Invalid Google signature');
  const claim=Claims.parse(decode(p)), now=Math.floor(Date.now()/1000);
  if (claim.aud!==clientId || (claim.azp && claim.azp!==clientId) || claim.exp<=now || claim.iat>now+60 || claim.iat<now-600 || claim.nonce!==nonce) throw new Error('Invalid Google ID token claims');
  return {subject:claim.sub, displayName:claim.name?.trim().slice(0,60)||'Me'};
}
