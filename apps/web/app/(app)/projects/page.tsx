import type { Milestone, Project, ProjectLink, ProjectNote, ProjectTable, StoredFile, TableRow, Task } from '@lifeos/shared';
import { get } from '@/lib/server-api';
import { ProjectsApp, type ProjectsData } from './ProjectsApp';
import '../tasks/tasks.css';
import './projects.css';

export default async function ProjectsPage() {
  const [all, t] = await Promise.all([
    get<{ projects: Project[]; milestones: Milestone[]; links: ProjectLink[]; notes: ProjectNote[]; files: StoredFile[]; tables: ProjectTable[]; rows: TableRow[] }>('/projects/all'),
    get<{ tasks: Task[] }>('/tasks'),
  ]);
  const empty: ProjectsData = { projects: [], milestones: [], links: [], notes: [], files: [], tables: [], rows: [], tasks: [] };
  return <ProjectsApp initial={all.body ? { ...all.body, tasks: t.body?.tasks ?? [] } : empty} />;
}
