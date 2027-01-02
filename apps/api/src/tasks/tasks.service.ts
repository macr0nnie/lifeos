import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, desc, eq, gte, isNull, ne, or, sql, type SQL } from 'drizzle-orm';
import { schema, type Db } from '@lifeos/db';
import { movedToWhenDone, nextDue, taskXp, type AreaCreate, type AreaPatch, type IsoDate, type RoutineCreate, type RoutinePatch, type Task, type TaskStatus, type TaskCreate, type TaskGithub, type TaskPatch } from '@lifeos/shared';
import { payXp } from '../common/xp';
import { takeTurns } from '../common/sync';
import { DB } from '../config';

const { tasks, projects, routines, routineAreas, routineLog, syncChanges } = schema;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
// Timestamps leave the API as ISO strings, which is what the shared Task type describes.
type TaskRow = Omit<Task, 'completedAt' | 'createdAt'> & { completedAt: Date | null; createdAt: Date };

export const TASK_COLUMNS = {
  id: tasks.id, title: tasks.title, notes: tasks.notes, status: tasks.status, priority: tasks.priority, projectId: tasks.projectId, milestoneId: tasks.milestoneId,
  dueDate: tasks.dueDate, dueTime: tasks.dueTime, estimateMinutes: tasks.estimateMinutes, repeatEvery: tasks.repeatEvery,
  repeatUnit: tasks.repeatUnit, completedAt: tasks.completedAt, sortOrder: tasks.sortOrder, source: tasks.source, github: tasks.github, createdAt: tasks.createdAt,
};
const PROJECT_COLUMNS = { id: projects.id, name: projects.name, color: projects.color, tracking: projects.tracking };
const ROUTINE_COLUMNS = {
  id: routines.id, name: routines.name, areaId: routines.areaId, everyDays: routines.everyDays, weekdays: routines.weekdays, monthDay: routines.monthDay,
  movedTo: routines.movedTo, lastDoneOn: routines.lastDoneOn, createdAt: routines.createdAt,
};
const AREA_COLUMNS = { id: routineAreas.id, name: routineAreas.name, icon: routineAreas.icon };
const newestDone = (id: string) => sql<string>`(select max(done_on) from routine_log where routine_id = ${id})`;
const DONE_KEPT_DAYS = 30;
export const doneSince = sql`now() - make_interval(days => ${DONE_KEPT_DAYS})`;

// Records each write for the phone's sync in Phase 2.
const track = (tx: Tx, userId: string, entity: string, entityId: string, payload: unknown, op: 'upsert' | 'delete' = 'upsert') =>
  tx.insert(syncChanges).values({ userId, entity, entityId, op, payload });

/** This person's project with that name, in any case. Holds off other new names until the transaction ends. */
export async function projectNamed(tx: Tx, userId: string, name: string) {
  await takeTurns(tx, userId, 'project-name');
  return (await tx.select(PROJECT_COLUMNS).from(projects).where(eq(projects.userId, userId))).find((p) => p.name.toLowerCase() === name.toLowerCase());
}

@Injectable()
export class TasksService {
  constructor(@Inject(DB) private readonly db: Db) {}

  // Open tasks, plus finished ones from the last month for the Done list.
  list(userId: string): Promise<TaskRow[]> {
    return this.db.select(TASK_COLUMNS).from(tasks)
      .where(and(eq(tasks.userId, userId), isNull(tasks.deletedAt), or(ne(tasks.status, 'done'), gte(tasks.completedAt, doneSince))))
      .orderBy(tasks.dueDate, tasks.createdAt);
  }

