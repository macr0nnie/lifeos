'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Clapperboard, FolderKanban, GraduationCap, PiggyBank, X } from 'lucide-react';
import { formatMoney, goalProgress, goalYear, type GoalArea, type GoalSources, type YearGoal } from '@lifeos/shared';
import { useAppSettings } from '@/lib/app-settings';
import { InlineTitle } from '@/components/InlineTitle';
import type { Home } from './Widgets';

const AREAS: Record<GoalArea, { label: string; plain: string; color: string; icon: typeof PiggyBank; href: string; page: string; unit: (n: number) => string; ask: string | null }> = {
  money: { label: 'Make more money', plain: 'Money goal', color: 'green', icon: PiggyBank, href: '/money', page: 'Money', unit: (n) => formatMoney(Math.round(n * 100)), ask: 'Amount to save' },
  career: { label: 'Learn for my career', plain: 'Learning goal', color: 'blue', icon: GraduationCap, href: '/learning', page: 'Learning', unit: (n) => `${n} study days`, ask: 'Study days this year' },
  projects: { label: 'Finish my projects', plain: 'Project goal', color: 'peach', icon: FolderKanban, href: '/projects', page: 'Projects', unit: (n) => `${n} milestones`, ask: null },
  content: { label: 'Become a creator', plain: 'Video goal', color: 'pink', icon: Clapperboard, href: '/content', page: 'Content', unit: (n) => `${n} videos`, ask: 'Videos to publish' },
};

export interface GoalsData { goals: YearGoal[]; sources: GoalSources | null }

// One card per area. Progress is counted from that area's page; only the name and target are typed here.
function Goal({ home, area }: { home: Home; area: GoalArea }) {
  const { app } = useAppSettings();
  const a = app.plain ? { ...AREAS[area], label: AREAS[area].plain } : AREAS[area];
  const year = goalYear(home.today);
  const goal = home.goals?.goals.find((g) => g.area === area);
  const p = goal && home.goals?.sources ? goalProgress(area, goal.target, year, home.today, home.goals.sources) : null;
  const [title, setTitle] = useState('');
  const [target, setTarget] = useState('');
  const tone = p?.status === 'Behind' ? 'peach' : p?.status === 'Not started' ? 'overlay1' : 'green';
  return (
    <section className="card widget goal" aria-labelledby={`h-goal-${area}`}>
      <div className="w-head">
        <span className="w-icon" aria-hidden style={{ color: `var(--${a.color})`, background: `color-mix(in srgb, var(--${a.color}) 16%, var(--base))` }}><a.icon size={15} /></span>
        <h2 id={`h-goal-${area}`}>{a.label}</h2>
        <span className="sub" />
        {p && <span className="tag" style={{ color: `var(--${tone})`, background: `color-mix(in srgb, var(--${tone}) 16%, var(--base))` }}>{p.status}</span>}
        {goal && <button className="btn g sm icon" aria-label={`Remove the ${a.label.toLowerCase()} goal`} title="Remove this goal" onClick={() => home.removeGoal(goal)}><X size={14} /></button>}
      </div>
      {goal ? (
        <>
          <b className="goal-title"><InlineTitle value={goal.title} label={`Rename the ${a.label.toLowerCase()} goal`} onSave={(t) => void home.saveGoal(area, t, goal.target)} /></b>
          <span className="goal-bar" aria-hidden><i style={{ width: `${Math.round((p?.share ?? 0) * 100)}%`, background: `var(--${a.color})` }} /></span>
          <span className="sub goal-count">
            {p && a.ask ? `${a.unit(p.done)} of ` : ''}
            {a.ask ? <InlineTitle value={goal.target ? a.unit(goal.target) : 'set a target'} label={`${a.ask} for ${year}`}
              onSave={(t) => { const n = Number(t.replace(/[^\d.]/g, '')); if (n > 0) void home.saveGoal(area, goal.title, Math.round(n)); }} /> : `${p?.done ?? 0} of ${p?.goal ?? 0} milestones done`}
          </span>
          <Link href={a.href} className="goal-link">{a.page} →</Link>
        </>
      ) : (
        <form className="goal-form" onSubmit={(e) => { e.preventDefault(); if (title.trim()) void home.saveGoal(area, title.trim(), a.ask && Number(target) > 0 ? Math.round(Number(target)) : null); }}>
          <label className="field-row">Your {year} goal<input className="field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={area === 'money' ? 'Save for a new laptop' : area === 'career' ? 'Learn data engineering' : area === 'projects' ? 'Finish two projects' : 'Grow the channel'} /></label>
          {a.ask && <label className="field-row">{a.ask}<input className="field m" inputMode="numeric" value={target} onChange={(e) => setTarget(e.target.value)} /></label>}
          <button className="btn p" type="submit">Set goal</button>
        </form>
      )}
    </section>
  );
}

export const GOAL_VIEWS = {
  goalMoney: ({ home }: { home: Home }) => <Goal home={home} area="money" />,
  goalCareer: ({ home }: { home: Home }) => <Goal home={home} area="career" />,
  goalProjects: ({ home }: { home: Home }) => <Goal home={home} area="projects" />,
  goalContent: ({ home }: { home: Home }) => <Goal home={home} area="content" />,
};

export const GOAL_NAMES: Record<string, string> = { goalMoney: AREAS.money.plain, goalCareer: AREAS.career.plain, goalProjects: AREAS.projects.plain, goalContent: AREAS.content.plain };
