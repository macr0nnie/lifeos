import { z } from 'zod';
import { Id } from './ids';
import { PROJECT_COLORS } from './tasks';

// A project's own tables, such as job or college applications. The first column is always the row's name.
export const COLUMN_TYPES = ['text', 'number', 'date', 'status', 'checkbox', 'link'] as const;
export type ColumnType = (typeof COLUMN_TYPES)[number];
export const COLUMN_LABELS: Record<ColumnType, string> = { text: 'Text', number: 'Number', date: 'Date', status: 'Status', checkbox: 'Checkbox', link: 'Link' };
export type Cell = string | number | boolean | null;

const Key = z.string().regex(/^[a-z0-9-]{1,36}$/);
const TableOption = z.object({ id: Key, name: z.string().trim().min(1).max(60), color: z.string().refine((c) => (PROJECT_COLORS as readonly string[]).includes(c), 'Not a colour LifeOS has') });
const TableColumn = z.object({ id: Key, name: z.string().trim().min(1).max(60), type: z.enum(COLUMN_TYPES), options: z.array(TableOption).max(30).optional() });
export type TableOption = z.infer<typeof TableOption>;
export type TableColumn = z.infer<typeof TableColumn>;

const unique = (list: { id: string }[]) => new Set(list.map((x) => x.id)).size === list.length;
const Columns = z.array(TableColumn).min(1).max(40)
  .refine((c) => unique(c) && c.every((x) => unique(x.options ?? [])), 'Each column and option needs its own id')
  .refine((c) => c[0]!.type === 'text', 'The first column holds the name, so it has to be text');
export const TABLE_VIEWS = ['table', 'board'] as const;
export const TableCreate = z.object({ id: Id, projectId: Id, name: z.string().trim().min(1).max(80), columns: Columns });
export const TablePatch = z.object({ name: z.string().trim().min(1).max(80), columns: Columns, view: z.enum(TABLE_VIEWS) }).partial();
const Cells = z.record(Key, z.union([z.string().max(5000), z.number(), z.boolean(), z.null()]));
export const RowCreate = z.object({ id: Id, cells: Cells, sortOrder: z.number().finite() });
export const RowPatch = z.object({ cells: Cells, sortOrder: z.number().finite(), notePath: z.string().max(1000).nullable() }).partial();

export interface ProjectTable { id: string; projectId: string; name: string; columns: TableColumn[]; view: (typeof TABLE_VIEWS)[number] }
/** `notePath` is the row's note in the project's notes folder. */
export interface TableRow { id: string; tableId: string; cells: Record<string, Cell>; sortOrder: number; notePath: string | null }

/** What a column stores for a value, or null when it doesn't fit. Text for a status column is matched to an option's id or name. */
export function cellFor(column: TableColumn, value: Cell | undefined): Cell {
  if (value === null || value === undefined || value === '') return null;
  if (column.type === 'checkbox') return value === true || /^(true|yes|x|1)$/i.test(String(value)) || null;
  const text = String(value).trim();
  if (!text) return null;
  if (column.type === 'number') { const n = typeof value === 'boolean' ? NaN : Number(text.replace(/[,\s$€£]/g, '')); return Number.isFinite(n) ? n : null; }
  if (column.type === 'date') return z.iso.date().safeParse(text).success ? text : null;
  if (column.type === 'status') return column.options?.find((o) => o.id === text || o.name.toLowerCase() === text.toLowerCase())?.id ?? null;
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
    const value = cellFor(column, old.type === 'status' && column.type !== 'status' ? old.options?.find((o) => o.id === raw)?.name : raw);
    if (value !== null) out[column.id] = value;
  }
  return out;
}

const status = (names: [string, TableOption['color']][]): TableColumn => ({ id: 'status', name: 'Status', type: 'status', options: names.map(([name, color]) => ({ id: name.toLowerCase().replace(/\W+/g, '-'), name, color })) });
const col = (name: string, type: ColumnType): TableColumn => ({ id: name.toLowerCase().replace(/\W+/g, '-'), name, type });
export const TABLE_TEMPLATES: { name: string; columns: TableColumn[] }[] = [
  { name: 'College applications', columns: [col('School', 'text'), status([['Researching', 'lavender'], ['Working on it', 'blue'], ['Submitted', 'yellow'], ['Decision', 'green']]), col('Deadline', 'date'), col('Type', 'text'), col('Essays', 'checkbox'), col('Recommendations', 'checkbox'), col('Fee', 'number'), col('Portal', 'link')] },
  { name: 'Job applications', columns: [col('Company', 'text'), status([['Saved', 'lavender'], ['Applied', 'blue'], ['Interview', 'yellow'], ['Offer', 'green'], ['Rejected', 'red']]), col('Role', 'text'), col('Applied on', 'date'), col('Next step', 'date'), col('Contact', 'text'), col('Salary', 'text'), col('Job post', 'link')] },
  { name: 'Table', columns: [col('Name', 'text'), status([['To do', 'lavender'], ['Doing', 'blue'], ['Done', 'green']]), col('Date', 'date')] },
];
