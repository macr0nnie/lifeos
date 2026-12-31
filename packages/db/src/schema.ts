import { sql } from 'drizzle-orm';
import {
  bigint, bigserial, boolean, check, customType, date, doublePrecision, index, integer, jsonb, numeric, pgTable, primaryKey, smallint, text, timestamp, uniqueIndex, uuid,
} from 'drizzle-orm/pg-core';

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => 'bytea' });
const created = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();

// One person uses LifeOS; the table still allows more so nothing assumes otherwise.
export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  displayName: text('display_name').notNull(),
  createdAt: created(),
});

// WebAuthn credentials. The public key is all we keep.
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

// A username and password, for people who don't want a passkey or can't use one here. Only a salted scrypt digest is kept (auth/password.ts).
export const passwordCredentials = pgTable('password_credentials', {
  userId: uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  username: text('username').notNull().unique(),
  salt: bytea('salt').notNull(),
  digest: bytea('digest').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// Google OIDC identities (the issuer is pinned to Google; email and provider tokens are never stored).
export const googleIdentities = pgTable('google_identities', {
  subject:text('subject').primaryKey(),
  userId:uuid('user_id').notNull().unique().references(()=>users.id,{onDelete:'cascade'}),
  createdAt:created(),
});
export const googleLoginFlows = pgTable('google_login_flows', {
  stateHash:text('state_hash').primaryKey(),
  browserHash:text('browser_hash').notNull().unique(),
  mode:text('mode',{enum:['login','join','link']}).notNull(),
  userId:uuid('user_id').references(()=>users.id,{onDelete:'cascade'}),
  sessionHash:text('session_hash'),
  inviteHash:text('invite_hash'),
  nonce:text('nonce').notNull(),
  verifier:text('verifier').notNull(),
  expiresAt:timestamp('expires_at',{withTimezone:true}).notNull(),
}, t=>[index('google_login_flows_expires_idx').on(t.expiresAt)]);

// Keyed by a SHA-256 of the cookie token, so a database leak doesn't hand out live sessions.
export const sessions = pgTable('sessions', {
  tokenHash: text('token_hash').primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  createdAt: created(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
  userAgent: text('user_agent'),
}, (t) => [index('sessions_user_idx').on(t.userId)]);

// Things that work once: WebAuthn challenges, matched to the browser by an httpOnly cookie, and invite, recovery and reset keys (only their SHA-256).
// A 'told' row says that a reset link was made, on the day in `challenge`, until its user has seen that.
// shortcut: a 'stopped' row bars its user from signing in; make it a users column with the next migration that touches users.
export const authChallenges = pgTable('auth_challenges', {
  id: uuid('id').primaryKey().defaultRandom(),
  challenge: text('challenge').notNull(),
  kind: text('kind', { enum: ['register', 'login', 'invite', 'recover', 'reset', 'told', 'stopped'] }).notNull(),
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

export const projects = pgTable('projects', {
  id: uuid('id').primaryKey(),
  userId: owner(),
  name: text('name').notNull(),
  color: text('color').notNull(),
  kind: text('kind'),
  goal: text('goal'),
  tracking: text('tracking', { enum: ['list', 'board'] }).notNull().default('board'),
  notesIn: text('notes_in', { enum: ['vault', 'drive'] }).notNull().default('vault'),
  github: jsonb('github').$type<{ repo: string; public: boolean; send: boolean; since: string | null; syncedAt: string | null; error: string | null }>(),
  sections: jsonb('sections').$type<('home' | 'tasks' | 'tables' | 'notes' | 'calendar' | 'milestones' | 'links')[]>(), // what its page shows, in order; null until the owner chooses
  notesFolder: text('notes_folder'), // where its notes live in the Obsidian vault; null until the owner picks
  shelved: boolean('shelved').notNull().default(false), // paused for later; always archived too, so every list of active projects leaves it out
  createdAt: created(),
  archivedAt: timestamp('archived_at', { withTimezone: true }),
}, (t) => [uniqueIndex('projects_user_name_uq').on(t.userId, sql`lower(${t.name})`)]);

// A project's own tables. Columns and cells are checked against packages/shared/src/tables.ts on every write.
export const projectTables = pgTable('project_tables', {
  id: uuid('id').primaryKey(),
  userId: owner(),
  projectId: uuid('project_id').references(() => projects.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  columns: jsonb('columns').$type<{ id: string; name: string; type: 'text' | 'number' | 'date' | 'status' | 'tags' | 'checkbox' | 'link' | 'files' | 'email' | 'phone' | 'edited'; options?: { id: string; name: string; color: string }[]; money?: boolean }[]>().notNull(),
  view: text('view').notNull().default('table'),
  views: jsonb('views').$type<{ id: string; name: string; as: 'table' | 'board' | 'calendar'; filters: { column: string; values: string[]; min?: number; max?: number }[]; sort: { id: string; down: boolean } | null; group: string | null; date: string | null; hidden: string[]; totals: Record<string, 'count' | 'sum' | 'average' | 'next'> }[]>().notNull().default([]),
  createdAt: created(),
}, (t) => [index('project_tables_user_idx').on(t.userId)]);

export const tableRows = pgTable('table_rows', {
  id: uuid('id').primaryKey(),
  userId: owner(),
  tableId: uuid('table_id').notNull().references(() => projectTables.id, { onDelete: 'cascade' }),
  cells: jsonb('cells').$type<Record<string, string | number | boolean | string[] | null>>().notNull(),
  sortOrder: doublePrecision('sort_order').notNull(),
  notePath: text('note_path'),
  updatedAt: updated(),
  createdAt: created(),
}, (t) => [index('table_rows_table_idx').on(t.tableId, t.sortOrder)]);

// The text a note had before LifeOS changed it, so an edit can be taken back. `path` starts in the project's notes folder, or at the top of the vault without a project.
export const noteVersions = pgTable('note_versions', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: owner(),
  projectId: uuid('project_id').references(() => projects.id, { onDelete: 'cascade' }),
  path: text('path').notNull(),
  body: text('body').notNull(),
  createdAt: created(),
}, (t) => [index('note_versions_project_idx').on(t.userId, t.projectId, t.path, t.createdAt)]);

export const tasks = pgTable('tasks', {
  id: uuid('id').primaryKey(),
  userId: owner(),
  title: text('title').notNull(),
  notes: text('notes'),
  status: text('status', { enum: ['todo', 'doing', 'waiting', 'done'] }).notNull().default('todo'),
  priority: text('priority', { enum: ['low', 'normal', 'high', 'urgent'] }).notNull().default('normal'),
  projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
  milestoneId: uuid('milestone_id'),
  dueDate: date('due_date'),
  dueTime: text('due_time'),
  estimateMinutes: integer('estimate_minutes'),
  repeatEvery: integer('repeat_every'),
  repeatUnit: text('repeat_unit', { enum: ['day', 'week', 'month'] }),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  sortOrder: doublePrecision('sort_order'), // place on the board; null sorts last
  source: text('source', { enum: ['coursera'] }), // null: typed here
  externalId: text('external_id'),
  github: jsonb('github').$type<{ repo: string; number: number; seen: { title: string; notes: string | null; status: 'todo' | 'doing' | 'waiting' | 'done' } }>(), // the issue it belongs to
  createdAt: created(),
  updatedAt: updated(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
}, (t) => [
  check('tasks_done_has_time', sql`(${t.status} = 'done') = (${t.completedAt} is not null)`),
  check('tasks_repeat_pair', sql`(${t.repeatEvery} is null) = (${t.repeatUnit} is null)`),
  index('tasks_user_status_due_idx').on(t.userId, t.status, t.dueDate),
  uniqueIndex('tasks_source_idx').on(t.userId, t.source, t.externalId),
]);

// A place or part of life that routines belong to: Kitchen, Computer, Career.
export const routineAreas = pgTable('routine_areas', {
  id: uuid('id').primaryKey(),
  userId: owner(),
  name: text('name').notNull(),
  icon: text('icon').notNull(),
  createdAt: created(),
}, (t) => [index('routine_areas_user_idx').on(t.userId)]);

// Things that come back: some days after you last did them, on weekdays, or on a day of the month. No streaks.
export const routines = pgTable('routines', {
  id: uuid('id').primaryKey(),
  userId: owner(),
  name: text('name').notNull(),
  areaId: uuid('area_id').references(() => routineAreas.id, { onDelete: 'set null' }),
  everyDays: integer('every_days').notNull(),
  weekdays: smallint('weekdays').array(),
  monthDay: smallint('month_day'),
  movedTo: date('moved_to'),
  lastDoneOn: date('last_done_on'), // the newest routine_log day
  createdAt: created(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

export const routineLog = pgTable('routine_log', {
  routineId: uuid('routine_id').notNull().references(() => routines.id, { onDelete: 'cascade' }),
  doneOn: date('done_on').notNull(),
}, (t) => [primaryKey({ columns: [t.routineId, t.doneOn] })]);

export const habits = pgTable('habits', {
  id: uuid('id').primaryKey(),
  userId: owner(),
  name: text('name').notNull(),
  color: text('color').notNull(),
  kind: text('kind', { enum: ['check', 'amount', 'steps'] }).notNull(),
  target: numeric('target', { precision: 10, scale: 2, mode: 'number' }).notNull().default(1),
  unit: text('unit'),
  step: numeric('step', { precision: 10, scale: 2, mode: 'number' }),
  steps: jsonb('steps').$type<{ group: string; name: string }[]>(),
  // shortcut: one schedule per habit, so changing it re-judges past days too; keep a dated history if that matters.
  schedule: text('schedule', { enum: ['daily', 'weekdays', 'weekly'] }).notNull(),
  weekdays: smallint('weekdays').array(),
  timesPerWeek: smallint('times_per_week'),
  attribute: text('attribute').notNull().default('vitality'),
  onHealth: boolean('on_health').notNull().default(false), // also listed on the Health page
  autoFrom: text('auto_from', { enum: ['gym'] }), // ticks itself when a gym session is logged
  startDate: date('start_date').notNull(),
  createdAt: created(),
  updatedAt: updated(),
  archivedAt: timestamp('archived_at', { withTimezone: true }),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

// One row per habit per day. Unticking sets the value to 0 rather than deleting, which keeps phone sync simple.
export const habitDays = pgTable('habit_days', {
  habitId: uuid('habit_id').notNull().references(() => habits.id, { onDelete: 'cascade' }),
  userId: owner(),
  date: date('date').notNull(),
  value: numeric('value', { precision: 10, scale: 2, mode: 'number' }).notNull(),
  stepsDone: jsonb('steps_done').$type<boolean[]>(),
  updatedAt: updated(),
}, (t) => [primaryKey({ columns: [t.habitId, t.date] }), check('habit_days_value_nonneg', sql`${t.value} >= 0`)]);

// A rest day pauses every habit: nothing is missed and no streak breaks.
export const restDays = pgTable('rest_days', {
  userId: owner(),
  date: date('date').notNull(),
  createdAt: created(),
}, (t) => [primaryKey({ columns: [t.userId, t.date] })]);

// One Home layout per screen size. Last write wins per breakpoint; `version` turns a stale save into a 409.
export const dashboardLayouts = pgTable('dashboard_layouts', {
  userId: owner(),
  breakpoint: text('breakpoint', { enum: ['desktop', 'tablet', 'phone'] }).notNull(),
  layout: jsonb('layout').notNull(),
  version: integer('version').notNull().default(1),
  updatedAt: updated(),
}, (t) => [primaryKey({ columns: [t.userId, t.breakpoint] })]);

// One goal per area per year (money, career, projects, content); progress is worked out from each area's data.
export const yearGoals = pgTable('year_goals', {
  userId: owner(),
  year: smallint('year').notNull(),
  area: text('area', { enum: ['money', 'career', 'projects', 'content'] }).notNull(),
  title: text('title').notNull(),
  target: integer('target'),
  updatedAt: updated(),
}, (t) => [primaryKey({ columns: [t.userId, t.year, t.area] })]);

export const userPreferences = pgTable('user_preferences', {
  userId: uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  waterHabitId: uuid('water_habit_id').references(() => habits.id, { onDelete: 'set null' }),
  waterBottleMl: smallint('water_bottle_ml').notNull().default(500),
  calendar: jsonb('calendar'), // CalendarSettings; null means the defaults
  app: jsonb('app'), // AppSettings; null means an account from before people could choose
  targetRole: text('target_role'),
  studyDaysGoal: smallint('study_days_goal').notNull().default(4),
  updatedAt: updated(),
});

// "Catch a thought" lands here; Reset sorts each item into a task or lets it go.
export const inboxItems = pgTable('inbox_items', {
  id: uuid('id').primaryKey(),
  userId: owner(),
  text: text('text').notNull(),
  createdAt: created(),
}, (t) => [index('inbox_items_user_idx').on(t.userId)]);

// One row per planned week (keyed by its Monday): the weekly priorities Home shows, and when the reset was finished.
export const weeklyResets = pgTable('weekly_resets', {
  userId: owner(),
  weekStart: date('week_start').notNull(),
  priorities: jsonb('priorities').$type<string[]>().notNull().default([]),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
  updatedAt: updated(),
}, (t) => [primaryKey({ columns: [t.userId, t.weekStart] })]);

// Times are local wall time ("HH:MM"), like task due times. Imported events are read-only copies tagged with their file.
export const calendarEvents = pgTable('calendar_events', {
  id: uuid('id').primaryKey(),
  userId: owner(),
  title: text('title').notNull(),
  date: date('date').notNull(),
  endDate: date('end_date'),
  startTime: text('start_time'),
  endTime: text('end_time'),
  notes: text('notes'),
  showCountdown: boolean('show_countdown').notNull().default(false),
  sourceFile: text('source_file'),
  sourceUid: text('source_uid'),
  createdAt: created(),
  updatedAt: updated(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
}, (t) => [
  index('calendar_events_user_date_idx').on(t.userId, t.date),
  check('calendar_events_times', sql`(${t.startTime} is null) = (${t.endTime} is null)`),
]);

// Money: amounts are whole cents, spending positive and money in negative.
export const envelopes = pgTable('envelopes', {
  id: uuid('id').primaryKey(),
  userId: owner(),
  name: text('name').notNull(),
  color: text('color').notNull().default('green'),
  limitCents: integer('limit_cents').notNull(),
  createdAt: created(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

// A limit counts from its month until a later month sets another; before the first one, `envelopes.limit_cents` counts.
export const envelopeLimits = pgTable('envelope_limits', {
  envelopeId: uuid('envelope_id').notNull().references(() => envelopes.id, { onDelete: 'cascade' }),
  month: date('month').notNull(), // the first of the month
  limitCents: integer('limit_cents').notNull(),
}, (t) => [primaryKey({ columns: [t.envelopeId, t.month] })]);

export const transactions = pgTable('transactions', {
  id: uuid('id').primaryKey(),
  userId: owner(),
  date: date('date').notNull(),
  payee: text('payee').notNull(),
  amountCents: integer('amount_cents').notNull(),
  envelopeId: uuid('envelope_id').references(() => envelopes.id, { onDelete: 'set null' }),
  account: text('account').notNull(),
  source: text('source', { enum: ['manual', 'csv'] }).notNull(),
  importFile: text('import_file'),
  importKey: text('import_key'),
  createdAt: created(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
}, (t) => [index('transactions_user_date_idx').on(t.userId, t.date), uniqueIndex('transactions_import_key_uq').on(t.userId, t.importKey)]);

export const wordRules = pgTable('word_rules', {
  id: uuid('id').primaryKey(),
  userId: owner(),
  word: text('word').notNull(),
  envelopeId: uuid('envelope_id').notNull().references(() => envelopes.id, { onDelete: 'cascade' }),
  createdAt: created(),
}, (t) => [uniqueIndex('word_rules_user_word_uq').on(t.userId, t.word)]);

export const subscriptions = pgTable('subscriptions', {
  id: uuid('id').primaryKey(),
  userId: owner(),
  name: text('name').notNull(),
  amountCents: integer('amount_cents').notNull(),
  nextDate: date('next_date').notNull(),
  account: text('account').notNull(),
  remind: boolean('remind').notNull().default(false),
  createdAt: created(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

export const savingsGoals = pgTable('savings_goals', {
  id: uuid('id').primaryKey(),
  userId: owner(),
  name: text('name').notNull(),
  targetCents: integer('target_cents').notNull(),
  haveCents: integer('have_cents').notNull().default(0),
  color: text('color').notNull().default('green'),
  createdAt: created(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

// Every change to a goal's balance, so each month knows what was saved. Taking money out is negative.
export const goalDeposits = pgTable('goal_deposits', {
  id: uuid('id').primaryKey(),
  userId: owner(),
  goalId: uuid('goal_id').notNull().references(() => savingsGoals.id, { onDelete: 'cascade' }),
  date: date('date').notNull(),
  amountCents: integer('amount_cents').notNull(),
  createdAt: created(),
}, (t) => [index('goal_deposits_user_date_idx').on(t.userId, t.date)]);

export const wishItems = pgTable('wish_items', {
  id: uuid('id').primaryKey(),
  userId: owner(),
  title: text('title').notNull(),
  url: text('url'),
  priceCents: integer('price_cents'),
  targetCents: integer('target_cents'),
  currency: text('currency').notNull().default('USD'),
  status: text('status', { enum: ['wanted', 'bought', 'dropped'] }).notNull().default('wanted'),
  goalId: uuid('goal_id').references(() => savingsGoals.id, { onDelete: 'set null' }),
  notes: text('notes'),
  tracking: boolean('tracking').notNull().default(false),
  imageUrl: text('image_url'),
  availability: text('availability'),
  category: text('category'),
  priority: text('priority').notNull().default('Medium'),
  savingsTarget: integer('savings_target'),
  savedCents: integer('saved_cents').notNull().default(0),
  trackingStatus: text('tracking_status'),
  trackingFailures: smallint('tracking_failures').notNull().default(0),
  priceCheckedAt: timestamp('price_checked_at', { withTimezone: true }),
  nextCheckAt: timestamp('next_check_at', { withTimezone: true }),
  createdAt: created(),
  updatedAt: updated(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

// Projects: milestones on a timeline, links (GitHub public info cached here), notes (Obsidian links, Keep and .md copies).
// Files are `attachments` with entity 'project'.
export const milestones = pgTable('milestones', {
  id: uuid('id').primaryKey(),
  userId: owner(),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  dueDate: date('due_date'),
  doneAt: timestamp('done_at', { withTimezone: true }),
  createdAt: created(),
}, (t) => [index('milestones_project_idx').on(t.projectId)]);

export const projectLinks = pgTable('project_links', {
  id: uuid('id').primaryKey(),
  userId: owner(),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  kind: text('kind', { enum: ['github', 'figma', 'link', 'drive', 'sheet'] }).notNull(),
  url: text('url').notNull(),
  title: text('title').notNull(),
  info: jsonb('info').$type<{ description?: string | null; stars?: number; forks?: number; openIssues?: number; pushedAt?: string; weeks?: { week: number; total: number }[]; error?: 'not_found' | 'unreachable'; fileId?: string; sizeBytes?: number }>(),
  checkedAt: timestamp('checked_at', { withTimezone: true }),
  createdAt: created(),
});

export const projectNotes = pgTable('project_notes', {
  id: uuid('id').primaryKey(),
  userId: owner(),
  projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  source: text('source', { enum: ['obsidian', 'keep', 'md', 'note'] }).notNull(),
  title: text('title').notNull(),
  url: text('url'),
  body: text('body'),
  createdAt: created(),
});

// Boards of pictures; a project's vision board is the board linked to it. Each picture is an attachment (entity 'pin'), and removing that removes the pin.
export const boards = pgTable('boards', {
  id: uuid('id').primaryKey(),
  userId: owner(),
  projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }).unique(),
  name: text('name').notNull(),
  createdAt: created(),
}, (t) => [index('boards_user_idx').on(t.userId)]);

export const pins = pgTable('pins', {
  id: uuid('id').primaryKey(),
  userId: owner(),
  boardId: uuid('board_id').notNull().references(() => boards.id, { onDelete: 'cascade' }),
  fileId: uuid('file_id').notNull().references(() => attachments.id, { onDelete: 'cascade' }).unique(),
  title: text('title').notNull(),
  url: text('url'),
  note: text('note'),
  tags: text('tags').array().notNull().default(sql`'{}'::text[]`),
  createdAt: created(),
}, (t) => [index('pins_user_idx').on(t.userId), index('pins_board_idx').on(t.boardId)]);

// Content: one row per video, short or stream; stats are typed in by hand after it is out.
export const contentPieces = pgTable('content_pieces', {
  id: uuid('id').primaryKey(),
  userId: owner(),
  title: text('title').notNull(),
  kind: text('kind', { enum: ['video', 'short', 'stream'] }).notNull(),
  stage: text('stage', { enum: ['idea', 'making', 'ready', 'published'] }).notNull().default('idea'),
  dueDate: date('due_date'),
  checklist: jsonb('checklist').$type<boolean[]>().notNull().default([]),
  stats: jsonb('stats').$type<{ views?: number; likes?: number; comments?: number; subscribers?: number }>(),
  publishedOn: date('published_on'),
  createdAt: created(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

// Learning: courses, videos and books, the days you worked on each, and a topics board.
export const learningItems = pgTable('learning_items', {
  id: uuid('id').primaryKey(),
  userId: owner(),
  title: text('title').notNull(),
  kind: text('kind', { enum: ['course', 'video', 'book'] }).notNull(),
  provider: text('provider'),
  url: text('url'),
  topic: text('topic'),
  status: text('status', { enum: ['saved', 'active', 'done'] }).notNull().default('saved'),
  createdAt: created(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

export const studyDays = pgTable('study_days', {
  itemId: uuid('item_id').notNull().references(() => learningItems.id, { onDelete: 'cascade' }),
  userId: owner(),
  date: date('date').notNull(),
}, (t) => [primaryKey({ columns: [t.itemId, t.date] })]);

export const learningTopics = pgTable('learning_topics', {
  id: uuid('id').primaryKey(),
  userId: owner(),
  name: text('name').notNull(),
  column: text('column', { enum: ['now', 'next', 'later', 'done'] }).notNull().default('next'),
  createdAt: created(),
});

// Health: workouts, mood check-ins, and daily numbers typed in (or later sent by the phone).
export const workouts = pgTable('workouts', {
  id: uuid('id').primaryKey(),
  userId: owner(),
  date: date('date').notNull(),
  kind: text('kind', { enum: ['gym', 'yoga', 'pilates', 'meditation', 'other'] }).notNull(),
  focus: text('focus'),
  note: text('note'),
  createdAt: created(),
}, (t) => [index('workouts_user_date_idx').on(t.userId, t.date)]);

// Plans to follow: an uploaded picture or a YouTube video, never both.
export const gymPlans = pgTable('gym_plans', {
  id: uuid('id').primaryKey(),
  userId: owner(),
  title: text('title').notNull(),
  focus: text('focus'),
  youtubeId: text('youtube_id'),
  fileId: uuid('file_id').references(() => attachments.id, { onDelete: 'cascade' }),
  createdAt: created(),
}, (t) => [index('gym_plans_user_idx').on(t.userId), check('gym_plans_one_source', sql`num_nonnulls(${t.youtubeId}, ${t.fileId}) = 1`)]);

export const moodCheckins = pgTable('mood_checkins', {
  id: uuid('id').primaryKey(),
  userId: owner(),
  at: timestamp('at', { withTimezone: true }).notNull(),
  date: date('date').notNull(), // the user's local day
  hour: smallint('hour').notNull(), // local hour, for best hours
  energy: smallint('energy').notNull(),
  pleasant: smallint('pleasant').notNull(),
  tags: text('tags').array().notNull().default(sql`'{}'::text[]`),
}, (t) => [index('mood_user_date_idx').on(t.userId, t.date), check('mood_scale', sql`${t.energy} between 1 and 5 and ${t.pleasant} between 1 and 5`)]);

export const dailyMetrics = pgTable('daily_metrics', {
  userId: owner(),
  date: date('date').notNull(),
  kind: text('kind', { enum: ['sleep_minutes', 'steps', 'resting_hr', 'screen_minutes', 'sleep_deep_minutes', 'sleep_light_minutes', 'sleep_rem_minutes', 'sleep_awake_minutes', 'bedtime_minutes', 'wake_minutes', 'hrv_ms', 'respiratory_rate', 'spo2_percent', 'skin_temp_delta_centi', 'exercise_minutes', 'distance_meters', 'workout_count'] }).notNull(),
  value: integer('value').notNull(),
  source: text('source', { enum: ['typed', 'phone', 'google'] }).notNull().default('typed'),
  updatedAt: updated(),
}, (t) => [primaryKey({ columns: [t.userId, t.date, t.kind] })]);

// Android foreground usage: one observation per owner/day, independent of manual totals.
export const screenUsageDays = pgTable('screen_usage_days', {
  userId: owner(),
  date: date('date').notNull(),
  timeZone: text('time_zone').notNull(),
  observedAt: timestamp('observed_at', { withTimezone: true }).notNull(),
  apps: jsonb('apps').$type<{ packageName: string; label: string | null; category: string | null; seconds: number }[]>().notNull(),
  totalSeconds: integer('total_seconds').notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.date] })]);
// Meals: recipes found online (a link) or your own.
export const recipes = pgTable('recipes', {
  id: uuid('id').primaryKey(),
  userId: owner(),
  name: text('name').notNull(),
  url: text('url'),
  mine: boolean('mine').notNull().default(false),
  status: text('status', { enum: ['to_try', 'tried'] }).notNull().default('to_try'),
  rating: smallint('rating'),
  favourite: boolean('favourite').notNull().default(false),
  ingredients: text('ingredients').array().notNull().default(sql`'{}'::text[]`),
  steps: text('steps').array().notNull().default(sql`'{}'::text[]`),
  note: text('note'),
  createdAt: created(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

// The grocery list on Meals. `seq` keeps the order things were written in, also within one add.
export const groceryItems = pgTable('grocery_items', {
  id: uuid('id').primaryKey(),
  userId: owner(),
  seq: bigserial('seq', { mode: 'number' }).notNull(),
  name: text('name').notNull(),
  done: boolean('done').notNull().default(false),
}, (t) => [index('grocery_items_user_idx').on(t.userId, t.seq)]);

// Price checks: every price seen (automatic or typed), the alerts the insight rules raised, and sale events.
export const wishPriceHistory = pgTable('wish_price_history', {
  id: uuid('id').primaryKey().defaultRandom(),
  itemId: uuid('item_id').notNull().references(() => wishItems.id, { onDelete: 'cascade' }),
  checkedAt: timestamp('checked_at', { withTimezone: true }).notNull().defaultNow(),
  priceCents: integer('price_cents').notNull(),
  currency: text('currency').notNull(),
  source: text('source', { enum: ['auto', 'manual'] }).notNull(),
}, (t) => [index('wish_price_history_item_idx').on(t.itemId, t.checkedAt)]);

export const wishAlerts = pgTable('wish_alerts', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: owner(),
  itemId: uuid('item_id').notNull().references(() => wishItems.id, { onDelete: 'cascade' }),
  rule: text('rule').notNull(),
  priceCents: integer('price_cents'),
  message: text('message').notNull(),
  createdAt: created(),
  readAt: timestamp('read_at', { withTimezone: true }),
}, (t) => [index('wish_alerts_user_idx').on(t.userId, t.createdAt)]);

export const saleEvents = pgTable('sale_events', {
  id: uuid('id').primaryKey(),
  userId: owner(),
  name: text('name').notNull(),
  startsOn: date('starts_on'),
  endsOn: date('ends_on'),
  stores: text('stores').array().notNull().default(sql`'{}'::text[]`),
  recurrence: text('recurrence', { enum: ['black_friday'] }),
  createdAt: created(),
});

// Connections to other services. The secret is AES-256-GCM encrypted with CONNECTIONS_KEY, which never enters the database.
export const connections = pgTable('connections', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: owner(),
  provider: text('provider', { enum: ['bookorbit', 'tmdb', 'obsidian', 'google', 'youtube', 'drive', 'googlehealth', 'github', 'steam', 'dekudeals', 'coursera', 'pexels', 'pixabay', 'rawg', 'serpapi'] }).notNull(),
  status: text('status', { enum: ['connected', 'error', 'revoked', 'setup'] }).notNull().default('connected'),
  url: text('url'),
  secret: text('secret').notNull(),
  scopes: text('scopes').array().notNull().default(sql`'{}'::text[]`),
  data: jsonb('data'), // the last synced snapshot, e.g. BookOrbit's currently-reading books
  lastSyncAt: timestamp('last_sync_at', { withTimezone: true }),
  lastError: text('last_error'),
  failures: integer('failures').notNull().default(0),
  nextSyncAt: timestamp('next_sync_at', { withTimezone: true }),
  createdAt: created(),
}, (t) => [uniqueIndex('connections_user_provider_idx').on(t.userId, t.provider)]);

// Downtime: anime, manga, shows and films. A title from a catalog carries source and externalId, so adding it twice gives the same row.
export const mediaItems = pgTable('media_items', {
  id: uuid('id').primaryKey(),
  userId: owner(),
  kind: text('kind', { enum: ['anime', 'manga', 'show', 'film', 'book', 'game'] }).notNull(),
  title: text('title').notNull(),
  status: text('status', { enum: ['planning', 'current', 'completed'] }).notNull().default('planning'),
  progress: integer('progress').notNull().default(0),
  total: integer('total'),
  rating: smallint('rating'),
  startedOn: date('started_on'),
  finishedOn: date('finished_on'),
  coverUrl: text('cover_url'),
  year: smallint('year'),
  summary: text('summary'),
  notes: text('notes'),
  source: text('source', { enum: ['manual', 'imdb', 'anilist', 'kitsu', 'tmdb', 'openlibrary', 'rawg', 'wikidata'] }).notNull().default('manual'),
  externalId: text('external_id'),
  createdAt: created(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
}, (t) => [uniqueIndex('media_items_source_idx').on(t.userId, t.source, t.externalId), index('media_items_user_idx').on(t.userId)]);
