import { ArrowLeftRight } from 'lucide-react';
import { addMonths, formatMoney, monthCompare } from '@lifeos/shared';
import { showDate } from '@/lib/dates';
import { type MoneyData, type Month } from './types';
import '@/components/stats.css';

const SHOWN = 5;
const percent = (r: number) => `${Math.round(r * 100)}%`;

// How much of the income was kept, and which envelopes moved since the month before.
export function Changes({ data, month }: { data: MoneyData; month: Month }) {
  const c = monthCompare(data.transactions, data.envelopes, data.at);
  if (!month.income && !month.spent) return null;
  const lastMonth = new Date(`${addMonths(month.first, -1)}T12:00:00`).toLocaleDateString(undefined, { month: 'long' });
  // The biggest rises and the biggest drops matter most, whichever way they go.
  const changes = [...c.changes].sort((a, b) => Math.abs(b.now - b.before) - Math.abs(a.now - a.before)).slice(0, SHOWN).sort((a, b) => b.now - b.before - (a.now - a.before));
  const top = Math.max(1, ...changes.flatMap((x) => [x.now, x.before]));
  const partial = data.at !== month.last;
  return (
    <section className="card" aria-labelledby="h-changes" style={{ '--c': 'var(--blue)' } as React.CSSProperties}>
      <div className="w-head"><ArrowLeftRight size={16} aria-hidden /><h2 id="h-changes">What changed</h2><span className="sub">{partial ? `compared with ${lastMonth} up to ${showDate(c.until)}` : `compared with ${lastMonth}`}</span></div>
      <div className="changes">
        <div className="rate">
          <span>Savings rate</span>
          <b className="m">{c.rate == null ? '–' : percent(c.rate)}</b>
          <span className="sub">{c.rate == null ? 'add income to see this' : c.rate < 0 ? 'you spent more than came in' : `of your income not spent${partial ? ' so far' : ''}`}{c.lastRate != null && ` · ${percent(c.lastRate)} in ${lastMonth}`}</span>
        </div>
        {!c.spentBefore ? <span className="sub">Nothing was spent in {lastMonth}{partial ? ' by this day' : ''}, so there is nothing to compare yet.</span> : (
          <ul>
            {changes.map((x) => {
              const e = data.envelopes.find((y) => y.id === x.id);
              return (
                <li key={x.id ?? 'none'} style={{ '--c': `var(--${e?.color ?? 'overlay1'})` } as React.CSSProperties}>
                  <span>{e?.name ?? 'No envelope'}</span>
                  <span className="pair" role="img" aria-label={`${formatMoney(x.now)}, was ${formatMoney(x.before)}`} title={`${formatMoney(x.now)}, was ${formatMoney(x.before)}`}><i style={{ width: `${(x.now / top) * 100}%` }} /><i style={{ width: `${(x.before / top) * 100}%` }} /></span>
                  <span><span className="m">{formatMoney(Math.abs(x.now - x.before))}</span> {x.now > x.before ? 'more' : 'less'}</span>
                </li>
              );
            })}
            {!changes.length && <li className="sub">Every envelope is the same as in {lastMonth}.</li>}
          </ul>
        )}
      </div>
    </section>
  );
}
