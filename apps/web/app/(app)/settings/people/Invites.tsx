'use client';
import { useState } from 'react';
import { Copy, KeyRound } from 'lucide-react';
import { INVITE_DAYS, RESET_HOURS, type Account, type Invite, type NewInvite, type Person } from '@lifeos/shared';
import { showDate } from '@/lib/dates';
import { api } from '@/lib/client-api';
import { useConfirm } from '@/lib/use-confirm';
import { Toast } from '@/components/Toast';

const day = (iso: string) => showDate(iso, { month: 'long', day: 'numeric' });

export function Invites({ initial, everyone, mine, googleLinked }: { initial: Invite[]; everyone: Person[]; mine: Account; googleLinked: boolean }) {
  const [reset, setReset] = useState<{ name: string; link: string } | null>(null);
  const [invites, setInvites] = useState(initial);
  const [people, setPeople] = useState(everyone);
  const [made, setMade] = useState<(Invite & { link: string }) | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  async function run(job: () => Promise<void>) {
    setBusy(true);
    try { await job(); } catch (e) { setNotice((e as Error).message); }
    setBusy(false);
  }

  const { confirmed, form } = useConfirm(mine, run, busy, googleLinked);
  const makeReset = (p: Person) => confirmed(async (proof) => {
    const { key } = await api<{ key: string }>(`/account/people/${p.id}/reset`, { method: 'POST', body: proof, idempotent: false });
    setReset({ name: p.displayName, link: `${window.location.origin}/login#reset=${key}` });
  });
  const copy = (link: string) => void navigator.clipboard.writeText(link).then(() => setNotice('Link copied'), () => setNotice('Select the link and copy it by hand'));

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
  const setStopped = (p: Person, stopped: boolean) => run(async () => {
    if (stopped && !window.confirm(`Stop ${p.displayName}’s account? They are signed out and can’t get in until you turn it back on. Nothing they saved is deleted.`)) return;
    await api(`/account/people/${p.id}`, { method: 'PUT', body: { stopped } });
    setPeople((all) => all.map((x) => (x.id === p.id ? { ...x, stopped } : x)));
    setNotice(stopped ? `${p.displayName} can’t get in any more` : `${p.displayName} can sign in again`);
  });

  return (
    <div className="split">
      <div className="split-main sheets">
        <header className="page-top"><div><h1>People</h1><div className="sub">A key lets one person make their own account on this LifeOS. They can’t see your things, and you can’t open theirs in the app.</div></div></header>
        <div className="sheet">
        <section className="card" aria-label="New key">
          <h2 className="lab" style={{ margin: 0 }}>Invite someone</h2>
          {!made && <span className="sub">You get a link to send. It works once and stops after {INVITE_DAYS} days.</span>}
          {made && (
            <>
              <b>Send this link to one person</b>
              <div className="w-row">
                <input className="field" style={{ flex: 1, minWidth: 0 }} readOnly aria-label="Invite link" value={made.link} onFocus={(e) => e.target.select()} />
                <button className="btn" onClick={() => copy(made.link)}><Copy size={14} /> Copy</button>
              </div>
              <span className="sub">It is shown only now, works once and stops on {day(made.expiresAt)}. They need to be able to open this address.</span>
            </>
          )}
          <button className="btn p" style={{ alignSelf: 'flex-start' }} disabled={busy} onClick={() => void make()}><KeyRound size={14} /> {made ? 'Make another key' : 'Make a key'}</button>
        </section>
        {invites.length > 0 && (
          <section className="card" aria-labelledby="unused">
            <h2 id="unused" className="set-title">Not used yet</h2>
            {invites.map((i) => (
              <div key={i.id} className="w-row">
                <span style={{ flex: 1 }}>Made {day(new Date(Date.parse(i.expiresAt) - INVITE_DAYS * 86_400_000).toISOString())}, works until {day(i.expiresAt)}</span>
                <button className="btn g" disabled={busy} onClick={() => void withdraw(i.id)}>Withdraw</button>
              </div>
            ))}
          </section>
        )}
        {people.length > 0 && (
          <section className="card" aria-labelledby="people">
            <h2 id="people" className="set-title">With an account</h2>
            {form}
            {reset && (
              <div className="stack" role="status">
                <b>Send this link to {reset.name}, and nobody else</b>
                <div className="w-row">
                  <input className="field" style={{ flex: 1, minWidth: 0 }} readOnly aria-label="Reset link" value={reset.link} onFocus={(e) => e.target.select()} />
                  <button className="btn" onClick={() => copy(reset.link)}><Copy size={14} /> Copy</button>
                </div>
                <span className="sub">Whoever opens it can choose a new password for {reset.name}’s account. It works once, for {RESET_HOURS} hours, and LifeOS tells {reset.name} that you made it.</span>
              </div>
            )}
            {people.map((p) => (
              <div key={p.id} className="w-row">
                <span style={{ flex: 1 }}>{p.displayName} <span className="sub">· {p.stopped ? 'Stopped' : `Joined ${day(p.createdAt)}`}</span></span>
                {!p.stopped && <button className="btn g" aria-label={`Reset link for ${p.displayName}`} disabled={busy} onClick={() => makeReset(p)}>Can’t sign in?</button>}
                <button className="btn g" disabled={busy} onClick={() => void setStopped(p, !p.stopped)}>{p.stopped ? 'Turn back on' : 'Stop account'}</button>
              </div>
            ))}
          </section>
        )}
        </div>
      </div>
      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}
