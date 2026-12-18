'use client';
import { useEffect, useRef } from 'react';
import { PenLine } from 'lucide-react';

export function TopBar({ name }: { name: string }) {
  const capture = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        capture.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <header className="top">
      <div style={{ display: 'flex', flexDirection: 'column', marginRight: 8 }}>
        <b style={{ fontSize: 14 }}>{today}</b>
        <span className="sub" style={{ fontSize: 12 }}>Signed in as {name}</span>
      </div>
      <span style={{ flex: 1 }} />
      {/* The inbox behind this box arrives with the Reset page (milestone 4). */}
      <label className="capture" title="The inbox arrives with the Reset page">
        <PenLine size={14} />
        <input ref={capture} placeholder="Catch a thought, sort it later" aria-label="Catch a thought" disabled />
        <kbd>⌘J</kbd>
      </label>
    </header>
  );
}
