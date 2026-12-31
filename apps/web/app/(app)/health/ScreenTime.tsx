'use client';
import { useCallback, useEffect, useState } from 'react';
import { addDays, formatDuration } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { showDate } from '@/lib/dates';

type Entry = { packageName: string; label: string | null; category: string | null; seconds: number };
type Day = { date: string; observedAt: string; totalSeconds: number; apps: Entry[] };
type Total = { date: string; value: number; source: 'typed' | 'phone' | 'google' };
export type ScreenTimeData = { days: Day[]; totals: Total[] };

const SHOWN = 6;
export const duration = (seconds: number) => (seconds > 0 && seconds < 60 ? 'under 1m' : formatDuration(Math.round(seconds / 60)));
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** The phone sometimes sends only an id such as "com.instagram.android"; its longest part is usually the app's name. */
export const appName = (a: Entry) => a.label
  ?? capital(a.packageName.split('.').filter((part) => !['com', 'org', 'net', 'android', 'app', 'apps', 'mobile'].includes(part)).at(-1) ?? a.packageName);

/** Asks first, then deletes what the phone sent. False when the answer was no. */
export async function forgetScreenTime() {
  if (!confirm('Delete the screen time your phone sent? Totals you typed stay. Pause screen time in the Android app first, or it sends the days again.')) return false;
  await api('/screen-time', { method: 'DELETE' });
  return true;
}

export function ScreenTime({ today, refreshKey }: { today: string; refreshKey: unknown }) {
  const [data, setData] = useState<ScreenTimeData | null>(null);
  const [selected, setSelected] = useState(today);
  const [all, setAll] = useState(false);
  const [error, setError] = useState('');
  const refresh = useCallback(() => api<ScreenTimeData>('/screen-time?today=' + today).then(setData, (e: Error) => setError(e.message)), [today]);
  useEffect(() => { void refresh(); }, [refresh, refreshKey]);
  if (!data?.days.length) return null; // nothing from a phone yet

  const dates = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const day = data.days.find((d) => d.date === selected);
  const total = (d: string) => data.totals.find((x) => x.date === d);
  const max = Math.max(1, ...dates.map((d) => total(d)?.value ?? 0));
  const apps = [...(day?.apps ?? [])].sort((a, b) => b.seconds - a.seconds);
  const categories = new Map<string, number>();
  apps.forEach((a) => { const name = capital(a.category ?? 'other'); categories.set(name, (categories.get(name) ?? 0) + a.seconds); });
  const forget = async () => {
    try { if (await forgetScreenTime()) await refresh(); } catch (e) { setError(e instanceof Error ? e.message : 'Couldn’t delete it.'); }
  };

  return (
    <details className="card st" onToggle={(e) => { if (e.currentTarget.open) void refresh(); }}>
      <summary>Screen time by app</summary>
      <div className="st-days" role="group" aria-label="Day">
        {dates.map((d) => {
          const t = total(d);
          return (
            <button key={d} aria-pressed={selected === d} onClick={() => { setSelected(d); setAll(false); }}>
              <span className="st-bar" aria-hidden><i style={{ transform: `scaleY(${t ? Math.max(.04, t.value / max) : 0})` }} /></span>
              <b>{t ? formatDuration(t.value) : '–'}</b>
              <span className="sub">{d === today ? 'Today' : showDate(d, { weekday: 'short' })}</span>
            </button>
          );
        })}
      </div>
      <div>
        <h3>{showDate(selected, { weekday: 'long', month: 'long', day: 'numeric' })}</h3>
        {!day && <p className="sub">Your phone sent nothing for this day.</p>}
        {day && total(selected)?.source === 'typed' && <p className="sub">You typed {formatDuration(total(selected)!.value)}. Your phone saw {duration(day.totalSeconds)}.</p>}
      </div>
      {day && (
        <>
          <div className="pills">{[...categories].sort((a, b) => b[1] - a[1]).map(([name, seconds]) => <span className="chip" key={name}>{name} {duration(seconds)}</span>)}</div>
          <ul className="st-apps">
            {(all ? apps : apps.slice(0, SHOWN)).map((a) => (
              <li key={a.packageName} title={a.packageName}>
                <span>{appName(a)}</span><b>{duration(a.seconds)}</b>
                <i aria-hidden style={{ transform: `scaleX(${a.seconds / apps[0]!.seconds})` }} />
              </li>
            ))}
          </ul>
          {apps.length > SHOWN && <button className="btn g sm" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `${apps.length - SHOWN} more`}</button>}
        </>
      )}
      <div className="w-row">
        <span className="sub" style={{ flex: 1 }}>{day && `Read from your phone ${new Date(day.observedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`}</span>
        <button className="btn g sm" onClick={() => void forget()}>Delete phone history</button>
      </div>
      {error && <p role="alert">{error}</p>}
    </details>
  );
}
