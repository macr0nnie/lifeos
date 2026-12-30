'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Check, ChevronLeft, FileText, Flag, GitBranch, Image as ImageIcon, Link2, Plus, Sheet, Trash2, X } from 'lucide-react';
import {
  addDays, addMonths, PROJECT_COLORS, daysBetween, isOpen, parseQuickAdd,
  type IsoDate, type Milestone, type Project, type ProjectLink, type ProjectNote, type ProjectTable, type StoredFile, type TableRow, type Task, type Tracking,
} from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { InlineTitle } from '@/components/InlineTitle';
import { sendDraft } from '@/lib/draft';
import { record, removeLater } from '@/lib/undo';
import { Board, FilesAndNotes, Links, Preview, removeFile, type ShownFile } from './ProjectTabs';
import { useOpen } from '@/lib/open';
import { useToday } from '@/lib/today';
import { Details } from '@/components/Details';
import { Toast, type Notice } from '@/components/Toast';
import { TabPill } from '@/components/TabPill';
import { useKept } from '@/lib/kept';
import { useBoards } from '../boards/useBoards';
import { GithubFeatures } from './GithubFeatures';
import { GithubLine, GithubSettings, useGithub } from './GithubIssues';
import { MiniCalendar } from './MiniCalendar';
import { hasHome, ProjectNotes } from './ProjectNotes';
import { ProjectPace } from './Pace';
import { Tables } from './Tables';
import { Editor } from '../tasks/TaskPanel';
import { useTaskActions } from '../tasks/useTaskActions';
import { BoardView, TaskLine } from '../tasks/views';

export interface ProjectsData { projects: Project[]; milestones: Milestone[]; links: ProjectLink[]; notes: ProjectNote[]; files: StoredFile[]; tables: ProjectTable[]; rows: TableRow[]; tasks: Task[] }
export interface Ctx {
  data: ProjectsData;
  project: Project;
  today: IsoDate;
  patch: (p: Partial<ProjectsData> | ((d: ProjectsData) => Partial<ProjectsData>)) => void;
  run: (r: () => Promise<void>) => Promise<void>;
  select: (f: ShownFile | null) => void;
  say: (text: string) => void;
}

type Full = 'files' | 'board' | null; // what takes the page's place
const fmt = (d: IsoDate, o: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, o);

