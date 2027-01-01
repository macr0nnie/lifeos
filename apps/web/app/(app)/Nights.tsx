'use client';
import { useEffect, useId, useState } from 'react';
import Link from 'next/link';
import { BrainCircuit, Moon, Smartphone } from 'lucide-react';
import { addDays, formatDuration, weekday, type IsoDate, type MetricKind } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { CardHead } from '@/components/CardHead';
import type { Home, Widget } from './Widgets';
import { Balance } from './widgets/HealthGoals';

const STAGES = [
  { kind: 'sleep_awake_minutes', name: 'Awake', color: 'peach' }, { kind: 'sleep_rem_minutes', name: 'REM', color: 'mauve' },
  { kind: 'sleep_light_minutes', name: 'Light', color: 'blue' }, { kind: 'sleep_deep_minutes', name: 'Deep', color: 'teal' },
] as const satisfies { kind: MetricKind; name: string; color: string }[];
const APP_COLORS = ['teal', 'red', 'mauve', 'blue'];

const weekOfDays = (today: IsoDate) => Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
const valueOf = (home: Home, kind: MetricKind, date: IsoDate) => home.health?.metrics.find((m) => m.kind === kind && m.date === date)?.value;
const average = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : 0);
const dayName = (d: IsoDate) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long' });
const when = (home: Home, d: IsoDate, now: string) => (d === home.today ? now : dayName(d));

/** Seven days to pick from. A picked day is picked in all three widgets. */
function Days({ home, label, bar, children }: { home: Home; label: (d: IsoDate) => string; bar: (d: IsoDate) => React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="night-days">
      {children}
      {weekOfDays(home.today).map((d) => (
        <button key={d} aria-pressed={d === home.picked} aria-label={`${dayName(d)}: ${label(d)}`} onClick={() => home.pick(d)}>{bar(d)}{d === home.today ? 'now' : 'MTWTFSS'[weekday(d)]}</button>
      ))}
    </div>
  );
}

function Facts({ items }: { items: { name: string; value: string; color: string }[] }) {
  return <div className="facts">{items.map((x) => <span key={x.name} style={{ '--c': `var(--${x.color})` } as React.CSSProperties}><i /><span className="cut">{x.name}</span><b className="m">{x.value}</b></span>)}</div>;
}

const NoData = ({ what }: { what: string }) => <div className="empty">{what} <Link href="/settings/connections">Connections</Link></div>;

export function Stages({ home }: { home: Home }) {
  const heading = useId();
  const nights = weekOfDays(home.today).map((d) => ({ d, parts: STAGES.map((s) => valueOf(home, s.kind, d) ?? 0), slept: valueOf(home, 'sleep_minutes', d) ?? 0 }));
  const top = Math.max(...nights.map((n) => Math.max(n.slept, n.parts.reduce((a, b) => a + b, 0))));
  const { parts, slept } = nights.find((n) => n.d === home.picked)!;
  const asleep = (p: number[]) => p.slice(1).reduce((a, b) => a + b, 0);
  return (
    <section className="card widget" aria-labelledby={heading}>
      <CardHead id={heading} icon={Moon} color="blue" title="Sleep stages" note={when(home, home.picked, 'last night')}><Link href="/health">Health →</Link></CardHead>
      {top > 0 ? (
        <>
          <div className="big-line"><b>{asleep(parts) || slept ? formatDuration(asleep(parts) || slept) : 'Not logged'}</b><span className="sub">{asleep(parts) || slept ? 'asleep' : ''}</span></div>
          <Days home={home} label={(d) => { const n = nights.find((x) => x.d === d)!; return asleep(n.parts) ? STAGES.map((s, i) => `${s.name} ${formatDuration(n.parts[i]!)}`).join(', ') : n.slept ? formatDuration(n.slept) : 'no data'; }}
            bar={(d) => {
              const n = nights.find((x) => x.d === d)!;
              const bars = asleep(n.parts) ? n.parts.map((v, i) => ({ v, color: STAGES[i]!.color as string })) : [{ v: n.slept, color: 'lavender' }];
              return <span className="stack">{bars.map(({ v, color }) => (v ? <i key={color} style={{ height: `${(v / top) * 100}%`, background: `var(--${color})` }} /> : null))}</span>;
            }} />
          {asleep(parts) ? <Facts items={STAGES.map((s, i) => ({ name: s.name, color: s.color, value: formatDuration(parts[i]!) }))} /> : <NoData what="Google Health or the Android app adds the stages." />}
        </>
      ) : <NoData what="Sleep stages come from Google Health or the Android app." />}
    </section>
  );
}

