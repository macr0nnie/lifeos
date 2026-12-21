# LifeOS — Tasks Module: Implementation Spec (v1)

Status: decisions confirmed 2026-12-16 — all views, flexible recurrence, standalone tasks + projects, quick-add + detailed editor, automatic server-side XP.
Items marked **[PROPOSAL]** are defaults chosen to unblock implementation; change them before Phase 2 ships.
Nothing in this document is implemented yet.

---

## 0. Resolved open items

| Item | Decision |
|---|---|
| XP numbers | Accepted 2026-12-16, see §5. Stored in `reward_rules` (versioned), not code. |
| Inbox "reviewed" flag | Not in v1. Inbox is purely calculated (no project, no start, no due). Assigning any of those removes it. |
| Comments & attachments | Deferred. No tables in v1 (add later by migration; nothing depends on them). |
| Natural-language quick-add | Deferred. Quick-add sends structured fields; a parser can sit in front later. |
| Overdue | Calculated, never stored. |
| Subtask depth | One level. No XP for subtasks. |

---

## 1. Package layout (pnpm + Turborepo)

```
apps/
  web/        Next.js (App Router)
  api/        NestJS — module: src/tasks/
  worker/     job runner (shares api code)
  mobile/     Expo
packages/
  db/         Drizzle schema + migrations (server Postgres only)
  shared/     Zod schemas, types, business rules (pure functions), date helpers
  api-client/ typed fetch client generated from / checked against OpenAPI
  tokens/     design tokens
```

Business rules that both server and Android need (overdue, view membership, next-occurrence date, xp *preview*) live in `packages/shared/src/tasks/` as **pure functions** with unit tests. The server is the only place that *commits* XP or spawns recurrences.

---

## 2. Database (Drizzle, PostgreSQL)

