'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, CheckSquare, ExternalLink, Plus, Settings2, Trash2, X } from 'lucide-react';
import {
  cellFor, COLUMN_LABELS, COLUMN_TYPES, PROJECT_COLORS, refit, TABLE_TEMPLATES, vaultPath,
  type Cell, type ColumnType, type NoteText, type ProjectTable, type TableColumn, type TableOption, type TableRow,
} from '@lifeos/shared';
import { Details } from '@/components/Details';
import { InlineTitle } from '@/components/InlineTitle';
import { api } from '@/lib/client-api';
import { startDrag } from '@/lib/drag';
import { useKept } from '@/lib/kept';
import { record, removeLater } from '@/lib/undo';
import { RowNote } from './ProjectNotes';
import type { Ctx } from './ProjectsApp';

type Rows = { rowId: string | null; openRow: (id: string | null) => void };
type Sort = { id: string; down: boolean } | null;
const nameOfRow = (t: ProjectTable, r: TableRow) => String(r.cells[t.columns[0]!.id] ?? '') || 'Untitled';
const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(d.slice(0, 4) !== String(new Date().getFullYear()) && { year: 'numeric' }) });
const newId = () => crypto.randomUUID().slice(0, 8);

/** A project's own tables. Each can be read as a table or, when it has a status, as a board of the same rows. */
export function Tables({ data, project, patch, run, rowId, openRow, cancel }: Pick<Ctx, 'data' | 'project' | 'patch' | 'run'> & Rows & { cancel: () => void }) {
  const tables = data.tables.filter((t) => t.projectId === project.id);
  const [picked, setPicked] = useKept<string | null>('projects.table', null);
  const [adding, setAdding] = useState(false);
  const holds = data.rows.find((r) => r.id === rowId)?.tableId;
  const table = tables.find((t) => t.id === (holds ?? picked)) ?? tables[0];

  const add = (template: (typeof TABLE_TEMPLATES)[number]) => run(async () => {
    const row = await api<ProjectTable>('/project-tables', { method: 'POST', body: { id: crypto.randomUUID(), projectId: project.id, ...template } });
    patch((d) => ({ tables: [...d.tables, row] }));
    openRow(null);
    setPicked(row.id);
    setAdding(false);
  });
  const start = (
    <div className="table-start">
      <span className="sub">{tables.length ? 'Add a table:' : 'Track applications or anything else in a table that is also a board. Start with:'}</span>
      {TABLE_TEMPLATES.map((t) => <button key={t.name} className="btn" onClick={() => void add(t)}>{t.name === 'Table' ? 'Blank table' : t.name}</button>)}
      {(adding || !tables.length) && <button className="btn g" onClick={() => { setAdding(false); cancel(); }}>Cancel</button>}
    </div>
  );
  if (!table) return start;
  return (
    <>
      {tables.length > 1 && <div className="table-tabs">
        {tables.map((t) => <button key={t.id} className="btn g sm" aria-pressed={t.id === table.id} onClick={() => { openRow(null); setPicked(t.id); }}>{t.name}</button>)}
      </div>}
      {adding && start}
      <TableView key={table.id} table={table} rows={data.rows.filter((r) => r.tableId === table.id)} data={data} project={project} patch={patch} run={run} rowId={rowId} openRow={openRow} addTable={() => setAdding(true)} />
    </>
  );
}

