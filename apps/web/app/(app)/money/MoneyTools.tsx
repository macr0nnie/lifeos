'use client';
import { useState } from 'react';
import { Percent, Tag, Trash2, Upload } from 'lucide-react';
import { ACCOUNTS, csvRowsDetailed, detectColumns, parseCsvDetailed, type CsvIssue, saleDates, type ImportRow, type IsoDate, type SaleEvent, type WordRule } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { removeLater } from '@/lib/undo';
import type { MoneyData, Section } from './types';

interface Counts { rows: number; fresh: number; duplicates: number; moves: number; income: number; uncategorized: number; added: number }
interface Pending { file: string; rows: ImportRow[]; columns: string; account: string; counts: Counts; skipped: CsvIssue[] }

interface Props extends Section { today: IsoDate; reload: () => Promise<void>; sales: SaleEvent[]; setSales: React.Dispatch<React.SetStateAction<SaleEvent[]>> }

export function MoneyTools({ data, today, reload, patch, run, setNotice, sales, setSales }: Props) {
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState('');
  const [failedRows,setFailedRows]=useState<CsvIssue[]>([]);
  const [word, setWord] = useState('');
  const [ruleEnv, setRuleEnv] = useState('');

  async function preview(file: string, rows: ImportRow[], columns: string, account: string, skipped: CsvIssue[]) {
    await run(async () => {
      const counts = await api<Counts>('/money/import', { method: 'POST', body: { file, account, rows, commit: false } });
      setPending({ file, rows, columns, account, counts, skipped });
    });
  }
  async function pick(f: File) {
    setError('');
    setFailedRows([]);
    const {rows,error:parseError}=parseCsvDetailed(await f.text());
    if(parseError) return setError(parseError);
    const cols = detectColumns(rows);
    if (!cols) return setError("Couldn't find date, description and amount columns in that file.");
    const {rows:parsed,skipped}=csvRowsDetailed(rows,cols);
    if(!parsed.length){setFailedRows(skipped);return setError(`No readable transactions. ${skipped.length} record${skipped.length===1?'':'s'} skipped.`);}
    const head = cols.header ? rows[0]! : null;
    const name = (i: number | undefined, fallback: string) => (i == null ? null : head ? head[i] : fallback);
    const columns = [name(cols.date, 'date'), name(cols.payee, 'description'), name(cols.amount, 'amount'), name(cols.debit, 'money out'), name(cols.credit, 'money in'), name(cols.category, 'category')].filter(Boolean).join(', ');
    await preview(f.name, parsed, columns, /visa|card|mastercard|amex/i.test(f.name) || head?.some((h) => /card no/i.test(h)) ? 'Credit card' : 'TD checking',skipped);
  }
  const commit = () => run(async () => {
    const res = await api<Counts>('/money/import', { method: 'POST', body: { file: pending!.file, account: pending!.account, rows: pending!.rows, commit: true } });
    setPending(null);
    await reload();
    setNotice(`Added ${res.added} transactions from ${pending!.file}${res.duplicates ? `, ${res.duplicates} already here` : ''}${pending!.skipped.length ? `; ${pending!.skipped.length} unreadable records skipped` : ''}`);
  });

  const envName = (id: string) => data.envelopes.find((e) => e.id === id)?.name ?? '?';

  return (
    <>
      <section className="card" aria-labelledby="h-import">
        <div className="w-head"><Upload size={16} aria-hidden /><h2 id="h-import">Import from your bank</h2></div>
        {!pending ? (
          <>
            <label className="drop" onDragOver={(e) => { e.preventDefault(); e.currentTarget.dataset.over = ''; }} onDragLeave={(e) => { delete e.currentTarget.dataset.over; }}
              onDrop={(e) => { e.preventDefault(); delete e.currentTarget.dataset.over; const f = e.dataTransfer.files[0]; if (f) void pick(f); }}>
              <Upload size={16} aria-hidden /><b>Drop a CSV here, or choose one</b>
              <span className="sub" style={{ fontSize: 12 }}>Download it from TD&apos;s website or your card&apos;s site. LifeOS never logs in to either.</span>
              <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void pick(f); e.target.value = ''; }} />
            </label>
            {error && <span role="alert" className="err">{error}</span>}
            <SkippedRows issues={failedRows}/>
          </>
        ) : (
          <div className="import">
            <b>{pending.file}</b>
            <div role="group" aria-label="Account" className="pills">
              {ACCOUNTS.slice(0, 2).map((a) => <button key={a} className="pill" aria-pressed={pending.account === a} onClick={() => void preview(pending.file, pending.rows, pending.columns, a, pending.skipped)}>{a}</button>)}
            </div>
            <dl>
              <dt>Columns</dt><dd>{pending.columns}</dd>
              <dt>File records (excluding header)</dt><dd className="m">{pending.counts.rows+pending.skipped.length}</dd>
              <dt>Readable rows</dt><dd className="m">{pending.counts.rows}</dd>
              <dt>Couldn&apos;t read, skipped</dt><dd className="m">{pending.skipped.length}</dd>
              <dt>New</dt><dd className="m">{pending.counts.fresh}</dd>
              <dt>Already in LifeOS, skipped</dt><dd className="m">{pending.counts.duplicates}</dd>
              <dt>Need an envelope</dt><dd className="m">{pending.counts.uncategorized}</dd>
              <dt>Money in, not counted as spending</dt><dd className="m">{pending.counts.income}</dd>
              <dt>Card payments and transfers, skipped so nothing counts twice</dt><dd className="m">{pending.counts.moves}</dd>
            </dl>
            <SkippedRows issues={pending.skipped}/>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn p" disabled={!pending.counts.fresh} onClick={() => void commit()}>Add {pending.counts.fresh} transactions</button>
              <button className="btn g" onClick={() => setPending(null)}>Cancel</button>
            </div>
          </div>
        )}

      </section>
      <section className="card" aria-labelledby="h-rules">
        <div className="w-head"><Tag size={16} aria-hidden /><h2 id="h-rules">Word rules</h2></div>
        <span className="sub">If a payee contains the word, it goes in that envelope. Picking an envelope for something new adds a rule.</span>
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
      </section>
      <section className="card" aria-labelledby="h-sales">
        <div className="w-head"><Percent size={16} aria-hidden /><h2 id="h-sales">Sale events</h2></div>
        <span className="sub">Used by wish-list alerts (sale started, worth waiting). Black Friday is worked out each year.</span>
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
      </section>
    </>
  );
}

function SkippedRows({issues}:{issues:CsvIssue[]}) {
  if(!issues.length)return null;
  return <details open className="sub"><summary><strong>{issues.length} unreadable record{issues.length===1?'':'s'} will not be imported</strong></summary>
    <p>Record numbers count nonblank CSV records, including the header. Review the file and fix these before retrying.</p>
    <ul>{issues.slice(0,20).map(i=><li key={i.record}>Record {i.record}: {i.reason}</li>)}</ul>
    {issues.length>20&&<span>And {issues.length-20} more unreadable records.</span>}</details>;
}
