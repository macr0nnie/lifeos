'use client';
import { useId, useState, type ReactNode } from 'react';
import { Sheet } from '@/components/Sheet';

interface Props { name: string; picture: ReactNode; big: ReactNode; sub?: string; button: string; pressed?: boolean; disabled?: boolean; act?: (e: React.MouseEvent) => void; children: ReactNode }

/** The small style of a daily widget: a picture and one button. The whole widget (children) opens from the bottom. */
export function Tile({ name, picture, big, sub, button, pressed, disabled, act, children }: Props) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <section className="card widget tile" aria-labelledby={id}>
      <h2 id={id}>{name}</h2>
      <button className="tile-now" aria-label={`${name}, details`} aria-describedby={`${id}now`} onClick={() => setOpen(true)}>
        {picture}
        <span id={`${id}now`}><b>{big}</b>{sub && <span className="sub">{sub}</span>}</span>
      </button>
      <button className="btn p" aria-pressed={pressed} disabled={disabled} onClick={act ?? (() => setOpen(true))}>{button}</button>
      {open && <Sheet label={name} onClose={() => setOpen(false)}>{children}</Sheet>}
    </section>
  );
}
