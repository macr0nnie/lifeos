'use client';
import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

/** Rises from the bottom above everything else. Escape, Back, the cross or a tap beside it closes it. */
export function Sheet({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current!.showModal(); }, []);
  return (
    <dialog ref={dialog} className="bottom-sheet" aria-label={label} onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
      <div className="bottom-sheet-in">
        <button className="btn g i" aria-label="Close" onClick={() => dialog.current!.close()}><X size={16} /></button>
        {children}
      </div>
    </dialog>
  );
}
