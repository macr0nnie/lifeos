'use client';
import { useRef, useState } from 'react';
import Link from 'next/link';
import { Check, Plus, Trash2, X } from 'lucide-react';
import {
  addDays, addMonths, PROJECT_COLORS, daysBetween, isOpen, parseQuickAdd,
  type IsoDate, type Milestone, type Project, type ProjectLink, type ProjectNote, type StoredFile, type Task, type TaskStatus,
} from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { startDrag } from '@/lib/drag';
import { InlineTitle } from '@/components/InlineTitle';
import { record, removeLater } from '@/lib/undo';
import { Board, FilesAndNotes, Links, Preview, removeFile } from './ProjectTabs';
import { useOpen } from '@/lib/open';
import { useToday } from '@/lib/today';
import { Toast } from '@/components/Toast';
import { TabPill } from '@/components/TabPill';

export interface ProjectsData { projects: Project[]; milestones: Milestone[]; links: ProjectLink[]; notes: ProjectNote[]; files: StoredFile[]; tasks: Task[] }
export interface Ctx {
  data: ProjectsData;
  project: Project;
  today: IsoDate;
  patch: (p: Partial<ProjectsData> | ((d: ProjectsData) => Partial<ProjectsData>)) => void;
  run: (r: () => Promise<void>) => Promise<void>;
  select: (f: StoredFile | null) => void;
}

const STATUSES: { id: TaskStatus; label: string }[] = [{ id: 'todo', label: 'To do' }, { id: 'doing', label: 'Doing' }, { id: 'waiting', label: 'Waiting' }, { id: 'done', label: 'Done' }];
type Tab = 'plan' | 'files' | 'links' | 'board';
const fmt = (d: IsoDate, o: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, o);