export function Rem({ home }: { home: Home }) {
  const heading = useId();
  const nights = weekOfDays(home.today).map((d) => ({ d, rem: valueOf(home, 'sleep_rem_minutes', d) }));
  const known = nights.flatMap((n) => (n.rem === undefined ? [] : [{ d: n.d, rem: n.rem }]));
  const picked = nights.find((n) => n.d === home.picked)!.rem;
  const slept = valueOf(home, 'sleep_minutes', home.picked);
  const best = known.reduce((a, b) => (b.rem > a.rem ? b : a), known[0] ?? { d: home.today, rem: 0 });
  const [low, high] = [Math.min(...known.map((n) => n.rem)) * 0.75, Math.max(...known.map((n) => n.rem), 1)];
  const y = (v: number) => 6 + (1 - (v - low) / (high - low || 1)) * 88;
  const line = nights.flatMap((n, i) => (n.rem === undefined ? [] : [`${((i + 0.5) / 7) * 100},${y(n.rem)}`]));
  return (
    <section className="card widget" aria-labelledby={heading}>
      <CardHead id={heading} icon={BrainCircuit} color="mauve" title="REM sleep" note={when(home, home.picked, 'last night')}><Link href="/health">Health →</Link></CardHead>
      {known.length > 0 ? (
        <>
          <div className="big-line"><b>{picked === undefined ? 'No REM data' : formatDuration(picked)}</b><span className="sub">{picked === undefined ? 'for this night' : slept ? `${Math.round((picked / slept) * 100)}% of your sleep` : ''}</span></div>
          <Days home={home} label={(d) => { const v = nights.find((n) => n.d === d)!.rem; return v === undefined ? 'no data' : formatDuration(v); }}
            bar={(d) => { const v = nights.find((n) => n.d === d)!.rem; return <span className="stack">{v !== undefined && <i className="rem-dot" style={{ top: `${y(v)}%` }} />}</span>; }}>
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden><polyline points={line.join(' ')} fill="none" stroke="var(--mauve)" strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" /></svg>
          </Days>
          <Facts items={[{ name: 'Your average this week', color: 'mauve', value: formatDuration(average(known.map((n) => n.rem))) }, { name: `Most, on ${dayName(best.d)}`, color: 'mauve', value: formatDuration(best.rem) }]} />
        </>
      ) : <NoData what="REM sleep comes from Google Health or the Android app." />}
    </section>
  );
}

interface AppDay { date: IsoDate; apps: { packageName: string; label: string | null; seconds: number }[] }

export function Screen({ home }: { home: Home }) {
  const heading = useId();
  const { today, picked } = home;
  const [apps, setApps] = useState<AppDay[]>([]);
  // The totals still show when the list of apps can't be read.
  useEffect(() => { api<{ days: AppDay[] }>(`/screen-time?today=${today}`).then((r) => setApps(r.days), () => undefined); }, [today]);
  const days = weekOfDays(today).map((d) => ({ d, min: valueOf(home, 'screen_minutes', d) }));
  const top = Math.max(1, ...days.map((x) => x.min ?? 0));
  const usual = average(days.flatMap((x) => (x.d !== today && x.min !== undefined ? [x.min] : [])));
  const min = days.find((x) => x.d === picked)!.min;
  const mostUsed = [...(apps.find((a) => a.date === picked)?.apps ?? [])].sort((a, b) => b.seconds - a.seconds).slice(0, 4);
  const versus = min === undefined || !usual ? '' : min === usual ? 'your usual' : `${formatDuration(Math.abs(min - usual))} ${min < usual ? 'under' : 'over'} your average`;
  return (
    <section className="card widget" aria-labelledby={heading}>
      <CardHead id={heading} icon={Smartphone} color="blue" title="Screen time" note={when(home, picked, 'today so far')}><Link href="/health">Health →</Link></CardHead>
      {days.some((x) => x.min !== undefined) ? (
        <>
          <div className="big-line"><b>{min === undefined ? 'Not logged' : formatDuration(min)}</b><span className="sub">{versus}</span></div>
          <Days home={home} label={(d) => { const v = days.find((x) => x.d === d)!.min; return v === undefined ? 'not logged' : formatDuration(v); }}
            bar={(d) => <span className="stack"><i style={{ height: `${((days.find((x) => x.d === d)!.min ?? 0) / top) * 100}%`, background: 'var(--blue)' }} /></span>} />
          {mostUsed.length > 0 ? <Facts items={mostUsed.map((a, i) => ({ name: a.label ?? a.packageName, color: APP_COLORS[i]!, value: formatDuration(a.seconds / 60) }))} /> : <span className="sub facts">The Android app adds the time for each app.</span>}
        </>
      ) : <div className="empty">Log it on <Link href="/health">Health</Link>, or let the Android app read it.</div>}
    </section>
  );
}

export const stages: Widget = { topic: 'Sleep', about: 'Light, deep and REM sleep, night by night', styles: [{ id: 'stacks', name: 'Stacks', View: Stages }] };

export const rem: Widget = { topic: 'Sleep', about: 'REM sleep over the last seven nights', styles: [{ id: 'line', name: 'Line', View: Rem }] };

export const screen: Widget = { topic: 'Downtime', about: 'Time on your phone each day, and the apps', styles: [
  { id: 'bars', name: 'Bars', View: Screen },
  { id: 'balance', name: 'Balance', View: Balance, about: 'Your limit, the week, and the apps you flagged' },
] };
