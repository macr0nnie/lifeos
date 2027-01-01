import { formatDuration, localToday, type Metric } from '@lifeos/shared';
import { clock, nightPosition, sleepWeek } from './sleepWeekData';
import styles from './SleepWeek.module.css';

const dateLabel = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const weekday = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long' });
const list = new Intl.ListFormat('en', { type: 'conjunction' });

export function SleepWeek({ metrics }: { metrics: Metric[] }) {
  const days = sleepWeek(metrics, localToday()).map((d) => ({ ...d, total: d.dailySleep ?? d.stagedSleep, length: d.stagedTotal ?? d.dailySleep }));
  const nights = days.filter((d) => d.length !== undefined);
  const empty = days.filter((d) => d.length === undefined && d.bed === undefined && d.wake === undefined);
  const timed = days.filter((d) => d.bed !== undefined || d.wake !== undefined);
  const max = Math.max(60, ...nights.map((d) => d.length!));
  return (
    <section className={styles.week} aria-labelledby="sleep-week-heading">
      <div><h3 id="sleep-week-heading">Sleep stages, last 7 nights</h3><p className="sub">Each night is under the day you woke up.</p></div>
      <div className={styles.rows}>
        {nights.map((d) => (
          <div className={styles.row} key={d.date}>
            <div className={styles.rowHead}><b>{dateLabel(d.date)}</b>{d.total !== undefined && <span>{formatDuration(d.total)} asleep</span>}</div>
            <div className={styles.bar} aria-hidden>
              {d.stagedTotal === undefined
                ? <i className={styles.unstaged} style={{ width: `${(d.length! / max) * 100}%` }} />
                : d.stages.map((s) => !!s.minutes && <i key={s.kind} style={{ width: `${(s.minutes / max) * 100}%`, background: s.color }} />)}
            </div>
            <div className={styles.details}>
              {d.stagedTotal === undefined
                ? 'Total only, no stages'
                : d.stages.map((s) => s.minutes !== undefined && <span key={s.kind}><i style={{ background: s.color }} aria-hidden />{s.label} {formatDuration(s.minutes)}</span>)}
            </div>
          </div>
        ))}
      </div>
      {!!empty.length && <p className="sub">{empty.length === 7 ? 'No sleep recorded in the last 7 nights.' : `No sleep recorded for ${list.format(empty.map((d) => weekday(d.date)))}.`}</p>}
      {!!timed.length && (
        <>
          <h3>Bedtime and wake-up</h3>
          <ul className={styles.legend}><li><i className={styles.bed} aria-hidden />Bedtime</li><li><i className={styles.wake} aria-hidden />Wake-up</li></ul>
          <div className={styles.axis} aria-hidden><span>Noon</span><span>6 PM</span><span>Midnight</span><span>6 AM</span><span>Noon</span></div>
          <div className={styles.rows}>
            {timed.map((d) => (
              <div key={d.date} className={styles.row}>
                <div className={styles.rowHead}><b>{dateLabel(d.date)}</b><span>{d.bed === undefined ? `Up at ${clock(d.wake!)}` : d.wake === undefined ? `In bed at ${clock(d.bed)}` : `${clock(d.bed)} to ${clock(d.wake)}`}</span></div>
                <div className={styles.clock} aria-hidden>
                  {d.bed !== undefined && <i className={styles.bed} style={{ left: `${nightPosition(d.bed)}%` }} />}
                  {d.wake !== undefined && <i className={styles.wake} style={{ left: `${nightPosition(d.wake)}%` }} />}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