export function ProjectsApp({ initial }: { initial: ProjectsData }) {
  const today = useToday();
  const [data, setData] = useState(initial);
  const [current, setCurrent] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('plan');
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState('blue');
  const [file, setFile] = useState<StoredFile | null>(null);
  const [msId, setMsId] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [notice, setNotice] = useState('');

  useOpen(!!today, (id) => { setFile(null); setMsId(null); setTab('plan'); setCurrent(id); });

  if (!today) return null;
  const patch: Ctx['patch'] = (p) => setData((d) => ({ ...d, ...(typeof p === 'function' ? p(d) : p) }));
  async function run(request: () => Promise<void>) {
    try {
      await request();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'That did not save');
    }
  }
  const active = data.projects.filter((p) => !p.archivedAt);
  const project = data.projects.find((p) => p.id === current) ?? null;
  const milestone = data.milestones.find((m) => m.id === msId) ?? null;
  const select = (f: StoredFile | null) => { setMsId(null); setFile(f); };
  const openMilestone = (m: Milestone) => { setFile(null); setCurrent(m.projectId); setTab('plan'); setMsId(m.id); };
  type MilestoneBody = Partial<{ name: string; dueDate: string | null; done: boolean }>;
  const saveMilestone = (id: string, body: MilestoneBody) => run(async () => {
    const row = await api<Milestone>(`/milestones/${id}`, { method: 'PATCH', body });
    patch((d) => ({ milestones: d.milestones.map((x) => (x.id === id ? row : x)) }));
  });
  const updateMilestone = (m: Milestone, body: MilestoneBody) => {
    const was: Required<MilestoneBody> = { name: m.name, dueDate: m.dueDate, done: !!m.doneAt };
    const before = Object.fromEntries(Object.keys(body).map((k) => [k, was[k as keyof MilestoneBody]]));
    record(`Edit milestone ${m.name}`, () => saveMilestone(m.id, before), () => saveMilestone(m.id, body));
    return saveMilestone(m.id, body);
  };
  const removeMilestone = (m: Milestone) => {
    const linked = data.tasks.filter((t) => t.milestoneId === m.id).map((t) => t.id);
    setMsId(null);
    removeLater(`milestone ${m.name}`,
      () => patch((d) => ({ milestones: d.milestones.filter((x) => x.id !== m.id), tasks: d.tasks.map((t) => (t.milestoneId === m.id ? { ...t, milestoneId: null } : t)) })),
      () => patch((d) => ({ milestones: [...d.milestones.filter((x) => x.id !== m.id), m], tasks: d.tasks.map((t) => (linked.includes(t.id) ? { ...t, milestoneId: m.id } : t)) })),
      () => api(`/milestones/${m.id}`, { method: 'DELETE' }));
  };

  const create = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    void run(async () => {
      const row = await api<Project>('/projects', { method: 'POST', body: { id: crypto.randomUUID(), name: newName.trim(), color: newColor } });
      patch({ projects: [...data.projects.filter((p) => p.id !== row.id), { ...row, kind: null, goal: null, archivedAt: null }] });
      setCurrent(row.id);
      setTab('plan');
      setCreating(false);
      setNewName('');
    });
  };

  return (
    <div className="split">
      <div className="split-main projects">
        <div className="pills" role="tablist" aria-label="Projects"><TabPill />
          <button role="tab" className="pill" aria-selected={!project} onClick={() => { setCurrent(null); select(null); }}>All projects</button>
          {active.map((p) => (
            <button key={p.id} role="tab" className="pill" aria-selected={current === p.id} style={current === p.id ? { borderColor: `var(--${p.color})`, background: `color-mix(in srgb, var(--${p.color}) 16%, transparent)` } : undefined} onClick={() => { setCurrent(p.id); select(null); }}>
              <i className="dot" style={{ background: `var(--${p.color})` }} />{p.name}<span className="m">{data.tasks.filter((t) => t.projectId === p.id && isOpen(t)).length}</span>
            </button>
          ))}
          <button className="pill" onClick={() => setCreating(true)}><Plus size={14} /> New project</button>
        </div>
        {creating && (
          <form className="card" onSubmit={create} aria-label="New project">
            <label className="field-row">Project name<input className="field" autoFocus value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Name the project, e.g. Kitchen redo" /></label>
            <ColorPicker value={newColor} onChange={setNewColor} />
            <span className="sub" style={{ fontSize: 12 }}>Only the name is needed. Add milestones and files after.</span>
            <div style={{ display: 'flex', gap: 8 }}><button type="submit" className="btn p">Create</button><button type="button" className="btn g" onClick={() => setCreating(false)}>Cancel</button></div>
          </form>
        )}

        {!project && <AllProjects data={data} today={today} open={(id) => { setCurrent(id); setTab('plan'); }} openMilestone={openMilestone} showArchived={showArchived} setShowArchived={setShowArchived} unarchive={(id) => void run(async () => { const row = await api<Project>(`/projects/${id}`, { method: 'PATCH', body: { archived: false } }); patch({ projects: data.projects.map((p) => (p.id === id ? row : p)) }); })} />}
        {project && (
          <>
            <ProjectHead project={project} data={data} today={today} patch={patch} run={run} archive={() => void run(async () => { const row = await api<Project>(`/projects/${project.id}`, { method: 'PATCH', body: { archived: true } }); patch({ projects: data.projects.map((p) => (p.id === project.id ? row : p)) }); setCurrent(null); setMsId(null); })} />
            <div role="tablist" aria-label="Project sections" className="pills"><TabPill />
              {([['plan', 'Plan'], ['files', 'Files & notes'], ['links', 'Links'], ['board', 'Vision board']] as [Tab, string][]).map(([id, label]) => (
                <button key={id} role="tab" className="pill" aria-selected={tab === id} onClick={() => setTab(id)}>{label}</button>
              ))}
            </div>
            {tab === 'plan' && <Plan data={data} project={project} today={today} patch={patch} run={run} select={select} setNotice={setNotice} openMilestone={openMilestone} updateMilestone={updateMilestone} removeMilestone={removeMilestone} />}
            {tab === 'files' && <FilesAndNotes data={data} project={project} today={today} patch={patch} run={run} select={select} />}
            {tab === 'links' && <Links data={data} project={project} today={today} patch={patch} run={run} select={select} />}
            {tab === 'board' && <Board data={data} project={project} today={today} patch={patch} run={run} select={select} />}
          </>
        )}
      </div>
      <aside className="panel" data-open={!!(milestone || file) || undefined} aria-label="Project panel">
        <div className="inner">
          {milestone ? <MilestonePanel key={milestone.id} milestone={milestone} data={data} today={today} update={updateMilestone} remove={removeMilestone} close={() => setMsId(null)} />
            : file ? <Preview file={file} close={() => setFile(null)} remove={() => { setFile(null); removeFile(file, patch); }} />
            : project ? <Glance data={data} project={project} /> : <ComingUp data={data} today={today} />}
          <span className="sub" style={{ fontSize: 12 }}>Files stay in LifeOS storage on your server. Nothing is sent to other services.</span>
        </div>
      </aside>
      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}

