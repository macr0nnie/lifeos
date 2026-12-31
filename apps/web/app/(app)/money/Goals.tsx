'use client';
import { useState } from 'react';
import { Pencil, Plus, Target, Trash2 } from 'lucide-react';
import { formatMoney, type SavingsGoal } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { removeLater } from '@/lib/undo';
import { Burst } from '@/components/Burst';
import { Roll } from '@/components/Roll';
import { reduced } from '@/lib/motion';
import { ColorField } from './bits';
import { amountBox, cents, COLORS, plain, type Month, type Section } from './types';

export function Goals({ month, data, patch, run, setNotice }: Section & { month: Month }) {
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [reached, setReached] = useState<string | null>(null);
  const deposit = (g: SavingsGoal, amountCents: number, undoing = false): Promise<unknown> => run(async () => {
    const row = await api<SavingsGoal>(`/goals/${g.id}/deposits`, { method: 'POST', body: { id: crypto.randomUUID(), date: data.at, amountCents } });
    patch((d) => ({ goals: d.goals.map((x) => (x.id === g.id ? row : x)), savedCents: d.savedCents + amountCents }));
    const done = row.haveCents >= row.targetCents && row.haveCents - amountCents < row.targetCents;
    setReached(done && !reduced() ? g.id : null);
    if (undoing) return setNotice(`Undone: ${g.name} is back to ${formatMoney(row.haveCents)}`);
    setNotice({ text: done ? `${g.name} reached!` : amountCents > 0 ? `${formatMoney(amountCents)} into ${g.name}` : `${formatMoney(-amountCents)} out of ${g.name}`, action: { label: 'Undo', run: () => void deposit(g, -amountCents, true) } });
  });

  return (
    <section className="card" aria-labelledby="h-goals">
      <div className="w-head"><Target size={16} aria-hidden /><h2 id="h-goals">Savings goals</h2><span className="sub">{formatMoney(data.goals.reduce((s, g) => s + g.haveCents, 0))} saved in all</span>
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
          <label>Goal amount<input name="target" className="field m" required {...amountBox()} placeholder="3000" /></label>
          <label>Already saved<input name="have" className="field m" {...amountBox('')} placeholder="0" /></label>
          <span style={{ display: 'flex', gap: 6 }}><button className="btn p" type="submit">Add goal</button><button className="btn g" type="button" onClick={() => setAdding(false)}>Cancel</button></span>
        </form>
      )}
      <div className="goals">
        {data.goals.map((g) => editing === g.id ? (
          <form key={g.id} className="goal-form" aria-label={`Edit ${g.name}`} onKeyDown={(e) => { if (e.key === 'Escape') setEditing(null); }} onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const [name, targetCents] = [String(f.get('name')).trim(), cents(String(f.get('target')))];
            if (!name || !Number.isFinite(targetCents) || targetCents <= 0) return;
            void run(async () => {
              const row = await api<SavingsGoal>(`/goals/${g.id}`, { method: 'PATCH', body: { name, targetCents, color: String(f.get('color')) } });
              patch((d) => ({ goals: d.goals.map((x) => (x.id === g.id ? row : x)) }));
              setEditing(null);
            });
          }}>
            <label>Goal name<input name="name" className="field" required maxLength={120} autoFocus defaultValue={g.name} /></label>
            <label>Amount to reach<input name="target" className="field m" required {...amountBox()} defaultValue={plain(g.targetCents)} /></label>
            <ColorField value={g.color} />
            <span style={{ display: 'flex', gap: 6 }}><button className="btn p" type="submit">Save</button><button className="btn g" type="button" onClick={() => setEditing(null)}>Cancel</button></span>
          </form>
        ) : (
          <div key={g.id} className="goal" role="group" aria-label={g.name}>
            <div className="env-line"><b>{g.name}</b><span><Roll className="m" value={g.haveCents} text={formatMoney(g.haveCents)} /> <span className="sub">/ {formatMoney(g.targetCents)} · {Math.round((g.haveCents / g.targetCents) * 100)}%</span></span></div>
            <span className="bar"><i style={{ width: `${Math.min(1, g.haveCents / g.targetCents) * 100}%`, background: `var(--${g.color})` }} /></span>
            {reached === g.id && <Burst color={`var(--${g.color})`} />}
            {month.current && (
              <form className="pills" onSubmit={(e) => {
                e.preventDefault();
                const c = cents(String(new FormData(e.currentTarget).get('amount')));
                if (!Number.isFinite(c) || !c) return;
                void deposit(g, c);
                e.currentTarget.reset();
              }}>
                {[2000, 5000, 10000].map((c) => <button key={c} type="button" className="pill" onClick={() => void deposit(g, c)}>+ {formatMoney(c)}</button>)}
                <label><span className="sr-only">Other amount for {g.name}, negative takes out</span><input name="amount" className="field" required {...amountBox('(?=.*[1-9])-?')} placeholder="other, or -50" /></label>
              </form>
            )}
            <button className="btn g i goal-edit quiet" aria-label={`Edit goal ${g.name}`} onClick={() => setEditing(g.id)}><Pencil size={14} /></button>
            <button className="btn g i goal-del quiet" aria-label={`Delete goal ${g.name}`} onClick={() => removeLater(`goal ${g.name}`, () => patch((d) => ({ goals: d.goals.filter((x) => x.id !== g.id) })), () => patch((d) => ({ goals: [...d.goals.filter((x) => x.id !== g.id), g] })), () => api(`/goals/${g.id}`, { method: 'DELETE' }))}><Trash2 size={14} /></button>
          </div>
        ))}
      </div>
      {!data.goals.length && !adding && <span className="sub">Name something to save for, and watch the bar fill as you go.</span>}
      {!month.current && data.goals.length > 0 && <span className="sub">Goals show where they stand today. Go to this month to add savings.</span>}
    </section>
  );
}
