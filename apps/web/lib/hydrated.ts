'use client';
import { useSyncExternalStore } from 'react';

const never = () => () => {};

// On a slow host, a server-rendered button can be clicked before its handler is attached.
export const useHydrated = () => useSyncExternalStore(never, () => true, () => false);