function AllProjects({ data, today, open, openMilestone, showArchived, setShowArchived, unarchive }: { data: ProjectsData; today: IsoDate; open: (id: string) => void; openMilestone: (m: Milestone) => void; showArchived: boolean; setShowArchived: (b: boolean) => void; unarchive: (id: string) => void }) {
  const active = data.projects.filter((p) => !p.archivedAt);
  const archived = data.projects.filter((p) => p.archivedAt);
  const start = `${addMonths(today, -1).slice(0, 7)}-01`;
  const end = addMonths(start, 6);
  const span = daysBetween(start, end);
  const months = Array.from({ length: 6 }, (_, i) => addMonths(start, i));
  const pos = (d: IsoDate) => `${Math.min(100, Math.max(0, (daysBetween(start, d) / span) * 100))}%`;
  return (
    <>
      <h1>All projects</h1>
      <section className="card roadmap" aria-label="Roadmap across projects">
        <div className="rm-months">{months.map((m) => <span key={m} className="m sub">{fmt(m, { month: 'short' })}</span>)}</div>
        {active.map((p) => {
          const ms = data.milestones.filter((m) => m.projectId === p.id && m.dueDate);
          return (
            <div key={p.id} className="rm-lane">
              <button className="plain rm-name" onClick={() => open(p.id)}><i className="dot" style={{ background: `var(--${p.color})` }} />{p.name}</button>
              <div className="rm-track">
                {ms.map((m) => (
                  <button key={m.id} className="rm-ms" data-done={m.doneAt ? true : undefined} style={{ left: pos(m.dueDate!), borderColor: `var(--${p.color})`, background: m.doneAt ? `var(--${p.color})` : 'var(--base)' }}
                    aria-label={`Milestone ${m.name}, ${fmt(m.dueDate!)}`} title={`${m.name} · ${fmt(m.dueDate!)}`} onClick={() => openMilestone(m)}>
                    <span className="rm-label" aria-hidden>{m.name}</span>
                  </button>
                ))}
                <i className="rm-today" style={{ left: pos(today) }} />
              </div>
            </div>
          );
        })}
        {!active.length && <span className="sub">No projects yet. Make one with New project.</span>}
        <span className="sub" style={{ fontSize: 12 }}>Filled dots are done; the line is today. Milestones without a date stay off the timeline.</span>
      </section>
      {archived.length > 0 && (
        <div>
          <button className="btn g sm" onClick={() => setShowArchived(!showArchived)}>{showArchived ? 'Hide' : 'Show'} {archived.length} archived</button>
          {showArchived && archived.map((p) => <div key={p.id} className="w-row"><span className="w-title">{p.name}</span><button className="btn g sm" onClick={() => unarchive(p.id)}>Unarchive</button></div>)}
        </div>
      )}
    </>
  );
}

