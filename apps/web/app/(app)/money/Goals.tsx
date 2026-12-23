'use client';
import { useState } from 'react';
import { Heart, Plus, Trash2 } from 'lucide-react';
import { formatMoney, type SavingsGoal } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { removeLater } from '@/lib/undo';
import { Burst } from '@/components/Burst';
import { Roll } from '@/components/Roll';
import { reduced } from '@/lib/motion';
import { Ico, Jar } from './bits';
import { cents, COLORS, type Month, type Section } from './types';

export function Goals({ month, data, patch, run, setNotice }: Section & { month: Month }) {
  const [adding, setAdding] = useState(false);
  const [reached, setReached] = useState<string | null>(null);
  const [coin, setCoin] = useState<{ id: string; n: number } | null>(null); // the last coin dropped in
  const deposit = (g: SavingsGoal, amountCents: number, undoing = false): Promise<void> => run(async () => {
    const row = await api<SavingsGoal>(`/goals/${g.id}/deposits`, { method: 'POST', body: { id: crypto.randomUUID(), date: data.at, amountCents } });
    patch((d) => ({ goals: d.goals.map((x) => (x.id === g.id ? row : x)), savedCents: d.savedCents + amountCents }));
    const done = row.haveCents >= row.targetCents && row.haveCents - amountCents < row.targetCents;
    if (amountCents > 0) setCoin((c) => ({ id: g.id, n: (c?.n ?? 0) + 1 }));
    setReached(done && !reduced() ? g.id : null);
    if (undoing) return setNotice(`Undone: ${g.name} is back to ${formatMoney(row.haveCents)}`);
    setNotice({ text: done ? `${g.name} reached!` : amountCents > 0 ? `${formatMoney(amountCents)} into ${g.name}` : `${formatMoney(-amountCents)} out of ${g.name}`, action: { label: 'Undo', run: () => void deposit(g, -amountCents, true) } });
  });

  return (
    <section className="card" aria-labelledby="h-goals">
      <div className="w-head"><Ico icon={Heart} color="pink" /><h2 id="h-goals">Savings jars</h2><span className="sub">{formatMoney(data.goals.reduce((s, g) => s + g.haveCents, 0))} saved in all</span>
        {!adding && <button className="btn p" onClick={() => setAdding(true)}><Plus size={14} /> New goal</button>}</div>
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
      <div className="jars">
        {data.goals.map((g) => (
          <div key={g.id} className="goal" role="group" aria-label={g.name}>
            <Jar id={g.id} share={g.haveCents / g.targetCents} color={g.color} drop={coin?.id === g.id ? coin.n : undefined} />
            {reached === g.id && <Burst color={`var(--${g.color})`} />}
            <b>{g.name}</b>
            <span><Roll value={g.haveCents} text={formatMoney(g.haveCents)} /> <span className="sub">/ {formatMoney(g.targetCents)} · {Math.round((g.haveCents / g.targetCents) * 100)}%</span></span>
            {month.current && (
              <form className="pills" onSubmit={(e) => {
                e.preventDefault();
                const c = cents(String(new FormData(e.currentTarget).get('amount')));
                if (!Number.isFinite(c) || !c) return;
                void deposit(g, c);
                e.currentTarget.reset();
              }}>
                {[2000, 5000, 10000].map((c) => <button key={c} type="button" className="pill" onClick={() => void deposit(g, c)}>+ {formatMoney(c)}</button>)}
                <label><span className="sr-only">Other amount for {g.name}, negative takes out</span><input name="amount" className="field" placeholder="other, or -50" /></label>
              </form>
            )}
            <button className="btn g i goal-del" aria-label={`Delete goal ${g.name}`} onClick={() => removeLater(`goal ${g.name}`, () => patch((d) => ({ goals: d.goals.filter((x) => x.id !== g.id) })), () => patch((d) => ({ goals: [...d.goals.filter((x) => x.id !== g.id), g] })), () => api(`/goals/${g.id}`, { method: 'DELETE' }))}><Trash2 size={14} /></button>
          </div>
        ))}
      </div>
      {!data.goals.length && !adding && <span className="sub">Name something to save for, and watch its jar fill as you go.</span>}
      {!month.current && data.goals.length > 0 && <span className="sub">Goals show where they stand today. Go to this month to add savings.</span>}
    </section>
  );
}
