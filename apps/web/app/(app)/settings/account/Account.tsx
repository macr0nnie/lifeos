'use client';
import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Coffee, Download, KeyRound, Trash2 } from 'lucide-react';
import { api } from '@/lib/client-api';
import type { Account as Mine, Device } from '@lifeos/shared';
import { makePasskey } from '@/lib/passkey';
import { useConfirm } from '@/lib/use-confirm';
import { synced } from '@/lib/dates';
import { PasswordFields } from '@/components/PasswordFields';
import { RecoveryKey } from '@/components/RecoveryKey';
import { Toast } from '@/components/Toast';

// Also in apps/mobile/App.tsx.
const SUPPORT_URL = 'https://ko-fi.com/macronnie';

export function Account({ mine, name, signedIn, google, googleResult }: { mine: Mine; name: string; signedIn: Device[]; google: { enabled: boolean; linked: boolean }; googleResult?: string }) {
  const [devices, setDevices] = useState(signedIn);
  const router = useRouter();
  const [hasKey, setHasKey] = useState(mine.hasRecoveryKey);
  const [username, setUsername] = useState(mine.username);
  const [passkeys, setPasskeys] = useState(mine.passkeys);
  const [changing, setChanging] = useState(false);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(googleResult==='linked'?'Google sign-in linked':googleResult==='failed'?'Google sign-in could not be linked. Try again.':'');
  const [linked,setLinked]=useState(google.linked);

  async function run(job: () => Promise<void>) {
    setBusy(true);
    try { await job(); } catch (e) { setNotice((e as Error).message); }
    setBusy(false);
  }

  const { confirmed, form: confirmForm } = useConfirm({ username, passkeys }, run, busy,linked);
  const linkGoogle=()=>confirmed(async proof=>{const {url}=await api<{url:string}>('/auth/google/start',{method:'POST',body:{mode:'link',...proof},idempotent:false});window.location.assign(url);});
  const unlinkGoogle=()=>confirmed(async proof=>{await api('/auth/google/link',{method:'DELETE',body:proof,idempotent:false});setLinked(false);setNotice('Google sign-in unlinked');});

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
      setDevices((all) => all.filter((d) => d.current));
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

  const signOut = (d: Device) => run(async () => {
    await api(`/account/devices/${d.id}`, { method: 'DELETE' });
    setDevices((all) => all.filter((x) => x.id !== d.id));
    setNotice(`${d.name} is signed out`);
  });

  return (
    <div className="split">
      <div className="split-main sheets">
        <header className="page-top"><h1>Your account</h1></header>
        {confirmForm}
        <div className="sheets"><div className="sheet" data-cols="2">
        <form className="card" onSubmit={rename}>
          <label className="stack">
            <span className="t2">Your name</span>
            <input className="field" name="name" required pattern=".*\S.*" maxLength={60} defaultValue={name} autoComplete="name" />
          </label>
          <button className="btn" style={{ alignSelf: 'flex-start' }} disabled={busy}>Save name</button>
        </form>
        <section className="card" aria-labelledby="signin">
          <h2 id="signin" className="set-title">How you sign in</h2>
          <span>{username ? <>Username <b>{username}</b> and a password{passkeys > 0 && ', or a passkey'}.</> : passkeys?'With a passkey.':linked?'With Google. Add a password or passkey as a backup.':'Add a sign-in method.'}</span>
          {(google.enabled||linked)&&<div className="stack"><span className="sub">{linked?(google.enabled?'Google account connected.':'Google sign-in is disabled by the server administrator.'):'Connect Google to the same account after verifying your password or passkey.'}</span>{linked?<button type="button" className="btn" disabled={busy||(!username&&!passkeys)} onClick={unlinkGoogle}>Unlink Google sign-in</button>:<button type="button" className="btn" disabled={busy} onClick={linkGoogle}>Link Google sign-in</button>}</div>}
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
        <section className="card" aria-labelledby="devices">
          <h2 id="devices" className="set-title">Where you’re signed in</h2>
          {devices.map((d) => (
            <div key={d.id} className="w-row">
              <span style={{ flex: 1 }}>{d.name} <span className="sub">· {d.current ? 'this device' : `last used ${synced(d.lastSeenAt)}`}</span></span>
              {!d.current && <button className="btn g" aria-label={`Sign out ${d.name}`} disabled={busy} onClick={() => void signOut(d)}>Sign out</button>}
            </div>
          ))}
          <span className="sub">See one you don’t know? Sign it out, then change your password.</span>
        </section>
        <section className="card" aria-labelledby="recovery">
          <h2 id="recovery" className="set-title">If you can’t sign in</h2>
          <span>{key ? 'Save this key somewhere other than this device, such as a password manager or on paper.' : hasKey ? 'You have a recovery key. If you can’t find it, make a new one; the old one stops working.' : 'Make a recovery key now. Without one, nobody can let you back in from the app if you lose your passkey or forget your password.'}</span>
          {key && (
            <RecoveryKey value={key} />
          )}
          {!key && <button className={hasKey ? 'btn' : 'btn p'} style={{ alignSelf: 'flex-start' }} disabled={busy} onClick={makeKey}><KeyRound size={14} /> {hasKey ? 'Make a new recovery key' : 'Make a recovery key'}</button>}
        </section>
        <section className="card" aria-labelledby="download">
          <h2 id="download" className="set-title">Download your data</h2>
          <span>One zip file: a spreadsheet with a sheet for each part of LifeOS (LifeOS.xlsx, for Excel or Google Sheets), the files you uploaded, and everything once more for other programs (data.json). Notes kept in Obsidian or Google Drive stay there and are not in it. Your connection keys, password and passkeys are not in it either.</span>
          <a className="btn" style={{ alignSelf: 'flex-start', textDecoration: 'none' }} href="/api/v1/account/export" download="lifeos-data.zip"><Download size={14} /> Download</a>
        </section>
        <section className="card" aria-labelledby="support">
          <h2 id="support" className="set-title">Support LifeOS</h2>
          <span>A tip on Ko-fi helps pay for the server LifeOS runs on. It opens in a new tab.</span>
          <a className="btn" style={{ alignSelf: 'flex-start', textDecoration: 'none' }} href={SUPPORT_URL} target="_blank" rel="noreferrer noopener"><Coffee size={14} /> Support the app</a>
        </section>
        </div>
        {!mine.isOwner && (
          <section className="card" aria-labelledby="delete">
            <h2 id="delete" className="set-title">Delete your account</h2>
            <span>This removes your account, everything you saved and your files, straight away. Copies stay in this LifeOS’s backups until those are replaced, usually within a month.</span>
            <button className="btn" style={{ alignSelf: 'flex-start', color: 'var(--red-text)' }} disabled={busy} onClick={remove}><Trash2 size={14} /> Delete my account…</button>
          </section>
        )}
        </div>
      </div>
      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}
