'use client';
import { useId, useState, type ReactNode } from 'react';
import { Sheet } from '@/components/Sheet';

interface Props { name: string; picture: ReactNode; big: ReactNode; sub?: ReactNode; button: string; pressed?: boolean; disabled?: boolean; color?: string; act?: (e: React.MouseEvent) => void; children: (close: () => void) => ReactNode }

/** A daily card on a phone: a picture and one button. The rest of the card opens from the bottom. */
export function Tile({ name, picture, big, sub, button, pressed, disabled, color, act, children }: Props) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <section className="card widget tile" aria-labelledby={id}>
      <h2 id={id}>{name}</h2>
      <button className="tile-now" aria-label={`${name}, details`} aria-describedby={`${id}now`} onClick={() => setOpen(true)}>
        {picture}
        <span id={`${id}now`}><b>{big}</b>{sub && <span className="sub">{sub}</span>}</span>
      </button>
      <button className="btn" aria-pressed={pressed} disabled={disabled} style={color ? { background: `var(--${color}-text)`, color: 'var(--on-acc)' } : undefined} onClick={act ?? (() => setOpen(true))}>{button}</button>
      {open && <Sheet label={name} onClose={() => setOpen(false)}>{children(() => setOpen(false))}</Sheet>}
    </section>
  );
}
