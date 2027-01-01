'use client';
import { useEffect, useState } from 'react';
import { ArrowDownToLine, Receipt, Shapes, Trash2 } from 'lucide-react';
import { formatMoney, type Transaction } from '@lifeos/shared';
import { showDate } from '@/lib/dates';
import { api } from '@/lib/client-api';
import { startDrag } from '@/lib/drag';
import { removeLater } from '@/lib/undo';
import { TabPill } from '@/components/TabPill';
import { EnvelopeIco } from './bits';
import { amountBox, cents, plain, type Month, type Section } from './types';
import { useKept } from '@/lib/kept';

const SHOWN = 12;
export type File = (t: Transaction, envelopeId: string) => void;

// One transaction at a time: press an envelope, or its number.
export function Sorter({ data, month, file }: Section & { month: Month; file: File }) {
  const [skipped, setSkipped] = useState<string[]>([]);
  const waiting = month.unfiled.filter((t) => !skipped.includes(t.id));
  const t = waiting[0];
  useEffect(() => {
    if (!t) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest('input, select, textarea, [contenteditable]')) return;
      const envelope = /^[1-9]$/.test(e.key) && data.envelopes[Number(e.key) - 1];
      if (envelope) file(t, envelope.id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  if (!t || !data.envelopes.length) return null;
  return (
    <section className="card sorter" aria-labelledby="h-sort">
      <div className="w-head"><Shapes size={16} aria-hidden /><h2 id="h-sort">Where does this go?</h2><span className="sub">{waiting.length} to sort · pick once and the same payee sorts itself</span><button className="btn g sm" onClick={() => setSkipped([...skipped, t.id])}>Skip</button></div>
      <div className="sort-row" key={t.id}>
        <span className="sort-what"><b>{t.payee}</b> <span className="m">{formatMoney(t.amountCents)}</span> <span className="sub">{showDate(t.date)}</span></span>
        <div className="pills" role="group" aria-label={`Envelope for ${t.payee}`}>
          {data.envelopes.map((e, i) => <button key={e.id} className="pill" onClick={() => file(t, e.id)}><i className="dot" style={{ background: `var(--${e.color})` }} />{e.name}{i < 9 && <kbd aria-hidden>{i + 1}</kbd>}</button>)}
        </div>
      </div>
    </section>
  );
}

export function Transactions({ month, filter, show, freshId, foundId, file, ...s }: Section & { month: Month; filter: string; show: (filter: string) => void; freshId: string | null; foundId: string | null; file: File }) {
  const { data, patch } = s;
  const [showAll, setShowAll] = useKept('money.showAll', false);
  const [editing, setEditing] = useState<string | null>(null);
  const env = (t: Transaction) => data.envelopes.find((e) => e.id === t.envelopeId);
  const envelope = data.envelopes.find((e) => e.id === filter);
  const waiting = new Set(month.unfiled.map((t) => t.id));
  const all = data.transactions.filter((t) => t.date >= month.first && t.date <= month.last).sort((a, b) => b.date.localeCompare(a.date));
  const list = all.filter((t) => (filter === 'in' ? t.amountCents < 0 : filter === 'none' ? waiting.has(t.id) : envelope ? t.envelopeId === filter : true));
  const rows = showAll || list.slice(SHOWN).some((t) => t.id === foundId) ? list : list.slice(0, SHOWN);
  const days = [...new Set(rows.map((t) => t.date))];
  const remove = (t: Transaction) => removeLater(`${t.payee} on ${t.date}`, () => patch((d) => ({ transactions: d.transactions.filter((x) => x.id !== t.id) })),
    () => patch((d) => ({ transactions: [...d.transactions.filter((x) => x.id !== t.id), t] })), () => api(`/transactions/${t.id}`, { method: 'DELETE' }));
  const drag = (e: React.PointerEvent<HTMLElement>, t: Transaction) => {
    if (t.amountCents < 0 || (e.target as HTMLElement).closest('select, .btn')) return;
    startDrag(e, { zone: '[data-envelope]', onDrop: (target) => { const id = target?.dataset.envelope; if (id && id !== t.envelopeId) file(t, id); } });
  };

  return (
    <section className="card" aria-labelledby="h-tx">
      <div className="w-head"><Receipt size={16} aria-hidden /><h2 id="h-tx">Transactions</h2><span className="sub">{list.length} in {month.name}<span className="mouse-hint"> · click to edit, or drag onto an envelope</span></span></div>
      <div className="pills" role="tablist" aria-label="Filter"><TabPill />
        <button role="tab" className="pill" aria-selected={filter === 'all'} onClick={() => show('all')}>All</button>
        <button role="tab" className="pill" aria-selected={filter === 'none'} onClick={() => show('none')}>Needs an envelope <span className="m">{waiting.size}</span></button>
        <button role="tab" className="pill" aria-selected={filter === 'in'} onClick={() => show('in')}>Money in</button>
        {envelope && <button role="tab" className="pill" aria-selected onClick={() => show('all')}>{envelope.name}</button>}
      </div>
      {days.map((d) => (
        <div key={d} className="tx-day">
          <span className="m sub">{showDate(d)}</span>
          {rows.filter((t) => t.date === d).map((t) => editing === t.id ? <EditRow key={t.id} t={t} month={month} close={() => setEditing(null)} {...s} /> : (
            <div key={t.id} data-id={t.id} className="tx" data-fresh={freshId === t.id || undefined} data-drag={t.amountCents > 0 || undefined} onPointerDown={(e) => drag(e, t)}>
              {t.amountCents < 0 ? <ArrowDownToLine className="ico" size={16} aria-hidden style={{ color: 'var(--green-text)' }} /> : <EnvelopeIco name={env(t)?.name} color={env(t)?.color} />}
              <button className="plain tx-name" aria-label={`Edit ${t.payee}`} title={`${t.account} · ${t.source === 'csv' ? t.importFile : 'added by you'}`} onClick={() => setEditing(t.id)}>{t.payee}</button>
              {t.amountCents > 0 && data.envelopes.length > 0 && (
                <label className="tx-env" style={{ '--c': `var(--${env(t)?.color ?? 'overlay1'})` } as React.CSSProperties}><span className="sr-only">Envelope for {t.payee}</span>
                  <select value={waiting.has(t.id) ? '' : t.envelopeId ?? ''} onChange={(e) => file(t, e.target.value)}>
                    <option value="" disabled>Pick an envelope</option>
                    {data.envelopes.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                  </select>
                </label>
              )}
              <span className="m tx-amount" style={{ color: t.amountCents < 0 ? 'var(--green)' : undefined }}>{t.amountCents < 0 && '+'}{formatMoney(Math.abs(t.amountCents))}</span>
              <button className="btn g i quiet" aria-label={`Delete ${t.payee} ${formatMoney(Math.abs(t.amountCents))}`} onClick={() => remove(t)}><Trash2 size={14} /></button>
            </div>
          ))}
        </div>
      ))}
      {!list.length && <span className="sub">{all.length ? 'Nothing here.' : `Nothing in ${month.name} yet. Add it above, or drop in a CSV from your bank.`}</span>}
      {list.length > SHOWN && <button className="btn g sm" style={{ alignSelf: 'flex-start' }} onClick={() => setShowAll(!showAll)}>{showAll ? 'Show fewer' : `Show all ${list.length}`}</button>}
    </section>
  );
}

function EditRow({ t, month, close, patch, run }: Section & { t: Transaction; month: Month; close: () => void }) {
  return (
    <form className="tx" aria-label={`Edit ${t.payee}`} onKeyDown={(e) => { if (e.key === 'Escape') close(); }} onSubmit={(e) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      const amount = cents(String(f.get('amount')));
      if (!Number.isFinite(amount) || amount <= 0) return;
      void run(async () => {
        const res = await api<{ transaction: Transaction }>(`/transactions/${t.id}`, { method: 'PATCH', body: { payee: f.get('payee'), date: f.get('date'), amountCents: t.amountCents < 0 ? -amount : amount } });
        patch((d) => ({ transactions: d.transactions.map((x) => (x.id === t.id ? res.transaction : x)) }));
        close();
      });
    }}>
      <label style={{ flex: '1 1 140px' }}><span className="sr-only">Payee</span><input name="payee" className="field" required maxLength={120} autoFocus defaultValue={t.payee} /></label>
      <label><span className="sr-only">Amount</span><input name="amount" className="field m" style={{ width: 90 }} required {...amountBox()} defaultValue={plain(Math.abs(t.amountCents))} /></label>
      <label><span className="sr-only">Transaction date</span><input name="date" type="date" className="field" required min={month.first} max={month.last} defaultValue={t.date} /></label>
      <button className="btn p sm" type="submit">Save</button><button className="btn g sm" type="button" onClick={close}>Cancel</button>
    </form>
  );
}
