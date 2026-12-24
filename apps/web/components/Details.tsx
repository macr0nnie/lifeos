'use client';
import { useLayoutEffect, useRef, type ReactNode } from 'react';

// A centred window for one item. Mount it to open, unmount it to close; Escape or a click outside calls onClose.
// The page behind can't be reached while it is open, so the page's toast is passed in and shows inside.
export function Details({ label, onClose, toast, children }: { label: string; onClose: () => void; toast: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    return () => dialog.close(); // gives focus back to what opened it
  }, []);
  return (
    <dialog ref={ref} className="details" aria-label={label} onClose={(e) => { if (!e.currentTarget.open) onClose(); }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
      <div className="inner">{children}{toast}</div>
    </dialog>
  );
}
