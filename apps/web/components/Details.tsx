'use client';
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { typing } from './UndoBar';

// One item opened as a card in the page, so everything around it stays visible and usable.
// Give it a key per item: each one scrolls into view, and closing hands focus back to what opened it.
export function Details({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const card = ref.current!;
    card.scrollIntoView({ block: 'nearest' });
    if (!card.contains(document.activeElement)) (card.querySelector<HTMLElement>('[data-autofocus]') ?? card).focus({ preventScroll: true });
    return () => { if (card.contains(document.activeElement)) opener?.focus(); };
  }, []);
  // Escape first leaves the field you are in, which saves it, then closes the card.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('dialog[open]')) return;
      const card = ref.current!, at = e.target as HTMLElement;
      if (typing(at)) return card.contains(at) ? card.focus({ preventScroll: true }) : undefined;
      if (at === document.body || card.contains(at)) card.querySelector<HTMLElement>('[aria-label="Close"]')?.click();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return <section ref={ref} tabIndex={-1} className="card details" aria-label={label}>{children}</section>;
}
