import type { Project, ProjectTable, StoredFile, TableRow } from '@lifeos/shared';
import { get } from '@/lib/server-api';
import { TablesApp } from './TablesApp';
import '../tasks/tasks.css';
import '../projects/projects.css';

export default async function TablesPage() {
  const { body } = await get<{ projects: Project[]; files: StoredFile[]; tables: ProjectTable[]; rows: TableRow[] }>('/projects/all');
  return <TablesApp initial={{ projects: body?.projects ?? [], files: body?.files ?? [], tables: body?.tables ?? [], rows: body?.rows ?? [] }} />;
}
