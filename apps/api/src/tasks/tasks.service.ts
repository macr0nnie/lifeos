import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, desc, eq, gte, isNull, ne, or, sql } from 'drizzle-orm';
import { schema, type Db } from '@lifeos/db';
import { nextDue, taskXp, XP_RULE_VERSION, type IsoDate, type Task, type TaskCreate, type TaskPatch } from '@lifeos/shared';
import { DB } from '../config';

const { tasks, projects, routines, xpLedger, syncChanges } = schema;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
// Timestamps leave the API as ISO strings, which is what the shared Task type describes.
type TaskRow = Omit<Task, 'completedAt' | 'createdAt'> & { completedAt: Date | null; createdAt: Date };

const TASK_COLUMNS = {
  id: tasks.id, title: tasks.title, notes: tasks.notes, status: tasks.status, priority: tasks.priority, projectId: tasks.projectId, milestoneId: tasks.milestoneId,
  dueDate: tasks.dueDate, dueTime: tasks.dueTime, estimateMinutes: tasks.estimateMinutes, repeatEvery: tasks.repeatEvery,
  repeatUnit: tasks.repeatUnit, completedAt: tasks.completedAt, sortOrder: tasks.sortOrder, createdAt: tasks.createdAt,
};
const PROJECT_COLUMNS = { id: projects.id, name: projects.name, color: projects.color };
const ROUTINE_COLUMNS = { id: routines.id, name: routines.name, everyDays: routines.everyDays, lastDoneOn: routines.lastDoneOn };
const DONE_KEPT_DAYS = 30;
export const doneSince = sql`now() - make_interval(days => ${DONE_KEPT_DAYS})`;

// Records each write for the phone's sync in Phase 2.
const track = (tx: Tx, userId: string, entity: string, entityId: string, payload: unknown, op: 'upsert' | 'delete' = 'upsert') =>
  tx.insert(syncChanges).values({ userId, entity, entityId, op, payload });

@Injectable()
export class TasksService {
  constructor(@Inject(DB) private readonly db: Db) {}

  // Open tasks, plus finished ones from the last month for the Done list.
  list(userId: string): Promise<TaskRow[]> {
    return this.db.select(TASK_COLUMNS).from(tasks)
      .where(and(eq(tasks.userId, userId), isNull(tasks.deletedAt), or(ne(tasks.status, 'done'), gte(tasks.completedAt, doneSince))))
      .orderBy(tasks.dueDate, tasks.createdAt);
  }

  async create(userId: string, input: TaskCreate): Promise<TaskRow> {
    await this.checkProject(userId, input.projectId, input.milestoneId);
    return this.db.transaction(async (tx) => {
      const [row] = await tx.insert(tasks).values({ ...input, userId }).onConflictDoNothing().returning(TASK_COLUMNS);
      if (!row) return this.get(userId, input.id, tx); // the same id sent twice: hand back what is stored
      await track(tx, userId, 'task', row.id, row);
      return row;
    });
  }

  async update(userId: string, id: string, patch: TaskPatch): Promise<TaskRow> {
    await this.checkProject(userId, patch.projectId, patch.milestoneId);
    return this.db.transaction(async (tx) => {
      const current = await this.get(userId, id, tx);
      const status = current.status === 'done' ? 'done' : patch.status; // finished tasks reopen through /reopen
      const [row] = await tx.update(tasks).set({ ...patch, status, updatedAt: new Date() }).where(eq(tasks.id, id)).returning(TASK_COLUMNS);
      await track(tx, userId, 'task', id, row);
      return row!;
    });
  }

  async remove(userId: string, id: string) {
    await this.db.transaction(async (tx) => {
      await this.get(userId, id, tx);
      await tx.update(tasks).set({ deletedAt: new Date() }).where(eq(tasks.id, id));
      await track(tx, userId, 'task', id, null, 'delete');
    });
  }

