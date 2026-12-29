import { getTableColumns, getTableName, is } from 'drizzle-orm';
import { PgTable } from 'drizzle-orm/pg-core';
import { schema } from '@lifeos/db';
import { textOf, type ProjectTable, type StoredFile, type TableColumn, type TableRow } from '@lifeos/shared';
import type { AccountData } from './export';
import { Zip } from './zip';

const s = schema;
/** Sheet names, in order. A table that isn't here gets a sheet at the end, named after itself. */
const NAMES: [PgTable, string][] = [
  [s.tasks, 'Tasks'], [s.inboxItems, 'Inbox'], [s.weeklyResets, 'Weekly plans'], [s.yearGoals, 'Year goals'], [s.calendarEvents, 'Calendar'],
  [s.projects, 'Projects'], [s.milestones, 'Milestones'], [s.projectLinks, 'Project links'], [s.projectNotes, 'Project notes'], [s.noteVersions, 'Earlier note texts'], [s.attachments, 'Files'], [s.boards, 'Boards'], [s.pins, 'Board pictures'],
  [s.habits, 'Habits'], [s.habitDays, 'Habit days'], [s.restDays, 'Rest days'], [s.routines, 'Routines'], [s.routineLog, 'Routine days'], [s.routineAreas, 'Routine areas'],
  [s.transactions, 'Transactions'], [s.envelopes, 'Budgets'], [s.envelopeLimits, 'Budget changes'], [s.wordRules, 'Budget rules'], [s.subscriptions, 'Subscriptions'],
  [s.savingsGoals, 'Savings goals'], [s.goalDeposits, 'Savings'], [s.wishItems, 'Wishlist'], [s.wishPriceHistory, 'Prices seen'], [s.wishAlerts, 'Price alerts'], [s.saleEvents, 'Sales'],
  [s.contentPieces, 'Content'], [s.learningItems, 'Learning'], [s.studyDays, 'Study days'], [s.learningTopics, 'Topics'],
  [s.workouts, 'Workouts'], [s.gymPlans, 'Gym plans'], [s.moodCheckins, 'Mood'], [s.dailyMetrics, 'Daily numbers'],
  [s.recipes, 'Recipes'], [s.groceryItems, 'Groceries'], [s.mediaItems, 'Downtime'], [s.xpLedger, 'XP'], [s.connections, 'Connections'],
];
/** Tables people made themselves; each gets its own sheet. */
const OWN: PgTable[] = [s.projectTables, s.tableRows];
/** Settings, which only make sense inside LifeOS. They are in data.json. */
const SETTINGS: PgTable[] = [s.users, s.userPreferences, s.dashboardLayouts];
const INTERNAL = new Set(['id', 'userId', 'sortOrder', 'seq', 'updatedAt', 'deletedAt', 'importKey', 'sourceKey', 'sourceUid', 'externalId', 'ruleVersion', 'entity', 'data', 'scopes', 'failures', 'nextSyncAt', 'nextCheckAt', 'trackingFailures']);
const HEADINGS: Record<string, string> = {
  'transactions.amountCents': 'Spent (money in is minus)', 'attachments.entityId': 'Belongs to', 'attachments.sizeBytes': 'Size in bytes',
  'gym_plans.youtubeId': 'YouTube video', 'habits.onHealth': 'Shown on Health', 'recipes.mine': 'My own recipe', 'xp_ledger.attribute': 'Category', 'habits.attribute': 'XP category',
};
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

type Kind = 'text' | 'number' | 'money' | 'date' | 'time';
export interface Sheet { name: string; columns: { heading: string; kind: Kind }[]; rows: unknown[][] }

const words = (name: string) => name.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/^./, (c) => c.toUpperCase());

