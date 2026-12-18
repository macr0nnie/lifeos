'use client';
import { useSyncExternalStore } from 'react';
import { Search } from 'lucide-react';
import { dayOfYear, isoWeek, localToday } from '@lifeos/shared';

const noSubscribe = () => () => {};

export function TopBar() {
  // The browser's own date, so it never shows the server's time zone.
  const today = useSyncExternalStore(noSubscribe, () => localToday(), () => null);
  const date = today ? new Date(`${today}T12:00:00`) : null;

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
