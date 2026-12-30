'use client';
import { useEffect, useState } from 'react';
import { formatMoney, weekCompare, type Habit, type IsoDate, type Task, type Transaction, type WeekSources } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import './stats.css';

type Counts = ReturnType<typeof weekCompare>['now'];
const ROWS: { id: keyof Counts; name: string; color: string }[] = [
  { id: 'tasks', name: 'Tasks done', color: 'green' },
  { id: 'habits', name: 'Habit check-ins', color: 'mauve' },
  { id: 'study', name: 'Study days', color: 'blue' },
  { id: 'workouts', name: 'Workouts', color: 'peach' },
  { id: 'spentCents', name: 'Spent', color: 'pink' },
];

// The days from `from` to `to` next to the same days a week earlier. Loads its own data, so any page can show it.
export function WeekCompare({ from, to, before }: { from: IsoDate; to: IsoDate; before: string }) {
  const [sources, setSources] = useState<WeekSources | 'failed' | null>(null);
  useEffect(() => {
    let live = true;
    Promise.all([
      api<{ tasks: Task[] }>('/tasks'),
      api<{ habits: Habit[]; days: WeekSources['habitDays'] }>(`/habits?today=${to}`),
      api<{ days: { date: IsoDate }[] }>('/learning'),
      api<{ workouts: { date: IsoDate }[] }>(`/health-data?today=${to}`),
      api<{ transactions: Transaction[] }>(`/money?today=${to}`),
    ]).then(([t, h, l, w, m]) => {
      if (live) setSources({ tasks: t.tasks, habits: h.habits, habitDays: h.days, studyDays: l.days, workouts: w.workouts, transactions: m.transactions });
    }, () => { if (live) setSources('failed'); });
    return () => { live = false; };
  }, [to]);

  if (!sources) return <span className="sub">Loading…</span>;
  if (sources === 'failed') return <span className="sub">Could not load the comparison. Reload the page to try again.</span>;
  const c = weekCompare(sources, from, to);
  const rows = ROWS.filter((r) => c.now[r.id] || c.before[r.id]);
  if (!rows.length) return <span className="sub">Nothing logged in either week yet.</span>;
  return (
    <ul className="compare">
      {rows.map((r) => {
        const now = c.now[r.id];
        const was = c.before[r.id];
        const show = (n: number) => (r.id === 'spentCents' ? formatMoney(n) : String(n));
        const top = Math.max(now, was);
        return (
          <li key={r.id} style={{ '--c': `var(--${r.color})` } as React.CSSProperties}>
            <span>{r.name}</span>
            <b className="m">{show(now)}</b>
            <span className="pair" aria-hidden><i style={{ width: `${(now / top) * 100}%` }} /><i style={{ width: `${(was / top) * 100}%` }} /></span>
            <span className="sub">{now === was ? `same as ${before}` : `${show(Math.abs(now - was))} ${now > was ? 'more' : 'less'} than ${before}`}</span>
          </li>
        );
      })}
    </ul>
  );
}
