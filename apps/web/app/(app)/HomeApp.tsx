'use client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { Check, Repeat, SquareCheck } from 'lucide-react';
import {
  greeting, habitTarget, isDone, isScheduled, localToday, priorities, streak, type Habit, type IsoDate, type Project, type Task,
} from '@lifeos/shared';
import { api } from '@/lib/client-api';
import type { HabitsData } from './habits/HabitsApp';
import { scheduleLabel } from './habits/Tiles';
import { doneOn } from './tasks/views';

const noSubscribe = () => () => {};
const SHOWN = 6;

interface Props { initialTasks: Task[]; projects: Project[]; habitsData: HabitsData | null }

export function HomeApp({ initialTasks, projects, habitsData }: Props) {
  const today = useSyncExternalStore(noSubscribe, () => localToday(), () => null);
  const [tasks, setTasks] = useState(initialTasks);
  const [days, setDays] = useState(habitsData?.days ?? []);
  const [xp, setXp] = useState<number | null>(null);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const midnight = new Date();
    midnight.setHours(0, 0, 0, 0);
    api<{ total: number }>(`/xp?since=${encodeURIComponent(midnight.toISOString())}`).then((r) => setXp(r.total), () => setXp(null));
  }, []);

  if (!today) return null;

  const habits = (habitsData?.habits ?? []).filter((h) => !h.archivedAt && isScheduled(h, today));
  const rest = new Set(habitsData?.restDays ?? []);
  const value = (h: Habit) => days.find((d) => d.habitId === h.id && d.date === today)?.value ?? 0;
  const next = priorities(tasks, today);
  const doneToday = tasks.filter((t) => doneOn(t) === today).length;
  const habitsDone = habits.filter((h) => isDone(h, value(h))).length;
  const gained = (n: number) => n && setXp((x) => (x ?? 0) + n);

  async function run(request: () => Promise<void>) {
    try {
      await request();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'That did not save');
    }
  }

  const complete = (task: Task) => run(async () => {
    const res = await api<{ task: Task; xp: number; next: Task | null }>(`/tasks/${task.id}/complete`, { method: 'POST', body: { today } });
    setTasks((ts) => [...ts.map((t) => (t.id === task.id ? res.task : t)), ...(res.next ? [res.next] : [])]);
    gained(res.xp);
    setNotice(res.xp ? `Done: ${task.title} · +${res.xp} XP` : `Done: ${task.title}`);
  });

  const toggleHabit = (h: Habit) => run(async () => {
    const done = isDone(h, value(h));
    const v = done ? 0 : habitTarget(h);
    const stepsDone = h.kind === 'steps' ? h.steps!.map(() => !done) : null;
    const res = await api<{ xp: number }>(`/habits/${h.id}/days/${today}`, { method: 'PUT', body: { value: v, stepsDone, today } });
    setDays((ds) => [...ds.filter((d) => !(d.habitId === h.id && d.date === today)), { habitId: h.id, date: today, value: v, stepsDone }]);
    gained(res.xp);
    if (res.xp) setNotice(`${h.name} · +${res.xp} XP`);
  });

  const hour = new Date().getHours();
  const top = next.slice(0, 3);

  return (
    <div className="page home">
      <section className="hero" aria-labelledby="h-welcome">
        <div style={{ flex: 1, minWidth: 0 }}>
          <span className="sub">{greeting(hour)}</span>
          <h1 id="h-welcome">
            {top.length ? `${top.length === 1 ? 'One thing matters' : `${['', '', 'Two', 'Three'][top.length]} things matter`} today.` : 'Nothing due today.'}
          </h1>
          {top.length > 0 && (
            <ol className="top3">
              {top.map((t, i) => <li key={t.id}><span className="m sub">{String(i + 1).padStart(2, '0')}</span>{t.title}</li>)}
            </ol>
          )}
        </div>
        <dl className="stats-box">
          <div><dt>Tasks</dt><dd className="m">{doneToday}<span className="sub">/{doneToday + next.length}</span></dd></div>
          <div><dt>Habits</dt><dd className="m">{habitsDone}<span className="sub">/{habits.length}</span></dd></div>
          <div><dt>XP today</dt><dd className="m">{xp == null ? '–' : `+${xp}`}</dd></div>
        </dl>
      </section>

      <div className="widgets">
        <section className="card widget" aria-labelledby="h-next">
          <div className="w-head">
            <SquareCheck size={16} aria-hidden />
            <h2 id="h-next">Next up</h2>
            <span className="sub">{next.length ? `${next.length} open` : ''}</span>
            <Link href="/tasks">Tasks →</Link>
          </div>
          {next.slice(0, SHOWN).map((t) => {
            const late = t.dueDate! < today;
            const project = projects.find((p) => p.id === t.projectId);
            return (
              <div key={t.id} className="w-row">
                <button className="check" aria-label={`Complete ${t.title}`} data-p={t.priority} onClick={() => void complete(t)} />
                <span className="w-title">{t.title}</span>
                {project && <span className="sub" style={{ fontSize: 12 }}><i className="dot" style={{ display: 'inline-block', background: `var(--${project.color})`, marginRight: 6 }} />{project.name}</span>}
                <span className="meta" style={late ? { color: 'var(--peach)' } : undefined}>{late ? `from ${dayLabel(t.dueDate!)}` : (t.dueTime ?? 'today')}</span>
              </div>
            );
          })}
          {next.length > SHOWN && <Link href="/tasks" className="sub" style={{ fontSize: 12.5 }}>{next.length - SHOWN} more in Tasks</Link>}
          {!next.length && <div className="empty">Nothing due today. <Link href="/tasks">Add one?</Link></div>}
        </section>

        <section className="card widget" aria-labelledby="h-habits">
          <div className="w-head">
            <Repeat size={16} aria-hidden />
            <h2 id="h-habits">Habits</h2>
            <span className="sub">{habits.length ? `${habits.length - habitsDone} left today` : ''}</span>
            <Link href="/habits">Habits →</Link>
          </div>
          {habits.slice(0, SHOWN).map((h) => {
            const done = isDone(h, value(h));
            const s = streak(h, { values: new Map(days.filter((d) => d.habitId === h.id).map((d) => [d.date, d.value])), rest }, today);
            const color = `var(--${h.color})`;
            return (
              <div key={h.id} className="w-row">
                <button className="tick" aria-label={`${done ? 'Undo' : 'Done'}: ${h.name}`} aria-pressed={done} style={{ borderColor: color, background: done ? color : 'transparent' }}
                  onClick={() => void toggleHabit(h)}>
                  {done && <Check size={13} strokeWidth={3} />}
                </button>
                <span className="w-title" style={done ? { color: 'var(--muted)' } : undefined}>{h.name}</span>
                <span className="sub" style={{ fontSize: 12 }}>{h.kind === 'amount' ? `${value(h)} / ${h.target} ${h.unit}` : scheduleLabel(h)}</span>
                <span className="meta">{s.count} {s.unit === 'week' ? 'wk' : 'd'}</span>
              </div>
            );
          })}
          {habits.length > SHOWN && <Link href="/habits" className="sub" style={{ fontSize: 12.5 }}>{habits.length - SHOWN} more in Habits</Link>}
          {!habitsData && <div className="empty">Couldn&apos;t load habits. Reload to try again.</div>}
          {habitsData && !habits.length && <div className="empty">No habits for today. <Link href="/habits">Add one</Link></div>}
        </section>
      </div>
      <div role="status" aria-live="polite" className="toast">{notice}</div>
    </div>
  );
}

const dayLabel = (d: IsoDate) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
