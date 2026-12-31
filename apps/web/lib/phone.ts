'use client';
import { useSyncExternalStore } from 'react';

const QUERY = '(max-width: 699px)';
const subscribe = (cb: () => void) => { const m = matchMedia(QUERY); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); };
/** The width the tab bar shows at. */
export const usePhone = () => useSyncExternalStore(subscribe, () => matchMedia(QUERY).matches, () => false);