function plain(value: unknown, key: string): unknown {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) {
    if (!value.length) return null;
    if (value.every((v) => typeof v === 'boolean')) return `${value.filter(Boolean).length} of ${value.length} done`;
    if (key === 'weekdays') return value.map((d) => DAYS[d as number]).join(', ');
    return value.map((v) => (v && typeof v === 'object' && 'name' in v ? v.name : v)).join('; ');
  }
  if (key === 'github') return (value as { repo: string }).repo;
  if (typeof value === 'object' && !(value instanceof Date)) return Object.entries(value).filter(([, v]) => v !== null && v !== undefined).map(([k, v]) => `${words(k)}: ${v}`).join('; ') || null;
  return value;
}

/** What each sheet shows: names instead of ids, amounts instead of cents, and nothing deleted, empty or internal. */
export function sheets(data: AccountData): Sheet[] {
  const called = new Map<unknown, unknown>();
  for (const r of Object.values(data).flat()) if (r.id) called.set(r.id, r.name ?? r.title ?? r.fileName);
  const named = NAMES.map(([table]) => table);
  const others = Object.values(schema).filter((t) => is(t, PgTable)).filter((t) => !named.includes(t) && !SETTINGS.includes(t) && !OWN.includes(t));
  const built = [...NAMES, ...others.map((t): [PgTable, string] => [t, words(getTableName(t)).slice(0, 31)])].flatMap(([table, name]) => {
    const tableName = getTableName(table);
    const rows = (data[tableName] ?? []).filter((r) => !r.deletedAt);
    const when = (r: Record<string, unknown>) => { const d = r.date ?? r.doneOn ?? r.weekStart ?? r.at ?? r.createdAt; return d instanceof Date ? d.toISOString() : String(d ?? ''); };
    rows.sort((a, b) => when(a).localeCompare(when(b)));
    const columns = Object.entries(getTableColumns(table)).filter(([key]) => !INTERNAL.has(key)).map(([key, column]) => {
      const type = column.getSQLType();
      const link = type === 'uuid';
      const money = key.endsWith('Cents') || key === 'savingsTarget';
      const kind: Kind = money ? 'money' : type === 'date' ? 'date' : type.startsWith('timestamp') ? 'time' : column.dataType === 'number' ? 'number' : 'text';
      const values = rows.map((r) => {
        const v = r[key];
        if (link) return called.get(v) ?? null;
        if (money) return v === null || v === undefined ? null : (v as number) / 100;
        return column.enumValues?.length && typeof v === 'string' ? v.replaceAll('_', ' ') : plain(v, key);
      });
      const heading = HEADINGS[`${tableName}.${key}`] ?? words(key.replace(/(Id|Cents)$/, '')) + (kind === 'time' ? ' (UTC)' : '');
      return { heading, kind, values };
    }).filter((c) => c.values.some((v) => v !== null));
    if (!rows.length || !columns.length) return [];
    return [{ name, columns: columns.map(({ heading, kind }) => ({ heading, kind })), rows: rows.map((_, i) => columns.map((c) => c.values[i])) }];
  });
  const taken = new Set(['about', ...built.map((x) => x.name.toLowerCase())]);
  return [...built, ...ownTables(data).map((x) => ({ ...x, name: sheetName(x.name, taken) }))];
}

function ownTables(data: AccountData): Sheet[] {
  return ((data.project_tables ?? []) as unknown as ProjectTable[]).map((table) => {
    const rows = ((data.table_rows ?? []) as unknown as TableRow[]).filter((r) => r.tableId === table.id).sort((a, b) => a.sortOrder - b.sortOrder);
    const files = (data.attachments ?? []) as unknown as StoredFile[];
    const kind = (c: TableColumn): Kind => (c.type === 'number' || c.type === 'date' ? c.type : c.type === 'edited' ? 'time' : 'text');
    return {
      name: table.name,
      columns: [...table.columns.map((c) => ({ heading: c.name, kind: kind(c) })), { heading: 'Note', kind: 'text' }],
      rows: rows.map((r) => [...table.columns.map((c) => {
        if (c.type === 'edited') return r.updatedAt;
        const value = r.cells[c.id] ?? null;
        return c.type === 'status' || c.type === 'tags' || c.type === 'files' ? textOf(c, value, files) || null : plain(value, c.id);
      }), r.notePath]),
    };
  });
}

