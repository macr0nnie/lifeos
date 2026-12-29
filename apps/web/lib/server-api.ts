import 'server-only';
import { cookies } from 'next/headers';

const API = process.env.API_URL ?? 'http://localhost:4000';

export interface Me { id: string; displayName: string; isOwner: boolean }
export interface AuthStatus { hasOwner: boolean; signedIn: boolean; user: Me | null }

// Server-side call to the API, forwarding the browser's session cookie.
export async function get<T>(path: string): Promise<{ status: number; body: T | null }> {
  const jar = await cookies();
  const res = await fetch(`${API}/api/v1${path}`, { headers: { cookie: jar.toString() }, cache: 'no-store' });
  // A server fault shows the error page; an empty page would look like lost data.
  if (res.status >= 500) throw new Error(`API ${path} failed (${res.status})`);
  return { status: res.status, body: res.ok ? ((await res.json()) as T) : null };
}

export async function getMe(): Promise<Me | null> {
  return (await get<Me>('/auth/me')).body;
}

export async function getAuthStatus(): Promise<AuthStatus> {
  return (await get<AuthStatus>('/auth/status')).body ?? { hasOwner: true, signedIn: false, user: null };
}