function TableView({ table: stored, rows, project, patch, run, rowId, openRow, addTable }: Pick<Ctx, 'data' | 'project' | 'patch' | 'run'> & Rows & { table: ProjectTable; rows: TableRow[]; addTable: () => void }) {
  const [sort, setSort] = useKept<Sort>(`table.${stored.id}.sort`, null);
  const [find, setFind] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [hidden, setHidden] = useState<string[]>([]); // deleted columns that can still be undone
  const latest = useRef(stored);
  useEffect(() => { latest.current = stored; }, [stored]);
  const table = { ...stored, columns: stored.columns.filter((c) => !hidden.includes(c.id)) };
  const name = table.columns[0]!;
  const status = table.columns.find((c) => c.type === 'status');
  const board = table.view === 'board' && status;
  const column = table.columns.find((c) => c.id === editing);
  const open = rows.find((r) => r.id === rowId);
  const text = (c: TableColumn, r: TableRow) => (c.type === 'status' ? c.options?.find((o) => o.id === r.cells[c.id])?.name ?? '' : String(r.cells[c.id] ?? ''));

  const swap = (row: TableRow) => patch((d) => ({ rows: d.rows.map((r) => (r.id === row.id ? row : r)) }));
  const saveRow = (id: string, body: Partial<Pick<TableRow, 'cells' | 'sortOrder' | 'notePath'>>) => run(async () => swap(await api<TableRow>(`/table-rows/${id}`, { method: 'PATCH', body })));
  const setCell = (r: TableRow, c: TableColumn, value: Cell, sortOrder?: number) => {
    if (cellFor(c, value) === (r.cells[c.id] ?? null) && sortOrder === undefined) return;
    const go = { cells: { [c.id]: value }, ...(sortOrder !== undefined && { sortOrder }) };
    const back = { cells: { [c.id]: r.cells[c.id] ?? null }, ...(sortOrder !== undefined && { sortOrder: r.sortOrder }) };
    record(`Change ${nameOfRow(table, r)}`, () => saveRow(r.id, back), () => saveRow(r.id, go), r.id);
    void saveRow(r.id, go);
  };
  const addRow = (cells: Record<string, Cell>) => run(async () => {
    const row = await api<TableRow>(`/project-tables/${table.id}/rows`, { method: 'POST', body: { id: crypto.randomUUID(), cells, sortOrder: Math.max(0, ...rows.map((r) => r.sortOrder)) + 1 } });
    patch((d) => ({ rows: [...d.rows, row] }));
  });
  const removeRow = (r: TableRow) => {
    if (rowId === r.id) openRow(null);
    removeLater(nameOfRow(table, r), () => patch((d) => ({ rows: d.rows.filter((x) => x.id !== r.id) })), () => patch((d) => ({ rows: [...d.rows.filter((x) => x.id !== r.id), r] })), () => api(`/table-rows/${r.id}`, { method: 'DELETE' }), r.id);
  };
  const save = (body: Partial<Pick<ProjectTable, 'name' | 'columns' | 'view'>>) => run(async () => {
    const res = await api<{ table: ProjectTable; rows: TableRow[] }>(`/project-tables/${table.id}`, { method: 'PATCH', body });
    patch((d) => ({ tables: d.tables.map((t) => (t.id === table.id ? res.table : t)), rows: [...d.rows.filter((r) => r.tableId !== table.id), ...res.rows] }));
  });
  const removeTable = () => {
    openRow(null);
    removeLater(`table ${table.name}`, () => patch((d) => ({ tables: d.tables.filter((t) => t.id !== table.id) })), () => patch((d) => ({ tables: [...d.tables.filter((t) => t.id !== table.id), table] })), () => api(`/project-tables/${table.id}`, { method: 'DELETE' }));
  };
  // A deleted column stays in what is saved until its undo time is over.
  const saveColumns = (columns: TableColumn[]) => {
    const all = [...columns];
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

  const words = find.toLowerCase().split(/\s+/).filter(Boolean);
  const sorted = table.columns.find((c) => c.id === sort?.id);
  const rank = (r: TableRow) => (sorted!.type === 'status' ? sorted!.options!.findIndex((o) => o.id === r.cells[sorted!.id]) : r.cells[sorted!.id]);
  const shown = rows
    .filter((r) => { const all = table.columns.map((c) => text(c, r)).join(' ').toLowerCase(); return words.every((w) => all.includes(w)); })
    .sort((a, b) => {
      if (!sorted || board) return a.sortOrder - b.sortOrder;
      const [x, y] = [a.cells[sorted.id] ?? null, b.cells[sorted.id] ?? null];
      if (x === null || y === null) return x === y ? a.sortOrder - b.sortOrder : x === null ? 1 : -1; // empty cells stay last
      const [p, q] = [rank(a)!, rank(b)!];
      return (typeof p === 'number' && typeof q === 'number' ? p - q : String(p).localeCompare(String(q), undefined, { numeric: true, sensitivity: 'base' })) * (sort!.down ? -1 : 1);
    });

  return (
    <>
      <div className="table-bar">
        <h2><InlineTitle value={table.name} label="Rename table" onSave={(n) => void save({ name: n })} /></h2>
        <input type="search" className="field" aria-label={`Find in ${table.name}`} placeholder="Find" value={find} onChange={(e) => setFind(e.target.value)} />
        <button className="btn g sm icon" aria-label="New table" title="New table" onClick={addTable}><Plus size={15} /></button>
        <button className="btn g sm icon" aria-label={`Delete table ${table.name}`} title="Delete table" onClick={removeTable}><Trash2 size={14} /></button>
        {status && (
          <div className="track" role="group" aria-label="How to show this table">
            {([['table', 'Table'], ['board', 'Board']] as const).map(([id, label]) => <button key={id} className="btn g sm" aria-pressed={table.view === id} onClick={() => void save({ view: id })}>{label}</button>)}
          </div>
        )}
      </div>

      {column && !board && <ColumnCard key={column.id} column={column} table={table} rows={rows} save={saveColumns} remove={() => removeColumn(column)} close={() => setEditing(null)} />}
      {open && (
        <Details key={open.id} label="Row details">
          <div className="page-head"><h2>{nameOfRow(table, open)}</h2>
            <button className="btn g sm icon" aria-label="Delete row" title="Delete" onClick={() => removeRow(open)}><Trash2 size={14} /></button>
            <button className="btn g sm icon" aria-label="Close" onClick={() => openRow(null)}><X size={16} /></button>
          </div>
          <div className="row-fields">{table.columns.map((c) => <div key={c.id}><span>{c.name}</span><CellInput column={c} row={open} label={c.name} set={(v) => setCell(open, c, v)} /></div>)}</div>
          <RowNote project={project} row={open} run={run} link={(notePath) => saveRow(open.id, { notePath })} make={async (url) => {
            const clean = (s: string) => s.replace(/[<>:"/\\|?*]/g, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '').slice(0, 100);
            const folder = vaultPath(clean(table.name)) ? clean(table.name) : 'Table';
            const note = clean(nameOfRow(table, open));
            const path = `${folder}/${vaultPath(note) ? note : 'Untitled'}.md`;
            const there = (e: { status?: number }) => { if (e.status !== 409) throw e; }; // already made: use it
            await api(`${url}/folders`, { method: 'POST', body: { path: folder } }).catch(there);
            await api<NoteText>(`${url}/file`, { method: 'PUT', body: { path, body: '', version: null } }).catch(there);
            return path;
          }} />
        </Details>
      )}

      {board ? <Board table={table} status={status} rows={shown} project={project} openRow={openRow} rowId={rowId} setCell={setCell} add={(o, title) => addRow({ [name.id]: title, [status.id]: o })} /> : (
        <div className="grid-wrap">
          {/* shortcut: every row is drawn; draw only the visible ones if a table ever holds many hundreds. */}
          <table className="grid">
            <thead><tr>
              {table.columns.map((c) => (
                <th key={c.id} aria-sort={sort?.id === c.id ? (sort.down ? 'descending' : 'ascending') : undefined}>
                  <span>
                    <button className="plain" title="Sort" onClick={() => setSort(sort?.id !== c.id ? { id: c.id, down: false } : sort.down ? null : { id: c.id, down: true })}>{c.name}{sort?.id === c.id && (sort.down ? <ArrowDown size={12} aria-hidden /> : <ArrowUp size={12} aria-hidden />)}</button>
                    <button className="btn g sm icon" aria-label={`Edit column ${c.name}`} title="Edit column" onClick={() => setEditing(editing === c.id ? null : c.id)}><Settings2 size={12} /></button>
                  </span>
                </th>
              ))}
              <th className="grid-add"><button className="btn g sm icon" aria-label="Add a column" title="Add a column" onClick={addColumn}><Plus size={14} /></button></th>
            </tr></thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} data-open={r.id === rowId || undefined}>
                  {table.columns.map((c, i) => (
                    <td key={c.id} data-type={c.type}>
                      <CellInput column={c} row={r} label={`${c.name} of ${nameOfRow(table, r)}`} set={(v) => setCell(r, c, v)} />
                      {i === 0 && <button className="btn g sm grid-open" aria-label={`Open ${nameOfRow(table, r)}`} onClick={() => openRow(r.id)}>Open</button>}
                    </td>
                  ))}
                  <td className="grid-add"><button className="btn g sm icon" aria-label={`Delete ${nameOfRow(table, r)}`} title="Delete" onClick={() => removeRow(r)}><Trash2 size={13} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <AddRow label={`New ${name.name.toLowerCase()}`} add={(v) => addRow({ [name.id]: v })} />
          {!!words.length && !shown.length && <span className="sub">Nothing matches “{find}”.</span>}
        </div>
      )}
    </>
  );
}

function AddRow({ label, add }: { label: string; add: (name: string) => Promise<void> }) {
  const [text, setText] = useState('');
  return (
    <form className="grid-new" onSubmit={(e) => { e.preventDefault(); const v = text.trim(); if (v) { setText(''); void add(v); } }}>
      <Plus size={14} aria-hidden /><input aria-label={label} placeholder={label} maxLength={300} value={text} onChange={(e) => setText(e.target.value)} />
    </form>
  );
}

/** One cell, edited where it is. It saves when you leave it or press Enter; Escape puts the old value back. */
function CellInput({ column: c, row, label, set }: { column: TableColumn; row: TableRow; label: string; set: (v: Cell) => void }) {
  const value = row.cells[c.id] ?? null;
  if (c.type === 'checkbox') return <input type="checkbox" aria-label={label} checked={value === true} onChange={(e) => set(e.target.checked || null)} />;
  if (c.type === 'status') {
    const option = c.options?.find((o) => o.id === value);
    return (
      <Choose label={label} className="cell-status" style={option && tint(option.color)} shown={option?.name ?? '–'} value={option?.id ?? ''} set={(id) => set(id || null)}
        items={[...(c.options ?? []).map((o) => ({ id: o.id, name: o.name, style: tint(o.color) })), { id: '', name: 'None' }]} />
    );
  }
  return (
    <>
      <input key={String(value)} className="cell" aria-label={label} type={c.type === 'date' ? 'date' : 'text'} inputMode={c.type === 'number' ? 'decimal' : undefined} defaultValue={value === null ? '' : String(value)} data-empty={value === null || undefined}
        onBlur={(e) => { const v = e.target.value; if (v !== String(value ?? '')) { if (v.trim() && cellFor(c, v) === null) e.target.value = String(value ?? ''); set(v.trim() ? v : null); } }}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = String(value ?? ''); e.currentTarget.blur(); } }} />
      {c.type === 'link' && value && <a className="btn g sm icon" href={String(value)} target="_blank" rel="noreferrer noopener" aria-label={`Open ${label}`}><ExternalLink size={12} /></a>}
    </>
  );
}

