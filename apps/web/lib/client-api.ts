'use client';
import { CHANGED_HEADER, IDEMPOTENCY_HEADER, MAX_UPLOAD_BYTES, type ApiError } from '@lifeos/shared';

export const SIGNED_OUT_EVENT = 'lifeos:signed-out';

/** Sent when you click in LifeOS or come back to it. Whatever shows files from elsewhere looks at them again. */
export const SYNC_EVENT = 'lifeos:sync';
export const SYNC_PATH = '/connections/sync';

/** Saves made by this page, so LiveRefresh can tell them from another device's. `shared`: two parts of the page hold their own copy of the data, so they need those too. */
export const saves = { running: 0, done: 0, shared: false };

export type SaveState = 'ok' | 'saving' | 'offline' | 'failed';
const SLOW_MS = 400; // a quick save shows nothing, so the top bar doesn't flicker
const status = { slow: 0, reached: true, failed: false };
const listeners = new Set<() => void>();
const tell = (change: Partial<typeof status>) => { Object.assign(status, change); listeners.forEach((l) => l()); };
/** What the last answers of the server say, for the top bar. */
export const saveState = (): SaveState => (!status.reached ? 'offline' : status.slow ? 'saving' : status.failed ? 'failed' : 'ok');
// A laptop without internet still reaches a LifeOS that runs on it, so the browser's word is only a reason to ask the server.
const ask = () => void api('/changes').catch(() => undefined);
export function onSaves(listener: () => void) {
  listeners.add(listener);
  window.addEventListener('online', ask);
  window.addEventListener('offline', ask);
  return () => { listeners.delete(listener); window.removeEventListener('online', ask); window.removeEventListener('offline', ask); };
}

// Every browser call goes through here, so each page handles a lost connection or an ended session the same way.
async function send(path: string, init: RequestInit) {
  const saving = (init.method ?? 'GET') !== 'GET' && path !== SYNC_PATH;
  if (saving) saves.running++;
  let slow = 0;
  const timer = saving && setTimeout(() => { slow = 1; tell({ slow: status.slow + 1 }); }, SLOW_MS);
  const res = await fetch(`/api/v1${path}`, { ...init, credentials: 'same-origin' }).catch(() => {
    tell({ reached: false, failed: saving || status.failed });
    throw new Error("Can't reach LifeOS. Check your connection and try again.");
  }).finally(() => {
    if (!saving) return;
    saves.running--;
    clearTimeout(timer || undefined);
    if (slow) tell({ slow: status.slow - 1 });
  });
  // A 4xx is a mistake in the form, which the page explains itself.
  tell({ reached: true, failed: saving && res.status >= 500 ? true : saving && res.ok ? false : status.failed });
  if (res.headers.has(CHANGED_HEADER)) saves.done++;
  if (res.status === 401) window.dispatchEvent(new Event(SIGNED_OUT_EVENT));
  return res;
}

/** Browser-side calls. Writes get an idempotency key so a retried click never runs twice. */
export async function api<T>(path: string, init: { method?: string; body?: unknown; idempotent?: boolean } = {}): Promise<T> {
  const method = init.method ?? 'GET';
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (method !== 'GET' && init.idempotent !== false) headers[IDEMPOTENCY_HEADER] = crypto.randomUUID();
  const res = await send(path, { method, headers, body: init.body === undefined ? undefined : JSON.stringify(init.body), keepalive: method === 'DELETE' });
  const json = (await res.json().catch(() => null)) as T | ApiError | null;
  if (!res.ok) {
    const error = (json as ApiError | null)?.error;
    throw Object.assign(new Error(error?.message ?? `Request failed (${res.status})`), { status: res.status, details: error?.details });
  }
  return json as T;
}

/** Runs all of them, a few at a time. */
export async function inParallel(jobs: (() => Promise<void>)[], atOnce = 4) {
  const waiting = [...jobs];
  await Promise.all(Array.from({ length: atOnce }, async () => {
    for (let job = waiting.shift(); job; job = waiting.shift()) await job();
  }));
}

export async function uploadFile<T>(path: string, file: File): Promise<T> {
  if (file.size > MAX_UPLOAD_BYTES) throw new Error(`${file.name} is over 10 MB`);
  const body = new FormData();
  body.append('file', file);
  const res = await send(path, { method: 'POST', body, headers: { [IDEMPOTENCY_HEADER]: crypto.randomUUID() } });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(json?.error?.message ?? `Upload failed (${res.status})`);
  return json as T;
}
