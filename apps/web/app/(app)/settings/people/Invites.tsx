'use client';
import { useState } from 'react';
import { Copy, KeyRound } from 'lucide-react';
import { INVITE_DAYS, type Invite, type NewInvite } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { Toast } from '@/components/Toast';

const day = (iso: string) => new Date(iso).toLocaleDateString('en', { month: 'long', day: 'numeric' });

export function Invites({ initial }: { initial: Invite[] }) {
  const [invites, setInvites] = useState(initial);
  const [made, setMade] = useState<(Invite & { link: string }) | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  async function run(job: () => Promise<void>) {
    setBusy(true);
    try { await job(); } catch (e) { setNotice((e as Error).message); }
    setBusy(false);
  }

  const make = () => run(async () => {
    // Not idempotent: a remembered answer would keep the key itself in the database.
    const { key, ...invite } = await api<NewInvite>('/auth/invites', { method: 'POST', idempotent: false });
    setMade({ ...invite, link: `${window.location.origin}/login#key=${key}` });
    setInvites((all) => [...all, invite]);
  });
  const withdraw = (id: string) => run(async () => {
    await api(`/auth/invites/${id}`, { method: 'DELETE' });
    setInvites((all) => all.filter((i) => i.id !== id));
    if (made?.id === id) setMade(null);
    setNotice('That key no longer works');
  });

  return (
    <div className="split">
      <div className="split-main">
        <div><h1>Invite someone</h1><div className="sub" style={{ marginTop: 6 }}>A key lets one person make their own account on this LifeOS. They can’t see your things, and you can’t open theirs in the app.</div></div>
        <section className="card" aria-label="New key">
          {made && (
            <>
              <b>Send this link to one person</b>
              <div className="w-row">
                <input className="field" style={{ flex: 1, minWidth: 0 }} readOnly aria-label="Invite link" value={made.link} onFocus={(e) => e.target.select()} />
                <button className="btn" onClick={() => void navigator.clipboard.writeText(made.link).then(() => setNotice('Link copied'), () => setNotice('Select the link and copy it by hand'))}><Copy size={14} /> Copy</button>
              </div>
              <span className="sub">It is shown only now, works once and stops on {day(made.expiresAt)}. They need to be able to open this address.</span>
            </>
          )}
          <button className="btn p" style={{ alignSelf: 'flex-start' }} disabled={busy} onClick={() => void make()}><KeyRound size={14} /> {made ? 'Make another key' : 'Make a key'}</button>
        </section>
        {invites.length > 0 && (
          <section className="card" aria-labelledby="unused">
            <h2 id="unused" className="lab" style={{ margin: 0 }}>Not used yet</h2>
            {invites.map((i) => (
              <div key={i.id} className="w-row">
                <span style={{ flex: 1 }}>Made {day(new Date(Date.parse(i.expiresAt) - INVITE_DAYS * 86_400_000).toISOString())}, works until {day(i.expiresAt)}</span>
                <button className="btn g" disabled={busy} onClick={() => void withdraw(i.id)}>Withdraw</button>
              </div>
            ))}
          </section>
        )}
      </div>
      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}
