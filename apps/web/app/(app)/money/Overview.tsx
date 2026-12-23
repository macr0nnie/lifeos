'use client';
import { useState } from 'react';
import { ArrowDownToLine, ChartLine, ChartPie, Heart, Sprout, Wallet } from 'lucide-react';
import { addDays, formatMoney } from '@lifeos/shared';
import { Roll } from '@/components/Roll';
import { Ico } from './bits';
import { shortDay, type MoneyData, type Month } from './types';

interface Props { data: MoneyData; month: Month; filter: string; show: (filter: string) => void }

const tint = (color: string) => ({ '--c': `var(--${color})` }) as React.CSSProperties;

export function Numbers({ data, month, filter, show }: Props) {
  const { income, spent, budget, current } = month;
  const left = budget - spent;
  const over = income - spent - data.savedCents;
  const daysLeft = month.days - month.day + 1;
  const pressed = filter === 'in';
  return (
    <div className="numbers" role="group" aria-label={`${month.name} totals`}>
      <div className="num" style={tint(budget && left < 0 ? 'red' : 'mauve')}>
        <Ico icon={Wallet} color={budget && left < 0 ? 'red' : 'mauve'} />
        <span>{budget && left < 0 ? 'Over budget' : current ? 'Left to spend' : 'Left in budget'}</span>
        <Roll className="hero-num" value={Math.abs(left)} text={budget ? formatMoney(Math.abs(left)) : '–'} />
        <span className="sub">{!budget ? 'set a budget below' : current && left > 0 ? `${formatMoney(Math.floor(left / daysLeft))} a day for ${daysLeft} day${daysLeft === 1 ? '' : 's'}` : `of ${formatMoney(budget)}`}</span>
      </div>
      <button className="num" data-stat="Income" aria-pressed={pressed} style={tint('green')} onClick={() => show(pressed ? 'all' : 'in')}>
        <Ico icon={ArrowDownToLine} color="green" /><span>Income</span><Roll value={income} text={formatMoney(income)} /><span className="sub">{pressed ? 'showing money in' : 'see money in'}</span>
      </button>
      <div className="num" data-stat="Saved" style={tint('pink')}>
        <Ico icon={Heart} color="pink" /><span>Saved</span><Roll value={data.savedCents} text={formatMoney(data.savedCents)} /><span className="sub">into your jars</span>
      </div>
      <div className="num" data-stat="Left over" style={tint('yellow')}>
        <Ico icon={Sprout} color="yellow" /><span>Left over</span><Roll value={over} text={income ? formatMoney(over) : '–'} style={{ color: income && over < 0 ? 'var(--red)' : undefined }} /><span className="sub">{income ? 'after spending and saving' : 'add income to see this'}</span>
      </div>
    </div>
  );
}

// Where the money went. The list does what the ring does, for keyboards and screen readers.
export function Activity({ data, month, filter, show }: Props) {
  const [hover, setHover] = useState<string | null>(null);
  const parts = [
    ...data.envelopes.map((e) => ({ id: e.id, name: e.name, amount: month.spentIn(e.id), color: `var(--${e.color})` })),
    { id: 'none', name: 'No envelope', amount: month.unfiled.reduce((s, t) => s + t.amountCents, 0), color: 'var(--overlay1)' },
  ].filter((p) => p.amount > 0).sort((a, b) => b.amount - a.amount);
  const GAP = parts.length > 1 ? 0.8 : 0; // the ring is 100 long
  const sizes = parts.map((p) => (100 * p.amount) / month.spent);
  const on = parts.find((p) => p.id === hover) ?? parts.find((p) => p.id === filter);

  return (
    <section className="card activity" aria-labelledby="h-activity">
      <div className="w-head"><Ico icon={ChartPie} color="peach" /><h2 id="h-activity">Where it went</h2><span className="sub" style={{ textAlign: 'right' }}>{month.name}</span></div>
      <div className="ring-row">
      <div className="ring">
        <svg viewBox="0 0 200 200" aria-hidden>
          <circle cx={100} cy={100} r={86} fill="none" stroke="var(--track)" strokeWidth={parts.length ? 0 : 21} />
          {parts.map((p, i) => (
            <circle key={p.id} cx={100} cy={100} r={86} pathLength={100} fill="none" stroke={p.color} strokeWidth={21}
              strokeDasharray={`${Math.max(0.4, sizes[i]! - GAP)} 100`} strokeDashoffset={-sizes.slice(0, i).reduce((s, x) => s + x, 0)}
              opacity={on && on.id !== p.id ? 0.3 : 1} onPointerEnter={() => setHover(p.id)} onPointerLeave={() => setHover(null)} onClick={() => show(filter === p.id ? 'all' : p.id)} />
          ))}
        </svg>
        <div className="ring-text"><b data-stat="Spent"><Roll value={on?.amount ?? month.spent} text={formatMoney(on?.amount ?? month.spent)} /></b><span>{on ? `${on.name} · ${Math.round((on.amount / month.spent) * 100)}%` : month.current ? 'spent this month' : `spent in ${month.name}`}</span></div>
      </div>
      <div className="ring-key" role="group" aria-label="Spending by envelope">
        {parts.map((p) => (
          <button key={p.id} aria-pressed={filter === p.id} onPointerEnter={() => setHover(p.id)} onPointerLeave={() => setHover(null)} onClick={() => show(filter === p.id ? 'all' : p.id)}>
            <i className="dot" style={{ background: p.color }} /><span>{p.name}</span><span className="sub">{formatMoney(p.amount)}</span><b>{Math.round((p.amount / month.spent) * 100)}%</b>
          </button>
        ))}
        {!parts.length && <span className="sub">Nothing spent in {month.name} yet.</span>}
      </div>
      </div>
    </section>
  );
}

