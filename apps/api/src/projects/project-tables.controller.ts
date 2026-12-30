import { BadRequestException, Body, Controller, Delete, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { and, asc, count, eq, inArray, sql, type SQL } from 'drizzle-orm';
import type { z } from 'zod';
import { schema, type Db } from '@lifeos/db';
import { cellFor, MAX_ROWS, MAX_UPLOAD_BYTES, refit, RowCreate, RowPatch, TableCreate, TablePatch, type Cell, type ProjectTable, type StoredFile, type TableColumn, type TableRow } from '@lifeos/shared';
import { CONFIG, DB, type Config } from '../config';
import { storeUpload, type Upload } from '../common/uploads';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentUser } from '../auth/session.guard';
import type { SessionUser } from '../auth/session.service';

const { attachments, projects, projectTables: tables, tableRows: rows } = schema;
const IdParam = new ParseUUIDPipe();
const FILES_IN = 'table_row';
const MAX_CELL_FILES = 50;
const CHUNK = 1000;
export const TABLE = { id: tables.id, projectId: tables.projectId, name: tables.name, columns: tables.columns, view: tables.view, views: tables.views };
export const ROW = { id: rows.id, tableId: rows.tableId, cells: rows.cells, sortOrder: rows.sortOrder, notePath: rows.notePath, updatedAt: sql<string>`${rows.updatedAt}`.mapWith((d) => new Date(d).toISOString()) };
const missing = (what: string) => new NotFoundException({ code: 'not_found', message: `${what} not found` });

/** Cells as their columns store them. A value that doesn't fit is refused, so nothing typed is dropped without a word. */
function checked(columns: TableColumn[], cells: Record<string, Cell>) {
  return Object.fromEntries(Object.entries(cells).map(([id, value]) => {
    const column = columns.find((c) => c.id === id);
    if (!column) throw new BadRequestException({ code: 'bad_request', message: 'That column is not in the table any more' });
    if (column.type === 'files' || column.type === 'edited') throw new BadRequestException({ code: 'bad_request', message: `${column.name} can’t be typed in` });
    const cell = cellFor(column, value);
    if (cell === null && value !== null && value !== '' && value !== false && !(Array.isArray(value) && !value.length) && String(value).trim()) throw new BadRequestException({ code: 'bad_request', message: `“${String(value).slice(0, 60)}” doesn’t fit in ${column.name}` });
    return [id, cell];
  }));
}

/** An empty cell is left out rather than stored as null. */
const filled = (cells: Record<string, Cell>) => Object.fromEntries(Object.entries(cells).filter(([, v]) => v !== null));

@Controller()
export class ProjectTablesController {
  constructor(@Inject(DB) private readonly db: Db, @Inject(CONFIG) private readonly cfg: Config) {}

  @Post('project-tables')
  async add(@CurrentUser() u: SessionUser, @Body(new ZodPipe(TableCreate)) b: z.infer<typeof TableCreate>): Promise<{ table: ProjectTable; rows: TableRow[] }> {
    if (b.projectId) {
      const [p] = await this.db.select({ id: projects.id }).from(projects).where(and(eq(projects.id, b.projectId), eq(projects.userId, u.id)));
      if (!p) throw missing('Project');
    }
    const { rows: brought = [], ...table } = b;
    const list = brought.map((cells, i) => ({ id: crypto.randomUUID(), userId: u.id, tableId: b.id, cells: filled(checked(b.columns, cells)), sortOrder: i + 1 }));
    return this.db.transaction(async (t) => {
      const [made] = await t.insert(tables).values({ ...table, userId: u.id }).onConflictDoNothing().returning(TABLE);
      if (made) for (let i = 0; i < list.length; i += CHUNK) await t.insert(rows).values(list.slice(i, i + CHUNK));
      return { table: made ?? (await this.own(u.id, b.id)), rows: await t.select(ROW).from(rows).where(and(eq(rows.tableId, b.id), eq(rows.userId, u.id))).orderBy(asc(rows.sortOrder)) };
    });
  }

