'use client';
import { useState } from 'react';
import { CalendarCheck, Check, X } from 'lucide-react';
import {
  DAY_NAMES, addDays, ATTRIBUTES, HABIT_XP, isDone, isScheduled, nextMilestone, parseHabit, SAVERS_PER_MONTH, weekday, type Habit, type HabitPatch, type IsoDate,
} from '@lifeos/shared';
import { showDate } from '@/lib/dates';
import { CardHead } from '@/components/CardHead';
import { Details } from '@/components/Details';
import type { HabitsView } from './HabitsApp';
import { scheduleLabel } from './Tiles';
import { monthScore } from './Tracker';

const COLORS = ['green', 'lavender', 'sky', 'blue', 'peach', 'teal', 'pink', 'yellow', 'mauve', 'red'];
const DAY = DAY_NAMES.map((d) => d.slice(0, 3));
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

export function HabitPanel(view: HabitsView) {
  const selected = view.habits.find((h) => h.id === view.selectedId);
  return selected && <Details key={selected.id} label="Habit"><Detail h={selected} {...view} /></Details>;
}

export function ThisWeek({ habits, today, value, rest, streaks }: HabitsView) {
  const monday = addDays(today, -weekday(today));
  const week = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const daily = habits.filter((h) => h.schedule !== 'weekly');
  let done = 0;
  let planned = 0;
  for (const h of habits) {
    planned += h.schedule === 'weekly' ? (h.timesPerWeek ?? 0) : week.filter((d) => isScheduled(h, d) && !rest.has(d)).length;
    done += week.filter((d) => d <= today && isDone(h, value(h.id, d))).length;
  }
  const upcoming = habits
    .map((h) => ({ h, s: streaks.get(h.id)!, m: nextMilestone(streaks.get(h.id)!.count) }))
    .filter((x) => x.m)
    .sort((a, b) => a.m!.streak - a.s.count - (b.m!.streak - b.s.count))
    .slice(0, 3);

  return (
    <section className="sheet" data-cols={upcoming.length ? '2' : undefined} aria-label="This week">
      <div className="card">
        <CardHead id="h-habit-week" icon={CalendarCheck} color="mauve" title="This week" note={`${done} of ${planned} check-ins since Monday`} />
        <div className="week-bars" aria-label="Share of daily habits done each day this week">
          {week.map((d, i) => {
            const due = daily.filter((h) => isScheduled(h, d));
            const pct = d > today ? 0 : rest.has(d) ? 100 : due.length ? (due.filter((h) => isDone(h, value(h.id, d))).length / due.length) * 100 : 0;
            return (
              <div key={d}>
                <div className="day-col"><i style={{ height: `${pct}%`, background: rest.has(d) ? 'var(--muted)' : d === today ? 'var(--mauve)' : 'var(--green)' }} /></div>
                <span className="m sub" style={{ fontSize: 11, color: d === today ? 'var(--mauve)' : undefined }}>{'MTWTFSS'[i]}</span>
              </div>
            );
          })}
        </div>
        <span className="sub" style={{ fontSize: 13 }}>Missed a day? You have {SAVERS_PER_MONTH} savers each month. A saver keeps a streak alive without adding to it.</span>
      </div>
      {upcoming.length > 0 && (
        <div className="card">
          <div className="w-head"><h2>Coming up</h2></div>
          {upcoming.map(({ h, s, m }) => (
            <div key={h.id} className="next-streak" style={{ '--c': `var(--${h.color})` } as React.CSSProperties}>
              <b>{h.name}</b>
              <span className="sub">{m!.streak}-{s.unit} streak in {m!.streak - s.count} {s.unit}{m!.streak - s.count === 1 ? '' : 's'}</span>
              <span className="m">+{m!.xp} XP</span>
              <span className="bar" aria-hidden><i style={{ width: `${(s.count / m!.streak) * 100}%`, background: 'var(--c)' }} /></span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function Detail({ h, ...view }: { h: Habit } & HabitsView) {
  const { today, value, streaks, actions } = view;
  const s = streaks.get(h.id)!;
  const m = nextMilestone(s.count);
  const done = isDone(h, value(h.id, today));
  const color = `var(--${h.color})`;
  const save = (patch: HabitPatch) => actions.update(h, patch);
  const unit = s.unit === 'week' ? 'wk' : 'd';
  const month = showDate(today, { month: 'long' });

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <i className="dot" style={{ width: 10, height: 10, background: color }} />
        <span className="lab" style={{ flex: 1 }}>{scheduleLabel(h)}</span>
        <button className="btn g sm icon" aria-label="Close" onClick={() => actions.open(null)}><X size={16} /></button>
      </div>
      <NameField h={h} save={save} />

      <div className="details-cols">
        <div>
          <div className="stats">
            <div style={{ borderRight: '1px solid var(--surface1)' }}><div className="big" style={{ color }}>{s.count}</div><div className="sub" style={{ fontSize: 12 }}>{s.unit} streak</div></div>
            <div><div className="big">{s.best}</div><div className="sub" style={{ fontSize: 12 }}>best</div></div>
            <div className="wide">
              <span style={{ flex: 1 }}>Savers left in {month}</span>
              {Array.from({ length: SAVERS_PER_MONTH }, (_, i) => (
                <i key={i} className="saver" style={{ background: i < s.saversLeft ? 'color-mix(in srgb, var(--peach) 45%, transparent)' : 'transparent' }} />
              ))}
            </div>
            <div className="wide"><span style={{ flex: 1 }}>This month</span><span className="m">{monthScore(h, view)}</span></div>
            <div className="wide"><span style={{ flex: 1 }}>Next milestone</span><span className="m">{m ? `${m.streak} in ${m.streak - s.count} ${unit} · +${m.xp} XP` : 'all reached'}</span></div>
          </div>

          <div style={{ display: 'flex', gap: 6 }}>
            <button className="btn p" onClick={() => actions.toggle(h, today)}><Check size={16} /> {done ? 'Undo today' : 'Mark done today'}</button>
            <button className="btn" onClick={() => save({ archived: true })}>Archive</button>
          </div>
          <span className="sub" style={{ fontSize: 11.5 }}>+{HABIT_XP} XP to {h.attribute} per day done · history and XP stay if you archive</span>
        </div>
        <div>
          <Settings h={h} save={save} today={today} />
        </div>
      </div>
    </>
  );
}

function NameField({ h, save }: { h: Habit; save: (p: HabitPatch) => void }) {
  const [name, setName] = useState(h.name);
  return (
    <label className="field-row">
      <span className="sr-only">Name</span>
      <input className="title-input" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        onBlur={() => name.trim() && name !== h.name && save({ name: name.trim() })} />
    </label>
  );
}

// Goal and schedule; changes save as soon as they are made.
function Settings({ h, save, today }: { h: Habit; save: (p: HabitPatch) => void; today: IsoDate }) {
  const [stepsText, setStepsText] = useState(() => [...new Set(h.steps?.map((s) => s.group) ?? [])].map((g) => `${g}: ${h.steps!.filter((s) => s.group === g).map((s) => s.name).join(', ')}`).join(' '));
  const pill = (on: boolean, label: string, pick: () => void, color?: string) => (
    <button key={label} className="pill" aria-pressed={on} style={{ height: 28 }} onClick={pick}>
      {color && <i className="dot" style={{ width: 7, height: 7, background: color }} />}{label}
    </button>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="field-row" role="group" aria-label="Schedule">
        <span className="lab">Schedule</span>
        <div className="pills">
          {pill(h.schedule === 'daily', 'Every day', () => save({ schedule: 'daily', weekdays: null, timesPerWeek: null }))}
          {pill(h.schedule === 'weekdays', 'Some days', () => save({ schedule: 'weekdays', weekdays: h.weekdays ?? [0, 1, 2, 3, 4], timesPerWeek: null }))}
          {pill(h.schedule === 'weekly', 'Times a week', () => save({ schedule: 'weekly', timesPerWeek: h.timesPerWeek ?? 3, weekdays: null }))}
        </div>
        {h.schedule === 'weekdays' && (
          <div className="pills">
            {DAY.map((d, i) => {
              const on = !!h.weekdays?.includes(i);
              const next = on ? h.weekdays!.filter((x) => x !== i) : [...(h.weekdays ?? []), i].sort();
              return pill(on, d, () => next.length && save({ weekdays: next }));
            })}
          </div>
        )}
        {h.schedule === 'weekly' && (
          <div className="pills">{[1, 2, 3, 4, 5, 6, 7].map((n) => pill(h.timesPerWeek === n, `${n}×`, () => save({ timesPerWeek: n })))}</div>
        )}
      </div>

      {h.kind === 'amount' && (
        <div className="field-row">
          <span className="lab">Goal per day</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <input className="field" type="number" min={0.25} step="any" aria-label="Goal" style={{ width: 90 }} defaultValue={h.target}
              onBlur={(e) => Number(e.target.value) > 0 && Number(e.target.value) !== h.target && save({ target: Number(e.target.value) })} />
            <input className="field" aria-label="Unit" style={{ flex: 1 }} defaultValue={h.unit ?? ''} onBlur={(e) => e.target.value.trim() && e.target.value !== h.unit && save({ unit: e.target.value.trim() })} />
            <input className="field" type="number" min={0.01} step="any" aria-label="Each + adds" title="Each + adds" style={{ width: 80 }} defaultValue={h.step ?? 1}
              onBlur={(e) => Number(e.target.value) > 0 && Number(e.target.value) !== h.step && save({ step: Number(e.target.value) })} />
          </div>
          <span className="sub" style={{ fontSize: 11.5 }}>goal · unit · each + adds</span>
        </div>
      )}

      {h.kind === 'steps' && (
        <label className="field-row">
          <span className="lab">Steps</span>
          <textarea className="field" value={stepsText} onChange={(e) => setStepsText(e.target.value)}
            onBlur={() => { const steps = parseHabit(`x ${stepsText}`).steps; if (steps?.length) save({ steps }); }} />
          <span className="sub" style={{ fontSize: 11.5 }}>Groups start with AM:, PM:, morning: or night:</span>
        </label>
      )}

      <label className="field-row">
        <span className="lab">Started</span>
        <input type="date" className="field" style={{ alignSelf: 'flex-start' }} required max={today} defaultValue={h.startDate} key={h.startDate}
          onBlur={(e) => { if (!e.target.reportValidity()) e.target.value = h.startDate; else if (e.target.value !== h.startDate) save({ startDate: e.target.value }); }} />
      </label>

      <div className="field-row" role="group" aria-label="Health page">
        <span className="lab">Health page</span>
        <div className="pills">
          {pill(h.onHealth, 'Show on Health', () => save({ onHealth: !h.onHealth }))}
          {h.kind === 'check' && pill(!!h.autoFrom, 'Tick when I log a gym session', () => save({ autoFrom: h.autoFrom ? null : 'gym' }))}
        </div>
      </div>
      <div className="field-row" role="group" aria-label="Area">
        <span className="lab">Area</span>
        <div className="pills">{ATTRIBUTES.map((a) => pill(h.attribute === a, cap(a), () => save({ attribute: a })))}</div>
      </div>
      <div className="field-row" role="group" aria-label="Colour">
        <span className="lab">Colour</span>
        <div className="pills">{COLORS.map((c) => pill(h.color === c, cap(c), () => save({ color: c }), `var(--${c})`))}</div>
      </div>
    </div>
  );
}
