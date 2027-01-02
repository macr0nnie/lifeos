import { z } from 'zod';
import { Id } from './ids';
import { TRACKING } from './tasks';
import { vaultPath } from './vault';

export interface Milestone { id: string; projectId: string; name: string; dueDate: string | null; doneAt: string | null }
export interface ProjectLink { id: string; projectId: string; kind: 'github' | 'figma' | 'link' | 'drive' | 'sheet'; url: string; title: string; info: (GithubInfo & DriveInfo) | null; checkedAt: string | null }
export interface GithubInfo { description?: string | null; stars?: number; forks?: number; openIssues?: number; pushedAt?: string; weeks?: { week: number; total: number }[]; error?: 'not_found' | 'unreachable' }
/** A file in Google Drive that LifeOS made or the owner picked. */
export interface DriveInfo { fileId?: string; sizeBytes?: number }
export interface SheetRows { rows: string[][]; more: boolean }
export interface ProjectNote { id: string; projectId: string; source: 'obsidian' | 'keep' | 'md' | 'note'; title: string; url: string | null; body: string | null; createdAt: string }
export interface StoredFile { id: string; entity: string; entityId: string; fileName: string; mime: string; sizeBytes: number; createdAt: string }

/** What a project's page can show. The first three fill the page, in the owner's order; the rest sit beside them. */
export const PROJECT_SECTIONS = ['home', 'tasks', 'tables', 'notes', 'calendar', 'milestones', 'links'] as const;
export type ProjectSection = (typeof PROJECT_SECTIONS)[number];
export const ProjectPatch = z.object({
  name: z.string().trim().min(1).max(60), color: z.string().regex(/^[a-z]+$/), kind: z.string().trim().max(40).nullable(), goal: z.string().trim().max(1000).nullable(), archived: z.boolean(), shelved: z.boolean(), tracking: z.enum(TRACKING), sections: z.array(z.enum(PROJECT_SECTIONS)).max(PROJECT_SECTIONS.length).nullable(), notesIn: z.enum(['vault', 'drive']), notesFolder: z.string().max(500).refine(vaultPath, 'Use a folder name without < > : " \\ | ? * or a dot at either end').nullable(),
}).partial();
export const MilestoneCreate = z.object({ id: Id, projectId: Id, name: z.string().trim().min(1).max(120), dueDate: z.iso.date().nullable().default(null) });
export const MilestonePatch = z.object({ name: z.string().trim().min(1).max(120), dueDate: z.iso.date().nullable(), done: z.boolean() }).partial();
export const LinkCreate = z.object({ id: Id, projectId: Id, url: z.url({ protocol: /^https?$/ }).max(2000), title: z.string().trim().max(120).optional() });
export const NoteCreate = z.object({
  id: Id, projectId: Id, source: z.enum(['obsidian', 'keep', 'md', 'note']), title: z.string().trim().min(1).max(200),
  url: z.string().max(2000).refine((u) => /^(obsidian|https?):\/\//.test(u), 'Only obsidian:// and web links').nullable().default(null),
  body: z.string().max(200_000).nullable().default(null),
});
export const NotesImport = z.object({ projectId: Id, notes: z.array(NoteCreate.omit({ projectId: true })).max(2000) });

// owner/repo from a github.com link; only public repos are read, from api.github.com.
export function githubRepo(url: string): { owner: string; repo: string } | null {
  const m = url.match(/^https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100}?)(?:\.git)?\/?(?:[?#].*)?$/);
  return m ? { owner: m[1]!, repo: m[2]! } : null;
}

export function linkKind(url: string): { kind: ProjectLink['kind']; title: string } {
  const gh = githubRepo(url);
  if (gh) return { kind: 'github', title: `${gh.owner}/${gh.repo}` };
  let u: URL;
  try { u = new URL(url); } catch { return { kind: 'link', title: url }; }
  if (/(^|\.)figma\.com$/.test(u.hostname)) {
    const name = u.pathname.split('/').filter(Boolean)[2];
    return { kind: 'figma', title: name ? decodeURIComponent(name).replace(/-/g, ' ') : 'Figma file' };
  }
  return { kind: 'link', title: u.hostname.replace(/^www\./, '') + (u.pathname.length > 1 ? u.pathname.replace(/\/$/, '') : '') };
}

// obsidian://open?vault=Games&file=Moss%20Hollow%2FGDD → "GDD".
export function obsidianTitle(link: string): string | null {
  if (!link.startsWith('obsidian://')) return null;
  try {
    const file = new URL(link).searchParams.get('file');
    return file ? file.split('/').pop()!.replace(/\.md$/, '') : null;
  } catch {
    return null;
  }
}

// One note from a Google Takeout Keep export (.json per note). Trashed notes are skipped.
// shortcut: field names follow the Takeout files I know of; check one real export and adjust if Google changed them.
export function keepNote(json: unknown): { title: string; body: string } | null {
  if (!json || typeof json !== 'object') return null;
  const n = json as { title?: string; textContent?: string; listContent?: { text?: string; isChecked?: boolean }[]; isTrashed?: boolean; labels?: { name?: string }[] };
  if (n.isTrashed) return null;
  const list = (n.listContent ?? []).map((i) => `- [${i.isChecked ? 'x' : ' '}] ${i.text ?? ''}`).join('\n');
  const body = [n.textContent ?? '', list, (n.labels ?? []).map((l) => `#${l.name}`).join(' ')].filter(Boolean).join('\n\n').trim();
  const title = (n.title?.trim() || body.split('\n')[0] || '').slice(0, 200);
  return title ? { title, body } : null;
}

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const TYPES: Record<string, { mime: string; magic?: (b: Uint8Array) => boolean }> = {
  pdf: { mime: 'application/pdf', magic: (b) => b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 },
  png: { mime: 'image/png', magic: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  jpg: { mime: 'image/jpeg', magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  jpeg: { mime: 'image/jpeg', magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  gif: { mime: 'image/gif', magic: (b) => b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38 },
  webp: { mime: 'image/webp', magic: (b) => b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50 },
  md: { mime: 'text/markdown' },
  txt: { mime: 'text/plain' },
};

// What Google can turn into a Sheet, by extension; browsers send odd types for these, such as Excel's for a .csv.
const SHEET_TYPES: Record<string, string> = {
  csv: 'text/csv', tsv: 'text/tab-separated-values', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', xls: 'application/vnd.ms-excel', ods: 'application/vnd.oasis.opendocument.spreadsheet',
};
export const sheetType = (fileName: string) => SHEET_TYPES[fileName.toLowerCase().split('.').pop() ?? ''] ?? null;

// The stored type of an upload, from its extension and checked against its first bytes; null means refuse it.
export function uploadType(fileName: string, bytes: Uint8Array): string | null {
  const t = TYPES[fileName.toLowerCase().split('.').pop() ?? ''];
  if (!t) return null;
  if (t.magic) return t.magic(bytes) ? t.mime : null;
  return bytes.subarray(0, 8192).includes(0) ? null : t.mime; // text files must not be binary
}
// The type LifeOS would show a file as, from its name alone; null means it can't be shown.
export const typeByName = (fileName: string) => TYPES[fileName.toLowerCase().split('.').pop() ?? '']?.mime ?? null;

// A project's subfolder in the owner's own project files folder, read-only. `root` is null when that folder is not set up,
// `folder` is null when it has no subfolder for this project. `hidden` counts files of types LifeOS can't show.
export interface FolderFile { path: string; mime: string; sizeBytes: number; modifiedAt: string }
export interface ProjectFolder { root: string | null; folder: string | null; files: FolderFile[]; hidden: number }
export const FolderFileQuery = z.object({ path: z.string().min(1).max(1000) });

// Folder names can't hold every character a project name can, so "Moss: Hollow?" and "moss hollow" are the same project.
export const folderKey = (name: string) => name.normalize('NFC').toLowerCase().replace(/[<>:"/\\|?*]/g, ' ').replace(/\s+/g, ' ').replace(/[ .]+$/, '').trim();

export const imageExtension = (bytes: Uint8Array) => ['png', 'jpg', 'gif', 'webp'].find((x) => uploadType(`.${x}`, bytes));
export const isImage = (mime: string) => mime.startsWith('image/');
