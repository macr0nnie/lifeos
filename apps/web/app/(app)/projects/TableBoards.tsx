'use client';
import { useState } from 'react';
import { CheckSquare, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { addDays, addMonths, showNumber, textOf, weekOf, type Cell, type IsoDate, type ProjectTable, type StoredFile, type TableColumn, type TableRow } from '@lifeos/shared';
import { useCalendarSettings } from '@/lib/calendar-settings';
import { startDrag } from '@/lib/drag';
import { useKept } from '@/lib/kept';
import { day, nameOfRow, tint } from './TableCells';

export type OpenRow = { rowId: string | null; openRow: (id: string | null) => void };

/** The rows as cards under each choice of a status. */
export function TableBoard({ table, status, rows, files, color, rowId, openRow, setCell, add }: OpenRow & { table: Pick<ProjectTable, 'columns'>; status: TableColumn; rows: TableRow[]; files: StoredFile[]; color: string; setCell: (r: TableRow, c: TableColumn, v: Cell, sortOrder?: number) => void; add: (option: string | null, title: string) => Promise<unknown> }) {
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
    <div className="board" style={{ gridTemplateColumns: `repeat(${lists.length + (none.length ? 1 : 0)}, minmax(170px, 1fr))`, '--board': `var(--${color})` } as React.CSSProperties}>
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
                <span className="kc-facts">{facts.filter((c) => r.cells[c.id] !== undefined && !['link', 'edited'].includes(c.type)).slice(0, 3).map((c) => <span key={c.id} title={c.name}>{c.type === 'checkbox' ? <><CheckSquare size={12} aria-hidden /> {c.name}</> : c.type === 'date' ? `${c.name} ${day(String(r.cells[c.id]))}` : c.type === 'number' ? showNumber(c, Number(r.cells[c.id])) : textOf(c, r.cells[c.id], files).slice(0, 60)}</span>)}</span>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

/** The rows on the days of one of their dates. Drag one to another day, or open it to type the date. */
export function TableCalendar({ table, date, dates, setDate, rows, today, rowId, openRow, setCell, add }: OpenRow & {
  table: Pick<ProjectTable, 'columns'> & { id: string }; date: TableColumn; dates: TableColumn[]; setDate: (id: string) => void; rows: TableRow[]; today: IsoDate;
  setCell: (r: TableRow, c: TableColumn, v: Cell) => void; add: (date: IsoDate, title: string) => Promise<unknown>;
}) {
  const { settings } = useCalendarSettings();
  const [month, setMonth] = useKept(`table.${table.id}.month`, `${today.slice(0, 8)}01`);
  const [adding, setAdding] = useState<IsoDate | null>(null);
  const status = table.columns.find((c) => c.type === 'status');
  const color = (r: TableRow) => status?.options?.find((o) => o.id === r.cells[status.id])?.color ?? 'overlay1';
  const last = addDays(addMonths(month, 1), -1);
  const days: IsoDate[] = [];
  for (let d = weekOf(month, settings.weekStart)[0]!; d <= last || days.length % 7; d = addDays(d, 1)) days.push(d);
  const undated = rows.filter((r) => !r.cells[date.id]).length;
  const show = (d: IsoDate, o: Intl.DateTimeFormatOptions) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, o);
  return (
    <div className="tcal">
      <div className="tcal-head">
        <h3>{show(month, { month: 'long', year: 'numeric' })}</h3>
        <button className="btn g sm icon" aria-label="Earlier month" onClick={() => setMonth(addMonths(month, -1))}><ChevronLeft size={15} /></button>
        <button className="btn g sm icon" aria-label="Later month" onClick={() => setMonth(addMonths(month, 1))}><ChevronRight size={15} /></button>
        <span className="track" role="group" aria-label="Date to show">
          {dates.length > 1 ? dates.map((c) => <button key={c.id} className="btn g sm" aria-pressed={c.id === date.id} onClick={() => setDate(c.id)}>{c.name}</button>) : <span className="sub">Showing {date.name}</span>}
        </span>
      </div>
      <div className="tcal-days">
        {days.slice(0, 7).map((d) => <b key={d} aria-hidden>{show(d, { weekday: 'short' })}</b>)}
        {days.map((d) => (
          <div key={d} role="group" className="tcal-day" data-date={d} data-outside={d.slice(0, 7) !== month.slice(0, 7) || undefined} aria-label={show(d, { day: 'numeric', month: 'long' })} aria-current={d === today ? 'date' : undefined}>
            <span>{Number(d.slice(8))}<button className="btn g sm icon" aria-label={`New on ${show(d, { day: 'numeric', month: 'long' })}`} title="New" onClick={() => setAdding(d)}><Plus size={12} /></button></span>
            {adding === d && <input className="field" autoFocus aria-label="Name" maxLength={300} onBlur={(e) => { const v = e.target.value.trim(); setAdding(null); if (v) void add(d, v); }}
              onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = ''; setAdding(null); } }} />}
            {rows.filter((r) => r.cells[date.id] === d).map((r) => (
              <button key={r.id} className="tcal-row" style={tint(color(r))} aria-current={r.id === rowId || undefined} onClick={() => openRow(r.id)}
                onPointerDown={(e) => startDrag(e, { zone: '.tcal-day', onDrop: (to) => { if (to) setCell(r, date, to.dataset.date!); } })}>{nameOfRow(table, r)}</button>
            ))}
          </div>
        ))}
      </div>
      {undated > 0 && <span className="sub">{undated} without a date in {date.name}</span>}
    </div>
  );
}
