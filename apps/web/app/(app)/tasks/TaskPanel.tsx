'use client';
import { useEffect, useRef, useState } from 'react';
import { Check, Trash2, X } from 'lucide-react';
import { PRIORITIES, REPEAT_UNITS, taskXp, whenChoices, type IsoDate, type Milestone, type Project, type RepeatUnit, type Task, type TaskStatus } from '@lifeos/shared';
import type { TaskActions } from './views';

const COLUMN_LABELS: [TaskStatus, string][] = [['todo', 'To do'], ['doing', 'Doing'], ['waiting', 'Waiting'], ['done', 'Done']];

interface Props {
  task: Task;
  projects: Project[];
  today: IsoDate;
  showColumn: boolean;
  actions: TaskActions;
  milestones?: Milestone[];
  savedAt: number;
  onClose: () => void;
  unfolded?: boolean; // every option in view, where there is room for it
}

/** Give it the task's id as `key`, so a different task gets fresh form fields. */
export function TaskPanel(props: Props) {
  return <aside className="panel" data-open aria-label="Task panel"><div className="inner"><Editor {...props} /></div></aside>;
}

export function Editor({ task, projects, today, showColumn, actions, savedAt, milestones = [], onClose, unfolded = false }: Props) {
  const [title, setTitle] = useState(task.title);
  const [notes, setNotes] = useState(task.notes ?? '');
  const [more, setMore] = useState(unfolded);
  const save = (patch: Parameters<TaskActions['update']>[1]) => actions.update(task.id, patch);
  // Title and notes save 600 ms after you stop typing, and at once when you leave the field.
  const typing = useRef<ReturnType<typeof setTimeout>>(undefined);
  const saveTitle = (v: string) => { clearTimeout(typing.current); if (v.trim() && v.trim() !== task.title) save({ title: v.trim() }); };
  const saveNotes = (v: string) => { clearTimeout(typing.current); if (v !== (task.notes ?? '')) save({ notes: v || null }); };
  const soon = (fn: () => void) => { clearTimeout(typing.current); typing.current = setTimeout(fn, 600); };
  useEffect(() => () => clearTimeout(typing.current), []);
  const [saved, setSaved] = useState(false);
  const seen = useRef(savedAt);
  useEffect(() => {
    if (savedAt === seen.current) return;
    seen.current = savedAt;
    setSaved(true);
    const h = setTimeout(() => setSaved(false), 1500);
    return () => clearTimeout(h);
  }, [savedAt]);
  const done = task.status === 'done';

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center' }}>
        <span className="lab" style={{ flex: 1 }}>Edit task</span>
        <span className={`saved${saved ? ' show' : ''}`} aria-hidden={!saved} style={{ marginRight: 8 }}><Check size={12} strokeWidth={3} /> Saved</span>
        <button className="btn g sm icon" aria-label="Close" onClick={onClose}><X size={16} /></button>
      </div>

      <label className="field-row">
        <span className="sr-only">Title</span>
        <input className="title-input" value={title} onChange={(e) => { const v = e.target.value; setTitle(v); soon(() => saveTitle(v)); }}
          onBlur={() => (title.trim() ? saveTitle(title) : setTitle(task.title))}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
      </label>

      {task.github && <a className="sub" style={{ fontSize: 12.5 }} href={`https://github.com/${task.github.repo}/issues/${task.github.number}`} target="_blank" rel="noreferrer noopener">Open #{task.github.number} on GitHub</a>}

      <Pills label="When" items={whenChoices(today).map((w) => ({ key: w.label, label: w.label, on: task.dueDate === w.date, pick: () => save({ dueDate: w.date }) }))}>
        <input type="date" className="field when-date" aria-label="Pick a date" value={task.dueDate ?? ''} onChange={(e) => save({ dueDate: e.target.value || null })} />
      </Pills>

      {showColumn && (
        <Pills label="Column" items={COLUMN_LABELS.map(([s, l]) => ({ key: s, label: l, on: task.status === s, pick: () => void actions.move(task.id, s) }))} />
      )}

      <Pills label="Project" items={projects.map((p) => ({
        key: p.id, label: p.name, color: `var(--${p.color})`, on: task.projectId === p.id, pick: () => save({ projectId: task.projectId === p.id ? null : p.id }),
      }))} empty="Write #name when you add a task to make a project." />

      {milestones.length > 0 && (
        <Pills label="Milestone" items={milestones.map((m) => ({ key: m.id, label: m.name, on: task.milestoneId === m.id, pick: () => save({ milestoneId: task.milestoneId === m.id ? null : m.id }) }))} />
      )}

      <label className="field-row">
        <span className="lab">Notes</span>
        <textarea className="field" value={notes} placeholder="Add a note…" onChange={(e) => { const v = e.target.value; setNotes(v); soon(() => saveNotes(v)); }}
          onBlur={() => saveNotes(notes)} />
      </label>

      {!unfolded && <button className="btn g sm" style={{ alignSelf: 'flex-start', paddingLeft: 0 }} aria-expanded={more} onClick={() => setMore(!more)}>
        {more ? '▾ Fewer options' : '▸ More options · priority, time, repeat, estimate'}
      </button>}
      {more && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <Pills label="Priority" items={PRIORITIES.map((p) => ({ key: p, label: p[0]!.toUpperCase() + p.slice(1), on: task.priority === p, pick: () => save({ priority: p }) }))} />
          <label className="field-row">
            <span className="lab">Time</span>
            <input type="time" className="field" value={task.dueTime ?? ''} onChange={(e) => save({ dueTime: e.target.value || null })} />
          </label>
          <div className="field-row">
            <span className="lab">Repeat</span>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <span className="sub">every</span>
              <input type="number" min={1} max={365} className="field" style={{ width: 70 }} aria-label="Repeat every"
                value={task.repeatEvery ?? ''} placeholder="–"
                onChange={(e) => {
                  const n = Number(e.target.value);
                  save(n >= 1 ? { repeatEvery: n, repeatUnit: task.repeatUnit ?? 'week' } : { repeatEvery: null, repeatUnit: null });
                }} />
              <span className="pills" role="group" aria-label="Repeat unit">
                {REPEAT_UNITS.map((u) => <button key={u} type="button" className="pill" style={{ height: 28 }} aria-pressed={task.repeatUnit === u} onClick={() => save(task.repeatUnit === u ? { repeatEvery: null, repeatUnit: null } : { repeatUnit: u, repeatEvery: task.repeatEvery ?? 1 })}>{u}{(task.repeatEvery ?? 1) > 1 ? 's' : ''}</button>)}
              </span>
            </div>
          </div>
          <label className="field-row">
            <span className="lab">Estimate (minutes)</span>
            <input type="number" min={1} max={1440} className="field" value={task.estimateMinutes ?? ''}
              onChange={(e) => { const n = Number(e.target.value); save({ estimateMinutes: n >= 1 && n <= 1440 ? n : null }); }} />
          </label>
        </div>
      )}

      <div style={{ display: 'flex', gap: 6 }}>
        <button className="btn p" style={{ flex: 1 }} onClick={() => void actions.toggle(task.id)}><Check size={16} /> {done ? 'Reopen' : 'Complete'}</button>
        <button className="btn icon" style={{ width: 36, color: 'var(--bad-text)' }} aria-label="Delete task" onClick={() => actions.remove(task.id)}><Trash2 size={16} /></button>
      </div>
      {!done && <span className="sub" style={{ fontSize: 11.5 }}>Completing gives {taskXp(task)} XP · changes save as you go</span>}
    </>
  );
}

interface PillItem { key: string; label: string; on: boolean; pick: () => void; color?: string }

function Pills({ label, items, empty, children }: { label: string; items: PillItem[]; empty?: string; children?: React.ReactNode }) {
  return (
    <div className="field-row" role="group" aria-label={label}>
      <span className="lab">{label}</span>
      <div className="pills">
        {items.map((i) => (
          <button key={i.key} className="pill" aria-pressed={i.on} onClick={i.pick} style={{ height: 28 }}>
            {i.color && <i className="dot" style={{ width: 7, height: 7, background: i.color }} />}{i.label}
          </button>
        ))}
        {children}
        {!items.length && empty && <span className="sub" style={{ fontSize: 12 }}>{empty}</span>}
      </div>
    </div>
  );
}
