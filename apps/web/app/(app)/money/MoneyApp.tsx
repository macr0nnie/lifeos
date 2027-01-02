'use client';
import { useEffect, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Settings2, Upload } from 'lucide-react';
import { addMonths, monthRange, type IsoDate, type SaleEvent, type Transaction, type WishAlert, type WordRule } from '@lifeos/shared';
import { showDate } from '@/lib/dates';
import { api } from '@/lib/client-api';
import { saver, shownFirst } from '@/lib/save';
import { clearHistory } from '@/lib/undo';
import { useOpen } from '@/lib/open';
import { useToday } from '@/lib/today';
import { Empty } from '@/components/Empty';
import { PageLoad } from '@/components/PageLoad';
import { Skeleton } from '@/components/Skeleton';
import { Toast, type Notice } from '@/components/Toast';
import { PageWidgets } from '../PageWidgets';
import { CustomizeLink } from '../layouts';
import { Envelopes } from './Envelopes';
import { Goals } from './Goals';
import { MoneyTools } from './MoneyTools';
import { Changes } from './Changes';
import { Activity, Numbers, Pace } from './Overview';
import { QuickAdd } from './QuickAdd';
import { Subscriptions } from './Subscriptions';
import { Sorter, Transactions } from './Transactions';
import { WishList } from './WishList';
import { YearStrip } from './YearStrip';
import { type MoneyData, type Month, type Section } from './types';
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
    ...range, spending, current: data.at === today, name: showDate(range.first, { month: 'long' }),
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

  if (!today) return <Skeleton />;
  if (!data) return <PageLoad title="Money" problem={typeof notice === 'string' ? notice : notice.text} />;

  const run = saver(setNotice);
  // A save that finishes after the month changed must not put the old month's numbers in the new one.
  const patch: Section['patch'] = (p) => setData((d) => (d?.at === data.at ? { ...d, ...(typeof p === 'function' ? p(d) : p) } : d));

  const reload = async () => { await clearHistory(); const d = await api<MoneyData>(`/money?today=${data.at}`); setData({ ...d, at: data.at }); };
  const thisMonth = monthRange(today).first;
  const go = async (next: (m: IsoDate) => IsoDate) => {
    await clearHistory();
    setWanted((m) => { const to = next(m ?? thisMonth); return to === thisMonth ? null : to; });
  };

  const month = summarize(data, today);
  const s: Section = { data, patch, run, setNotice };
  const file = (t: Transaction, envelopeId: string) => void run(async () => {
    const addRule = month.unfiled.includes(t); // moving something already filed is a one-off
    // Moved at once, so the next number key sorts the next purchase.
    const show = (id: string | null) => patch((d) => ({ transactions: d.transactions.map((x) => (x.id === t.id ? { ...x, envelopeId: id } : x)) }));
    const res = await shownFirst(() => show(envelopeId), () => api<{ transaction: Transaction; rule: WordRule | null; filed: string[] }>(`/transactions/${t.id}`, { method: 'PATCH', body: { envelopeId, addRule } }), () => show(t.envelopeId));
    patch((d) => ({
      transactions: d.transactions.map((x) => (x.id === t.id ? res.transaction : res.filed.includes(x.id) ? { ...x, envelopeId } : x)),
      rules: res.rule ? [...d.rules.filter((r) => r.word !== res.rule!.word), res.rule] : d.rules,
    }));
    const name = data.envelopes.find((e) => e.id === envelopeId)?.name;
    setNotice(res.rule ? `New rule: “${res.rule.word}” goes in ${name}${res.filed.length ? ` · ${res.filed.length} more sorted` : ''}` : `${t.payee} moved to ${name}`);
  });
  const monthName = (n: number) => showDate(addMonths(month.first, n), { month: 'short' });

  const blank = !data.transactions.length && !data.envelopes.length && !data.goals.length;

  const parts = {
    add: <QuickAdd key={month.first} {...s} month={month} today={today} onAdded={setFreshId} />,
    numbers: blank
      ? <section className="card"><Empty start="Add your first amount" field="new-amount">What you spend, earn and save this month shows up here. Type an amount, or drop in a CSV from your bank.</Empty></section>
      : <Numbers data={data} month={month} filter={filter} show={setFilter} />,
    pace: !blank && <Pace month={month} />,
    spending: !blank && <Activity data={data} month={month} filter={filter} show={setFilter} />,
    changes: !blank && <Changes data={data} month={month} />,
    sort: month.unfiled.length > 0 && <Sorter {...s} month={month} file={file} />,
    transactions: <Transactions key={month.first} {...s} month={month} filter={filter} show={setFilter} freshId={freshId} foundId={foundId} file={file} />,
    envelopes: <Envelopes {...s} month={month} filter={filter} show={setFilter} />,
    subscriptions: <Subscriptions {...s} month={month} today={today} />,
    goals: <Goals {...s} month={month} />,
    year: <YearStrip data={data} month={month} thisMonth={thisMonth} open={(m) => void go(() => m)} />,
    wishes: (
      <WishList {...s} alerts={alerts}
        readAlert={(id) => void run(async () => { await api(`/wish-alerts/${id}/read`, { method: 'POST' }); setAlerts((a) => a.filter((x) => x.id !== id)); })} />
    ),
    tools: (
      <details className="setup" id="import" open={tools} onToggle={(e) => setTools(e.currentTarget.open)}>
        <summary><Settings2 size={16} aria-hidden /> Import, word rules and sale events</summary>
        <div className="tools"><MoneyTools {...s} today={today} reload={reload} sales={sales} setSales={setSales} /></div>
      </details>
    ),
  };

  return (
    <div className="page money" aria-busy={at !== data.at}>
      <PageWidgets page="money" title="Money" look="cards" parts={parts} head={(
      <div className="money-head">
        <h1>Money</h1>
        <div className="month-nav" role="group" aria-label="Month">
          <button className="btn" aria-label={`Earlier month: ${monthName(-1)}`} onClick={() => void go((m) => addMonths(m, -1))}><ChevronLeft size={16} aria-hidden /> {monthName(-1)}</button>
          <span aria-live="polite"><CalendarDays size={15} aria-hidden /> {month.name} {month.first.slice(0, 4)}</span>
          <button className="btn" aria-label={`Later month: ${monthName(1)}`} onClick={() => void go((m) => addMonths(m, 1))}>{monthName(1)} <ChevronRight size={16} aria-hidden /></button>
        </div>
        {!month.current && <button className="btn g" onClick={() => void go(() => thisMonth)}>Back to this month</button>}
        <a className="btn" href="#import" onClick={() => setTools(true)}><Upload size={14} aria-hidden /> Import CSV</a>
        <CustomizeLink />
      </div>
      )} />
      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}
