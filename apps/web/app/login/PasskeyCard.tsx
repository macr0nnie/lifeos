'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { KeyRound } from 'lucide-react';
import { api } from '@/lib/client-api';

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

  const createPasskey = () =>
    run(async () => {
      const displayName = name.trim() || 'Me';
      const options = await api<Parameters<typeof startRegistration>[0]['optionsJSON']>('/auth/register/options', { method: 'POST', body: { displayName } });
      const response = await startRegistration({ optionsJSON: options });
      await api('/auth/register/verify', { method: 'POST', body: { displayName, response } });
    });

  const signIn = () =>
    run(async () => {
      const options = await api<Parameters<typeof startAuthentication>[0]['optionsJSON']>('/auth/login/options', { method: 'POST' });
      const response = await startAuthentication({ optionsJSON: options });
      await api('/auth/login/verify', { method: 'POST', body: { response } });
    });

  return (
    <section className="card" style={{ width: 380 }} aria-labelledby="login-title">
      <div className="brand" style={{ padding: 0 }}><KeyRound size={18} /> LifeOS</div>
      <h1 id="login-title" style={{ fontSize: 22 }}>{firstRun ? 'Set up LifeOS' : 'Welcome back'}</h1>
      <p className="sub" style={{ margin: 0 }}>
        {firstRun ? 'Create a passkey on this device. It is the only way in; there is no password.' : 'Sign in with your passkey.'}
      </p>
      {firstRun && (
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span className="lab">Your name</span>
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="Me" />
        </label>
      )}
      <button className="btn p" onClick={firstRun ? createPasskey : signIn} disabled={busy}>
        {firstRun ? 'Create passkey' : 'Sign in with a passkey'}
      </button>
      {error && <p className="err" role="alert" style={{ margin: 0 }}>{error}</p>}
    </section>
  );
}
