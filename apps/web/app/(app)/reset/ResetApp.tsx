'use client';
import { useEffect, useRef, useState } from 'react';
import { Brain, CalendarDays, Check, ChevronDown, HeartPulse, History, ListChecks, Sprout, Target } from 'lucide-react';
import {
  addDays, finishedByProject, formatDuration, formatMoney, habitWeek, isOpen, occursOn, parseQuickAdd, resetWeeks, routineDueIn, taskLookBack, weekDates,
  type CalendarEvent, type InboxItem, type Transaction, type IsoDate, type Routine, type Metric, type MoodCheckin, type Project, type Task, type Workout, type WeeklyReset,
} from '@lifeos/shared';
import { showDate } from '@/lib/dates';
import { useAppSettings } from '@/lib/app-settings';
import { reviewName } from '@/lib/nav';
import { api } from '@/lib/client-api';
import { saver } from '@/lib/save';
import { projectFor } from '@/lib/tasks';
import { removeLater } from '@/lib/undo';

import { INBOX_EVENT } from '@/components/TopBar';
import { Skeleton } from '@/components/Skeleton';
import { WeekCompare } from '@/components/WeekCompare';
import type { HabitsData } from '../habits/HabitsApp';
import { PageWidgets } from '../PageWidgets';
import { CustomizeLink } from '../layouts';
import { useToday } from '@/lib/today';
import { usePhone } from '@/lib/phone';
import { Burst } from '@/components/Burst';
import { CardHead } from '@/components/CardHead';
import { reduced } from '@/lib/motion';
import { ModKey } from '@/components/ModKey';
import { Toast } from '@/components/Toast';

