import { z } from 'zod';

// The owner's Obsidian vault, read-only. `vault` is null when no vault folder is set up.
export interface VaultList { vault: string | null; notes: string[] }
export interface VaultNote { vault: string; path: string; body: string }

// `path` is relative to the vault, with or without ".md" (Obsidian's own links leave it out).
export const VaultNoteQuery = z.object({ path: z.string().min(1).max(1000), vault: z.string().max(200).optional() });

export const noteTitle = (path: string) => path.split('/').pop()!.replace(/\.md$/i, '');
export const obsidianUrl = (vault: string, file: string) => `obsidian://open?vault=${encodeURIComponent(vault)}&file=${encodeURIComponent(file)}`;

// obsidian://open?vault=Games&file=Moss%20Hollow%2FGDD → { vault: "Games", path: "Moss Hollow/GDD" }.
export function obsidianNote(link: string): { vault: string; path: string } | null {
  if (!/^obsidian:\/\/open\/?\?/i.test(link) || !URL.canParse(link)) return null;
  const q = new URL(link).searchParams;
  const vault = q.get('vault'), path = q.get('file');
  return vault && path ? { vault, path: path.split('#')[0]! } : null;
}

export const withoutFrontmatter = (body: string) => body.replace(/^\uFEFF?---\r?\n(?:[\s\S]*?\r?\n)?---[ \t]*(?:\r?\n|$)/, '');

// Splits text around [[Note]], [[Note#Part|label]] and ![[embed]].
export function splitWikilinks(text: string): (string | { file: string; label: string })[] {
  const out: (string | { file: string; label: string })[] = [];
  let last = 0;
  for (const m of text.matchAll(/!?\[\[([^[\]|]+)(?:\|([^[\]]+))?\]\]/g)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push({ file: m[1]!.trim(), label: (m[2] ?? m[1]!).trim() });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

// A path LifeOS may create in the vault: no hidden parts, nothing that leads out of it, and only names Windows allows.
export const vaultPath = (path: string) => path.split('/').every((part) =>
  part.length > 0 && part.length <= 200 && !/[<>:"\\|?*\x00-\x1f]/.test(part) && !/^[. ]|[. ]$/.test(part) && !/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(part));

// A project's own folder, in the vault or in Google Drive. `root` is the vault's name, null when none is set up; `folder` is null until the owner picks one.
// A Google Doc's path ends in ".md" and a Google Sheet's in ".sheet"; `url` opens them at Google.
export interface NotesFile { path: string; sizeBytes: number; modifiedAt: string; url?: string }
export interface NotesTree { place: 'vault' | 'drive'; drive: boolean; root: string | null; writable: boolean; folder: string | null; folders: string[]; files: NotesFile[] }
/** `version` names the exact text, so a save can tell whether the note changed somewhere else meanwhile. */
export interface NoteText { path: string; body: string; version: string }
export interface NoteVersion { id: string; body: string; createdAt: string }

export const MAX_NOTE = 2_000_000;
const Path = z.string().max(1000).refine(vaultPath, 'That name can’t be used for a file or folder');
export const NotePath = z.object({ path: Path });
export const NoteSave = z.object({ path: Path.refine((p) => /\.md$/i.test(p), 'Only Markdown notes can be edited'), body: z.string().max(MAX_NOTE), version: z.string().max(64).nullable() });
/** One tab of a Google Sheet. `typed` is what was entered in a cell, such as a formula, where that differs from what it shows. */
export interface SheetTab { tabs: string[]; tab: string; rows: { shown: string; typed: string }[][]; more: boolean }
export const SheetQuery = z.object({ path: Path, tab: z.string().min(1).max(200).optional() });
export const SheetCell = z.object({ path: Path, tab: z.string().min(1).max(200), row: z.number().int().min(0).max(9999), column: z.number().int().min(0).max(701), value: z.string().max(50_000), was: z.string().max(50_000) });
export const NoteMove = z.object({ from: Path, to: Path });
