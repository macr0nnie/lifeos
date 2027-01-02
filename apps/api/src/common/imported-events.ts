import { and, eq, inArray, isNotNull } from 'drizzle-orm';
import { schema } from '@lifeos/db';
import type { Tx } from './sync';

const { calendarEvents: ev } = schema;

/** Deletes the events that came from a file or calendar whose name matches. */
export async function removeEventsFrom(tx: Tx, userId: string, matches: (source: string) => boolean) {
  const rows = await tx.select({ id: ev.id, from: ev.sourceFile }).from(ev).where(and(eq(ev.userId, userId), isNotNull(ev.sourceFile)));
  const ids = rows.filter((r) => matches(r.from!)).map((r) => r.id);
  for (let i = 0; i < ids.length; i += 1000) await tx.delete(ev).where(inArray(ev.id, ids.slice(i, i + 1000)));
}
