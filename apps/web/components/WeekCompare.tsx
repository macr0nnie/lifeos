'use client';
import { useEffect, useState } from 'react';
import { averageCompare, formatDuration, formatMoney, weekCompare, type Habit, type IsoDate, type Metric, type Task, type Transaction, type WeekSources } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import './stats.css';

const count = (n: number) => n.toLocaleString();
const ROWS: { id: keyof ReturnType<typeof weekCompare>['now']; name: string; color: string; show?: (n: number) => string }[] = [
  { id: 'tasks', name: 'Tasks done', color: 'green' },
  { id: 'habits', name: 'Habit check-ins', color: 'mauve' },
  { id: 'study', name: 'Study days', color: 'blue' },
  { id: 'workouts', name: 'Workouts', color: 'peach' },
  { id: 'spentCents', name: 'Spent', color: 'pink', show: formatMoney },
];
const AVERAGES: { id: Metric['kind']; name: string; color: string; show: (n: number) => string }[] = [
  { id: 'sleep_minutes', name: 'Sleep a night', color: 'lavender', show: formatDuration },
  { id: 'steps', name: 'Steps a day', color: 'teal', show: count },
  { id: 'screen_minutes', name: 'Screen time a day', color: 'yellow', show: formatDuration },
];

// The days from `from` to `to` next to the same days a week earlier. Loads its own data, so any page can show it.
export function WeekCompare({ from, to, before }: { from: IsoDate; to: IsoDate; before: string }) {
  const [sources, setSources] = useState<(WeekSources & { metrics: Metric[] }) | 'failed' | null>(null);
  useEffect(() => {
    let live = true;
    Promise.all([
      api<{ tasks: Task[] }>('/tasks'),
      api<{ habits: Habit[]; days: WeekSources['habitDays'] }>(`/habits?today=${to}`),
      api<{ days: { date: IsoDate }[] }>('/learning'),
      api<{ workouts: { date: IsoDate }[]; metrics: Metric[] }>(`/health-data?today=${to}`),
      api<{ transactions: Transaction[] }>(`/money?today=${to}`),
    ]).then(([t, h, l, w, m]) => {
      if (live) setSources({ tasks: t.tasks, habits: h.habits, habitDays: h.days, studyDays: l.days, workouts: w.workouts, metrics: w.metrics, transactions: m.transactions });
    }, () => { if (live) setSources('failed'); });
    return () => { live = false; };
  }, [to]);

  if (!sources) return <span className="sub">Loading…</span>;
  if (sources === 'failed') return <span className="sub">Could not load the comparison. Reload the page to try again.</span>;
  const c = weekCompare(sources, from, to);
  const rows = [
    ...ROWS.map((r) => ({ show: count, ...r, now: c.now[r.id], was: c.before[r.id] })).filter((r) => r.now || r.was),
    // A week without the number is not a week of zero, so it needs both.
    ...AVERAGES.flatMap((r) => { const { now, before: was } = averageCompare(sources.metrics, r.id, from, to); return now !== null && was !== null ? [{ ...r, now, was }] : []; }),
  ];
  if (!rows.length) return <span className="sub">Nothing logged in either week yet.</span>;
  return (
    <ul className="compare">
      {rows.map(({ id, name, color, show, now, was }) => {
        const top = Math.max(now, was) || 1;
        return (
          <li key={id} style={{ '--c': `var(--${color})` } as React.CSSProperties}>
            <span>{name}</span>
            <b className="m">{show(now)}</b>
            <span className="pair" aria-hidden><i style={{ width: `${(now / top) * 100}%` }} /><i style={{ width: `${(was / top) * 100}%` }} /></span>
            <span className="sub">{now === was ? `same as ${before}` : `${show(Math.abs(now - was))} ${now > was ? 'more' : 'less'} than ${before}`}</span>
          </li>
        );
      })}
    </ul>
  );
}
