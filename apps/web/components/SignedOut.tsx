'use client';
import { useEffect, useState } from 'react';
import { SIGNED_OUT_EVENT } from '@/lib/client-api';
import { signIn } from '@/lib/passkey';
import { SignInForm } from './SignInForm';

// Signing in here instead of on /login keeps everything typed on the page.
export function SignedOut() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [typing, setTyping] = useState(false);

  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(SIGNED_OUT_EVENT, show);
    return () => window.removeEventListener(SIGNED_OUT_EVENT, show);
  }, []);

  async function submit(steps: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await steps();
      setOpen(false);
      setTyping(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  if (!open) return null;
  return (
    <div className="signed-out" role="alert">
      <span>You&apos;re signed out, so changes aren&apos;t saved. Sign in, then try again.{error && <span className="err"> {error}</span>}</span>
      {typing ? <SignInForm run={submit} busy={busy} /> : (
        <>
          <button className="btn p sm" onClick={() => void submit(() => signIn())} disabled={busy}>Sign in</button>
          <button className="btn sm" onClick={() => setTyping(true)} disabled={busy}>Use my password</button>
        </>
      )}
    </div>
  );
}
