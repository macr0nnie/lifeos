'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Copy, Download, KeyRound, Trash2 } from 'lucide-react';
import { api } from '@/lib/client-api';
import { askPasskey } from '@/lib/passkey';
import { Toast } from '@/components/Toast';

export function Account({ isOwner, hadKey }: { isOwner: boolean; hadKey: boolean }) {
  const router = useRouter();
  const [hasKey, setHasKey] = useState(hadKey);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  async function run(job: () => Promise<void>) {
    setBusy(true);
    try { await job(); } catch (e) { setNotice((e as Error).message); }
    setBusy(false);
  }

  const makeKey = () => run(async () => {
    // Not idempotent: a remembered answer would keep the key itself in the database.
    const made = await api<{ key: string }>('/account/recovery-key', { method: 'POST', body: { response: await askPasskey() }, idempotent: false });
    setKey(made.key);
    setHasKey(true);
  });
  const remove = () => run(async () => {
    if (!window.confirm('Delete your account and everything you saved in it? This can’t be undone.')) return;
    await api('/account', { method: 'DELETE', body: { response: await askPasskey() }, idempotent: false });
    router.replace('/login');
  });

  return (
    <div className="split">
      <div className="split-main">
        <h1>Your account</h1>
        <section className="card" aria-labelledby="recovery">
          <h2 id="recovery" className="lab" style={{ margin: 0 }}>If you lose your passkey</h2>
          <span>{key ? 'Save this key somewhere other than this device, such as a password manager or on paper.' : hasKey ? 'You have a recovery key. If you can’t find it, make a new one; the old one stops working.' : 'Make a recovery key now. Without one, nobody can let you back in from the app if you lose your passkey.'}</span>
          {key && (
            <div className="w-row">
              <input className="field" style={{ flex: 1, minWidth: 0 }} readOnly aria-label="Recovery key" value={key} onFocus={(e) => e.target.select()} />
              <button className="btn" onClick={() => void navigator.clipboard.writeText(key).then(() => setNotice('Key copied'), () => setNotice('Select the key and copy it by hand'))}><Copy size={14} /> Copy</button>
            </div>
          )}
          {key && <span className="sub">It is shown only now and works once. To use it, choose “I lost my passkey” on the sign-in page.</span>}
          {!key && <button className={hasKey ? 'btn' : 'btn p'} style={{ alignSelf: 'flex-start' }} disabled={busy} onClick={() => void makeKey()}><KeyRound size={14} /> {hasKey ? 'Make a new recovery key' : 'Make a recovery key'}</button>}
        </section>
        <section className="card" aria-labelledby="download">
          <h2 id="download" className="lab" style={{ margin: 0 }}>Download your data</h2>
          <span>One zip file with everything you typed in (data.json) and the files you uploaded. Your connection keys and passkeys are not in it.</span>
          <a className="btn" style={{ alignSelf: 'flex-start', textDecoration: 'none' }} href="/api/v1/account/export" download="lifeos-data.zip"><Download size={14} /> Download</a>
        </section>
        {!isOwner && (
          <section className="card" aria-labelledby="delete">
            <h2 id="delete" className="lab" style={{ margin: 0 }}>Delete your account</h2>
            <span>This removes your account, everything you saved and your files, straight away. Copies stay in this LifeOS’s backups until those are replaced, usually within a month.</span>
            <button className="btn" style={{ alignSelf: 'flex-start', color: 'var(--red)' }} disabled={busy} onClick={() => void remove()}><Trash2 size={14} /> Delete my account…</button>
          </section>
        )}
      </div>
      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}