  @Patch('project-tables/:id')
  async update(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(TablePatch)) b: z.infer<typeof TablePatch>): Promise<{ table: ProjectTable; rows: TableRow[] | null }> {
    const gone: string[] = [];
    const saved = await this.db.transaction(async (t) => {
      const [before] = await t.select(TABLE).from(tables).where(and(eq(tables.id, id), eq(tables.userId, u.id))).for('update');
      if (!before) throw missing('Table');
      if (!Object.keys(b).length) return { table: before, rows: null };
      const [table] = await t.update(tables).set(b).where(eq(tables.id, id)).returning(TABLE);
      if (!b.columns) return { table: table!, rows: null };
      const list = await t.select(ROW).from(rows).where(eq(rows.tableId, id)).orderBy(asc(rows.sortOrder));
      const lost = before.columns.filter((c) => c.type === 'files' && !b.columns!.some((x) => x.id === c.id && x.type === 'files'));
      for (const row of list) {
        const cells = refit(row.cells, before.columns, b.columns);
        for (const c of lost) gone.push(...((row.cells[c.id] as string[] | undefined) ?? []));
        if (JSON.stringify(cells) !== JSON.stringify(row.cells)) await t.update(rows).set({ cells }).where(eq(rows.id, row.id));
        row.cells = cells;
      }
      return { table: table!, rows: list };
    });
    if (gone.length) await this.dropFiles(u.id, inArray(attachments.id, gone));
    return saved;
  }

  @Delete('project-tables/:id') @HttpCode(204)
  async remove(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string) {
    await this.dropFiles(u.id, inArray(attachments.entityId, this.db.select({ id: rows.id }).from(rows).where(and(eq(rows.tableId, id), eq(rows.userId, u.id)))));
    await this.db.delete(tables).where(and(eq(tables.id, id), eq(tables.userId, u.id)));
  }

  @Post('project-tables/:id/rows')
  async addRow(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(RowCreate)) b: z.infer<typeof RowCreate>): Promise<TableRow> {
    const table = await this.own(u.id, id);
    const [{ n }] = (await this.db.select({ n: count() }).from(rows).where(eq(rows.tableId, id))) as [{ n: number }];
    if (n >= MAX_ROWS) throw new BadRequestException({ code: 'bad_request', message: `A table can hold ${MAX_ROWS} rows` });
    const [row] = await this.db.insert(rows).values({ ...b, cells: filled(checked(table.columns, b.cells)), tableId: id, userId: u.id }).onConflictDoNothing().returning(ROW);
    return row ?? (await this.ownRow(u.id, b.id)).row;
  }

  @Patch('table-rows/:id')
  async updateRow(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(RowPatch)) b: z.infer<typeof RowPatch>): Promise<TableRow> {
    return this.db.transaction(async (t) => {
      const { row, columns } = await this.ownRow(u.id, id, t);
      if (!Object.keys(b).length) return row;
      const cells = b.cells && filled({ ...row.cells, ...checked(columns, b.cells) });
      return (await t.update(rows).set({ ...b, ...(cells && { cells, updatedAt: new Date() }) }).where(eq(rows.id, id)).returning(ROW))[0]!;
    });
  }

  @Delete('table-rows/:id') @HttpCode(204)
  async removeRow(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string) {
    await this.dropFiles(u.id, eq(attachments.entityId, id));
    await this.db.delete(rows).where(and(eq(rows.id, id), eq(rows.userId, u.id)));
  }

  @Post('table-rows/:id/files')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }))
  async addFile(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Query('column') column: string, @UploadedFile() file?: Upload): Promise<{ file: StoredFile; row: TableRow }> {
    return this.db.transaction(async (t) => {
      const { row, columns } = await this.ownRow(u.id, id, t);
      if (!columns.some((c) => c.id === column && c.type === 'files')) throw missing('Column');
      const held = (row.cells[column] as string[] | undefined) ?? [];
      if (held.length >= MAX_CELL_FILES) throw new BadRequestException({ code: 'bad_request', message: `A cell can hold ${MAX_CELL_FILES} files` });
      const stored = await storeUpload(t, this.cfg.UPLOAD_DIR, u.id, FILES_IN, id, file);
      const [next] = await t.update(rows).set({ cells: { ...row.cells, [column]: [...held, stored.id] }, updatedAt: new Date() }).where(eq(rows.id, id)).returning(ROW);
      return { file: { ...stored, createdAt: stored.createdAt.toISOString() }, row: next! };
    });
  }

  @Delete('table-rows/:id/files/:file')
  async removeFile(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Param('file', IdParam) file: string): Promise<TableRow> {
    const row = await this.db.transaction(async (t) => {
      const { row } = await this.ownRow(u.id, id, t);
      const cells = Object.fromEntries(Object.entries(row.cells).flatMap(([k, v]) => { const left = Array.isArray(v) ? v.filter((x) => x !== file) : v; return Array.isArray(left) && !left.length ? [] : [[k, left]]; }));
      return (await t.update(rows).set({ cells, updatedAt: new Date() }).where(eq(rows.id, id)).returning(ROW))[0]!;
    });
    await this.dropFiles(u.id, and(eq(attachments.id, file), eq(attachments.entityId, id))!);
    return row;
  }

  private async dropFiles(userId: string, which: SQL) {
    const list = await this.db.delete(attachments).where(and(eq(attachments.userId, userId), eq(attachments.entity, FILES_IN), which)).returning({ path: attachments.storagePath });
    for (const f of list) await rm(resolve(this.cfg.UPLOAD_DIR, f.path), { force: true });
  }

  private async own(userId: string, id: string) {
    const [t] = await this.db.select(TABLE).from(tables).where(and(eq(tables.id, id), eq(tables.userId, userId)));
    if (!t) throw missing('Table');
    return t;
  }

  // Locked, so two cells of one row saved at the same moment both stay.
  private async ownRow(userId: string, id: string, db: Pick<Db, 'select'> = this.db) {
    const [r] = await db.select({ row: ROW, columns: tables.columns }).from(rows).innerJoin(tables, eq(tables.id, rows.tableId)).where(and(eq(rows.id, id), eq(rows.userId, userId))).for('update', { of: rows });
    if (!r) throw missing('Row');
    return r;
  }
}
