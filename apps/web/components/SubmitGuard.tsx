'use client';
import { useEffect } from 'react';

// The same form sent again with the same values within a moment is a double click or a double Enter:
// drop it, so it never creates the same thing twice. Quick entries with new text still go through.
// shortcut: time-based, not tied to when the save finishes; a form whose save takes longer than this can still be sent twice.
const WINDOW_MS = 1000;

export function SubmitGuard() {
  useEffect(() => {
    const last = new WeakMap<HTMLFormElement, { at: number; values: string }>();
    const onSubmit = (e: SubmitEvent) => {
      const form = e.target;
      if (!(form instanceof HTMLFormElement)) return;
      const values = [...form.elements].map((el) => (el as HTMLInputElement).value ?? '').join('\u0000');
      const now = performance.now();
      const prev = last.get(form);
      if (prev && prev.values === values && now - prev.at < WINDOW_MS) {
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      last.set(form, { at: now, values });
    };
    window.addEventListener('submit', onSubmit, true);
    return () => window.removeEventListener('submit', onSubmit, true);
  }, []);
  return null;
}
