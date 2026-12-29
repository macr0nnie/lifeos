import { BadRequestException, Body, Controller, Delete, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { and, asc, count, eq } from 'drizzle-orm';
import type { z } from 'zod';
import { schema, type Db } from '@lifeos/db';
import { cellFor, refit, RowCreate, RowPatch, TableCreate, TablePatch, type Cell, type ProjectTable, type TableColumn, type TableRow } from '@lifeos/shared';
import { DB } from '../config';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentUser } from '../auth/session.guard';
import type { SessionUser } from '../auth/session.service';

const { projects, projectTables: tables, tableRows: rows } = schema;
const IdParam = new ParseUUIDPipe();
const MAX_ROWS = 5000;
export const TABLE = { id: tables.id, projectId: tables.projectId, name: tables.name, columns: tables.columns, view: tables.view };
export const ROW = { id: rows.id, tableId: rows.tableId, cells: rows.cells, sortOrder: rows.sortOrder, notePath: rows.notePath };
const missing = (what: string) => new NotFoundException({ code: 'not_found', message: `${what} not found` });

/** Cells as their columns store them. A value that doesn't fit is refused, so nothing typed is dropped without a word. */
function checked(columns: TableColumn[], cells: Record<string, Cell>) {
  return Object.fromEntries(Object.entries(cells).map(([id, value]) => {
    const column = columns.find((c) => c.id === id);
    if (!column) throw new BadRequestException({ code: 'bad_request', message: 'That column is not in the table any more' });
    const cell = cellFor(column, value);
    if (cell === null && value !== null && value !== '' && value !== false && String(value).trim()) throw new BadRequestException({ code: 'bad_request', message: `“${String(value).slice(0, 60)}” doesn’t fit in ${column.name}` });
    return [id, cell];
  }));
}

/** An empty cell is left out rather than stored as null. */
const filled = (cells: Record<string, Cell>) => Object.fromEntries(Object.entries(cells).filter(([, v]) => v !== null));

@Controller()
export class ProjectTablesController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Post('project-tables')
  async add(@CurrentUser() u: SessionUser, @Body(new ZodPipe(TableCreate)) b: z.infer<typeof TableCreate>): Promise<ProjectTable> {
    const [p] = await this.db.select({ id: projects.id }).from(projects).where(and(eq(projects.id, b.projectId), eq(projects.userId, u.id)));
    if (!p) throw missing('Project');
    const [row] = await this.db.insert(tables).values({ ...b, userId: u.id }).onConflictDoNothing().returning(TABLE);
    return row ?? this.own(u.id, b.id);
  }

  @Patch('project-tables/:id')
  async update(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string, @Body(new ZodPipe(TablePatch)) b: z.infer<typeof TablePatch>): Promise<{ table: ProjectTable; rows: TableRow[] }> {
    return this.db.transaction(async (t) => {
      const [before] = await t.select(TABLE).from(tables).where(and(eq(tables.id, id), eq(tables.userId, u.id))).for('update');
      if (!before) throw missing('Table');
      if (!Object.keys(b).length) return { table: before, rows: await t.select(ROW).from(rows).where(eq(rows.tableId, id)).orderBy(asc(rows.sortOrder)) };
      const [table] = await t.update(tables).set(b).where(eq(tables.id, id)).returning(TABLE);
      const list = await t.select(ROW).from(rows).where(eq(rows.tableId, id)).orderBy(asc(rows.sortOrder));
      if (b.columns) {
        for (const row of list) {
          const cells = refit(row.cells, before.columns, b.columns);
          if (JSON.stringify(cells) !== JSON.stringify(row.cells)) await t.update(rows).set({ cells }).where(eq(rows.id, row.id));
          row.cells = cells;
        }
      }
      return { table: table!, rows: list };
    });
  }

  @Delete('project-tables/:id') @HttpCode(204)
  async remove(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string) {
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
      return (await t.update(rows).set({ ...b, ...(cells && { cells }) }).where(eq(rows.id, id)).returning(ROW))[0]!;
    });
  }

  @Delete('table-rows/:id') @HttpCode(204)
  async removeRow(@CurrentUser() u: SessionUser, @Param('id', IdParam) id: string) {
    await this.db.delete(rows).where(and(eq(rows.id, id), eq(rows.userId, u.id)));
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
