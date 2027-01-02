import type { ReactNode } from 'react';

/** What belongs in an empty place, with one button to start: it runs `onStart`, or puts the cursor in the field with the id `field`. */
export function Empty({ start, field, onStart, children }: { start: string; field?: string; onStart?: () => void; children: ReactNode }) {
  return (
    <div className="empty-place">
      <p>{children}</p>
      <button type="button" className="btn" onClick={() => (field ? document.getElementById(field)?.focus() : onStart?.())}>{start}</button>
    </div>
  );
}
