import { marked, type Token, type Tokens } from 'marked';
import { z } from 'zod';

// A Google Doc as Markdown, and Markdown edits as the smallest changes to the Doc, so fonts, spacing, pictures and anything
// else Markdown can't say stay as they are in Google Docs.

const Style = z.object({
  bold: z.boolean().optional(), italic: z.boolean().optional(), strikethrough: z.boolean().optional(),
  link: z.object({ url: z.string().optional() }).optional(), weightedFontFamily: z.object({ fontFamily: z.string().optional() }).optional(),
});
const Paragraph = z.object({
  elements: z.array(z.looseObject({ startIndex: z.number().default(0), endIndex: z.number(), textRun: z.object({ content: z.string(), textStyle: Style.default({}) }).optional() })),
  paragraphStyle: z.object({ namedStyleType: z.string().optional() }).default({}),
  bullet: z.object({ listId: z.string(), nestingLevel: z.number().default(0) }).optional(),
});
const Table = z.object({
  rows: z.number(), columns: z.number(),
  tableRows: z.array(z.object({ tableCells: z.array(z.object({
    content: z.array(z.object({ startIndex: z.number(), endIndex: z.number(), paragraph: Paragraph.optional() })),
    tableCellStyle: z.object({ rowSpan: z.number().default(1), columnSpan: z.number().default(1) }).optional(),
  })) })),
});
export const GoogleDoc = z.object({
  documentId: z.string(), title: z.string(), revisionId: z.string(),
  body: z.object({ content: z.array(z.object({ startIndex: z.number().default(0), endIndex: z.number(), paragraph: Paragraph.optional(), table: Table.optional(), tableOfContents: z.unknown().optional() })) }),
  lists: z.record(z.string(), z.object({ listProperties: z.object({ nestingLevels: z.array(z.object({ glyphType: z.string().optional() })).default([]) }).default({ nestingLevels: [] }) })).default({}),
});
export type GoogleDoc = z.infer<typeof GoogleDoc>;
export type DocRequest = Record<string, unknown>;

/** One character, or one thing that isn't text (a picture, a chip) shown as its `thing` name. */
interface Char { ch: string; b?: boolean; i?: boolean; s?: boolean; code?: boolean; link?: string; thing?: string }
type Kind = 'p' | 'code' | 'table' | 'fixed' | 'li' | 'ol' | `h${1 | 2 | 3 | 4 | 5 | 6}`;
interface Block { kind: Kind; level: number; chars: Char[]; cells?: Char[][][] }
interface Cell { start: number; end: number; chars: Char[] }
/** A block that is in the Doc. `loose`: its formatting has no safe Markdown, so only its words are shown and compared. */
interface Unit extends Block { start: number; end: number; loose: boolean; bulletLevel: number | null; grid?: Cell[][]; at: number; shown?: Block }

export class FixedPart extends Error {}
const MONO = /^(Courier New|Consolas|Roboto Mono|Source Code Pro|Inconsolata|Ubuntu Mono|Cousine)$/;
const CODE_FONT = { weightedFontFamily: { fontFamily: 'Courier New' } };
const textOf = (chars: Char[]) => chars.map((c) => c.thing ?? c.ch).join('');
const blank = (c: Char) => !c.thing && /\s/.test(c.ch);
const sameMarks = (a: Char, b: Char) => !!a.b === !!b.b && !!a.i === !!b.i && !!a.s === !!b.s && !!a.code === !!b.code && a.link === b.link;
const sameChar = (a: Char, b: Char, loose = false) => a.ch === b.ch && a.thing === b.thing && (loose || blank(a) || sameMarks(a, b));
const sameChars = (a: Char[], b: Char[], loose = false) => a.length === b.length && a.every((c, i) => sameChar(c, b[i]!, loose));
const trim = (chars: Char[]) => {
  let from = 0, to = chars.length;
  while (from < to && blank(chars[from]!)) from++;
  while (to > from && blank(chars[to - 1]!)) to--;
  return chars.slice(from, to);
};
const isList = (k: Kind) => k === 'li' || k === 'ol';

