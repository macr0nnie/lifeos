'use client';
import { useId, useState } from 'react';
import Link from 'next/link';
import { Clapperboard, FolderKanban, GraduationCap, PiggyBank, X } from 'lucide-react';
import { daysBetween, formatMoney, GOAL_AREAS, goalProgress, goalYear, type GoalArea, type GoalSources, type YearGoal } from '@lifeos/shared';
import { InlineTitle } from '@/components/InlineTitle';
import type { Home, Widget } from './Widgets';

const AREAS: Record<GoalArea, { color: string; icon: typeof PiggyBank; href: string; page: string; unit: (n: number) => string; ask: string | null; example: string }> = {
  money: { color: 'green', icon: PiggyBank, href: '/money', page: 'Money', unit: (n) => formatMoney(Math.round(n * 100)), ask: 'Amount to save', example: 'Save for a new laptop' },
  career: { color: 'blue', icon: GraduationCap, href: '/learning', page: 'Learning', unit: (n) => `${n} study days`, ask: 'Study days this year', example: 'Learn data engineering' },
  projects: { color: 'peach', icon: FolderKanban, href: '/projects', page: 'Projects', unit: (n) => `${n} milestones`, ask: null, example: 'Finish two projects' },
  content: { color: 'pink', icon: Clapperboard, href: '/content', page: 'Content', unit: (n) => `${n} videos`, ask: 'Videos to publish', example: 'Grow the channel' },
};

export interface GoalsData { goals: YearGoal[]; sources: GoalSources | null }

/** One goal per area. Progress is counted from that area's page; only the name and target are typed here. */
export function Goals({ home }: { home: Home }) {
  const heading = useId();
  const year = goalYear(home.today);
  const goals = home.goals?.goals ?? [];
  const left = daysBetween(home.today, `${year}-01-01`);
  return (
    <section className="card widget" aria-labelledby={heading}>
      <div className="w-head">
        <h2 id={heading}>{year} goals</h2>
        <span className="sub">{left > 0 ? `${left} day${left === 1 ? '' : 's'} until it starts` : ''}</span>
      </div>
      {home.goals ? (
        <div className="year-goals">
          {GOAL_AREAS.flatMap((area) => { const goal = goals.find((g) => g.area === area); return goal ? [<GoalRow key={area} home={home} goal={goal} />] : []; })}
          {goals.length < GOAL_AREAS.length && <NewGoal key={goals.length} home={home} areas={GOAL_AREAS.filter((a) => !goals.some((g) => g.area === a))} year={year} />}
        </div>
      ) : <div className="empty">Couldn&apos;t load your goals. Reload to try again.</div>}
    </section>
  );
}

function GoalRow({ home, goal }: { home: Home; goal: YearGoal }) {
  const { area } = goal;
  const a = AREAS[area];
  const p = home.goals?.sources ? goalProgress(area, goal.target, goal.year, home.today, home.goals.sources) : null;
  return (
    <div className="goal-row" role="group" aria-label={goal.title} style={{ '--c': `var(--${a.color})` } as React.CSSProperties}>
      <Link href={a.href} className="goal-icon" aria-label={`Open ${a.page}`} title={a.page}><a.icon size={17} /></Link>
      <b><InlineTitle value={goal.title} label={`Rename the goal ${goal.title}`} onSave={(t) => void home.saveGoal(area, t, goal.target)} /></b>
      <span className="goal-count">
        {p && a.ask && goal.target ? `${a.unit(p.done).replace(/ .*/, '')} of ` : ''}
        {a.ask ? <InlineTitle value={goal.target ? a.unit(goal.target) : 'set a target'} label={`${a.ask} for ${goal.year}`}
          onSave={(t) => { const n = Number(t.replace(/[^\d.]/g, '')); if (n > 0) void home.saveGoal(area, goal.title, Math.round(n)); }} /> : `${p?.done ?? 0} of ${p?.goal ?? 0} milestones`}
        {p?.status === 'Behind' && <em>behind</em>}
      </span>
      <button className="btn g sm icon item-x" aria-label={`Remove the goal ${goal.title}`} title="Remove this goal" onClick={() => home.removeGoal(goal)}><X size={14} /></button>
      <span className="goal-bar" aria-hidden><i style={{ width: `${Math.round((p?.share ?? 0) * 100)}%` }} /></span>
    </div>
  );
}

function NewGoal({ home, areas, year }: { home: Home; areas: GoalArea[]; year: number }) {
  const [area, setArea] = useState(areas[0]!);
  const [title, setTitle] = useState('');
  const [target, setTarget] = useState('');
  const a = AREAS[area];
  return (
    <form className="goal-new" style={{ '--c': `var(--${a.color})` } as React.CSSProperties}
      onSubmit={(e) => { e.preventDefault(); if (title.trim()) void home.saveGoal(area, title.trim(), a.ask && Number(target) > 0 ? Math.round(Number(target)) : null); }}>
      <div className="goal-areas" role="group" aria-label="What the goal is about">
        {areas.map((x) => { const { icon: Icon, color, page } = AREAS[x]; return <button key={x} type="button" className="goal-icon" aria-label={page} title={page} aria-pressed={x === area} style={{ '--c': `var(--${color})` } as React.CSSProperties} onClick={() => setArea(x)}><Icon size={17} /></button>; })}
      </div>
      <input className="field" aria-label={`Your ${year} goal`} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={a.example} />
      {a.ask && <input className="field" style={{ flex: '0 1 150px' }} inputMode="numeric" aria-label={a.ask} value={target} onChange={(e) => setTarget(e.target.value)} placeholder={a.ask} />}
      <button className="btn p" type="submit">Set goal</button>
    </form>
  );
}

export const goals: Widget = { topic: 'Goals', about: 'Your goals for the year and how far along they are', styles: [{ id: 'bars', name: 'Bars', View: Goals }] };
