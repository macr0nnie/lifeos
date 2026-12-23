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
