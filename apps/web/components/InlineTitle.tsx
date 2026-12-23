'use client';
import { useState } from 'react';

// A title you click to rename: Enter or leaving the field saves, Escape cancels, an empty title is ignored.
export function InlineTitle({ value, onSave, label, className = '' }: { value: string; onSave: (title: string) => void; label: string; className?: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  if (draft === null) {
    return (
      <button type="button" className={`inline-title ${className}`} title="Click to rename"
        onClick={(e) => { e.stopPropagation(); setDraft(value); }} onPointerDown={(e) => e.stopPropagation()}>
        {value}
      </button>
    );
  }
  const save = () => {
    const title = draft.trim();
    setDraft(null);
    if (title && title !== value) onSave(title);
  };
  return (
    <input className={`inline-title-input ${className}`} aria-label={label} value={draft} autoFocus maxLength={300}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setDraft(e.target.value)}
      onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}
      onBlur={save}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') setDraft(null);
      }} />
  );
}
