'use client';
/* eslint-disable @next/next/no-img-element -- private files behind the session cookie, which Next's image optimizer can't fetch */
import { useEffect, useState } from 'react';
import { ExternalLink, FileText, GitBranch, Image as ImageIcon, Link2, RefreshCw, Trash2, Upload, X } from 'lucide-react';
import {
  isImage, keepNote, linkKind, obsidianNote, obsidianTitle, type ProjectFolder, type ProjectLink, type ProjectNote, type StoredFile,
} from '@lifeos/shared';
import { api, inParallel, uploadFile } from '@/lib/client-api';
import { removeLater } from '@/lib/undo';
import { VaultNoteView } from '../notes/VaultNoteView';
import { DriveFiles, UploadControls, useUploads } from './DriveFiles';
import type { Ctx } from './ProjectsApp';

/** An uploaded file, or one in the project's own folder, which has its own address and can't be removed from here. */
export type ShownFile = StoredFile & { url?: string };
const fileUrl = (f: ShownFile) => f.url ?? `/api/v1/files/${f.id}`;
const vaultNote = (n: ProjectNote) => (n.url ? obsidianNote(n.url) : null);
export const size = (b: number) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);

async function uploadPins(projectId: string, files: FileList, run: Ctx['run'], add: (f: StoredFile) => void) {
  await inParallel(Array.from(files).map((file) => () => run(async () => add(await uploadFile<StoredFile>(`/projects/${projectId}/files?kind=pin`, file)))));
}

export function DropZone({ onFiles, accept, label, children }: { onFiles: (f: FileList) => void; accept?: string; label: string; children?: React.ReactNode }) {
  const [over, setOver] = useState(false);
  return (
    <div className="dropzone" data-over={over || undefined} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); if (e.dataTransfer.files.length) onFiles(e.dataTransfer.files); }}>
      {children}
      <label className="drop-label">
        <Upload size={16} aria-hidden /> <b>{label}</b>
        <input type="file" multiple accept={accept} className="sr-only" onChange={(e) => { if (e.target.files?.length) onFiles(e.target.files); e.target.value = ''; }} />
      </label>
    </div>
  );
}

