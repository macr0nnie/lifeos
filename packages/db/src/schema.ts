import { sql } from 'drizzle-orm';
import {
  bigint, bigserial, boolean, check, customType, date, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid,
} from 'drizzle-orm/pg-core';

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => 'bytea' });
const created = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();

// One person uses LifeOS; the table still allows more so nothing assumes otherwise.
export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  displayName: text('display_name').notNull(),
  createdAt: created(),
});

// WebAuthn credentials. The public key is all we keep; there are no passwords.
export const passkeys = pgTable('passkeys', {
  id: text('id').primaryKey(), // credential id, base64url
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  publicKey: bytea('public_key').notNull(),
  counter: bigint('counter', { mode: 'number' }).notNull().default(0),
  transports: text('transports').array().notNull().default(sql`'{}'::text[]`),
  deviceType: text('device_type').notNull(),
  backedUp: boolean('backed_up').notNull(),
  name: text('name').notNull().default('Passkey'),
  createdAt: created(),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
});

// Keyed by a SHA-256 of the cookie token, so a database leak doesn't hand out live sessions.
export const sessions = pgTable('sessions', {
  tokenHash: text('token_hash').primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  createdAt: created(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
  userAgent: text('user_agent'),
}, (t) => [index('sessions_user_idx').on(t.userId)]);

// Short-lived WebAuthn challenges, matched to the browser by an httpOnly cookie.
export const authChallenges = pgTable('auth_challenges', {
  id: uuid('id').primaryKey().defaultRandom(),
  challenge: text('challenge').notNull(),
  kind: text('kind', { enum: ['register', 'login'] }).notNull(),
  userId: uuid('user_id'),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
});

// A repeated write with the same key returns the stored response instead of running again.
export const idempotencyKeys = pgTable('idempotency_keys', {
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  key: text('key').notNull(),
  method: text('method').notNull(),
  path: text('path').notNull(),
  status: integer('status').notNull(),
  body: jsonb('body'),
  createdAt: created(),
}, (t) => [primaryKey({ columns: [t.userId, t.key] })]);

// Versioned XP rules; ledger rows record which version paid them.
export const rewardRules = pgTable('reward_rules', {
  version: integer('version').primaryKey(),
  rules: jsonb('rules').notNull(),
  createdAt: created(),
});

// Append-only. `sourceKey` (e.g. "task_done:<id>") is unique per user so nothing pays twice.
export const xpLedger = pgTable('xp_ledger', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  attribute: text('attribute').notNull(),
  amount: integer('amount').notNull(),
  reason: text('reason').notNull(),
  sourceKey: text('source_key').notNull(),
  ruleVersion: integer('rule_version').notNull(),
  createdAt: created(),
}, (t) => [uniqueIndex('xp_ledger_source_uq').on(t.userId, t.sourceKey)]);

// Every write is recorded here so the phone can pull changes later (Phase 2).
export const syncChanges = pgTable('sync_changes', {
  seq: bigserial('seq', { mode: 'number' }).primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  entity: text('entity').notNull(),
  entityId: uuid('entity_id').notNull(),
  op: text('op', { enum: ['upsert', 'delete'] }).notNull(),
  payload: jsonb('payload'),
  clientUpdatedAt: timestamp('client_updated_at', { withTimezone: true }),
  createdAt: created(),
}, (t) => [index('sync_changes_user_seq_idx').on(t.userId, t.seq)]);

// Uploaded files live on a local volume; this row is the index.
export const attachments = pgTable('attachments', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  entity: text('entity').notNull(),
  entityId: uuid('entity_id').notNull(),
  fileName: text('file_name').notNull(),
  mime: text('mime').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  storagePath: text('storage_path').notNull(),
  createdAt: created(),
}, (t) => [index('attachments_entity_idx').on(t.userId, t.entity, t.entityId)]);

const owner = () => uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' });
const updated = () => timestamp('updated_at', { withTimezone: true }).notNull().defaultNow();

// Tasks only need a name and colour for now; the Projects milestone adds the rest.
export const projects = pgTable('projects', {
  id: uuid('id').primaryKey(),
  userId: owner(),
  name: text('name').notNull(),
  color: text('color').notNull(),
  createdAt: created(),
}, (t) => [uniqueIndex('projects_user_name_uq').on(t.userId, sql`lower(${t.name})`)]);

export const tasks = pgTable('tasks', {
  id: uuid('id').primaryKey(),
  userId: owner(),
  title: text('title').notNull(),
  notes: text('notes'),
  status: text('status', { enum: ['todo', 'doing', 'waiting', 'done'] }).notNull().default('todo'),
  priority: text('priority', { enum: ['low', 'normal', 'high', 'urgent'] }).notNull().default('normal'),
  projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
  dueDate: date('due_date'),
  dueTime: text('due_time'),
  estimateMinutes: integer('estimate_minutes'),
  repeatEvery: integer('repeat_every'),
  repeatUnit: text('repeat_unit', { enum: ['day', 'week', 'month'] }),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  createdAt: created(),
  updatedAt: updated(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
}, (t) => [
  check('tasks_done_has_time', sql`(${t.status} = 'done') = (${t.completedAt} is not null)`),
  check('tasks_repeat_pair', sql`(${t.repeatEvery} is null) = (${t.repeatUnit} is null)`),
  index('tasks_user_status_due_idx').on(t.userId, t.status, t.dueDate),
]);

// Chores that come back a set number of days after you last did them. No streaks.
export const routines = pgTable('routines', {
  id: uuid('id').primaryKey(),
  userId: owner(),
  name: text('name').notNull(),
  everyDays: integer('every_days').notNull(),
  lastDoneOn: date('last_done_on'),
  createdAt: created(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});
