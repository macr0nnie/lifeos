'use client';
import { useEffect } from 'react';
import { APPEARANCE_KEY, applyAppearance, parseAppearance } from '@/lib/appearance';

export function AppearanceSync() {
  useEffect(() => {
    const sync = () => {
      try { applyAppearance(parseAppearance(localStorage.getItem(APPEARANCE_KEY))); } catch { /* Keep the default when storage is unavailable. */ }
    };
    const onStorage = (event: StorageEvent) => { if (event.key === APPEARANCE_KEY || event.key === null) sync(); };
    sync();
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  return null;
}
