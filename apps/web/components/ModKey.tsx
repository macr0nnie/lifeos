'use client';
import { useSyncExternalStore } from 'react';

const stay = () => () => {};
const isMac = () => /Mac|iP/.test(navigator.platform);

/** A shortcut as this computer writes it: ⌘K on a Mac, Ctrl K elsewhere. */
export function ModKey({ k }: { k: string }) {
  const mac = useSyncExternalStore(stay, isMac, () => false);
  return <kbd>{mac ? '⌘' : 'Ctrl '}{k}</kbd>;
}
