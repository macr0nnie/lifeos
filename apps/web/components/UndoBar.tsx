'use client';
import { useEffect, useSyncExternalStore } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { clearHistory, getMessages, hasPending, noMessages, redo, subscribe, undo } from '@/lib/undo';
import { ModKey } from './ModKey';

// Typing keeps the browser's own undo; everywhere else Ctrl+Z / Cmd+Z undoes the last change.
export const typing = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement ||
    (t instanceof HTMLInputElement && !['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file'].includes(t.type)));

/** Where every message shows, one above the other. */
export const MESSAGES = 'messages';

export function UndoBar() {
  const messages = useSyncExternalStore(subscribe, getMessages, noMessages);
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
    <div className="messages" id={MESSAGES}>
      <div className="undo-toast" aria-live="polite">
        {messages.map((m, i) => (
          <div key={m.id} className="message">
            <span>{m.text}</span>
            {m.button && <button className="btn sm" onClick={m.run}>{m.button}</button>}
            {m.button && i === messages.length - 1 && <ModKey k={m.button === 'Undo' ? 'Z' : '⇧Z'} />}
          </div>
        ))}
      </div>
    </div>
  );
}
