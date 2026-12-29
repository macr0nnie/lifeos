'use client';
import { useState } from 'react';
import { Copy, Download } from 'lucide-react';

/** A recovery key that was just made. LifeOS can't show it again. */
export function RecoveryKey({ value }: { value: string }) {
  const [note, setNote] = useState('');
  const file = `data:text/plain;charset=utf-8,${encodeURIComponent(`LifeOS recovery key\n\n${value}\n\nIf you can't sign in, choose "I can't sign in" on the sign-in page and type this key. It works once.\n`)}`;
  return (
    <>
      <div className="w-row" style={{ flexWrap: 'wrap' }}>
        <input className="field m" style={{ flex: 1, minWidth: 220 }} readOnly aria-label="Recovery key" value={value} onFocus={(e) => e.target.select()} />
        <button type="button" className="btn" onClick={() => void navigator.clipboard.writeText(value).then(() => setNote('Copied'), () => setNote('Select the key and copy it by hand'))}><Copy size={14} /> Copy</button>
        <a className="btn" style={{ textDecoration: 'none' }} href={file} download="lifeos-recovery-key.txt"><Download size={14} /> Save as a file</a>
      </div>
      <span className="sub" aria-live="polite">{note || 'It is shown only now and works once. To use it, choose “I can’t sign in” on the sign-in page.'}</span>
    </>
  );
}
