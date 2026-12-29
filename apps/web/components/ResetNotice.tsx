'use client';
import { useState } from 'react';
import Link from 'next/link';
import { KeyRound } from 'lucide-react';
import { api } from '@/lib/client-api';

/** Tells someone that the owner made a link that opens their account. */
export function ResetNotice({ at }: { at: string }) {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  return (
    <p className="backup-warning" role="status">
      <KeyRound size={16} aria-hidden />
      <span style={{ flex: 1 }}><b>A reset link was made for your account</b> by the person who runs this LifeOS, on {new Date(at).toLocaleDateString('en', { month: 'long', day: 'numeric' })}. If you didn’t ask for it, ask them why and change your password in <Link href="/settings/account">Your account</Link>.</span>
      <button className="btn sm" onClick={() => void api('/account/reset-notice', { method: 'DELETE' }).then(() => setOpen(false), () => undefined)}>Got it</button>
    </p>
  );
}
