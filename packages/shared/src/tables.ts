import { z } from 'zod';
import { addDays, type IsoDate } from './dates';
import { Id } from './ids';
import { csvDate, parseCsv } from './money';
import type { StoredFile } from './projects';
import { PROJECT_COLORS } from './tasks';

// A project's own tables, such as job or college applications. The first column is always the row's name.
export const COLUMN_TYPES = ['text', 'number', 'date', 'status', 'tags', 'checkbox', 'link', 'files', 'email', 'phone', 'edited'] as const;
export type ColumnType = (typeof COLUMN_TYPES)[number];
export const COLUMN_LABELS: Record<ColumnType, string> = { text: 'Text', number: 'Number', date: 'Date', status: 'Status', tags: 'Tags', checkbox: 'Checkbox', link: 'Link', files: 'Files', email: 'Email', phone: 'Phone', edited: 'Last edited' };
/** Tags are kept as option ids and files as attachment ids. */
export type Cell = string | number | boolean | string[] | null;

const Key = z.string().regex(/^[a-z0-9-]{1,36}$/);
const TableOption = z.object({ id: Key, name: z.string().trim().min(1).max(60), color: z.string().refine((c) => (PROJECT_COLORS as readonly string[]).includes(c), 'Not a colour LifeOS has') });
const TableColumn = z.object({ id: Key, name: z.string().trim().min(1).max(60), type: z.enum(COLUMN_TYPES), options: z.array(TableOption).max(30).optional(), money: z.boolean().optional() });
export type TableOption = z.infer<typeof TableOption>;
export type TableColumn = z.infer<typeof TableColumn>;

const unique = (list: { id: string }[]) => new Set(list.map((x) => x.id)).size === list.length;
const Columns = z.array(TableColumn).min(1).max(40)
  .refine((c) => unique(c) && c.every((x) => unique(x.options ?? [])), 'Each column and option needs its own id')
  .refine((c) => c[0]!.type === 'text', 'The first column holds the name, so it has to be text');

export const VIEW_KINDS = { table: 'Table', board: 'Board', calendar: 'Calendar' } as const;
export type ViewKind = keyof typeof VIEW_KINDS;
export const TOTALS = { count: 'Count', sum: 'Sum', average: 'Average', next: 'Next' } as const;
export type Total = keyof typeof TOTALS;
/** `values` are option ids, words, or one of the names in `filterChoices`. '' stands for an empty cell. */
const TableFilter = z.object({ column: Key, values: z.array(z.string().max(5000)).max(100), min: z.number().finite().optional(), max: z.number().finite().optional() });
const View = z.object({
  id: Key, name: z.string().trim().min(1).max(60), as: z.enum(['table', 'board', 'calendar']),
  filters: z.array(TableFilter).max(40), sort: z.object({ id: Key, down: z.boolean() }).nullable(),
  group: Key.nullable(), date: Key.nullable(), hidden: z.array(Key).max(40), totals: z.record(Key, z.enum(['count', 'sum', 'average', 'next'])),
});
export type TableFilter = z.infer<typeof TableFilter>;
export type TableViewSettings = z.infer<typeof View>;

const Name = z.string().trim().min(1).max(80);
const Cells = z.record(Key, z.union([z.string().max(5000), z.number(), z.boolean(), z.array(z.string().max(60)).max(50), z.null()]));
export const MAX_ROWS = 5000;
export const TableCreate = z.object({ id: Id, projectId: Id.nullable(), name: Name, columns: Columns, rows: z.array(Cells).max(MAX_ROWS).optional() });
export const TablePatch = z.object({ name: Name, columns: Columns, view: Key, views: z.array(View).min(1).max(20).refine(unique, 'Each view needs its own id') }).partial();
export const RowCreate = z.object({ id: Id, cells: Cells, sortOrder: z.number().finite() });
export const RowPatch = z.object({ cells: Cells, sortOrder: z.number().finite(), notePath: z.string().max(1000).nullable() }).partial();