// An empty line only counts as code between two lines of code.
const withinCode = <T extends Block>(list: T[]) => {
  const near = (from: number, by: number) => { let i = from; while (list[i]?.kind === 'code' && !list[i]!.chars.length) i += by; return list[i]?.kind === 'code'; };
  return list.filter((b, i) => b.kind !== 'code' || b.chars.length || (near(i, -1) && near(i, 1)));
};

// ---- Markdown → blocks

const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: '\u00a0' };
const chars = (text: string, marks: Partial<Char> = {}): Char[] => text.split('').map((ch) => ({ ...marks, ch }));
/** Things such as pictures are written as ⟦picture⟧ in the note, and count as one character. */
const withThings = (list: Char[]): Char[] => {
  const out: Char[] = [];
  for (let i = 0; i < list.length; i++) {
    const end = list[i]!.ch === '⟦' ? list.findIndex((c, n) => n > i && c.ch === '⟧') : -1;
    if (end < 0) { out.push(list[i]!); continue; }
    out.push({ ch: '', thing: list.slice(i, end + 1).map((c) => c.ch).join('') });
    i = end;
  }
  return out;
};

function inline(tokens: Token[] = [], marks: Partial<Char> = {}): Char[] {
  return tokens.flatMap((t): Char[] => {
    if (t.type === 'strong') return inline(t.tokens, { ...marks, b: true });
    if (t.type === 'em') return inline(t.tokens, { ...marks, i: true });
    if (t.type === 'del') return inline(t.tokens, { ...marks, s: true });
    if (t.type === 'codespan') return chars((t as Tokens.Codespan).text, { ...marks, code: true });
    if (t.type === 'link') return inline(t.tokens, { ...marks, link: (t as Tokens.Link).href.replace(/&amp;/g, '&') });
    if (t.type === 'br') return chars('\v', marks);
    if (t.type === 'checkbox') return [];
    if (t.type === 'escape') return chars((t as Tokens.Escape).text, marks);
    if (t.type === 'text') return (t as Tokens.Text).tokens ? inline((t as Tokens.Text).tokens, marks) : chars((t as Tokens.Text).text.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, n: string) => ENTITY[n]!).replace(/\n/g, '\v'), marks);
    return chars(t.raw.replace(/\n/g, '\v'), marks); // pictures by address and HTML stay as their own text
  });
}

function blocksFrom(tokens: Token[], level = 0): Block[] {
  return tokens.flatMap((t): Block[] => {
    const text = (kind: Kind, list: Char[]): Block => ({ kind, level: 0, chars: trim(withThings(list)) });
    if (t.type === 'space' || t.type === 'checkbox') return [];
    if (t.type === 'heading') return [text(`h${(t as Tokens.Heading).depth as 1}`, inline(t.tokens))];
    if (t.type === 'code') return (t as Tokens.Code).text.split('\n').map((line) => ({ kind: 'code' as const, level: 0, chars: chars(line, { code: true }) }));
    if (t.type === 'blockquote') return blocksFrom(t.tokens ?? []).map((b) => ({ ...b, kind: 'p' as const, level: 0, chars: [...chars('> '), ...b.chars] }));
    if (t.type === 'table') {
      const { header, rows } = t as Tokens.Table;
      return [{ kind: 'table', level: 0, chars: [], cells: [header, ...rows].map((row) => row.map((c) => trim(withThings(inline(c.tokens))))) }];
    }
    if (t.type === 'list') {
      const list = t as Tokens.List;
      return list.items.flatMap((item) => {
        const [first, ...rest] = item.tokens.filter((x) => x.type !== 'checkbox' && x.type !== 'space');
        const own = first && first.type !== 'list' ? first : undefined;
        const words = own ? (own.type === 'text' || own.type === 'paragraph' ? inline(own.tokens ?? [own]) : inline([{ type: 'html', raw: own.raw.trim() } as Token])) : [];
        const tick = item.task ? chars(item.checked ? '☑ ' : '☐ ') : [];
        return [{ kind: list.ordered ? 'ol' as const : 'li' as const, level, chars: trim(withThings([...tick, ...words.filter((c, i) => !(item.task && i === 0 && c.ch === ' '))])) }, ...blocksFrom(own ? rest : item.tokens, level + 1)];
      });
    }
    if (t.type === 'paragraph' || t.type === 'text') {
      const words = trim(inline(t.tokens ?? [t]));
      const allCode = words.length > 0 && words.every((c) => c.code);
      return [allCode ? { kind: 'code', level: 0, chars: words } : text('p', words)];
    }
    return t.raw.trim() ? [text('p', chars(t.raw.trim().replace(/\n/g, '\v')))] : [];
  }).filter((b) => b.kind === 'code' || b.kind === 'table' || b.chars.length);
}
export const parseMarkdown = (md: string): Block[] => withinCode(blocksFrom(marked.lexer(md.replace(/\r\n/g, '\n'))));

