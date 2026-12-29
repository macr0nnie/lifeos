'use client';
import { useState, type ReactNode } from 'react';
import { Upload } from 'lucide-react';

type OnFiles = (f: FileList) => void;

/** Takes files dropped anywhere on it. */
export function DropArea({ onFiles, className, children }: { onFiles: OnFiles; className: string; children: ReactNode }) {
  const [over, setOver] = useState(false);
  return (
    <div className={className} data-over={over || undefined} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); if (e.dataTransfer.files.length) onFiles(e.dataTransfer.files); }}>
      {children}
    </div>
  );
}

export function FileButton({ onFiles, accept, label }: { onFiles: OnFiles; accept?: string; label: string }) {
  return (
    <label className="drop-label">
      <Upload size={16} aria-hidden /> <b>{label}</b>
      <input type="file" multiple accept={accept} className="sr-only" onChange={(e) => { if (e.target.files?.length) onFiles(e.target.files); e.target.value = ''; }} />
    </label>
  );
}

export function DropZone({ children, ...button }: { onFiles: OnFiles; accept?: string; label: string; children?: ReactNode }) {
  return <DropArea className="dropzone" onFiles={button.onFiles}>{children}<FileButton {...button} /></DropArea>;
}
