import { and, eq, ilike, isNull, ne } from 'drizzle-orm';
import { schema } from '@lifeos/db';
import { addDays } from '@lifeos/shared';
import { track, type Tx } from '../common/sync';
import { TASK_COLUMNS } from './tasks.service';

const { calendarEvents: ev, tasks } = schema;
type Deadline = Awaited<ReturnType<typeof courseraEvents>>[number];

// Coursera has no API for learners, but its Calendar Sync puts deadlines in your calendar. They are known by the calendar's or file's name.
export const courseraEvents = (tx: Tx, userId: string) =>
  tx.select({ uid: ev.sourceUid, title: ev.title, date: ev.date, time: ev.startTime }).from(ev)
    .where(and(eq(ev.userId, userId), isNull(ev.deletedAt), ilike(ev.sourceFile, '%coursera%')));

// Each upcoming deadline becomes a task once, so one you finished or deleted stays that way. A task you moved to another day
// moves again only when Coursera changes the deadline.
// shortcut: a deadline is recognised by its calendar id; if Coursera gives new ids when it resets deadlines, the old task stays beside the new one.
export async function addDeadlines(tx: Tx, userId: string, before: Deadline[]) {
  const known = new Map(before.map((d) => [d.uid, d]));
  const yesterday = addDays(new Date().toISOString().slice(0, 10), -1); // the owner's day can be behind UTC
  for (const d of await courseraEvents(tx, userId)) {
    if (!d.uid || d.date < yesterday) continue;
    const old = known.get(d.uid);
    const moved = !old || old.date !== d.date || old.time !== d.time;
    const due = { dueDate: d.date, dueTime: d.time };
    const insert = tx.insert(tasks).values({ id: crypto.randomUUID(), userId, title: d.title, ...due, source: 'coursera', externalId: d.uid });
    const [row] = await (moved
      ? insert.onConflictDoUpdate({ target: [tasks.userId, tasks.source, tasks.externalId], set: { ...due, updatedAt: new Date() }, setWhere: and(isNull(tasks.deletedAt), ne(tasks.status, 'done')) })
      : insert.onConflictDoNothing()
    ).returning(TASK_COLUMNS);
    if (row) await track(tx, userId, 'task', row.id, row);
  }
}
