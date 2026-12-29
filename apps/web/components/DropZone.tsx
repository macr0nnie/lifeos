'use client';
import { useState, type ReactNode } from 'react';
import { Upload } from 'lucide-react';

/** Takes dropped files anywhere on it. `above` puts the button over the content instead of under it. */
export function DropZone({ onFiles, accept, label, above, children }: { onFiles: (f: FileList) => void; accept?: string; label: string; above?: boolean; children?: ReactNode }) {
  const [over, setOver] = useState(false);
  return (
    <div className="dropzone" data-above={above || undefined} data-over={over || undefined} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); if (e.dataTransfer.files.length) onFiles(e.dataTransfer.files); }}>
      {!above && children}
      <label className="drop-label">
        <Upload size={16} aria-hidden /> <b>{label}</b>
        <input type="file" multiple accept={accept} className="sr-only" onChange={(e) => { if (e.target.files?.length) onFiles(e.target.files); e.target.value = ''; }} />
      </label>
      {above && children}
    </div>
  );
}
