'use client';
import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import {
  addDays, formatMoney, habitWeek, isOpen, occursOn, parseQuickAdd, resetWeeks, routineDueIn, taskLookBack, weekDates,
  type CalendarEvent, type InboxItem, type Transaction, type IsoDate, type Routine, type Project, type Task, type WeeklyReset,
} from '@lifeos/shared';
import { useAppSettings } from '@/lib/app-settings';
import { reviewName } from '@/lib/nav';
import { api } from '@/lib/client-api';
import { projectFor } from '@/lib/tasks';
import { removeLater } from '@/lib/undo';

import { INBOX_EVENT } from '@/components/TopBar';
import type { HabitsData } from '../habits/HabitsApp';
import { useToday } from '@/lib/today';
import { Toast } from '@/components/Toast';

const short = (d: IsoDate, opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric' }) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, opts);
const range = (monday: IsoDate) => `${short(monday, { day: 'numeric', month: 'short' })} – ${short(addDays(monday, 6), { day: 'numeric', month: 'short' })}`;
const WD = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

interface Props { initialTasks: Task[]; habitsData: HabitsData | null; initialRoutines: Routine[]; initialInbox: InboxItem[] }
type Decision = { title: string; was: IsoDate; to: IsoDate | 'gone'; id: string };

export function ResetApp({ initialTasks, habitsData, initialRoutines, initialInbox }: Props) {
  const today = useToday();
  const { app } = useAppSettings();
  const name = app.plain ? 'Review' : 'Reset';
  const [tasks, setTasks] = useState(initialTasks);
  const [routines, setRoutines] = useState(initialRoutines);
  const [inbox, setInbox] = useState(initialInbox);
  const [decided, setDecided] = useState<Decision[]>([]);
  const [picking, setPicking] = useState<string | null>(null);
  const [dump, setDump] = useState('');
  const [made, setMade] = useState({ tasks: 0, gone: 0 });
  const [plan, setPlan] = useState<WeeklyReset | null>(null);
  const [prios, setPrios] = useState(['', '', '']);
  const [notice, setNotice] = useState('');
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [spending, setSpending] = useState<Transaction[] | null>(null);

  const weeks = today ? resetWeeks(today) : null;
  useEffect(() => {
    if (!weeks) return;
    api<WeeklyReset>(`/resets/${weeks.plan}`).then((r) => {
      setPlan(r);
      setPrios([0, 1, 2].map((i) => r.priorities[i] ?? ''));
    }, () => undefined);
    api<{ events: CalendarEvent[] }>(`/calendar/events?from=${weeks.plan}&to=${addDays(weeks.plan, 6)}`).then((r) => setEvents(r.events), () => undefined);
    api<{ transactions: Transaction[] }>(`/money?today=${addDays(weeks.lookBack, 6)}`).then((r) => setSpending(r.transactions), () => undefined);
  }, [weeks?.plan]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const add = (e: Event) => setInbox((items) => [...items, (e as CustomEvent<InboxItem>).detail]);
    window.addEventListener(INBOX_EVENT, add);
    return () => window.removeEventListener(INBOX_EVENT, add);
  }, []);

  if (!today || !weeks) return null;

  async function run(request: () => Promise<void>) {
    try {
      await request();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'That did not save');
    }
  }

  const look = taskLookBack(tasks, weeks.lookBack);
  const nextDays = Array.from({ length: 5 }, (_, i) => addDays(today, i + 1));
  const pickDay = (t: Task, day: IsoDate) => run(async () => {
    const row = await api<Task>(`/tasks/${t.id}`, { method: 'PATCH', body: { dueDate: day } });
    setTasks((ts) => ts.map((x) => (x.id === t.id ? row : x)));
    setDecided((d) => [...d, { id: t.id, title: t.title, was: t.dueDate!, to: day }]);
    setPicking(null);
  });
  const letGo = (t: Task) => {
    const decision: Decision = { id: t.id, title: t.title, was: t.dueDate!, to: 'gone' };
    removeLater(t.title, () => { setTasks((ts) => ts.filter((x) => x.id !== t.id)); setDecided((d) => [...d, decision]); },
      () => { setTasks((ts) => [...ts.filter((x) => x.id !== t.id), t]); setDecided((d) => d.filter((x) => x !== decision)); },
      () => api(`/tasks/${t.id}`, { method: 'DELETE' }));
  };
  const undo = (d: Decision) => run(async () => {
    const row = await api<Task>(`/tasks/${d.id}`, { method: 'PATCH', body: { dueDate: d.was } });
    setTasks((ts) => ts.map((x) => (x.id === d.id ? row : x)));
    setDecided((ds) => ds.filter((x) => x !== d));
  });

  const lines = dump.split('\n').map((l) => l.trim()).filter(Boolean);
  const sendDump = () => run(async () => {
    const items: InboxItem[] = [];
    for (const text of lines) items.push(await api<InboxItem>('/inbox', { method: 'POST', body: { id: crypto.randomUUID(), text } }));
    setInbox((i) => [...i, ...items]);
    setDump('');
  });
  const dropItem = (item: InboxItem) => removeLater(`“${item.text}”`,
    () => { setInbox((i) => i.filter((x) => x.id !== item.id)); setMade((m) => ({ ...m, gone: m.gone + 1 })); },
    () => { setInbox((i) => [...i.filter((x) => x.id !== item.id), item]); setMade((m) => ({ ...m, gone: m.gone - 1 })); },
    () => api(`/inbox/${item.id}`, { method: 'DELETE' }));
  const toTask = (item: InboxItem) => run(async () => {
    const p = parseQuickAdd(item.text, today);
    const body = { id: crypto.randomUUID(), title: p.title || item.text, dueDate: p.dueDate ?? null, dueTime: p.dueTime ?? null, priority: p.priority ?? 'normal', repeatEvery: p.repeat?.every ?? null, repeatUnit: p.repeat?.unit ?? null };
    // Gone from the list at once, so a second tap can't make a second task.
    setInbox((i) => i.filter((x) => x.id !== item.id));
    try {
      const project = p.project ? await projectFor(p.project, (await api<{ projects: Project[] }>('/projects')).projects) : null;
      const task = await api<Task>('/tasks', { method: 'POST', body: { ...body, projectId: project?.id ?? null } });
      setTasks((ts) => [...ts, task]);
      await api(`/inbox/${item.id}`, { method: 'DELETE' });
    } catch (e) {
      setInbox((i) => [...i, item]);
      throw e;
    }
    setMade((m) => ({ ...m, tasks: m.tasks + 1 }));
  });

  const planEnd = addDays(weeks.plan, 6);
  const chores = routines.filter((r) => routineDueIn(r, planEnd) <= 0 || r.lastDoneOn === today);
  const choresDone = chores.filter((r) => r.lastDoneOn === today).length;
  const tickChore = (r: Routine) => run(async () => {
    const row = await api<Routine>(`/routines/${r.id}/done`, { method: 'POST', body: { today } });
    setRoutines((rs) => rs.map((x) => (x.id === r.id ? row : x)));
  });

  const finish = () => run(async () => {
    const r = await api<WeeklyReset>(`/resets/${weeks.plan}`, { method: 'PUT', body: { priorities: prios, finished: !plan?.finishedAt } });
    setPlan(r);
    setNotice(r.finishedAt ? `${name} done. Your priorities are on Home.` : `${name} reopened`);
  });

  const habits = (habitsData?.habits ?? []).filter((h) => !h.archivedAt);
  const rest = new Set(habitsData?.restDays ?? []);
  const steps: [string, boolean][] = [
    ['Look back', look.notDone.length === 0],
    ['Clear your head', !inbox.length && !lines.length],
    ['Plan the week', !!plan?.finishedAt],
  ];
  const sunday = addDays(weeks.plan, 6);

  return (
    <div className="page reset">
      <div className="reset-head">
        <div style={{ flex: 1, minWidth: 260 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h1>{reviewName(app)}</h1><span className="chip">next {app.plain ? 'review' : 'reset'} {short(sunday, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
          </div>
          <div className="sub" style={{ marginTop: 6 }}>Look back at last week, clear your head, then plan the week. About 15 minutes.</div>
        </div>
        <ol className="reset-steps" aria-label="Reset steps">
          {steps.map(([label, ok], i) => <li key={label} data-ok={ok || undefined}><span className="m">{ok ? '✓' : i + 1}</span>{label}{ok && <span className="sr-only"> (done)</span>}</li>)}
        </ol>
      </div>

      <section className="card" aria-labelledby="h-look">
        <span className="lab" id="h-look">1 · Look back · {range(weeks.lookBack)}</span>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
          <b style={{ fontSize: 18 }}>{look.done} of {look.planned}</b><span className="sub">planned tasks done{look.planned ? ` · ${look.notDone.length} to decide` : ''}</span>
        </div>
        {look.planned > 0 && <div className="segs" aria-hidden>{Array.from({ length: look.planned }, (_, i) => <i key={i} data-on={i < look.done || undefined} />)}</div>}
        {(look.notDone.length > 0 || decided.length > 0) && <span className="lab">Not done · decide each one</span>}
        {look.notDone.map((t) => (
          <div key={t.id} className="w-row">
            <span className="w-title">{t.title}</span>
            <span className="meta">planned for {short(t.dueDate!)}</span>
            {picking === t.id ? (
              <div role="group" aria-label={`Pick a day for ${t.title}`} className="pills">
                {nextDays.map((d) => <button key={d} className="pill" onClick={() => void pickDay(t, d)}>{short(d)}</button>)}
              </div>
            ) : (
              <>
                <button className="btn g sm" onClick={() => void letGo(t)}>Let go</button>
                <button className="btn sm" onClick={() => setPicking(t.id)}>Pick a day</button>
              </>
            )}
          </div>
        ))}
        {decided.map((d) => (
          <div key={d.id} className="w-row" style={{ color: 'var(--muted)' }}>
            <span className="w-title" style={{ textDecoration: d.to === 'gone' ? 'line-through' : undefined }}>{d.title}</span>
            <span className="meta">{d.to === 'gone' ? 'let go' : `moved to ${short(d.to)}`}</span>
            {d.to !== 'gone' && <button className="btn g sm" onClick={() => void undo(d)}>Undo</button>}
          </div>
        ))}

        {spending && (() => {
          const week = spending.filter((t) => t.amountCents > 0 && t.date >= weeks.lookBack && t.date <= addDays(weeks.lookBack, 6));
          return week.length ? <span><b className="m">{formatMoney(week.reduce((s, t) => s + t.amountCents, 0))}</b> <span className="sub">spent over {week.length} transactions</span></span> : null;
        })()}
        <span className="lab" style={{ marginTop: 8 }}>Habits</span>
        {habits.length ? (
          <table className="habit-week">
            <thead><tr><th scope="col"><span className="sr-only">Habit</span></th>{WD.map((w, i) => <th key={i} scope="col" className="m sub">{w}</th>)}<th scope="col"><span className="sr-only">Score</span></th></tr></thead>
            <tbody>
              {habits.map((h) => {
                const values = new Map((habitsData?.days ?? []).filter((d) => d.habitId === h.id).map((d) => [d.date, d.value]));
                const w = habitWeek(h, values, rest, weeks.lookBack);
                return (
                  <tr key={h.id}>
                    <th scope="row">{h.name}</th>
                    {w.cells.map((c, i) => <td key={i} aria-label={`${weekDates(weeks.lookBack)[i]} ${c}`}><i data-c={c} style={c === 'done' ? { background: `var(--${h.color})`, borderColor: `var(--${h.color})` } : undefined} /></td>)}
                    <td className="m">{w.done}/{w.need}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : <span className="sub">No habits yet.</span>}
      </section>

      <section className="card" aria-labelledby="h-clear">
        <span className="lab" id="h-clear">2 · Clear your head</span>
        <div className="reset-cols">
          <div className="field-row">
            <label htmlFor="dump"><b>Empty your head</b> <span className="sub">one thing per line</span></label>
            <textarea id="dump" className="field" rows={6} value={dump} onChange={(e) => setDump(e.target.value)} placeholder={'Buy birthday card for Sam\nReply to Jo about the playtest'} />
            <button className="btn" disabled={!lines.length} onClick={() => void sendDump()}>{lines.length ? `Send ${lines.length} to the inbox` : 'Send to the inbox'}</button>
          </div>
          <div className="field-row">
            <b>Clear your inbox <span className="sub">{inbox.length ? `${inbox.length} to sort` : ''}</span></b>
            {inbox.map((item) => (
              <div key={item.id} className="w-row">
                <span className="w-title">{item.text}</span>
                <button className="btn g sm" onClick={() => void dropItem(item)}>Let go</button>
                <button className="btn sm" onClick={() => void toTask(item)}>Task</button>
              </div>
            ))}
            {!inbox.length && <span className="sub">Inbox clear.{made.tasks ? ` ${made.tasks} new task${made.tasks > 1 ? 's' : ''} added to Tasks.` : ''}{made.gone ? ` ${made.gone} let go.` : ''} Catch new thoughts with ⌘J.</span>}
          </div>
          <div className="field-row">
            <b>Your {app.plain ? 'weekly' : 'reset'} chores <span className="sub">{chores.length ? `${choresDone} of ${chores.length}` : ''}</span></b>
            {chores.map((r) => {
              const on = r.lastDoneOn === today;
              return (
                <div key={r.id} className="w-row">
                  <button className="tick" aria-label={`${on ? 'Done today' : 'Done'}: ${r.name}`} aria-pressed={on} disabled={on}
                    style={{ borderColor: 'var(--teal)', background: on ? 'var(--teal)' : 'transparent' }} onClick={() => void tickChore(r)}>
                    {on && <Check size={13} strokeWidth={3} />}
                  </button>
                  <span className="w-title" style={on ? { color: 'var(--muted)', textDecoration: 'line-through' } : undefined}>{r.name}</span>
                  <span className="meta">routine</span>
                </div>
              );
            })}
            {!chores.length && <span className="sub">No routines due this week. Add them in Tasks → Routines.</span>}
          </div>
        </div>
      </section>

      <section className="card" aria-labelledby="h-plan">
        <span className="lab" id="h-plan">3 · Plan the week · {range(weeks.plan)}</span>
        <div className="reset-cols">
          <div className="field-row">
            <b>Top priorities <span className="sub">three is plenty</span></b>
            {prios.map((v, i) => (
              <label key={i} className="prio">
                <span className="m sub">{i + 1}</span>
                <span className="sr-only">Priority {i + 1}</span>
                <input className="field" value={v} placeholder="Add a priority" onChange={(e) => setPrios(prios.map((x, j) => (j === i ? e.target.value : x)))} />
              </label>
            ))}
            <span className="sub" style={{ fontSize: 12.5 }}>These show on Home all week.</span>
          </div>
          <div className="field-row">
            <b>Week at a glance</b>
            <div className="glance">
              {weekDates(weeks.plan).map((d) => {
                const n = tasks.filter((t) => isOpen(t) && t.dueDate === d).length;
                const ev = events.filter((e) => occursOn(e, d)).length;
                const label = [ev && `${ev} event${ev > 1 ? 's' : ''}`, n && `${n} task${n > 1 ? 's' : ''}`].filter(Boolean).join(' · ') || '–';
                return <div key={d} data-today={d === today || undefined}><span className="m">{short(d)}</span><span className="sub">{label}</span><i style={{ width: `${Math.min(100, (n + ev) * 20)}%` }} /></div>;
              })}
            </div>
          </div>
        </div>
        <button className="btn p" style={{ alignSelf: 'flex-start' }} onClick={() => void finish()}>{app.plain ? (plan?.finishedAt ? 'Review done · reopen' : 'Finish the review') : plan?.finishedAt ? 'Reset done · reopen' : 'Finish the reset'}</button>
      </section>
      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}