/** `view` is the id of the view that was open last. A table without a project is only on the Tables page. */
export interface ProjectTable { id: string; projectId: string | null; name: string; columns: TableColumn[]; view: string; views: TableViewSettings[] }
/** `notePath` is the row's note in the project's notes folder. */
export interface TableRow { id: string; tableId: string; cells: Record<string, Cell>; sortOrder: number; notePath: string | null; updatedAt: string }

const optionOf = (column: TableColumn, text: string) => column.options?.find((o) => o.id === text) ?? column.options?.find((o) => o.name.toLowerCase() === text.toLowerCase());

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** A date as people or Notion write it ("2027-01-04", "1/4/2027", "January 4, 2027 3:00 PM"). `cut` when a time or an end date was left out. */
export function dateIn(text: string): { date: IsoDate; cut: boolean } | null {
  const found = text.trim().match(/^(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}\/\d{1,2}\/\d{2,4}|[a-z]{3,9}\.? \d{1,2}, \d{4})([ T]\d{1,2}:\d{2}.*| →.*)?$/i);
  if (!found) return null;
  const day = found[1]!;
  const words = day.match(/^([a-z]{3})[a-z]*\.? (\d+), (\d+)$/i);
  const date = words ? `${words[3]}-${String(MONTHS.indexOf(words[1]!.toLowerCase()) + 1).padStart(2, '0')}-${words[2]!.padStart(2, '0')}` : csvDate(day);
  return date && z.iso.date().safeParse(date).success ? { date, cut: !!found[2] } : null;
}