export function ProjectsApp({ initial }: { initial: ProjectsData }) {
  const today = useToday();
  const [data, setData] = useState(initial);
  const [current, setCurrent] = useKept<string | null>('projects.current', null);
  const [full, setFull] = useKept<Full>('projects.full', null);
  const [round, setRound] = useState(0); // goes up to show a project's page from the start, with no note open
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState('blue');
  const [file, setFile] = useState<ShownFile | null>(null);
  const [msId, setMsId] = useState<string | null>(null);
  const [rowId, setRowId] = useKept<string | null>('projects.row', null);
  const [showArchived, setShowArchived] = useKept('projects.archived', false);
  const [notice, setNotice] = useState<Notice>('');
  const cards = useTaskActions(data.tasks, (change) => setData((d) => ({ ...d, tasks: change(d.tasks) })), today, setNotice);

  const show = (id: string | null, on: Full = null) => { setFile(null); setMsId(null); cards.setSelectedId(null); setRowId(null); setFull(on); setCurrent(id); setRound((r) => r + 1); };
  useOpen(!!today, (id) => show(id, new URLSearchParams(window.location.search).get('tab') === 'files' ? 'files' : null)); // back from choosing Google Sheets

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
  const select = (f: ShownFile | null) => { setMsId(null); cards.setSelectedId(null); setFile(f); };
  const openMilestone = (m: Milestone) => { select(null); setCurrent(m.projectId); setMsId(m.id); };
  const openRow = (r: TableRow) => { select(null); setCurrent(data.tables.find((t) => t.id === r.tableId)!.projectId); setRowId(r.id); };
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
      show(row.id);
      setCreating(false);
      setNewName('');
    });
  };

  return (
    <div className="split">
      <div className="split-main sheets projects">
        <div className="page-top project-tabs"><div className="pills" role="tablist" aria-label="Projects"><TabPill />
          <button role="tab" className="pill" aria-selected={!project} onClick={() => show(null)}>All projects</button>
          {active.map((p) => (
            <button key={p.id} role="tab" className="pill" aria-selected={current === p.id} onClick={() => show(p.id)}>
              <i className="dot" style={{ background: `var(--${p.color})` }} />{p.name}<span className="m">{data.tasks.filter((t) => t.projectId === p.id && isOpen(t)).length}</span>
            </button>
          ))}
          </div>
          <button className="btn" onClick={() => setCreating(true)}><Plus size={15} /> New project</button>
        </div>
        {creating && (
          <form className="card" onSubmit={create} aria-label="New project">
            <label className="field-row">Project name<input className="field" autoFocus value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Name the project, e.g. Kitchen redo" /></label>
            <ColorPicker value={newColor} onChange={setNewColor} />
            <span className="sub" style={{ fontSize: 12 }}>Only the name is needed. Tables, notes and milestones come after.</span>
            <div style={{ display: 'flex', gap: 8 }}><button type="submit" className="btn p">Create</button><button type="button" className="btn g" onClick={() => setCreating(false)}>Cancel</button></div>
          </form>
        )}

        {!project && <AllProjects data={data} today={today} openRow={openRow} open={(id) => show(id)} openMilestone={openMilestone} openTask={(t) => { select(null); setCurrent(t.projectId); cards.setSelectedId(t.id); }} showArchived={showArchived} setShowArchived={setShowArchived} unarchive={(id) => void run(async () => { const row = await api<Project>(`/projects/${id}`, { method: 'PATCH', body: { archived: false } }); patch({ projects: data.projects.map((p) => (p.id === id ? row : p)) }); })} />}
        {project && (
          <ProjectPage key={`${project.id}:${round}`} data={data} project={project} today={today} patch={patch} run={run} say={setNotice} select={select} cards={cards} full={full} setFull={setFull} rowId={rowId} setRowId={setRowId} openMilestone={openMilestone} openRow={openRow}
            archive={() => void run(async () => { const row = await api<Project>(`/projects/${project.id}`, { method: 'PATCH', body: { archived: true } }); patch({ projects: data.projects.map((p) => (p.id === project.id ? row : p)) }); show(null); })}>
            {(milestone || file) && (
              <Details key={milestone?.id ?? file?.id} label="Project details">
                {milestone ? <MilestonePanel key={milestone.id} milestone={milestone} data={data} today={today} update={updateMilestone} remove={removeMilestone} close={() => setMsId(null)} />
                  : file && <Preview file={file} close={() => setFile(null)} remove={() => { setFile(null); removeFile(file, patch); }} />}
              </Details>
            )}
          </ProjectPage>
        )}
      </div>
      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}

function AllProjects({ data, today, open, openMilestone, openTask, openRow, showArchived, setShowArchived, unarchive }: { data: ProjectsData; today: IsoDate; open: (id: string) => void; openMilestone: (m: Milestone) => void; openTask: (t: Task) => void; openRow: (r: TableRow) => void; showArchived: boolean; setShowArchived: (b: boolean) => void; unarchive: (id: string) => void }) {
  const active = data.projects.filter((p) => !p.archivedAt);
  const archived = data.projects.filter((p) => p.archivedAt);
  const start = `${addMonths(today, -1).slice(0, 7)}-01`;
  const end = addMonths(start, 6);
  const span = daysBetween(start, end);
  const months = Array.from({ length: 6 }, (_, i) => addMonths(start, i));
  const pos = (d: IsoDate) => `${Math.min(100, Math.max(0, (daysBetween(start, d) / span) * 100))}%`;
  return (
    <>
      <header className="page-top"><div>
        <h1>All projects</h1>
        <div className="sub">{active.length} {active.length === 1 ? 'project' : 'projects'}, {data.tasks.filter((t) => isOpen(t) && active.some((p) => p.id === t.projectId)).length} open tasks</div>
      </div></header>
      <div className="sheets">
      <section className="card roadmap" aria-label="Roadmap across projects">
        <div className="w-head"><h2>Milestones</h2><span className="sub">Filled dots are done; the line is today. Milestones without a date stay off.</span></div>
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
      </section>
      {active.length > 0 && <div className="sheet" data-cols="2">
      <ProjectPace projects={active} tasks={data.tasks} milestones={data.milestones} today={today} open={open} />
      <MiniCalendar tasks={data.tasks.filter((t) => active.some((p) => p.id === t.projectId))} milestones={data.milestones.filter((m) => active.some((p) => p.id === m.projectId))} tables={data.tables.filter((t) => active.some((p) => p.id === t.projectId))} rows={data.rows} openRow={openRow} projects={active} today={today} openTask={openTask} openMilestone={openMilestone} />
      </div>}
      {archived.length > 0 && (
        <div>
          <button className="btn g sm" onClick={() => setShowArchived(!showArchived)}>{showArchived ? 'Hide' : 'Show'} {archived.length} archived</button>
          {showArchived && archived.map((p) => <div key={p.id} className="w-row"><span className="w-title">{p.name}</span><button className="btn g sm" onClick={() => unarchive(p.id)}>Unarchive</button></div>)}
        </div>
      )}
      </div>
    </>
  );
}

