'use client';
import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Plus, Settings2, Trash2, X } from 'lucide-react';
import {
  cellFor, COLUMN_LABELS, COLUMN_TYPES, groupsOf, MAX_ROWS, PROJECT_COLORS, refit, rowsIn, showNumber, tableFromCsv, TABLE_TEMPLATES, textOf, totalOf, TOTALS, totalsFor, vaultPath, viewsOf,
  type Cell, type ColumnType, type IsoDate, type NoteText, type Project, type ProjectTable, type StoredFile, type TableColumn, type TableOption, type TableRow, type TableViewSettings, type Total,
} from '@lifeos/shared';
import { Details } from '@/components/Details';
import { InlineTitle } from '@/components/InlineTitle';
import { api, uploadFile } from '@/lib/client-api';
import { useKept } from '@/lib/kept';
import { record, removeLater } from '@/lib/undo';
import { RowNote } from './ProjectNotes';
import type { Ctx, ProjectsData } from './ProjectsApp';
import { TableBoard, TableCalendar, type OpenRow } from './TableBoards';
import { AddRow, CellInput, Choose, day, nameOfRow, newId, tint, type CellTools } from './TableCells';
import { ViewBar } from './ViewBar';

type Edit = Pick<Ctx, 'patch' | 'run'> & { say: (text: string) => void };
type Shared = Edit & OpenRow & { today: IsoDate };

/** A project's own tables. */
export function Tables({ data, project, cancel, ...shared }: Shared & Pick<Ctx, 'data' | 'project'> & { cancel: () => void }) {
  const tables = data.tables.filter((t) => t.projectId === project.id);
  const [picked, setPicked] = useKept<string | null>('projects.table', null);
  const [adding, setAdding] = useState(false);
  const holds = data.rows.find((r) => r.id === shared.rowId)?.tableId;
  const table = tables.find((t) => t.id === (holds ?? picked)) ?? tables[0];
  const start = <NewTable {...shared} projectId={project.id} lead={tables.length ? 'Add a table:' : 'Track applications or anything else in a table that is also a board and a calendar. Start with:'}
    made={(id) => { shared.openRow(null); setPicked(id); setAdding(false); }} cancel={() => { setAdding(false); cancel(); }} />;
  if (!table) return start;
  return (
    <>
      {tables.length > 1 && <div className="table-tabs">
        {tables.map((t) => <button key={t.id} className="btn g sm" aria-pressed={t.id === table.id} onClick={() => { shared.openRow(null); setPicked(t.id); }}>{t.name}</button>)}
      </div>}
      {adding && start}
      <TableView key={table.id} {...shared} table={table} data={data} project={project} addTable={() => setAdding(true)} />
    </>
  );
}

/** Starts a table from a template, blank, or from a CSV file such as a Notion export. */
export function NewTable({ projectId, lead, made, cancel, patch, run, say }: Edit & { projectId: string | null; lead: string; made: (id: string) => void; cancel?: () => void }) {
  const add = (table: { name: string; columns: TableColumn[]; rows?: Record<string, Cell>[] }) => run(async () => {
    const res = await api<{ table: ProjectTable; rows: TableRow[] }>('/project-tables', { method: 'POST', body: { id: crypto.randomUUID(), projectId, name: table.name, columns: table.columns, rows: table.rows } });
    patch((d) => ({ tables: [...d.tables, res.table], rows: [...d.rows, ...res.rows] }));
    made(res.table.id);
  });
  const bring = async (file: File) => {
    const table = tableFromCsv(file.name, await file.text());
    if (!table) return say(`${file.name} is empty or has more than ${MAX_ROWS.toLocaleString()} rows.`);
    await add(table);
    if (table.notes.length) say(table.notes.join(' '));
  };
  return (
    <div className="table-start">
      <span className="sub">{lead}</span>
      {TABLE_TEMPLATES.map((t) => <button key={t.name} className="btn" onClick={() => void add(t)}>{t.name === 'Table' ? 'Blank table' : t.name}</button>)}
      <label className="btn" title="In Notion, export the database as Markdown & CSV, then pick the CSV file">From Notion or a CSV file
        <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => { const f = e.target.files![0]; e.target.value = ''; if (f) void bring(f); }} />
      </label>
      {cancel && <button className="btn g" onClick={cancel}>Cancel</button>}
    </div>
  );
}

