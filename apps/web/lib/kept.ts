'use client';
import { useEffect, useLayoutEffect, useState } from 'react';

const shown = new Map<string, unknown>();
const kept = new Map<string, unknown>();

// The browser's own refresh button starts a new document, so the choices wait in the tab's storage meanwhile.
const STORE = 'lifeos:kept';
const pack = (_: string, v: unknown) => (v instanceof Set ? { set: [...v] } : v);
const unpack = (_: string, v: unknown) => (v && typeof v === 'object' && Array.isArray((v as { set?: unknown[] }).set) ? new Set((v as { set: unknown[] }).set) : v);
const reloaded = new Map<string, unknown>();
// What was chosen on pages left since the app opened, for the browser's Back and Forward.
const left = new Map<string, unknown>();
let path = '';
let wentBack = false;
if (typeof window !== 'undefined') {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORE) ?? 'null', unpack) as { path: string; values: [string, unknown][] } | null;
    const how = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    if (how?.type === 'reload' && saved?.path === location.pathname) saved.values.forEach(([name, value]) => reloaded.set(name, value));
  } catch { /* storage is off, or holds something else: start on the first view */ }
  path = location.pathname;
  window.addEventListener('popstate', () => {
    if (location.pathname === path) return;
    wentBack = true;
    shown.forEach((value, name) => left.set(name, value));
    left.forEach((value, name) => kept.set(name, value));
  });
  window.addEventListener('pagehide', () => {
    try { sessionStorage.setItem(STORE, JSON.stringify({ path: location.pathname, values: [...shown] }, pack)); } catch { /* nothing to restore then */ }
  });
}

/** State for a chosen tab, filter or week: like useState, but it survives Back and Forward, and a refresh by the browser or by LiveRefresh. `name` is unique in the app. */
export function useKept<T>(name: string, initial: T) {
  const [value, setValue] = useState<T>(() => (kept.has(name) ? (kept.get(name) as T) : initial));
  useLayoutEffect(() => {
    if (!reloaded.has(name)) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the first render has to match the server's
    setValue(reloaded.get(name) as T);
    reloaded.delete(name);
  }, [name]);
  useEffect(() => { kept.delete(name); }, [name]);
  useEffect(() => {
    shown.set(name, value);
    if (kept.has(name)) kept.set(name, value); // chosen while the page is loading again
    return () => { left.set(name, value); shown.delete(name); };
  }, [name, value]);
  return [value, setValue] as const;
}

/** Remembers what is chosen now, for the page that is about to load again. */
export function keepShown() {
  kept.clear();
  shown.forEach((value, name) => kept.set(name, value));
}
/** A page opened by a link starts on its first view; one opened by Back keeps what was chosen there. */
export function pageChanged(to: string) {
  path = to;
  if (!wentBack) { kept.clear(); reloaded.clear(); }
  wentBack = false;
}