function ProjectHead({ project, data, patch, run, archive, github }: Pick<Ctx, 'project' | 'data' | 'patch' | 'run'> & { archive: () => void; github: ReturnType<typeof useGithub> }) {
  const [editing, setEditing] = useState(false);
  const tasks = data.tasks.filter((t) => t.projectId === project.id);
  const next = data.milestones.filter((m) => m.projectId === project.id && !m.doneAt && m.dueDate).sort((a, b) => a.dueDate!.localeCompare(b.dueDate!))[0];
  const rename = (name: string) => run(async () => {
    const row = await api<Project>(`/projects/${project.id}`, { method: 'PATCH', body: { name } });
    patch((d) => ({ projects: d.projects.map((p) => (p.id === project.id ? row : p)) }));
  });
  const [color, setColor] = useState(project.color);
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
      <section className="card" aria-label="Project settings"><form className="edit-project" onSubmit={save} aria-label="Edit project">
        <label className="field-row">Name<input className="field" name="name" required defaultValue={project.name} /></label>
        <ColorPicker value={color} onChange={setColor} />
        <label className="field-row">Kind<input className="field" name="kind" defaultValue={project.kind ?? ''} placeholder="game dev, home, course…" /></label>
        <label className="field-row">Goal<textarea className="field" name="goal" defaultValue={project.goal ?? ''} placeholder="What finished looks like" /></label>
        <div style={{ display: 'flex', gap: 8 }}><button className="btn p" type="submit">Save</button><button className="btn g" type="button" onClick={() => setEditing(false)}>Cancel</button><span style={{ flex: 1 }} /><button className="btn g" type="button" onClick={archive}>Archive project</button></div>
      </form><h3>GitHub</h3><GithubSettings github={github} /></section>
    );
  }
  return (
    <header className="page-top proj-head" style={{ '--c': `var(--${project.color})` } as React.CSSProperties}>
      <div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}><h1><InlineTitle value={project.name} label="Rename project" onSave={(name) => void rename(name)} /></h1>{project.kind && <span className="chip">{project.kind}</span>}</div>
        {project.goal && <p className="sub" style={{ margin: '8px 0 0', maxWidth: 640 }}>{project.goal}</p>}
      </div>
      <dl className="proj-facts">
        <div><dd>{tasks.filter(isOpen).length}</dd><dt>open</dt></div>
        <div><dd>{tasks.filter((t) => !isOpen(t)).length}</dd><dt>done</dt></div>
        {next && <div><dd>{fmt(next.dueDate!)}</dd><dt>{next.name}</dt></div>}
      </dl>
      <button className="btn" onClick={() => { setColor(project.color); setEditing(true); }}>Edit</button>
    </header>
  );
}

type Extra = 'tasks' | 'tables' | 'notes';