  async create(userId: string, input: TaskCreate & { github?: TaskGithub }, transaction?: Tx): Promise<TaskRow> {
    await this.checkProject(userId, input.projectId, input.milestoneId, transaction);
    const work = async (tx: Tx) => {
      const [row] = await tx.insert(tasks).values({ ...input, userId }).onConflictDoNothing().returning(TASK_COLUMNS);
      if (!row) return this.get(userId, input.id, tx); // the same id sent twice: hand back what is stored
      await track(tx, userId, 'task', row.id, row);
      return row;
    };
    return transaction ? work(transaction) : this.db.transaction(work);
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

  /** The task, or null when it is gone. */
  find(userId: string, id: string) {
    return this.get(userId, id).catch((e) => { if (e instanceof NotFoundException) return null; throw e; });
  }

  /** Remembers the GitHub issue a task belongs to, and what GitHub has. */
  async linkIssue(userId: string, id: string, github: TaskGithub) {
    await this.db.update(tasks).set({ github }).where(and(eq(tasks.id, id), eq(tasks.userId, userId)));
  }

  async remove(userId: string, id: string) {
    await this.db.transaction(async (tx) => {
      await this.get(userId, id, tx);
      await tx.update(tasks).set({ deletedAt: new Date() }).where(eq(tasks.id, id));
      await track(tx, userId, 'task', id, null, 'delete');
    });
  }

  // Finishing pays XP once per task and, for a repeating task, creates the next copy.
  complete(userId: string, id: string, today: IsoDate, transaction?: Tx, expectedStatus?: TaskStatus) {
    const work = async (tx: Tx) => {
      const current = await this.get(userId, id, tx);
      if (current.status === 'done') return { task: current, xp: 0, next: null };
      if (expectedStatus !== undefined && current.status !== expectedStatus)
        throw new ConflictException({ message: 'Task changed on another device', details: current });

      const [task] = await tx.update(tasks).set({ status: 'done', completedAt: new Date(), updatedAt: new Date() }).where(eq(tasks.id, id)).returning(TASK_COLUMNS);
      await track(tx, userId, 'task', id, task);

      const xp = await payXp(tx, userId, 'discipline', taskXp(current), `task_done:${id}`);

      let next: TaskRow | null = null;
      if (current.repeatEvery && current.repeatUnit && current.dueDate) {
        const { id: _old, completedAt: _c, createdAt: _cr, status: _s, github: _g, ...copy } = current;
        [next] = await tx.insert(tasks)
          .values({ ...copy, id: crypto.randomUUID(), userId, dueDate: nextDue(current.dueDate, { every: current.repeatEvery, unit: current.repeatUnit }, today) })
          .returning(TASK_COLUMNS) as [TaskRow];
        await track(tx, userId, 'task', next.id, next);
      }
      return { task: task!, xp, next };
    };
    return transaction ? work(transaction) : this.db.transaction(work);
  }

  // XP already paid stays paid, and an already-created next copy stays.
  async reopen(userId: string, id: string, transaction?: Tx, expectedStatus?: TaskStatus): Promise<TaskRow> {
    const work = async (tx: Tx) => {
      const current = await this.get(userId, id, tx);
      if (expectedStatus !== undefined && current.status !== expectedStatus) {
        if (current.status === 'todo') return current;
        throw new ConflictException({ message: 'Task changed on another device', details: current });
      }
      const [row] = await tx.update(tasks).set({ status: 'todo', completedAt: null, updatedAt: new Date() }).where(eq(tasks.id, id)).returning(TASK_COLUMNS);
      await track(tx, userId, 'task', id, row);
      return row!;
    };
    return transaction ? work(transaction) : this.db.transaction(work);
  }

  listProjects(userId: string) {
    return this.db.select(PROJECT_COLUMNS).from(projects).where(eq(projects.userId, userId)).orderBy(projects.createdAt);
  }

  // A name that already exists returns that project, so "#home" twice never makes two.
  async createProject(userId: string, input: { id: string; name: string; color: string }) {
    return this.db.transaction(async (tx) => {
      const same = await projectNamed(tx, userId, input.name);
      if (same) return same;
      const [row] = await tx.insert(projects).values({ ...input, userId }).returning(PROJECT_COLUMNS);
      await track(tx, userId, 'project', row!.id, row);
      return row!;
    });
  }

  listRoutines(userId: string) {
    return this.db.select(ROUTINE_COLUMNS).from(routines).where(and(eq(routines.userId, userId), isNull(routines.deletedAt))).orderBy(desc(routines.createdAt));
  }

  async createRoutine(userId: string, { id, ...values }: RoutineCreate) {
    await this.checkArea(userId, values.areaId);
    return this.db.transaction(async (tx) => {
      const [row] = await tx.insert(routines).values({ id, userId, ...values }).onConflictDoNothing().returning(ROUTINE_COLUMNS);
      if (!row) return this.getRoutine(tx, userId, id);
      await track(tx, userId, 'routine', id, row);
      return row;
    });
  }

  async updateRoutine(userId: string, id: string, values: RoutinePatch) {
    await this.checkArea(userId, values.areaId);
    return this.db.transaction(async (tx) => {
      await this.getRoutine(tx, userId, id);
      return this.saveRoutine(tx, userId, id, values);
    });
  }

  routineDone(userId: string, id: string, today: IsoDate) {
    return this.db.transaction(async (tx) => {
      const routine = await this.getRoutine(tx, userId, id);
      await tx.insert(routineLog).values({ routineId: id, doneOn: today }).onConflictDoNothing();
      return this.saveRoutine(tx, userId, id, { lastDoneOn: newestDone(id), movedTo: movedToWhenDone({ ...routine, createdAt: routine.createdAt.toISOString() }, today) });
    });
  }

  undoRoutineDone(userId: string, id: string, day: IsoDate, movedTo: IsoDate | null) {
    return this.db.transaction(async (tx) => {
      await this.getRoutine(tx, userId, id);
      await tx.delete(routineLog).where(and(eq(routineLog.routineId, id), eq(routineLog.doneOn, day)));
      return this.saveRoutine(tx, userId, id, { lastDoneOn: newestDone(id), movedTo });
    });
  }

  async routineLog(userId: string, id: string): Promise<IsoDate[]> {
    const rows = await this.db.select({ day: routineLog.doneOn }).from(routineLog).innerJoin(routines, eq(routines.id, routineLog.routineId))
      .where(and(eq(routineLog.routineId, id), eq(routines.userId, userId))).orderBy(desc(routineLog.doneOn)).limit(5);
    return rows.map((r) => r.day);
  }

  private async getRoutine(tx: Tx, userId: string, id: string) {
    const [row] = await tx.select(ROUTINE_COLUMNS).from(routines).where(and(eq(routines.id, id), eq(routines.userId, userId), isNull(routines.deletedAt))).for('update');
    if (!row) throw new NotFoundException('Routine not found');
    return row;
  }

  // Callers check the owner first, with getRoutine.
  private async saveRoutine(tx: Tx, userId: string, id: string, values: RoutinePatch & { lastDoneOn?: SQL }) {
    if (!Object.keys(values).length) return this.getRoutine(tx, userId, id);
    const [row] = await tx.update(routines).set(values).where(eq(routines.id, id)).returning(ROUTINE_COLUMNS);
    await track(tx, userId, 'routine', id, row);
    return row!;
  }

  async removeRoutine(userId: string, id: string) {
    await this.db.transaction(async (tx) => {
      const [row] = await tx.update(routines).set({ deletedAt: new Date() }).where(and(eq(routines.id, id), eq(routines.userId, userId))).returning({ id: routines.id });
      if (!row) throw new NotFoundException('Routine not found');
      await track(tx, userId, 'routine', id, null, 'delete');
    });
  }

  listAreas(userId: string) {
    return this.db.select(AREA_COLUMNS).from(routineAreas).where(eq(routineAreas.userId, userId)).orderBy(asc(routineAreas.createdAt));
  }

  async createArea(userId: string, { id, ...values }: AreaCreate) {
    return this.db.transaction(async (tx) => {
      const [row] = await tx.insert(routineAreas).values({ id, userId, ...values }).onConflictDoNothing().returning(AREA_COLUMNS);
      if (!row) return this.getArea(tx, userId, id);
      await track(tx, userId, 'routine_area', id, row);
      return row;
    });
  }

  async updateArea(userId: string, id: string, values: AreaPatch) {
    return this.db.transaction(async (tx) => {
      const area = await this.getArea(tx, userId, id);
      if (!Object.keys(values).length) return area;
      const [row] = await tx.update(routineAreas).set(values).where(eq(routineAreas.id, id)).returning(AREA_COLUMNS);
      await track(tx, userId, 'routine_area', id, row);
      return row!;
    });
  }

  // Its routines stay, without an area.
  async removeArea(userId: string, id: string) {
    await this.db.transaction(async (tx) => {
      await this.getArea(tx, userId, id);
      const left = await tx.update(routines).set({ areaId: null }).where(eq(routines.areaId, id)).returning(ROUTINE_COLUMNS);
      for (const row of left) await track(tx, userId, 'routine', row.id, row);
      await tx.delete(routineAreas).where(eq(routineAreas.id, id));
      await track(tx, userId, 'routine_area', id, null, 'delete');
    });
  }

  private async getArea(tx: Tx | Db, userId: string, id: string) {
    const [row] = await tx.select(AREA_COLUMNS).from(routineAreas).where(and(eq(routineAreas.id, id), eq(routineAreas.userId, userId)));
    if (!row) throw new NotFoundException('Area not found');
    return row;
  }

  private async checkArea(userId: string, areaId: string | null | undefined) {
    if (areaId) await this.getArea(this.db, userId, areaId);
  }

  private async get(userId: string, id: string, tx: Tx | Db = this.db): Promise<TaskRow> {
    const [row] = await tx.select(TASK_COLUMNS).from(tasks).where(and(eq(tasks.id, id), eq(tasks.userId, userId), isNull(tasks.deletedAt))).for('update');
    if (!row) throw new NotFoundException('Task not found');
    return row;
  }

  private async checkProject(userId: string, projectId: string | null | undefined, milestoneId?: string | null, tx: Tx | Db = this.db) {
    if (milestoneId) {
      const [m] = await tx.select({ id: schema.milestones.id }).from(schema.milestones).where(and(eq(schema.milestones.id, milestoneId), eq(schema.milestones.userId, userId)));
      if (!m) throw new NotFoundException('Milestone not found');
    }
    if (!projectId) return;
    const [p] = await tx.select({ id: projects.id }).from(projects).where(and(eq(projects.id, projectId), eq(projects.userId, userId)));
    if (!p) throw new NotFoundException('Project not found');
  }
}
