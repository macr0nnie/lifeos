import { formatDuration, localToday, type Metric } from '@lifeos/shared';
import { clock, nightPosition, sleepStages, sleepWeek } from './sleepWeekData';
import styles from './SleepWeek.module.css';

const dateLabel = (date:string) => new Date(`${date}T12:00:00`).toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'});
const duration = (n:number|undefined) => n === undefined ? 'No data' : formatDuration(n);
const time = (n:number|undefined) => n === undefined ? 'No data' : clock(n);
const shades = ['var(--blue)', 'var(--sapphire)', 'var(--mauve)', 'var(--peach)'];
export function SleepWeek({metrics}:{metrics:Metric[]}) {
 const days = sleepWeek(metrics, localToday());
 const max = Math.max(60, ...days.map(d => d.stagedTotal ?? 0));
 return <section className={styles.week} aria-labelledby="sleep-week-heading">
  <div><h3 id="sleep-week-heading">Sleep stages · last 7 nights</h3><p className="sub">Wake-date labels. Bars represent observed stages only; the daily sleep total is separate and may cover a different interval.</p></div>
  <ul className={styles.legend} aria-label="Sleep-stage legend">{sleepStages.map((s,i)=><li key={s.kind}><i style={{background:shades[i]}} aria-hidden="true"/>{s.label}</li>)}</ul>
  <div className={styles.rows}>{days.map(d=><div className={styles.row} key={d.date}>
   <div className={styles.rowHead}><b>{dateLabel(d.date)}</b><span className="sub">Daily sleep: {duration(d.dailySleep)}</span></div>
   <div className={styles.bar} role="img" aria-label={d.stages.map(s=>`${s.label}: ${duration(s.minutes)}`).join('; ')}>
    {d.stagedTotal===undefined?<span className={styles.missing}>No stage data</span>:d.stages.map((s,i)=>s.minutes===undefined||s.minutes===0?null:<i key={s.kind} style={{width:`${s.minutes/max*100}%`,background:shades[i]}}/>)}
   </div>
   <div className={styles.details}>{d.stages.map(s=><span key={s.kind}>{s.label}: {duration(s.minutes)}</span>)}</div>
   <span className="sub">Recorded staged sleep: {duration(d.stagedSleep)} · Total recorded stages (incl. awake): {duration(d.stagedTotal)}</span>
  </div>)}</div>
  <div><h3>Bedtime &amp; wake-time consistency</h3><p className="sub">Each row shows the same recorded sleep session; markers run from noon to noon so midnight does not split the chart.</p></div>
  <ul className={styles.legend} aria-label="Sleep-time legend"><li><i className={styles.bed} aria-hidden="true"/>Bedtime</li><li><i className={styles.wake} aria-hidden="true"/>Wake time</li></ul>
  <div className={styles.axis} aria-hidden="true"><span>Noon</span><span>6 PM</span><span>Midnight</span><span>6 AM</span><span>Noon</span></div>
  <div className={styles.rows}>{days.map(d=><div key={d.date} className={styles.row}>
    <div className={styles.rowHead}><b>{dateLabel(d.date)}</b><span className="sub">Bed: {time(d.bed)} · Wake: {time(d.wake)}</span></div>
    <div className={styles.clock} role="img" aria-label={`Bedtime: ${time(d.bed)}; wake: ${time(d.wake)}`}>
      {d.bed===undefined&&d.wake===undefined?<span className={styles.missing}>No session times</span>:<>{d.bed!==undefined&&<i className={styles.bed} style={{left:`${nightPosition(d.bed)}%`}}/>}{d.wake!==undefined&&<i className={styles.wake} style={{left:`${nightPosition(d.wake)}%`}}/>}</>}
    </div>
  </div>)}</div>
 </section>;
}
