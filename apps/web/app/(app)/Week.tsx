'use client';
import { useId } from 'react';
import Link from 'next/link';
import { Target } from 'lucide-react';
import { addDays, formatMoney, weekCompare, weekday, weekOf, type WeekSources } from '@lifeos/shared';
import { CardHead } from '@/components/CardHead';
import { WeekCompare } from '@/components/WeekCompare';
import { useKept } from '@/lib/kept';
import { useAppSettings } from '@/lib/app-settings';
import { reviewName } from '@/lib/nav';
import type { Home, Widget } from './Widgets';

type Kind = keyof ReturnType<typeof weekCompare>['now'];
const KINDS: { id: Kind; name: string; one: string }[] = [
  { id: 'tasks', name: 'Tasks', one: 'task' }, { id: 'habits', name: 'Habits', one: 'habit tick' }, { id: 'study', name: 'Study', one: 'study day' },
  { id: 'workouts', name: 'Workouts', one: 'workout' }, { id: 'spentCents', name: 'Spent', one: '' },
];
const COLORS = ['peach', 'blue', 'green'];

/** The week's priorities, and each day next to the same day last week. */
export function Week({ home }: { home: Home }) {
  const heading = useId();
  const { app } = useAppSettings();
  const [kind, setKind] = useKept<Kind>('home.compare', 'tasks');
  const list = home.weekPriorities ?? [];
  const days = weekOf(home.today);
  const { one } = KINDS.find((k) => k.id === kind)!;
  const sources: WeekSources = {
    tasks: home.tasks, habits: home.habits, habitDays: home.days, studyDays: (home.goals?.sources?.studyDates ?? []).map((date) => ({ date })),
    workouts: home.health?.workouts ?? [], transactions: home.money?.transactions ?? [],
  };
  const byDay = days.map((d) => { const c = weekCompare(sources, d, d); return { d, now: c.now[kind], was: c.before[kind] }; });
  const top = Math.max(1, ...byDay.flatMap((x) => [x.now, x.was]));
  const total = weekCompare(sources, days[0]!, home.today);
  const [now, was] = [total.now[kind], total.before[kind]];
  const say = (n: number) => (kind === 'spentCents' ? formatMoney(n) : `${n} ${one}${n === 1 ? '' : 's'}`);
  const versus = now === was ? 'the same as' : `${kind === 'spentCents' ? formatMoney(Math.abs(now - was)) : Math.abs(now - was)} ${now > was ? 'more' : kind === 'spentCents' ? 'less' : 'fewer'} than`;
  return (
    <section className="card widget" aria-labelledby={heading}>
      <CardHead id={heading} icon={Target} color="peach" title="This week"><Link href="/reset">{reviewName(app)} →</Link></CardHead>
      {list.length > 0 && <ol className="week-prios">{list.map((p, i) => <li key={i} style={{ '--c': `var(--${COLORS[i % 3]})` } as React.CSSProperties}><span className="m">{i + 1}</span>{p}</li>)}</ol>}
      {home.weekPriorities && !list.length && <div className="empty">No priorities yet. <Link href="/reset">Pick them in {reviewName(app)}</Link></div>}
      <div className="week-kinds" role="group" aria-label="Compare with last week">{KINDS.map((k) => <button key={k.id} aria-pressed={k.id === kind} onClick={() => setKind(k.id)}>{k.name}</button>)}</div>
      <span className="sub" aria-live="polite">{say(now)} so far, {versus} this point last week (dashed)</span>
      <div className="compare-bars" role="img" aria-label={byDay.map((x) => `${new Date(`${x.d}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short' })} ${say(x.now)}, last week ${say(x.was)}`).join('; ')}>
        {byDay.map((x) => (
          <span key={x.d} data-today={x.d === home.today || undefined} title={`${say(x.now)}, last week ${say(x.was)} on ${new Date(`${addDays(x.d, -7)}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`}>
            <span><i data-was style={{ height: `${(x.was / top) * 100}%`, opacity: x.was ? 1 : 0 }} /><i style={{ height: `${x.d > home.today ? 0 : Math.max(5, (x.now / top) * 100)}%` }} /></span>
            {'MTWTFSS'[weekday(x.d)]}
          </span>
        ))}
      </div>
    </section>
  );
}

function Review({ home }: { home: Home }) {
  const heading = useId();
  const { app } = useAppSettings();
  const from = addDays(weekOf(home.today)[0]!, -7);
  return (
    <section className="card widget" aria-labelledby={heading}>
      <CardHead id={heading} icon={Target} color="peach" title="How your week went"><Link href="/reset">{reviewName(app)} →</Link></CardHead>
      <WeekCompare from={from} to={addDays(from, 6)} before="the week before" />
    </section>
  );
}

export const week: Widget = { topic: 'Goals', about: "The week's priorities, next to last week's numbers", styles: [
  { id: 'chart', name: 'Chart', View: Week },
  { id: 'review', name: 'Review', View: Review, about: 'Your last full week next to the week before' },
] };
