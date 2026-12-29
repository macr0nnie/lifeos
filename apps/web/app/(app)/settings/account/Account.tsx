'use client';
import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Copy, Download, KeyRound, Trash2 } from 'lucide-react';
import { api } from '@/lib/client-api';
import type { Account as Mine } from '@lifeos/shared';
import { askPasskey, makePasskey } from '@/lib/passkey';
import { PasswordFields } from '@/components/PasswordFields';
import { Toast } from '@/components/Toast';

type Proof = { password: string } | { response: Awaited<ReturnType<typeof askPasskey>> };

export function Account({ mine, name }: { mine: Mine; name: string }) {
  const router = useRouter();
  const [hasKey, setHasKey] = useState(mine.hasRecoveryKey);
  const [username, setUsername] = useState(mine.username);
  const [passkeys, setPasskeys] = useState(mine.passkeys);
  const [changing, setChanging] = useState(false);
  const [asking, setAsking] = useState<((proof: Proof) => Promise<void>) | null>(null);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  async function run(job: () => Promise<void>) {
    setBusy(true);
    try { await job(); } catch (e) { setNotice((e as Error).message); }
    setBusy(false);
  }

  // These need more than a signed-in browser: the current password, or the passkey when there is no password.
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

  const makeKey = () => confirmed(async (proof) => {
    // Not idempotent: a remembered answer would keep the key itself in the database.
    const made = await api<{ key: string }>('/account/recovery-key', { method: 'POST', body: proof, idempotent: false });
    setKey(made.key);
    setHasKey(true);
  });
  const remove = () => {
    if (!window.confirm('Delete your account and everything you saved in it? This can’t be undone.')) return;
    confirmed(async (proof) => {
      await api('/account', { method: 'DELETE', body: proof, idempotent: false });
      router.replace('/login');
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
  const rename = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const displayName = String(new FormData(e.currentTarget).get('name')).trim();
    void run(async () => {
      await api('/auth/me', { method: 'PATCH', body: { displayName } });
      setNotice('Name saved');
      router.refresh();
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
        <form className="card" onSubmit={rename}>
          <label className="stack">
            <span className="lab">Your name</span>
            <input className="field" name="name" required pattern=".*\S.*" maxLength={60} defaultValue={name} autoComplete="name" />
          </label>
          <button className="btn" style={{ alignSelf: 'flex-start' }} disabled={busy}>Save name</button>
        </form>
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
        <section className="card" aria-labelledby="recovery">
          <h2 id="recovery" className="lab" style={{ margin: 0 }}>If you can’t sign in</h2>
          <span>{key ? 'Save this key somewhere other than this device, such as a password manager or on paper.' : hasKey ? 'You have a recovery key. If you can’t find it, make a new one; the old one stops working.' : 'Make a recovery key now. Without one, nobody can let you back in from the app if you lose your passkey or forget your password.'}</span>
          {key && (
            <div className="w-row">
              <input className="field" style={{ flex: 1, minWidth: 0 }} readOnly aria-label="Recovery key" value={key} onFocus={(e) => e.target.select()} />
              <button className="btn" onClick={() => void navigator.clipboard.writeText(key).then(() => setNotice('Key copied'), () => setNotice('Select the key and copy it by hand'))}><Copy size={14} /> Copy</button>
            </div>
          )}
          {key && <span className="sub">It is shown only now and works once. To use it, choose “I can’t sign in” on the sign-in page.</span>}
          {!key && <button className={hasKey ? 'btn' : 'btn p'} style={{ alignSelf: 'flex-start' }} disabled={busy} onClick={makeKey}><KeyRound size={14} /> {hasKey ? 'Make a new recovery key' : 'Make a recovery key'}</button>}
        </section>
        <section className="card" aria-labelledby="download">
          <h2 id="download" className="lab" style={{ margin: 0 }}>Download your data</h2>
          <span>One zip file: a spreadsheet with a sheet for each part of LifeOS (LifeOS.xlsx, for Excel or Google Sheets), the files you uploaded, and everything once more for other programs (data.json). Notes kept in Obsidian or Google Drive stay there and are not in it. Your connection keys, password and passkeys are not in it either.</span>
          <a className="btn" style={{ alignSelf: 'flex-start', textDecoration: 'none' }} href="/api/v1/account/export" download="lifeos-data.zip"><Download size={14} /> Download</a>
        </section>
        {!mine.isOwner && (
          <section className="card" aria-labelledby="delete">
            <h2 id="delete" className="lab" style={{ margin: 0 }}>Delete your account</h2>
            <span>This removes your account, everything you saved and your files, straight away. Copies stay in this LifeOS’s backups until those are replaced, usually within a month.</span>
            <button className="btn" style={{ alignSelf: 'flex-start', color: 'var(--red)' }} disabled={busy} onClick={remove}><Trash2 size={14} /> Delete my account…</button>
          </section>
        )}
      </div>
      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}
