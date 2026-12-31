'use client';
import { useEffect, useSyncExternalStore } from 'react';

const QUERY = '(max-width: 699px)';
const subscribe = (cb: () => void) => { const m = matchMedia(QUERY); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); };
/** The width the tab bar shows at. */
export const usePhone = () => useSyncExternalStore(subscribe, () => matchMedia(QUERY).matches, () => false);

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
