'use client';
import { useState } from 'react';
import { Trash2, Upload } from 'lucide-react';
import { ACCOUNTS, addDays, csvRows, detectColumns, formatMoney, monthRange, parseCsv, saleDates, type ImportRow, type IsoDate, type SaleEvent, type WordRule } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { removeLater } from '@/lib/undo';
import type { MoneyData, Section } from './MoneyApp';

interface Counts { rows: number; fresh: number; duplicates: number; moves: number; income: number; uncategorized: number; added: number }
interface Pending { file: string; rows: ImportRow[]; columns: string; account: string; counts: Counts }

interface Props extends Section { today: IsoDate; current: boolean; spent: number; budget: number; reload: () => Promise<void>; setNotice: (s: string) => void; sales: SaleEvent[]; setSales: React.Dispatch<React.SetStateAction<SaleEvent[]>> }

export function MoneyPanel({ data, today, current, spent, budget, reload, patch, run, setNotice, sales, setSales }: Props) {
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState('');
  const [word, setWord] = useState('');
  const [ruleEnv, setRuleEnv] = useState('');

  async function preview(file: string, rows: ImportRow[], columns: string, account: string) {
    await run(async () => {
      const counts = await api<Counts>('/money/import', { method: 'POST', body: { file, account, rows, commit: false } });
      setPending({ file, rows, columns, account, counts });
    });
  }
  async function pick(f: File) {
    setError('');
    const rows = parseCsv(await f.text());
    const cols = detectColumns(rows);
    if (!cols) return setError("Couldn't find date, description and amount columns in that file.");
    const parsed = csvRows(rows, cols);
    if (!parsed.length) return setError('No rows with a date, description and amount.');
    const head = cols.header ? rows[0]! : null;
    const name = (i: number | undefined, fallback: string) => (i == null ? null : head ? head[i] : fallback);
    const columns = [name(cols.date, 'date'), name(cols.payee, 'description'), name(cols.amount, 'amount'), name(cols.debit, 'money out'), name(cols.credit, 'money in'), name(cols.category, 'category')].filter(Boolean).join(', ');
    await preview(f.name, parsed, columns, /visa|card|mastercard|amex/i.test(f.name) || head?.some((h) => /card no/i.test(h)) ? 'Credit card' : 'TD checking');
  }
  const commit = () => run(async () => {
    const res = await api<Counts>('/money/import', { method: 'POST', body: { file: pending!.file, account: pending!.account, rows: pending!.rows, commit: true } });
    setPending(null);
    await reload();
    setNotice(`Added ${res.added} transactions from ${pending!.file}${res.duplicates ? `, ${res.duplicates} already here` : ''}`);
  });

  // Cumulative spending by day against an even pace to the budget.
  const { first, days, day } = monthRange(data.at);
  const byDay = Array.from({ length: day }, (_, i) => data.transactions.filter((t) => t.amountCents > 0 && t.date === addDays(first, i)).reduce((s, t) => s + t.amountCents, 0));
  const points = byDay.reduce<number[]>((acc, v) => [...acc, (acc.at(-1) ?? 0) + v], []);
  const top = Math.max(budget, spent, 1);
  const W = 260;
  const H = 110;
  const x = (i: number) => (i / (days - 1)) * W;
  const y = (v: number) => H - (v / top) * H;
  const pace = Math.round((budget * day) / days);
  const envName = (id: string) => data.envelopes.find((e) => e.id === id)?.name ?? '?';

  return (
    <aside className="panel" aria-label="Money panel">
      <div className="inner">
        <span className="lab">Pace</span>
        {budget > 0 ? (
          <>
            <b>{!current ? (spent > budget ? `${formatMoney(spent - budget)} over budget` : `${formatMoney(budget - spent)} of the budget unspent`) : spent > pace ? `${formatMoney(spent - pace)} ahead of an even pace` : `${formatMoney(pace - spent)} under an even pace`}</b>
            <svg width="100%" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Spent ${formatMoney(spent)} of ${formatMoney(budget)} by day ${day} of ${days}`}>
              <line x1={0} y1={H} x2={W} y2={y(budget)} stroke="var(--overlay0)" strokeDasharray="4 4" />
              <polyline fill="none" stroke="var(--mauve)" strokeWidth={2} points={points.map((v, i) => `${x(i)},${y(v)}`).join(' ')} />
            </svg>
            <span className="sub" style={{ fontSize: 12 }}>dashed: even pace to {formatMoney(budget)}</span>
          </>
        ) : <span className="sub">Set envelope limits to see your pace.</span>}

        <span className="lab">Import from your bank</span>
        {!pending ? (
          <>
            <label className="drop">
              <Upload size={16} aria-hidden /><b>Choose a CSV export</b>
              <span className="sub" style={{ fontSize: 12 }}>Download it from TD&apos;s website or your card&apos;s site. LifeOS never logs in to either.</span>
              <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void pick(f); e.target.value = ''; }} />
            </label>
            {error && <span className="err">{error}</span>}
          </>
        ) : (
          <div className="import">
            <b>{pending.file}</b>
            <div role="group" aria-label="Account" className="pills">
              {ACCOUNTS.slice(0, 2).map((a) => <button key={a} className="pill" aria-pressed={pending.account === a} onClick={() => void preview(pending.file, pending.rows, pending.columns, a)}>{a}</button>)}
            </div>
            <dl>
              <dt>Columns</dt><dd>{pending.columns}</dd>
              <dt>Rows</dt><dd className="m">{pending.counts.rows}</dd>
              <dt>New</dt><dd className="m">{pending.counts.fresh}</dd>
              <dt>Already in LifeOS, skipped</dt><dd className="m">{pending.counts.duplicates}</dd>
              <dt>Need an envelope</dt><dd className="m">{pending.counts.uncategorized}</dd>
              <dt>Money in, not counted as spending</dt><dd className="m">{pending.counts.income}</dd>
              <dt>Card payments and transfers, skipped so nothing counts twice</dt><dd className="m">{pending.counts.moves}</dd>
            </dl>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn p" disabled={!pending.counts.fresh} onClick={() => void commit()}>Add {pending.counts.fresh} transactions</button>
              <button className="btn g" onClick={() => setPending(null)}>Cancel</button>
            </div>
          </div>
        )}

        <span className="lab">Word rules</span>
        <span className="sub" style={{ fontSize: 12 }}>If a payee contains the word, it goes in that envelope. Picking an envelope for something new adds a rule.</span>
        {data.rules.map((r) => (
          <div key={r.id} className="tx" style={{ minHeight: 28 }}>
            <span className="m" style={{ flex: 1 }}>{r.word}</span><span className="chip">{envName(r.envelopeId)}</span>
            <button className="btn g i" aria-label={`Delete rule ${r.word}`} onClick={() => removeLater(`rule ${r.word}`, () => patch((d) => ({ rules: d.rules.filter((x) => x.id !== r.id) })), () => patch((d) => ({ rules: [...d.rules.filter((x) => x.id !== r.id), r] })), () => api(`/word-rules/${r.id}`, { method: 'DELETE' }))}><Trash2 size={13} /></button>
          </div>
        ))}
        {data.envelopes.length > 0 && (
          <form className="tx" onSubmit={(e) => {
            e.preventDefault();
            if (!word.trim() || !ruleEnv) return;
            void run(async () => {
              const rule = await api<WordRule>('/word-rules', { method: 'POST', body: { id: crypto.randomUUID(), word, envelopeId: ruleEnv } });
              patch({ rules: [...data.rules.filter((x) => x.word !== rule.word), rule] as MoneyData['rules'] });
              setWord('');
            });
          }}>
            <label style={{ flex: 1 }}><span className="sr-only">Rule word</span><input className="field" style={{ width: '100%' }} value={word} onChange={(e) => setWord(e.target.value)} placeholder="word" /></label>
            <label><span className="sr-only">Rule envelope</span><select className="field" value={ruleEnv} onChange={(e) => setRuleEnv(e.target.value)}><option value="">Envelope</option>{data.envelopes.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></label>
            <button className="btn sm" type="submit">Add rule</button>
          </form>
        )}
        <span className="lab">Sale events</span>
        <span className="sub" style={{ fontSize: 12 }}>Used by wish-list alerts (sale started, worth waiting). Black Friday is worked out each year.</span>
        {sales.map((s) => {
          const d = saleDates(s, today);
          return (
            <div key={s.id} className="tx" style={{ minHeight: 28 }}>
              <span style={{ flex: 1 }}>{s.name}<br /><span className="sub" style={{ fontSize: 11.5 }}>{d.startsOn ? `${d.startsOn}${d.endsOn && d.endsOn !== d.startsOn ? ` to ${d.endsOn}` : ''}` : 'no dates yet'}{s.stores.length ? ` · ${s.stores.join(', ')}` : ' · any store'}</span></span>
              <button className="btn g i" aria-label={`Delete sale ${s.name}`} onClick={() => removeLater(`sale ${s.name}`, () => setSales((ss) => ss.filter((x) => x.id !== s.id)), () => setSales((ss) => [...ss.filter((x) => x.id !== s.id), s]), () => api(`/sale-events/${s.id}`, { method: 'DELETE' }))}><Trash2 size={13} /></button>
            </div>
          );
        })}
        <form className="tx" onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const form = e.currentTarget;
          void run(async () => {
            const row = await api<SaleEvent>('/sale-events', { method: 'POST', body: { id: crypto.randomUUID(), name: String(f.get('name')), startsOn: String(f.get('starts')) || null, endsOn: String(f.get('ends')) || null, stores: String(f.get('store')).trim() ? [String(f.get('store')).trim().toLowerCase().replace(/^www\./, '')] : [] } });
            setSales([...sales, row]);
            form.reset();
          });
        }}>
          <label style={{ flex: '1 1 100%' }}><span className="sr-only">Sale name</span><input name="name" required className="field" style={{ width: '100%' }} placeholder="Sale, e.g. Winter sale" /></label>
          <label><span className="sr-only">Sale starts</span><input name="starts" type="date" className="field" /></label>
          <label><span className="sr-only">Sale ends</span><input name="ends" type="date" className="field" /></label>
          <label style={{ flex: 1 }}><span className="sr-only">Store (optional)</span><input name="store" className="field" style={{ width: '100%' }} placeholder="store.com (optional)" /></label>
          <button className="btn sm" type="submit">Add sale</button>
        </form>
      </div>
    </aside>
  );
}