const tint = (color: string): React.CSSProperties => ({ background: `color-mix(in srgb, var(--${color}) 28%, transparent)` });

/** A coloured tag or dot that opens all of its choices, each drawn the way it will look. */
function Choose({ label, className, shown, style, items, value, set, dots }: { label: string; className: string; shown?: string; style?: React.CSSProperties; items: { id: string; name: string; style?: React.CSSProperties }[]; value: string; set: (id: string) => void; dots?: boolean }) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  // In the top layer, because the table scrolls sideways and would cut it off.
  useEffect(() => {
    if (!open) return;
    const [b, l] = [button.current!.getBoundingClientRect(), list.current!];
    l.style.left = `${Math.max(8, Math.min(b.left, window.innerWidth - l.offsetWidth - 8))}px`;
    l.style.top = `${b.bottom + 4 + l.offsetHeight > window.innerHeight ? Math.max(8, b.top - 4 - l.offsetHeight) : b.bottom + 4}px`;
    (l.querySelector<HTMLElement>('[aria-checked="true"]') ?? l.querySelector('button'))?.focus();
    const close = (e: Event) => { if (!l.contains(e.target as Node)) l.hidePopover(); };
    window.addEventListener('scroll', close, true);
    return () => window.removeEventListener('scroll', close, true);
  }, [open]);
  const step = (e: React.KeyboardEvent) => {
    const by = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    const all = [...list.current!.querySelectorAll('button')];
    all[(all.indexOf(document.activeElement as HTMLButtonElement) + by + all.length) % all.length]!.focus();
  };
  return (
    <>
      <button ref={button} type="button" className={className} style={style} aria-label={shown ? `${label}: ${shown === '–' ? 'none' : shown}` : label} aria-haspopup="menu" aria-expanded={open} popoverTarget={id}>{shown}</button>
      <div ref={list} id={id} popover="auto" role="menu" aria-label={label} className={dots ? 'choose dots' : 'choose'} onToggle={(e) => setOpen(e.newState === 'open')} onKeyDown={step}>
        {open && items.map((i) => <button key={i.id} type="button" role="menuitemradio" aria-checked={i.id === value} aria-label={i.name} title={dots ? i.name : undefined} style={i.style} onClick={() => { list.current!.hidePopover(); if (i.id !== value) set(i.id); }}>{!dots && i.name}</button>)}
      </div>
    </>
  );
}

