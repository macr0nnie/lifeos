'use client';
import { useEffect, useState } from 'react';
import { Bell, BellOff, CalendarDays, ChevronLeft, ChevronRight, Settings2, Trash2, Upload } from 'lucide-react';
import { addMonths, daysBetween, formatMoney, monthRange, spotSubscriptions, type IsoDate, type SaleEvent, type Subscription, type Transaction, type WishAlert, type WordRule } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { clearHistory, removeLater } from '@/lib/undo';
import { useOpen } from '@/lib/open';
import { useToday } from '@/lib/today';
import { Toast, type Notice } from '@/components/Toast';
import { Envelopes } from './Envelopes';
import { Goals } from './Goals';
import { MoneyTools } from './MoneyTools';
import { Changes } from './Changes';
import { Activity, Numbers, Pace } from './Overview';
import { QuickAdd } from './QuickAdd';
import { Sorter, Transactions } from './Transactions';
import { WishList } from './WishList';
import { YearStrip } from './YearStrip';
import { shortDay, type MoneyData, type Month, type Section } from './types';
import { useKept } from '@/lib/kept';

function dayIn(month: IsoDate, today: IsoDate) {
  if (month.slice(0, 7) === today.slice(0, 7)) return today;
  return month > today ? month : monthRange(month).last;
}

function summarize(data: MoneyData, today: IsoDate): Month {
  const range = monthRange(data.at);
  const inMonth = data.transactions.filter((t) => t.date >= range.first && t.date <= range.last);
  const spending = inMonth.filter((t) => t.amountCents > 0);
  const total = (list: Transaction[]) => list.reduce((s, t) => s + t.amountCents, 0);
  return {
    ...range, spending, current: data.at === today, name: new Date(`${range.first}T12:00:00`).toLocaleDateString(undefined, { month: 'long' }),
    unfiled: spending.filter((t) => !data.envelopes.some((e) => e.id === t.envelopeId)),
    income: inMonth.reduce((s, t) => s - Math.min(0, t.amountCents), 0), spent: total(spending), budget: data.envelopes.reduce((s, e) => s + e.limitCents, 0),
    spentIn: (id) => total(spending.filter((t) => t.envelopeId === id)),
  };
}

