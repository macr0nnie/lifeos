'use client';
import { createContext, useContext, useEffect, useRef } from 'react';
import { typing } from './UndoBar';

export type KeyMap = Record<string, (item: HTMLElement | null) => void>;

// What a key acts on: the item reached with Tab, else the open one, else the one under the pointer.
function itemInFocus() {
  const focused = document.activeElement?.matches(':focus-visible') ? document.activeElement.closest<HTMLElement>('[data-item]') : null;
  return focused ?? document.querySelector<HTMLElement>('[data-item][aria-current="true"]') ?? [...document.querySelectorAll<HTMLElement>('[data-item]:hover')].at(-1) ?? null;
}

/** On around a second copy or a preview, so one key press never acts twice. */
export const KeysOff = createContext(false);

/** Single-key shortcuts while this is on the page. They never fire while typing, and a held key counts once. */
export function Keys({ on }: { on: KeyMap }) {
  const off = useContext(KeysOff);
  const latest = useRef(on);
  useEffect(() => { latest.current = on; });
  useEffect(() => {
    if (off) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return;
      const act = latest.current[e.key === 'Backspace' ? 'Delete' : e.key === 'F2' ? 'r' : e.key.length === 1 ? e.key.toLowerCase() : e.key];
      if (!act) return;
      if (typing(e.target)) {
        if (e.key !== 'Escape') return;
        // With text in the field, the first Escape only leaves it, so nothing typed is lost.
        if ((e.target as HTMLInputElement).value) return (e.target as HTMLElement).blur();
      }
      e.preventDefault();
      act(itemInFocus());
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [off]);
  return null;
}
