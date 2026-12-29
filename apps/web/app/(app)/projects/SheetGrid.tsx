'use client';
import { useEffect, useRef, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import type { SheetTab } from '@lifeos/shared';
import { api } from '@/lib/client-api';

const LOOK_AGAIN = 10_000;
const letter = (n: number): string => (n < 26 ? '' : letter(Math.floor(n / 26) - 1)) + String.fromCharCode(65 + (n % 26));
const EMPTY = { shown: '', typed: '' };

/** A Google Sheet, edited cell by cell. A cell that changed at Google meanwhile is shown, never written over. */
export function SheetGrid({ path, title, url, link }: { path: string; title: string; url: string; link?: string }) {
  const [sheet, setSheet] = useState<SheetTab | null>(null);
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(0);
  const [editing, setEditing] = useState<string | null>(null);
  const grid = useRef<HTMLTableElement>(null);
  const busy = useRef(false);
  const tab = sheet?.tab;
  useEffect(() => { busy.current = saving > 0 || editing !== null; }, [saving, editing]);
  useEffect(() => {
    let live = true;
    const look = (first = false) => {
      if (!first && (busy.current || document.visibilityState !== 'visible')) return;
      void api<SheetTab>(`${url}/sheet?${new URLSearchParams({ path, ...(tab && { tab }) })}`).then((s) => { if (live && (first || !busy.current)) { setSheet(s); setProblem(''); } }, (e: Error) => live && setProblem(e.message));
    };
    if (!tab) look(true);
    const again = setInterval(look, LOOK_AGAIN);
    return () => { live = false; clearInterval(again); };
  }, [path, url, tab]);

  const open = (next: string) => void api<SheetTab>(`${url}/sheet?${new URLSearchParams({ path, tab: next })}`).then(setSheet, (e: Error) => setProblem(e.message));
  const save = async (row: number, column: number, value: string, was: string) => {
    setSaving((n) => n + 1);
    try {
      const next = await api<SheetTab>(`${url}/sheet/cell`, { method: 'PUT', body: { path, tab, row, column, value, was }, idempotent: false });
      setSheet((s) => (s?.tab === next.tab ? next : s));
      setProblem('');
    } catch (e) {
      setProblem(`${(e as Error).message}. “${value.slice(0, 60)}” was not saved.`);
      await api<SheetTab>(`${url}/sheet?${new URLSearchParams({ path, ...(tab && { tab }) })}`).then(setSheet, () => undefined);
    } finally {
      setSaving((n) => n - 1);
    }
  };
  const go = (row: number, column: number) => grid.current?.querySelector<HTMLInputElement>(`[data-cell="${row}:${column}"]`)?.focus();

  // Room to add a row and a column at the end.
  const width = Math.min(Math.max(3, ...(sheet?.rows.map((r) => r.length) ?? [])) + 1, 52);
  const height = Math.min((sheet?.rows.length ?? 0) + 5, 500);
  return (
    <>
      <div className="page-head">
        <h2>{title}</h2>
        <span className="sub" role="status">{saving ? 'Saving…' : sheet ? 'Saved' : problem ? '' : 'Loading…'}</span>
        {link && <a className="btn g sm icon" aria-label="Open in Google Sheets" title="Open in Google Sheets" href={link} target="_blank" rel="noreferrer noopener"><ExternalLink size={14} /></a>}
      </div>
      {problem && <span role="alert">{problem}</span>}
      {sheet && (
        <>
          {sheet.tabs.length > 1 && <div className="table-tabs" role="group" aria-label="Tabs">{sheet.tabs.map((t) => <button key={t} className="btn g sm" aria-pressed={t === tab} onClick={() => open(t)}>{t}</button>)}</div>}
          <div className="sheet-grid">
            <table ref={grid} aria-label={title}>
              <thead><tr><th />{Array.from({ length: width }, (_, x) => <th key={x} scope="col">{letter(x)}</th>)}</tr></thead>
              <tbody>{Array.from({ length: height }, (_, y) => (
                <tr key={y}><th scope="row">{y + 1}</th>{Array.from({ length: width }, (_, x) => {
                  const cell = sheet.rows[y]?.[x] ?? EMPTY;
                  const at = `${y}:${x}`;
                  return (
                    <td key={x}>
                      <Cell key={tab} sheet={sheet} cell={cell} at={at} label={`${letter(x)}${y + 1}`} settled={!saving} focus={() => setEditing(at)}
                        blur={() => setEditing((c) => (c === at ? null : c))} save={(v, was) => void save(y, x, v, was)}
                        step={(by) => { if (y + by < 0 || y + by >= height) return false; go(y + by, x); return true; }} />
                    </td>
                  );
                })}</tr>
              ))}</tbody>
            </table>
          </div>
          {sheet.more && <span className="sub">Only the first 500 rows and 52 columns are shown here.</span>}
        </>
      )}
    </>
  );
}

// What is in the field stays the person's while they are in it, whatever else the Sheet does meanwhile.
function Cell({ sheet, cell, at, label, settled, focus, blur, save, step }: {
  sheet: SheetTab; cell: typeof EMPTY; at: string; label: string; settled: boolean;
  focus: () => void; blur: () => void; save: (value: string, was: string) => void; step: (by: number) => boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const was = useRef('');
  useEffect(() => {
    const el = input.current!;
    if (settled && document.activeElement !== el) el.value = cell.shown;
  }, [sheet, cell, settled]);
  return (
    <input ref={input} data-cell={at} aria-label={label} defaultValue={cell.shown} title={cell.shown.length > 24 ? cell.shown : undefined}
      onFocus={(e) => { focus(); was.current = cell.typed; e.target.value = cell.typed; e.target.select(); }}
      onBlur={(e) => { const v = e.target.value; blur(); if (v !== was.current) save(v, was.current); else e.target.value = cell.shown; }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') { e.currentTarget.value = was.current; e.currentTarget.blur(); }
        const down = e.key === 'Enter' ? (e.shiftKey ? -1 : 1) : e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
        if (down) { e.preventDefault(); if (!step(down)) e.currentTarget.blur(); }
      }} />
  );
}
