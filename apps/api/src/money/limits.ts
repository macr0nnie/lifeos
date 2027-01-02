import { sql } from 'drizzle-orm';
import { schema } from '@lifeos/db';

// An envelope's limit in the month starting on `month`. Outer columns are written out because Drizzle drops the table name in single-table selects.
export const limitIn = (month: string) => sql<number>`coalesce(
  (select l.limit_cents from ${schema.envelopeLimits} l where l.envelope_id = "envelopes"."id" and l.month <= ${month} order by l.month desc limit 1),
  "envelopes"."limit_cents")`.mapWith(schema.envelopes.limitCents);
