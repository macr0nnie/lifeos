'use client';
import { useRef, useState } from 'react';
import Link from 'next/link';
import { Plus, SquareCheck, X } from 'lucide-react';
import { addDays, clock, isOpen, priorities, type IsoDate, type Task } from '@lifeos/shared';
import { CardHead } from '@/components/CardHead';
import { InlineTitle } from '@/components/InlineTitle';
import { Keys } from '@/components/Keys';
import { useProjectPicks } from '@/components/projectPicks';
import { sendDraft } from '@/lib/draft';
import { reduced, sparks } from '@/lib/motion';
import { NextTrip } from './Countdowns';
import type { Home } from './Widgets';

const WITH_LATER = 6; // free rows show what comes next
const dayLabel = (d: IsoDate) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
const wait = (ms: number) => new Promise((r) => setTimeout(r, reduced() ? 0 : ms));

export function Todo({ home }: { home: Home }) {
  const { today } = home;
  const open = priorities(home.tasks, today);
  // Finished tasks stay a moment, so you see the tick and the line through them before the row folds away.
  const [leaving, setLeaving] = useState<{ task: Task; gone: boolean }[]>([]);
  const SHOWN = Math.max(6, Math.min(8, home.habits.filter((h) => h.id !== home.prefs.waterHabitId).length)); // as tall as Habits beside it
  const isLeaving = (id: string) => leaving.find((l) => l.task.id === id);
  const rows = priorities([...home.tasks.filter((t) => !isLeaving(t.id)), ...leaving.map((l) => l.task)], today);
  const later = home.tasks.filter((t) => isOpen(t) && t.dueDate && t.dueDate > today).sort((a, b) => a.dueDate!.localeCompare(b.dueDate!));
  const shown = [...rows.slice(0, SHOWN), ...later.slice(0, Math.max(0, WITH_LATER - rows.length))];
  const [more, setMore] = useState(false);
  const visible = home.phone && !more ? shown.slice(0, 3) : shown;
  const [draft, setDraft] = useState('');
  const { inputProps, picks } = useProjectPicks(draft, setDraft, home.projects);
  const input = useRef<HTMLInputElement>(null);
  const on = (act: (t: Task) => void) => (item: HTMLElement | null) => { const t = [...open, ...later].find((x) => `task:${x.id}` === item?.dataset.item); if (t) act(t); };

  const finish = async (task: Task) => {
    if (isLeaving(task.id)) return;
    sparks(document.querySelector(`[data-item="task:${task.id}"] .todo-check`), 'var(--green)', 8);
    setLeaving((ls) => [...ls, { task, gone: false }]);
    await Promise.all([home.complete(task), wait(650)]);
    setLeaving((ls) => ls.map((l) => (l.task.id === task.id ? { ...l, gone: true } : l)));
    await wait(280);
    setLeaving((ls) => ls.filter((l) => l.task.id !== task.id));
  };
  const left = open.filter((t) => !isLeaving(t.id)).length;
  return (
    <section className="card widget" aria-labelledby="h-next">
      <Keys on={{
        n: () => input.current?.focus(),
        Escape: () => input.current?.blur(),
        x: on((t) => void finish(t)),
        s: on((t) => void home.editTask(t, { dueDate: addDays(today, 1) }, 'Move')),
        Delete: on(home.removeTask),
      }} />
      <CardHead id="h-next" icon={SquareCheck} color="green" title="To-do" note={`${left ? `${left} today` : 'all clear'}${later.length ? `, ${later.length} later` : ''}`}><Link href="/tasks">Tasks →</Link></CardHead>
      <form className="add-row" onSubmit={(e) => { e.preventDefault(); if (draft.trim()) void sendDraft(draft.trim(), setDraft, home.addTask); }}>
        <Plus size={15} aria-hidden />
        <label style={{ flex: 1, display: 'flex' }}><span className="sr-only">Add a task</span><input ref={input} {...inputProps} placeholder="Add a task" /></label>
      </form>
      {picks}
      {!rows.length && <div className="empty">Nothing due today.</div>}
      <div>
        {visible.map((t) => {
          const late = t.dueDate! < today;
          const project = home.projects.find((p) => p.id === t.projectId);
          const l = isLeaving(t.id);
          return (
            <div key={t.id} className="todo-fold" data-gone={l?.gone || undefined} data-later={t.dueDate! > today || undefined}><div>
              <div className="w-row todo-row" data-item={`task:${t.id}`} data-done={l ? true : undefined}>
                <button className="todo-check" aria-label={`Complete ${t.title}`} data-p={t.priority} style={{ '--c': `var(--${late ? 'peach' : project?.color ?? 'overlay1'})` } as React.CSSProperties} disabled={!!l} onClick={() => void finish(t)}>
                  <span><svg viewBox="0 0 20 20" aria-hidden><path d="M5.500 10.500l3 3 6-7" /></svg></span>
                </button>
                <span className="w-title">{home.phone ? <Link className="todo-open" href={`/tasks?open=${t.id}`}>{t.title}</Link> : <InlineTitle value={t.title} label={`Rename ${t.title}`} onSave={(title) => void home.editTask(t, { title })} />}{project && <span className="todo-project">{project.name}</span>}</span>
                {!home.phone && <button className="item-x" aria-label={`Delete ${t.title}`} title="Delete (Del)" onClick={() => home.removeTask(t)}><X size={13} /></button>}
                <Link className="meta" href={`/tasks?open=${t.id}`} aria-label={`Open ${t.title}`} style={late ? { color: 'var(--peach-text)' } : undefined}>{late ? dayLabel(t.dueDate!) : t.dueDate === addDays(today, 1) ? 'tomorrow' : t.dueDate! > today ? dayLabel(t.dueDate!) : t.dueTime ? clock(t.dueTime) : 'today'}</Link>
              </div>
            </div></div>
          );
        })}
      </div>
      {visible.length < shown.length && <button className="btn g todo-more" onClick={() => setMore(true)}>Show {shown.length - visible.length} more</button>}
      {visible === shown && rows.length > SHOWN && <Link href="/tasks" className="sub" style={{ fontSize: 12.5 }}>{rows.length - SHOWN} more in Tasks</Link>}
      {!home.phone && <NextTrip home={home} />}
    </section>
  );
}
