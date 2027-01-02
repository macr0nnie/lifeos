'use client';
import { useEffect, useRef, useState } from 'react';
import { dayOfYear, isoWeek, showsPage, type InboxItem } from '@lifeos/shared';
import { useAppSettings } from '@/lib/app-settings';
import { api } from '@/lib/client-api';
import { reviewName } from '@/lib/nav';
import { useToday } from '@/lib/today';
import { ModKey } from './ModKey';
import { SaveStatus } from './SaveStatus';
import { Search } from './Search';
import { ShortcutHelp } from './ShortcutHelp';

export const INBOX_EVENT = 'lifeos:inbox';

export function TopBar() {
  // The browser's own date, so it never shows the server's time zone.
  const today = useToday();
  const { app } = useAppSettings();
  const date = today ? new Date(`${today}T12:00:00`) : null;
  const bar = useRef<HTMLElement>(null);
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

  useEffect(() => {
    let last = scrollY;
    const onScroll = () => {
      if (Math.abs(scrollY - last) < 8) return;
      bar.current?.toggleAttribute('data-away', scrollY > last && scrollY > 80);
      last = scrollY;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  async function catchIt(e: React.FormEvent) {
    e.preventDefault();
    const text = thought.trim();
    if (!text) return;
    setThought('');
    try {
      const item = await api<InboxItem>('/inbox', { method: 'POST', body: { id: crypto.randomUUID(), text } });
      window.dispatchEvent(new CustomEvent(INBOX_EVENT, { detail: item }));
      setNote(app.plain && !showsPage(app, 'reset') ? 'Caught. To sort it, add the Weekly review page.' : `Caught. Sort it in ${reviewName(app)}.`);
    } catch (err) {
      setThought(text);
      setNote(err instanceof Error ? err.message : 'That did not save');
    }
    setTimeout(() => setNote(''), 2500);
  }

  return (
    <header ref={bar} className="top">
      <div className="top-date" style={{ display: 'flex', flexDirection: 'column', marginRight: 8, minHeight: 36, whiteSpace: 'nowrap' }}>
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
        <ModKey k="J" />
      </form>
      <span aria-live="polite" className="sub" style={{ fontSize: 12 }}>{note}</span>
      <span style={{ flex: 1 }} />
      <SaveStatus />
      <Search />
      <ShortcutHelp />
    </header>
  );
}
