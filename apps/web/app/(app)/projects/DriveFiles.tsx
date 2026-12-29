'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ExternalLink, FileText, Sheet, Trash2 } from 'lucide-react';
import type { Connection, ProjectLink, SheetRows, SignInStart, StoredFile } from '@lifeos/shared';
import { api, inParallel, uploadFile } from '@/lib/client-api';
import { removeLater } from '@/lib/undo';
import { size } from './ProjectTabs';
import type { Ctx } from './ProjectsApp';
import { useKept } from '@/lib/kept';

const LIFEOS = { takes: 'PDF, images, Markdown, text', accept: '.pdf,.png,.jpg,.jpeg,.gif,.webp,.md,.txt' };
const PLACES = [
  { id: 'lifeos', label: 'LifeOS', to: ['lifeos'], ...LIFEOS },
  { id: 'drive', label: 'Google Drive', to: ['drive'], takes: 'any kind of file', accept: undefined },
  { id: 'sheet', label: 'Google Sheets', to: ['sheet'], takes: 'CSV, TSV, Excel, ODS', accept: '.csv,.tsv,.xlsx,.xls,.ods' },
  { id: 'both', label: 'LifeOS and Google Drive', to: ['lifeos', 'drive'], ...LIFEOS },
];
const NAMES: Record<string, string> = { lifeos: 'LifeOS', drive: 'Google Drive', sheet: 'Google Sheets' };

/** Sends files to the chosen place, a few at a time. One that fails doesn't stop the others. */
export function useUploads(projectId: string, patch: Ctx['patch']) {
  const [placeId, setPlaceId] = useKept('projects.uploadTo', 'lifeos');
  const [drive, setDrive] = useState<boolean | null>(null);
  const [count, setCount] = useState({ done: 0, total: 0 });
  const [failed, setFailed] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    api<{ connections: Connection[] }>('/connections').then((r) => live && setDrive(r.connections.some((c) => c.provider === 'drive' && c.status !== 'setup')), () => undefined);
    return () => { live = false; };
  }, []);
  const place = PLACES.find((p) => p.id === placeId)!;

  async function put(file: File, to: string) {
    if (to === 'lifeos') {
      const row = await uploadFile<StoredFile>(`/projects/${projectId}/files?kind=file`, file);
      patch((d) => ({ files: [...d.files, row] }));
    } else {
      const row = await uploadFile<ProjectLink>(`/projects/${projectId}/drive-files?as=${to === 'sheet' ? 'sheet' : 'file'}`, file);
      patch((d) => ({ links: [...d.links, row] }));
    }
  }
  async function send(files: File[]) {
    const jobs = files.flatMap((file) => place.to.map((to) => ({ file, to })));
    const idle = count.done === count.total;
    if (idle) setFailed([]);
    setCount((c) => ({ done: idle ? 0 : c.done, total: (idle ? 0 : c.total) + jobs.length }));
    await inParallel(jobs.map(({ file, to }) => async () => {
      await put(file, to).catch((e: Error) => setFailed((f) => [...f, `${file.name} did not reach ${NAMES[to]}. ${e.message}`]));
      setCount((c) => ({ ...c, done: c.done + 1 }));
    }));
  }
  return { place, setPlaceId, drive, count, failed, send };
}

export function UploadControls({ uploads: u }: { uploads: ReturnType<typeof useUploads> }) {
  const { done, total } = u.count;
  return (
    <>
      <div className="upload-to">
        <label className="upload-to">Send new files to
          <select className="field" value={u.place.id} onChange={(e) => u.setPlaceId(e.target.value)}>
            {PLACES.map((p) => <option key={p.id} value={p.id} disabled={p.id !== 'lifeos' && !u.drive}>{p.label}{p.id !== 'lifeos' && u.drive === false ? ' (not connected)' : ''}</option>)}
          </select>
        </label>
        {u.drive === false && <Link href="/settings/connections">Connect Google Drive</Link>}
        <span className="sub" aria-live="polite">{total > 0 && (done < total ? `Uploading: ${done} of ${total} done` : `${total - u.failed.length} of ${total} uploaded`)}</span>
      </div>
      {u.failed.length > 0 && <ul className="upload-bad" role="alert">{u.failed.map((f, i) => <li key={i}>{f}</li>)}</ul>}
    </>
  );
}