```ts
// packages/db/src/schema/tasks.ts
import { pgTable, uuid, text, integer, date, time, timestamp, boolean,
         pgEnum, smallint, index, uniqueIndex, check, primaryKey } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

export const taskStatus   = pgEnum('task_status',   ['not_started','in_progress','waiting','completed']);
export const taskPriority = pgEnum('task_priority', ['low','normal','high','urgent']);
export const attribute    = pgEnum('attribute', ['intelligence','creativity','discipline','vitality','financial_wisdom','exploration']);
export const recurFreq    = pgEnum('recur_freq', ['daily','weekly','monthly','yearly']);
export const recurAnchor  = pgEnum('recur_anchor', ['due','completion']);

export const taskRecurrences = pgTable('task_recurrences', {
  id:          uuid('id').primaryKey(),               // client-generated UUIDv7 allowed
  userId:      uuid('user_id').notNull().references(() => users.id),
  freq:        recurFreq('freq').notNull(),
  interval:    smallint('interval').notNull().default(1),
  byWeekday:   smallint('by_weekday').array(),         // 0=Mon..6=Sun, weekly only
  byMonthDay:  smallint('by_month_day'),               // 1..31, monthly; clamps to month end
  anchor:      recurAnchor('anchor').notNull().default('due'),
  endsOn:      date('ends_on'),
  maxCount:    integer('max_count'),
  generated:   integer('generated').notNull().default(1),
  paused:      boolean('paused').notNull().default(false),
  version:     integer('version').notNull().default(1),
  createdAt:   timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt:   timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt:   timestamp('deleted_at', { withTimezone: true }),
}, t => [
  check('interval_pos', sql`${t.interval} between 1 and 365`),
  check('month_day_range', sql`${t.byMonthDay} is null or ${t.byMonthDay} between 1 and 31`),
]);

export const tasks = pgTable('tasks', {
  id:              uuid('id').primaryKey(),
  userId:          uuid('user_id').notNull().references(() => users.id),
  title:           text('title').notNull(),
  description:     text('description'),
  status:          taskStatus('status').notNull().default('not_started'),
  priority:        taskPriority('priority').notNull().default('normal'),
  projectId:       uuid('project_id').references(() => projects.id),
  milestoneId:     uuid('milestone_id').references(() => projectMilestones.id),
  categoryId:      uuid('category_id').references(() => categories.id),
  startDate:       date('start_date'),                 // user-local calendar date
  dueDate:         date('due_date'),                   // user-local calendar date
  dueTime:         time('due_time'),                   // optional, user-local
  estimateMinutes: integer('estimate_minutes'),
  attribute:       attribute('attribute'),             // null = derive (§5)
  recurrenceId:    uuid('recurrence_id').references(() => taskRecurrences.id),
  occurrenceDate:  date('occurrence_date'),            // set iff recurrenceId set
  skipped:         boolean('skipped').notNull().default(false),
  completedAt:     timestamp('completed_at', { withTimezone: true }),
  sortOrder:       text('sort_order').notNull(),       // fractional index string (e.g. 'a0', 'a0V')
  version:         integer('version').notNull().default(1),
  createdAt:       timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt:       timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt:       timestamp('deleted_at', { withTimezone: true }),
}, t => [
  check('title_len', sql`char_length(${t.title}) between 1 and 300`),
  check('estimate_pos', sql`${t.estimateMinutes} is null or ${t.estimateMinutes} between 1 and 1440`),
  check('completed_consistent', sql`(${t.status} = 'completed') = (${t.completedAt} is not null)`),
  check('recurrence_pair', sql`(${t.recurrenceId} is null) = (${t.occurrenceDate} is null)`),
  check('start_before_due', sql`${t.startDate} is null or ${t.dueDate} is null or ${t.startDate} <= ${t.dueDate}`),
  index('tasks_user_status_due').on(t.userId, t.status, t.dueDate),
  index('tasks_user_project').on(t.userId, t.projectId),
  index('tasks_user_updated').on(t.userId, t.updatedAt),
  uniqueIndex('tasks_recur_occurrence').on(t.recurrenceId, t.occurrenceDate),
]);

export const taskSubtasks = pgTable('task_subtasks', {
  id:        uuid('id').primaryKey(),
  taskId:    uuid('task_id').notNull().references(() => tasks.id, { onDelete: 'cascade' }),
  title:     text('title').notNull(),
  done:      boolean('done').notNull().default(false),
  sortOrder: text('sort_order').notNull(),
  version:   integer('version').notNull().default(1),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

export const taskTags = pgTable('task_tags', {
  id:     uuid('id').primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id),
  name:   text('name').notNull(),
  color:  text('color'),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
}, t => [uniqueIndex('tags_user_name').on(t.userId, sql`lower(${t.name})`).where(sql`${t.deletedAt} is null`)]);

export const taskTagAssignments = pgTable('task_tag_assignments', {
  taskId: uuid('task_id').notNull().references(() => tasks.id, { onDelete: 'cascade' }),
  tagId:  uuid('tag_id').notNull().references(() => taskTags.id, { onDelete: 'cascade' }),
}, t => [primaryKey({ columns: [t.taskId, t.tagId] })]);
```

Notes
- **IDs are client-generated UUIDv7** (web and Android). This makes create idempotent by primary key and lets Android reference a task before the server has seen it.
- **Dates vs instants**: `start_date`, `due_date`, `occurrence_date` are calendar dates in the user's timezone (`user_preferences.timezone`, IANA). `completed_at` is a UTC instant. "Today" is always computed from the user's stored timezone, never the server clock's zone.
- **Soft delete** (`deleted_at`) so deletes propagate through sync. Hard purge job after 30 days **[PROPOSAL]**.
- **`sort_order`** uses fractional indexing so a reorder writes one row. (Assumption: use a small library such as `fractional-indexing` on npm — I believe it exists and fits, but verify before adopting.)

### Shared tables this module writes to (defined elsewhere)
`sync_changes`, `idempotency_keys`, `xp_transactions`, `audit_events`. Contract in §6–§7.

---

## 3. Validation (Zod, `packages/shared/src/tasks/schemas.ts`)

