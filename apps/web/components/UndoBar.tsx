'use client';
import { useEffect, useSyncExternalStore } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { clearHistory, getToast, hasPending, redo, subscribe, undo } from '@/lib/undo';
import { ModKey } from './ModKey';

// Typing keeps the browser's own undo; everywhere else Ctrl+Z / Cmd+Z undoes the last change.
export const typing = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement ||
    (t instanceof HTMLInputElement && !['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file'].includes(t.type)));

export function UndoBar() {
  const toast = useSyncExternalStore(subscribe, getToast, () => null);
  const path = usePathname();
  const router = useRouter();

  // The next page can load before a waiting delete has reached the server, so it is read again after.
  useEffect(() => () => { if (hasPending()) void clearHistory().then(router.refresh); else void clearHistory(); }, [path, router]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || typing(e.target)) return;
      const key = e.key.toLowerCase();
      if (key === 'z' || key === 'y') {
        e.preventDefault();
        if (key === 'y' || e.shiftKey) redo();
        else undo();
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pagehide', clearHistory);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('pagehide', clearHistory); };
  }, []);

  return (
    <div className="undo-toast" aria-live="polite" data-open={toast ? true : undefined}>
      {toast && (
        <>
          <span>{toast.text}</span>
          {toast.button && <button className="btn sm" onClick={toast.button === 'Undo' ? undo : redo}>{toast.button}</button>}
          {toast.button && <ModKey k={toast.button === 'Undo' ? 'Z' : '⇧Z'} />}
        </>
      )}
    </div>
  );
}
