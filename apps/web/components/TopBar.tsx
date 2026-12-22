'use client';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Search } from 'lucide-react';
import { dayOfYear, isoWeek, localToday, type InboxItem } from '@lifeos/shared';
import { api } from '@/lib/client-api';

const noSubscribe = () => () => {};
export const INBOX_EVENT = 'lifeos:inbox';

export function TopBar() {
  // The browser's own date, so it never shows the server's time zone.
  const today = useSyncExternalStore(noSubscribe, () => localToday(), () => null);
  const date = today ? new Date(`${today}T12:00:00`) : null;
  const input = useRef<HTMLInputElement>(null);
  const [thought, setThought] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  async function catchIt(e: React.FormEvent) {
    e.preventDefault();
    const text = thought.trim();
    if (!text) return;
    setThought('');
    try {
      const item = await api<InboxItem>('/inbox', { method: 'POST', body: { id: crypto.randomUUID(), text } });
      window.dispatchEvent(new CustomEvent(INBOX_EVENT, { detail: item }));
      setNote('Caught. Sort it in Reset.');
    } catch (err) {
      setThought(text);
      setNote(err instanceof Error ? err.message : 'That did not save');
    }
    setTimeout(() => setNote(''), 2500);
  }

  return (
    <header className="top">
      <div style={{ display: 'flex', flexDirection: 'column', marginRight: 8, minHeight: 36 }}>
        {date && today && (
          <>
            <b style={{ fontSize: 14 }}>{date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</b>
            <span className="sub m" style={{ fontSize: 11 }}>week {isoWeek(today)} · day {dayOfYear(today)}</span>
          </>
        )}
      </div>
      <form className="search catch" onSubmit={catchIt}>
        <label style={{ flex: 1, display: 'flex' }}>
          <span className="sr-only">Catch a thought</span>
          <input ref={input} value={thought} onChange={(e) => setThought(e.target.value)} placeholder="Catch a thought, sort it later" />
        </label>
        <kbd>⌘J</kbd>
      </form>
      <span aria-live="polite" className="sub" style={{ fontSize: 12 }}>{note}</span>
      <span style={{ flex: 1 }} />
      {/* Search arrives once there is more than one page of things to search. */}
      <label className="search" title="Search is not built yet">
        <Search size={14} />
        <span className="sr-only">Search</span>
        <input placeholder="Search" disabled />
        <kbd>⌘K</kbd>
      </label>
    </header>
  );
}
