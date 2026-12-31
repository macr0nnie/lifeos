'use client';
import { useId } from 'react';
import Link from 'next/link';
import { Wallet } from 'lucide-react';
import { formatMoney, monthRange } from '@lifeos/shared';
import { CardHead } from '@/components/CardHead';
import type { Home, Widget } from './Widgets';

const SPENT_COLORS = ['red', 'blue', 'mauve', 'green'];

export function Budget({ home }: { home: Home }) {
  const heading = useId();
  const m = home.money;
  const { first, last } = monthRange(home.today);
  const spend = (m?.transactions ?? []).filter((t) => t.amountCents > 0 && t.date >= first && t.date <= last);
  const budget = (m?.envelopes ?? []).reduce((s, e) => s + e.limitCents, 0);
  const spent = spend.reduce((s, t) => s + t.amountCents, 0);
  const parts = (m?.envelopes ?? []).map((e) => ({ name: e.name, cents: spend.filter((t) => t.envelopeId === e.id).reduce((a, t) => a + t.amountCents, 0) })).filter((p) => p.cents > 0).sort((a, b) => b.cents - a.cents);
  const shown = parts.slice(0, 3);
  const rest = spent - shown.reduce((sum, p) => sum + p.cents, 0);
  const all = [...shown, ...(rest > 0 ? [{ name: 'Other', cents: rest }] : [])];
  return (
    <section className="card widget" aria-labelledby={heading}>
      <CardHead id={heading} icon={Wallet} color="red" title="Budget" note={new Date(`${home.today}T12:00:00`).toLocaleDateString(undefined, { month: 'long' })}><Link href="/money">Money →</Link></CardHead>
      {m && budget > 0 && (
        <>
          <div className="big-line"><b>{formatMoney(Math.abs(budget - spent))}</b><span className="sub">{spent > budget ? 'over' : 'left of'} {formatMoney(budget)}</span></div>
          <span className="spent-bar" aria-hidden>{all.map((p, i) => <i key={p.name} style={{ width: `${(p.cents / Math.max(spent, budget)) * 100}%`, background: `var(--${SPENT_COLORS[i]})` }} />)}</span>
          <div className="facts">{all.map((p, i) => <span key={p.name} style={{ '--c': `var(--${SPENT_COLORS[i]})` } as React.CSSProperties}><i /><span className="cut">{p.name}</span><b className="m">{formatMoney(p.cents)}</b></span>)}{!all.length && <span>Nothing spent yet</span>}</div>
        </>
      )}
      {m && !budget && <div className="empty">No budget yet. <Link href="/money">Set up envelopes</Link></div>}
    </section>
  );
}

export const budget: Widget = { topic: 'Money', about: 'What is left this month and where it went', styles: [{ id: 'bar', name: 'Bar', View: Budget }] };
