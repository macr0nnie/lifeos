'use client';
import { useState, type FormEvent } from 'react';
import { api } from '@/lib/client-api';
import type { Account as Mine } from '@lifeos/shared';
import { askPasskey, makePasskey } from '@/lib/passkey';
import { PasswordFields } from '@/components/PasswordFields';
import { Toast } from '@/components/Toast';

type Proof = { password: string } | { response: Awaited<ReturnType<typeof askPasskey>> };

export function Account({ mine }: { mine: Mine }) {
  const [username, setUsername] = useState(mine.username);
  const [passkeys, setPasskeys] = useState(mine.passkeys);
  const [changing, setChanging] = useState(false);
  const [asking, setAsking] = useState<((proof: Proof) => Promise<void>) | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  async function run(job: () => Promise<void>) {
    setBusy(true);
    try { await job(); } catch (e) { setNotice((e as Error).message); }
    setBusy(false);
  }

  // This needs more than a signed-in browser: the current password, or the passkey when there is no password.
  const confirmed = (job: (proof: Proof) => Promise<void>) => {
    if (username) setAsking(() => job);
    else void run(async () => job({ response: await askPasskey() }));
  };
  const answer = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get('password'));
    void run(async () => {
      await asking!(password ? { password } : { response: await askPasskey() });
      setAsking(null);
    });
  };

  const savePassword = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    if (form.get('new') !== form.get('again')) return setNotice('The two passwords are not the same');
    const name = String(form.get('username')).trim().toLowerCase();
    confirmed(async (proof) => {
      await api('/account/password', { method: 'PUT', body: { ...proof, username: name, newPassword: form.get('new') }, idempotent: false });
      setUsername(name);
      setChanging(false);
      setNotice('Password saved. Your other devices are signed out');
    });
  };
  const addPasskey = () => run(async () => {
    await makePasskey();
    setPasskeys(passkeys + 1);
    setNotice('You can sign in with a passkey on this device');
  });

  return (
    <div className="split">
      <div className="split-main">
        <h1>Your account</h1>
        {asking && (
          <form className="card" aria-label="Confirm it’s you" onSubmit={answer}>
            <b>Confirm it’s you</b>
            <label className="stack">
              <span className="lab">Current password</span>
              <input className="field" name="password" type="password" autoComplete="current-password" autoFocus required={!passkeys} maxLength={128} />
            </label>
            {passkeys > 0 && <span className="sub">Leave it empty to use your passkey.</span>}
            <div className="w-row">
              <button className="btn p" disabled={busy}>Continue</button>
              <button type="button" className="btn g" onClick={() => setAsking(null)}>Cancel</button>
            </div>
          </form>
        )}
        <section className="card" aria-labelledby="signin">
          <h2 id="signin" className="lab" style={{ margin: 0 }}>How you sign in</h2>
          <span>{username ? <>Username <b>{username}</b> and a password{passkeys > 0 && ', or a passkey'}.</> : 'With a passkey.'}</span>
          {changing ? (
            <form style={{ display: 'grid', gap: 12, maxWidth: 380 }} onSubmit={savePassword}>
              <PasswordFields username={username ?? ''} />
              <div className="w-row">
                <button className="btn p" disabled={busy}>Save password</button>
                <button type="button" className="btn g" onClick={() => setChanging(false)}>Cancel</button>
              </div>
            </form>
          ) : (
            <div className="w-row" style={{ justifyContent: 'flex-start', flexWrap: 'wrap' }}>
              <button className="btn" onClick={() => setChanging(true)}>{username ? 'Change username or password' : 'Add a password'}</button>
              <button className="btn" disabled={busy} onClick={() => void addPasskey()}>Add a passkey on this device</button>
            </div>
          )}
        </section>
      </div>
      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}
