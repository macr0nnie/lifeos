import { diff3Merge } from 'node-diff3';

export type Piece = { text: string } | { mine: string; theirs: string };

/** Puts two edits of the same note together. Where both changed the same lines, both versions come back for the owner to choose. */
export function mergeNotes(base: string, mine: string, theirs: string): Piece[] {
  const lines = (s: string) => s.replace(/\r\n/g, '\n').split('\n');
  const all = diff3Merge(lines(mine), lines(base), lines(theirs), { excludeFalseConflicts: true });
  return all.map((r) => (r.ok ? { text: r.ok.join('\n') } : { mine: r.conflict!.a.join('\n'), theirs: r.conflict!.b.join('\n') }));
}

export type Choice = 'mine' | 'theirs' | 'both';
export const hasClash = (pieces: Piece[]) => pieces.some((p) => 'mine' in p);
export function settle(pieces: Piece[], choice: Choice = 'both'): string {
  return pieces.map((p) => ('text' in p ? p.text : choice === 'both' ? [p.mine, p.theirs].filter(Boolean).join('\n\n') : p[choice])).join('\n');
}
