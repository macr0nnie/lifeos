'use client';
import { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2, X } from 'lucide-react';
import { filterChoices, GROUPABLE, makeView, VIEW_KINDS, type ProjectTable, type TableFilter, type TableRow, type TableViewSettings, type ViewKind } from '@lifeos/shared';
import { record } from '@/lib/undo';
import { newId, tint } from './TableCells';

type Panel = 'filter' | 'sort' | 'group' | 'columns' | 'view' | 'new' | null;

/** A table's saved views, and what the open one filters, sorts, groups and hides. */
export function ViewBar({ table, rows, views, view, show, change, sortBy, save }: {
  table: ProjectTable; rows: TableRow[]; views: TableViewSettings[]; view: TableViewSettings;
  show: (id: string) => void; change: (c: Partial<TableViewSettings>) => void; sortBy: (id: string) => void; save: (views: TableViewSettings[], open: string) => void;
}) {
  const [panel, setPanel] = useState<Panel>(null);
  const [kind, setKind] = useState<ViewKind>('table');
  const kinds = (Object.keys(VIEW_KINDS) as ViewKind[]).filter((k) => k === 'table' || table.columns.some((c) => c.type === (k === 'board' ? 'status' : 'date')));
  const groupable = table.columns.slice(1).filter((c) => (view.as === 'board' ? c.type === 'status' : GROUPABLE.includes(c.type)));
  const filters = view.filters.flatMap((f) => { const c = table.columns.find((x) => x.id === f.column); return c ? [{ ...f, c }] : []; });
  const unfiltered = table.columns.filter((c) => c.type !== 'edited' && !filters.some((f) => f.column === c.id));
  const setFilter = (column: string, next: Partial<TableFilter> | null) => change({ filters: view.filters.flatMap((f) => (f.column !== column ? [f] : next ? [{ ...f, ...next }] : [])) });
  const toggle = (p: Panel) => setPanel(panel === p ? null : p);
  const button = (p: Panel, label: string, on: boolean) => <button className="btn g sm" aria-expanded={panel === p} data-on={on || undefined} onClick={() => toggle(p)}>{label}</button>;
  const pills = (label: string, items: { id: string; name: React.ReactNode; on: boolean; pick: () => void }[]) => (
    <div className="pills" role="group" aria-label={label}><b>{label}</b>{items.map((i) => <button key={i.id} type="button" className="pill" aria-pressed={i.on} onClick={i.pick}>{i.name}</button>)}</div>
  );
  const number = (f: TableFilter, side: 'min' | 'max', label: string) => (
    <label>{label}<input className="field" inputMode="decimal" key={f[side]} defaultValue={f[side]} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      onBlur={(e) => { const text = e.target.value.replace(/[$,\s]/g, ''); const n = text && Number.isFinite(Number(text)) ? Number(text) : undefined; if (n !== f[side]) setFilter(f.column, { [side]: n }); }} /></label>
  );
  const remove = () => {
    const left = views.filter((v) => v.id !== view.id);
    record(`Delete view ${view.name}`, () => save(views, view.id), () => save(left, left[0]!.id));
    save(left, left[0]!.id);
    setPanel(null);
  };

  return (
    <>
      <div className="view-bar">
        <div role="group" aria-label="Views">
          {views.map((v) => <button key={v.id} className="view-tab" aria-pressed={v.id === view.id} onClick={() => { if (v.id !== view.id) { setPanel(null); show(v.id); } }}>{v.name}</button>)}
          <button className="view-tab" aria-expanded={panel === 'new'} onClick={() => { setKind('table'); toggle('new'); }}><Plus size={13} aria-hidden /> View</button>
        </div>
        <div role="group" aria-label="This view">
          {button('filter', 'Filter', filters.length > 0)}
          {view.as === 'table' && button('sort', 'Sort', !!view.sort)}
          {(view.as === 'table' ? groupable.length > 0 : view.as === 'board' && groupable.length > 1) && button('group', 'Group', !!view.group)}
          {view.as !== 'calendar' && button('columns', 'Columns', view.hidden.length > 0)}
          {button('view', 'Edit view', false)}
        </div>
      </div>
      {(filters.length > 0 || (panel && panel !== 'new')) && (
        <div className="view-panel">
          {filters.map((f) => (
            <div key={f.column} className="pills" role="group" aria-label={`${f.c.name} is`}>
              <b>{f.c.name} is</b>
              {filterChoices(f.c, rows).map((x) => (
                <button key={x.id} type="button" className={x.color ? 'pill tinted' : 'pill'} style={x.color ? tint(x.color) : undefined} aria-pressed={f.values.includes(x.id)}
                  onClick={() => setFilter(f.column, { values: f.values.includes(x.id) ? f.values.filter((v) => v !== x.id) : [...f.values, x.id] })}>{x.name}</button>
              ))}
              {f.c.type === 'number' && <>{number(f, 'min', 'From')}{number(f, 'max', 'to')}</>}
              <button className="btn g sm icon" aria-label={`Remove the ${f.c.name} filter`} title="Remove filter" onClick={() => setFilter(f.column, null)}><X size={13} /></button>
            </div>
          ))}
          {panel === 'filter' && unfiltered.length > 0 && pills('Filter by', unfiltered.map((c) => ({ id: c.id, name: c.name, on: false, pick: () => { change({ filters: [...view.filters, { column: c.id, values: [] }] }); setPanel(null); } })))}
          {panel === 'sort' && pills('Sort by', table.columns.map((c) => ({ id: c.id, on: view.sort?.id === c.id, pick: () => sortBy(c.id), name: <>{c.name}{view.sort?.id === c.id && (view.sort.down ? <ArrowDown size={12} aria-label="down" /> : <ArrowUp size={12} aria-label="up" />)}</> })))}
          {panel === 'group' && pills('Group by', [...(view.as === 'table' ? [{ id: '', name: 'Nothing', on: !view.group, pick: () => change({ group: null }) }] : []), ...groupable.map((c, i) => ({ id: c.id, name: c.name, on: view.group === c.id || (view.as === 'board' && !view.group && !i), pick: () => change({ group: c.id }) }))])}
          {panel === 'columns' && pills('Show', table.columns.slice(1).map((c) => { const off = view.hidden.includes(c.id); return { id: c.id, name: c.name, on: !off, pick: () => change({ hidden: off ? view.hidden.filter((x) => x !== c.id) : [...view.hidden, c.id] }) }; }))}
          {panel === 'view' && (
            <div className="pills" role="group" aria-label="Edit view">
              <input className="field" aria-label="View name" key={view.id + view.name} defaultValue={view.name} maxLength={60} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== view.name) change({ name: v }); }} />
              {kinds.map((k) => <button key={k} type="button" className="pill" aria-pressed={view.as === k} onClick={() => change({ as: k, group: null })}>{VIEW_KINDS[k]}</button>)}
              {views.length > 1 && <button className="btn g sm" onClick={remove}><Trash2 size={13} /> Delete view</button>}
            </div>
          )}
        </div>
      )}
      {panel === 'new' && (
        <form className="view-panel" aria-label="New view" onSubmit={(e) => {
          e.preventDefault();
          const v = makeView(newId(), String(new FormData(e.currentTarget).get('name')).trim() || VIEW_KINDS[kind], kind);
          save([...views, v], v.id);
          setPanel(null);
        }}>
          <div className="pills" role="group" aria-label="New view">
            <input className="field" name="name" autoFocus aria-label="View name" placeholder="Name this view" maxLength={60} />
            {kinds.map((k) => <button key={k} type="button" className="pill" aria-pressed={kind === k} onClick={() => setKind(k)}>{VIEW_KINDS[k]}</button>)}
            <button className="btn p sm" type="submit">Add</button>
            <button className="btn g sm" type="button" onClick={() => setPanel(null)}>Cancel</button>
          </div>
        </form>
      )}
    </>
  );
}
