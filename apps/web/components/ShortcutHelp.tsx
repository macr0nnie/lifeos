'use client';
import { useEffect, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { Keyboard, X } from 'lucide-react';
import { useAppSettings } from '@/lib/app-settings';
import { pagesFor } from '@/lib/nav';
import { typing } from './UndoBar';

const GO_MS = 1500;

const HELP: [string, [string, string][]][] = [
  ['Everywhere', [['Ctrl/⌘ K', 'Search'], ['Ctrl/⌘ Z', 'Undo'], ['Ctrl/⌘ Shift Z', 'Redo'], ['Ctrl/⌘ J', 'Catch a thought'], ['?', 'This list']]],
  ['Point at a task or event, then', [['R or F2', 'Rename'], ['X', 'Finish the task'], ['S', 'Move the task to tomorrow (Home, Tasks)'], ['Delete', 'Delete; a planned task only loses its time']]],
  ['Home', [['N', 'New task'], ['C', 'New event']]],
  ['Tasks', [['N', 'New task'], ['T', 'Move the task to today'], ['1 – 6', 'Switch view'], ['Esc', 'Close the panel']]],
  ['Calendar', [['C', 'New event'], ['T', 'Today'], ['W M A', 'Week, month, agenda'], ['J K', 'Later, earlier'], ['Alt arrows', 'Move the focused item'], ['Esc', 'Close the panel']]],
];

// The list of shortcuts, and "G, then a letter" to open a page.
export function ShortcutHelp() {
  const router = useRouter();
  const { app } = useAppSettings();
  const pages = useMemo(() => pagesFor(app), [app]);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    let goUntil = 0;
    // Capture, so the letter after G and keys pressed over the open list never reach the page's own shortcuts.
    const onKey = (e: KeyboardEvent) => {
      if (dialog.current?.open) return e.stopPropagation();
      if (e.metaKey || e.ctrlKey || e.altKey || e.key === 'Shift' || typing(e.target)) return;
      const key = e.key.toLowerCase();
      const page = performance.now() < goUntil && pages.find((p) => p.go === key);
      goUntil = !page && key === 'g' ? performance.now() + GO_MS : 0;
      if (page) router.push(page.href);
      else if (key === '?') dialog.current?.showModal();
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [router, pages]);

  return (
    <>
      <button className="btn g i keys-btn" aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)" onClick={() => dialog.current?.showModal()}><Keyboard size={16} /></button>
      <dialog ref={dialog} className="keys" aria-labelledby="h-keys" onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
        <div className="keys-in">
          <div className="keys-head"><h2 id="h-keys">Keyboard shortcuts</h2><button className="btn g i" aria-label="Close" onClick={() => dialog.current?.close()}><X size={16} /></button></div>
          <div className="keys-cols">
            {[...HELP, ['Go to a page: G, then', pages.map((p) => [p.go.toUpperCase(), p.label])] as (typeof HELP)[number]].map(([title, rows]) => (
              <section key={title}>
                <h3 className="lab">{title}</h3>
                <dl>{rows.map(([k, what]) => <div key={k}><dt><kbd>{k}</kbd></dt><dd>{what}</dd></div>)}</dl>
              </section>
            ))}
          </div>
        </div>
      </dialog>
    </>
  );
}
