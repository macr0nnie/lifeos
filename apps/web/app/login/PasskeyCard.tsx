'use client';
import { useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import Link from 'next/link';
import { Brand } from '@/components/Brand';
import { api } from '@/lib/client-api';
import { useHydrated } from '@/lib/hydrated';
import { makePasskey } from '@/lib/passkey';
import { PasswordFields } from '@/components/PasswordFields';
import { SignInForm } from '@/components/SignInForm';

// An invite link carries its key after the #, which browsers never send to a server.
const onHash = (changed: () => void) => { window.addEventListener('hashchange', changed); return () => window.removeEventListener('hashchange', changed); };

export function PasskeyCard({ firstRun,googleLogin=false,googleFailed=false }: { firstRun: boolean;googleLogin?:boolean;googleFailed?:boolean }) {
  const submitting = useRef(false);
  const [name, setName] = useState('');
  const hash = new URLSearchParams(useSyncExternalStore(onHash, () => window.location.hash.slice(1), () => ''));
  const reset = hash.get('reset');
  const invited = reset ?? hash.get('key');
  const [typed, setKey] = useState<string | null>(); // null: signing in instead
  const key = typed === undefined ? invited : typed;
  const [lostKey, setLost] = useState<boolean>();
  const lost = lostKey ?? reset !== null;
  const recovering = !firstRun && lost;
  const resetting = recovering && reset !== null && key === reset;
  const joining = !firstRun && !lost && key !== null;
  const [choice, setWithPassword] = useState<boolean>();
  const withPassword = choice ?? resetting;
  const [busy, setBusy] = useState(false);
  const hydrated = useHydrated();
  const unavailable = busy || !hydrated;
  const [error, setError] = useState(googleFailed?'Google sign-in did not finish. Try again or use your password or passkey.':'');
  const [destination, setDestination] = useState<string>();

  async function run(steps: () => Promise<void>, next = '/') {
    if (unavailable || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError('');
    try {
      await steps();
    } catch (e) {
      setError((e as { details?: { message: string }[] }).details?.[0]?.message ?? (e instanceof Error ? e.message : 'Something went wrong'));
      submitting.current = false;
      setBusy(false);
      return;
    }
    setDestination(next);
    // Read the new session on the server; the two client-side navigation calls can race.
    window.location.replace(next);
  }

  async function google(key?:string) {
    if(unavailable || submitting.current)return;
    submitting.current=true;setBusy(true);setError('');
    try {const {url}=await api<{url:string}>('/auth/google/start',{method:'POST',body:{mode:key?'join':'login',...(key&&{key})},idempotent:false});window.location.assign(url);}
    catch(e){setError((e as Error).message);submitting.current=false;setBusy(false);}
  }
  const making = firstRun || joining || recovering;
  const who = { displayName: name.trim() || 'Me', ...(recovering ? { key: key ?? '', recover: true } : joining ? { key: key ?? '' } : {}) };
  const next = recovering ? '/settings/account' : '/'; // a new account starts with the welcome; a recovered one needs a new recovery key
  const create = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    void run(async () => {
      if (!withPassword) return makePasskey(who);
      if (form.get('new') !== form.get('again')) throw new Error('The two passwords are not the same');
      await api('/auth/password/register', { method: 'POST', body: { ...who, username: form.get('username'), password: form.get('new') }, idempotent: false });
    }, next);
  };

  return (
    <section className="card" style={{ width: 380, maxWidth: '100%' }} aria-labelledby="login-title">
      <Brand style={{ padding: 0 }} />
      <h1 id="login-title" style={{ fontSize: 22 }}>{firstRun ? 'Set up LifeOS' : resetting ? 'Choose a new password' : recovering ? 'Get back in' : joining ? 'Join LifeOS' : 'Welcome back'}</h1>
      <p className="sub" style={{ margin: 0 }}>
        {firstRun ? 'Create a passkey on this device, or choose a username and password.' : resetting ? 'You opened a reset link. Your old password and passkeys stop working and your other devices are signed out.' : recovering ? 'Your recovery key lets you make a new passkey or password. Your old ones stop working and your other devices are signed out.' : joining ? 'Your key makes you an account of your own, with a passkey on this device or a username and password.' : 'Sign in with your password or a passkey.'}
      </p>
      {!making && <SignInForm run={run} busy={unavailable} />}
      {!making && googleLogin && <button className="btn" disabled={unavailable} onClick={()=>void google()}>Continue with Google</button>}
      {making && (
        <form style={{ display: 'grid', gap: 12 }} onSubmit={create}>
          {!firstRun && !resetting && (
            <label className="stack">
              <span className="lab">{recovering ? 'Your recovery key' : 'Your key'}</span>
              <input className="field" required value={key ?? ''} onChange={(e) => setKey(e.target.value)} placeholder="ABCDE-FGHJK-LMNPQ-RSTUV" autoComplete="off" spellCheck={false} />
            </label>
          )}
          {!recovering && (
            <label className="stack">
              <span className="lab">Your name</span>
              <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="Me" />
            </label>
          )}
          {withPassword && <PasswordFields />}
          {joining && <p className="sub" style={{ margin: 0 }}>Other people here can’t see what you save. The person who runs this LifeOS could, because they run the database.</p>}
          {joining && googleLogin && <button type="button" className="btn p" disabled={unavailable||!key?.trim()} onClick={()=>void google(key??undefined)}>Join with Google</button>}
          <button className="btn p" disabled={unavailable}>{withPassword ? (recovering ? 'Save password' : 'Create account') : 'Create passkey'}</button>
          <button type="button" className="btn" disabled={unavailable} onClick={() => { setError(''); setWithPassword(!withPassword); }}>{withPassword ? 'Use a passkey instead' : 'Use a password instead'}</button>
        </form>
      )}
      {!firstRun && <button className="btn g" disabled={unavailable} onClick={() => { setError(''); setLost(false); setKey(making ? null : ''); }}>{making ? 'I already have an account' : 'I have a key to join'}</button>}
      {!making && <button className="btn g" disabled={unavailable} onClick={() => { setError(''); setKey(''); setLost(true); }}>I can’t sign in</button>}
      {!making && <span className="sub">No recovery key? Ask the person who runs this LifeOS for a reset link.</span>}
      <Link className="sub" href="/privacy">What happens with your data</Link>
      {busy && !destination && <p className="sub" role="status">Working on your sign-in. This may take a moment.</p>}
      {destination && <p className="sub" role="status">Signed in. Opening LifeOS. <a href={destination}>Continue</a> if the page does not open.</p>}
      {error && <p className="err" role="alert" style={{ margin: 0 }}>{error}</p>}
    </section>
  );
}