const short = (d: IsoDate, opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }) => showDate(d, opts);
const range = (monday: IsoDate) => `${showDate(monday)} – ${showDate(addDays(monday, 6))}`;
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
  const [loaded, setPlan] = useState<WeeklyReset | null>(null);
  const [planProblem, setPlanProblem] = useState('');
  const [sending, setSending] = useState(false);
  const [prios, setPrios] = useState(['', '', '']);
  const [notice, setNotice] = useState('');
  const [events, setEvents] = useState<CalendarEvent[]>([]);

  const [spending, setSpending] = useState<Transaction[] | null>(null);
  const [health, setHealth] = useState<{ workouts: Workout[]; moods: MoodCheckin[]; metrics: Metric[] } | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [burst, setBurst] = useState(false);
  const phone = usePhone();
  const [whole, setWhole] = useState(false);
  const brief = phone && !whole;
  const saving = useRef<Promise<unknown>>(Promise.resolve());

  const weeks = today ? resetWeeks(today) : null;
  const plan = loaded?.weekStart === weeks?.plan ? loaded : null; // saving is off until it is here, or it would replace what is saved
  const loadPlan = (week: IsoDate) => api<WeeklyReset>(`/resets/${week}`).then((r) => {
    setPlan(r);
    setPrios([0, 1, 2].map((i) => r.priorities[i] ?? ''));
    setPlanProblem('');
  }, (e) => setPlanProblem(e.message));
  useEffect(() => {
    if (!weeks) return;
    const missing = () => setNotice('Part of this page could not be loaded. Reload the page to try again.');
    void loadPlan(weeks.plan);
    api<{ events: CalendarEvent[] }>(`/calendar/events?from=${weeks.plan}&to=${addDays(weeks.plan, 6)}`).then((r) => setEvents(r.events), missing);
    api<NonNullable<typeof health>>(`/health-data?today=${today}`).then(setHealth, missing);
    api<{ projects: Project[] }>('/projects').then((r) => setProjects(r.projects), missing);
    api<{ transactions: Transaction[] }>(`/money?today=${addDays(weeks.lookBack, 6)}`).then((r) => setSpending(r.transactions), missing);
  }, [weeks?.plan]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const add = (e: Event) => setInbox((items) => [...items, (e as CustomEvent<InboxItem>).detail]);
    window.addEventListener(INBOX_EVENT, add);
    return () => window.removeEventListener(INBOX_EVENT, add);
  }, []);

  if (!today || !weeks) return <Skeleton />;

  const run = saver(setNotice);

  const look = taskLookBack(tasks, weeks.lookBack);
  const wins = finishedByProject(projects, tasks, weeks.lookBack, addDays(weeks.lookBack, 6));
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
      () => api(`/tasks/${t.id}`, { method: 'DELETE' }), t.id);
  };
  const undo = (d: Decision) => run(async () => {
    const row = await api<Task>(`/tasks/${d.id}`, { method: 'PATCH', body: { dueDate: d.was } });
    setTasks((ts) => ts.map((x) => (x.id === d.id ? row : x)));
    setDecided((ds) => ds.filter((x) => x !== d));
  });

  const lines = dump.split('\n').map((l) => l.trim()).filter(Boolean);
  // Each thought leaves the box once it is saved, so trying again after a failure sends only the rest.
  const sendDump = async () => {
    setSending(true);
    await run(async () => {
      for (const [n, text] of lines.entries()) {
        const item = await api<InboxItem>('/inbox', { method: 'POST', body: { id: crypto.randomUUID(), text } });
        setInbox((i) => [...i, item]);
        setDump(lines.slice(n + 1).join('\n'));
      }
    });
    setSending(false);
  };
  const dropItem = (item: InboxItem) => removeLater(`“${item.text}”`,
    () => { setInbox((i) => i.filter((x) => x.id !== item.id)); setMade((m) => ({ ...m, gone: m.gone + 1 })); },
    () => { setInbox((i) => [...i.filter((x) => x.id !== item.id), item]); setMade((m) => ({ ...m, gone: m.gone - 1 })); },
    () => api(`/inbox/${item.id}`, { method: 'DELETE' }));
  const toTask = (item: InboxItem) => run(async () => {
    const p = parseQuickAdd(item.text, today);
    // The thought's own id, so trying again can't make a second task.
    const body = { id: item.id, title: p.title || item.text, dueDate: p.dueDate ?? null, dueTime: p.dueTime ?? null, priority: p.priority ?? 'normal', repeatEvery: p.repeat?.every ?? null, repeatUnit: p.repeat?.unit ?? null };
    // Gone from the list at once, so a second tap can't make a second task.
    setInbox((i) => i.filter((x) => x.id !== item.id));
    try {
      const project = p.project ? await projectFor(p.project, (await api<{ projects: Project[] }>('/projects')).projects) : null;
      const task = await api<Task>('/tasks', { method: 'POST', body: { ...body, projectId: project?.id ?? null } });
      setTasks((ts) => [...ts.filter((t) => t.id !== task.id), task]);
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
    const row = await (r.lastDoneOn === today
      ? api<Routine>(`/routines/${r.id}/undo-done`, { method: 'POST', body: { day: today, movedTo: null } })
      : api<Routine>(`/routines/${r.id}/done`, { method: 'POST', body: { today } }));
    setRoutines((rs) => rs.map((x) => (x.id === r.id ? row : x)));
  });

  // One save after the other, so leaving a priority and pressing Finish can't land in the wrong order.
  const savePlan = (finished: boolean) => (saving.current = saving.current.catch(() => undefined).then(() => api<WeeklyReset>(`/resets/${weeks.plan}`, { method: 'PUT', body: { priorities: prios, finished } }).then((r) => { setPlan(r); return r; }))) as Promise<WeeklyReset>;
  const keepPrios = () => { if (prios.filter(Boolean).join('\n') !== (plan?.priorities ?? []).join('\n')) void run(async () => { await savePlan(!!plan?.finishedAt); }); };
  const finish = () => run(async () => {
    const r = await savePlan(!plan?.finishedAt);
    setBurst(!!r.finishedAt && !reduced());
    setNotice(r.finishedAt ? `${name} done. Your priorities are on Home.` : `${name} reopened`);
  });

  const habits = (habitsData?.habits ?? []).filter((h) => !h.archivedAt);
  const rest = new Set(habitsData?.restDays ?? []);
  const habitScore = habits.map((h) => habitWeek(h, new Map((habitsData?.days ?? []).filter((d) => d.habitId === h.id).map((d) => [d.date, d.value])), rest, weeks.lookBack));
  const total = (key: 'done' | 'need') => habitScore.reduce((sum, w) => sum + w[key], 0);
  const steps: [string, boolean][] = [
    ['Look back', look.notDone.length === 0],
    ['Clear your head', !inbox.length && !lines.length],
    ['Plan the week', !!plan?.finishedAt],
  ];
  const sunday = addDays(weeks.plan, 6);
  const lastWeek = (d: IsoDate) => d >= weeks.lookBack && d <= addDays(weeks.lookBack, 6);
  const spent = (spending ?? []).filter((t) => t.amountCents > 0 && lastWeek(t.date));
  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const metric = (kind: Metric['kind']) => mean((health?.metrics ?? []).filter((m) => m.kind === kind && lastWeek(m.date)).map((m) => m.value));
  const [sleep, walked, energy] = [metric('sleep_minutes'), metric('steps'), mean((health?.moods ?? []).filter((m) => lastWeek(m.date)).map((m) => m.energy))];
  const moved = new Set((health?.workouts ?? []).filter((w) => lastWeek(w.date)).map((w) => w.date)).size;

  const parts = {
    back: (
      <section className="card" aria-labelledby="h-look">
        <CardHead id="h-look" icon={History} color="blue" title="1. Look back" note={range(weeks.lookBack)} />
        {phone && (
          <button className="look-short" aria-expanded={whole} onClick={() => setWhole(!whole)}>
            <span><b>{look.done}/{look.planned}</b> tasks</span><span><b>{total('done')}/{total('need')}</b> habits</span><span><b>{moved}</b> {moved === 1 ? 'day' : 'days'} moved</span>
            <ChevronDown size={18} aria-hidden />
          </button>
        )}
        {!brief && <div className="look">
          <div>
            <h3><ListChecks size={15} aria-hidden style={{ color: 'var(--blue-text)' }} /> Tasks</h3>
            <div className="look-num"><b>{look.done} of {look.planned}</b><span className="sub">planned tasks done{look.planned ? `, ${look.notDone.length} to decide` : ''}</span></div>
            {look.planned > 0 && <div className="segs" aria-hidden>{Array.from({ length: look.planned }, (_, i) => <i key={i} data-on={i < look.done || undefined} />)}</div>}
            {wins.length > 0 && <dl className="look-facts look-wins" aria-label="Finished in each project">{wins.map(({ project: p, done }) => <div key={p.id}><dt><i className="dot" style={{ background: `var(--${p.color})` }} /> {p.name}</dt><dd>{done} <span className="sub">finished</span></dd></div>)}</dl>}
          </div>
          <div>
            <h3><Sprout size={15} aria-hidden style={{ color: 'var(--green-text)' }} /> Habits</h3>
            {habits.length ? (
              <table className="habit-week">
                <thead><tr><th scope="col"><span className="sr-only">Habit</span></th>{WD.map((w, i) => <th key={i} scope="col" className="m sub">{w}</th>)}<th scope="col"><span className="sr-only">Score</span></th></tr></thead>
                <tbody>
                  {habits.map((h, n) => {
                    const w = habitScore[n]!;
                    return (
                      <tr key={h.id}>
                        <th scope="row">{h.name}</th>
                        {w.cells.map((c, i) => <td key={i} aria-label={`${weekDates(weeks.lookBack)[i]} ${c}`}><i data-c={c} style={{ '--c': `var(--${h.color})`, '--i': i } as React.CSSProperties} /></td>)}
                        <td className="m">{w.done}/{w.need}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : <span className="sub">No habits yet.</span>}
          </div>
          <div>
            <h3><HeartPulse size={15} aria-hidden style={{ color: 'var(--red-text)' }} /> Money and body</h3>
            <dl className="look-facts">
              <div><dt>Spent</dt><dd>{spent.length ? `${formatMoney(spent.reduce((s, t) => s + t.amountCents, 0))}` : '–'} <span className="sub">{spent.length > 0 && `${spent.length} ${spent.length === 1 ? 'payment' : 'payments'}`}</span></dd></div>
              <div><dt>Sleep</dt><dd>{sleep == null ? '–' : formatDuration(Math.round(sleep))} <span className="sub">{sleep != null && 'a night'}</span></dd></div>
              <div><dt>Steps</dt><dd>{walked == null ? '–' : Math.round(walked).toLocaleString()} <span className="sub">{walked != null && 'a day'}</span></dd></div>
              <div><dt>Energy</dt><dd>{energy == null ? '–' : energy.toFixed(1)} <span className="sub">{energy != null && 'of 5'}</span></dd></div>
              <div><dt>Moved</dt><dd>{moved || '–'} <span className="sub">{moved > 0 && (moved === 1 ? 'day' : 'days')}</span></dd></div>
            </dl>
          </div>
        </div>}
        {(look.notDone.length > 0 || decided.length > 0) && <div>
        <h3>Not done <span className="sub">decide each one</span></h3>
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
        </div>}
      </section>
    ),
    compare: !brief && (
      <section className="card" aria-labelledby="h-compare">
        <CardHead id="h-compare" icon={History} color="teal" title="Against the week before" />
        <WeekCompare from={weeks.lookBack} to={addDays(weeks.lookBack, 6)} before="the week before" />
      </section>
    ),
    head: (
      <section className="card" aria-labelledby="h-clear">
        <CardHead id="h-clear" icon={Brain} color="mauve" title="2. Clear your head" />
        <div className="reset-cols">
          <div className="field-row">
            <label htmlFor="dump"><b>Empty your head</b> <span className="sub">one thing per line</span></label>
            <textarea id="dump" className="field" rows={6} readOnly={sending} value={dump} onChange={(e) => setDump(e.target.value)} placeholder={'Buy birthday card for Sam\nReply to Jo about the playtest'} />
            <button className="btn" disabled={!lines.length || sending} onClick={() => void sendDump()}>{lines.length ? `Send ${lines.length} to the inbox` : 'Send to the inbox'}</button>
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
            {!inbox.length && <span className="sub">Inbox clear.{made.tasks ? ` ${made.tasks} new task${made.tasks > 1 ? 's' : ''} added to Tasks.` : ''}{made.gone ? ` ${made.gone} let go.` : ''} Catch new thoughts with <ModKey k="J" />.</span>}
          </div>
        </div>
      </section>
    ),
    chores: (
      <section className="card" aria-labelledby="h-chores">
        <CardHead id="h-chores" icon={ListChecks} color="teal" title={`Your ${app.plain ? 'weekly' : 'reset'} chores`} note={chores.length > 0 && `${choresDone} of ${chores.length}`} />
        <div className="field-row">
            {chores.length > 0 && <div className="segs" aria-hidden>{chores.map((c, i) => <i key={c.id} data-on={i < choresDone || undefined} />)}</div>}
            {chores.map((r) => {
              const on = r.lastDoneOn === today;
              return (
                <div key={r.id} className="w-row">
                  <button className="tick" aria-label={`${on ? 'Done today' : 'Done'}: ${r.name}`} aria-pressed={on}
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
      </section>
    ),
    plan: (
      <section className="card" aria-labelledby="h-plan">
        <CardHead id="h-plan" icon={Target} color="peach" title="3. Plan the week" note={range(weeks.plan)} />
        <div className="field-row">
            <b>Top priorities <span className="sub">three is plenty</span></b>
            {prios.map((v, i) => (
              <label key={i} className="prio">
                <span className="m sub">{i + 1}</span>
                <span className="sr-only">Priority {i + 1}</span>
                <input className="field" disabled={!plan} value={v} placeholder="Add a priority" onChange={(e) => setPrios(prios.map((x, j) => (j === i ? e.target.value : x)))} onBlur={keepPrios} maxLength={200} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
              </label>
            ))}
            {planProblem && !plan
              ? <span className="err" role="alert">{planProblem} <button className="btn sm" onClick={() => void loadPlan(weeks.plan)}>Try again</button></span>
              : <span className="sub" style={{ fontSize: 12.5 }}>These show on Home all week.</span>}
          </div>
        <div><button className="btn p finish" disabled={!plan} onClick={() => void finish()}>{burst && <Burst color="var(--green)" />}{app.plain ? (plan?.finishedAt ? 'Review done · reopen' : 'Finish the review') : plan?.finishedAt ? 'Reset done · reopen' : 'Finish the reset'}</button></div>
      </section>
    ),
    glance: (
      <section className="card" aria-labelledby="h-glance">
        <CardHead id="h-glance" icon={CalendarDays} color="blue" title="Week at a glance" />
            <div className="glance">
              {weekDates(weeks.plan).map((d) => {
                const n = tasks.filter((t) => isOpen(t) && t.dueDate === d).length;
                const ev = events.filter((e) => occursOn(e, d)).length;
                const label = [ev && `${ev} event${ev > 1 ? 's' : ''}`, n && `${n} task${n > 1 ? 's' : ''}`].filter(Boolean).join(' · ') || '–';
                return <div key={d} data-today={d === today || undefined}><span className="sub">{short(d, { weekday: 'short' })}</span><b>{Number(d.slice(8))}</b><span className="glance-dots" aria-hidden>{Array.from({ length: Math.min(ev + n, 8) }, (_, i) => <i key={i} data-event={i < ev || undefined} />)}</span><span className="sub">{label}</span></div>;
              })}
            </div>
      </section>
    ),
  };

  return (
    <div className="page reset">
      <div className="sheets">
      <PageWidgets page="reset" title={reviewName(app)} parts={parts} head={(
      <header className="page-top">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h1>{reviewName(app)}</h1><span className="chip">next {app.plain ? 'review' : 'reset'} {short(sunday)}</span>
          </div>
          <div className="sub" style={{ marginTop: 6 }}>Look back at last week, clear your head, then plan the week. About 15 minutes.</div>
        </div>
        <ol className="reset-steps" aria-label="Reset steps">
          {steps.map(([label, ok], i) => <li key={label} data-ok={ok || undefined}><span className="m">{ok ? '✓' : i + 1}</span>{label}{ok && <span className="sr-only"> (done)</span>}</li>)}
        </ol>
        <CustomizeLink />
      </header>
      )} />
      </div>
      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}
