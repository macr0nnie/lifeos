'use client';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { formatMoney } from '@lifeos/shared';
import type { MoneyData, Month } from './types';

// The year at a glance; each month is a button that opens it.
export function YearStrip({ data, month, thisMonth, open, move }: { data: MoneyData; month: Month; thisMonth: string; open: (first: string) => void; move: (n: number) => void }) {
  const year = month.first.slice(0, 4);
  const months = Array.from({ length: 12 }, (_, i) => {
    const key = `${year}-${String(i + 1).padStart(2, '0')}`;
    const saved = data.months.find((m) => m.month === key);
    const shown = month.first.startsWith(key);
    return { key, shown, inCents: shown ? month.income : saved?.inCents ?? 0, outCents: shown ? month.spent : saved?.outCents ?? 0 };
  });
  const top = Math.max(1, ...months.flatMap((m) => [m.inCents, m.outCents]));
  const label = (key: string, style: 'short' | 'long') => new Date(`${key}-01T12:00:00`).toLocaleDateString(undefined, { month: style });

  return (
    <section className="card year" aria-label={`Months of ${year}`}>
      <div className="w-head">
        <h2>{year}</h2>
        <span className="sub keys"><i style={{ background: 'var(--green)' }} /> money in <i style={{ background: 'var(--mauve)' }} /> spent</span>
        <button className="btn g i" aria-label="Earlier month" onClick={() => move(-1)}><ChevronLeft size={16} /></button>
        <button className="btn g sm" disabled={month.current} onClick={() => open(thisMonth)}>This month</button>
        <button className="btn g i" aria-label="Later month" onClick={() => move(1)}><ChevronRight size={16} /></button>
      </div>
      <div className="year-months">
        {months.map((m) => {
          const text = `${label(m.key, 'long')}: ${formatMoney(m.inCents)} in, ${formatMoney(m.outCents)} spent`;
          return (
            <button key={m.key} aria-label={text} title={text} aria-current={m.shown ? 'date' : undefined} data-now={thisMonth.startsWith(m.key) || undefined} onClick={() => open(`${m.key}-01`)}>
              <span className="year-bars" aria-hidden>
                <i style={{ transform: `scaleY(${m.inCents / top})`, background: 'var(--green)' }} />
                <i style={{ transform: `scaleY(${m.outCents / top})`, background: 'var(--mauve)' }} />
              </span>
              {label(m.key, 'short')}
            </button>
          );
        })}
      </div>
    </section>
  );
}
