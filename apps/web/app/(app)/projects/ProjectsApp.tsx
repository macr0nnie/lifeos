'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Archive, ArrowDown, ArrowUp, BookmarkMinus, Check, ChevronLeft, Ellipsis, FileText, Flag, GitBranch, Image as ImageIcon, LayoutGrid, Link2, Plus, Sheet, Trash2, X } from 'lucide-react';
import {
  addDays, daysBetween, PROJECT_COLORS, PROJECT_SECTIONS, isOpen, parseQuickAdd,
  type IsoDate, type Milestone, type Project, type ProjectLink, type ProjectNote, type ProjectSection, type ProjectTable, type StoredFile, type TableRow, type Task, type Tracking,
} from '@lifeos/shared';
import { api } from '@/lib/client-api';
import { Empty } from '@/components/Empty';
import { InlineTitle } from '@/components/InlineTitle';
import { Skeleton } from '@/components/Skeleton';
import { sendDraft } from '@/lib/draft';
import { saver } from '@/lib/save';
import { record, removeLater } from '@/lib/undo';
import { Board, FilesAndNotes, Links, Preview, removeFile, type ShownFile } from './ProjectTabs';
import { useOpen } from '@/lib/open';
import { useToday } from '@/lib/today';
import { usePhone } from '@/lib/phone';
import { Sheet as BottomSheet } from '@/components/Sheet';
import { Details } from '@/components/Details';
import { Toast, type Notice } from '@/components/Toast';
import { TabPill } from '@/components/TabPill';
import { useKept } from '@/lib/kept';
import { CustomizeLink, useBreakpoint, useCustomizing } from '../layouts';
import { PageWidgets } from '../PageWidgets';
import { useBoards } from '../boards/useBoards';
import { GithubFeatures } from './GithubFeatures';
import { GithubLine, GithubSettings, useGithub } from './GithubIssues';
import { MiniCalendar } from './MiniCalendar';
import { Timeline } from './Timeline';
import { hasHome, ProjectNotes } from './ProjectNotes';
import { Focus } from './Focus';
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
  run: (r: () => Promise<unknown>) => Promise<unknown>;
  select: (f: ShownFile | null) => void;
  say: (text: string) => void;
}

type PutAway = { shelved: true } | { archived: boolean };
const fmt = (d: IsoDate, o: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, o);