/** Excel refuses names over 31 characters, repeated ones, and some marks. */
function sheetName(name: string, taken: Set<string>) {
  const clean = name.replace(/[[\]:*?/\\\x00-\x1f]/g, ' ').replace(/^'+|'+$/g, '').trim() || 'Table';
  let out = clean.slice(0, 31).trim();
  for (let n = 2; taken.has(out.toLowerCase()) || out.toLowerCase() === 'history'; n++) out = `${clean.slice(0, 27).trim()} ${n}`;
  taken.add(out.toLowerCase());
  return out;
}

const escape = (text: string) => text.replace(/[^\t\n\r\x20-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// Styles in STYLES below: 0 plain, 1 heading, 2 date, 3 date and time, 4 money.
const STYLE: Record<Kind, number> = { text: 0, number: 0, date: 2, time: 3, money: 4 };
const DAY = 86_400_000;
const serial = (v: string | Date) => new Date(v).getTime() / DAY + 25_569; // Excel counts days from 1900

// Text is written as text, so something typed like "=1+1" never runs as a formula.
const textCell = (text: string, style = 0) => `<c t="inlineStr" s="${style}"><is><t xml:space="preserve">${escape(text.slice(0, 32_000))}</t></is></c>`;
function cell(value: unknown, kind: Kind) {
  if (value === null || value === undefined) return '<c/>';
  if (kind === 'text' || (typeof value !== 'number' && kind === 'number')) return textCell(String(value));
  return `<c s="${STYLE[kind]}"><v>${kind === 'date' || kind === 'time' ? serial(value as string | Date) : value}</v></c>`;
}
const shown = (value: unknown, kind: Kind) => (kind === 'date' ? 11 : kind === 'time' ? 17 : Math.max(...String(value ?? '').split('\n').map((l) => l.length)));

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const OFFICE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006';
const TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
const STYLES = `<styleSheet xmlns="${MAIN}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>`
  + '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders>'
  + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5">'
  + [[0, 0], [0, 1], [14, 0], [22, 0], [4, 0]].map(([format, font]) => `<xf numFmtId="${format}" fontId="${font}" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>`).join('') + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

function sheetXml({ columns, rows }: Sheet) {
  const widths = columns.map((c, i) => Math.min(60, Math.max(c.heading.length + 4, ...rows.slice(0, 1000).map((r) => shown(r[i], c.kind) + 2))));
  return `<worksheet xmlns="${MAIN}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
    + `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`
    + `<sheetData><row>${columns.map((c) => textCell(c.heading, 1)).join('')}</row>${rows.map((r) => `<row>${r.map((v, i) => cell(v, columns[i]!.kind)).join('')}</row>`).join('')}</sheetData></worksheet>`;
}

export function spreadsheet(data: AccountData): Buffer {
  const about: Sheet = {
    name: 'About', columns: [{ heading: 'Your LifeOS data', kind: 'text' }],
    rows: [['Each sheet is one part of LifeOS. Parts you haven’t used are left out.'], ['Times are in UTC. Uploaded files are in the files folder. Notes in Obsidian or Google Drive stay there. The file data.json holds everything, also settings and deleted items not yet cleared.'], [`Downloaded ${new Date().toISOString().slice(0, 10)}`]],
  };
  const all = [about, ...sheets(data)];
  const files: [string, string][] = [
    ['[Content_Types].xml', `<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${TYPE}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${TYPE}.styles+xml"/>${all.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${TYPE}.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${OFFICE}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `<workbook xmlns="${MAIN}" xmlns:r="${OFFICE}"><sheets>${all.map((x, i) => `<sheet name="${escape(x.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<Relationships xmlns="${PACKAGE}/relationships">${all.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${OFFICE}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${all.length + 1}" Type="${OFFICE}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', STYLES],
    ...all.map((x, i): [string, string] => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(x)]),
  ];
  const zip = new Zip();
  return Buffer.concat([...files.flatMap(([name, xml]) => [...zip.add(name, Buffer.from(XML + xml))]), zip.end()]);
}
