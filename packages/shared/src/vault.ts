import { z } from 'zod';

// The names of the owner's Obsidian notes. `vault` is null when no vault folder is set up.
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

/**
 * Finds what a link inside a note points at, the way Obsidian does: next to the note, from the top of the vault, or by name alone,
 * where the shortest path wins. Null when nothing has that name.
 */
export function linkFinder(paths: string[]): (from: string, link: string) => string | null {
  const byName = new Map<string, string[]>();
  for (const path of [...paths].sort((a, b) => a.length - b.length)) {
    const name = path.split('/').pop()!.toLowerCase();
    const same = byName.get(name);
    if (same) same.push(path); else byName.set(name, [path]);
  }
  return (from, link) => {
    const parts = link.split('#')[0]!.trim().split('/');
    if (!parts.join('')) return from;
    const beside = from.split('/').slice(0, -1);
    while (parts[0] === '.' || parts[0] === '..') if (parts.shift() === '..') beside.pop();
    const want = parts.filter(Boolean).join('/').toLowerCase();
    const next = [...beside, want].join('/').toLowerCase();
    for (const end of ['.md', '']) {
      const same = byName.get(want.split('/').pop()! + end) ?? [];
      const found = same.find((p) => p.toLowerCase() === next + end) ?? same.find((p) => p.toLowerCase() === want + end) ?? same.find((p) => p.toLowerCase().endsWith(`/${want}${end}`));
      if (found) return found;
    }
    return null;
  };
}

/** Every note, picture or file a note points at, as written: [[links]], ![[embeds]] and [Markdown](links.md) that stay in the vault. */
export function linksIn(body: string): string[] {
  const text = withoutFrontmatter(body).replace(/^(```|~~~)[\s\S]*?^\1/gm, '').replace(/`[^`\n]*`/g, '');
  const wiki = splitWikilinks(text).flatMap((p) => (typeof p === 'string' ? [] : [p.file]));
  return [...wiki, ...[...text.matchAll(/\]\(<?([^)>\s]+(?: [^)>"\s]+)*)>?(?: "[^"]*")?\)/g)].flatMap((m) => localLink(m[1]!) ?? [])];
}

/** The file a Markdown link points at, or null when it leads out of the vault. */
export function localLink(url: string): string | null {
  if (/^([a-z][a-z\d+.-]*:|\/\/|#)/i.test(url)) return null;
  try { return decodeURIComponent(url); } catch { return url; }
}

/** A note as plain words, for showing where a search matched. */
export const plainWords = (body: string) => splitWikilinks(withoutFrontmatter(body)).map((p) => (typeof p === 'string' ? p : p.label)).join('')
  .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^\s*(?:#{1,6}|>|[-*+]|\d+[.)])\s+(?:\[[ x]\]\s)?/gim, '').replace(/^>?\s*\[!\w+\][+-]?/gm, '').replace(/[*_~`|]+|==/g, ' ').replace(/\s+/g, ' ').trim();

// A path LifeOS may create in the vault: no hidden parts, nothing that leads out of it, and only names Windows allows.
export const vaultPath = (path: string) => path.split('/').every((part) =>
  part.length > 0 && part.length <= 200 && !/[<>:"\\|?*\x00-\x1f]/.test(part) && !/^[. ]|[. ]$/.test(part) && !/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(part));

// A project's own folder, in the vault or in Google Drive. `root` is the vault's name, null when none is set up; `folder` is null until the owner picks one.
// A Google Doc's path ends in ".md" and a Google Sheet's in ".sheet"; `url` opens them at Google.
export interface NotesFile { path: string; sizeBytes: number; modifiedAt: string; url?: string }
export interface NotesTree { place: 'vault' | 'drive'; drive: boolean; root: string | null; writable: boolean; folder: string | null; folders: string[]; files: NotesFile[]; url?: string }
/** `version` names the exact text, so a save can tell whether the note changed somewhere else meanwhile. */
export interface NoteText { path: string; body: string; version: string }
export interface NoteVersion { id: string; body: string; createdAt: string }

/** A note a search found. `around` is the text next to the match, empty when only the title matched. */
export interface NoteFound { path: string; around: string }
export const NoteSearch = z.object({ q: z.string().trim().min(1).max(200) });

/** How a note begins, without a heading that only repeats its name. */
export function noteStart(path: string, body: string) {
  const words = plainWords(body), title = noteTitle(path);
  const rest = words.slice(title.length);
  return (words.toLowerCase().startsWith(title.toLowerCase()) && /^(\s|$)/.test(rest) ? rest.trim() : words).slice(0, 200);
}

export const MAX_NOTE = 2_000_000;
/** How many of the newest notes the Notes page shows as tiles. */
export const NOTE_TILES = 12;
const Path = z.string().max(1000).refine(vaultPath, 'That name can’t be used for a file or folder');
export const NotePath = z.object({ path: Path });
export const NoteSave = z.object({ path: Path.refine((p) => /\.md$/i.test(p), 'Only Markdown notes can be edited'), body: z.string().max(MAX_NOTE), version: z.string().max(64).nullable() });
/** One tab of a Google Sheet. `typed` is what was entered in a cell, such as a formula, where that differs from what it shows. */
export interface SheetTab { tabs: string[]; tab: string; rows: { shown: string; typed: string }[][]; more: boolean }
export const SheetQuery = z.object({ path: Path, tab: z.string().min(1).max(200).optional() });
export const SheetCell = z.object({ path: Path, tab: z.string().min(1).max(200), row: z.number().int().min(0).max(9999), column: z.number().int().min(0).max(701), value: z.string().max(50_000), was: z.string().max(50_000) });
export const NoteLink = z.object({ from: Path, file: z.string().min(1).max(1000) });
export const NoteMove = z.object({ from: Path, to: Path });
