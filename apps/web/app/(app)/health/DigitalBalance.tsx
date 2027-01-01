'use client';
import { useEffect, useId, useState } from 'react';
import { Smartphone } from 'lucide-react';
import { formatDuration, metricSummary, type IsoDate, type Metric } from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { showDate } from '@/lib/dates';
import { datesFor, dayName, known, mean, metricOn, weeklyChange } from './healthGoals';
import { appName, duration, forgetScreenTime, type ScreenTimeData } from './ScreenTime';
import { Progress, WeekBars } from './WeekBars';

const FLAGS = 'lifeos.health.distractions.v1';
const SHOWN = 5;
const SOURCE = { typed: 'typed in', phone: 'from your phone', google: 'from Google Health' };

export function DigitalBalance({ metrics, today, goal, reload }: { metrics: Metric[]; today: IsoDate; goal: number; reload: () => Promise<unknown> }) {
  const heading = useId();
  const [phone, setPhone] = useState<ScreenTimeData | null>(null);
  const [picked, setPicked] = useState<IsoDate | null>(null);
  const [all, setAll] = useState(false);
  const [flags, setFlags] = useState<string[]>([]);
  const [flagging, setFlagging] = useState(false);
  const [problem, setProblem] = useState('');
  useEffect(() => { api<ScreenTimeData>(`/screen-time?today=${today}`).then(setPhone, (e: Error) => setProblem(e.message)); }, [today, metrics]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- only the browser has the flags
    try { setFlags((JSON.parse(localStorage.getItem(FLAGS) ?? '[]') as unknown[]).filter((x) => typeof x === 'string')); } catch { /* storage is off, or holds something else: nothing is flagged */ }
  }, []);
  const flag = (app: string) => {
    const next = flags.includes(app) ? flags.filter((x) => x !== app) : [...flags, app];
    setFlags(next);
    try { localStorage.setItem(FLAGS, JSON.stringify(next)); } catch { setProblem('This browser keeps nothing, so the flags last until you leave'); }
  };
  const forget = () => forgetScreenTime().then((done) => done && reload(), (e: Error) => setProblem(e.message));

  const days = datesFor(today);
  const minutes = (d: IsoDate) => metricOn(metrics, 'screen_minutes', d);
  const values = days.map(minutes);
  const { latest } = metricSummary(metrics, 'screen_minutes', today);
  const usual = mean(values);
  const change = weeklyChange(today, minutes);
  const phoneDays = phone?.days.filter((d) => days.includes(d.date)) ?? [];
  const day = phoneDays.find((d) => d.date === picked) ?? [...phoneDays].sort((a, b) => b.date.localeCompare(a.date))[0];
  const typed = metrics.find((m) => m.kind === 'screen_minutes' && m.date === day?.date && m.source === 'typed');
  const apps = [...(day?.apps ?? [])].sort((a, b) => b.seconds - a.seconds);
  const flagged = apps.filter((a) => flags.includes(a.packageName)).reduce((sum, a) => sum + a.seconds, 0);

  return (
    <section className="aim-widget" id="aim-screen" style={{ '--aim': 'var(--peach)' } as React.CSSProperties} aria-labelledby={heading}>
      <div className="aim-title"><Smartphone size={18} aria-hidden /><h2 id={heading}>Digital balance</h2><span className="sub">Limit {formatDuration(goal)}</span></div>
      <div className="aim-stat">
        <b className="aim-big">{latest ? formatDuration(latest.value) : '–'}</b>
        <span className="sub">{latest ? `${latest.value > goal ? `${formatDuration(latest.value - goal)} over the limit` : `${formatDuration(goal - latest.value)} under the limit`}. ${dayName(latest.date, today)}${latest.source ? `, ${SOURCE[latest.source]}` : ''}` : 'No screen time in the last 14 days'}</span>
        <Progress value={latest?.value} goal={goal} />
      </div>
      <div className="aim-detail" style={{ '--aim': 'var(--mauve)' } as React.CSSProperties}>
        <div><h3>Last 7 days</h3><WeekBars name="Screen time, last seven days" days={days} values={values} goal={goal} show={formatDuration} /></div>
        <div className="aim-stat">
          <span className="aim-label">7-day average</span>
          <b className="aim-number">{usual === undefined ? '–' : formatDuration(Math.round(usual))}</b>
          <span className="sub">{known(values).length} of 7 days recorded</span>
          {change !== undefined && <span className="sub">{change === 0 ? 'The same as' : `${formatDuration(Math.abs(change))} ${change < 0 ? 'less' : 'more'} a day than`} the week before</span>}
        </div>
      </div>
      {day ? (
        <div className="aim-apps">
          <div className="aim-title"><h3>Top apps, {dayName(day.date, today)}</h3><button className="btn g sm" aria-pressed={flagging} onClick={() => setFlagging(!flagging)}>{flagging ? 'Done' : 'Flag distractions'}</button></div>
          {phoneDays.length > 1 && <div className="aim-tabs" role="group" aria-label="Day of the apps">{days.map((d) => <button key={d} aria-pressed={day.date === d} disabled={!phoneDays.some((x) => x.date === d)} onClick={() => { setPicked(d); setAll(false); }}>{d === today ? 'Today' : showDate(d, { weekday: 'short' })}</button>)}</div>}
          {typed && <span className="sub">You typed {formatDuration(typed.value)}. Your phone saw {duration(day.totalSeconds)}.</span>}
          {flags.length > 0 && <div className="aim-flagged"><span className="aim-label">Apps you flagged</span><b className="aim-number">{duration(flagged)}</b></div>}
          <ul>
            {(all || flagging ? apps : apps.slice(0, SHOWN)).map((a) => {
              const on = flags.includes(a.packageName);
              return (
                <li key={a.packageName} data-flagged={on || undefined}>
                  <span title={a.packageName}>{appName(a)}</span>
                  <span className="aim-app-bar" aria-hidden><i style={{ width: `${(a.seconds / apps[0]!.seconds) * 100}%` }} /></span>
                  <b>{duration(a.seconds)}</b>
                  {flagging && <button className="btn sm" aria-pressed={on} aria-label={`Flag ${appName(a)}`} onClick={() => flag(a.packageName)}>{on ? 'Flagged' : 'Flag'}</button>}
                </li>
              );
            })}
          </ul>
          {!flagging && apps.length > SHOWN && <button className="btn g sm" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `${apps.length - SHOWN} more`}</button>}
          <details className="aim-more">
            <summary>Where this comes from</summary>
            <p className="sub">Your phone sent the apps, last read {new Date(day.observedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}. A total you typed wins over the phone’s. Flags stay in this browser.</p>
            <button className="btn sm" onClick={() => void forget()}>Delete phone history</button>
          </details>
        </div>
      ) : phone && <span className="sub">Your phone hasn’t sent any apps this week. It does when you open the Android app.</span>}
      {problem && <p role="alert">{problem}</p>}
    </section>
  );
}