```ts
// Declare RecurrenceInput (below) before this in real code.
const TaskFields = z.object({
  id: z.string().uuid(),
  title: z.string().trim().min(1).max(300),
  description: z.string().max(20_000).nullish(),
  status: z.enum(['not_started','in_progress','waiting']).default('not_started'), // completed only via /complete
  priority: TaskPriority.default('normal'),
  projectId: z.string().uuid().nullish(),
  milestoneId: z.string().uuid().nullish(),
  categoryId: z.string().uuid().nullish(),
  startDate: IsoDate.nullish(),
  dueDate: IsoDate.nullish(),
  dueTime: IsoTime.nullish(),
  estimateMinutes: z.number().int().min(1).max(1440).nullish(),
  attribute: Attribute.nullish(),
  tagIds: z.array(z.string().uuid()).max(20).default([]),
  subtasks: z.array(z.object({ id: z.string().uuid(), title: z.string().trim().min(1).max(300) })).max(50).default([]),
  recurrence: RecurrenceInput.nullish(),
});

export const TaskCreate = TaskFields.refine(v => !v.startDate || !v.dueDate || v.startDate <= v.dueDate, 'start after due')
  .refine(v => !v.dueTime || v.dueDate, 'dueTime needs dueDate')
  .refine(v => !v.recurrence || v.dueDate || v.startDate, 'recurring task needs a date');

// Patch re-checks the date rules server-side against the merged row, since either side may be absent here.
export const TaskPatch = TaskFields.omit({ id: true, subtasks: true }).partial()
  .extend({ baseVersion: z.number().int().positive() });

export const RecurrenceInput = z.object({
  freq: z.enum(['daily','weekly','monthly','yearly']),
  interval: z.number().int().min(1).max(365).default(1),
  byWeekday: z.array(z.number().int().min(0).max(6)).min(1).max(7).optional(),
  byMonthDay: z.number().int().min(1).max(31).optional(),
  anchor: z.enum(['due','completion']).default('due'),
  endsOn: IsoDate.optional(),
  maxCount: z.number().int().min(1).max(10_000).optional(),
}).refine(r => r.freq === 'weekly' || !r.byWeekday, 'byWeekday is weekly-only')
  .refine(r => r.freq === 'monthly' || !r.byMonthDay, 'byMonthDay is monthly-only');
```

Server additionally checks ownership of every referenced id (`projectId`, `milestoneId` ∈ that project, `categoryId`, `tagIds`) — Zod alone is not authorization.

---

## 4. Business rules (`packages/shared/src/tasks/rules.ts`, pure)

```ts
isOverdue(task, today)        = task.status !== 'completed' && !task.skipped && task.dueDate != null && task.dueDate < today
inToday(task, today)          = open && (due <= today || (start != null && start <= today))
inUpcoming(task, today)       = open && ((due ?? start) > today)
inInbox(task)                 = open && !projectId && !startDate && !dueDate
open                          = status !== 'completed' && !skipped && !deletedAt
nextOccurrence(rule, prevOccurrence, completedOn) -> IsoDate | null
xpPreview(task, rules)        -> { amount, attribute }    // display only
```

### Status transitions
- Any non-completed status → any other non-completed status via PATCH.
- → `completed` **only** via `POST /complete` (sets `completed_at`, awards XP, may spawn next).
- `completed` → `not_started` **only** via `POST /reopen` (clears `completed_at`; XP is *not* revoked; next occurrence already spawned is *kept*).

