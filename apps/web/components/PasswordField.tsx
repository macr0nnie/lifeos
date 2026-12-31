'use client';
import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

/** A password that can be shown while typing. */
export function PasswordField({ label, ...input }: { label: string } & Omit<React.ComponentProps<'input'>, 'type' | 'className'>) {
  const [shown, setShown] = useState(false);
  const Icon = shown ? EyeOff : Eye;
  return (
    <div className="pw">
      <label className="stack">
        <span className="lab">{label}</span>
        <input {...input} className="field" type={shown ? 'text' : 'password'} autoCapitalize="none" spellCheck={false} maxLength={128} />
      </label>
      <button type="button" className="btn g i" aria-label="Show what I type" aria-pressed={shown} title={shown ? 'Hide' : 'Show'} onClick={() => setShown(!shown)}><Icon size={16} /></button>
    </div>
  );
}