const filled = (cells: Record<string, Cell>) => Object.fromEntries(Object.entries(cells).filter(([, v]) => v !== null));

/** One table, seen through its saved views. */
export function TableView({ table: stored, data, project, today, patch, run, say, rowId, openRow, addTable }: Shared & { data: Pick<ProjectsData, 'rows' | 'files'>; table: ProjectTable; project: Project | null; addTable?: () => void }) {
  const [find, setFind] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [hidden, setHidden] = useState<string[]>([]); // deleted columns that can still be undone
  const latest = useRef(stored);
  useEffect(() => { latest.current = stored; }, [stored]);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const rows = data.rows.filter((r) => r.tableId === stored.id);
  const table = { ...stored, columns: stored.columns.filter((c) => !hidden.includes(c.id)) };
  const views = viewsOf(table);
  const view = views.find((v) => v.id === table.view) ?? views[0]!;
  const name = table.columns[0]!;
  const statuses = table.columns.filter((c) => c.type === 'status');
  const dates = table.columns.filter((c) => c.type === 'date');
  const status = view.as === 'board' ? statuses.find((c) => c.id === view.group) ?? statuses[0] : undefined;
  // The last date is usually the one still to come, such as "Next step" after "Applied on".
  const date = view.as === 'calendar' ? dates.find((c) => c.id === view.date) ?? dates.at(-1) : undefined;
  const columns = table.columns.filter((c) => c.id === name.id || !view.hidden.includes(c.id));
  const column = table.columns.find((c) => c.id === editing);
  const open = rows.find((r) => r.id === rowId);

  // One save at a time, so quick clicks reach the server in the order they were made. The page shows them right away.
  const later = (work: () => Promise<unknown>) => { const next = queue.current.then(() => run(work)); queue.current = next; return next; };
  const patchRow = (id: string, change: (r: TableRow) => Partial<TableRow>) => patch((d) => ({ rows: d.rows.map((r) => (r.id === id ? { ...r, ...change(r) } : r)) }));
  type RowBody = Partial<Pick<TableRow, 'cells' | 'sortOrder' | 'notePath'>>;
  const saveRow = (id: string, body: RowBody, back: RowBody) => {
    const apply = (b: RowBody) => patchRow(id, (r) => ({ ...b, cells: filled({ ...r.cells, ...b.cells }) }));
    apply(body);
    return later(async () => {
      try {
        const { updatedAt } = await api<TableRow>(`/table-rows/${id}`, { method: 'PATCH', body });
        patchRow(id, () => ({ updatedAt }));
      } catch (e) { apply(back); throw e; }
    });
  };
  const setCell = (r: TableRow, c: TableColumn, value: Cell, sortOrder?: number) => {
    const next = cellFor(c, value);
    const was = r.cells[c.id] ?? null;
    if (next === null && value !== null && value !== false && String(value).trim()) return say(`“${String(value).slice(0, 60)}” doesn’t fit in ${c.name}`);
    if (JSON.stringify(next) === JSON.stringify(was) && sortOrder === undefined) return;
    const go = { cells: { [c.id]: next }, ...(sortOrder !== undefined && { sortOrder }) };
    const back = { cells: { [c.id]: was }, ...(sortOrder !== undefined && { sortOrder: r.sortOrder }) };
    record(`Change ${nameOfRow(table, r)}`, () => saveRow(r.id, back, go), () => saveRow(r.id, go, back), { id: r.id, saved: saveRow(r.id, go, back) });
  };
  /** A new row takes on what the view filters by, so it doesn't disappear as soon as it is made. */
  const addRow = (own: Record<string, Cell>) => run(async () => {
    const from = view.filters.flatMap((f) => {
      const c = table.columns.find((x) => x.id === f.column);
      return c && f.values.length === 1 && ['status', 'tags', 'text', 'checkbox'].includes(c.type) ? [[c.id, cellFor(c, f.values[0]!)] as const] : [];
    });
    const row = await api<TableRow>(`/project-tables/${table.id}/rows`, { method: 'POST', body: { id: crypto.randomUUID(), cells: { ...Object.fromEntries(from), ...own }, sortOrder: Math.max(0, ...rows.map((r) => r.sortOrder)) + 1 } });
    patch((d) => ({ rows: [...d.rows, row] }));
    if (!rowsIn(view, table.columns, [row], today).length) say(`${nameOfRow(table, row)} was added, but this view’s filters hide it.`);
  });
  const removeRow = (r: TableRow) => {
    if (rowId === r.id) openRow(null);
    removeLater(nameOfRow(table, r), () => patch((d) => ({ rows: d.rows.filter((x) => x.id !== r.id) })), () => patch((d) => ({ rows: [...d.rows.filter((x) => x.id !== r.id), r] })), () => api(`/table-rows/${r.id}`, { method: 'DELETE' }), r.id);
  };
  const save = (body: Partial<Pick<ProjectTable, 'name' | 'columns' | 'view' | 'views'>>) => {
    const was = latest.current;
    const put = (t: Partial<ProjectTable>) => { latest.current = { ...latest.current, ...t }; patch((d) => ({ tables: d.tables.map((x) => (x.id === was.id ? { ...x, ...t } : x)) })); };
    if (!body.columns) put(body);
    return later(async () => {
      try {
        const res = await api<{ table: ProjectTable; rows: TableRow[] | null }>(`/project-tables/${was.id}`, { method: 'PATCH', body });
        if (!res.rows) return;
        put({ columns: res.table.columns });
        patch((d) => ({ rows: [...d.rows.filter((r) => r.tableId !== was.id), ...res.rows!] }));
      } catch (e) {
        if (!body.columns) put(Object.fromEntries(Object.keys(body).map((k) => [k, was[k as keyof ProjectTable]])));
        throw e;
      }
    });
  };
  const setView = (change: Partial<TableViewSettings>) => void save({ views: viewsOf(latest.current).map((v) => (v.id === view.id ? { ...v, ...change } : v)) });
  const removeTable = () => {
    openRow(null);
    removeLater(`table ${table.name}`, () => patch((d) => ({ tables: d.tables.filter((t) => t.id !== table.id) })), () => patch((d) => ({ tables: [...d.tables.filter((t) => t.id !== table.id), stored] })), () => api(`/project-tables/${table.id}`, { method: 'DELETE' }));
  };
  // A deleted column stays in what is saved until its undo time is over.
  const saveColumns = (next: TableColumn[]) => {
    const all = [...next];
    stored.columns.forEach((c, i) => { if (hidden.includes(c.id)) all.splice(i, 0, c); });
    return save({ columns: all });
  };
  const removeColumn = (c: TableColumn) => {
    setEditing(null);
    removeLater(`column ${c.name}`, () => setHidden((h) => [...h, c.id]), () => setHidden((h) => h.filter((x) => x !== c.id)), () => save({ columns: latest.current.columns.filter((x) => x.id !== c.id) }));
  };
  const addColumn = () => {
    const c: TableColumn = { id: newId(), name: 'New column', type: 'text' };
    void saveColumns([...table.columns, c]).then(() => setEditing(c.id));
  };
  const sortBy = (id: string) => setView({ sort: view.sort?.id !== id ? { id, down: false } : view.sort.down ? null : { id, down: true } });

  const tools: CellTools = {
    files: data.files,
    addOption: (c, r, label) => {
      const options = c.options ?? [];
      const there = options.find((o) => o.name.toLowerCase() === label.toLowerCase());
      const o = there ?? { id: newId(), name: label, color: PROJECT_COLORS[(options.length * 3) % PROJECT_COLORS.length]! };
      const held = r.cells[c.id];
      const pick = (to: TableColumn) => setCell(r, to, c.type === 'tags' ? [...(Array.isArray(held) ? held : []), o.id] : o.id);
      if (there) return pick(c);
      if (options.length >= 30) return say(`${c.name} already has 30 choices.`);
      const next = { ...c, options: [...options, o] };
      void saveColumns(table.columns.map((x) => (x.id === c.id ? next : x))).then(() => pick(next));
    },
    addFiles: (c, r, list) => {
      for (const file of list) {
        void later(async () => {
          const res = await uploadFile<{ file: StoredFile; row: TableRow }>(`/table-rows/${r.id}/files?column=${c.id}`, file);
          patch((d) => ({ files: [...d.files, res.file], rows: d.rows.map((x) => (x.id === r.id ? res.row : x)) }));
        });
      }
    },
    dropFile: (c, r, f) => {
      const ids = (x: TableRow) => { const v = x.cells[c.id]; return Array.isArray(v) ? v.filter((id) => id !== f.id) : []; };
      const put = (list: (x: TableRow) => string[]) => patchRow(r.id, (x) => { const v = list(x); return { cells: filled({ ...x.cells, [c.id]: v.length ? v : null }) }; });
      removeLater(f.fileName, () => put(ids), () => put((x) => [...ids(x), f.id]), () => api(`/table-rows/${r.id}/files/${f.id}`, { method: 'DELETE' }), f.id);
    },
  };

  const shown = rowsIn(status ? { ...view, sort: null } : view, table.columns, rows, today, find, data.files);
  const by = !status && !date ? table.columns.find((c) => c.id === view.group) : undefined;
  const groups = by ? groupsOf(by, shown) : [{ id: '', name: '', color: undefined, rows: shown }];
  const totalText = (t: Total, c: TableColumn) => { const n = totalOf(t, c, shown, today); return `${TOTALS[t]} ${n === null ? '–' : typeof n === 'string' ? day(n) : t === 'count' ? n : showNumber(c, n)}`; };

  return (
    <>
      <div className="table-bar">
        <h2><InlineTitle value={table.name} label="Rename table" onSave={(n) => void save({ name: n.slice(0, 80) })} /></h2>
        <input type="search" className="field" aria-label={`Find in ${table.name}`} placeholder="Find" value={find} onChange={(e) => setFind(e.target.value)} />
        {addTable && <button className="btn g sm icon" aria-label="New table" title="New table" onClick={addTable}><Plus size={15} /></button>}
        <button className="btn g sm icon" aria-label={`Delete table ${table.name}`} title="Delete table" onClick={removeTable}><Trash2 size={14} /></button>
      </div>
      <ViewBar table={table} rows={rows} views={views} view={view} show={(id) => void save({ view: id })} change={setView} sortBy={sortBy} save={(next, id) => void save({ views: next, view: id })} />

      {column && !status && !date && <ColumnCard key={column.id} column={column} table={table} rows={rows} files={data.files} save={saveColumns} remove={() => removeColumn(column)} close={() => setEditing(null)} />}
      {open && (
        <Details key={open.id} label="Row details">
          <div className="page-head"><h2>{nameOfRow(table, open)}</h2>
            <button className="btn g sm icon" aria-label="Delete row" title="Delete" onClick={() => removeRow(open)}><Trash2 size={14} /></button>
            <button className="btn g sm icon" aria-label="Close" onClick={() => openRow(null)}><X size={16} /></button>
          </div>
          <div className="row-fields">{table.columns.map((c) => <div key={c.id}><span>{c.name}</span><CellInput column={c} row={open} label={c.name} set={(v) => setCell(open, c, v)} tools={tools} full /></div>)}</div>
          {project && <RowNote project={project} row={open} run={run} link={(notePath) => saveRow(open.id, { notePath }, { notePath: open.notePath })} make={async (url) => {
            const clean = (s: string) => s.replace(/[<>:"/\\|?*]/g, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '').slice(0, 100);
            const folder = vaultPath(clean(table.name)) ? clean(table.name) : 'Table';
            const note = clean(nameOfRow(table, open));
            const path = `${folder}/${vaultPath(note) ? note : 'Untitled'}.md`;
            const there = (e: { status?: number }) => { if (e.status !== 409) throw e; }; // already made: use it
            await api(`${url}/folders`, { method: 'POST', body: { path: folder } }).catch(there);
            await api<NoteText>(`${url}/file`, { method: 'PUT', body: { path, body: '', version: null } }).catch(there);
            return path;
          }} />}
        </Details>
      )}

      {status ? <TableBoard table={{ columns }} status={status} rows={shown} files={data.files} color={project?.color ?? 'lavender'} openRow={openRow} rowId={rowId} setCell={setCell} add={(o, title) => addRow({ [name.id]: title, [status.id]: o })} />
        : date ? <TableCalendar table={table} date={date} dates={dates} setDate={(id) => setView({ date: id })} rows={shown} today={today} openRow={openRow} rowId={rowId} setCell={setCell} add={(d, title) => addRow({ [name.id]: title, [date.id]: d })} /> : (
        <div className="grid-wrap">
          {/* shortcut: every row is drawn; draw only the visible ones if a table ever holds many hundreds. */}
          <table className="grid">
            <thead><tr>
              {columns.map((c) => (
                <th key={c.id} aria-sort={view.sort?.id === c.id ? (view.sort.down ? 'descending' : 'ascending') : undefined}>
                  <span>
                    <button className="plain" title="Sort" onClick={() => sortBy(c.id)}>{c.name}{view.sort?.id === c.id && (view.sort.down ? <ArrowDown size={12} aria-hidden /> : <ArrowUp size={12} aria-hidden />)}</button>
                    <button className="btn g sm icon" aria-label={`Edit column ${c.name}`} title="Edit column" onClick={() => setEditing(editing === c.id ? null : c.id)}><Settings2 size={12} /></button>
                  </span>
                </th>
              ))}
              <th className="grid-add"><button className="btn g sm icon" aria-label="Add a column" title="Add a column" onClick={addColumn}><Plus size={14} /></button></th>
            </tr></thead>
            {groups.map((g) => (
              <tbody key={g.id} aria-label={by && g.name}>
                {by && <tr className="grid-group"><th colSpan={columns.length + 1} scope="rowgroup"><i className="cell-tag" style={g.color ? tint(g.color) : undefined}>{g.name}</i> {g.rows.length}</th></tr>}
                {g.rows.map((r) => (
                  <tr key={r.id} data-open={r.id === rowId || undefined}>
                    {columns.map((c, i) => (
                      <td key={c.id} data-type={c.type}>
                        <CellInput column={c} row={r} label={`${c.name} of ${nameOfRow(table, r)}`} set={(v) => setCell(r, c, v)} tools={tools} />
                        {i === 0 && <button className="btn g sm grid-open" aria-label={`Open ${nameOfRow(table, r)}`} onClick={() => openRow(r.id)}>Open</button>}
                      </td>
                    ))}
                    <td className="grid-add"><button className="btn g sm icon" aria-label={`Delete ${nameOfRow(table, r)}`} title="Delete" onClick={() => removeRow(r)}><Trash2 size={13} /></button></td>
                  </tr>
                ))}
              </tbody>
            ))}
            {rows.length > 0 && <tfoot><tr>
              {columns.map((c) => {
                const t = view.totals[c.id];
                const kinds = totalsFor(c.type);
                return <td key={c.id}>{kinds.length > 0 && <Choose label={`Total of ${c.name}`} className="grid-total" shown={t && kinds.includes(t) ? totalText(t, c) : 'Total'} value={t ?? ''} items={[...kinds.map((k) => ({ id: k, name: TOTALS[k] })), { id: '', name: 'None' }]}
                  set={(id) => setView({ totals: Object.fromEntries([...Object.entries(view.totals).filter(([k]) => k !== c.id), ...(id ? [[c.id, id as Total]] : [])]) })} />}</td>;
              })}
              <td />
            </tr></tfoot>}
          </table>
          {rows.length > 0 && !shown.length && <span className="sub">{find.trim() ? `Nothing matches “${find}”.` : 'This view’s filters hide every row.'}</span>}
          <AddRow label={`New ${name.name.toLowerCase()}`} add={(v) => addRow({ [name.id]: v })} />
        </div>
      )}
    </>
  );
}

function ColumnCard({ column: c, table, rows, files, save, remove, close }: { column: TableColumn; table: ProjectTable; rows: TableRow[]; files: StoredFile[]; save: (columns: TableColumn[]) => Promise<unknown>; remove: () => void; close: () => void }) {
  const at = table.columns.findIndex((x) => x.id === c.id);
  const change = (next: Partial<TableColumn>) => void save(table.columns.map((x) => (x.id === c.id ? { ...x, ...next } : x)));
  const move = (by: number) => { const list = [...table.columns]; list.splice(at + by, 0, list.splice(at, 1)[0]!); void save(list); };
  const [ask, setAsk] = useState<{ type: ColumnType; lost: number } | null>(null);
  const setType = (type: ColumnType, sure = false) => {
    // Turning a column into a status or tags keeps the words already used as its choices.
    const words = rows.flatMap((r) => { const v = textOf(c, r.cells[c.id], files); return type === 'tags' ? v.split(',') : [v]; }).map((v) => v.trim()).filter((v) => v && v.length <= 60);
    const used = [...new Set(words)].slice(0, 30);
    const options = c.options ?? used.map((name, i) => ({ id: newId(), name, color: PROJECT_COLORS[(i * 3) % PROJECT_COLORS.length]! }));
    const next = { type, money: undefined, options: type === 'status' || type === 'tags' ? options : undefined };
    const lost = rows.filter((r) => r.cells[c.id] !== undefined && refit(r.cells, [c], [{ ...c, ...next }])[c.id] === undefined).length;
    if (lost && !sure) return setAsk({ type, lost });
    setAsk(null);
    change(next);
  };
  const options = c.options ?? [];
  const inUse = (o: TableOption) => rows.some((r) => { const v = r.cells[c.id]; return Array.isArray(v) ? v.includes(o.id) : v === o.id; });
  const setOption = (o: TableOption, next: Partial<TableOption>) => change({ options: options.map((x) => (x.id === o.id ? { ...x, ...next } : x)) });
  return (
    <Details label={`Column ${c.name}`}>
      <div className="col-card">
        <label>Name<input className="field" defaultValue={c.name} key={c.name} maxLength={60} data-autofocus onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== c.name) change({ name: v }); }} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} /></label>
        <span style={{ flex: 1 }} />
        {at > 1 && <button className="btn g sm icon" aria-label="Move left" title="Move left" onClick={() => move(-1)}><ArrowLeft size={14} /></button>}
        {at > 0 && at < table.columns.length - 1 && <button className="btn g sm icon" aria-label="Move right" title="Move right" onClick={() => move(1)}><ArrowRight size={14} /></button>}
        {at > 0 && <button className="btn g sm" onClick={remove}><Trash2 size={13} /> Delete column</button>}
        <button className="btn g sm icon" aria-label="Close" onClick={close}><X size={15} /></button>
      </div>
      {at > 0 && (
        <div className="pills" role="group" aria-label="Type">
          {COLUMN_TYPES.map((t) => <button key={t} type="button" className="pill" aria-pressed={c.type === t} onClick={() => { if (c.type !== t) setType(t); }}>{COLUMN_LABELS[t]}</button>)}
        </div>
      )}
      {ask && (
        <div className="table-start" role="alert">
          <span>{ask.lost === 1 ? '1 value doesn’t' : `${ask.lost} values don’t`} fit in {COLUMN_LABELS[ask.type]} and would be cleared.</span>
          <button className="btn sm" onClick={() => setType(ask.type, true)}>Change and clear</button>
          <button className="btn g sm" onClick={() => setAsk(null)}>Keep as {COLUMN_LABELS[c.type]}</button>
        </div>
      )}
      {c.type === 'number' && (
        <div className="pills" role="group" aria-label="Show as">
          {[['Number', false], ['Money', true]].map(([name, money]) => <button key={String(name)} type="button" className="pill" aria-pressed={!!c.money === money} onClick={() => change({ money: money ? true : undefined })}>{name}</button>)}
        </div>
      )}
      {(c.type === 'status' || c.type === 'tags') && (
        <div className="col-options">
          {options.map((o) => (
            <span key={o.id}>
              <Choose label={`Colour of ${o.name}`} className="col-dot" dots style={{ background: `var(--${o.color})` }} value={o.color} set={(color) => setOption(o, { color })}
                items={PROJECT_COLORS.map((x) => ({ id: x, name: x, style: { background: `var(--${x})` } }))} />
              <InlineTitle value={o.name} label={`Rename ${o.name}`} onSave={(n) => setOption(o, { name: n.slice(0, 60) })} />
              <button className="btn g sm icon" aria-label={`Remove ${o.name}`} disabled={inUse(o)} title={inUse(o) ? 'Rows still use this one' : 'Remove'} onClick={() => change({ options: options.filter((x) => x.id !== o.id) })}><X size={12} /></button>
            </span>
          ))}
          {options.length < 30 && <AddRow label="New choice" add={async (n) => change({ options: [...options, { id: newId(), name: n.slice(0, 60), color: PROJECT_COLORS[(options.length * 3) % PROJECT_COLORS.length]! }] })} />}
        </div>
      )}
    </Details>
  );
}
