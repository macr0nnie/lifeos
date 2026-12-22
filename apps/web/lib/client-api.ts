'use client';
import { IDEMPOTENCY_HEADER, type ApiError } from '@lifeos/shared';

/** Browser-side calls. Writes get an idempotency key so a retried click never runs twice. */
export async function api<T>(path: string, init: { method?: string; body?: unknown; idempotent?: boolean } = {}): Promise<T> {
  const method = init.method ?? 'GET';
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (method !== 'GET' && init.idempotent !== false) headers[IDEMPOTENCY_HEADER] = crypto.randomUUID();
  const res = await fetch(`/api/v1${path}`, { method, headers, body: init.body === undefined ? undefined : JSON.stringify(init.body), credentials: 'same-origin', keepalive: method === 'DELETE' });
  const json = (await res.json().catch(() => null)) as T | ApiError | null;
  if (!res.ok) {
    const error = (json as ApiError | null)?.error;
    throw Object.assign(new Error(error?.message ?? `Request failed (${res.status})`), { status: res.status, details: error?.details });
  }
  return json as T;
}
