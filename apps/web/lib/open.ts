'use client';
import { useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';

/** Opens the item a search result points to (`/page?open=<id>&date=<its day>`) once the page is ready, then drops it from the address so the same item can be opened again. */
export function useOpen(ready: boolean, open: (id: string, date: string | null) => void) {
  const params = useSearchParams();
  const id = params.get('open');
  const date = params.get('date');
  const latest = useRef(open);
  useEffect(() => { latest.current = open; });
  useEffect(() => {
    if (!ready || !id) return;
    latest.current(id, date);
    window.history.replaceState(null, '', window.location.pathname);
    reveal(id);
  }, [ready, id, date]);
}

/** Sent while a row is looked for and not on the page: a list that hides it shows it. */
export const REVEAL = 'lifeos:reveal';

// Rows marked with `data-id` have no panel of their own, so scroll to them and flash. They may still be loading.
function reveal(id: string, tries = 20) {
  const row = document.querySelector(`[data-id="${CSS.escape(id)}"]`);
  if (!row) {
    window.dispatchEvent(new CustomEvent(REVEAL, { detail: id }));
    return void (tries && setTimeout(reveal, 100, id, tries - 1));
  }
  row.scrollIntoView({ block: 'center' });
  row.animate([{ background: 'color-mix(in srgb, var(--lavender) 35%, transparent)' }, { background: 'transparent' }], 1600);
}
