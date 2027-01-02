'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { REVEAL } from '@/lib/open';

const FIRST = 20;

/** The first 20 rows and a button for the rest. A row that search opens is never left behind the button. */
export function LongList<T extends { id: string }>({ items, children }: { items: T[]; children: (item: T) => ReactNode }) {
  const [all, setAll] = useState(false);
  useEffect(() => {
    const look = (e: Event) => { if (items.some((i) => i.id === (e as CustomEvent<string>).detail)) setAll(true); };
    window.addEventListener(REVEAL, look);
    return () => window.removeEventListener(REVEAL, look);
  }, [items]);
  return (
    <>
      {(all ? items : items.slice(0, FIRST)).map(children)}
      {items.length > FIRST && <button className="btn g list-more" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${items.length}`}</button>}
    </>
  );
}
