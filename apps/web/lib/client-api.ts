'use client';
import { CHANGED_HEADER, IDEMPOTENCY_HEADER, MAX_UPLOAD_BYTES, type ApiError } from '@lifeos/shared';
import { requestStatus } from './request-status';

export const SIGNED_OUT_EVENT = 'lifeos:signed-out';

/** Saves made by this page, so LiveRefresh can tell them from another device's. */
export const saves = { running: 0, done: 0 };

// Every browser call goes through here, so each page handles a lost connection or an ended session the same way.
async function send<T>(path: string, init: RequestInit, read: (res: Response) => Promise<T>) {
  const saving = (init.method ?? 'GET') !== 'GET';
  if (saving) saves.running++;
  requestStatus.start(saving);
  try {
    const res = await fetch(`/api/v1${path}`, { ...init, credentials: 'same-origin' }).catch(() => {
      requestStatus.disconnected(saving);
      throw new Error("Can't reach LifeOS. Check your connection and try again.");
    });
    const changed = res.headers.has(CHANGED_HEADER);
    if (changed) saves.done++;
    requestStatus.response(saving, res.status, changed);
    if (res.status === 401) window.dispatchEvent(new Event(SIGNED_OUT_EVENT));
    return await read(res);
  } finally {
    if (saving) saves.running--;
    requestStatus.finish(saving);
  }
}

/** Browser-side calls. Writes get an idempotency key so a retried click never runs twice. */
export async function api<T>(path: string, init: { method?: string; body?: unknown; idempotent?: boolean; signal?: AbortSignal } = {}): Promise<T> {
  const method = init.method ?? 'GET';
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (method !== 'GET' && init.idempotent !== false) headers[IDEMPOTENCY_HEADER] = crypto.randomUUID();
  return send(path, { method, headers, body: init.body === undefined ? undefined : JSON.stringify(init.body), keepalive: method === 'DELETE', signal: init.signal }, async res => {
    const json = (await res.json().catch(() => null)) as T | ApiError | null;
    if (!res.ok) {
      const error = (json as ApiError | null)?.error;
      throw Object.assign(new Error(error?.message ?? `Request failed (${res.status})`), { status: res.status, details: error?.details });
    }
    return json as T;
  });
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
  return send(path, { method: 'POST', body, headers: { [IDEMPOTENCY_HEADER]: crypto.randomUUID() } }, async res => {
    const json = await res.json();
    if (!res.ok) throw new Error(json?.error?.message ?? `Upload failed (${res.status})`);
    return json as T;
  });
}
