'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { ExternalLink, Mail, Phone, Plus, X } from 'lucide-react';
import { cellFor, showNumber, textOf, type Cell, type ProjectTable, type StoredFile, type TableColumn, type TableOption, type TableRow } from '@lifeos/shared';

export const nameOfRow = (t: Pick<ProjectTable, 'columns'>, r: TableRow) => String(r.cells[t.columns[0]!.id] ?? '') || 'Untitled';
export const newId = () => crypto.randomUUID().slice(0, 8);
export const tint = (color: string): React.CSSProperties => ({ background: `color-mix(in srgb, var(--${color}) 28%, transparent)` });
export const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(d.slice(0, 4) !== String(new Date().getFullYear()) && { year: 'numeric' }) });

/** What a cell can do besides hold a value. */
export interface CellTools {
  files: StoredFile[];
  addOption: (c: TableColumn, r: TableRow, name: string) => void;
  addFiles: (c: TableColumn, r: TableRow, files: File[]) => void;
  dropFile: (c: TableColumn, r: TableRow, file: StoredFile) => void;
}

export function AddRow({ label, add }: { label: string; add: (name: string) => unknown }) {
  const [text, setText] = useState('');
  return (
    <form className="grid-new" onSubmit={(e) => { e.preventDefault(); const v = text.trim(); if (v) { setText(''); void add(v); } }}>
      <Plus size={14} aria-hidden /><input aria-label={label} placeholder={label} maxLength={300} value={text} onChange={(e) => setText(e.target.value)} />
    </form>
  );
}

/** One cell, edited where it is. It saves when you leave it or press Enter; Escape puts the old value back. `full` has room to remove files. */
export function CellInput({ column: c, row, label, set, tools, full }: { column: TableColumn; row: TableRow; label: string; set: (v: Cell) => void; tools: CellTools; full?: boolean }) {
  const value = row.cells[c.id] ?? null;
  if (c.type === 'edited') return <span className="cell-edited">{new Date(row.updatedAt).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span>;
  if (c.type === 'checkbox') return <input type="checkbox" aria-label={label} checked={value === true} onChange={(e) => set(e.target.checked || null)} />;
  if (c.type === 'files') return <FilesCell column={c} row={row} label={label} tools={tools} full={full} />;
  if (c.type === 'status') {
    const option = c.options?.find((o) => o.id === value);
    return (
      <Choose label={label} className="cell-status" style={option && tint(option.color)} shown={option?.name ?? '–'} value={option?.id ?? ''} set={(id) => set(id || null)} add={{ label: 'New choice', run: (n) => tools.addOption(c, row, n) }}
        items={[...optionItems(c.options), { id: '', name: 'None' }]} />
    );
  }
  if (c.type === 'tags') {
    const held = Array.isArray(value) ? value : [];
    return (
      <Choose label={label} className="cell-tags" shown={textOf(c, value) || '–'} value={held} set={(id) => set(held.includes(id) ? held.filter((x) => x !== id) : [...held, id])} add={{ label: 'New tag', run: (n) => tools.addOption(c, row, n) }} items={optionItems(c.options)}>
        {held.map((id) => { const o = c.options?.find((x) => x.id === id); return o && <i key={id} className="cell-tag" style={tint(o.color)}>{o.name}</i>; })}
      </Choose>
    );
  }
  const text = value === null ? '' : typeof value === 'number' && c.money ? showNumber(c, value) : String(value);
  const link = value === null ? null : c.type === 'link' ? { href: text, Icon: ExternalLink } : c.type === 'email' ? { href: `mailto:${text}`, Icon: Mail } : c.type === 'phone' ? { href: `tel:${text.replace(/[^+\d]/g, '')}`, Icon: Phone } : null;
  return (
    <>
      <input key={text} className="cell" aria-label={label} type={c.type === 'date' ? 'date' : 'text'} inputMode={({ number: 'decimal', email: 'email', phone: 'tel', link: 'url' } as const)[c.type as 'number']} defaultValue={text} data-empty={value === null || undefined}
        onBlur={(e) => { const v = e.target.value; if (v !== text) { if (v.trim() && cellFor(c, v) === null) e.target.value = text; set(v.trim() ? v : null); } }}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = text; e.currentTarget.blur(); } }} />
      {link && <a className="btn g sm icon" href={link.href} target={c.type === 'link' ? '_blank' : undefined} rel="noreferrer noopener" aria-label={`Open ${label}`}><link.Icon size={12} /></a>}
    </>
  );
}

const optionItems = (options: TableOption[] = []) => options.map((o) => ({ id: o.id, name: o.name, style: tint(o.color) }));

function FilesCell({ column, row, label, tools, full }: { column: TableColumn; row: TableRow; label: string; tools: CellTools; full?: boolean }) {
  const ids = row.cells[column.id];
  const files = Array.isArray(ids) ? ids.flatMap((id) => tools.files.find((f) => f.id === id) ?? []) : [];
  return (
    <span className="cell-files">
      {files.map((f) => (
        <span key={f.id}>
          <a href={`/api/v1/files/${f.id}`} target="_blank" rel="noreferrer">{f.fileName}</a>
          {full && <button className="btn g sm icon" aria-label={`Remove ${f.fileName}`} title="Remove" onClick={() => tools.dropFile(column, row, f)}><X size={12} /></button>}
        </span>
      ))}
      <label className="btn g sm icon" title="Add a file"><Plus size={13} aria-hidden />
        <input type="file" className="sr-only" multiple aria-label={`Add files to ${label}`} onChange={(e) => { tools.addFiles(column, row, [...e.target.files!]); e.target.value = ''; }} />
      </label>
    </span>
  );
}

/** A coloured tag or dot that opens all of its choices, each drawn the way it will look. */
export function Choose({ label, className, shown, style, items, value, set, dots, add, children }: {
  label: string; className: string; shown?: string; style?: React.CSSProperties; items: { id: string; name: string; style?: React.CSSProperties }[];
  value: string | string[]; set: (id: string) => void; dots?: boolean; add?: { label: string; run: (name: string) => void }; children?: React.ReactNode;
}) {
  const many = Array.isArray(value); // stays open, so several can be picked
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
    if (!by || (e.target as HTMLElement).tagName === 'INPUT') return;
    e.preventDefault();
    const all = [...list.current!.querySelectorAll('button')];
    all[(all.indexOf(document.activeElement as HTMLButtonElement) + by + all.length) % all.length]!.focus();
  };
  return (
    <>
      <button ref={button} type="button" className={className} style={style} aria-label={shown ? `${label}: ${shown === '–' ? 'none' : shown}` : label} aria-haspopup="menu" aria-expanded={open} popoverTarget={id}>{children ?? shown}</button>
      <div ref={list} id={id} popover="auto" role="menu" aria-label={label} className={dots ? 'choose dots' : 'choose'} onToggle={(e) => setOpen(e.newState === 'open')} onKeyDown={step}>
        {open && items.map((i) => <button key={i.id} type="button" role={many ? 'menuitemcheckbox' : 'menuitemradio'} aria-checked={many ? value.includes(i.id) : i.id === value} aria-label={i.name} title={dots ? i.name : undefined} style={i.style} onClick={() => { if (many) return set(i.id); list.current!.hidePopover(); if (i.id !== value) set(i.id); }}>{!dots && i.name}</button>)}
        {open && add && <AddRow label={add.label} add={(name) => { if (!many) list.current!.hidePopover(); add.run(name.slice(0, 60)); }} />}
      </div>
    </>
  );
}
