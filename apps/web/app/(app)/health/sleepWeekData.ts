import { addDays, type Metric } from '@lifeos/shared';

export const sleepStages = [
  { kind: 'sleep_deep_minutes', label: 'Deep', color: 'var(--blue)' },
  { kind: 'sleep_light_minutes', label: 'Light', color: 'var(--mauve)' },
  { kind: 'sleep_rem_minutes', label: 'REM', color: 'var(--green)' },
  { kind: 'sleep_awake_minutes', label: 'Awake', color: 'var(--peach)' },
] as const;

/** A wake-day record may be incomplete: do not turn missing stages into zeros. */
export function sleepWeek(metrics: Metric[], today: string) {
  const byDay = new Map(metrics.map(m => [`${m.date}/${m.kind}`, m.value]));
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(today, i - 6);
    const stages = sleepStages.map(stage => ({ ...stage, minutes: byDay.get(`${date}/${stage.kind}`) }));
    const recorded = stages.filter(s => s.minutes !== undefined);
    return {
      date, stages,
      stagedSleep: recorded.some(s => s.kind !== 'sleep_awake_minutes') ? recorded.reduce((sum, s) => s.kind === 'sleep_awake_minutes' ? sum : sum + s.minutes!, 0) : undefined,
      stagedTotal: recorded.length ? recorded.reduce((sum, s) => sum + s.minutes!, 0) : undefined,
      dailySleep: byDay.get(`${date}/sleep_minutes`),
      bed: byDay.get(`${date}/bedtime_minutes`), wake: byDay.get(`${date}/wake_minutes`),
    };
  });
}

export const clock = (n: number) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
// Noon-to-noon axis keeps 23:xx and 00:xx visually adjacent.
export const nightPosition = (m: number) => ((m + 720) % 1440) / 1440 * 100;
