'use client';
import { useEffect, useSyncExternalStore } from 'react';

const media = (query: string) => {
  const subscribe = (cb: () => void) => { const m = matchMedia(query); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); };
  return () => useSyncExternalStore(subscribe, () => matchMedia(query).matches, () => false);
};
/** The width the tab bar shows at. */
export const usePhone = media('(max-width: 699px)');
/** Room for a panel beside the page. */
export const useWide = media('(min-width: 1100px)');

/** Fixed panels sit on `--keyboard`, the height the phone's keyboard covers. */
export function useKeyboard() {
  useEffect(() => {
    const view = window.visualViewport;
    const root = document.documentElement.style;
    const lift = () => root.setProperty('--keyboard', `${Math.max(0, window.innerHeight - view!.height - view!.offsetTop)}px`);
    view?.addEventListener('resize', lift);
    return () => { view?.removeEventListener('resize', lift); root.removeProperty('--keyboard'); };
  }, []);
}
