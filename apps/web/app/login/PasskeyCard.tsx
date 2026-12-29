'use client';
import { useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { startRegistration } from '@simplewebauthn/browser';
import { KeyRound } from 'lucide-react';
import { api } from '@/lib/client-api';
import { signIn } from '@/lib/passkey';

// An invite link carries its key after the #, which browsers never send to a server.
const onHash = (changed: () => void) => { window.addEventListener('hashchange', changed); return () => window.removeEventListener('hashchange', changed); };

export function PasskeyCard({ firstRun }: { firstRun: boolean }) {
  const router = useRouter();
  const [name, setName] = useState('');
  const invited = useSyncExternalStore(onHash, () => new URLSearchParams(window.location.hash.slice(1)).get('key'), () => null);
  const [typed, setKey] = useState<string | null>(); // null: signing in instead
  const key = typed === undefined ? invited : typed;
  const [lost, setLost] = useState(false);
  const recovering = !firstRun && lost;
  const joining = !firstRun && !lost && key !== null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run(steps: () => Promise<void>, next = '/') {
    setBusy(true);
    setError('');
    try {
      await steps();
      router.replace(next);
      router.refresh();
    } catch (e) {
      setError((e as { details?: { message: string }[] }).details?.[0]?.message ?? (e instanceof Error ? e.message : 'Something went wrong'));
    } finally {
      setBusy(false);
    }
  }

  const createPasskey = () =>
    run(async () => {
      const displayName = name.trim() || 'Me';
      const invite = recovering ? { key: key ?? '', recover: true } : joining ? { key } : {};
      const options = await api<Parameters<typeof startRegistration>[0]['optionsJSON']>('/auth/register/options', { method: 'POST', body: { displayName, ...invite } });
      const response = await startRegistration({ optionsJSON: options });
      await api('/auth/register/verify', { method: 'POST', body: { displayName, response, ...invite } });
    }, joining || recovering ? '/settings/account' : '/'); // where they save a recovery key

  return (
    <section className="card" style={{ width: 380 }} aria-labelledby="login-title">
      <div className="brand" style={{ padding: 0 }}><KeyRound size={18} /> LifeOS</div>
      <h1 id="login-title" style={{ fontSize: 22 }}>{firstRun ? 'Set up LifeOS' : recovering ? 'Get back in' : joining ? 'Join LifeOS' : 'Welcome back'}</h1>
      <p className="sub" style={{ margin: 0 }}>
        {firstRun ? 'Create a passkey on this device. It is the only way in; there is no password.' : recovering ? 'Your recovery key makes a new passkey on this device. Your old passkeys stop working and your other devices are signed out.' : joining ? 'Your key makes you an account of your own. You sign in with a passkey on this device; there is no password.' : 'Sign in with your passkey.'}
      </p>
      {(joining || recovering) && (
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span className="lab">{recovering ? 'Your recovery key' : 'Your key'}</span>
          <input className="field" value={key ?? ''} onChange={(e) => setKey(e.target.value)} placeholder="ABCDE-FGHJK-LMNPQ-RSTUV" autoComplete="off" spellCheck={false} />
        </label>
      )}
      {(firstRun || joining) && (
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span className="lab">Your name</span>
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="Me" />
        </label>
      )}
      {joining && <p className="sub" style={{ margin: 0 }}>Other people here can’t see what you save. The person who runs this LifeOS could, because they run the database.</p>}
      <button className="btn p" onClick={firstRun || joining || recovering ? createPasskey : () => run(signIn)} disabled={busy || ((joining || recovering) && !key?.trim())}>
        {firstRun || joining || recovering ? 'Create passkey' : 'Sign in with a passkey'}
      </button>
      {!firstRun && <button className="btn g" disabled={busy} onClick={() => { setError(''); setLost(false); setKey(joining || recovering ? null : ''); }}>{joining || recovering ? 'I already have a passkey' : 'I have a key to join'}</button>}
      {!firstRun && !joining && !recovering && <button className="btn g" disabled={busy} onClick={() => { setError(''); setKey(''); setLost(true); }}>I lost my passkey</button>}
      {error && <p className="err" role="alert" style={{ margin: 0 }}>{error}</p>}
    </section>
  );
}
