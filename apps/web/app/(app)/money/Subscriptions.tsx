'use client';
import { useState } from 'react';
import { Bell, BellOff, Pencil, Plus, Trash2 } from 'lucide-react';
import { ACCOUNTS, daysBetween, formatMoney, nextRenewal, spotSubscriptions, type IsoDate, type Subscription } from '@lifeos/shared';
import { showDate } from '@/lib/dates';
import { api } from '@/lib/client-api';
import { removeLater } from '@/lib/undo';
import { amountBox, cents, plain, type Month, type Section } from './types';

export function Subscriptions({ data, patch, run, month, today }: Section & { month: Month; today: IsoDate }) {
  const [editing, setEditing] = useState<string | null>(null); // a subscription's id, or 'new'
  const subs = data.subscriptions.map((s) => ({ ...s, nextDate: nextRenewal(s.nextDate, today) })).sort((a, b) => a.nextDate.localeCompare(b.nextDate));
  const suggestions = month.current ? spotSubscriptions(data.transactions, data.subscriptions.map((x) => x.name)) : [];
  const create = (body: Omit<Subscription, 'id' | 'remind'>) => run(async () => {
    const row = await api<Subscription>('/subscriptions', { method: 'POST', body: { id: crypto.randomUUID(), ...body } });
    patch((d) => ({ subscriptions: [...d.subscriptions, row] }));
    setEditing(null);
  });
  const update = (id: string, body: Partial<Subscription>) => run(async () => {
    const row = await api<Subscription>(`/subscriptions/${id}`, { method: 'PATCH', body });
    patch((d) => ({ subscriptions: d.subscriptions.map((x) => (x.id === id ? row : x)) }));
    setEditing(null);
  });

  return (
    <section className="card" aria-labelledby="h-subs">
      <div className="w-head"><Bell size={16} aria-hidden /><h2 id="h-subs">Subscriptions</h2><span className="sub">{formatMoney(subs.reduce((s, x) => s + x.amountCents, 0))} a month</span>
        {editing !== 'new' && <button className="btn sm" aria-label="Add a subscription" onClick={() => setEditing('new')}><Plus size={14} aria-hidden /> Add</button>}</div>
      {editing === 'new' && <SubForm today={today} save={(b) => void create(b)} cancel={() => setEditing(null)} />}
      {subs.map((s) => {
        if (editing === s.id) return <SubForm key={s.id} today={today} sub={s} save={(b) => void update(s.id, b)} cancel={() => setEditing(null)} />;
        const inDays = daysBetween(today, s.nextDate);
        const soon = s.remind && inDays <= 3;
        return (
          <div key={s.id} className="tx" data-soon={soon || undefined}>
            <span style={{ flex: 1 }}>{s.name}<br /><span className="sub" style={{ fontSize: 11.5 }}>{soon ? `renews ${inDays === 0 ? 'today' : inDays === 1 ? 'tomorrow' : `in ${inDays} days`}` : `next ${showDate(s.nextDate)}`} · {s.account}</span></span>
            <span className="m">{formatMoney(s.amountCents)}</span>
            <button className="btn g i" aria-pressed={s.remind} aria-label={`${s.remind ? 'Stop reminding' : 'Remind me'} before ${s.name} renews`} onClick={() => void update(s.id, { remind: !s.remind })}>{s.remind ? <Bell size={14} /> : <BellOff size={14} />}</button>
            <button className="btn g i" aria-label={`Edit ${s.name} subscription`} onClick={() => setEditing(s.id)}><Pencil size={14} /></button>
            <button className="btn g i" aria-label={`Remove ${s.name}`} onClick={() => removeLater(s.name, () => patch((d) => ({ subscriptions: d.subscriptions.filter((x) => x.id !== s.id) })), () => patch((d) => ({ subscriptions: [...d.subscriptions.filter((x) => x.id !== s.id), s] })), () => api(`/subscriptions/${s.id}`, { method: 'DELETE' }))}><Trash2 size={14} /></button>
          </div>
        );
      })}
      {suggestions.map((s) => (
        <div key={s.name} className="tx" style={{ opacity: 0.85 }}>
          <span style={{ flex: 1 }}>{s.name}<br /><span className="sub" style={{ fontSize: 11.5 }}>looks monthly · next about {showDate(s.nextDate)}</span></span>
          <span className="m">{formatMoney(s.amountCents)}</span>
          <button className="btn sm" onClick={() => void create(s)}>Confirm</button>
        </div>
      ))}
      {!subs.length && !suggestions.length && !editing && <span className="sub">None yet. Monthly repeats show up here for you to confirm, or add one yourself. The bell reminds you 3 days before one renews.</span>}
    </section>
  );
}

function SubForm({ sub, today, save, cancel }: { sub?: Subscription; today: IsoDate; save: (s: Omit<Subscription, 'id' | 'remind'>) => void; cancel: () => void }) {
  return (
    <form className="goal-form" aria-label={sub ? `Edit ${sub.name}` : 'New subscription'} onKeyDown={(e) => { if (e.key === 'Escape') cancel(); }} onSubmit={(e) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      const amountCents = cents(String(f.get('amount')));
      if (Number.isFinite(amountCents) && amountCents > 0) save({ name: String(f.get('name')).trim(), amountCents, nextDate: String(f.get('next')), account: String(f.get('account')) });
    }}>
      <label>Subscription<input name="name" className="field" required pattern=".*\S.*" maxLength={120} autoFocus defaultValue={sub?.name} placeholder="Spotify" /></label>
      <label>Each month<input name="amount" className="field m" required {...amountBox()} defaultValue={sub && plain(sub.amountCents)} placeholder="11.99" /></label>
      <label>Next payment<input name="next" className="field" type="date" required min={today} defaultValue={sub?.nextDate ?? today} /></label>
      <label>Paid from<select name="account" className="field" defaultValue={sub?.account ?? 'Credit card'}>{[...new Set([...ACCOUNTS, ...(sub ? [sub.account] : [])])].map((a) => <option key={a}>{a}</option>)}</select></label>
      <span style={{ display: 'flex', gap: 6 }}><button className="btn p" type="submit">Save</button><button className="btn g" type="button" onClick={cancel}>Cancel</button></span>
    </form>
  );
}
