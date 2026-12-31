import 'server-only';
import { cache } from 'react';
import { cookies, headers } from 'next/headers';

const API = process.env.API_URL ?? 'http://localhost:4000';

export interface Me { id: string; displayName: string; isOwner: boolean }
export interface AuthStatus { hasOwner: boolean; signedIn: boolean; user: Me | null; googleLogin?: boolean }

// Server-side call to the API, forwarding the browser's session cookie.
// React caches identical reads only within this server-render request; never cache another visitor's data.
export const get = cache(async <T>(path: string): Promise<{ status: number; body: T | null }> => {
  const [jar, requestHeaders] = await Promise.all([cookies(), headers()]);
  const visitor = requestHeaders.get('x-forwarded-for'); // so request limits count people, not this server
  const res = await fetch(`${API}/api/v1${path}`, { headers: { cookie: jar.toString(), ...(visitor && { 'x-forwarded-for': visitor }) }, cache: 'no-store' });
  // A server fault shows the error page; an empty page would look like lost data.
  if (res.status >= 500) throw new Error(`API ${path} failed (${res.status})`);
  return { status: res.status, body: res.ok ? ((await res.json()) as T) : null };
});

export async function getMe(): Promise<Me | null> {
  return (await get<Me>('/auth/me')).body;
}

export async function getAuthStatus(): Promise<AuthStatus> {
  return (await get<AuthStatus>('/auth/status')).body ?? { hasOwner: true, signedIn: false, user: null };
}