function ComingUp({ data, today }: { data: ProjectsData; today: IsoDate }) {
  const next = data.milestones.filter((m) => !m.doneAt && m.dueDate && m.dueDate >= today).sort((a, b) => a.dueDate!.localeCompare(b.dueDate!)).slice(0, 5);
  return (
    <>
      <span className="lab">Coming up</span>
      {next.map((m) => <div key={m.id} style={{ display: 'flex', flexDirection: 'column' }}><b style={{ fontWeight: 500 }}>{m.name}</b><span className="sub" style={{ fontSize: 12 }}>{data.projects.find((p) => p.id === m.projectId)?.name} · {fmt(m.dueDate!)} · in {daysBetween(today, m.dueDate!)} days</span></div>)}
      {!next.length && <span className="sub">No dated milestones ahead.</span>}
    </>
  );
}

function Glance({ data, project }: { data: ProjectsData; project: Project }) {
  const tasks = data.tasks.filter((t) => t.projectId === project.id);
  const ms = data.milestones.filter((m) => m.projectId === project.id);
  const recent = tasks.filter((t) => t.completedAt).sort((a, b) => b.completedAt!.localeCompare(a.completedAt!)).slice(0, 3);
  const stats = [[tasks.filter(isOpen).length, 'open tasks'], [tasks.length - tasks.filter(isOpen).length, 'done (30 days)'], [`${ms.filter((m) => m.doneAt).length}/${ms.length}`, 'milestones'], [data.files.filter((f) => f.entityId === project.id).length, 'files and images']];
  return (
    <>
      <span className="lab">At a glance</span>
      <dl className="glance-stats">{stats.map(([v, k]) => <div key={k}><dd className="m">{v}</dd><dt className="sub">{k}</dt></div>)}</dl>
      <span className="lab">Recently done</span>
      {recent.map((t) => <div key={t.id} className="w-row"><Check size={14} aria-hidden /><span className="w-title">{t.title}</span></div>)}
      {!recent.length && <span className="sub">Nothing finished yet.</span>}
    </>
  );
}