### Recurrence — `nextOccurrence`
Base date = `occurrence_date` if `anchor='due'`, else the user-local date of completion.
- daily: base + interval days
- weekly with `byWeekday`: the next listed weekday after base; when the list wraps, jump `interval-1` extra weeks.
- weekly without `byWeekday`: base + 7·interval
- monthly: same `byMonthDay` (or base's day) `interval` months later, clamped to month end (31 → 30 Apr, 28/29 Feb).
- yearly: same month/day, Feb 29 → Feb 28 in non-leap years.
- Return null if past `endsOn`, or `generated >= maxCount`, or `paused`.
- `anchor='due'` with base already in the past: **do not backfill**; advance until the result is ≥ today (missed occurrences are simply not created — matches the no-penalty principle).

New instance copies title, description, priority, project, milestone, category, estimate, attribute, tags, and subtasks (all reset to not done). `due_date` = occurrence; `start_date` shifted by the same offset as the original (if any).

**Required unit tests** (put in `rules.test.ts`): Jan 31 monthly → Feb 28/29; weekly Mon+Thu crossing week with interval 2; anchor completion vs due; endsOn boundary inclusive; maxCount; overdue anchor='due' skips forward to ≥ today; DST change week in a non-UTC zone does not shift the date.

### Skip
`POST /tasks/:id/skip` (recurring only): mark `skipped=true`, status unchanged, no XP, spawn next. Skipped tasks are hidden from all views except Completed (shown as "Skipped").

---

## 5. XP rules (accepted, rule version 1)

Stored as a row in `reward_rules` (`id`, `domain='task'`, `version`, `json`, `active_from`). Each `xp_transactions` row records the `rule_version` used.

```
base by priority:   low 5 · normal 10 · high 15 · urgent 20
estimate bonus:     +5 per full 30 min of estimate_minutes, max +15
recurring:          same formula, per occurrence
attribute:          task.attribute ?? project.attribute ?? category.attribute ?? 'discipline'
daily soft cap:     task XP beyond 300/day (user-local) awarded at 0 — the transaction is still written with amount 0 and reason 'daily_cap'
no XP:              subtasks, skips, reopen+recomplete of same occurrence, tasks completed within 60 s of creation (anti-farm)
```

**Idempotency key on the ledger**: unique `(user_id, source_type='task_completion', source_id=task.id)`. Because each recurrence occurrence is its own task row, one row per occurrence falls out naturally. Insert with `ON CONFLICT DO NOTHING`; the award happens in the same DB transaction as the status change.

Character/attribute totals are derived from the ledger (materialized into `character_attributes` by the same transaction or a worker job — pick one; I'd do it in-transaction for v1, simpler).

---

## 6. REST API (`/api/v1`, NestJS `TasksController`)

All writes: auth → `Idempotency-Key` header required → Zod validate → ownership check → rules → one transaction (row write + `sync_changes` + optional `xp_transactions` + `audit_events`) → store response under idempotency key (24 h TTL **[PROPOSAL]**).

| Method & path | Body | Success | Errors |
|---|---|---|---|
| `GET /tasks?view=today\|upcoming\|inbox\|all\|completed&projectId&tagId&priority&status&q&cursor&limit` | — | `200 { items: Task[], nextCursor }` | 400 |
| `GET /tasks/calendar?from&to` | — | `200 { items }` (by due date) | 400 if range > 92 days |
| `POST /tasks` | `TaskCreate` | `201 Task` (same response on replay) | 400, 404 ref, 409 id exists with different body |
| `GET /tasks/:id` | — | `200 Task` (+subtasks, tags, recurrence) | 404 |
| `PATCH /tasks/:id` | `TaskPatch` (with `baseVersion`) | `200 Task` | 409 `{ conflict, server: Task }` see §7 |
| `DELETE /tasks/:id` | `{ baseVersion }` | `204` | 409 |
| `POST /tasks/:id/complete` | `{ completedAt? }` (client instant, accepted if ≤ now+5 min and ≥ createdAt) | `200 { task, xp: XpResult, next?: Task }` | 404, 422 if deleted |
| `POST /tasks/:id/reopen` | — | `200 { task }` | |
| `POST /tasks/:id/skip` | — | `200 { task, next?: Task }` | 422 if not recurring |
| `PUT /tasks/:id/recurrence` | `RecurrenceInput \| null` | `200 Task` | |
| `POST /tasks/:id/subtasks` · `PATCH/DELETE /tasks/:id/subtasks/:sid` | | | |
| `POST /tasks/:id/move` | `{ beforeId?, afterId?, projectId?, status? }` | `200 Task` | |
| `GET/POST/PATCH/DELETE /task-tags` | | | |

`Task` response includes computed `isOverdue` and `xpPreview` (never persisted). Completing an already-completed task returns `200` with the original result (no second award).

OpenAPI generated with `@nestjs/swagger` from the controller; `api-client` types checked against it in CI.

---

## 7. Sync (tasks-specific part)

### Push — `POST /sync/push`
```json
{ "deviceId": "…", "ops": [
  { "opId": "uuidv7", "entity": "task", "entityId": "…", "type": "create|patch|delete|complete|reopen|skip",
    "baseVersion": 3, "payload": { … }, "clientTime": "2026-12-16T09:40:00Z" } ] }
```
- Each `opId` is the idempotency key. Ops for one entity are applied in order; a failed op stops later ops **for that entity only**.
- Per-op result: `applied | duplicate | conflict_resolved | rejected` + the server's current row.

### Conflict policy (entity-specific; no blanket last-write-wins)
On `patch` with `baseVersion < server.version`, the server loads the changed fields since `baseVersion` (from `sync_changes.changed_fields`):
1. Fields changed only by the client → applied.
2. Fields changed only on the server → kept.
3. Same field changed on both → **server value kept**, result `conflict_resolved` with `{ field, clientValue }` so the client can show a small "edited elsewhere" note. Exception: `title`/`description` → keep server value **and** append the client text to `description` under a "Conflicting edit from <device>, <time>" divider, so no typed text is lost.
4. `complete` vs any patch → completion wins; non-conflicting patch fields still apply.
5. `delete` vs patch → delete wins unless the patch's `clientTime` is later than the delete's server time, in which case the task is restored with the patch applied.
6. `complete` on a deleted task → rejected (no XP).

### Pull — `GET /sync/pull?cursor=<sync_changes.seq>&limit=500`
Returns changed rows (full current state, including tombstones) with `seq > cursor`, plus `nextCursor` and `hasMore`. Android applies rows whose `version` > local version and that have no pending local op; rows with pending ops are re-based after the push result.

---

## 8. Android (Expo + SQLite)

Local tables mirror `tasks`, `task_subtasks`, `task_tags`, `task_tag_assignments`, `task_recurrences` (same columns, dates as `TEXT` ISO), plus:

```sql
create table pending_ops (
  op_id text primary key, entity text not null, entity_id text not null,
  type text not null, base_version integer, payload text not null,
  client_time text not null, attempts integer not null default 0,
  last_error text, created_at text not null);
create table sync_state (key text primary key, value text not null); -- 'cursor', 'lastSyncAt'
```

- A user action writes the row **and** the `pending_ops` entry in one SQLite transaction → survives restarts.
- Completing offline: local status=completed, `xp_preview` shown as "pending"; no next occurrence created locally (server spawns it; it arrives on pull). **[Trade-off]** the next recurring instance won't appear until sync. Acceptable for v1.
- Sync loop: on app foreground, on connectivity regain, and best-effort background task. Push in batches of 100, exponential backoff (1 s → 5 min cap, jitter); 4xx `rejected` ops are moved out of the queue and surfaced in a "Couldn't sync" list, never retried forever.
- Offline indicator: shown in the mockup's top-right pill ("Offline · N waiting to sync").

---

## 9. Web (Next.js)

- Routes: `/tasks` (redirect to `/tasks/today`), `/tasks/[view]`, `/tasks/projects/[id]?layout=list|board|calendar`, task editor as a drawer driven by `?task=<id>` (shareable, back button closes).
- Data: TanStack Query over `api-client`; optimistic updates for complete/reorder/status drag, rolled back on error. (Assumption: TanStack Query, not yet decided in the master context — swap if you prefer SWR.)
- Quick-add: Enter submits title with context defaults (Today view → `dueDate=today`; project view → `projectId`). Chips set due/priority/project/tags before submit. `Cmd/Ctrl+Enter` opens the full editor prefilled.
- Board: columns = the 4 statuses; drag → `POST /move` with new status + neighbours. Overdue is a label, not a column.
- Accessibility: keyboard reorder (Alt+↑/↓), real buttons for complete, `aria-live` on completion XP toast.

---

## 10. Tests

| Level | What |
|---|---|
| Unit (`shared`) | view membership, overdue, `nextOccurrence` cases in §4, `xpPreview` |
| API integration (Postgres in Docker) | create replay returns same 201; complete twice → one XP row; recurring complete → exactly one next row under concurrent double-submit; ownership checks (other user's project → 404); conflict cases 1–6 in §7 |
| Android | queue persists across app kill; backoff; rejected ops leave the queue |
| E2E milestone | web create → Android sees it → airplane mode → complete → kill app → reopen → reconnect → web shows completed; replay push 3× → 1 task, 1 XP row |

---

## 11. Build order (Phase 1 → first milestone)

1. `packages/db` schema + migration for tasks, sync_changes, idempotency_keys, xp_transactions (minimal).
2. `packages/shared` schemas + rules + tests.
3. API: POST/GET/PATCH tasks, `/complete`, `/sync/push`, `/sync/pull`.
4. Web: Today list + quick-add + complete.
5. Android: SQLite mirror, pending_ops, sync loop, Today list.
6. Run the milestone E2E. Only then: board, calendar, recurrence UI, editor drawer, tags.
