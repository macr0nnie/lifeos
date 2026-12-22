'use client';
import { useState } from 'react';
import { addDays, formatMoney } from '@lifeos/shared';
import { Roll } from '@/components/Roll';
import { shortDay, type MoneyData, type Month } from './types';

interface Props { data: MoneyData; month: Month; filter: string; show: (filter: string) => void }

export function Overview({ data, month, filter, show }: Props) {
  const { income, spent, budget, current } = month;
  const left = budget - spent;
  const over = income - spent - data.savedCents;
  const daysLeft = month.days - month.day + 1;
  const parts = [
    ...data.envelopes.map((e) => ({ id: e.id, name: e.name, amount: month.spentIn(e.id), color: `var(--${e.color})` })),
    { id: 'none', name: 'No envelope', amount: month.unfiled.reduce((s, t) => s + t.amountCents, 0), color: 'var(--overlay1)' },
    { id: 'saved', name: 'Saved', amount: Math.max(0, data.savedCents), color: 'var(--text)' },
  ].filter((p) => p.amount > 0);
  const used = parts.reduce((s, p) => s + p.amount, 0);
  const whole = Math.max(income || budget, used, 1);

  return (
    <section className="card hero-money" aria-labelledby="h-left">
      <div className="hero-top">
        <div style={{ flex: '1 1 220px' }}>
          <h2 id="h-left">{budget ? (left < 0 ? 'Over budget' : current ? 'Left to spend' : 'Left in budget') : 'Spent'}</h2>
          <Roll className="hero-num" value={budget ? Math.abs(left) : spent} text={formatMoney(budget ? Math.abs(left) : spent)} style={{ color: budget && left < 0 ? 'var(--red)' : undefined }} />
          <div className="sub">{!budget ? 'Set up envelopes below to see what is left' : current && left > 0 ? `${formatMoney(Math.floor(left / daysLeft))} a day for ${daysLeft} day${daysLeft === 1 ? '' : 's'} · budget ${formatMoney(budget)}` : `of a ${formatMoney(budget)} budget`}</div>
        </div>
        <div className="hero-stats" role="group" aria-label={`${month.name} totals`}>
          <Stat name="Income" value={income} pressed={filter === 'in'} onClick={() => show(filter === 'in' ? 'all' : 'in')} />
          <Stat name="Spent" value={spent} />
          <Stat name="Saved" value={data.savedCents} />
          <Stat name="Left over" value={income ? over : null} />
        </div>
      </div>
      <div className="flow" role="group" aria-label={`Where ${month.name}'s money went`}>
        {parts.map((p) => {
          const text = `${p.name}: ${formatMoney(p.amount)}, ${Math.round((p.amount / whole) * 100)}%`;
          return p.id === 'saved' ? <span key={p.id} title={text} style={{ flexGrow: p.amount, background: p.color }} />
            : <button key={p.id} title={text} aria-label={text} aria-pressed={filter === p.id} data-dim={(!['all', 'in'].includes(filter) && filter !== p.id) || undefined} style={{ flexGrow: p.amount, background: p.color }} onClick={() => show(filter === p.id ? 'all' : p.id)} />;
        })}
        {whole > used && <span className="flow-rest" title={`Not used yet: ${formatMoney(whole - used)}`} style={{ flexGrow: whole - used }} />}
      </div>
      <div className="flow-key sub">
        {parts.map((p) => <span key={p.id}><i style={{ background: p.color }} />{p.name} <b className="m">{formatMoney(p.amount)}</b></span>)}
        {!parts.length && <span>Nothing spent or saved in {month.name} yet.</span>}
      </div>
    </section>
  );
}

function Stat({ name, value, pressed, onClick }: { name: string; value: number | null; pressed?: boolean; onClick?: () => void }) {
  const body = <><span className="sub">{name}</span><Roll className="m" value={value ?? 0} text={value == null ? '–' : formatMoney(value)} style={{ color: (value ?? 0) < 0 ? 'var(--red)' : undefined }} /></>;
  return onClick ? <button className="stat" data-stat={name} aria-pressed={pressed} onClick={onClick}>{body}</button> : <div className="stat" data-stat={name}>{body}</div>;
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
      <div className="w-head"><h2 id="h-pace">Pace</h2><span className="sub">{picked == null && current ? 'today' : shortDay(addDays(first, at))}</span><b className="m">{formatMoney(value)}</b></div>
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