function ProjectHead({ project, data, today, patch, run, archive }: { project: Project; data: ProjectsData; today: IsoDate; patch: Ctx['patch']; run: Ctx['run']; archive: () => void }) {
  const [editing, setEditing] = useState(false);
  const rename = (name: string) => run(async () => {
    const row = await api<Project>(`/projects/${project.id}`, { method: 'PATCH', body: { name } });
    patch((d) => ({ projects: d.projects.map((p) => (p.id === project.id ? row : p)) }));
  });
  const [color, setColor] = useState(project.color);
  const next = data.milestones.filter((m) => m.projectId === project.id && !m.doneAt).sort((a, b) => (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9'))[0];
  const save = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    void run(async () => {
      const row = await api<Project>(`/projects/${project.id}`, { method: 'PATCH', body: { name: String(f.get('name')), color, kind: String(f.get('kind')) || null, goal: String(f.get('goal')) || null } });
      patch({ projects: data.projects.map((p) => (p.id === project.id ? row : p)) });
      setEditing(false);
    });
  };
  if (editing) {
    return (
      <form className="card" onSubmit={save} aria-label="Edit project">
        <label className="field-row">Name<input className="field" name="name" required defaultValue={project.name} /></label>
        <ColorPicker value={color} onChange={setColor} />
        <label className="field-row">Kind<input className="field" name="kind" defaultValue={project.kind ?? ''} placeholder="game dev, home, course…" /></label>
        <label className="field-row">Goal<textarea className="field" name="goal" defaultValue={project.goal ?? ''} placeholder="What finished looks like" /></label>
        <div style={{ display: 'flex', gap: 8 }}><button className="btn p" type="submit">Save</button><button className="btn g" type="button" onClick={() => setEditing(false)}>Cancel</button><span style={{ flex: 1 }} /><button className="btn g" type="button" onClick={archive}>Archive project</button></div>
      </form>
    );
  }
  return (
    <div className="proj-head" style={{ borderColor: `var(--${project.color})` }}>
      <div style={{ flex: 1, minWidth: 220 }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}><h1><InlineTitle value={project.name} label="Rename project" onSave={(name) => void rename(name)} /></h1>{project.kind && <span className="chip">{project.kind}</span>}</div>
        {project.goal && <p className="sub" style={{ margin: '8px 0 0', maxWidth: 640 }}>{project.goal}</p>}
        {next && <p style={{ margin: '8px 0 0' }}><b>Next:</b> {next.name}{next.dueDate && <span className="sub"> · {fmt(next.dueDate, { weekday: 'short', day: 'numeric', month: 'short' })}{next.dueDate >= today ? ` · ${daysBetween(today, next.dueDate)} days` : ' · overdue'}</span>}</p>}
      </div>
      <button className="btn g sm" onClick={() => { setColor(project.color); setEditing(true); }}>Edit</button>
    </div>
  );
}

function Plan({ data, project, today, patch, run, setNotice, openMilestone, updateMilestone, removeMilestone }: Ctx & {
  setNotice: (s: string) => void; openMilestone: (m: Milestone) => void;
  updateMilestone: (m: Milestone, body: { done: boolean }) => Promise<void>; removeMilestone: (m: Milestone) => void;
}) {
  const [msName, setMsName] = useState('');
  const [msDate, setMsDate] = useState('');
  const [draft, setDraft] = useState('');
  const ms = data.milestones.filter((m) => m.projectId === project.id).sort((a, b) => (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9'));
  const tasks = data.tasks.filter((t) => t.projectId === project.id);
  const nextMs = ms.find((m) => !m.doneAt);
  const [msForTask, setMsForTask] = useState<string>('');
  const replaceTask = (row: Task) => patch((d) => ({ tasks: d.tasks.map((t) => (t.id === row.id ? row : t)) }));

  // `from` is passed in, not read from data, so an undo later still knows where the card is.
  const spawned = useRef<Task | null>(null);
  const setStatus = (t: Task, from: TaskStatus, to: TaskStatus) => run(async () => {
    if (to === 'done') {
      const res = await api<{ task: Task; xp: number; next: Task | null }>(`/tasks/${t.id}/complete`, { method: 'POST', body: { today } });
      spawned.current = res.next;
      patch((d) => ({ tasks: [...d.tasks.map((x) => (x.id === t.id ? res.task : x)), ...(res.next ? [res.next] : [])] }));
      if (res.xp) setNotice(`Done: ${t.title} · +${res.xp} XP`);
      return;
    }
    if (from === 'done') {
      replaceTask(await api<Task>(`/tasks/${t.id}/reopen`, { method: 'POST' }));
      const copy = spawned.current;
      if (copy) {
        await api(`/tasks/${copy.id}`, { method: 'DELETE' });
        patch((d) => ({ tasks: d.tasks.filter((x) => x.id !== copy.id) }));
      }
      spawned.current = null;
    }
    if (to !== 'todo' || from !== 'done') replaceTask(await api<Task>(`/tasks/${t.id}`, { method: 'PATCH', body: { status: to } }));
  });
  const move = (id: string, status: TaskStatus) => {
    const t = data.tasks.find((x) => x.id === id)!;
    if (t.status === status) return;
    record(`Move ${t.title}`, () => setStatus(t, status, t.status), () => setStatus(t, t.status, status));
    return setStatus(t, t.status, status);
  };
  const addTask = (e: React.FormEvent) => {
    e.preventDefault();
    const p = parseQuickAdd(draft, today);
    if (!p.title) return;
    void run(async () => {
      const row = await api<Task>('/tasks', { method: 'POST', body: { id: crypto.randomUUID(), title: p.title, dueDate: p.dueDate ?? null, dueTime: p.dueTime ?? null, priority: p.priority ?? 'normal', projectId: project.id, milestoneId: (msForTask || nextMs?.id) ?? null } });
      patch({ tasks: [...data.tasks, row] });
      setDraft('');
    });
  };

  return (
    <>
      <section className="card" aria-label="Milestones">
        <span className="lab">Milestones</span>
        {ms.map((m) => {
          const mt = tasks.filter((t) => t.milestoneId === m.id);
          const done = mt.filter((t) => !isOpen(t)).length;
          const state = m.doneAt ? 'done' : m === nextMs ? 'now' : 'later';
          return (
            <div key={m.id} className="ms-row" data-state={state}>
              <button className="tick" aria-label={`${m.doneAt ? 'Reopen' : 'Done'}: ${m.name}`} aria-pressed={!!m.doneAt} style={{ borderColor: `var(--${project.color})`, background: m.doneAt ? `var(--${project.color})` : 'transparent' }}
                onClick={() => void updateMilestone(m, { done: !m.doneAt })}>
                {m.doneAt && <Check size={13} strokeWidth={3} />}
              </button>
              <span className="w-title"><button className="plain" onClick={() => openMilestone(m)}><b>{m.name}</b></button> <span className="chip">{state}</span><br /><span className="sub" style={{ fontSize: 12 }}>{m.dueDate ? `${m.doneAt ? '' : 'due '}${fmt(m.dueDate)}` : 'no date'} · {mt.length ? `${done} of ${mt.length} tasks` : 'no tasks linked'}</span></span>
              {mt.length > 0 && <span className="ms-bar" aria-hidden><i style={{ width: `${(done / mt.length) * 100}%`, background: `var(--${project.color})` }} /></span>}
              <button className="btn g i" aria-label={`Delete milestone ${m.name}`} onClick={() => removeMilestone(m)}><Trash2 size={14} /></button>
            </div>
          );
        })}
        {!ms.length && <span className="sub">No milestones yet. Add one when there is a date worth aiming at.</span>}
        <form className="w-row" onSubmit={(e) => {
          e.preventDefault();
          if (!msName.trim()) return;
          void run(async () => {
            const row = await api<Milestone>('/milestones', { method: 'POST', body: { id: crypto.randomUUID(), projectId: project.id, name: msName.trim(), dueDate: msDate || null } });
            patch({ milestones: [...data.milestones, row] });
            setMsName(''); setMsDate('');
          });
        }}>
          <label style={{ flex: 1 }}><span className="sr-only">Milestone name</span><input className="field" style={{ width: '100%' }} value={msName} onChange={(e) => setMsName(e.target.value)} placeholder="New milestone, e.g. Vertical slice" /></label>
          <label><span className="sr-only">Milestone date</span><input className="field" type="date" value={msDate} min={addDays(today, -365)} onChange={(e) => setMsDate(e.target.value)} /></label>
          <button className="btn" type="submit"><Plus size={14} /> Add milestone</button>
        </form>
      </section>

      <section className="card" aria-label="Project tasks">
        <div className="w-row"><span className="lab" style={{ flex: 1 }}>Tasks · drag a card to another column</span><Link href="/tasks" className="sub" style={{ fontSize: 12.5 }}>Open in Tasks →</Link></div>
        <div className="p-board">
          {STATUSES.map((s) => {
            const cards = tasks.filter((t) => t.status === s.id);
            return (
              <div key={s.id} className="p-col" aria-label={s.label} role="group" data-status={s.id}>
                <b>{s.label} <span className="m sub">{cards.length}</span></b>
                {cards.slice(0, 12).map((t) => (
                  <div key={t.id} className="p-card" onPointerDown={(e) => startDrag(e, { zone: '.p-col', onDrop: (col) => { const to = col?.dataset.status as TaskStatus | undefined; if (to) void move(t.id, to); } })}>
                    <Link href={`/tasks?task=${t.id}`} className="p-title">{t.title}</Link>
                    {(t.dueDate || t.milestoneId) && <span className="sub" style={{ fontSize: 11.5 }}>{[t.dueDate && fmt(t.dueDate), ms.find((m) => m.id === t.milestoneId)?.name].filter(Boolean).join(' · ')}</span>}
                    <label><span className="sr-only">Move {t.title}</span><select className="p-status" value={t.status} onChange={(e) => void move(t.id, e.target.value as TaskStatus)}>{STATUSES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
                  </div>
                ))}
                {cards.length > 12 && <span className="sub" style={{ fontSize: 12 }}>+{cards.length - 12} more in Tasks</span>}
              </div>
            );
          })}
        </div>
        <form className="w-row" onSubmit={addTask}>
          <label style={{ flex: 1 }}><span className="sr-only">Add a task to this project</span><input className="field" style={{ width: '100%' }} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={`Add a task to ${project.name} · try “pause menu fri !high”`} /></label>
          {ms.some((m) => !m.doneAt) && (
            <label><span className="sr-only">Milestone for the new task</span>
              <select className="field" value={msForTask} onChange={(e) => setMsForTask(e.target.value)}>
                <option value="">{nextMs ? `Milestone: ${nextMs.name}` : 'No milestone'}</option>
                {ms.filter((m) => !m.doneAt && m !== nextMs).map((m) => <option key={m.id} value={m.id}>Milestone: {m.name}</option>)}
              </select>
            </label>
          )}
          <button className="btn" type="submit">Add</button>
        </form>
      </section>
    </>
  );
}

function MilestonePanel({ milestone: m, data, today, update, remove, close }: {
  milestone: Milestone; data: ProjectsData; today: IsoDate;
  update: (m: Milestone, body: { name?: string; dueDate?: string | null; done?: boolean }) => Promise<void>; remove: (m: Milestone) => void; close: () => void;
}) {
  const linked = data.tasks.filter((t) => t.milestoneId === m.id);
  const save = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    void update(m, { name: String(f.get('name')), dueDate: String(f.get('dueDate')) || null });
  };
  return (
    <form onSubmit={save} aria-label="Milestone" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="w-row"><span className="lab" style={{ flex: 1 }}>Milestone · {data.projects.find((p) => p.id === m.projectId)?.name}</span><button type="button" className="btn g i" aria-label="Close" onClick={close}><X size={16} /></button></div>
      <label className="field-row">Name<input className="field" name="name" required maxLength={120} defaultValue={m.name} autoFocus /></label>
      <label className="field-row">Due date<input className="field" type="date" name="dueDate" defaultValue={m.dueDate ?? ''} min={addDays(today, -365)} /></label>
      <span className="sub" style={{ fontSize: 12 }}>{m.doneAt ? `Done ${new Date(m.doneAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}` : m.dueDate ? (m.dueDate >= today ? `In ${daysBetween(today, m.dueDate)} days` : 'Overdue') : 'No date: it stays off the timeline'}</span>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="submit" className="btn p">Save</button>
        <button type="button" className="btn" onClick={() => void update(m, { done: !m.doneAt })}>{m.doneAt ? 'Reopen' : 'Mark done'}</button>
        <button type="button" className="btn g" onClick={() => remove(m)}><Trash2 size={14} /> Delete</button>
      </div>
      <span className="lab">Linked tasks · {linked.filter((t) => !isOpen(t)).length} of {linked.length} done</span>
      {linked.map((t) => <div key={t.id} className="w-row">{!isOpen(t) && <Check size={14} aria-hidden />}<Link href={`/tasks?task=${t.id}`} className="w-title">{t.title}</Link></div>)}
      {!linked.length && <span className="sub">No tasks linked. Pick this milestone when adding a task.</span>}
    </form>
  );
}


const cap = (c: string) => c[0]!.toUpperCase() + c.slice(1);
function ColorPicker({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div className="field-row">
      <span>Colour · <b>{cap(value)}</b></span>
      <div role="group" aria-label="Colour" className="swatches">
        {PROJECT_COLORS.map((c) => <button key={c} type="button" className="swatch" aria-label={cap(c)} title={cap(c)} aria-pressed={value === c} style={{ background: `var(--${c})` }} onClick={() => onChange(c)} />)}
      </div>
    </div>
  );
}
