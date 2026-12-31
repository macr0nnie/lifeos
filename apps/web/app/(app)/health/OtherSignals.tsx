import type { IsoDate, Metric, MetricKind } from '@lifeos/shared';
import { dayName } from './healthGoals';

const SIGNALS: [MetricKind, string, (n: number) => string][] = [
  ['respiratory_rate', 'Breaths a minute', String],
  ['spo2_percent', 'Oxygen saturation', (n) => `${n}%`],
  ['skin_temp_delta_centi', 'Skin temperature change', (n) => `${n > 0 ? '+' : ''}${(n / 100).toFixed(2)} °C`],
  ['workout_count', 'Workouts seen by the watch', String],
];

/** Numbers only a watch sends. Hidden until there is one. */
export function OtherSignals({ metrics, today }: { metrics: Metric[]; today: IsoDate }) {
  const seen = SIGNALS.flatMap(([kind, name, show]) => {
    const latest = metrics.filter((m) => m.kind === kind).sort((a, b) => b.date.localeCompare(a.date))[0];
    return latest ? [{ kind, name, value: show(latest.value), day: dayName(latest.date, today) }] : [];
  });
  if (!seen.length) return null;
  return (
    <section className="aim-widget" aria-labelledby="h-signals">
      <div className="aim-title"><h2 id="h-signals">Other health signals</h2><span className="sub">From your watch, not medical advice</span></div>
      <div className="aim-signals">{seen.map((s) => <div key={s.kind}><span className="aim-label">{s.name}</span><b className="aim-number">{s.value}</b><span className="sub">{s.day}</span></div>)}</div>
    </section>
  );
}
