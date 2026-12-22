'use client';
import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { formatMoney, type SavingsGoal } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { removeLater } from '@/lib/undo';
import { Burst } from '@/components/Burst';
import { Roll } from '@/components/Roll';
import { reduced } from '@/lib/motion';
import { cents, COLORS, type Month, type Section } from './types';

export function Goals({ month, data, patch, run, setNotice }: Section & { month: Month }) {
  const [adding, setAdding] = useState(false);
  const [reached, setReached] = useState<string | null>(null);
  const deposit = (g: SavingsGoal, amountCents: number, undoing = false): Promise<void> => run(async () => {
    const row = await api<SavingsGoal>(`/goals/${g.id}/deposits`, { method: 'POST', body: { id: crypto.randomUUID(), date: data.at, amountCents } });
    patch((d) => ({ goals: d.goals.map((x) => (x.id === g.id ? row : x)), savedCents: d.savedCents + amountCents }));
    const done = row.haveCents >= row.targetCents && row.haveCents - amountCents < row.targetCents;
    setReached(done && !reduced() ? g.id : null);
    if (undoing) return setNotice(`Undone: ${g.name} is back to ${formatMoney(row.haveCents)}`);
    setNotice({ text: done ? `${g.name} reached!` : amountCents > 0 ? `${formatMoney(amountCents)} into ${g.name}` : `${formatMoney(-amountCents)} out of ${g.name}`, action: { label: 'Undo', run: () => void deposit(g, -amountCents, true) } });
  });

  return (
    <section className="card" aria-labelledby="h-goals">
      <div className="w-head"><h2 id="h-goals">Savings goals</h2><span className="sub">{formatMoney(data.goals.reduce((s, g) => s + g.haveCents, 0))} saved in all</span>
        {!adding && <button className="btn sm" onClick={() => setAdding(true)}><Plus size={14} /> New goal</button>}</div>
      {adding && (
        <form className="goal-form" onKeyDown={(e) => { if (e.key === 'Escape') setAdding(false); }} onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const [name, target, have] = [String(f.get('name')).trim(), cents(String(f.get('target'))), cents(String(f.get('have')) || '0')];
          if (!name || !Number.isFinite(target) || target <= 0 || !Number.isFinite(have) || have < 0) return;
          void run(async () => {
            const row = await api<SavingsGoal>('/goals', { method: 'POST', body: { id: crypto.randomUUID(), name, targetCents: target, haveCents: have, color: COLORS[(data.goals.length + 5) % COLORS.length] } });
            patch((d) => ({ goals: [...d.goals, row] }));
            setAdding(false);
          });
        }}>
          <label>Saving for<input name="name" className="field" required maxLength={120} autoFocus placeholder="Emergency fund" /></label>
          <label>Goal amount<input name="target" className="field m" required inputMode="decimal" placeholder="3000" /></label>
          <label>Already saved<input name="have" className="field m" inputMode="decimal" placeholder="0" /></label>
          <span style={{ display: 'flex', gap: 6 }}><button className="btn p" type="submit">Add goal</button><button className="btn g" type="button" onClick={() => setAdding(false)}>Cancel</button></span>
        </form>
      )}
      {data.goals.map((g) => {
        const share = g.haveCents / g.targetCents;
        return (
          <div key={g.id} className="goal" role="group" aria-label={g.name}>
            <span className="jar" aria-hidden style={{ borderColor: `var(--${g.color})` }}><i style={{ transform: `scaleY(${Math.min(1, share)})`, background: `var(--${g.color})` }} /></span>
            {reached === g.id && <Burst color={`var(--${g.color})`} />}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center' }}><b style={{ flex: 1 }}>{g.name}</b><span className="m sub">{Math.round(share * 100)}%</span>
                <button className="btn g i" aria-label={`Delete goal ${g.name}`} onClick={() => removeLater(`goal ${g.name}`, () => patch((d) => ({ goals: d.goals.filter((x) => x.id !== g.id) })), () => patch((d) => ({ goals: [...d.goals.filter((x) => x.id !== g.id), g] })), () => api(`/goals/${g.id}`, { method: 'DELETE' }))}><Trash2 size={14} /></button></div>
              <div><Roll className="m goal-num" value={g.haveCents} text={formatMoney(g.haveCents)} /> <span className="sub">of {formatMoney(g.targetCents)}</span></div>
              {month.current && (
                <form className="pills goal-add" onSubmit={(e) => {
                  e.preventDefault();
                  const c = cents(String(new FormData(e.currentTarget).get('amount')));
                  if (!Number.isFinite(c) || !c) return;
                  void deposit(g, c);
                  e.currentTarget.reset();
                }}>
                  {[2000, 5000, 10000].map((c) => <button key={c} type="button" className="pill" onClick={() => void deposit(g, c)}>+ {formatMoney(c)}</button>)}
                  <label><span className="sr-only">Other amount for {g.name}, negative takes out</span><input name="amount" className="field m" placeholder="other, or -50" /></label>
                </form>
              )}
            </div>
          </div>
        );
      })}
      {!data.goals.length && !adding && <span className="sub">Name something to save for, and fill its jar as you go.</span>}
      {!month.current && data.goals.length > 0 && <span className="sub">Goals show where they stand today. Go to this month to add savings.</span>}
    </section>
  );
}
