import { GoogleDoc, type DocRequest } from '../src/projects/google-doc';

// A small stand-in for the Google Docs API, following its documented rules for positions, inherited styles and what can't be deleted.
type Style = Record<string, unknown>;
interface Char { ch: string; style: Style; thing?: string }
interface Para { chars: Char[]; end: Style; style: Style; bullet?: { listId: string; nestingLevel: number } }
interface Table { rows: Para[][][] }
type El = Para | Table;
const isTable = (e: El): e is Table => 'rows' in e;
interface Spot { para: Para; list: El[]; i: number; start: number }
export const para = (text: string, style: Style = {}, runs: Style = {}): Para => ({ chars: text.split('').map((ch) => ({ ch, style: { ...runs } })), end: { ...runs }, style: { namedStyleType: 'NORMAL_TEXT', ...style } });

export class FakeDoc {
  revision = 1;
  lists: Record<string, string> = {};
  constructor(public els: El[], public title = 'Doc') { if (!els.length) els.push(para('')); }

  private walk() {
    const spots: Spot[] = [];
    const tables: { table: Table; start: number }[] = [];
    const visit = (list: El[], from: number): [object[], number] => {
      let at = from;
      const out = list.map((e, i) => {
        const start = at;
        if (isTable(e)) {
          tables.push({ table: e, start });
          at++;
          const tableRows = e.rows.map((row) => { at++; return { tableCells: row.map((cell) => { at++; const [content, end] = visit(cell, at); at = end; return { content }; }) }; });
          at++;
          return { startIndex: start, endIndex: at, table: { rows: e.rows.length, columns: e.rows[0]!.length, tableRows } };
        }
        spots.push({ para: e, list, i, start });
        const elements: object[] = [];
        for (const c of [...e.chars, { ch: '\n', style: e.end } as Char]) {
          const last = elements.at(-1) as { endIndex: number; textRun?: { content: string; textStyle: Style } } | undefined;
          if (c.thing) elements.push({ startIndex: at, endIndex: at + 1, [c.thing]: {} });
          else if (last?.textRun && JSON.stringify(last.textRun.textStyle) === JSON.stringify(c.style)) { last.textRun.content += c.ch; last.endIndex++; }
          else elements.push({ startIndex: at, endIndex: at + 1, textRun: { content: c.ch, textStyle: { ...c.style } } });
          at++;
        }
        return { startIndex: start, endIndex: at, paragraph: { elements, paragraphStyle: { ...e.style }, ...(e.bullet && { bullet: e.bullet }) } };
      });
      return [out, at];
    };
    const [content, end] = visit(this.els, 1);
    return { content, spots, tables, end };
  }
  json() {
    return GoogleDoc.parse({
      documentId: 'doc', title: this.title, revisionId: `r${this.revision}`, body: { content: [{ endIndex: 1, sectionBreak: {} }, ...this.walk().content] },
      lists: Object.fromEntries(Object.entries(this.lists).map(([id, glyphType]) => [id, { listProperties: { nestingLevels: Array.from({ length: 9 }, () => ({ glyphType })) } }])),
    });
  }

  private at(index: number) {
    const s = this.walk().spots.find((x) => index >= x.start && index <= x.start + x.para.chars.length);
    if (!s) throw new Error(`No paragraph at ${index}`);
    return s;
  }
  private touching(r: { startIndex: number; endIndex: number }) {
    if (r.endIndex <= r.startIndex) throw new Error('Empty range');
    if (r.endIndex > this.walk().end) throw new Error('Range is past the end');
    return this.walk().spots.filter((s) => s.start < r.endIndex && s.start + s.para.chars.length + 1 > r.startIndex);
  }

