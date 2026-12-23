'use client';
import { useEffect, useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import { clearHistory, getToast, redo, subscribe, undo } from '@/lib/undo';

// Typing keeps the browser's own undo; everywhere else Ctrl+Z / Cmd+Z undoes the last change.
export const typing = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement ||
    (t instanceof HTMLInputElement && !['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file'].includes(t.type)));

export function UndoBar() {
  const toast = useSyncExternalStore(subscribe, getToast, () => null);
  const path = usePathname();

  useEffect(() => () => void clearHistory(), [path]);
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
          {toast.button && <kbd>{/Mac|iP/.test(navigator.platform) ? '⌘' : 'Ctrl '}{toast.button === 'Undo' ? 'Z' : '⇧Z'}</kbd>}
        </>
      )}
    </div>
  );
}