// ---- Blocks → Markdown

const escape = (s: string) => s.replace(/[\\`*_[\]<~|]/g, '\\$&').replace(/&(?=#?\w+;)/g, '\\&').replace(/\v/g, '  \n');
const MARKS = [['s', '~~'], ['b', '**'], ['i', '*']] as const;

function inlineMarkdown(list: Char[], plain: boolean): string {
  let out = '';
  for (let i = 0; i < list.length;) {
    let j = i + 1;
    while (j < list.length && sameMarks(list[i]!, list[j]!) && !list[i]!.thing === !list[j]!.thing) j++;
    const run = list.slice(i, j), c = run[0]!;
    i = j;
    const raw = textOf(run);
    if (plain || c.thing) { out += c.thing ? raw : escape(raw); continue; }
    const [, before, words, after] = raw.match(/^(\s*)([\s\S]*?)(\s*)$/)! as [string, string, string, string];
    if (!words) { out += escape(raw); continue; }
    const marks = MARKS.filter(([k]) => c[k]).map(([, m]) => m);
    const inner = c.code ? `\`${words}\`` : escape(words);
    const link = c.link ? `[${inner}](${c.link.replace(/[ ()<>\\]/g, encodeURIComponent).replace(/\(/g, '%28').replace(/\)/g, '%29')})` : inner;
    out += escape(before) + marks.join('') + link + [...marks].reverse().join('') + escape(after);
  }
  return out;
}
// Words that would start a list or heading. Quotes and lines have no Google Docs form, so they are kept there as typed: "> " and "---".
const lineStart = (md: string) => md.replace(/^(#{1,6}|[+=-])(?=\s|$)/, '\\$1').replace(/^(\d+)(?=[.)](\s|$))/, '$1\\').replace(/^(?=[=-]{2,}\s*$)/, (_, at: number, all: string) => (all.trim() === '---' && at === 0 ? '' : '\\')).replace(/^>(?! )/, '\\>');

function blockMarkdown(b: Block, plain = false): string {
  if (b.kind === 'table') {
    const row = (cells: Char[][]) => `| ${cells.map((c) => inlineMarkdown(c, plain).replace(/ {2}\n/g, ' ')).join(' | ')} |`;
    return [row(b.cells![0]!), `|${' --- |'.repeat(b.cells![0]!.length)}`, ...b.cells!.slice(1).map(row)].join('\n');
  }
  const words = inlineMarkdown(b.chars, plain);
  if (b.kind[0] === 'h') return `${'#'.repeat(Number(b.kind[1]))} ${words}`;
  if (isList(b.kind)) return lineStart(words).replace(/^---$/, '\\---').replace(/^☐ ?/, '[ ] ').replace(/^☑ ?/, '[x] ');
  return b.kind === 'p' ? lineStart(words) : textOf(b.chars);
}

const words = (b: Block) => (b.cells ? b.cells.map((r) => r.map(textOf).join('|')).join('|') : textOf(b.chars)).replace(/\s+/g, ' ').trim();
const same = (u: Unit, b: Block) => (u.kind === 'fixed' ? !!u.shown && u.shown.kind === b.kind && words(u.shown) === words(b) : sameBlock(u, b));
const sameBlock = (u: Unit, b: Block) => u.kind === b.kind && u.level === b.level && (b.cells
  ? u.cells!.length === b.cells.length && u.cells!.every((r, y) => r.length === b.cells![y]!.length && r.every((c, x) => sameChars(trim(c), b.cells![y]![x]!, u.loose)))
  : u.kind === 'code' ? textOf(u.chars) === textOf(b.chars) : sameChars(trim(u.chars), trim(b.chars), u.loose));

// ---- Reading a Doc

const THINGS: Record<string, string> = { inlineObjectElement: 'picture', footnoteReference: 'footnote', pageBreak: 'page break', columnBreak: 'column break', horizontalRule: 'line', equation: 'equation', person: 'person', richLink: 'link chip', dateElement: 'date' };

function paragraphChars(p: z.infer<typeof Paragraph>): Char[] {
  const out = p.elements.flatMap((e): Char[] => {
    if (!e.textRun) {
      const name = THINGS[Object.keys(e).find((k) => k in THINGS) ?? ''] ?? 'item';
      return Array.from({ length: e.endIndex - e.startIndex }, (_, i) => ({ ch: '', thing: i ? '' : `⟦${name}⟧` }));
    }
    const { bold: b, italic, strikethrough: s, link, weightedFontFamily: font } = e.textRun.textStyle;
    const marks = { ...(b && { b }), ...(italic && { i: true }), ...(s && { s }), ...(link?.url && { link: link.url }), ...(MONO.test(font?.fontFamily ?? '') && { code: true }) };
    return e.textRun.content.split('').map((ch) => ({ ...marks, ch }));
  });
  if (out.at(-1)?.ch === '\n') out.pop();
  return out;
}

/** The parts of a Doc that LifeOS shows. Empty lines and bullets are left out here and left alone in the Doc. */
export function readUnits(doc: GoogleDoc): Unit[] {
  let units: Unit[] = [];
  doc.body.content.forEach((el, at) => {
    const base = { start: el.startIndex, end: el.endIndex, level: 0, loose: false, bulletLevel: null, at };
    if (el.paragraph) {
      const p = el.paragraph;
      const list = paragraphChars(p);
      const newline = p.elements.at(-1)?.textRun;
      const mono = list.length ? list.every((c) => c.code) : MONO.test(newline?.textStyle.weightedFontFamily?.fontFamily ?? '');
      const heading = p.paragraphStyle.namedStyleType?.match(/^HEADING_([1-6])$/)?.[1] ?? (p.paragraphStyle.namedStyleType === 'TITLE' ? '1' : null);
      if (!trim(list).length && (!mono || p.bullet)) return;
      const glyph = p.bullet && doc.lists[p.bullet.listId]?.listProperties.nestingLevels[p.bullet.nestingLevel]?.glyphType;
      const kind: Kind = p.bullet ? (glyph && !/^(GLYPH_TYPE_UNSPECIFIED|NONE)$/.test(glyph) ? 'ol' : 'li') : mono ? 'code' : heading ? `h${heading}` as Kind : 'p';
      units.push({ ...base, kind, chars: list, bulletLevel: p.bullet ? p.bullet.nestingLevel : null });
    } else if (el.table) {
      const grid = el.table.tableRows.map((r) => r.tableCells.map((c): Cell | null => {
        const [only, more] = c.content;
        if (!only?.paragraph || more || only.paragraph.bullet || (c.tableCellStyle && (c.tableCellStyle.rowSpan !== 1 || c.tableCellStyle.columnSpan !== 1))) return null;
        return { start: only.startIndex, end: only.endIndex, chars: paragraphChars(only.paragraph) };
      }));
      if (grid.every((r) => r.length === el.table!.columns && r.every(Boolean))) {
        units.push({ ...base, kind: 'table', chars: [], grid: grid as Cell[][], cells: (grid as Cell[][]).map((r) => r.map((c) => c.chars)) });
      } else {
        // Joined cells, or several lines in a cell: Markdown tables have neither.
        const cells = el.table.tableRows.map((r) => r.tableCells.map((c) => c.content.flatMap((x, i) => (x.paragraph ? [...(i ? chars(' ') : []), ...paragraphChars(x.paragraph)] : chars(' ⟦table⟧')))));
        units.push({ ...base, kind: 'fixed', chars: [], cells });
      }
    } else if (el.tableOfContents) units.push({ ...base, kind: 'fixed', chars: [{ ch: '', thing: '⟦table of contents⟧' }] });
  });
  units = withinCode(units);
  // Markdown can only go one step deeper at a time.
  units.forEach((u, i) => { const before = units[i - 1]; u.level = Math.min(u.bulletLevel ?? 0, before && isList(before.kind) ? before.level + 1 : 0); });
  // What can't be read back from its own Markdown is shown as plain words, and its formatting is left alone.
  for (const u of units) if (u.kind !== 'fixed' && !readsBack(u, false)) { u.loose = true; if (!readsBack(u, true)) u.kind = 'fixed'; }
  for (const u of units) if (u.kind === 'fixed') u.shown = parseMarkdown(fixedMarkdown(u))[0];
  return units;
}
function readsBack(u: Unit, plain: boolean) {
  if (u.chars.some((c) => c.thing === '')) return false; // a thing longer than one position, which positions here can't follow
  if (u.kind === 'code') return !textOf(u.chars).startsWith('```');
  const md = blockMarkdown(u, plain);
  const back = parseMarkdown(isList(u.kind) ? `${u.kind === 'ol' ? '1.' : '-'} ${md}` : md);
  return back.length === 1 && same({ ...u, level: 0, loose: plain }, back[0]!);
}

const fixedMarkdown = (u: Unit) => (u.cells ? blockMarkdown({ kind: 'table', level: 0, chars: [], cells: u.cells.map((r) => Array.from({ length: Math.max(...u.cells!.map((x) => x.length)) }, (_, i) => r[i] ?? [])) }, true) : textOf(u.chars).trim().replace(/[!-/:-@[-`{-~]/g, '\\$&').replace(/\v/g, '  \n'));

export function toMarkdown(units: Unit[]): string {
  let out = '';
  const numbers: number[] = [];
  units.forEach((u, i) => {
    const before = units[i - 1], after = units[i + 1];
    if (u.kind === 'code') {
      out += before?.kind === 'code' ? '\n' : `${out && '\n\n'}\`\`\`\n`;
      out += textOf(u.chars) + (after?.kind === 'code' ? '' : '\n```');
      return;
    }
    if (!isList(u.kind)) { numbers.length = 0; out += (out && '\n\n') + (u.kind === 'fixed' ? fixedMarkdown(u) : blockMarkdown(u, u.loose)); return; }
    numbers.length = Math.min(numbers.length, u.level + 1);
    const joined = before && isList(before.kind) && (before.kind === u.kind || before.level !== u.level);
    if (!joined) numbers.length = u.level;
    numbers[u.level] = (numbers[u.level] ?? 0) + 1;
    out += (out && (joined ? '\n' : '\n\n')) + '    '.repeat(u.level) + (u.kind === 'ol' ? `${numbers[u.level]}. ` : '- ') + blockMarkdown(u, u.loose).replace(/\n/g, `\n${'    '.repeat(u.level + 1)}`);
  });
  return out && `${out}\n`;
}

// ---- Writing

const range = (startIndex: number, endIndex: number) => ({ startIndex, endIndex });
const textStyle = (from: number, to: number, style: object, fields: string): DocRequest => ({ updateTextStyle: { range: range(from, to), textStyle: style, fields } });
const NAMED = (k: Kind) => (k[0] === 'h' ? `HEADING_${k[1]}` : 'NORMAL_TEXT');

function markRuns(list: Char[], at: number, font: boolean): DocRequest[] {
  const out: DocRequest[] = [];
  for (let i = 0; i < list.length;) {
    let j = i + 1;
    while (j < list.length && sameMarks(list[i]!, list[j]!)) j++;
    const c = list[i]!;
    out.push(textStyle(at + i, at + j, { bold: !!c.b, italic: !!c.i, strikethrough: !!c.s, ...(c.link && { link: { url: c.link } }), ...(c.code && CODE_FONT) }, `bold,italic,strikethrough,link${font || c.code ? ',weightedFontFamily' : ''}`));
    i = j;
  }
  return out;
}

/** Changes the words that differ and nothing around them. Requests run from the end, so earlier positions stay right. */
function editText(oldAll: Char[], next: Char[], startAll: number, loose: boolean): DocRequest[] {
  // Spaces and tabs around a line don't exist in Markdown, so they are left alone.
  const lead = oldAll.findIndex((c) => !blank(c));
  const old = trim(oldAll), start = startAll + Math.max(lead, 0);
  const out: DocRequest[] = [];
  // Pictures and chips can't be made again, so the words are compared between them.
  const cuts: [number, number][] = [[-1, -1]];
  old.forEach((c, i) => {
    if (!c.thing) return;
    const j = next.findIndex((n, k) => k > cuts.at(-1)![1] && n.thing === c.thing);
    if (j >= 0) cuts.push([i, j]);
  });
  cuts.push([old.length, next.length]);
  for (let n = cuts.length - 1; n > 0; n--) {
    const [a0, b0] = cuts[n - 1]!, [a1, b1] = cuts[n]!;
    const a = old.slice(a0 + 1, a1), b = next.slice(b0 + 1, b1);
    // What follows a picture's own character, when it takes more than one, belongs to the picture.
    let p = 0, s = 0;
    while (p < a.length && p < b.length && sameChar(a[p]!, b[p]!, loose)) p++;
    while (s < a.length - p && s < b.length - p && sameChar(a[a.length - 1 - s]!, b[b.length - 1 - s]!, loose)) s++;
    if (p && /[\ud800-\udbff]/.test(a[p - 1]!.ch)) p--; // never half an emoji
    if (s && /[\udc00-\udfff]/.test(a[a.length - s]!.ch)) s--;
    const gone = a.slice(p, a.length - s), added = b.slice(p, b.length - s).flatMap((c) => (c.thing ? chars(c.thing) : [c]));
    if (!gone.length && !added.length) continue;
    const at = start + a0 + 1 + p;
    const font = gone.some((c) => c.code) || !!a[p - 1]?.code || !!a[p]?.code;
    if (gone.length !== added.length || !sameChars(gone, added, true)) {
      if (added.length) out.push({ insertText: { location: { index: at }, text: added.map((c) => c.ch).join('') } });
      // Written first and removed after, so the new words take over the look of the old ones.
      if (gone.length) out.push({ deleteContentRange: { range: range(at + added.length, at + added.length + gone.length) } });
    }
    if (added.length && !loose) out.push(...markRuns(added, at, font));
  }
  return out;
}

type Step = { edit: Unit; to: Block } | { remove: Unit } | { insert: Block; after: Unit | null };
const isText = (b: Block) => b.kind !== 'table' && b.kind !== 'fixed';

function steps(units: Unit[], blocks: Block[]): Step[] {
  let head = 0, tail = 0;
  while (head < units.length && head < blocks.length && same(units[head]!, blocks[head]!)) head++;
  while (tail < units.length - head && tail < blocks.length - head && same(units.at(-1 - tail)!, blocks.at(-1 - tail)!)) tail++;
  const a = units.slice(head, units.length - tail), b = blocks.slice(head, blocks.length - tail);
  const best = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) best[i]![j] = same(a[i]!, b[j]!) ? best[i + 1]![j + 1]! + 1 : Math.max(best[i + 1]![j]!, best[i]![j + 1]!);

  const out: Step[] = [];
  let kept: Unit | null = units[head - 1] ?? null;
  let gone: Unit[] = [], added: Block[] = [];
  // Steps stay in the Doc's order: a new block comes right after the last one kept, before anything removed there.
  const insert = (b: Block) => {
    let i = out.length;
    for (let s = out[i - 1]; s && 'remove' in s && s.remove.at > (kept?.at ?? -1); s = out[i - 1]) i--;
    out.splice(i, 0, { insert: b, after: kept });
  };
  const settle = () => {
    while (gone.length || added.length) {
      const u = gone[0], n = added[0];
      if (u?.kind === 'fixed' && n) throw new FixedPart();
      if (u && n && isText(u) === isText(n)) { out.push({ edit: u, to: n }); kept = u; gone.shift(); added.shift(); }
      else if (u && (!n || gone.length > added.length || isText(u) !== isText(n))) { out.push({ remove: u }); gone.shift(); if (n && isText(u) !== isText(n)) { insert(n); added.shift(); } }
      else { insert(n!); added.shift(); }
    }
  };
  for (let i = 0, j = 0; i < a.length || j < b.length;) {
    if (i < a.length && j < b.length && same(a[i]!, b[j]!)) { settle(); kept = a[i]!; i++; j++; }
    else if (j < b.length && (i === a.length || best[i]![j + 1]! >= best[i + 1]![j]!)) added.push(b[j++]!);
    else gone.push(a[i++]!);
  }
  settle();
  return out;
}

const cellAt = (table: Unit, rowIndex: number, columnIndex: number) => ({ tableStartLocation: { index: table.start }, rowIndex, columnIndex });
function editTable(u: Unit, to: Block): DocRequest[] {
  const old = u.grid!, next = to.cells!;
  // Rows and columns first; the words follow once the Doc has been read again.
  const resize = (count: number, want: number, sameAt: (i: number, j: number) => boolean, add: (at: number, after: boolean) => DocRequest, drop: (at: number) => DocRequest) => {
    let p = 0, s = 0;
    while (p < Math.min(count, want) && sameAt(p, p)) p++;
    while (s < Math.min(count, want) - p && sameAt(count - 1 - s, want - 1 - s)) s++;
    return Array.from({ length: Math.abs(want - count) }, () => (want > count ? add(Math.max(count - s - 1, 0), count - s > 0) : drop(count - s - (count - want))));
  };
  if (old.length !== next.length) {
    return resize(old.length, next.length, (i, j) => old[i]!.length === next[j]!.length && old[i]!.every((c, x) => sameChars(trim(c.chars), next[j]![x]!, u.loose)),
      (at, insertBelow) => ({ insertTableRow: { tableCellLocation: cellAt(u, at, 0), insertBelow } }), (at) => ({ deleteTableRow: { tableCellLocation: cellAt(u, at, 0) } }));
  }
  if (old[0]!.length !== next[0]!.length) {
    return resize(old[0]!.length, next[0]!.length, (i, j) => old.every((r, y) => sameChars(trim(r[i]!.chars), next[y]![j]!, u.loose)),
      (at, insertRight) => ({ insertTableColumn: { tableCellLocation: cellAt(u, 0, at), insertRight } }), (at) => ({ deleteTableColumn: { tableCellLocation: cellAt(u, 0, at) } }));
  }
  return old.flatMap((r, y) => r.map((c, x) => ({ c, to: next[y]![x]! }))).reverse().flatMap(({ c, to: words }) => (sameChars(trim(c.chars), words, u.loose) ? [] : editText(c.chars, words, c.start, u.loose)));
}

/**
 * The next requests that bring the Doc closer to `blocks`; none when it is there. Some changes need the Doc to be read again
 * first (words in a new table, making a list), so this is repeated until it returns nothing.
 */
export function nextRequests(doc: GoogleDoc, blocks: Block[]): DocRequest[] {
  const units = readUnits(doc);
  const content = doc.body.content;
  const list = steps(units, blocks);
  const out: DocRequest[] = [];
  const later: { unit: Unit; to: Block }[] = []; // only the list marker differs

  for (let n = list.length - 1; n >= 0; n--) {
    const step = list[n]!;
    if ('remove' in step) {
      // Neighbours go in one piece.
      const last = step.remove;
      let first = last;
      for (let prev = list[n - 1]; prev && 'remove' in prev && prev.remove.end === first.start; prev = list[n - 1]) { first = prev.remove; n--; }
      const after = content[last.at + 1], before = content[first.at - 1];
      let [from, to] = [first.start, last.end];
      // The Doc's last line break, and one before a table, can't be removed.
      if (!after) { to--; if (before?.paragraph) from--; } else if (!after.paragraph && last.kind !== 'table') to--;
      if (to > from) out.push({ deleteContentRange: { range: range(from, to) } });
    } else if ('insert' in step) {
      const { insert: b, after } = step;
      const near = after ? content[after.at]! : null;
      const follows = near?.paragraph ? null : content[after ? after.at + 1 : content.findIndex((c) => c.paragraph || c.table || c.tableOfContents)];
      if (!near?.paragraph && !follows?.paragraph) throw new FixedPart();
      const at = near?.paragraph ? near.endIndex - 1 : follows!.startIndex;
      if (b.kind === 'table') { out.push({ insertTable: { rows: b.cells!.length, columns: b.cells![0]!.length, location: { index: at } } }); continue; }
      const words = b.chars.flatMap((c) => (c.thing ? chars(c.thing) : [c]));
      const text = words.map((c) => c.ch).join('');
      out.push({ insertText: { location: { index: at }, text: near?.paragraph ? `\n${text}` : `${text}\n` } });
      const start = near?.paragraph ? at + 1 : at, end = start + text.length + 1;
      const like = near?.paragraph ? after! : null;
      const alike = !!like && like.kind === b.kind;
      if (!alike) {
        if (like ? like.bulletLevel !== null : follows?.paragraph?.bullet) out.push({ deleteParagraphBullets: { range: range(start, end) } });
        out.push({ updateParagraphStyle: { range: range(start, end), paragraphStyle: { namedStyleType: NAMED(b.kind) }, fields: 'namedStyleType,alignment,indentStart,indentFirstLine,indentEnd' } });
        out.push(textStyle(start, end, b.kind === 'code' ? CODE_FONT : {}, '*'));
      }
      if (text && b.kind !== 'code') out.push(...markRuns(words, start, alike && like.chars.some((c) => c.code)));
    } else if (step.to.kind === 'table') out.push(...editTable(step.edit, step.to));
    else {
      const { edit: u, to } = step;
      const words = u.kind === 'code' && to.kind === 'code' ? editText(u.chars, to.chars, u.start, true) : editText(u.chars, to.chars, u.start, u.loose);
      out.push(...words);
      if (!words.length && u.kind === 'code' && to.kind === 'code') throw new FixedPart(); // only spaces around code differ
      const shift = words.length ? to.chars.reduce((sum, c) => sum + (c.thing ? 1 : 1), 0) - trim(u.chars).length : 0;
      const [start, end] = [u.start, u.end + shift];
      const marker = isList(to.kind) && (u.kind !== to.kind || u.level !== to.level);
      if (isList(u.kind) && !isList(to.kind)) {
        out.push({ deleteParagraphBullets: { range: range(start, end) } }, { updateParagraphStyle: { range: range(start, end), paragraphStyle: { namedStyleType: NAMED(to.kind) }, fields: 'namedStyleType,indentStart,indentFirstLine' } });
      } else if (u.kind !== to.kind && !isList(to.kind) && NAMED(u.kind) !== NAMED(to.kind)) {
        out.push({ updateParagraphStyle: { range: range(start, end), paragraphStyle: { namedStyleType: NAMED(to.kind) }, fields: 'namedStyleType' } });
      }
      if (u.kind !== to.kind && (u.kind === 'code' || to.kind === 'code')) out.push(textStyle(start, end, to.kind === 'code' ? CODE_FONT : {}, 'weightedFontFamily'));
      if (marker && !words.length) later.push({ unit: u, to });
    }
  }
  return out.length ? out : markers(later);
}

// Items next to each other are made in one go, or each would start a list of its own.
function markers(found: { unit: Unit; to: Block }[]): DocRequest[] {
  const out: DocRequest[] = [];
  for (let i = 0; i < found.length;) {
    let j = i + 1; // `found` runs from the end of the Doc to its start
    while (j < found.length && found[j]!.unit.end === found[j - 1]!.unit.start && found[j]!.to.kind === found[i]!.to.kind) j++;
    const group = found.slice(i, j);
    const start = group.at(-1)!.unit.start;
    let end = group[0]!.unit.end;
    for (const { unit, to } of group) {
      if (unit.bulletLevel !== null) out.push({ deleteParagraphBullets: { range: range(unit.start, unit.end) } });
      if (to.level) out.push({ insertText: { location: { index: unit.start }, text: '\t'.repeat(to.level) } });
      end += to.level;
    }
    out.push({ createParagraphBullets: { range: range(start, end), bulletPreset: group[0]!.to.kind === 'ol' ? 'NUMBERED_DECIMAL_ALPHA_ROMAN' : 'BULLET_DISC_CIRCLE_SQUARE' } });
    i = j;
  }
  return out;
}
