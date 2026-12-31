'use client';
import { useState } from 'react';

// A title you click to rename: Enter or leaving the field saves, Escape cancels, an empty title is ignored.
// `opens`: a finger opens the item it sits in instead, and the name is changed there.
// Pressing it and moving still drags whatever it sits in; only a plain click renames.
export function InlineTitle({ value, onSave, label, className = '', startEditing = false, placeholder, onClose, opens = false }: { value: string; onSave: (title: string) => void; label: string; className?: string; startEditing?: boolean; placeholder?: string; onClose?: () => void; opens?: boolean }) {
  const [draft, setDraft] = useState<string | null>(startEditing ? value : null);
  if (draft === null) {
    return (
      <button type="button" className={`inline-title ${className}`} title="Click to rename"
        onClick={(e) => { if (opens && matchMedia('(hover: none)').matches) return; e.stopPropagation(); setDraft(value); }}>
        {value}
      </button>
    );
  }
  const save = () => {
    const title = draft.trim();
    setDraft(null);
    if (title && title !== value) onSave(title);
    onClose?.();
  };
  return (
    <input className={`inline-title-input ${className}`} aria-label={label} value={draft} placeholder={placeholder} autoFocus maxLength={300}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setDraft(e.target.value)}
      onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}
      onBlur={save}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') { setDraft(null); onClose?.(); }
      }} />
  );
}
