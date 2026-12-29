'use client';
import { useState } from 'react';
import { Check, Plus, Repeat } from 'lucide-react';
import { doneThisWeek, habitTarget, isDone, isScheduled, round2, streak, weekOf, type Habit, type HabitPatch, type IsoDate } from '@lifeos/shared';
import { CardHead } from '@/components/CardHead';
import type { HabitsData } from '../habits/HabitsApp';

type NewHabit = Pick<Habit, 'name' | 'color' | 'kind' | 'schedule'> & Partial<Pick<Habit, 'timesPerWeek' | 'autoFrom' | 'startDate'>>;
const IDEAS: { match: RegExp; habit: NewHabit; about: string }[] = [
  { match: /\bgym\b/i, habit: { name: 'Go to gym', color: 'blue', kind: 'check', schedule: 'weekly', timesPerWeek: 3, autoFrom: 'gym' }, about: '3× a week, ticks itself' },
  { match: /vitamin/i, habit: { name: 'Take vitamins', color: 'peach', kind: 'check', schedule: 'daily' }, about: 'every day' },
  { match: /protein/i, habit: { name: 'Eat protein', color: 'green', kind: 'check', schedule: 'daily' }, about: 'every day' },
];

interface Props {
  data: HabitsData;
  waterId?: string | null;
  today: IsoDate;
  setDay: (h: Habit, value: number) => void;
  create: (h: NewHabit) => void;
  update: (h: Habit, patch: HabitPatch) => void;
}

// The same habits as on the Habits page, so a tick here is a tick there.
export function HealthHabits({ data, waterId, today, setDay, create, update }: Props) {
  const [adding, setAdding] = useState(false);
  const active = data.habits.filter((h) => !h.archivedAt);
  const shown = active.filter((h) => h.onHealth && h.id !== waterId); // water has its own card
  const ideas = IDEAS.map((i) => ({ ...i, existing: active.find((h) => i.match.test(h.name)) })).filter((i) => !i.existing?.onHealth);

  // The gym habit starts on Monday, so sessions already logged this week count.
  return (
    <section className="card" aria-labelledby="h-habits">
      <CardHead id="h-habits" icon={Repeat} color="green" title="Health habits">
        {shown.length > 0 && ideas.length > 0 && <button className="btn g sm" aria-expanded={adding} onClick={() => setAdding(!adding)}><Plus size={14} /> Add</button>}
      </CardHead>
      {shown.length > 0 && (
        <div className="hh-grid">
          {shown.map((h) => {
            const days = data.days.filter((d) => d.habitId === h.id);
            const values = new Map(days.map((d) => [d.date, d.value]));
            const v = values.get(today) ?? 0;
            const done = isDone(h, v);
            const s = streak(h, { values, rest: new Set(data.restDays) }, today);
            const color = `var(--${h.color})`;
            const plan = h.schedule === 'weekly' ? `${doneThisWeek(h, values, today)} of ${h.timesPerWeek} this week` : !isScheduled(h, today) ? 'not today' : h.kind === 'amount' ? `${round2(v)} of ${h.target} ${h.unit}` : done ? 'done today' : 'to do today';
            return (
              <div key={h.id} className="hh" role="group" aria-label={h.name}>
                <button className="tick" aria-label={`${done ? 'Undo' : 'Done'}: ${h.name}`} aria-pressed={done} style={{ borderColor: color, background: done ? color : 'transparent' }} onClick={() => setDay(h, done ? 0 : habitTarget(h))}>{done && <Check size={13} strokeWidth={3} />}</button>
                <span className="hh-text"><b>{h.name}</b><small>{plan}{s.count > 0 && ` · ${s.count} ${s.unit === 'week' ? 'wk' : 'd'} streak`}</small></span>
                {h.kind === 'amount' && <>
                  <button className="btn sm icon" aria-label={`Less ${h.name}`} disabled={v <= 0} onClick={() => setDay(h, Math.max(0, round2(v - (h.step ?? 1))))}>−</button>
                  <button className="btn sm icon" aria-label={`More ${h.name}`} onClick={() => setDay(h, round2(v + (h.step ?? 1)))}>+</button>
                </>}
              </div>
            );
          })}
        </div>
      )}
      {(adding || !shown.length) && ideas.length > 0 && (
        <>
          <span className="sub">Tap to add. They also show up in Habits, where you can change the goal or show any other habit here.</span>
          <div className="pills" role="group" aria-label="Add a health habit">
            {ideas.map(({ existing, habit, about }) => existing
              ? <button key={habit.name} className="pill" onClick={() => update(existing, { onHealth: true, ...(habit.autoFrom && existing.kind === 'check' && { autoFrom: habit.autoFrom }) })}><Plus size={13} /> {existing.name} <span className="m">from Habits</span></button>
              : <button key={habit.name} className="pill" onClick={(e) => { if (e.detail < 2) create(habit.autoFrom ? { ...habit, startDate: weekOf(today)[0] } : habit); }}><Plus size={13} /> {habit.name} <span className="m">{about}</span></button>)}
          </div>
        </>
      )}
    </section>
  );
}