function ColumnCard({ column: c, table, rows, save, remove, close }: { column: TableColumn; table: ProjectTable; rows: TableRow[]; save: (columns: TableColumn[]) => Promise<void>; remove: () => void; close: () => void }) {
  const at = table.columns.findIndex((x) => x.id === c.id);
  const change = (next: Partial<TableColumn>) => void save(table.columns.map((x) => (x.id === c.id ? { ...x, ...next } : x)));
  const move = (by: number) => { const list = [...table.columns]; list.splice(at + by, 0, list.splice(at, 1)[0]!); void save(list); };
  const [ask, setAsk] = useState<{ type: ColumnType; lost: number } | null>(null);
  const setType = (type: ColumnType, sure = false) => {
    // Turning text into a status keeps the words already used as its choices.
    const used = [...new Set(rows.map((r) => String(r.cells[c.id] ?? '').trim()).filter((v) => v && v.length <= 60))].slice(0, 30);
    const next = { type, options: type === 'status' ? used.map((name, i) => ({ id: newId(), name, color: PROJECT_COLORS[(i * 3) % PROJECT_COLORS.length]! })) : undefined };
    const lost = rows.filter((r) => r.cells[c.id] !== undefined && refit(r.cells, [c], [{ ...c, ...next }])[c.id] === undefined).length;
    if (lost && !sure) return setAsk({ type, lost });
    setAsk(null);
    change(next);
  };
  const options = c.options ?? [];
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
      {c.type === 'status' && (
        <div className="col-options">
          {options.map((o) => (
            <span key={o.id}>
              <Choose label={`Colour of ${o.name}`} className="col-dot" dots style={{ background: `var(--${o.color})` }} value={o.color} set={(color) => setOption(o, { color })}
                items={PROJECT_COLORS.map((x) => ({ id: x, name: x, style: { background: `var(--${x})` } }))} />
              <InlineTitle value={o.name} label={`Rename ${o.name}`} onSave={(n) => setOption(o, { name: n.slice(0, 60) })} />
              <button className="btn g sm icon" aria-label={`Remove ${o.name}`} disabled={rows.some((r) => r.cells[c.id] === o.id)} title={rows.some((r) => r.cells[c.id] === o.id) ? 'Rows still use this one' : 'Remove'} onClick={() => change({ options: options.filter((x) => x.id !== o.id) })}><X size={12} /></button>
            </span>
          ))}
          {options.length < 30 && <AddRow label="New choice" add={async (n) => change({ options: [...options, { id: newId(), name: n.slice(0, 60), color: PROJECT_COLORS[(options.length * 3) % PROJECT_COLORS.length]! }] })} />}
        </div>
      )}
    </Details>
  );
}

