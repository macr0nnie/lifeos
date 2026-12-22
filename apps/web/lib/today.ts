'use client';
import { useSyncExternalStore } from 'react';
import { localToday } from '@lifeos/shared';

// The browser's date. It updates at local midnight and when the tab comes back into view,
// so a page left open overnight never logs to yesterday.
function subscribe(changed: () => void) {
  let timer: ReturnType<typeof setTimeout>;
  const arm = () => {
    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    timer = setTimeout(() => { changed(); arm(); }, midnight.getTime() - now.getTime() + 1000);
  };
  arm();
  window.addEventListener('focus', changed);
  document.addEventListener('visibilitychange', changed);
  return () => {
    clearTimeout(timer);
    window.removeEventListener('focus', changed);
    document.removeEventListener('visibilitychange', changed);
  };
}

export const useToday = () => useSyncExternalStore(subscribe, () => localToday(), () => null);