export function MoneyApp() {
  const today = useToday();
  const [wanted, setWanted] = useKept<IsoDate | null>('money.month', null); // the first of the month to show; null follows today
  const at = today && dayIn(wanted ?? today, today);
  const [data, setData] = useState<MoneyData | null>(null);
  const [tools, setTools] = useState(false);
  const [filter, setFilter] = useKept('money.filter', 'all'); // all, in, none or an envelope's id
  const [freshId, setFreshId] = useState<string | null>(null);
  const [foundId, setFoundId] = useState<string | null>(null); // opened from search
  const [notice, setNotice] = useState<Notice>('');
  const [alerts, setAlerts] = useState<WishAlert[]>([]);
  const [sales, setSales] = useState<SaleEvent[]>([]);

  useEffect(() => {
    if (!at) return;
    let live = true;
    api<MoneyData>(`/money?today=${at}`).then((d) => { if (live) setData({ ...d, at }); }, (e) => { if (live) setNotice(e.message); });
    return () => { live = false; };
  }, [at]);
  useEffect(() => {
    api<{ alerts: WishAlert[] }>('/wish-alerts?unread=true').then((r) => setAlerts(r.alerts), () => undefined);
    api<{ sales: SaleEvent[] }>('/sale-events').then((r) => setSales(r.sales), () => undefined);
  }, []);

  useOpen(!!today && !!data, (id, date) => { setFilter('all'); setFoundId(id); if (date) setWanted(monthRange(date).first); });

  if (!today) return null;
  if (!data) return <div className="page"><h1>Money</h1><span className="sub">Loading…</span><Toast notice={notice} onClose={() => setNotice('')} /></div>;

  async function run(request: () => Promise<void>) {
    try {
      await request();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'That did not save');
    }
  }
  // A save that finishes after the month changed must not put the old month's numbers in the new one.
  const patch: Section['patch'] = (p) => setData((d) => (d?.at === data.at ? { ...d, ...(typeof p === 'function' ? p(d) : p) } : d));

  const reload = async () => { const d = await api<MoneyData>(`/money?today=${data.at}`); setData({ ...d, at: data.at }); };
  const thisMonth = monthRange(today).first;
  const go = async (next: (m: IsoDate) => IsoDate) => {
    await clearHistory();
    setWanted((m) => { const to = next(m ?? thisMonth); return to === thisMonth ? null : to; });
  };

  const month = summarize(data, today);
  const s: Section = { data, patch, run, setNotice };
  const file = (t: Transaction, envelopeId: string) => void run(async () => {
    const addRule = month.unfiled.includes(t); // moving something already filed is a one-off
    const res = await api<{ transaction: Transaction; rule: WordRule | null; filed: string[] }>(`/transactions/${t.id}`, { method: 'PATCH', body: { envelopeId, addRule } });
    patch((d) => ({
      transactions: d.transactions.map((x) => (x.id === t.id ? res.transaction : res.filed.includes(x.id) ? { ...x, envelopeId } : x)),
      rules: res.rule ? [...d.rules.filter((r) => r.word !== res.rule!.word), res.rule] : d.rules,
    }));
    const name = data.envelopes.find((e) => e.id === envelopeId)?.name;
    setNotice(res.rule ? `New rule: “${res.rule.word}” goes in ${name}${res.filed.length ? ` · ${res.filed.length} more sorted` : ''}` : `${t.payee} moved to ${name}`);
  });
  const monthName = (n: number) => new Date(`${addMonths(month.first, n)}T12:00:00`).toLocaleDateString(undefined, { month: 'short' });
  const suggestions = month.current ? spotSubscriptions(data.transactions, data.subscriptions.map((x) => x.name)) : [];

  return (
    <div className="page money" aria-busy={at !== data.at}>
      <div className="money-head">
        <h1>Money</h1>
        <div className="month-nav" role="group" aria-label="Month">
          <button className="btn" aria-label={`Earlier month: ${monthName(-1)}`} onClick={() => void go((m) => addMonths(m, -1))}><ChevronLeft size={16} aria-hidden /> {monthName(-1)}</button>
          <span aria-live="polite"><CalendarDays size={15} aria-hidden /> {month.name} {month.first.slice(0, 4)}</span>
          <button className="btn" aria-label={`Later month: ${monthName(1)}`} onClick={() => void go((m) => addMonths(m, 1))}>{monthName(1)} <ChevronRight size={16} aria-hidden /></button>
        </div>
        {!month.current && <button className="btn g" onClick={() => void go(() => thisMonth)}>Back to this month</button>}
        <a className="btn" href="#import" onClick={() => setTools(true)}><Upload size={14} aria-hidden /> Import CSV</a>
      </div>
      <QuickAdd key={month.first} {...s} month={month} today={today} onAdded={setFreshId} />
      <Numbers data={data} month={month} filter={filter} show={setFilter} />
      <div className="mgrid">
        <Pace month={month} />
        <Activity data={data} month={month} filter={filter} show={setFilter} />
      </div>
      <Changes data={data} month={month} />
      <Sorter {...s} month={month} file={file} />
      <div className="mgrid">
        <Transactions key={month.first} {...s} month={month} filter={filter} show={setFilter} freshId={freshId} foundId={foundId} file={file} />
        <div className="beside">
          <Envelopes {...s} month={month} filter={filter} show={setFilter} />
          <section className="card" aria-labelledby="h-subs">
            <div className="w-head"><Bell size={16} aria-hidden /><h2 id="h-subs">Subscriptions</h2><span className="sub">{formatMoney(data.subscriptions.reduce((s, x) => s + x.amountCents, 0))} a month</span></div>
            {data.subscriptions.map((s) => {
              const inDays = daysBetween(today, s.nextDate);
              const soon = s.remind && inDays >= 0 && inDays <= 3;
              return (
                <div key={s.id} className="tx" data-soon={soon || undefined}>
                  <span style={{ flex: 1 }}>{s.name}<br /><span className="sub" style={{ fontSize: 11.5 }}>{soon ? `renews ${inDays === 0 ? 'today' : inDays === 1 ? 'tomorrow' : `in ${inDays} days`}` : `next ${shortDay(s.nextDate)}`} · {s.account}</span></span>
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
                <span style={{ flex: 1 }}>{s.name}<br /><span className="sub" style={{ fontSize: 11.5 }}>looks monthly · next about {shortDay(s.nextDate)}</span></span>
                <span className="m">{formatMoney(s.amountCents)}</span>
                <button className="btn sm" onClick={() => void run(async () => { const row = await api<Subscription>('/subscriptions', { method: 'POST', body: { id: crypto.randomUUID(), ...s } }); patch({ subscriptions: [...data.subscriptions, row] }); })}>Confirm</button>
              </div>
            ))}
            {!data.subscriptions.length && !suggestions.length && <span className="sub">None yet. Monthly repeats show up here for you to confirm. The bell reminds you 3 days before one renews.</span>}
          </section>
        </div>
      </div>
      <div className="mgrid">
        <Goals {...s} month={month} />
        <YearStrip data={data} month={month} thisMonth={thisMonth} open={(m) => void go(() => m)} />
      </div>
      <WishList {...s} alerts={alerts}
        readAlert={(id) => void run(async () => { await api(`/wish-alerts/${id}/read`, { method: 'POST' }); setAlerts((a) => a.filter((x) => x.id !== id)); })} />
      <details className="setup" id="import" open={tools} onToggle={(e) => setTools(e.currentTarget.open)}>
        <summary><Settings2 size={16} aria-hidden /> Import, word rules and sale events</summary>
        <div className="tools"><MoneyTools {...s} today={today} reload={reload} sales={sales} setSales={setSales} /></div>
      </details>
      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}
