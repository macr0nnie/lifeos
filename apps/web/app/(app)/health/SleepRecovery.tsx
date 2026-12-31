import { Moon } from 'lucide-react';
import { formatDuration, metricSummary, type IsoDate, type Metric, type MetricKind } from '@lifeos/shared';
import { dayName, known, mean, recovery } from './healthGoals';
import { SleepWeek } from './SleepWeek';
import { clock, sleepStages, sleepWeek } from './sleepWeekData';
import { WeekBars } from './WeekBars';

const STAGE_COLORS = ['var(--blue)', 'var(--mauve)', 'var(--green)', 'var(--peach)'];
const time = (minutes: number | undefined) => (minutes === undefined ? '–' : clock(minutes));

export function SleepRecovery({ metrics, today, goal }: { metrics: Metric[]; today: IsoDate; goal: number }) {
  const days = sleepWeek(metrics, today);
  const night = days.findLast((d) => d.stagedTotal !== undefined || d.bed !== undefined || d.wake !== undefined);
  const asleep = days.map((d) => d.dailySleep);
  const usual = mean(asleep);
  const { latest } = metricSummary(metrics, 'sleep_minutes', today);
  return (
    <section className="aim-widget aim-grows" id="aim-sleep" style={{ '--aim': 'var(--blue)' } as React.CSSProperties} aria-labelledby="h-sleep">
      <div className="aim-title"><Moon size={18} aria-hidden /><h2 id="h-sleep">Sleep &amp; recovery</h2><span className="sub">Last 7 days</span></div>
      <div className="aim-two">
        <div><span className="aim-label">Last sleep</span><b className="aim-big">{latest ? formatDuration(latest.value) : '–'}</b><span className="sub">{latest ? `${dayName(latest.date, today)}, goal ${formatDuration(goal)}` : `Goal ${formatDuration(goal)}`}</span></div>
        <div><span className="aim-label">Last night with details</span><b className="aim-number">{night ? `${time(night.bed)} – ${time(night.wake)}` : '–'}</b><span className="sub">{night ? dayName(night.date, today) : 'Comes from a watch, through the Android app'}</span></div>
      </div>
      {night?.stagedTotal !== undefined && (
        <>
          <div className="aim-stages" aria-hidden>{night.stages.map((s, i) => !!s.minutes && <i key={s.kind} style={{ flex: s.minutes, background: STAGE_COLORS[i] }} />)}</div>
          <div className="aim-legend">{sleepStages.map((s, i) => <span key={s.kind}><i style={{ background: STAGE_COLORS[i] }} />{s.label} {night.stages[i]!.minutes === undefined ? '–' : formatDuration(night.stages[i]!.minutes!)}</span>)}</div>
        </>
      )}
      <div className="aim-detail">
        <div>
          <h3>Seven nights</h3>
          <WeekBars name="Sleep, last seven nights" days={days.map((d) => d.date)} values={asleep} goal={goal} show={formatDuration} />
          <span className="sub">{usual === undefined ? 'No sleep recorded this week' : `${formatDuration(Math.round(usual))} on average, ${known(asleep).length} of 7 nights recorded`}</span>
        </div>
        <div>
          <Recovery metrics={metrics} today={today} kind="resting_hr" name="Resting heart rate" unit="bpm" />
          <Recovery metrics={metrics} today={today} kind="hrv_ms" name="Heart rate variability" unit="ms" />
        </div>
      </div>
      {night && <details className="aim-more"><summary>Sleep stages and bedtimes, night by night</summary><SleepWeek metrics={metrics} /></details>}
    </section>
  );
}

function Recovery({ metrics, today, kind, name, unit }: { metrics: Metric[]; today: IsoDate; kind: MetricKind; name: string; unit: string }) {
  const { latest, change } = recovery(metrics, kind, today);
  return (
    <div className="aim-recovery">
      <span className="aim-label">{name}</span>
      <b className="aim-number">{latest ? `${latest.value} ${unit}` : '–'}</b>
      <span className="sub">{!latest ? 'No number yet' : `${dayName(latest.date, today)}${change === undefined ? '' : `, ${change === 0 ? 'the same as' : `${change > 0 ? '+' : '−'}${Math.abs(change)} against`} the 7 days before`}`}</span>
    </div>
  );
}
