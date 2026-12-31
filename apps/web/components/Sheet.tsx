'use client';
import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

/** Rises from the bottom above everything else. Escape, Back, the cross or a tap beside it closes it. */
export function Sheet({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    // The keyboard covers the bottom of the screen, so the sheet sits on top of it.
    const view = window.visualViewport;
    const lift = () => { el.style.marginBottom = `${Math.max(0, window.innerHeight - view!.height - view!.offsetTop)}px`; el.style.maxHeight = `${view!.height * 0.85}px`; };
    view?.addEventListener('resize', lift);
    return () => view?.removeEventListener('resize', lift);
  }, []);
  return (
    <dialog ref={dialog} className="bottom-sheet" aria-label={label} onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
      <div className="bottom-sheet-in">
        {children}
        <button className="btn g i sheet-close" aria-label="Close" onClick={() => dialog.current!.close()}><X size={16} /></button>
      </div>
    </dialog>
  );
}