// Spending so far against an even pace. Hover, touch or use the arrow keys to read any day.
export function Pace({ month }: { month: Month }) {
  const { first, days, day, spent, budget, current, spending } = month;
  const [picked, setPicked] = useState<number | null>(null);
  const totals: number[] = [];
  for (let i = 0; i < day; i++) totals.push((totals[i - 1] ?? 0) + spending.filter((t) => t.date === addDays(first, i)).reduce((s, t) => s + t.amountCents, 0));
  const top = Math.max(budget, spent, 1);
  const x = (i: number) => (i / (days - 1)) * 100;
  const y = (v: number) => 100 - (v / top) * 100;
  const at = Math.min(picked ?? day - 1, day - 1);
  const value = totals[at]!;
  const pace = Math.round((budget * (at + 1)) / days);
  const summary = !budget ? 'Set envelope limits to compare with an even pace' : value > pace ? `${formatMoney(value - pace)} ahead of an even pace` : `${formatMoney(pace - value)} under an even pace`;
  const point = (e: React.PointerEvent) => { const r = e.currentTarget.getBoundingClientRect(); setPicked(Math.max(0, Math.min(day - 1, Math.round(((e.clientX - r.left) / r.width) * (days - 1))))); };

  return (
    <section className="card pace" aria-labelledby="h-pace">
      <div className="w-head"><Ico icon={ChartLine} /><h2 id="h-pace">Pace</h2><span className="sub">{picked == null && current ? 'today' : shortDay(addDays(first, at))}</span><b className="m">{formatMoney(value)}</b></div>
      <div className="pace-plot" role="slider" tabIndex={0} aria-label="Spending by day" aria-valuemin={1} aria-valuemax={day} aria-valuenow={at + 1} aria-valuetext={`${shortDay(addDays(first, at))}: ${formatMoney(value)} spent. ${summary}`}
        onPointerMove={point} onPointerDown={point} onPointerLeave={() => setPicked(null)} onBlur={() => setPicked(null)}
        onKeyDown={(e) => {
          const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
          if (step) { e.preventDefault(); setPicked(Math.max(0, Math.min(day - 1, at + step))); }
        }}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          {budget > 0 && <line x1={0} y1={100} x2={100} y2={y(budget)} stroke="var(--muted)" strokeWidth={1.5} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />}
          <polygon fill="var(--mauve)" opacity={0.12} points={`0,100 ${totals.map((v, i) => `${x(i)},${y(v)}`).join(' ')} ${x(day - 1)},100`} />
          <polyline fill="none" stroke="var(--mauve)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" points={totals.map((v, i) => `${x(i)},${y(v)}`).join(' ')} />
        </svg>
        {picked != null && <span className="pace-line" style={{ left: `${x(at)}%` }} />}
        <span className="pace-dot" style={{ left: `${x(at)}%`, top: `${y(value)}%` }} />
      </div>
      <div className="pace-axis m sub"><span>1</span><span>{Math.ceil(days / 2)}</span><span>{days}</span></div>
      <span className="sub">{summary}{budget > 0 && ` · dashed line: ${formatMoney(budget)} by day ${days}`}</span>
    </section>
  );
}
