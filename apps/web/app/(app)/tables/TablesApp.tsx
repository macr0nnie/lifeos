'use client';
import { useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { Toast, type Notice } from '@/components/Toast';
import { Skeleton } from '@/components/Skeleton';
import { PageWidgets } from '../PageWidgets';
import { CustomizeLink } from '../layouts';
import { useKept } from '@/lib/kept';
import { useToday } from '@/lib/today';
import type { Ctx, ProjectsData } from '../projects/ProjectsApp';
import { NewTable, TableView } from '../projects/Tables';

/** Every table in one place, also the ones that don't belong to a project. */
export function TablesApp({ initial }: { initial: Pick<ProjectsData, 'projects' | 'files' | 'tables' | 'rows'> }) {
  const today = useToday();
  const [data, setData] = useState<ProjectsData>({ milestones: [], links: [], notes: [], tasks: [], ...initial });
  const [current, setCurrent] = useKept<string | null>('tables.current', null);
  const [rowId, openRow] = useKept<string | null>('tables.row', null);
  const [notice, setNotice] = useState<Notice>('');
  if (!today) return <Skeleton />;

  const patch: Ctx['patch'] = (p) => setData((d) => ({ ...d, ...(typeof p === 'function' ? p(d) : p) }));
  const run = async (request: () => Promise<unknown>) => {
    try {
      await request();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'That did not save');
    }
  };
  const show = (id: string | null) => { openRow(null); setCurrent(id); };
  const table = data.tables.find((t) => t.id === current);
  const projectOf = (id: string | null) => data.projects.find((p) => p.id === id) ?? null;
  const groups = [
    ...data.projects.filter((p) => !p.archivedAt).map((p) => ({ id: p.id, name: p.name, color: p.color, tables: data.tables.filter((t) => t.projectId === p.id) })),
    { id: '', name: 'Not in a project', color: 'overlay1', tables: data.tables.filter((t) => !t.projectId) },
  ].filter((g) => g.tables.length);
  const shared = { patch, run, say: setNotice };

  return (
    <div className="split">
      <div className="split-main sheets projects">
        {table ? (
          <>
            <button className="btn g sm back" onClick={() => show(null)}><ChevronLeft size={14} aria-hidden /> All tables</button>
            <section className="sec" aria-label="Table" style={{ '--board': `var(--${projectOf(table.projectId)?.color ?? 'lavender'})` } as React.CSSProperties}>
              <TableView key={table.id} {...shared} table={table} data={data} project={projectOf(table.projectId)} today={today} rowId={rowId} openRow={openRow} />
            </section>
          </>
        ) : (
          <PageWidgets page="tables" title="Tables" head={(
            <header className="page-top">
              <div><h1>Tables</h1><div className="sub">{data.tables.length ? `${data.tables.length} ${data.tables.length === 1 ? 'table' : 'tables'}, ${data.rows.length} rows` : 'Tables from your projects show up here too.'}</div></div>
              <NewTable {...shared} projectId={null} lead="New table:" made={show} />
              <CustomizeLink />
            </header>
          )} parts={{
            tables: groups.length > 0 && <div className="part-rows">
            {groups.map((g) => (
              <section key={g.id} className="sec table-list" aria-label={g.name}>
                <h2><i className="dot" style={{ background: `var(--${g.color})` }} />{g.name}</h2>
                <div className="table-tiles">
                  {g.tables.map((t) => {
                    const rows = data.rows.filter((r) => r.tableId === t.id);
                    return (
                      <button key={t.id} onClick={() => show(t.id)}>
                        <b>{t.name}</b><small>{rows.length} {rows.length === 1 ? 'row' : 'rows'}</small>
                        {rows.slice(0, 3).map((r) => <span key={r.id}>{String(r.cells[t.columns[0]!.id] ?? 'Untitled')}</span>)}
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}
            </div>,
          }} />
        )}
      </div>
      <Toast notice={notice} onClose={() => setNotice('')} />
    </div>
  );
}
