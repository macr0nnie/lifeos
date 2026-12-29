'use client';
import { Check, Trash2 } from 'lucide-react';
import { addDays, daysBetween, EVERYDAY_TRAININGS, focusByAge, GYM_FOCUS, gymDays, lastTrained, TRAININGS, trainingLabel, weekday, type IsoDate, type AnyTraining, type Workout } from '@lifeos/shared';
import { useAppSettings } from '@/lib/app-settings';
import { useKept } from '@/lib/kept';

const isGym = (t: string) => t === 'Gym' || (GYM_FOCUS as readonly string[]).includes(t);
const date = (d: IsoDate, format: Intl.DateTimeFormatOptions) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, format);

interface Props {
  workouts: Workout[];
  today: IsoDate;
  log: (t: AnyTraining, date: IsoDate) => void;
  remove: (w: Workout) => void;
  saveNote: (w: Workout, note: string) => void;
}

export function Training({ workouts, today, log, remove, saveNote }: Props) {
  const { app } = useAppSettings();
  const [picked, setPicked] = useKept<IsoDate | null>('health.day', null);
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const day = picked && days.includes(picked) ? picked : today;
  const on = (d: IsoDate) => workouts.filter((w) => w.date === d);
  const dayName = day === today ? 'Today' : date(day, { weekday: 'long' });

  const last = lastTrained(workouts, today);
  const ago = (t: string) => {
    const d = last.get(t);
    if (!d) return 'not lately';
    const n = daysBetween(d, today);
    return n === 0 ? 'today' : n === 1 ? 'yesterday' : `${n} d ago`;
  };
  // Only point at one focus when it is clearly the one left longest.
  const byAge = focusByAge(last);
  const longest = last.get(byAge[0]!) !== last.get(byAge[1]!) ? byAge[0] : null;

  const monday = addDays(today, -weekday(today));
  const weeks = Array.from({ length: 8 }, (_, i) => addDays(monday, (i - 7) * 7)).map((from) => ({ from, count: workouts.filter((w) => w.date >= from && w.date < addDays(from, 7)).length }));
  const top = Math.max(...weeks.map((w) => w.count), 1);
  const thisWeek = weeks[7]!.count;

  return (
    <section className="card" aria-labelledby="h-train">
      <div className="w-row" style={{ minHeight: 0 }}><h2 id="h-train" className="lab" style={{ flex: 1 }}>Training</h2><span className="sub">{thisWeek} session{thisWeek === 1 ? '' : 's'} this week{app.gymDays > 0 && ` · gym ${gymDays(workouts, today).size} of ${app.gymDays}`}</span></div>

      <div className="tr-days" role="group" aria-label="Day">
        {days.map((d) => {
          const done = on(d);
          const names = done.map(trainingLabel);
          return (
            <button key={d} aria-pressed={d === day} aria-label={`${date(d, { weekday: 'long', day: 'numeric', month: 'long' })}: ${names.join(', ') || 'nothing logged'}`} onClick={() => setPicked(d)}>
              <span>{d === today ? 'Today' : date(d, { weekday: 'short' })}</span>
              <i data-kind={done[0] && (done[0].kind === 'gym' ? 'gym' : 'other')}>{names[0]?.[0] ?? date(d, { day: 'numeric' })}{names.length > 1 && <b>+{names.length - 1}</b>}</i>
            </button>
          );
        })}
      </div>

      <b>What did you do {day === today ? 'today' : `on ${dayName}`}?</b>
      <div role="group" aria-label="What did you train?" className="tr-tiles" data-even={app.gymDays === 0 || undefined}>
        {(app.gymDays > 0 ? TRAININGS : EVERYDAY_TRAININGS).map((t) => {
          const session = on(day).find((w) => trainingLabel(w) === t);
          return (
            <button key={t} data-kind={isGym(t) ? 'gym' : 'other'} aria-pressed={!!session}
              // The second click of a double tap would undo the first.
              onClick={(e) => { if (e.detail < 2) { if (session) remove(session); else log(t, day); } }}>
              <span>{t}{session && <Check size={14} strokeWidth={3} aria-hidden />}</span>
              <small>{ago(t)}{t === longest && ' · longest ago'}</small>
            </button>
          );
        })}
      </div>

      <ul className="tr-list" aria-label={`Sessions, ${dayName}`}>
        {on(day).map((w) => (
          <li key={w.id}>
            <b>{trainingLabel(w)}</b>
            <input className="field" aria-label={`Note for ${trainingLabel(w)}`} defaultValue={w.note ?? ''} maxLength={500} placeholder={app.gymDays > 0 ? "Add a note, e.g. new deadlift PB" : "Add a note, e.g. 30 minutes in the park"}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} onBlur={(e) => { if (e.target.value.trim() !== (w.note ?? '')) saveNote(w, e.target.value); }} />
            <button className="btn g i" aria-label={`Remove ${trainingLabel(w)}, ${dayName}`} onClick={() => remove(w)}><Trash2 size={14} /></button>
          </li>
        ))}
      </ul>

      <div className="tr-weeks">
        <span className="sub">Sessions per week, last 8 weeks</span>
        <div className="bars" role="img" aria-label={`Sessions per week: ${weeks.map((w) => `${date(w.from, { day: 'numeric', month: 'short' })} ${w.count}`).join(', ')}`}>
          {weeks.map((w) => <span key={w.from} title={`Week of ${date(w.from, { day: 'numeric', month: 'short' })}: ${w.count}`}><i data-none={!w.count || undefined} style={w.count ? { height: `${(w.count / top) * 100}%` } : undefined} /></span>)}
        </div>
      </div>
    </section>
  );
}