export function ProjectsApp({ initial }: { initial: ProjectsData }) {
  const today = useToday();
  const [data, setData] = useState(initial);
  const [current, setCurrent] = useKept<string | null>('projects.current', null);
  const [tabs, setTabs] = useKept<Record<string, Tab>>('projects.tabs', {}); // the one open in each project
  const [board, setBoard] = useKept('projects.board', false); // the vision board, in the page's place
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

  const setTab = (id: string | null, tab: Tab) => { if (id) setTabs((t) => ({ ...t, [id]: tab })); };
  const show = (id: string | null) => { setFile(null); setMsId(null); cards.setSelectedId(null); setRowId(null); setBoard(false); setCurrent(id); setRound((r) => r + 1); };
  useOpen(!!today, (id) => { show(id); if (new URLSearchParams(window.location.search).get('tab') === 'files') setTab(id, 'files'); }); // back from choosing Google Sheets

  const phone = usePhone();
  const { customizing } = useCustomizing();
  // The open project's tab can be past the edge of the row.
  useEffect(() => {
    const tab = document.querySelector<HTMLElement>('.project-tabs [aria-selected="true"]');
    if (tab) tab.parentElement!.scrollLeft = tab.offsetLeft - (tab.parentElement!.clientWidth - tab.offsetWidth) / 2;
  }, [current, today, phone]);

  if (!today) return <Skeleton />;
  const patch: Ctx['patch'] = (p) => setData((d) => ({ ...d, ...(typeof p === 'function' ? p(d) : p) }));
  const run = saver(setNotice);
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
    const saved = saveMilestone(m.id, body);
    record(`Edit milestone ${m.name}`, () => saveMilestone(m.id, before), () => saveMilestone(m.id, body), { id: m.id, saved });
    return saved;
  };
  const removeMilestone = (m: Milestone) => {
    const linked = data.tasks.filter((t) => t.milestoneId === m.id).map((t) => t.id);
    setMsId(null);
    removeLater(`milestone ${m.name}`,
      () => patch((d) => ({ milestones: d.milestones.filter((x) => x.id !== m.id), tasks: d.tasks.map((t) => (t.milestoneId === m.id ? { ...t, milestoneId: null } : t)) })),
      () => patch((d) => ({ milestones: [...d.milestones.filter((x) => x.id !== m.id), m], tasks: d.tasks.map((t) => (linked.includes(t.id) ? { ...t, milestoneId: m.id } : t)) })),
      () => api(`/milestones/${m.id}`, { method: 'DELETE' }));
  };

  const putAway = (id: string, how: PutAway) => run(async () => {
    const row = await api<Project>(`/projects/${id}`, { method: 'PATCH', body: how });
    patch((d) => ({ projects: d.projects.map((p) => (p.id === id ? row : p)) }));
    setNotice('archived' in how && !how.archived ? `${row.name} is back` : `${row.name} is ${'shelved' in how ? 'on the shelf' : 'archived'}. You’ll find it under All projects.`);
  });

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
        {!(customizing && !project) && <div className="page-top project-tabs"><div className="pills" role="tablist" aria-label="Projects"><TabPill />
          <button role="tab" className="pill" aria-selected={!project} onClick={() => show(null)}>All projects</button>
          {active.map((p) => (
            <button key={p.id} role="tab" className="pill" aria-selected={current === p.id} onClick={() => show(p.id)}>
              <i className="dot" style={{ background: `var(--${p.color})` }} />{p.name}<span className="m">{data.tasks.filter((t) => t.projectId === p.id && isOpen(t)).length}</span>
            </button>
          ))}
          </div>
          {!(phone && project) && data.projects.length > 0 && <button className="btn" onClick={() => setCreating(true)}><Plus size={15} /> New project</button>}
          {!project && active.length > 0 && <CustomizeLink />}
        </div>}
        {creating && (
          <form className="card" onSubmit={create} aria-label="New project">
            <label className="field-row">Project name<input className="field" autoFocus value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Name the project, e.g. Kitchen redo" /></label>
            <ColorPicker value={newColor} onChange={setNewColor} />
            <span className="sub" style={{ fontSize: 12 }}>Only the name is needed. Tables, notes and milestones come after.</span>
            <div style={{ display: 'flex', gap: 8 }}><button type="submit" className="btn p">Create</button><button type="button" className="btn g" onClick={() => setCreating(false)}>Cancel</button></div>
          </form>
        )}

        {!project && <AllProjects create={() => setCreating(true)} data={data} today={today} openRow={openRow} open={(id) => show(id)} openMilestone={(m) => { setTab(m.projectId, 'dates'); openMilestone(m); }} openTask={(t) => { select(null); setCurrent(t.projectId); setTab(t.projectId, 'tasks'); cards.setSelectedId(t.id); }} showArchived={showArchived} setShowArchived={setShowArchived} unarchive={(id) => void putAway(id, { archived: false })} />}
        {project && (
          <ProjectPage key={`${project.id}:${round}`} data={data} project={project} today={today} patch={patch} run={run} say={setNotice} select={select} cards={cards} tab={tabs[project.id]} setTab={(t) => { select(null); setRowId(null); setTab(project.id, t); }} board={board} setBoard={setBoard} rowId={rowId} setRowId={setRowId} openMilestone={openMilestone} openRow={openRow}
            putAway={(how) => void putAway(project.id, how).then(() => show(null))}>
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

function AllProjects({ create, data, today, open, openMilestone, openTask, openRow, showArchived, setShowArchived, unarchive }: { create: () => void; data: ProjectsData; today: IsoDate; open: (id: string) => void; openMilestone: (m: Milestone) => void; openTask: (t: Task) => void; openRow: (r: TableRow) => void; showArchived: boolean; setShowArchived: (b: boolean) => void; unarchive: (id: string) => void }) {
  const active = data.projects.filter((p) => !p.archivedAt);
  const archived = data.projects.filter((p) => p.archivedAt && !p.shelved);
  const shelf = data.projects.filter((p) => p.shelved);
  return (
    <>
      <h1 className="sr-only">All projects</h1>
      {!active.length && <Empty start="New project" onStart={create}>A project keeps its tasks, notes, dates and files on one page.</Empty>}
      <PageWidgets page="projects" title="All projects" parts={{
      attention: active.length > 0 && <Focus projects={active} tasks={data.tasks} today={today} open={open} />,
      calendar: active.length > 0 && <MiniCalendar tasks={data.tasks.filter((t) => active.some((p) => p.id === t.projectId))} milestones={data.milestones.filter((m) => active.some((p) => p.id === m.projectId))} tables={data.tables.filter((t) => active.some((p) => p.id === t.projectId))} rows={data.rows} openRow={openRow} projects={active} today={today} openTask={openTask} openMilestone={openMilestone} />,
      timeline: data.milestones.some((m) => m.dueDate && active.some((p) => p.id === m.projectId)) && <Timeline projects={active} milestones={data.milestones} today={today} open={open} openMilestone={openMilestone} />,
      cards: active.length > 0 && <div className="proj-cards">
        {active.map((p) => {
          const tasks = data.tasks.filter((t) => t.projectId === p.id && isOpen(t)).sort((a, b) => (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9'));
          const next = data.milestones.filter((m) => m.projectId === p.id && !m.doneAt).sort((a, b) => (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9'))[0];
          const day = (d: IsoDate) => <span className="sub" data-late={d < today || undefined}>{d === today ? 'Today' : fmt(d)}</span>;
          return (
            <section key={p.id} className="card" aria-label={p.name}>
              <button className="plain proj-name" onClick={() => open(p.id)}><i className="dot" style={{ background: `var(--${p.color})` }} />{p.name}</button>
              {tasks.slice(0, 3).map((t) => <button key={t.id} className="plain proj-line" onClick={() => openTask(t)}><span>{t.title}</span>{t.dueDate && day(t.dueDate)}</button>)}
              {!tasks.length && <span className="sub">Nothing to do.</span>}
              {tasks.length > 3 && <button className="plain proj-line sub" onClick={() => open(p.id)}>{tasks.length - 3} more</button>}
              {next && <button className="plain proj-line proj-next" aria-label={`Milestone ${next.name}`} onClick={() => openMilestone(next)}><Flag size={14} aria-hidden style={{ color: `var(--${p.color})` }} /><span>{next.name}</span>{next.dueDate && day(next.dueDate)}</button>}
            </section>
          );
        })}
      </div>,
      away: (shelf.length > 0 || archived.length > 0) && <div className="part-rows">
      {shelf.length > 0 && (
        <section className="card" aria-label="On the shelf">
          <div className="w-head"><h2>On the shelf</h2><span className="sub">Paused, with everything still in them.</span></div>
          {shelf.map((p) => <div key={p.id} className="w-row"><button className="plain proj-name w-title" onClick={() => open(p.id)}><i className="dot" style={{ background: `var(--${p.color})` }} />{p.name}</button><button className="btn sm" onClick={() => unarchive(p.id)}>Pick up again</button></div>)}
        </section>
      )}
      {archived.length > 0 && (
        <div>
          <button className="btn g sm" onClick={() => setShowArchived(!showArchived)}>{showArchived ? 'Hide' : 'Show'} {archived.length} archived</button>
          {showArchived && archived.map((p) => <div key={p.id} className="w-row"><span className="w-title">{p.name}</span><button className="btn g sm" onClick={() => unarchive(p.id)}>Unarchive</button></div>)}
        </div>
      )}
      </div>,
      }} />
    </>
  );
}

function ProjectHead({ project, data, patch, run, putAway, github, children }: Pick<Ctx, 'project' | 'data' | 'patch' | 'run'> & { putAway: (how: PutAway) => void; github: ReturnType<typeof useGithub>; children: React.ReactNode }) {
  const phone = usePhone();
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState(false);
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
        <div style={{ display: 'flex', gap: 8 }}><button className="btn p" type="submit">Save</button><button className="btn g" type="button" onClick={() => setEditing(false)}>Cancel</button></div>
      </form><h3>GitHub</h3><GithubSettings github={github} /></section>
    );
  }
  const actions = (
    <>
      {children}
      <button className="btn" onClick={() => { setColor(project.color); setEditing(true); }}>Edit</button>
      {project.archivedAt ? <button className="btn" onClick={() => putAway({ archived: false })}>Bring back</button> : (
        <>
          <button className="btn" title="Pause it for later" onClick={() => putAway({ shelved: true })}><BookmarkMinus size={15} aria-hidden /> Shelve</button>
          <button className="btn" title="It is finished" onClick={() => putAway({ archived: true })}><Archive size={15} aria-hidden /> Archive</button>
        </>
      )}
    </>
  );
  return (
    <header className="page-top proj-head" style={{ '--c': `var(--${project.color})` } as React.CSSProperties}>
      <div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}><h1><InlineTitle value={project.name} label="Rename project" onSave={(name) => void rename(name)} /></h1>{project.kind && <span className="chip">{project.kind}</span>}</div>
        {project.goal && <p className="sub">{project.goal}</p>}
      </div>
      {!phone && actions}
      {phone && <button className="btn proj-more" aria-label="Project options" aria-haspopup="dialog" onClick={() => setMenu(true)}><Ellipsis size={18} aria-hidden /></button>}
      {phone && menu && (
        <BottomSheet label={project.name} onClose={() => setMenu(false)}>
          <h2>{project.name}</h2>
          <div className="bottom-sheet-acts" onClick={() => setMenu(false)}>{actions}</div>
        </BottomSheet>
      )}
    </header>
  );
}

type Extra = 'tasks' | 'tables' | 'notes';
type Tab = 'home' | Extra | 'dates' | 'files';
const isMain = (s: ProjectSection): s is Extra => s === 'tasks' || s === 'tables' || s === 'notes';
const SECTION_NAME: Record<ProjectSection, string> = { home: 'Home', tasks: 'Tasks', tables: 'Tables', notes: 'Notes', calendar: 'Calendar', milestones: 'Milestones', links: 'Files' };
const SECTION_HINT: Partial<Record<ProjectSection, string>> = { home: 'widgets you arrange yourself', milestones: 'in the Calendar tab', links: 'with links and the vision board' };

/** Which tabs a project has, and which comes first. Hiding one leaves everything in it. */
function PickTabs({ shown, own, save, close }: { shown: ProjectSection[]; own: boolean; save: (next: ProjectSection[] | null) => void; close: () => void }) {
  const main = shown.filter(isMain);
  const hidden = PROJECT_SECTIONS.filter((s) => isMain(s) && !main.includes(s));
  const rows: ProjectSection[] = ['home', ...main, ...hidden, 'calendar', 'milestones', 'links'];
  const swap = (s: ProjectSection, by: number) => {
    const next = [...main];
    const at = next.indexOf(s as Extra);
    [next[at], next[at + by]] = [next[at + by]!, next[at]!];
    save([...next, ...shown.filter((x) => !isMain(x))]);
  };
  const line = (s: ProjectSection) => {
    const at = main.indexOf(s as Extra);
    return (
      <div key={s} className="custom-row">
        <label><input type="checkbox" checked={shown.includes(s)} onChange={(e) => save(e.target.checked ? [...shown, s] : shown.filter((x) => x !== s))} /> {SECTION_NAME[s]}{SECTION_HINT[s] && <span className="sub">{SECTION_HINT[s]}</span>}</label>
        {at >= 0 && main.length > 1 && (
          <>
            <button className="btn g sm icon" aria-label={`Move ${SECTION_NAME[s]} up`} disabled={!at} onClick={() => swap(s, -1)}><ArrowUp size={15} /></button>
            <button className="btn g sm icon" aria-label={`Move ${SECTION_NAME[s]} down`} disabled={at === main.length - 1} onClick={() => swap(s, 1)}><ArrowDown size={15} /></button>
          </>
        )}
      </div>
    );
  };
  return (
    <Details label="Choose tabs">
      <div className="w-head"><h2>Choose tabs</h2><button className="btn g sm icon" style={{ marginLeft: 'auto' }} aria-label="Close" onClick={close}><X size={16} /></button></div>
      <p className="sub" style={{ margin: 0 }}>Hiding a tab keeps everything in it.</p>
      <div className="custom" role="group" aria-label="Tabs">{rows.map(line)}</div>
      {own && <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => save(null)}>Back to the usual tabs</button>}
    </Details>
  );
}

/** One project, a tab at a time. Its Home, off until the owner turns it on, holds what is in use as widgets. */
function ProjectPage({ data, project, today, patch, run, say, select, cards, tab, setTab, board: boardOpen, setBoard, rowId, setRowId, openMilestone, openRow, putAway, children }: Ctx & {
  cards: ReturnType<typeof useTaskActions>; tab: Tab | undefined; setTab: (t: Tab) => void; board: boolean; setBoard: (open: boolean) => void; rowId: string | null; setRowId: (id: string | null) => void;
  openMilestone: (m: Milestone) => void; openRow: (r: TableRow) => void; putAway: (how: PutAway) => void; children: React.ReactNode;
}) {
  const phone = usePhone();
  const [adding, setAdding] = useState(false);
  const [picking, setPicking] = useState(false);
  const bp = useBreakpoint();
  const { customizing } = useCustomizing();
  const [msName, setMsName] = useState('');
  const [msDate, setMsDate] = useState('');
  const [draft, setDraft] = useState('');
  const github = useGithub({ data, project, today, patch, run });
  const ms = data.milestones.filter((m) => m.projectId === project.id).sort((a, b) => (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9'));
  const tasks = data.tasks.filter((t) => t.projectId === project.id);
  const tables = data.tables.filter((t) => t.projectId === project.id);
  const boards = useBoards(say);
  const board = boards.data?.boards.find((b) => b.projectId === project.id);
  const hasPins = !!board && boards.data!.pins.some((p) => p.boardId === board.id);
  const selected = tasks.find((t) => t.id === cards.selectedId);
  const has: Record<Extra, boolean> = { tasks: !!tasks.length || !!project.github || !tables.length, tables: !!tables.length, notes: hasHome(project) };
  const shown = project.sections ?? PROJECT_SECTIONS.filter((s) => s !== 'home');
  const saveSections = (sections: ProjectSection[] | null) => {
    patch((d) => ({ projects: d.projects.map((p) => (p.id === project.id ? { ...p, sections } : p)) }));
    void run(async () => { await api(`/projects/${project.id}`, { method: 'PATCH', body: { sections } }); });
  };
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

  if (boardOpen) {
    return (
      <>
        <button className="btn g sm back" onClick={() => setBoard(false)}><ChevronLeft size={14} aria-hidden /> Back to {project.name}</button>
        <Board project={project} board={board} boards={boards} />
      </>
    );
  }

  const taskDetails = selected && (
    <Details key={selected.id} label="Task details">
      <div className="task-details">
        <Editor task={selected} projects={data.projects.filter((p) => !p.archivedAt || p.id === project.id)} milestones={ms} today={today} showColumn={project.tracking !== 'list'} actions={cards.actions} savedAt={cards.savedAt} onClose={() => cards.setSelectedId(null)} unfolded />
      </div>
    </Details>
  );
  const taskSection = (
    <section className="sec sec-tasks" aria-label="Project tasks" style={{ '--board': `var(--${project.color})` } as React.CSSProperties}>
      <div className="sec-head"><h2>Tasks</h2>
        <GithubLine github={github} />
        <div className="track" role="group" aria-label="How to track this project">
          {([['board', 'Board'], ['list', 'List']] as const).map(([id, label]) => <button key={id} className="btn g sm" aria-pressed={project.tracking === id} onClick={() => void setTracking(id)}>{label}</button>)}
        </div>
      </div>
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
  const tableSection = (
    <section className="sec" aria-label="Tables">
      <Tables {...ctx} rowId={customizing ? null : rowId} openRow={setRowId} />
    </section>
  );
  const features = project.github && <GithubFeatures project={project} tasks={tasks} milestones={ms} openTask={cards.setSelectedId} />;
  const parts: Record<Extra, React.ReactNode> = {
    tasks: taskSection,
    tables: tableSection,
    notes: <section className="sec sec-notes" aria-label="Project notes"><ProjectNotes project={project} patch={patch} run={run} /></section>,
  };
  const main = shown.filter(isMain);
  const missing = (['tasks', 'tables', 'notes'] as const).filter((x) => !shown.includes(x));
  const dated = ms.filter((m) => !m.doneAt).length + tasks.filter((t) => isOpen(t) && t.dueDate).length;
  const own = <T extends { projectId: string | null }>(list: T[]) => list.filter((x) => x.projectId === project.id).length;
  const files = data.files.filter((f) => f.entity === 'project' && f.entityId === project.id).length;
  const tabs: [Tab, string, number | null][] = [
    ...(shown.includes('home') ? [['home', 'Home', null] as [Tab, string, null]] : []),
    ...main.map((x): [Tab, string, number | null] => [x, SECTION_NAME[x], x === 'tasks' ? tasks.filter(isOpen).length : x === 'tables' ? tables.length : null]),
    ...(shown.includes('calendar') || shown.includes('milestones') ? [['dates', shown.includes('calendar') ? 'Calendar' : 'Milestones', dated] as [Tab, string, number]] : []),
    ...(shown.includes('links') ? [['files', 'Files', own(data.links) + own(data.notes) + files] as [Tab, string, number]] : []),
  ];
  // A project kept in a table, such as applications, starts there until the owner picks an order.
  const first = !project.sections && !has.tasks ? 'tables' : tabs[0]?.[0];
  const picked = tabs.some(([x]) => x === tab) ? tab : first;
  // Opening a table's row from the calendar goes to its table.
  const at = rowId && picked !== 'home' && main.includes('tables') ? 'tables' : picked;

  const milestones = (
    <section className="milestones" aria-label="Milestones">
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
  );
  const calendar = (big: boolean, below?: React.ReactNode) => (
    <MiniCalendar big={big} milestonesListed={!!below} tasks={tasks} milestones={ms} tables={tables} rows={data.rows} openRow={openRow} projects={[project]} today={today} openTask={(t) => cards.setSelectedId(t.id)} openMilestone={openMilestone}>{below}</MiniCalendar>
  );

  return (
    <div className="sheets">
      <ProjectHead project={project} data={data} patch={patch} run={run} github={github} putAway={putAway}>
        {missing.length > 0 && (
          <div className="sec-add" role="group" aria-label="Add a tab">
            {missing.map((x) => <button key={x} className="btn g" onClick={() => { setTab(x); saveSections([...shown, x]); }}><Plus size={14} aria-hidden /> {SECTION_NAME[x]}</button>)}
          </div>
        )}
        <Link className="btn" href={`/projects?customize=${bp}`} scroll={false} onClick={() => { setTab('home'); setPicking(false); if (!shown.includes('home')) { saveSections(['home', ...shown]); say('Home is on for this project. Turn it off under Tabs.'); } }}><LayoutGrid size={15} aria-hidden /> Customize</Link>
        <button className="btn" aria-expanded={picking} onClick={() => setPicking(!picking)}>Tabs</button>
      </ProjectHead>
      {picking && <PickTabs shown={shown} own={!!project.sections} save={saveSections} close={() => setPicking(false)} />}
      {tabs.length > 1 && (
        <div className="proj-parts" role="tablist" aria-label={project.name}>
          {tabs.map(([x, label, count]) => <button key={x} role="tab" aria-selected={at === x} onClick={() => setTab(x)}>{label}{count !== null && <span className="m">{count}</span>}</button>)}
        </div>
      )}
      <div className="proj-main">
        {taskDetails}
        {children}
        {at === 'home' && (
          <PageWidgets page="project" of={project.id} title={project.name} look="cards" parts={{
            tasks: has.tasks && taskSection,
            features,
            tables: has.tables && tableSection,
            // A second open editor would save over the first, so Customize only shows where the notes go.
            notes: has.notes && (customizing ? <section className="sec"><h2>Notes</h2><span className="sub">This project’s notes and the one you have open.</span></section> : parts.notes),
            calendar: { styles: [{ id: 'mini', name: 'Small', node: calendar(false) }, { id: 'month', name: 'Whole month', node: calendar(!phone) }] },
            milestones: ms.length > 0 && <div className="sec">{milestones}</div>,
            files: (own(data.links) + own(data.notes) + files > 0 || hasPins) && <LinksAndFiles {...ctx} hasPins={hasPins} openFiles={() => setTab('files')} openBoard={() => setBoard(true)} />,
          }} />
        )}
        {(at === 'tasks' || at === 'tables' || at === 'notes') && parts[at]}
        {at === 'tasks' && features}
        {at === 'dates' && (shown.includes('calendar') ? calendar(!phone, shown.includes('milestones') && milestones) : <div className="sec">{milestones}</div>)}
        {at === 'files' && (
          <>
            <button className="btn" style={{ alignSelf: 'flex-start' }} onClick={() => setBoard(true)}><ImageIcon size={15} aria-hidden /> Vision board</button>
            <Links {...ctx} />
            <FilesAndNotes {...ctx} />
          </>
        )}
        {!at && <span className="sub">Nothing is shown here. Pick some under Tabs.</span>}
      </div>
    </div>
  );
}

const LISTED = 8;

/** The project's links and files by name. Adding, removing and the rest is in the Files tab. */
function LinksAndFiles({ data, project, select, hasPins, openFiles, openBoard }: Ctx & { hasPins: boolean; openFiles: () => void; openBoard: () => void }) {
  const links = data.links.filter((l) => l.projectId === project.id);
  const files = data.files.filter((f) => f.entity === 'project' && f.entityId === project.id);
  const notes = data.notes.filter((n) => n.projectId === project.id).length;
  const more = Math.max(0, links.length + files.length - LISTED) + notes;
  const icon = { github: GitBranch, sheet: Sheet, drive: FileText, figma: Link2, link: Link2 };
  return (
    <section className="sec side-links" aria-label="Links and files">
      <div className="ms-head"><h3>Links and files</h3><button className="btn g sm" aria-label="Add links and files" onClick={openFiles}>Add</button></div>
      {links.slice(0, LISTED).map((l) => { const Icon = icon[l.kind]; return <a key={l.id} href={l.url} target="_blank" rel="noreferrer noopener"><Icon size={14} aria-hidden /><span>{l.title}</span></a>; })}
      {files.slice(0, Math.max(0, LISTED - links.length)).map((f) => <button key={f.id} onClick={() => select(f)}><FileText size={14} aria-hidden /><span>{f.fileName}</span></button>)}
      {more > 0 && <button onClick={openFiles}>{more} more</button>}
      {hasPins && <button onClick={openBoard}><ImageIcon size={14} aria-hidden /><span>Vision board</span></button>}
    </section>
  );
}

function MilestonePanel({ milestone: m, data, today, update, remove, close }: {
  milestone: Milestone; data: ProjectsData; today: IsoDate;
  update: (m: Milestone, body: { name?: string; dueDate?: string | null; done?: boolean }) => Promise<unknown>; remove: (m: Milestone) => void; close: () => void;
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
