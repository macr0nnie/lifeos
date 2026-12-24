'use client';
import { useEffect, useRef, useState } from 'react';
import { Check, Trash2, X } from 'lucide-react';
import { isOpen, PRIORITIES, REPEAT_UNITS, taskXp, whenChoices, type IsoDate, type Project, type RepeatUnit, type Task, type TaskStatus } from '@lifeos/shared';
import { doneOn, type Actions } from './views';

const COLUMN_LABELS: [TaskStatus, string][] = [['todo', 'To do'], ['doing', 'Doing'], ['waiting', 'Waiting'], ['done', 'Done']];

interface Props {
  task: Task | null;
  tasks: Task[];
  projects: Project[];
  today: IsoDate;
  showColumn: boolean;
  actions: Actions;
  savedAt: number;
  onClose: () => void;
}

export function TaskPanel(props: Props) {
  // Nothing open and nothing planned today: no empty column.
  if (!props.task && !props.tasks.some((t) => (isOpen(t) ? t.dueDate : doneOn(t)) === props.today)) return null;
  return (
    <aside className="panel" data-open={!!props.task || undefined} aria-label="Task panel">
      <div className="inner">
        {/* key: a different task gets fresh form fields */}
        {props.task ? <Editor key={props.task.id} {...props} task={props.task} /> : <DayPlan tasks={props.tasks} today={props.today} />}
      </div>
    </aside>
  );
}

function DayPlan({ tasks, today }: { tasks: Task[]; today: IsoDate }) {
  const todo = tasks.filter((t) => isOpen(t) && t.dueDate === today);
  const done = tasks.filter((t) => !isOpen(t) && doneOn(t) === today);
  const minutes = todo.reduce((sum, t) => sum + (t.estimateMinutes ?? 0), 0);
  const quick = todo.filter((t) => t.estimateMinutes && t.estimateMinutes <= 30).slice(0, 3);
  const total = todo.length + done.length;

  return (
    <>
      <span className="lab">Plan your day</span>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span style={{ fontSize: 26, fontWeight: 600, letterSpacing: '-.02em' }}>{done.length} of {total} done</span>
        <span className="sub" style={{ fontSize: 13 }}>
          {minutes ? `About ${Math.floor(minutes / 60)} h ${minutes % 60} m of estimated work left.` : 'Add an estimate under More options to see how much work is left.'}
        </span>
      </div>
      <div className="bar"><i style={{ width: `${total ? (done.length / total) * 100 : 0}%` }} /></div>
      {quick.length > 0 && (
        <div style={{ padding: '12px 14px', border: '1px solid var(--surface1)', borderRadius: 8, display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13 }}>
          <b>Quick wins, 30 minutes or less</b>
          {quick.map((t) => (
            <div key={t.id} style={{ display: 'flex', gap: 8 }}><span style={{ flex: 1 }}>{t.title}</span><span className="m sub" style={{ fontSize: 11.5 }}>{t.estimateMinutes} m</span></div>
          ))}
        </div>
      )}
      <span className="sub" style={{ fontSize: 12 }}>Click a task to edit it. Most tasks need nothing more than a title.</span>
    </>
  );
}

function Editor({ task, projects, today, showColumn, actions, savedAt, onClose }: Props & { task: Task }) {
  const [title, setTitle] = useState(task.title);
  const [notes, setNotes] = useState(task.notes ?? '');
  const [more, setMore] = useState(false);
  const save = (patch: Parameters<Actions['update']>[1]) => actions.update(task.id, patch);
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
          onBlur={() => saveTitle(title)}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
      </label>

      <Pills label="When" items={whenChoices(today).map((w) => ({ key: w.label, label: w.label, on: task.dueDate === w.date, pick: () => save({ dueDate: w.date }) }))} />

      {showColumn && (
        <Pills label="Column" items={COLUMN_LABELS.map(([s, l]) => ({ key: s, label: l, on: task.status === s, pick: () => void actions.move(task.id, s) }))} />
      )}

      <Pills label="Project" items={projects.map((p) => ({
        key: p.id, label: p.name, color: `var(--${p.color})`, on: task.projectId === p.id, pick: () => save({ projectId: task.projectId === p.id ? null : p.id }),
      }))} empty="Type #name in the box to make a project." />

      <label className="field-row">
        <span className="lab">Notes</span>
        <textarea className="field" value={notes} placeholder="Add a note…" onChange={(e) => { const v = e.target.value; setNotes(v); soon(() => saveNotes(v)); }}
          onBlur={() => saveNotes(notes)} />
      </label>

      <button className="btn g sm" style={{ alignSelf: 'flex-start', paddingLeft: 0 }} aria-expanded={more} onClick={() => setMore(!more)}>
        {more ? '▾ Fewer options' : '▸ More options · priority, time, repeat, estimate'}
      </button>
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
              <select className="field" aria-label="Repeat unit" value={task.repeatUnit ?? ''}
                onChange={(e) => save(e.target.value ? { repeatUnit: e.target.value as RepeatUnit, repeatEvery: task.repeatEvery ?? 1 } : { repeatEvery: null, repeatUnit: null })}>
                <option value="">does not repeat</option>
                {REPEAT_UNITS.map((u) => <option key={u} value={u}>{u}{(task.repeatEvery ?? 1) > 1 ? 's' : ''}</option>)}
              </select>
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
        <button className="btn icon" style={{ width: 36, color: 'var(--bad)' }} aria-label="Delete task" onClick={() => actions.remove(task.id)}><Trash2 size={16} /></button>
      </div>
      {!done && <span className="sub" style={{ fontSize: 11.5 }}>Completing gives {taskXp(task)} XP · changes save as you go</span>}
    </>
  );
}

interface PillItem { key: string; label: string; on: boolean; pick: () => void; color?: string }

function Pills({ label, items, empty }: { label: string; items: PillItem[]; empty?: string }) {
  return (
    <div className="field-row" role="group" aria-label={label}>
      <span className="lab">{label}</span>
      <div className="pills">
        {items.map((i) => (
          <button key={i.key} className="pill" aria-pressed={i.on} onClick={i.pick} style={{ height: 28 }}>
            {i.color && <i className="dot" style={{ width: 7, height: 7, background: i.color }} />}{i.label}
          </button>
        ))}
        {!items.length && empty && <span className="sub" style={{ fontSize: 12 }}>{empty}</span>}
      </div>
    </div>
  );
}
