import { and, eq, inArray, isNull, ne } from 'drizzle-orm';
import { schema, type Db } from '@lifeos/db';
import { addDays, type CourseraDeadline } from '@lifeos/shared';
import { track } from '../common/sync';
import { TASK_COLUMNS, type TasksService } from './tasks.service';

const { tasks } = schema;

// Each upcoming deadline becomes a task once, so one you finished or deleted stays that way. A task you moved to another day
// moves again only when Coursera changes the deadline.
export async function addDeadlines(db: Db, userId: string, before: CourseraDeadline[], now: CourseraDeadline[]) {
  const known = new Map(before.map((d) => [d.uid, d]));
  const yesterday = addDays(new Date().toISOString().slice(0, 10), -1); // the owner's day can be behind UTC
  await db.transaction(async (tx) => {
    for (const d of now) {
      if (d.date < yesterday) continue;
      const old = known.get(d.uid);
      const due = { dueDate: d.date, dueTime: d.time };
      const insert = tx.insert(tasks).values({ id: crypto.randomUUID(), userId, title: d.title, notes: d.url, ...due, source: 'coursera', externalId: d.uid });
      const [row] = await (old && old.date === d.date && old.time === d.time
        ? insert.onConflictDoNothing()
        : insert.onConflictDoUpdate({ target: [tasks.userId, tasks.source, tasks.externalId], set: { ...due, updatedAt: new Date() }, setWhere: and(isNull(tasks.deletedAt), ne(tasks.status, 'done')) })
      ).returning(TASK_COLUMNS);
      if (row) await track(tx, userId, 'task', row.id, row);
    }
  });
}

// The calendar keeps unfinished work, even past its date, so what leaves it was handed in.
// shortcut: leaving a course looks the same as finishing it; Coursera gives nothing to tell them apart. An empty calendar ticks nothing, in case it is a fault.
export async function tickHandedIn(db: Db, service: TasksService, userId: string, before: CourseraDeadline[], now: CourseraDeadline[]) {
  const here = new Set(now.map((d) => d.uid));
  const gone = before.flatMap((d) => (here.has(d.uid) ? [] : [d.uid]));
  if (!now.length || !gone.length) return;
  const open = await db.select({ id: tasks.id }).from(tasks)
    .where(and(eq(tasks.userId, userId), eq(tasks.source, 'coursera'), inArray(tasks.externalId, gone), isNull(tasks.deletedAt), ne(tasks.status, 'done')));
  for (const t of open) await service.complete(userId, t.id, new Date().toISOString().slice(0, 10));
}
