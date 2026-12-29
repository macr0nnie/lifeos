'use client';
import { useState, useSyncExternalStore, type FormEvent } from 'react';
import { api } from '@/lib/client-api';
import { signIn } from '@/lib/passkey';

const KEY = 'lifeos-username';
const never = () => () => {};

/** Username and password, or a passkey. The browser offers to save the password; LifeOS only remembers the username here. */
export function SignInForm({ run, busy }: { run: (steps: () => Promise<void>) => Promise<void>; busy: boolean }) {
  const last = useSyncExternalStore(never, () => localStorage.getItem(KEY) ?? '', () => '');
  const [typed, setTyped] = useState<string>();
  const [remember, setRemember] = useState(true);
  const username = typed ?? last;

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const password = new FormData(e.currentTarget).get('password');
    void run(async () => {
      await api('/auth/password/login', { method: 'POST', body: { username, password, remember }, idempotent: false });
      if (remember) localStorage.setItem(KEY, username);
      else localStorage.removeItem(KEY);
    });
  };

  return (
    <form className="sign-in" onSubmit={submit}>
      <label className="stack">
        <span className="lab">Username</span>
        <input className="field" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required maxLength={64} value={username} onChange={(e) => setTyped(e.target.value)} />
      </label>
      <label className="stack">
        <span className="lab">Password</span>
        <input className="field" name="password" type="password" autoComplete="current-password" required maxLength={128} />
      </label>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
        <span>Remember me on this device</span>
      </label>
      {!remember && <span className="sub">You’ll be signed out when you close the browser, or after a day.</span>}
      <button className="btn p" disabled={busy}>Sign in</button>
      <button type="button" className="btn" disabled={busy} onClick={() => void run(() => signIn(remember))}>Sign in with a passkey</button>
    </form>
  );
}
