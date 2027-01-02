'use client';
import { useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { formatMoney, parseSpend, usuals, type IsoDate, type Transaction } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { shake } from '@/lib/motion';
import { TabPill } from '@/components/TabPill';
import type { Month, Section } from './types';
import { useKept } from '@/lib/kept';

interface Entry { payee: string; amountCents: number; envelopeId: string | null }

export function QuickAdd({ data, patch, run, setNotice, month, today, onAdded }: Section & { month: Month; today: IsoDate; onAdded: (id: string) => void }) {
  const [draft, setDraft] = useState('');
  const [mode, setMode] = useKept<'out' | 'in'>('money.quickAdd', 'out');
  const [date, setDate] = useState<IsoDate | null>(null); // null: today, or the first of another month
  const box = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const plus = draft.trim().startsWith('+');
  const income = mode === 'in' || plus;
  const text = plus ? draft.trim().slice(1) : draft;
  const parsed = income ? parseSpend(text, [], []) : parseSpend(text, data.envelopes, data.rules);
  const envName = (id: string | null) => data.envelopes.find((e) => e.id === id)?.name;
  const repeat = usuals(data.transactions, month.first.slice(0, 7), income);

  const add = (entry: Entry) => run(async () => {
    const row = await api<Transaction>('/transactions', { method: 'POST', body: { id: crypto.randomUUID(), date: date ?? (month.current ? today : month.first), ...entry } });
    patch((d) => ({ transactions: [row, ...d.transactions] }));
    onAdded(row.id);
    setDraft('');
    input.current?.focus();
    setNotice({
      text: row.amountCents < 0 ? `${formatMoney(-row.amountCents)} in from ${row.payee}` : `${formatMoney(row.amountCents)} at ${row.payee}${envName(row.envelopeId) ? ` · ${envName(row.envelopeId)}` : ''}`,
      action: { label: 'Undo', run: () => void run(async () => { await api(`/transactions/${row.id}`, { method: 'DELETE' }); patch((d) => ({ transactions: d.transactions.filter((t) => t.id !== row.id) })); }) },
    });
  });

  return (
    <form ref={box} className="capture-box quick" onSubmit={(e) => {
      e.preventDefault();
      if (!parsed) { shake(box.current); return setNotice(income ? 'Write an amount and where it came from: 1500 paycheck' : 'Write an amount and where: 12.50 tesco'); }
      void add({ ...parsed, amountCents: income ? -parsed.amountCents : parsed.amountCents });
    }}>
      <div className="quick-row">
        <div className="pills" role="tablist" aria-label="Spent or income"><TabPill />
          <button type="button" role="tab" className="pill" aria-selected={!income} onClick={() => { setMode('out'); if (plus) setDraft(text.trim()); input.current?.focus(); }}>Spent</button>
          <button type="button" role="tab" className="pill" aria-selected={income} onClick={() => { setMode('in'); input.current?.focus(); }}>Income</button>
        </div>
        <label style={{ flex: '1 1 200px', display: 'flex' }}><span className="sr-only">{income ? 'Add income' : 'Add spending'}</span>
          <input ref={input} id="new-amount" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={income ? '1500 paycheck' : '12.50 tesco, or tesco 12.50'} /></label>
        <label><span className="sr-only">Date</span><input className="quick-date" type="date" required value={date ?? (month.current ? today : month.first)} min={month.first} max={month.last} onChange={(e) => setDate(e.target.value || null)} /></label>
        <button type="submit" className="btn p">Add</button>
      </div>
      {parsed ? (
        <div className="pills"><span className="chip pop">{income && '+'}{formatMoney(parsed.amountCents)}</span><span className="chip">{parsed.payee}</span>{!income && <span className="chip">{envName(parsed.envelopeId) ?? 'no envelope yet'}</span>}</div>
      ) : repeat.length > 0 && (
        <div className="pills again-row" role="group" aria-label="Add again"><span className="sub again">Again</span>
          {repeat.map((t) => <button key={t.id} type="button" className="pill" onClick={() => void add({ payee: t.payee, amountCents: t.amountCents, envelopeId: envName(t.envelopeId) ? t.envelopeId : null })}><Plus size={12} aria-hidden />{t.payee} <span className="m">{formatMoney(Math.abs(t.amountCents))}</span></button>)}
        </div>
      )}
    </form>
  );
}