function Board({ table, status, rows, project, rowId, openRow, setCell, add }: Rows & { table: ProjectTable; status: TableColumn; rows: TableRow[]; project: Ctx['project']; setCell: (r: TableRow, c: TableColumn, v: Cell, sortOrder?: number) => void; add: (option: string | null, title: string) => Promise<void> }) {
  const [adding, setAdding] = useState<string | null>(null);
  const lists = [...(status.options ?? []).map((o) => ({ ...o, rows: rows.filter((r) => r.cells[status.id] === o.id) }))];
  const none = rows.filter((r) => !r.cells[status.id]);
  const facts = table.columns.slice(1).filter((c) => c.id !== status.id);
  const place = (r: TableRow, target: HTMLElement | null, y: number) => {
    if (!target) return;
    const cards = [...target.querySelectorAll<HTMLElement>('.kc')].filter((c) => c.dataset.id !== r.id);
    const i = cards.findIndex((c) => { const b = c.getBoundingClientRect(); return y < b.top + b.height / 2; });
    const order = (n: number) => rows.find((x) => x.id === cards[n]?.dataset.id)?.sortOrder;
    const [before, after] = i < 0 ? [order(cards.length - 1), undefined] : [order(i - 1), order(i)];
    setCell(r, status, target.dataset.option || null, before === undefined ? (after ?? 1) - 1 : after === undefined ? before + 1 : (before + after) / 2);
  };
  const step = (r: TableRow, e: React.KeyboardEvent) => {
    if (!e.altKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    e.preventDefault();
    const next = lists[lists.findIndex((l) => l.id === r.cells[status.id]) + (e.key === 'ArrowRight' ? 1 : -1)];
    if (next) setCell(r, status, next.id);
  };
  return (
    <div className="board" style={{ gridTemplateColumns: `repeat(${lists.length + (none.length ? 1 : 0)}, minmax(170px, 1fr))`, '--board': `var(--${project.color})` } as React.CSSProperties}>
      {[...(none.length ? [{ id: '', name: 'No status', rows: none }] : []), ...lists].map((l) => (
        <section key={l.id} className="column" aria-label={l.name} data-option={l.id}>
          <div className="column-body">
            <h3>{l.name}</h3>
            <button className="btn g sm icon new-card-btn" aria-label={`New card in ${l.name}`} title="New card" onClick={() => setAdding(l.id)}><Plus size={16} /></button>
            {adding === l.id && <form className="new-card" onSubmit={(e) => { e.preventDefault(); const v = String(new FormData(e.currentTarget).get('name')).trim(); setAdding(null); if (v) void add(l.id || null, v); }}>
              <input name="name" autoFocus aria-label="Card name" placeholder="Name this card" maxLength={300} onBlur={(e) => e.target.form?.requestSubmit()} onKeyDown={(e) => { if (e.key === 'Escape') { e.currentTarget.value = ''; setAdding(null); } }} />
            </form>}
            {l.rows.map((r) => (
              <div key={r.id} className="kc" data-id={r.id} aria-current={r.id === rowId} onPointerDown={(e) => startDrag(e, { zone: '.column', onDrop: (target, ev) => place(r, target, ev.clientY) })} onClick={() => openRow(r.id)}>
                <button className="plain" onKeyDown={(e) => step(r, e)} aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight">{nameOfRow(table, r)}</button>
                <span className="kc-facts">{facts.filter((c) => r.cells[c.id] !== undefined && c.type !== 'link').slice(0, 3).map((c) => <span key={c.id} title={c.name}>{c.type === 'checkbox' ? <><CheckSquare size={12} aria-hidden /> {c.name}</> : c.type === 'date' ? `${c.name} ${day(String(r.cells[c.id]))}` : c.type === 'status' ? c.options?.find((o) => o.id === r.cells[c.id])?.name : String(r.cells[c.id]).slice(0, 60)}</span>)}</span>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