  // Finishing pays XP once per task and, for a repeating task, creates the next copy.
  complete(userId: string, id: string, today: IsoDate) {
    return this.db.transaction(async (tx) => {
      const current = await this.get(userId, id, tx);
      if (current.status === 'done') return { task: current, xp: 0, next: null };

      const [task] = await tx.update(tasks).set({ status: 'done', completedAt: new Date(), updatedAt: new Date() }).where(eq(tasks.id, id)).returning(TASK_COLUMNS);
      await track(tx, userId, 'task', id, task);

      const xp = taskXp(current);
      const paid = await tx.insert(xpLedger)
        .values({ userId, attribute: 'discipline', amount: xp, reason: 'task_done', sourceKey: `task_done:${id}`, ruleVersion: XP_RULE_VERSION })
        .onConflictDoNothing().returning({ amount: xpLedger.amount });

      let next: TaskRow | null = null;
      if (current.repeatEvery && current.repeatUnit && current.dueDate) {
        const { id: _old, completedAt: _c, createdAt: _cr, status: _s, ...copy } = current;
        [next] = await tx.insert(tasks)
          .values({ ...copy, id: crypto.randomUUID(), userId, dueDate: nextDue(current.dueDate, { every: current.repeatEvery, unit: current.repeatUnit }, today) })
          .returning(TASK_COLUMNS) as [TaskRow];
        await track(tx, userId, 'task', next.id, next);
      }
      return { task: task!, xp: paid.length ? xp : 0, next };
    });
  }

  // XP already paid stays paid, and an already-created next copy stays.
  async reopen(userId: string, id: string): Promise<TaskRow> {
    return this.db.transaction(async (tx) => {
      await this.get(userId, id, tx);
      const [row] = await tx.update(tasks).set({ status: 'todo', completedAt: null, updatedAt: new Date() }).where(eq(tasks.id, id)).returning(TASK_COLUMNS);
      await track(tx, userId, 'task', id, row);
      return row!;
    });
  }

  listProjects(userId: string) {
    return this.db.select(PROJECT_COLUMNS).from(projects).where(eq(projects.userId, userId)).orderBy(projects.createdAt);
  }

  // A name that already exists returns that project, so "#home" twice never makes two.
  async createProject(userId: string, input: { id: string; name: string; color: string }) {
    const [same] = await this.db.select(PROJECT_COLUMNS).from(projects).where(and(eq(projects.userId, userId), sql`lower(${projects.name}) = lower(${input.name})`));
    if (same) return same;
    return this.db.transaction(async (tx) => {
      const [row] = await tx.insert(projects).values({ ...input, userId }).returning(PROJECT_COLUMNS);
      await track(tx, userId, 'project', row!.id, row);
      return row!;
    });
  }

  listRoutines(userId: string) {
    return this.db.select(ROUTINE_COLUMNS).from(routines).where(and(eq(routines.userId, userId), isNull(routines.deletedAt))).orderBy(desc(routines.createdAt));
  }

  async saveRoutine(userId: string, id: string, values: { name?: string; everyDays?: number; lastDoneOn?: IsoDate }, create = false) {
    return this.db.transaction(async (tx) => {
      const [row] = create
        ? await tx.insert(routines).values({ id, userId, name: values.name!, everyDays: values.everyDays! }).onConflictDoNothing().returning(ROUTINE_COLUMNS)
        : await tx.update(routines).set(values).where(and(eq(routines.id, id), eq(routines.userId, userId), isNull(routines.deletedAt))).returning(ROUTINE_COLUMNS);
      if (!row) {
        if (!create) throw new NotFoundException('Routine not found');
        return (await tx.select(ROUTINE_COLUMNS).from(routines).where(and(eq(routines.id, id), eq(routines.userId, userId))))[0]!;
      }
      await track(tx, userId, 'routine', id, row);
      return row;
    });
  }

  async removeRoutine(userId: string, id: string) {
    await this.db.transaction(async (tx) => {
      const [row] = await tx.update(routines).set({ deletedAt: new Date() }).where(and(eq(routines.id, id), eq(routines.userId, userId))).returning({ id: routines.id });
      if (!row) throw new NotFoundException('Routine not found');
      await track(tx, userId, 'routine', id, null, 'delete');
    });
  }

  private async get(userId: string, id: string, tx: Tx | Db = this.db): Promise<TaskRow> {
    const [row] = await tx.select(TASK_COLUMNS).from(tasks).where(and(eq(tasks.id, id), eq(tasks.userId, userId), isNull(tasks.deletedAt))).for('update');
    if (!row) throw new NotFoundException('Task not found');
    return row;
  }

  private async checkProject(userId: string, projectId: string | null | undefined, milestoneId?: string | null) {
    if (milestoneId) {
      const [m] = await this.db.select({ id: schema.milestones.id }).from(schema.milestones).where(and(eq(schema.milestones.id, milestoneId), eq(schema.milestones.userId, userId)));
      if (!m) throw new NotFoundException('Milestone not found');
    }
    if (!projectId) return;
    const [p] = await this.db.select({ id: projects.id }).from(projects).where(and(eq(projects.id, projectId), eq(projects.userId, userId)));
    if (!p) throw new NotFoundException('Project not found');
  }
}