/** What a column stores for a value, or null when it doesn't fit. Text for a status column is matched to an option's id or name. */
export function cellFor(column: TableColumn, value: Cell | undefined): Cell {
  if (value === null || value === undefined || value === '') return null;
  if (column.type === 'edited') return null;
  if (column.type === 'files') return Array.isArray(value) && value.length ? value : null;
  if (column.type === 'tags') {
    const wanted = (Array.isArray(value) ? value : String(value).split(',')).map((x) => x.trim()).filter(Boolean);
    const ids = wanted.map((x) => optionOf(column, x)?.id);
    return ids.length && ids.every((x) => x !== undefined) ? [...new Set(ids as string[])] : null;
  }
  if (Array.isArray(value)) return null;
  if (column.type === 'checkbox') return value === true || /^(true|yes|x|1)$/i.test(String(value)) || null;
  const text = String(value).trim();
  if (!text) return null;
  if (column.type === 'number') { const n = typeof value === 'boolean' ? NaN : Number(text.replace(/[,\s$€£]/g, '')); return Number.isFinite(n) ? n : null; }
  if (column.type === 'date') return dateIn(text)?.date ?? null;
  if (column.type === 'status') return optionOf(column, text)?.id ?? null;
  if (column.type === 'email') return z.email().safeParse(text).success ? text : null;
  if (column.type === 'phone') return /^\+?[\d\s().-]{3,40}( ?(x|ext\.?) ?\d+)?$/i.test(text) ? text : null;
  if (column.type === 'link') {
    const url = /^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`;
    return z.url({ protocol: /^https?$/ }).safeParse(url).success ? url : null;
  }
  return String(value);
}

/** A row after its table's columns changed: a value moves over when the new type can hold it, and is dropped with its column. */
export function refit(cells: Record<string, Cell>, before: TableColumn[], after: TableColumn[]): Record<string, Cell> {
  const out: Record<string, Cell> = {};
  for (const column of after) {
    const old = before.find((c) => c.id === column.id);
    if (!old) continue;
    const raw = cells[column.id] ?? null;
    const kept = Array.isArray(raw) && old.type === 'tags' && column.type === 'tags' ? raw.filter((id) => column.options?.some((o) => o.id === id)) : raw;
    const value = old.type === 'files' && column.type !== 'files' ? null : cellFor(column, old.type !== column.type && old.options ? textOf(old, raw) : kept);
    if (value !== null) out[column.id] = value;
  }
  return out;
}

/** A cell as words, to search, sort, group and export. */
export function textOf(column: TableColumn, value: Cell | undefined, files: Pick<StoredFile, 'id' | 'fileName'>[] = []): string {
  if (value === null || value === undefined) return '';
  if (column.type === 'status') return column.options?.find((o) => o.id === value)?.name ?? '';
  if (Array.isArray(value)) return value.map((id) => (column.type === 'files' ? files.find((f) => f.id === id)?.fileName : column.options?.find((o) => o.id === id)?.name)).filter(Boolean).join(', ');
  return String(value);
}

const newView = (as: ViewKind): Omit<TableViewSettings, 'id' | 'name'> => ({ as, filters: [], sort: null, group: null, date: null, hidden: [], totals: {} });
export const makeView = (id: string, name: string, as: ViewKind): TableViewSettings => ({ id, name, ...newView(as) });
/** A table's saved views. Until one is changed: a table, a board when it has a status, and a calendar when it has a date. */
export function viewsOf(t: Pick<ProjectTable, 'views' | 'columns'>): TableViewSettings[] {
  if (t.views.length) return t.views;
  const kinds: ViewKind[] = ['table', ...(t.columns.some((c) => c.type === 'status') ? ['board' as const] : []), ...(t.columns.some((c) => c.type === 'date') ? ['calendar' as const] : [])];
  return kinds.map((k) => ({ ...makeView(k, VIEW_KINDS[k], k), ...(k === 'table' && { totals: { [t.columns[0]!.id]: 'count' as const } }) }));
}

const DATE_CHOICES = { overdue: 'Before today', today: 'Today', week: 'Next 7 days', month: 'Next 30 days' };
const WORDS = 30;
/** What can be clicked to filter a column. */
export function filterChoices(column: TableColumn, rows: TableRow[]): { id: string; name: string; color?: string }[] {
  const empty = { id: '', name: 'Empty' };
  if (column.type === 'edited') return [];
  if (column.type === 'status' || column.type === 'tags') return [...(column.options ?? []), empty];
  if (column.type === 'checkbox') return [{ id: 'yes', name: 'Ticked' }, { id: '', name: 'Not ticked' }];
  if (column.type === 'date') return [...Object.entries(DATE_CHOICES).map(([id, name]) => ({ id, name })), empty];
  if (column.type !== 'text') return [{ id: 'any', name: 'Filled in' }, empty];
  const words = [...new Set(rows.map((r) => String(r.cells[column.id] ?? '')).filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  return [...words.slice(0, WORDS).map((w) => ({ id: w, name: w })), empty];
}

function passes(f: TableFilter, column: TableColumn, cell: Cell, today: IsoDate): boolean {
  if (typeof f.min === 'number' && !(typeof cell === 'number' && cell >= f.min)) return false;
  if (typeof f.max === 'number' && !(typeof cell === 'number' && cell <= f.max)) return false;
  // A choice that was deleted no longer hides anything.
  const values = column.options ? f.values.filter((v) => !v || column.options!.some((o) => o.id === v)) : f.values;
  if (!values.length) return true;
  return values.some((v) => {
    if (!v) return cell === null;
    if (cell === null) return false;
    if (Array.isArray(cell)) return v === 'any' || cell.includes(v);
    if (column.type === 'checkbox') return true;
    if (column.type === 'date') {
      const d = String(cell);
      return v === 'overdue' ? d < today : v === 'today' ? d === today : d >= today && d <= addDays(today, v === 'week' ? 7 : 30);
    }
    return column.type === 'text' || column.type === 'status' ? cell === v : true;
  });
}

/** A view's rows: filtered, matching every searched word, and sorted. Empty cells stay last. */
export function rowsIn(view: TableViewSettings, columns: TableColumn[], rows: TableRow[], today: IsoDate, find = '', files: StoredFile[] = []): TableRow[] {
  const words = find.toLowerCase().split(/\s+/).filter(Boolean);
  const filters = view.filters.flatMap((f) => { const c = columns.find((x) => x.id === f.column); return c ? [[f, c] as const] : []; });
  const by = columns.find((c) => c.id === view.sort?.id);
  const rank = (r: TableRow): string | number | null => {
    if (by!.type === 'edited') return r.updatedAt;
    const v = r.cells[by!.id] ?? null;
    return v === null ? null : by!.type === 'status' ? by!.options!.findIndex((o) => o.id === v) : typeof v === 'number' ? v : textOf(by!, v, files);
  };
  return rows
    .filter((r) => filters.every(([f, c]) => passes(f, c, r.cells[c.id] ?? null, today)))
    .filter((r) => { if (!words.length) return true; const all = columns.map((c) => textOf(c, r.cells[c.id], files)).join(' ').toLowerCase(); return words.every((w) => all.includes(w)); })
    .sort((a, b) => {
      if (!by) return a.sortOrder - b.sortOrder;
      const [x, y] = [rank(a), rank(b)];
      if (x === null || y === null) return x === y ? a.sortOrder - b.sortOrder : x === null ? 1 : -1;
      return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true, sensitivity: 'base' })) * (view.sort!.down ? -1 : 1);
    });
}

export const GROUPABLE: readonly ColumnType[] = ['status', 'tags', 'checkbox', 'text'];
/** Rows under each value of a column, with empty ones last. A row with several tags is under each of them. */
export function groupsOf(column: TableColumn, rows: TableRow[]): { id: string; name: string; color?: string; rows: TableRow[] }[] {
  const keys = (r: TableRow) => { const v = r.cells[column.id] ?? null; return v === null ? [''] : Array.isArray(v) ? v : [String(v)]; };
  const names = column.options ?? (column.type === 'checkbox' ? [{ id: 'true', name: 'Ticked' }] : [...new Set(rows.flatMap(keys))].filter(Boolean).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).map((x) => ({ id: x, name: x })));
  return [...names, { id: '', name: column.type === 'checkbox' ? 'Not ticked' : `No ${column.name.toLowerCase()}` }]
    .map((g) => ({ ...g, rows: rows.filter((r) => keys(r).includes(g.id)) })).filter((g) => g.rows.length);
}

export const totalsFor = (type: ColumnType): Total[] => (type === 'number' ? ['count', 'sum', 'average'] : type === 'date' ? ['count', 'next'] : type === 'edited' ? [] : ['count']);
/** A column's total, or null when there is nothing to add up. */
export function totalOf(total: Total, column: TableColumn, rows: TableRow[], today: IsoDate): number | IsoDate | null {
  const values = rows.map((r) => r.cells[column.id] ?? null).filter((v) => v !== null);
  if (total === 'count') return values.length;
  if (total === 'next') return values.map(String).filter((d) => d >= today).sort()[0] ?? null;
  const sum = values.reduce<number>((n, v) => n + Number(v), 0);
  return !values.length ? null : total === 'sum' ? sum : sum / values.length;
}

export const showNumber = (column: Pick<TableColumn, 'money'>, n: number) =>
  n.toLocaleString('en-US', column.money ? { style: 'currency', currency: 'USD', minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 2 });

/**
 * A CSV file, such as a database exported from Notion, as a new table. Column types are guessed from the values, and
 * a column is only given a type that every one of its values fits, so nothing is dropped. `notes` says what was cut.
 * shortcut: written from Notion's description of its export; check it against one of the owner's real exports.
 */
export function tableFromCsv(fileName: string, text: string): { name: string; columns: TableColumn[]; rows: Record<string, Cell>[]; notes: string[] } | null {
  const [head, ...body] = parseCsv(text.replace(/^\ufeff/, ''));
  if (!head || body.length > MAX_ROWS) return null;
  const notes: string[] = [];
  if (head.length > 40) notes.push(`Only the first 40 of ${head.length} columns were brought in.`);
  const long = body.flat().filter((v) => v.length > 5000).length;
  if (long) notes.push(`${long} long ${long === 1 ? 'text was' : 'texts were'} cut at 5,000 characters.`);
  const columns = head.slice(0, 40).map((title, i): TableColumn => {
    const values = body.map((r) => r[i] ?? '').filter(Boolean);
    const base = { id: `c${i}`, name: title.slice(0, 60).trim() || `Column ${i + 1}` };
    const type = i ? guess(values) : 'text';
    if (type === 'date' && values.some((v) => dateIn(v)!.cut)) notes.push(`Times and end dates in “${base.name}” were left out.`);
    const used = type === 'tags' ? values.flatMap((v) => v.split(',').map((x) => x.trim()).filter(Boolean)) : values;
    const names = type === 'status' || type === 'tags' ? [...new Map(used.map((v) => [v.toLowerCase(), v])).values()] : null;
    return { ...base, type, ...(names && { options: names.map((name, n) => ({ id: `o${n}`, name, color: PROJECT_COLORS[(n * 3) % PROJECT_COLORS.length]! })) }), ...(type === 'number' && values.some((v) => v.includes('$')) && { money: true }) };
  });
  const rows = body.map((r) => Object.fromEntries(columns.flatMap((c, i) => {
    const value = cellFor(c, (r[i] ?? '').slice(0, 5000));
    return value === null ? [] : [[c.id, value]];
  })));
  // Notion adds a 32-character code to the file's name, and "_all" to the file with every row.
  const name = fileName.replace(/\.csv$/i, '').replace(/_all$/, '').replace(/ ?[0-9a-f]{32}$/, '').trim().slice(0, 80) || 'Imported table';
  return { name, columns, rows, notes };
}

function guess(values: string[]): ColumnType {
  if (!values.length) return 'text';
  const all = (type: ColumnType) => values.every((v) => cellFor({ id: 'x', name: 'x', type }, v) !== null);
  if (values.every((v) => /^(yes|no)$/i.test(v))) return 'checkbox';
  if (values.every((v) => /^[-+]?[$€£]?[-+]?\d[\d,]*(\.\d+)?$/.test(v) && !/^0\d/.test(v)) && all('number')) return 'number';
  if (all('date')) return 'date';
  if (values.every((v) => /^https?:\/\/\S+$/i.test(v)) && all('link')) return 'link';
  if (all('email')) return 'email';
  if (values.every((v) => v.replace(/\D/g, '').length >= 7) && all('phone')) return 'phone';
  const few = (list: string[]) => { const n = new Set(list.map((v) => v.toLowerCase())).size; return n <= 30 && n <= list.length / 2 && list.every((v) => v.length <= 60); };
  const parts = values.flatMap((v) => v.split(',').map((x) => x.trim()).filter(Boolean));
  if (parts.length > values.length && few(parts)) return 'tags';
  return parts.length === values.length && few(values) ? 'status' : 'text';
}

const status = (names: [string, TableOption['color']][]): TableColumn => ({ id: 'status', name: 'Status', type: 'status', options: names.map(([name, color]) => ({ id: name.toLowerCase().replace(/\W+/g, '-'), name, color })) });
const col = (name: string, type: ColumnType): TableColumn => ({ id: name.toLowerCase().replace(/\W+/g, '-'), name, type });
export const TABLE_TEMPLATES: { name: string; columns: TableColumn[] }[] = [
  { name: 'College applications', columns: [col('School', 'text'), status([['Researching', 'lavender'], ['Working on it', 'blue'], ['Submitted', 'yellow'], ['Decision', 'green']]), col('Deadline', 'date'), col('Type', 'text'), col('Essays', 'checkbox'), col('Recommendations', 'checkbox'), col('Fee', 'number'), col('Portal', 'link')] },
  { name: 'Job applications', columns: [col('Company', 'text'), status([['Saved', 'lavender'], ['Applied', 'blue'], ['Interview', 'yellow'], ['Offer', 'green'], ['Rejected', 'red']]), col('Role', 'text'), col('Applied on', 'date'), col('Next step', 'date'), col('Contact', 'text'), { ...col('Salary', 'number'), money: true }, col('Job post', 'link')] },
  { name: 'Table', columns: [col('Name', 'text'), status([['To do', 'lavender'], ['Doing', 'blue'], ['Done', 'green']]), col('Date', 'date')] },
];