  apply(requests: DocRequest[]) {
    for (const req of requests) {
      const [[name, body]] = Object.entries(req) as [[string, never]];
      (this as unknown as Record<string, (b: unknown) => void>)[name]!(body);
    }
    this.revision++;
  }
  insertText({ location, text }: { location: { index: number }; text: string }) {
    for (const [n, ch] of text.split('').entries()) {
      const { para: p, list, i, start } = this.at(location.index + n);
      const k = location.index + n - start;
      const style = { ...(p.chars[k - 1]?.style ?? p.chars[k]?.style ?? p.end) };
      if (ch !== '\n') p.chars.splice(k, 0, { ch, style });
      else list.splice(i, 1, { ...structuredClone(p), chars: p.chars.slice(0, k), end: style }, { ...p, chars: p.chars.slice(k) });
    }
  }
  deleteContentRange({ range: r }: { range: { startIndex: number; endIndex: number } }) {
    const { end, tables } = this.walk();
    if (r.endIndex <= r.startIndex) throw new Error('Empty range');
    if (r.endIndex >= end) throw new Error('The last line break can’t be deleted');
    for (const t of tables.reverse()) {
      const stop = t.start + this.sizeOf(t.table);
      if (r.startIndex <= t.start && r.endIndex >= stop) { this.els.splice(this.els.indexOf(t.table), 1); r = { startIndex: r.startIndex, endIndex: r.endIndex - (stop - t.start) }; }
      else if (r.startIndex < stop && r.endIndex > t.start && !(r.startIndex > t.start && r.endIndex < stop)) throw new Error('Part of a table');
      else if (r.endIndex === t.start && r.startIndex < t.start) throw new Error('The line break before a table can’t be deleted');
    }
    for (let n = r.endIndex - 1; n >= r.startIndex; n--) {
      const { para: p, list, i, start } = this.at(n);
      if (n - start < p.chars.length) { p.chars.splice(n - start, 1); continue; }
      const next = list[i + 1];
      if (!next || isTable(next)) throw new Error('That line break can’t be deleted');
      // A whole line leaves the next one as it was; otherwise the two become one with the first one's style.
      if (r.startIndex <= start) { list.splice(i, 2, { ...next, chars: [...p.chars, ...next.chars] }); } else list.splice(i, 2, { ...p, chars: [...p.chars, ...next.chars], end: next.end });
    }
  }
  private sizeOf(t: Table) { return 2 + t.rows.reduce((n, r) => n + 1 + r.reduce((m, c) => m + 1 + c.reduce((k, e) => k + (e as Para).chars.length + 1, 0), 0), 0); }
  updateTextStyle({ range: r, textStyle, fields }: { range: { startIndex: number; endIndex: number }; textStyle: Style; fields: string }) {
    for (const s of this.touching(r)) [...s.para.chars, { get style() { return s.para.end; }, set style(v) { s.para.end = v; } }].forEach((c, k) => {
      if (s.start + k < r.startIndex || s.start + k >= r.endIndex) return;
      const next = fields === '*' ? {} : { ...c.style };
      for (const f of fields === '*' ? Object.keys(textStyle) : fields.split(',')) { if (textStyle[f]) next[f] = textStyle[f]; else delete next[f]; }
      c.style = next;
    });
  }
  updateParagraphStyle({ range: r, paragraphStyle, fields }: { range: { startIndex: number; endIndex: number }; paragraphStyle: Style; fields: string }) {
    for (const { para: p } of this.touching(r)) for (const f of fields.split(',')) { if (paragraphStyle[f]) p.style[f] = paragraphStyle[f]; else delete p.style[f]; }
  }
  deleteParagraphBullets({ range: r }: { range: { startIndex: number; endIndex: number } }) { for (const { para: p } of this.touching(r)) delete p.bullet; }
  createParagraphBullets({ range: r, bulletPreset }: { range: { startIndex: number; endIndex: number }; bulletPreset: string }) {
    const found = this.touching(r);
    const glyph = bulletPreset.startsWith('NUMBERED') ? 'DECIMAL' : 'GLYPH_TYPE_UNSPECIFIED';
    const before = found[0]!.list[found[0]!.i - 1];
    const joined = before && !isTable(before) && before.bullet && this.lists[before.bullet.listId] === glyph ? before.bullet.listId : null;
    const listId = joined ?? `list${Object.keys(this.lists).length + 1}`;
    this.lists[listId] = glyph;
    for (const { para: p } of found) {
      const tabs = p.chars.findIndex((c) => c.ch !== '\t');
      const level = tabs < 0 ? p.chars.length : tabs;
      p.chars.splice(0, level);
      p.bullet = { listId, nestingLevel: level };
    }
  }
  insertTable({ rows, columns, location }: { rows: number; columns: number; location: { index: number } }) {
    this.insertText({ location, text: '\n' });
    const { list, i } = this.at(location.index + 1);
    list.splice(i, 0, { rows: Array.from({ length: rows }, () => Array.from({ length: columns }, () => [para('')])) });
  }
  private table(c: { tableStartLocation: { index: number }; rowIndex: number }) {
    const t = this.walk().tables.find((x) => x.start === c.tableStartLocation.index)?.table;
    if (!t?.rows[c.rowIndex]) throw new Error('No such table row');
    return t.rows;
  }
  insertTableRow({ tableCellLocation: c, insertBelow }: { tableCellLocation: never; insertBelow: boolean }) { const rows = this.table(c); rows.splice((c as { rowIndex: number }).rowIndex + (insertBelow ? 1 : 0), 0, rows[0]!.map(() => [para('')])); }
  deleteTableRow({ tableCellLocation: c }: { tableCellLocation: never }) { this.table(c).splice((c as { rowIndex: number }).rowIndex, 1); }
  insertTableColumn({ tableCellLocation: c, insertRight }: { tableCellLocation: never; insertRight: boolean }) { for (const r of this.table(c)) r.splice((c as { columnIndex: number }).columnIndex + (insertRight ? 1 : 0), 0, [para('')]); }
  deleteTableColumn({ tableCellLocation: c }: { tableCellLocation: never }) { for (const r of this.table(c)) { if (r.length <= (c as { columnIndex: number }).columnIndex) throw new Error('No such column'); r.splice((c as { columnIndex: number }).columnIndex, 1); } }
}