export function DriveFiles({ data, project, patch, run, connected }: Pick<Ctx, 'data' | 'project' | 'patch' | 'run'> & { connected: boolean | null }) {
  const [open, setOpen] = useState<string | null>(null);
  const list = data.links.filter((l) => l.projectId === project.id && (l.kind === 'drive' || l.kind === 'sheet'));
  if (!connected && !list.length) return null;
  const choose = () => run(async () => { window.location.assign((await api<SignInStart>(`/projects/${project.id}/sheets/pick`, { method: 'POST' })).url); });
  const remove = (l: ProjectLink) => removeLater(`link to ${l.title}`,
    () => patch((d) => ({ links: d.links.filter((x) => x.id !== l.id) })),
    () => patch((d) => ({ links: [...d.links.filter((x) => x.id !== l.id), l] })),
    () => api(`/project-links/${l.id}`, { method: 'DELETE' }));
  return (
    <section className="card" aria-label="Google Drive">
      <div className="w-row">
        <span className="lab" style={{ flex: 1 }}>Google Drive · {list.length} <span className="sub" style={{ textTransform: 'none', letterSpacing: 0 }}>removing one here keeps it in Drive</span></span>
        {connected && <button className="btn sm" onClick={() => void choose()}><Sheet size={14} /> Choose Google Sheets</button>}
      </div>
      {list.map((l) => (
        <div key={l.id} className="note">
          <div className="w-row">
            {l.kind === 'sheet' ? <Sheet size={16} aria-hidden /> : <FileText size={16} aria-hidden />}
            <span className="w-title">{l.title}</span>
            {l.info?.sizeBytes !== undefined && l.kind === 'drive' && <span className="sub" style={{ fontSize: 12 }}>{size(l.info.sizeBytes)}</span>}
            {l.kind === 'sheet' && <button className="btn g sm" aria-expanded={open === l.id} aria-label={`${open === l.id ? 'Hide' : 'Show'} ${l.title}`} onClick={() => setOpen(open === l.id ? null : l.id)}>{open === l.id ? 'Hide' : 'Show'}</button>}
            <a href={l.url} target="_blank" rel="noreferrer noopener" className="btn g sm">Open <ExternalLink size={12} /></a>
            <button className="btn g i" aria-label={`Remove ${l.title}`} onClick={() => remove(l)}><Trash2 size={14} /></button>
          </div>
          {open === l.id && <SheetView id={l.id} title={l.title} />}
        </div>
      ))}
      {!list.length && <span className="sub">Nothing here yet. Send files to Google Drive above, or choose a Sheet you already have.</span>}
    </section>
  );
}

function SheetView({ id, title }: { id: string; title: string }) {
  const [sheet, setSheet] = useState<SheetRows | { error: string } | null>(null);
  useEffect(() => {
    let live = true;
    api<SheetRows>(`/project-links/${id}/sheet`).then((s) => live && setSheet(s), (e: Error) => live && setSheet({ error: e.message }));
    return () => { live = false; };
  }, [id]);
  if (!sheet) return <p className="sub">Loading…</p>;
  if ('error' in sheet) return <p className="sub" role="alert">{sheet.error}</p>;
  const [head, ...rows] = sheet.rows;
  if (!head) return <p className="sub">The first tab is empty.</p>;
  return (
    <>
      <div className="sheet" tabIndex={0} role="region" aria-label={`Rows of ${title}`}>
        <table>
          <thead><tr>{head.map((c, i) => <th key={i} scope="col">{c}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
        </table>
      </div>
      <p className="sub" style={{ margin: '0 0 8px', fontSize: 12 }}>First tab, read just now.{sheet.more && ' Only the first 200 rows and 30 columns are shown.'}</p>
    </>
  );
}
