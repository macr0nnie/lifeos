import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

/** A card's title with its icon on a tint of `color`, a quiet note, and any buttons at the end. */
export function CardHead({ id, icon: Icon, color, title, note, children }: { id: string; icon: LucideIcon; color: string; title: ReactNode; note?: ReactNode; children?: ReactNode }) {
  return (
    <div className="w-head">
      <span className="w-icon" style={{ color: `var(--${color})`, background: `color-mix(in srgb, var(--${color}) 18%, transparent)` }} aria-hidden><Icon size={16} /></span>
      <h2 id={id}>{title}</h2>
      <span className="sub">{note}</span>
      {children}
    </div>
  );
}
