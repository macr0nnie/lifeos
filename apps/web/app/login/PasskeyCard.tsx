'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { KeyRound } from 'lucide-react';
import { makePasskey } from '@/lib/passkey';
import { SignInForm } from '@/components/SignInForm';

export function PasskeyCard({ firstRun }: { firstRun: boolean }) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run(steps: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await steps();
      router.replace('/');
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card" style={{ width: 380, maxWidth: '100%' }} aria-labelledby="login-title">
      <div className="brand" style={{ padding: 0 }}><KeyRound size={18} /> LifeOS</div>
      <h1 id="login-title" style={{ fontSize: 22 }}>{firstRun ? 'Set up LifeOS' : 'Welcome back'}</h1>
      <p className="sub" style={{ margin: 0 }}>
        {firstRun ? 'Create a passkey on this device. You can add a username and password afterwards.' : 'Sign in with your password or a passkey.'}
      </p>
      {firstRun && (
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span className="lab">Your name</span>
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="Me" />
        </label>
      )}
      {firstRun ? <button className="btn p" onClick={() => void run(() => makePasskey({ displayName: name.trim() || 'Me' }))} disabled={busy}>Create passkey</button> : <SignInForm run={run} busy={busy} />}
      {error && <p className="err" role="alert" style={{ margin: 0 }}>{error}</p>}
    </section>
  );
}
