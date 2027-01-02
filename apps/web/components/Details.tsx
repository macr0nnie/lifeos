'use client';
import { useContext, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useKeyboard, usePhone } from '@/lib/phone';
import { KeysOff } from './Keys';
import { typing } from './UndoBar';

// One item opened as a card in the page, so everything around it stays visible and usable. On a phone it is a sheet
// from the bottom, so closing it leaves you where you were.
// Give it a key per item: each one scrolls into view, and closing hands focus back to what opened it.
export function Details(props: { label: string; children: ReactNode }) {
  return useContext(KeysOff) ? null : <Opened {...props} />; // not in a preview
}
function Opened({ label, children }: { label: string; children: ReactNode }) {
  const phone = usePhone();
  useKeyboard();
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const card = ref.current!;
    if (!phone) card.scrollIntoView({ block: 'nearest' });
    // On a phone a field opens the keyboard, so only an empty one gets the focus.
    if (!card.contains(document.activeElement)) (card.querySelector<HTMLElement>(phone ? '[data-autofocus]:placeholder-shown' : '[data-autofocus]') ?? card).focus({ preventScroll: true });
    return () => { if (card.contains(document.activeElement)) opener?.focus({ preventScroll: true }); };
  }, [phone]);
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
  const card = <section ref={ref} tabIndex={-1} className="card details" data-sheet={phone || undefined} aria-label={label}>{children}</section>;
  return phone ? createPortal(card, document.body) : card;
}
