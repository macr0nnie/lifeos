'use client';
import { useLayoutEffect, useRef, type ReactNode } from 'react';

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
  return <section ref={ref} tabIndex={-1} className="card details" aria-label={label}>{children}</section>;
}
