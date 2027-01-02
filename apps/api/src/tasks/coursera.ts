import { and, eq, isNull, ne } from 'drizzle-orm';
import { schema, type Db } from '@lifeos/db';
import { addDays, type CourseraDeadline } from '@lifeos/shared';
import { takeTurns, track } from '../common/sync';
import { TASK_COLUMNS, type TasksService } from './tasks.service';

const { tasks } = schema;

// Each upcoming deadline becomes a task once, so one you finished or deleted stays that way. A task you moved to another day
// moves again only when Coursera changes the deadline.
export async function addDeadlines(db: Db, userId: string, before: CourseraDeadline[], now: CourseraDeadline[]) {
  const known = new Map(before.map((d) => [d.uid, d]));
  const yesterday = addDays(new Date().toISOString().slice(0, 10), -1); // the owner's day can be behind UTC
  await db.transaction(async (tx) => {
    await takeTurns(tx, userId, 'coursera');
    const have = new Map((await tx.select({ id: tasks.id, uid: tasks.externalId, status: tasks.status, deletedAt: tasks.deletedAt }).from(tasks).where(and(eq(tasks.userId, userId), eq(tasks.source, 'coursera')))).map((t) => [t.uid, t]));
    for (const d of now) {
      if (d.date < yesterday) continue;
      const old = known.get(d.uid);
      const due = { dueDate: d.date, dueTime: d.time };
      const same = have.get(d.uid);
      if (same && (same.deletedAt || same.status === 'done' || (old && old.date === d.date && old.time === d.time))) continue;
      const [row] = same
        ? await tx.update(tasks).set({ ...due, updatedAt: new Date() }).where(and(eq(tasks.id, same.id), isNull(tasks.deletedAt), ne(tasks.status, 'done'))).returning(TASK_COLUMNS)
        : await tx.insert(tasks).values({ id: crypto.randomUUID(), userId, title: d.title, notes: d.url, ...due, source: 'coursera', externalId: d.uid }).returning(TASK_COLUMNS);
      if (row) await track(tx, userId, 'task', row.id, row);
    }
  });
}

// The calendar keeps unfinished work, even past its date, so what leaves it was handed in.
// shortcut: leaving a course looks the same as finishing it; Coursera gives nothing to tell them apart. An empty calendar ticks nothing, in case it is a fault.
export async function tickHandedIn(db: Db, service: TasksService, userId: string, before: CourseraDeadline[], now: CourseraDeadline[]) {
  const here = new Set(now.map((d) => d.uid));
  const gone = new Set(before.flatMap((d) => (here.has(d.uid) ? [] : [d.uid])));
  if (!now.length || !gone.size) return;
  const open = await db.select({ id: tasks.id, uid: tasks.externalId }).from(tasks)
    .where(and(eq(tasks.userId, userId), eq(tasks.source, 'coursera'), isNull(tasks.deletedAt), ne(tasks.status, 'done')));
  for (const t of open) if (gone.has(t.uid!)) await service.complete(userId, t.id, new Date().toISOString().slice(0, 10));
}