/** Everything in one project on one page. A section it doesn't use yet stays away until it is added. */
function ProjectPage({ data, project, today, patch, run, say, select, cards, full, setFull, rowId, setRowId, openMilestone, openRow, archive, children }: Ctx & {
  cards: ReturnType<typeof useTaskActions>; full: Full; setFull: (f: Full) => void; rowId: string | null; setRowId: (id: string | null) => void;
  openMilestone: (m: Milestone) => void; openRow: (r: TableRow) => void; archive: () => void; children: React.ReactNode;
}) {
  const [adding, setAdding] = useState(false);
  const [msName, setMsName] = useState('');
  const [msDate, setMsDate] = useState('');
  const [draft, setDraft] = useState('');
  const [added, setAdded] = useKept<Extra[]>(`projects.${project.id}.added`, []);
  const github = useGithub({ data, project, today, patch, run });
  const ms = data.milestones.filter((m) => m.projectId === project.id).sort((a, b) => (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9'));
  const tasks = data.tasks.filter((t) => t.projectId === project.id);
  const tables = data.tables.filter((t) => t.projectId === project.id);
  const boards = useBoards(say);
  const board = boards.data?.boards.find((b) => b.projectId === project.id);
  const hasPins = !!board && boards.data!.pins.some((p) => p.boardId === board.id);
  const noPins = !!boards.data && !hasPins; // neither is known while the boards load
  const selected = tasks.find((t) => t.id === cards.selectedId);
  const has: Record<Extra, boolean> = { tasks: !!tasks.length || !!project.github || !tables.length, tables: !!tables.length, notes: hasHome(project) };
  const shows = (x: Extra) => has[x] || added.includes(x);
  const drop = (x: Extra) => setAdded(added.filter((y) => y !== x));
  const setTracking = (tracking: Tracking) => run(async () => {
    const row = await api<Project>(`/projects/${project.id}`, { method: 'PATCH', body: { tracking } });
    patch((d) => ({ projects: d.projects.map((p) => (p.id === row.id ? row : p)) }));
  });
  const addTask = (e: React.FormEvent) => {
    e.preventDefault();
    const p = parseQuickAdd(draft, today);
    if (!p.title) return;
    void sendDraft(draft, setDraft, () => cards.create({
      id: crypto.randomUUID(), title: p.title, dueDate: p.dueDate ?? null, dueTime: p.dueTime ?? null, priority: p.priority ?? 'normal',
      repeatEvery: p.repeat?.every ?? null, repeatUnit: p.repeat?.unit ?? null, projectId: project.id, milestoneId: ms.find((m) => !m.doneAt)?.id ?? null,
    }));
  };

  const ctx = { data, project, today, patch, run, say, select };

  if (full) {
    return (
      <>
        <button className="btn g sm back" onClick={() => setFull(null)}><ChevronLeft size={14} aria-hidden /> Back to {project.name}</button>
        {children}
        {full === 'board' ? <Board project={project} board={board} boards={boards} /> : <><header className="page-top"><h1>Links and files</h1></header><Links {...ctx} /><FilesAndNotes {...ctx} /></>}
      </>
    );
  }

  const taskSection = shows('tasks') && (
    <section key="tasks" className="sec sec-tasks" aria-label="Project tasks" style={{ '--board': `var(--${project.color})` } as React.CSSProperties}>
      <div className="sec-head"><h2>Tasks</h2>
        <GithubLine github={github} />
        <div className="track" role="group" aria-label="How to track this project">
          {([['board', 'Board'], ['list', 'List']] as const).map(([id, label]) => <button key={id} className="btn g sm" aria-pressed={project.tracking === id} onClick={() => void setTracking(id)}>{label}</button>)}
        </div>
      </div>
      {selected && (
        <Details key={selected.id} label="Task details">
          <div className="task-details">
            <Editor task={selected} projects={data.projects.filter((p) => !p.archivedAt || p.id === project.id)} milestones={ms} today={today} showColumn={project.tracking !== 'list'} actions={cards.actions} savedAt={cards.savedAt} onClose={() => cards.setSelectedId(null)} unfolded />
          </div>
        </Details>
      )}
      {project.tracking === 'list' ? (
        <div className="sec-body">
          <div>{[...tasks.filter(isOpen), ...tasks.filter((t) => !isOpen(t))].map((t) => <TaskLine key={t.id} task={t} projects={data.projects} today={today} selectedId={cards.selectedId} freshId={cards.freshId} actions={cards.actions} />)}</div>
          <form className="w-row" onSubmit={addTask}>
            <label style={{ flex: 1 }}><span className="sr-only">Add a task to this project</span><input className="field" style={{ width: '100%' }} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={`Add a task to ${project.name} · try “pause menu fri !high”`} /></label>
            <button className="btn" type="submit">Add</button>
          </form>
        </div>
      ) : <BoardView tasks={tasks} projects={data.projects} project={project} milestones={ms} today={today} selectedId={cards.selectedId} actions={cards.actions} />}
    </section>
  );
  const tableSection = shows('tables') && (
    <section key="tables" className="sec" aria-label="Tables">
      <Tables {...ctx} rowId={rowId} openRow={setRowId} cancel={() => drop('tables')} />
    </section>
  );
  const missing = ([['tasks', 'Tasks'], ['tables', 'Table'], ['notes', 'Notes']] as [Extra, string][]).filter(([x]) => !shows(x));
  const plus = (label: string, add: () => void) => <button key={label} className="btn g sm" onClick={add}><Plus size={14} aria-hidden /> {label}</button>;

  return (
    <div className="sheets">
      <ProjectHead project={project} data={data} patch={patch} run={run} github={github} archive={archive} />
      <div className="proj">
      <div className="proj-main">
        {children}
        {project.github ? [taskSection, <GithubFeatures key="features" project={project} tasks={tasks} milestones={ms} openTask={cards.setSelectedId} />, tableSection] : has.tables ? [tableSection, taskSection] : [taskSection, tableSection]}
        {shows('notes') && <section className="sec sec-notes" aria-label="Project notes"><ProjectNotes project={project} patch={patch} run={run} cancel={() => drop('notes')} /></section>}
        {(missing.length > 0 || !ms.length || noPins) && (
          <div className="sec-add" role="group" aria-label="Add to this page">
            {missing.map(([x, label]) => plus(label, () => setAdded([...added, x])))}
            {!ms.length && !adding && plus('Milestone', () => setAdding(true))}
            {noPins && plus('Vision board', () => setFull('board'))}
          </div>
        )}
      </div>
      <aside className="proj-side" aria-label="At a glance">
        <MiniCalendar milestonesListed tasks={tasks} milestones={ms} tables={tables} rows={data.rows} openRow={openRow} projects={[project]} today={today} openTask={(t) => cards.setSelectedId(t.id)} openMilestone={openMilestone} />
        {(ms.length > 0 || adding) && (
          <section aria-label="Milestones">
            <div className="ms-head"><h3>Milestones</h3>
              {!adding && <button className="btn g sm icon" aria-label="New milestone" title="New milestone" onClick={() => setAdding(true)}><Plus size={16} /></button>}
            </div>
            {ms.map((m) => {
              const linked = tasks.filter((t) => t.milestoneId === m.id);
              return (
                <button key={m.id} className="ms" data-done={!!m.doneAt || undefined} aria-label={`Milestone ${m.name}`} onClick={() => openMilestone(m)}>
                  {m.doneAt ? <Check size={14} aria-hidden /> : <Flag size={14} aria-hidden style={{ color: `var(--${project.color})` }} />}
                  <b>{m.name}</b>
                  {linked.length > 0 && <span>{linked.filter((t) => !isOpen(t)).length}/{linked.length}</span>}
                  {m.dueDate && <span>{fmt(m.dueDate)}</span>}
                </button>
              );
            })}
            {adding && (
              <form className="ms-new" onKeyDown={(e) => e.key === 'Escape' && setAdding(false)} onSubmit={(e) => {
                e.preventDefault();
                if (!msName.trim()) return;
                void run(async () => {
                  const row = await api<Milestone>('/milestones', { method: 'POST', body: { id: crypto.randomUUID(), projectId: project.id, name: msName.trim(), dueDate: msDate || null } });
                  patch((d) => ({ milestones: [...d.milestones, row] }));
                  setMsName(''); setMsDate(''); setAdding(false);
                });
              }}>
                <input className="field" autoFocus aria-label="Milestone name" maxLength={120} value={msName} onChange={(e) => setMsName(e.target.value)} placeholder="Name this milestone" />
                <input className="field" type="date" aria-label="Milestone date" value={msDate} min={addDays(today, -365)} onChange={(e) => setMsDate(e.target.value)} />
                <button className="btn p sm" type="submit">Add</button>
                <button className="btn g sm" type="button" onClick={() => setAdding(false)}>Cancel</button>
              </form>
            )}
          </section>
        )}
        <LinksAndFiles {...ctx} hasPins={hasPins} open={setFull} />
      </aside>
      </div>
    </div>
  );
}

const LISTED = 8;

/** The project's links and files by name. Adding, removing and the rest is on their own page. */
function LinksAndFiles({ data, project, select, hasPins, open }: Ctx & { hasPins: boolean; open: (f: Full) => void }) {
  const links = data.links.filter((l) => l.projectId === project.id);
  const files = data.files.filter((f) => f.entity === 'project' && f.entityId === project.id);
  const notes = data.notes.filter((n) => n.projectId === project.id).length;
  const more = Math.max(0, links.length + files.length - LISTED) + notes;
  const icon = { github: GitBranch, sheet: Sheet, drive: FileText, figma: Link2, link: Link2 };
  return (
    <section className="side-links" aria-label="Links and files">
      <div className="ms-head"><h3>Links and files</h3><button className="btn g sm" aria-label="Add links and files" onClick={() => open('files')}>Add</button></div>
      {links.slice(0, LISTED).map((l) => { const Icon = icon[l.kind]; return <a key={l.id} href={l.url} target="_blank" rel="noreferrer noopener"><Icon size={14} aria-hidden /><span>{l.title}</span></a>; })}
      {files.slice(0, Math.max(0, LISTED - links.length)).map((f) => <button key={f.id} onClick={() => select(f)}><FileText size={14} aria-hidden /><span>{f.fileName}</span></button>)}
      {more > 0 && <button onClick={() => open('files')}>{more} more</button>}
      {hasPins && <button onClick={() => open('board')}><ImageIcon size={14} aria-hidden /><span>Vision board</span></button>}
    </section>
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
    close();
  };
  return (
    <form onSubmit={save} aria-label="Milestone" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="w-row"><span className="lab" style={{ flex: 1 }}>Milestone · {data.projects.find((p) => p.id === m.projectId)?.name}</span><button type="button" className="btn g i" aria-label="Close" onClick={close}><X size={16} /></button></div>
      <div className="details-cols">
        <div>
          <label className="field-row">Name<input className="field" name="name" required maxLength={120} defaultValue={m.name} data-autofocus /></label>
          <label className="field-row">Due date<input className="field" type="date" name="dueDate" defaultValue={m.dueDate ?? ''} min={addDays(today, -365)} /></label>
          <span className="sub" style={{ fontSize: 12 }}>{m.doneAt ? `Done ${new Date(m.doneAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}` : m.dueDate ? (m.dueDate >= today ? `In ${daysBetween(today, m.dueDate)} days` : 'Overdue') : 'No date: it stays off the timeline'}</span>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="submit" className="btn p">Save</button>
            <button type="button" className="btn" onClick={() => void update(m, { done: !m.doneAt })}>{m.doneAt ? 'Reopen' : 'Mark done'}</button>
            <button type="button" className="btn g" onClick={() => remove(m)}><Trash2 size={14} /> Delete</button>
          </div>
        </div>
        <div>
          <span className="lab">Linked tasks · {linked.filter((t) => !isOpen(t)).length} of {linked.length} done</span>
          {linked.map((t) => <div key={t.id} className="w-row">{!isOpen(t) && <Check size={14} aria-hidden />}<Link href={`/tasks?task=${t.id}`} className="w-title">{t.title}</Link></div>)}
          {!linked.length && <span className="sub">No tasks linked. Pick this milestone when adding a task.</span>}
        </div>
      </div>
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
