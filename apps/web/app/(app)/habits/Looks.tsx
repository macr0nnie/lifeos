'use client';
import { createElement } from 'react';
import { BookOpen, ChevronRight, CircleCheck, Dumbbell, Flame, Footprints, Gauge, GlassWater, Languages, ListChecks, Moon, NotebookPen, PersonStanding, Pill, Sparkles, Timer, type LucideIcon } from 'lucide-react';
import { isDone, isScheduled, type Habit } from '@lifeos/shared';
import { Burst } from '@/components/Burst';
import { CardHead } from '@/components/CardHead';
import { Ring } from '../Ring';
import type { HabitsView } from './HabitsApp';
import { AddHabit, Amount, Starters, Steps, StreakCount, Tick, useHabitToday, type Props } from './Tiles';

const ICONS: [RegExp, LucideIcon][] = [
  [/water|hydrat/, GlassWater], [/stretch|yoga|pilates|mobility/, PersonStanding], [/gym|workout|strength|lift/, Dumbbell], [/walk|\brun|jog|hike/, Footprints],
  [/skin|spf/, Sparkles], [/korean|japanese|spanish|french|german|language/, Languages], [/\bread|book|pages/, BookOpen], [/journal|write|diary/, NotebookPen],
  [/sleep|bedtime/, Moon], [/vitamin|medic|supplement/, Pill], [/meditat|focus|study/, Timer],
];
const iconOf = (h: Habit) => ICONS.find(([name]) => name.test(h.name.toLowerCase()))?.[1] ?? { check: CircleCheck, amount: Gauge, steps: ListChecks }[h.kind];

/** One habit as a row or a card: looks.css places the parts for each look. */
function Entry({ h, card, ...view }: { h: Habit; card?: boolean } & HabitsView) {
  const { today, selectedId, actions } = view;
  const { color, v, done, s, weekly, resting, offToday, steps, fill, meta, burst } = useHabitToday(h, view);
  return (
    <article className="entry" aria-current={selectedId === h.id} data-off={resting || offToday || undefined} style={{ '--c': color } as React.CSSProperties}>
      {burst > 0 && <Burst key={burst} color={color} />}
      <button className="entry-open" aria-label={`Open ${h.name} details`} onClick={() => actions.open(h.id)}>
        <span className="entry-icon" aria-hidden>{createElement(iconOf(h), { size: 20, strokeWidth: 1.8 })}</span>
        <span className="entry-name"><b>{h.name}</b><span className="sub">{meta}</span></span>
        <ChevronRight size={15} aria-hidden />
      </button>
      <span className="entry-streak">{card && <Flame size={14} aria-hidden />}<StreakCount s={s} /></span>
      <Tick h={h} done={done} color={color} onClick={() => actions.toggle(h, today)} />
      {(card || weekly || h.kind !== 'check') && <span className="bar" aria-hidden><i style={{ width: `${fill * 100}%`, background: color }} /></span>}
      {card && <span className="sub entry-status">{done ? 'Done' : resting ? 'Resting' : offToday ? 'Off today' : fill > 0 ? 'In progress' : 'Not started'}</span>}
      {h.kind === 'amount' && <Amount h={h} v={v} actions={actions} />}
      {h.kind === 'steps' && <Steps h={h} steps={steps} color={color} actions={actions} />}
    </article>
  );
}

const count = (habits: Habit[], { value, today }: HabitsView) => habits.filter((h) => isDone(h, value(h.id, today))).length;

function Group({ title, note, habits, ...view }: { title: string; note?: string } & HabitsView) {
  return habits.length > 0 && (
    <section className="entry-group" aria-label={title}>
      <h3>{title}{note && <span className="sub">{note}</span>}</h3>
      {habits.map((h) => <Entry key={h.id} h={h} {...view} habits={habits} />)}
    </section>
  );
}

/** What you tick on one side, what you count on the other. */
export function HabitList(p: Props) {
  const checks = p.habits.filter((h) => h.kind === 'check');
  const counted = p.habits.filter((h) => h.kind !== 'check');
  const done = count(p.habits, p);
  return (
    <section className="today-box" aria-label="Today">
      <div className="head"><CardHead id="h-today" icon={ListChecks} color="green" title="Today" note={p.habits.length > 0 && `${done} of ${p.habits.length} done`} /></div>
      <AddHabit {...p} />
      <Starters {...p} />
      {p.habits.length > 0 && (
        <div className="entry-cols" data-one={!checks.length || !counted.length || undefined}>
          <Group {...p} title="Check in" note={`${count(checks, p)} of ${checks.length}`} habits={checks} />
          <Group {...p} title="Track progress" note={`${count(counted, p)} of ${counted.length}`} habits={counted} />
        </div>
      )}
    </section>
  );
}

/** One list for the day; HabitsApp puts the week beside it. */
export function HabitWeek(p: Props) {
  const daily = p.habits.filter((h) => h.schedule !== 'weekly');
  const due = daily.filter((h) => isScheduled(h, p.today));
  const done = count(due, p);
  return (
    <section className="today-box" aria-label="Today">
      <div className="head">
        <CardHead id="h-today" icon={ListChecks} color="green" title="Today" note={due.length > 0 && `${done} of ${due.length} done`} />
        {due.length > 0 && <div className="bar" aria-hidden><i style={{ width: `${(done / due.length) * 100}%` }} /></div>}
      </div>
      {due.length > 0 && <div className="entry-group">{due.map((h) => <Entry key={h.id} h={h} {...p} />)}</div>}
      <Group {...p} title="Any day this week" habits={p.habits.filter((h) => h.schedule === 'weekly')} />
      <Group {...p} title="Not scheduled today" habits={daily.filter((h) => !isScheduled(h, p.today))} />
      <Starters {...p} />
      <AddHabit {...p} />
    </section>
  );
}

export function HabitCards(p: Props) {
  return (
    <section className="today-box" aria-label="Today">
      <div className="head"><CardHead id="h-today" icon={ListChecks} color="green" title="Your habits" note={p.habits.length > 0 && p.habits.length} /></div>
      {p.habits.length > 0 && <div className="entry-cards">{p.habits.map((h) => <Entry key={h.id} h={h} card {...p} />)}</div>}
      <Starters {...p} />
      <AddHabit {...p} />
    </section>
  );
}

/** The ring at the top of the cards look. */
export function CardsHead({ done, due }: { done: number; due: number }) {
  return due > 0 && (
    <div className="cards-head">
      <Ring part={done / due} color="var(--green)" size={64} />
      <span><b>{done} of {due}</b><span className="sub">{done === due ? 'All done today' : 'done today'}</span></span>
    </div>
  );
}
