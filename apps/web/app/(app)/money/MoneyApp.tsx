'use client';
import { useEffect, useState } from 'react';
import { Bell, BellOff, Plus, Trash2 } from 'lucide-react';
import {
  daysBetween, formatMoney, localToday, monthRange, paceCents, parseSpend, spotSubscriptions,
  type Envelope, type SaleEvent, type SavingsGoal, type WishAlert, type Subscription, type Transaction, type WishItem, type WordRule,
} from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { removeLater } from '@/lib/undo';
import { MoneyPanel } from './MoneyPanel';
import { WishList } from './WishList';
import { useToday } from '@/lib/today';
import { Toast } from '@/components/Toast';
import { TabPill } from '@/components/TabPill';

const COLORS = ['green', 'blue', 'mauve', 'peach', 'teal', 'pink', 'yellow', 'sky'];
const SHOWN = 12;
export interface MoneyData { envelopes: Envelope[]; transactions: Transaction[]; rules: WordRule[]; subscriptions: Subscription[]; goals: SavingsGoal[]; wish: WishItem[] }
const cents = (v: string) => Math.round(Number(v.replace(/[$,]/g, '')) * 100);
const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

export function MoneyApp() {
  const today = useToday();
  const [data, setData] = useState<MoneyData | null>(null);
  const [draft, setDraft] = useState('');
  const [filter, setFilter] = useState<string>('all');
  const [showAll, setShowAll] = useState(false);
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState('');
  const [alerts, setAlerts] = useState<WishAlert[]>([]);
  const [sales, setSales] = useState<SaleEvent[]>([]);

  const load = () => api<MoneyData>(`/money?today=${localToday()}`).then(setData, (e) => setNotice(e.message));
  useEffect(() => {
    void load();
    api<{ alerts: WishAlert[] }>('/wish-alerts?unread=true').then((r) => setAlerts(r.alerts), () => undefined);
    api<{ sales: SaleEvent[] }>('/sale-events').then((r) => setSales(r.sales), () => undefined);
  }, []);

  if (!today) return null;
  if (!data) return <div className="page"><h1>Money</h1><span className="sub">Loading…</span><Toast notice={notice} onClose={() => setNotice('')} /></div>;

  async function run(request: () => Promise<void>) {
    try {
      await request();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'That did not save');
    }
  }
  const patch: Section['patch'] = (p) => setData((d) => (d ? { ...d, ...(typeof p === 'function' ? p(d) : p) } : d));

  const { first, last, days, day: dayOfMonth } = monthRange(today);
  const month = data.transactions.filter((t) => t.date >= first && t.date <= last);
  const spending = month.filter((t) => t.amountCents > 0);
  const budget = data.envelopes.reduce((s, e) => s + e.limitCents, 0);
  const spent = spending.reduce((s, t) => s + t.amountCents, 0);
  const left = budget - spent;
  const daysLeft = days - dayOfMonth + 1;
  const envName = (id: string | null) => data.envelopes.find((e) => e.id === id)?.name;
  const parsed = draft.trim() ? parseSpend(draft, data.envelopes, data.rules) : null;

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!parsed) return setNotice('Write the amount first, then where: 12.50 tesco');
    void run(async () => {
      const row = await api<Transaction>('/transactions', { method: 'POST', body: { id: crypto.randomUUID(), date: today, ...parsed } });
      patch({ transactions: [row, ...data.transactions] });
      setDraft('');
      setNotice(`${formatMoney(row.amountCents)} at ${row.payee}${row.envelopeId ? ` · ${envName(row.envelopeId)}` : ''}`);
    });
  };
  const categorize = (t: Transaction, envelopeId: string) => run(async () => {
    const res = await api<{ transaction: Transaction; rule: WordRule | null }>(`/transactions/${t.id}`, { method: 'PATCH', body: { envelopeId, addRule: true } });
    patch({
      transactions: data.transactions.map((x) => (x.id === t.id ? res.transaction : x)),
      rules: res.rule ? [...data.rules.filter((r) => r.word !== res.rule!.word), res.rule] : data.rules,
    });
    if (res.rule) setNotice(`New rule: “${res.rule.word}” goes in ${envName(envelopeId)}`);
  });
  const removeTx = (t: Transaction) => removeLater(`${t.payee} on ${t.date}`, () => patch((d) => ({ transactions: d.transactions.filter((x) => x.id !== t.id) })),
    () => patch((d) => ({ transactions: [...d.transactions.filter((x) => x.id !== t.id), t] })), () => api(`/transactions/${t.id}`, { method: 'DELETE' }));

  const list = month.filter((t) => filter === 'all' || (filter === 'none' ? t.amountCents > 0 && !envName(t.envelopeId) : t.envelopeId === filter));
  const uncategorized = spending.filter((t) => !envName(t.envelopeId)).length;
  const suggestions = spotSubscriptions(data.transactions, data.subscriptions.map((s) => s.name));
  const monthName = new Date(`${today}T12:00:00`).toLocaleDateString(undefined, { month: 'long' });

  return (
    <div className="split">
      <div className="split-main money">
        <div className="money-head">
          <div style={{ flex: 1, minWidth: 220 }}>
            <h1>Money</h1>
            <div className="sub" style={{ marginTop: 6 }}>{monthName} spending budget</div>
          </div>
          {budget > 0 && (
            <dl className="stats-box">
              <div><dt>Left</dt><dd className="m" style={{ color: left < 0 ? 'var(--red)' : undefined }}>{formatMoney(left)}</dd><span className="sub" style={{ fontSize: 12 }}>of {formatMoney(budget)}</span></div>
              <div><dt>Per day</dt><dd className="m">{formatMoney(Math.max(0, Math.floor(left / daysLeft)))}</dd><span className="sub" style={{ fontSize: 12 }}>for {daysLeft} days</span></div>
            </dl>
          )}
        </div>

        <form className="capture-box" onSubmit={add}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <span className="m sub">$</span>
            <label style={{ flex: 1, display: 'flex' }}><span className="sr-only">Add spending</span>
              <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="12.50 tesco · 8 cinema · 20.50 train to Sam" /></label>
            <button type="submit" className="btn p">Add</button>
          </div>
          {parsed && <div className="pills"><span className="chip pop">{formatMoney(parsed.amountCents)}</span><span className="chip">{parsed.payee}</span><span className="chip">{envName(parsed.envelopeId) ?? 'no envelope yet'}</span></div>}
        </form>

        <section className="card" aria-labelledby="h-env">
          <div className="w-head"><h2 id="h-env" className="lab" style={{ flex: 1 }}>Envelopes · where an even pace puts you today</h2><button className="btn g sm" onClick={() => setEditing(!editing)}>{editing ? 'Done' : 'Edit envelopes'}</button></div>
          {!data.envelopes.length && !editing && <span className="sub">No envelopes yet. Add one for each kind of spending, with a monthly limit. <button className="btn sm" onClick={() => setEditing(true)}>Set up envelopes</button></span>}
          {editing ? <EnvelopeEditor data={data} patch={patch} run={run} /> : (
            <div className="envs">
              {data.envelopes.map((e) => {
                const s = spending.filter((t) => t.envelopeId === e.id).reduce((a, t) => a + t.amountCents, 0);
                const pace = paceCents(e.limitCents, today);
                const over = s > e.limitCents;
                return (
                  <button key={e.id} className="env" aria-pressed={filter === e.id} onClick={() => setFilter(filter === e.id ? 'all' : e.id)}>
                    <span style={{ display: 'flex', justifyContent: 'space-between' }}><b>{e.name}</b><span className="m sub">{formatMoney(s)} / {formatMoney(e.limitCents)}</span></span>
                    <span className="env-bar"><i style={{ width: `${Math.min(100, (s / Math.max(1, e.limitCents)) * 100)}%`, background: over ? 'var(--red)' : `var(--${e.color})` }} /><em style={{ left: `${(pace / Math.max(1, e.limitCents)) * 100}%` }} /></span>
                    <span className="sub" style={{ fontSize: 12 }}>{over ? `${formatMoney(s - e.limitCents)} over` : s > pace ? `${formatMoney(s - pace)} ahead of pace` : `${formatMoney(e.limitCents - s)} left`}</span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <section className="card" aria-labelledby="h-tx">
          <div className="w-head">
            <h2 id="h-tx" className="lab" style={{ flex: 1 }}>{monthName} · {month.length} transactions</h2>
            <div className="pills" role="tablist" aria-label="Filter"><TabPill />
              <button role="tab" className="pill" aria-selected={filter === 'all'} onClick={() => setFilter('all')}>All</button>
              <button role="tab" className="pill" aria-selected={filter === 'none'} onClick={() => setFilter('none')}>Needs an envelope <span className="m">{uncategorized}</span></button>
              {envName(filter) && <button role="tab" className="pill" aria-selected>{envName(filter)}</button>}
            </div>
          </div>
          {(showAll ? list : list.slice(0, SHOWN)).map((t) => (
            <div key={t.id} className="tx">
              <span className="m sub" style={{ width: 56 }}>{day(t.date)}</span>
              <span style={{ flex: 1, minWidth: 120 }}>{t.payee}<br /><span className="sub" style={{ fontSize: 11.5 }}>{t.account} · {t.source === 'csv' ? t.importFile : 'added by you'}</span></span>
              {t.amountCents < 0 ? <span className="chip" style={{ background: 'color-mix(in srgb, var(--green) 18%, transparent)' }}>money in</span>
                : envName(t.envelopeId) ? <span className="chip">{envName(t.envelopeId)}</span>
                : data.envelopes.length > 0 && (
                  <label><span className="sr-only">Envelope for {t.payee}</span>
                    <select className="field" style={{ height: 30 }} value="" onChange={(e) => void categorize(t, e.target.value)}>
                      <option value="" disabled>Pick an envelope</option>
                      {data.envelopes.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                    </select>
                  </label>
                )}
              <span className="m" style={{ width: 84, textAlign: 'right', color: t.amountCents < 0 ? 'var(--green)' : undefined }}>{formatMoney(Math.abs(t.amountCents))}</span>
              <button className="btn g i" aria-label={`Delete ${t.payee} ${formatMoney(Math.abs(t.amountCents))}`} onClick={() => void removeTx(t)}><Trash2 size={14} /></button>
            </div>
          ))}
          {!list.length && <span className="sub">{month.length ? 'Nothing here.' : 'No spending this month yet. Add it above or import a CSV from your bank.'}</span>}
          {list.length > SHOWN && <button className="btn g sm" style={{ alignSelf: 'flex-start' }} onClick={() => setShowAll(!showAll)}>{showAll ? 'Show fewer' : `Show all ${list.length}`}</button>}
        </section>

        <Goals data={data} patch={patch} run={run} />

        <section className="card" aria-labelledby="h-subs">
          <div className="w-head"><h2 id="h-subs" className="lab" style={{ flex: 1 }}>Subscriptions</h2><span className="m sub">{formatMoney(data.subscriptions.reduce((s, x) => s + x.amountCents, 0))} / mo</span></div>
          {data.subscriptions.map((s) => {
            const inDays = daysBetween(today, s.nextDate);
            const soon = s.remind && inDays >= 0 && inDays <= 3;
            return (
              <div key={s.id} className="tx" data-soon={soon || undefined}>
                <span style={{ flex: 1 }}>{s.name}<br /><span className="sub" style={{ fontSize: 11.5 }}>{soon ? `renews ${inDays === 0 ? 'today' : inDays === 1 ? 'tomorrow' : `in ${inDays} days`}` : `next ${day(s.nextDate)}`} · {s.account}</span></span>
                <span className="m">{formatMoney(s.amountCents)}</span>
                <button className="btn g i" aria-pressed={s.remind} aria-label={`${s.remind ? 'Stop reminding' : 'Remind me'} before ${s.name} renews`}
                  onClick={() => void run(async () => { const row = await api<Subscription>(`/subscriptions/${s.id}`, { method: 'PATCH', body: { remind: !s.remind } }); patch({ subscriptions: data.subscriptions.map((x) => (x.id === s.id ? row : x)) }); })}>
                  {s.remind ? <Bell size={14} /> : <BellOff size={14} />}
                </button>
                <button className="btn g i" aria-label={`Remove ${s.name}`} onClick={() => removeLater(s.name, () => patch((d) => ({ subscriptions: d.subscriptions.filter((x) => x.id !== s.id) })), () => patch((d) => ({ subscriptions: [...d.subscriptions.filter((x) => x.id !== s.id), s] })), () => api(`/subscriptions/${s.id}`, { method: 'DELETE' }))}><Trash2 size={14} /></button>
              </div>
            );
          })}
          {suggestions.map((s) => (
            <div key={s.name} className="tx" style={{ opacity: 0.85 }}>
              <span style={{ flex: 1 }}>{s.name}<br /><span className="sub" style={{ fontSize: 11.5 }}>looks monthly · next about {day(s.nextDate)}</span></span>
              <span className="m">{formatMoney(s.amountCents)}</span>
              <button className="btn sm" onClick={() => void run(async () => { const row = await api<Subscription>('/subscriptions', { method: 'POST', body: { id: crypto.randomUUID(), ...s } }); patch({ subscriptions: [...data.subscriptions, row] }); })}>Confirm</button>
            </div>
          ))}
          {!data.subscriptions.length && !suggestions.length && <span className="sub">None yet. Repeats in your imports show up here for you to confirm.</span>}
          <span className="sub" style={{ fontSize: 12 }}>Spotted from monthly repeats in your transactions; you confirm each one. The bell shows a reminder here 3 days before it renews.</span>
        </section>

        <WishList data={data} patch={patch} run={run} alerts={alerts} setNotice={setNotice}
          readAlert={(id) => void run(async () => { await api(`/wish-alerts/${id}/read`, { method: 'POST' }); setAlerts((a) => a.filter((x) => x.id !== id)); })} />
      </div>
      <MoneyPanel data={data} today={today} spent={spent} budget={budget} reload={load} patch={patch} run={run} setNotice={setNotice} sales={sales} setSales={setSales} />
      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}

export interface Section { data: MoneyData; patch: (p: Partial<MoneyData> | ((d: MoneyData) => Partial<MoneyData>)) => void; run: (r: () => Promise<void>) => Promise<void> }

function EnvelopeEditor({ data, patch, run }: Section) {
  // The server also drops the envelope's word rules and unfiles its spending; undo puts those back too.
  const removeEnvelope = (e: Envelope) => {
    const rules = data.rules.filter((r) => r.envelopeId === e.id);
    const filed = data.transactions.filter((t) => t.envelopeId === e.id).map((t) => t.id);
    removeLater(`envelope ${e.name}`,
      () => patch((d) => ({ envelopes: d.envelopes.filter((x) => x.id !== e.id), rules: d.rules.filter((r) => r.envelopeId !== e.id), transactions: d.transactions.map((t) => (t.envelopeId === e.id ? { ...t, envelopeId: null } : t)) })),
      () => patch((d) => ({ envelopes: [...d.envelopes.filter((x) => x.id !== e.id), e], rules: [...d.rules.filter((r) => r.envelopeId !== e.id), ...rules], transactions: d.transactions.map((t) => (filed.includes(t.id) ? { ...t, envelopeId: e.id } : t)) })),
      () => api(`/envelopes/${e.id}`, { method: 'DELETE' }));
  };
  const [name, setName] = useState('');
  const [limit, setLimit] = useState('');
  const save = (e: Envelope, body: Partial<Envelope>) => run(async () => {
    const row = await api<Envelope>(`/envelopes/${e.id}`, { method: 'PATCH', body });
    patch({ envelopes: data.envelopes.map((x) => (x.id === e.id ? row : x)) });
  });
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {data.envelopes.map((e) => (
        <div key={e.id} className="tx">
          <i className="dot" style={{ background: `var(--${e.color})` }} />
          <label style={{ flex: 1 }}><span className="sr-only">Name</span><input className="field" defaultValue={e.name} onBlur={(ev) => ev.target.value.trim() && ev.target.value !== e.name && void save(e, { name: ev.target.value.trim() })} /></label>
          <label><span className="sr-only">Monthly limit for {e.name}</span><input className="field m" style={{ width: 110 }} inputMode="decimal" defaultValue={(e.limitCents / 100).toString()} onBlur={(ev) => { const c = cents(ev.target.value); if (Number.isFinite(c) && c >= 0 && c !== e.limitCents) void save(e, { limitCents: c }); }} /></label>
          <button className="btn g i" aria-label={`Delete envelope ${e.name}`} onClick={() => removeEnvelope(e)}><Trash2 size={14} /></button>
        </div>
      ))}
      <form className="tx" onSubmit={(ev) => {
        ev.preventDefault();
        const c = cents(limit);
        if (!name.trim() || !Number.isFinite(c) || c < 0) return;
        void run(async () => {
          const row = await api<Envelope>('/envelopes', { method: 'POST', body: { id: crypto.randomUUID(), name: name.trim(), limitCents: c, color: COLORS[data.envelopes.length % COLORS.length] } });
          patch({ envelopes: [...data.envelopes, row] });
          setName(''); setLimit('');
        });
      }}>
        <label style={{ flex: 1 }}><span className="sr-only">New envelope name</span><input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="New envelope, e.g. Groceries" /></label>
        <label><span className="sr-only">New envelope monthly limit</span><input className="field m" style={{ width: 110 }} inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} placeholder="300" /></label>
        <button className="btn" type="submit"><Plus size={14} /> Add</button>
      </form>
    </div>
  );
}

function Goals({ data, patch, run }: Section) {
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const save = (g: SavingsGoal, haveCents: number) => run(async () => {
    const row = await api<SavingsGoal>(`/goals/${g.id}`, { method: 'PATCH', body: { haveCents } });
    patch({ goals: data.goals.map((x) => (x.id === g.id ? row : x)) });
  });
  return (
    <section className="card" aria-labelledby="h-goals">
      <h2 id="h-goals" className="lab" style={{ margin: 0 }}>Saving for</h2>
      <div className="envs">
        {data.goals.map((g) => (
          <div key={g.id} className="env" role="group" aria-label={g.name}>
            <span style={{ display: 'flex', justifyContent: 'space-between' }}><b>{g.name}</b><span className="m sub">{Math.round((g.haveCents / g.targetCents) * 100)}%</span></span>
            <span className="env-bar"><i style={{ width: `${Math.min(100, (g.haveCents / g.targetCents) * 100)}%`, background: `var(--${g.color})` }} /></span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span className="m sub" style={{ flex: 1, fontSize: 12 }}>{formatMoney(g.haveCents)} / {formatMoney(g.targetCents)}</span>
              <button className="btn sm" onClick={() => void save(g, g.haveCents + 2000)}>+ $20</button>
              <button className="btn g i" aria-label={`Delete goal ${g.name}`} onClick={() => removeLater(`goal ${g.name}`, () => patch((d) => ({ goals: d.goals.filter((x) => x.id !== g.id) })), () => patch((d) => ({ goals: [...d.goals.filter((x) => x.id !== g.id), g] })), () => api(`/goals/${g.id}`, { method: 'DELETE' }))}><Trash2 size={14} /></button>
            </span>
          </div>
        ))}
      </div>
      <form className="tx" onSubmit={(e) => {
        e.preventDefault();
        const c = cents(target);
        if (!name.trim() || !Number.isFinite(c) || c <= 0) return;
        void run(async () => {
          const row = await api<SavingsGoal>('/goals', { method: 'POST', body: { id: crypto.randomUUID(), name: name.trim(), targetCents: c, color: COLORS[(data.goals.length + 2) % COLORS.length] } });
          patch({ goals: [...data.goals, row] });
          setName(''); setTarget('');
        });
      }}>
        <label style={{ flex: 1 }}><span className="sr-only">New goal</span><input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="New goal, e.g. Emergency fund" /></label>
        <label><span className="sr-only">Goal amount</span><input className="field m" style={{ width: 110 }} inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="3000" /></label>
        <button className="btn" type="submit"><Plus size={14} /> New goal</button>
      </form>
    </section>
  );
}