function FileCard({ file: f, select, place }: { file: ShownFile; select: Ctx['select']; place?: string }) {
  return (
    <button className="file-card" onClick={() => select(f)} aria-label={`Preview ${f.fileName}`}>
      {isImage(f.mime) ? <img src={fileUrl(f)} alt="" loading="lazy" /> : <span className="ext m">{f.fileName.split('.').pop()?.toUpperCase()}</span>}
      <span className="fname">{f.fileName}</span>
      {place && <span className="sub fname" style={{ fontSize: 11, fontWeight: 400 }}>{place}</span>}
      <span className="sub" style={{ fontSize: 11 }}>{size(f.sizeBytes)} · {new Date(f.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</span>
    </button>
  );
}

const PAGE = 60;

function FolderFiles({ project, select }: Pick<Ctx, 'project' | 'select'>) {
  const [state, setState] = useState<ProjectFolder | { error: string } | null>(null);
  const [round, setRound] = useState(0);
  const [shown, setShown] = useState(PAGE);
  useEffect(() => {
    let live = true;
    api<ProjectFolder>(`/projects/${project.id}/folder`).then((f) => live && setState(f), (e: Error) => live && setState({ error: e.message }));
    return () => { live = false; };
  }, [project.id, round]);

  const f = state && 'files' in state ? state : null;
  const files = (f?.files ?? []).map((x): ShownFile => ({
    id: `folder:${x.path}`, entity: 'project_folder', entityId: project.id, fileName: x.path.split('/').pop()!, mime: x.mime, sizeBytes: x.sizeBytes, createdAt: x.modifiedAt,
    url: `/api/v1/projects/${project.id}/folder/file?${new URLSearchParams({ path: x.path, v: x.modifiedAt })}`,
  }));
  return (
    <section className="card" aria-label="Drive folder">
      <div className="w-row">
        <span className="lab" style={{ flex: 1 }}>Drive folder{f?.folder && ` · ${files.length}`} {f?.folder && <span className="sub" style={{ textTransform: 'none', letterSpacing: 0 }}>{f.root}/{f.folder} · read-only, newest first</span>}</span>
        {(!f || f.root) && <button className="btn g i" aria-label="Check the folder again" onClick={() => setRound(round + 1)}><RefreshCw size={14} /></button>}
      </div>
      {!state && <span className="sub">Loading…</span>}
      {state && 'error' in state && <span className="sub" role="alert">{state.error}</span>}
      {f && !f.root && <span className="sub">Not set up. To show files from a Google Drive folder on your PC here, set <code>PROJECT_FILES_PATH</code> in <code>infra/.env</code>.</span>}
      {f?.root && !f.folder && <span className="sub">Make a folder named “{project.name}” inside “{f.root}” and its files show here.</span>}
      {files.length > 0 && <div className="file-grid">{files.slice(0, shown).map((x, i) => <FileCard key={x.id} file={x} select={select} place={f!.files[i]!.path.split('/').slice(0, -1).join('/')} />)}</div>}
      {files.length > shown && <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => setShown(shown + PAGE)}>Show more ({files.length - shown} left)</button>}
      {f?.folder && !files.length && <span className="sub">No PDFs, images, Markdown or text files in it yet.</span>}
      {!!f?.hidden && <span className="sub">{f.hidden} other {f.hidden === 1 ? 'file' : 'files'} not shown. Google Docs and Sheets can go under Links.</span>}
    </section>
  );
}

export function FilesAndNotes({ data, project, patch, run, select }: Ctx) {
  const [link, setLink] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const uploads = useUploads(project.id, patch);
  const files = data.files.filter((f) => f.entity === 'project' && f.entityId === project.id);
  const notes = data.notes.filter((n) => n.projectId === project.id);

  async function importKeep(list: FileList) {
    const parsed: { id: string; source: 'keep'; title: string; body: string; url: null }[] = [];
    for (const f of Array.from(list)) {
      try { const n = keepNote(JSON.parse(await f.text())); if (n) parsed.push({ id: crypto.randomUUID(), source: 'keep' as const, ...n, url: null }); } catch { /* not a Keep note */ }
    }
    await run(async () => {
      if (!parsed.length) throw new Error('No Keep notes found. Choose the .json files from Takeout → Keep.');
      const res = await api<{ notes: ProjectNote[] }>('/project-notes/import', { method: 'POST', body: { projectId: project.id, notes: parsed } });
      patch({ notes: [...data.notes, ...res.notes] });
    });
  }

  return (
    <>
      <section className="card" aria-label="Files">
        <span className="lab">Files · {files.length} <span className="sub" style={{ textTransform: 'none', letterSpacing: 0 }}>click to preview</span></span>
        <UploadControls uploads={uploads} />
        <DropZone label={`Drop files here or click to choose · ${uploads.place.takes} · up to 10 MB each`} accept={uploads.place.accept} onFiles={(l) => void uploads.send(Array.from(l))}>
          <div className="file-grid">
            {files.map((f) => <FileCard key={f.id} file={f} select={select} />)}
          </div>
        </DropZone>
      </section>
      <DriveFiles data={data} project={project} patch={patch} run={run} connected={uploads.drive} />
      <FolderFiles key={`${project.id} ${project.name}`} project={project} select={select} />
      <section className="card" aria-label="Notes">
        <div className="w-row">
          <span className="lab" style={{ flex: 1 }}>Notes · {notes.length}</span>
          <label className="btn sm">Import Keep notes (.json from Takeout)<input type="file" multiple accept=".json,application/json" className="sr-only" onChange={(e) => { if (e.target.files?.length) void importKeep(e.target.files); e.target.value = ''; }} /></label>
        </div>
        {notes.map((n) => (
          <div key={n.id} className="note">
            <div className="w-row">
              <span className="chip">{n.source === 'obsidian' ? 'Obsidian' : n.source === 'keep' ? 'Keep' : 'Note'}</span>
              <span className="w-title">{n.title}</span>
              {n.url && <a href={n.url} className="btn g sm">Open in Obsidian <ExternalLink size={12} /></a>}
              {(n.body || vaultNote(n)) && <button className="btn g sm" aria-expanded={open === n.id} aria-label={`${open === n.id ? 'Hide' : 'Read'} ${n.title}`} onClick={() => setOpen(open === n.id ? null : n.id)}>{open === n.id ? 'Hide' : 'Read'}</button>}
              <button className="btn g i" aria-label={`Remove note ${n.title}`} onClick={() => removeLater(`note ${n.title}`, () => patch((d) => ({ notes: d.notes.filter((x) => x.id !== n.id) })), () => patch((d) => ({ notes: [...d.notes.filter((x) => x.id !== n.id), n] })), () => api(`/project-notes/${n.id}`, { method: 'DELETE' }))}><Trash2 size={14} /></button>
            </div>
            {open === n.id && (n.body ? <pre className="note-body">{n.body}</pre> : <VaultNoteView {...vaultNote(n)!} />)}
          </div>
        ))}
        <form className="w-row" onSubmit={(e) => {
          e.preventDefault();
          const title = obsidianTitle(link.trim());
          if (!title) return void run(async () => { throw new Error('Paste a link that starts with obsidian://open?vault=…&file=…'); });
          void run(async () => {
            const row = await api<ProjectNote>('/project-notes', { method: 'POST', body: { id: crypto.randomUUID(), projectId: project.id, source: 'obsidian', title, url: link.trim() } });
            patch({ notes: [...data.notes, row] });
            setLink('');
          });
        }}>
          <label style={{ flex: 1 }}><span className="sr-only">Link an Obsidian note</span><input className="field" style={{ width: '100%' }} value={link} onChange={(e) => setLink(e.target.value)} placeholder="Paste an Obsidian note link (obsidian://open?vault=…) · drop .md files above to keep a copy" /></label>
          <button className="btn" type="submit"><Link2 size={14} /> Link</button>
        </form>
      </section>
    </>
  );
}

export function Links({ data, project, patch, run }: Ctx) {
  const [draft, setDraft] = useState('');
  const list = data.links.filter((l) => l.projectId === project.id && l.kind !== 'drive' && l.kind !== 'sheet');
  const guess = /^https?:\/\//.test(draft.trim()) ? linkKind(draft.trim()) : null;
  const replace = (row: ProjectLink) => patch({ links: data.links.map((l) => (l.id === row.id ? row : l)) });
  return (
    <section className="card" aria-label="Links">
      {list.map((l) => (
        <div key={l.id} className="link-card">
          <div className="w-row">
            {l.kind === 'github' ? <GitBranch size={16} aria-hidden /> : l.kind === 'figma' ? <span className="chip">Figma</span> : <Link2 size={16} aria-hidden />}
            <b className="w-title">{l.title}</b>
            <a href={l.url} target="_blank" rel="noreferrer noopener" className="btn g sm">Open <ExternalLink size={12} /></a>
            {l.kind === 'github' && <button className="btn g i" aria-label={`Refresh ${l.title}`} onClick={() => void run(async () => replace(await api<ProjectLink>(`/project-links/${l.id}/refresh`, { method: 'POST' })))}><RefreshCw size={14} /></button>}
            <button className="btn g i" aria-label={`Remove link ${l.title}`} onClick={() => removeLater(`link ${l.title}`, () => patch((d) => ({ links: d.links.filter((x) => x.id !== l.id) })), () => patch((d) => ({ links: [...d.links.filter((x) => x.id !== l.id), l] })), () => api(`/project-links/${l.id}`, { method: 'DELETE' }))}><Trash2 size={14} /></button>
          </div>
          {l.kind === 'github' && l.info && (l.info.error ? (
            <span className="sub" style={{ fontSize: 12.5 }}>{l.info.error === 'not_found' ? 'Not found. If the repo is private, sign in to GitHub in Settings → Connections and choose this repo there, then refresh.' : "Couldn't reach GitHub just now. Try refresh later."}</span>
          ) : (
            <>
              {l.info.description && <span className="sub">{l.info.description}</span>}
              <div className="gh-stats">
                {[['stars', l.info.stars], ['forks', l.info.forks], ['open issues', l.info.openIssues]].map(([k, v]) => <span key={k as string}><b className="m">{v as number}</b> <span className="sub">{k}</span></span>)}
                {l.info.pushedAt && <span className="sub">last push {new Date(l.info.pushedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</span>}
              </div>
              <span className="sub" style={{ fontSize: 11.5 }}>From GitHub, checked {l.checkedAt ? new Date(l.checkedAt).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}.</span>
            </>
          ))}
        </div>
      ))}
      {!list.length && <span className="sub">No links yet. A GitHub repo shows its stars, issues and last push.</span>}
      <form className="w-row" onSubmit={(e) => {
        e.preventDefault();
        if (!guess) return;
        void run(async () => {
          const row = await api<ProjectLink>('/project-links', { method: 'POST', body: { id: crypto.randomUUID(), projectId: project.id, url: draft.trim() } });
          patch({ links: [...data.links, row] });
          setDraft('');
        });
      }}>
        <label style={{ flex: 1 }}><span className="sr-only">Add a link</span><input className="field" style={{ width: '100%' }} type="url" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Paste a GitHub repo, Figma file or any link" /></label>
        {guess && <span className="chip pop">{guess.kind === 'github' ? 'GitHub repo' : guess.kind === 'figma' ? 'Figma' : 'Link'}</span>}
        <button className="btn" type="submit">Add</button>
      </form>
    </section>
  );
}

export function Board({ data, project, patch, run }: Ctx) {
  const pins = data.files.filter((f) => f.entity === 'project_pin' && f.entityId === project.id);
  return (
    <section className="card" aria-label="Vision board">
      <span className="lab">Vision board · {pins.length}</span>
      <DropZone label="Drop images here or click to add · PNG, JPG, GIF, WebP" accept="image/png,image/jpeg,image/gif,image/webp" onFiles={(l) => void uploadPins(project.id, l, run, (f) => patch((d) => ({ files: [...d.files, f] })))}>
        <div className="pins">
          {pins.map((p) => (
            <figure key={p.id} className="pin">
              <img src={fileUrl(p)} alt={p.fileName} loading="lazy" />
              <figcaption><span>{p.fileName.replace(/\.\w+$/, '')}</span>
                <button className="btn g i" aria-label={`Remove ${p.fileName}`} onClick={() => removeFile(p, patch)}><X size={14} /></button>
              </figcaption>
            </figure>
          ))}
        </div>
        {!pins.length && <span className="sub"><ImageIcon size={14} aria-hidden /> Drop images anywhere here. They stay in this project, private to you.</span>}
      </DropZone>
    </section>
  );
}

export function Preview({ file, close, remove }: { file: ShownFile; close: () => void; remove: () => void }) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    if (!file.mime.startsWith('text/')) return;
    let live = true;
    fetch(fileUrl(file), { credentials: 'same-origin' }).then((r) => r.text()).then((t) => live && setText(t.slice(0, 50_000)), () => undefined);
    return () => { live = false; };
  }, [file]);
  return (
    <>
      <div className="w-row"><span className="lab" style={{ flex: 1 }}>Preview</span><button className="btn g i" aria-label="Close preview" onClick={close}><X size={16} /></button></div>
      <b style={{ wordBreak: 'break-word' }}>{file.fileName}</b>
      <span className="sub" style={{ fontSize: 12 }}>{size(file.sizeBytes)} · {file.url ? 'changed' : 'added'} {new Date(file.createdAt).toLocaleDateString()}</span>
      {isImage(file.mime) && <img src={fileUrl(file)} alt={file.fileName} style={{ alignSelf: 'flex-start', maxWidth: '100%', maxHeight: '70vh', borderRadius: 8 }} />}
      {file.mime === 'application/pdf' && <iframe src={fileUrl(file)} title={file.fileName} className="pdf" />}
      {file.mime.startsWith('text/') && <pre className="note-body">{text ?? 'Loading…'}</pre>}
      <div style={{ display: 'flex', gap: 8 }}>
        <a className="btn" href={fileUrl(file)} target="_blank" rel="noreferrer"><FileText size={14} /> Open</a>
        {!file.url && <button className="btn g" onClick={remove}><Trash2 size={14} /> Remove</button>}
      </div>
    </>
  );
}

export function removeFile(f: StoredFile, patch: Ctx['patch']) {
  removeLater(f.fileName, () => patch((d) => ({ files: d.files.filter((x) => x.id !== f.id) })), () => patch((d) => ({ files: [...d.files.filter((x) => x.id !== f.id), f] })),
    () => api(`/files/${f.id}`, { method: 'DELETE' }));
}
