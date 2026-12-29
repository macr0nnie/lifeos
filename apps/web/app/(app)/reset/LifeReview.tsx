'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Activity, BookOpen, BriefcaseBusiness, Footprints, Moon, Smartphone } from 'lucide-react';
import { formatDuration, type IsoDate, type WeeklyLifeReview } from '@lifeos/shared';
import { api } from '@/lib/client-api';

const range = (from: IsoDate, to: IsoDate) => [from, to].map((d) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })).join(' – ');
const duration = (minutes: number) => minutes < 60 ? `${minutes}m` : formatDuration(minutes);
const metricLabels = [
  { title: 'Sleep per night', icon: Moon, format: duration, color: 'mauve' },
  { title: 'Steps per day', icon: Footprints, format: (v: number) => Math.round(v).toLocaleString(), color: 'green' },
  { title: 'Screen time per day', icon: Smartphone, format: duration, color: 'peach' },
] as const;

export function LifeReview({ today }: { today: IsoDate }) {
  const [data, setData] = useState<WeeklyLifeReview | null>(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    api<WeeklyLifeReview>(`/weekly-life-review?today=${today}&timeZone=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}`)
      .then((r) => { if (active) { setData(r); setError(false); } }, () => { if (active) setError(true); });
    return () => { active = false; };
  }, [today, retry]);

  return <section className="card life-review" aria-labelledby="life-review-heading">
    <div className="review-heading"><div>
      <span className="lab">Weekly life review</span>
      <h2 id="life-review-heading">How your week went</h2>
      <span className="sub">Two completed Monday–Sunday weeks. Only what you recorded.</span>
    </div><Link className="btn g sm" href="/health">Health log →</Link></div>
    {error ? <div className="review-message">Could not load your review. <button className="btn sm" onClick={() => { setError(false); setRetry((v) => v + 1); }}>Try again</button></div>
      : !data ? <p className="sub">Loading your review…</p> : <>
      <div className="review-table" role="table" aria-label="Weekly life comparison">
        <div className="review-row review-table-head" role="row">
          <span role="columnheader">What you tracked</span>
          <span role="columnheader"><b>{range(data.current.start, data.current.end)}</b><small>Last full week</small></span>
          <span role="columnheader"><b>{range(data.previous.start, data.previous.end)}</b><small>Previous week</small></span>
          <span role="columnheader">Change</span>
        </div>
        {metricLabels.map((m, i) => {
          const current = data.current.metrics[i]!;
          const previous = data.previous.metrics[i]!;
          const change = current.days === 7 && previous.days === 7 && current.average !== null && previous.average !== null ? Math.round(current.average - previous.average) : null;
          const value = (metric: typeof current) => <><b>{metric.average === null ? 'Not logged' : m.format(Math.round(metric.average))}</b><small>{metric.days}/7 days recorded</small></>;
          return <div className="review-row" role="row" key={m.title}>
            <span className="review-label" role="rowheader"><m.icon size={17} style={{ color: `var(--${m.color})` }} aria-hidden />{m.title}</span>
            <span role="cell">{value(current)}</span><span role="cell">{value(previous)}</span>
            <span role="cell" className="review-delta">{change === null ? 'Incomplete logs' : change === 0 ? 'No change' : `${change > 0 ? '+' : '−'}${m.format(Math.abs(change))}`}</span>
          </div>;
        })}
        {([
          { label: 'Activity days', icon: Activity, value: 'activeDays', goal: 'gymGoal', goalValue: 'gymDays', color: 'teal', prefix: 'gym days' },
          { label: 'Study days', icon: BookOpen, value: 'studyDays', goal: 'studyGoal', goalValue: 'studyDays', color: 'blue', prefix: 'study days' },
          { label: 'Project tasks completed', icon: BriefcaseBusiness, value: 'projectTasks', color: 'pink' },
        ] as const).map((m) => {
          const value = (week: WeeklyLifeReview['current']) => <><b>{week[m.value]}{'goal' in m ? '/7 days' : ' tasks'}</b>{'goal' in m && <small>{week[m.goalValue]}/{week[m.goal]} {m.prefix} goal</small>}</>;
          const delta = data.current[m.value] - data.previous[m.value];
          return <div className="review-row" role="row" key={m.label}>
            <span role="rowheader" className="review-label"><m.icon size={17} aria-hidden style={{ color: `var(--${m.color})` }} />{m.label}</span>
            <span role="cell">{value(data.current)}</span><span role="cell">{value(data.previous)}</span><span role="cell" className="review-delta">{delta > 0 ? '+' : ''}{delta}</span>
          </div>;
        })}
      </div>
      <div className="review-projects">
        <div><h3>Project wins</h3><span className="sub">Last full week · completed tasks, not due dates</span></div>
        {data.current.projects.length ? <ul>{data.current.projects.map((p) => <li key={p.id}><span>{p.name}</span><b>{p.count} done</b></li>)}</ul> : <span className="sub">No completed project tasks recorded.</span>}
        <div className="review-links"><Link href="/learning">Learning →</Link><Link href="/projects">Projects →</Link></div>
      </div>
      <small className="sub">A missing health day is not zero. Changes in averages are shown only when both weeks have seven logged days. Activity, study and task counts reflect logged actions, not unrecorded work; goals are the current gym and study goals.</small>
    </>}
  </section>;
}
