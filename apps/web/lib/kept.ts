'use client';
import { useEffect, useState } from 'react';

const shown = new Map<string, unknown>();
const kept = new Map<string, unknown>();

/** State for a chosen tab, filter or week: like useState, but it survives LiveRefresh loading the page again. `name` is unique in the app. */
export function useKept<T>(name: string, initial: T) {
  const [value, setValue] = useState<T>(() => (kept.has(name) ? (kept.get(name) as T) : initial));
  useEffect(() => { kept.delete(name); }, [name]);
  useEffect(() => {
    shown.set(name, value);
    if (kept.has(name)) kept.set(name, value); // chosen while the page is loading again
    return () => { shown.delete(name); };
  }, [name, value]);
  return [value, setValue] as const;
}

/** Remembers what is chosen now, for the page that is about to load again. */
export function keepShown() {
  kept.clear();
  shown.forEach((value, name) => kept.set(name, value));
}
export const forgetKept = () => kept.clear();
