'use client';
import type { EventSlot } from '@lifeos/shared';
import { useKeyboard } from '@/lib/phone';

export interface Slot extends EventSlot { left: number; top: number }

interface Props { slot: Slot; when: string; typed: boolean; named: boolean; title: string; onTitle: (title: string) => void; onSave: () => void; onMore: () => void; onClose: () => void }

// A name and Enter is all a new event needs. Left empty, it goes away by itself; with text it stays until saved or cancelled.
export function QuickEvent({ slot, when, typed, named, title, onTitle, onSave, onMore, onClose }: Props) {
  useKeyboard();
  return (
    <form className="quick-event" aria-label="Quick event" style={{ left: slot.left, top: slot.top }}
      onSubmit={(e) => { e.preventDefault(); if (named) onSave(); }}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}
      onBlur={(e) => { if (!title.trim() && !e.currentTarget.contains(e.relatedTarget)) onClose(); }}>
      <input className="field" aria-label="Event name" autoFocus required maxLength={300} placeholder="What's happening?" value={title}
        onFocus={(e) => e.currentTarget.setSelectionRange(title.length, title.length)} onChange={(e) => onTitle(e.target.value)} />
      <span className="sub" data-typed={typed || undefined} aria-live="polite">{when}</span>
      {title.trim() && !named ? <span className="sub">Give it a name too.</span>
        : !title && <span className="sub">You can type the time too: <span className="m">Dentist fri 3pm</span></span>}
      <div className="quick-acts">
        <button type="submit" className="btn p sm">Save</button>
        <button type="button" className="btn g sm" onClick={onMore}>More options</button>
        <button type="button" className="btn g sm" onClick={onClose}>Cancel</button>
      </div>
    </form>
  );
}
