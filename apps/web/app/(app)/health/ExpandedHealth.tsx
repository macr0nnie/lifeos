import { SleepWeek } from './SleepWeek';
import { type Metric, type MetricKind, formatDuration } from '@lifeos/shared';
const clock = (n:number) => `${String(Math.floor(n/60)).padStart(2,'0')}:${String(n%60).padStart(2,'0')}`;
const fields: [MetricKind, string, (n:number)=>string][] = [
 ['sleep_deep_minutes','Deep sleep',formatDuration],['sleep_light_minutes','Light sleep',formatDuration],['sleep_rem_minutes','REM sleep',formatDuration],['sleep_awake_minutes','Awake',formatDuration],['bedtime_minutes','Bedtime',clock],['wake_minutes','Wake time',clock],
 ['hrv_ms','HRV (RMSSD)',n=>`${n} ms`],['respiratory_rate','Respiratory rate',n=>`${n} /min`],['spo2_percent','Oxygen saturation',n=>`${n}%`],['skin_temp_delta_centi','Skin temperature delta',n=>`${n>0?'+':''}${(n/100).toFixed(2)} °C`],
 ['exercise_minutes','Exercise time',formatDuration],['distance_meters','Distance',n=>`${(n/1000).toFixed(2)} km`],['workout_count','Recorded workouts',String],
];
export function ExpandedHealth({ metrics }: {metrics:Metric[]}) {
 if (!metrics.some(m=>fields.some(([kind])=>kind===m.kind))) return null; // nothing from a watch yet
 return <details className="card"><summary>From your watch</summary><p className="sub">Read-only daily summaries from Health Connect. Sleep stages and times are for the longest recorded session ending that day. Missing measurements are left blank.</p><SleepWeek metrics={metrics} /><div className="health-stats">{fields.map(([kind,name,show])=>{const latest=metrics.filter(m=>m.kind===kind).sort((a,b)=>b.date.localeCompare(a.date))[0];return <section className="stat" key={kind}><h3>{name}</h3><b className="stat-value">{latest?show(latest.value):'—'}</b><span className="sub">{latest?.date??'No data'}</span></section>})}</div><span className="sub">These are observed measurements, not medical advice or proprietary recovery scores.</span></details>;
}
