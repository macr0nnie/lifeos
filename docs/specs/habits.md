# LifeOS — Habits Module: Implementation Spec (v1)

Status: decisions confirmed 2026-12-16.
- Kinds: yes/no (`check`) and target `amount`.
- Schedules: daily, chosen weekdays, N times per week.
- Forgiving streaks: rest days, unscheduled days and today never break a streak; 2 streak savers per habit per calendar month.
- Backfill: today and the 7 days before it are editable; older days are locked.
- XP: accepted as reward rule version 1 (§5).

Follows the same conventions as the Tasks spec: client-generated UUIDv7 ids, user-local calendar dates vs UTC instants, soft delete, `version` on every row, every write in one transaction with `sync_changes` and the XP ledger. Nothing here is implemented yet. All defaults in this document were accepted on 2026-12-16.

Habits stay separate from recurring tasks. A recurring task is a to-do with a due date that can go overdue; a habit is something you track for consistency and never goes overdue.

---

## 1. Database (Drizzle, PostgreSQL)

```ts
// packages/db/src/schema/habits.ts
export const habitKind      = pgEnum('habit_kind', ['check', 'amount']);
export const habitTimeOfDay = pgEnum('habit_time_of_day', ['morning', 'afternoon', 'evening', 'anytime']);
export const scheduleType   = pgEnum('habit_schedule_type', ['daily', 'weekdays', 'times_per_week']);

export const habits = pgTable('habits', {
  id:           uuid('id').primaryKey(),
  userId:       uuid('user_id').notNull().references(() => users.id),
  name:         text('name').notNull(),
  description:  text('description'),
  kind:         habitKind('kind').notNull(),
  targetAmount: numeric('target_amount', { precision: 10, scale: 2 }),   // amount kind only
  unit:         text('unit'),                                           // amount kind only, e.g. 'glasses'
  attribute:    attribute('attribute').notNull(),                       // enum shared with tasks
  timeOfDay:    habitTimeOfDay('time_of_day').notNull().default('anytime'),
  icon:         text('icon'),                                           // Lucide icon name
  color:        text('color'),                                          // palette token name, not hex
  startDate:    date('start_date').notNull(),
  sortOrder:    text('sort_order').notNull(),                           // fractional index, as tasks
  archivedAt:   timestamp('archived_at', { withTimezone: true }),
  version:      integer('version').notNull().default(1),
  createdAt:    timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt:    timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt:    timestamp('deleted_at', { withTimezone: true }),
}, t => [
  check('name_len', sql`char_length(${t.name}) between 1 and 120`),
  check('amount_fields', sql`(${t.kind} = 'amount') = (${t.targetAmount} is not null and ${t.unit} is not null)`),
  check('target_pos', sql`${t.targetAmount} is null or ${t.targetAmount} > 0`),
  index('habits_user_active').on(t.userId).where(sql`${t.deletedAt} is null and ${t.archivedAt} is null`),
]);

// Append-only history. The row with the greatest effective_from <= D is the schedule for day D.
export const habitSchedules = pgTable('habit_schedules', {
  id:            uuid('id').primaryKey(),
  habitId:       uuid('habit_id').notNull().references(() => habits.id, { onDelete: 'cascade' }),
  effectiveFrom: date('effective_from').notNull(),
  type:          scheduleType('type').notNull(),
  weekdays:      smallint('weekdays').array(),          // 0=Mon..6=Sun, 'weekdays' type only
  timesPerWeek:  smallint('times_per_week'),            // 'times_per_week' type only
  createdAt:     timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => [
  uniqueIndex('habit_schedule_day').on(t.habitId, t.effectiveFrom),   // same-day edit replaces the row
  check('weekdays_shape', sql`(${t.type} = 'weekdays') = (${t.weekdays} is not null and cardinality(${t.weekdays}) between 1 and 7)`),
  check('tpw_shape', sql`(${t.type} = 'times_per_week') = (${t.timesPerWeek} is not null and ${t.timesPerWeek} between 1 and 7)`),
]);

// One row per habit per day, ever. Unticking sets checked=false / amount=0; the row is never deleted,
// which keeps sync simple (no tombstones for completions).
export const habitCompletions = pgTable('habit_completions', {
  id:              uuid('id').primaryKey(),
  habitId:         uuid('habit_id').notNull().references(() => habits.id, { onDelete: 'cascade' }),
  date:            date('date').notNull(),                          // user-local
  checked:         boolean('checked'),                              // check kind
  amount:          numeric('amount', { precision: 10, scale: 2 }),  // amount kind, >= 0
  note:            text('note'),
  clientUpdatedAt: timestamp('client_updated_at', { withTimezone: true }).notNull(),  // for conflict rules, §7
  version:         integer('version').notNull().default(1),
  updatedAt:       timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, t => [
  uniqueIndex('habit_completion_day').on(t.habitId, t.date),
  check('amount_nonneg', sql`${t.amount} is null or ${t.amount} >= 0`),
  index('habit_completions_date').on(t.habitId, t.date),
]);

export const restDays = pgTable('rest_days', {
  id:        uuid('id').primaryKey(),
  userId:    uuid('user_id').notNull().references(() => users.id),
  habitId:   uuid('habit_id').references(() => habits.id, { onDelete: 'cascade' }),  // null = all habits
  date:      date('date').notNull(),
  reason:    text('reason'),
  version:   integer('version').notNull().default(1),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
}, t => [
  // Two partial indexes because NULLs are distinct in a normal unique index.
  uniqueIndex('rest_all_day').on(t.userId, t.date).where(sql`${t.habitId} is null and ${t.deletedAt} is null`),
  uniqueIndex('rest_habit_day').on(t.habitId, t.date).where(sql`${t.habitId} is not null and ${t.deletedAt} is null`),
]);

export const habitReminders = pgTable('habit_reminders', {
  id:        uuid('id').primaryKey(),
  habitId:   uuid('habit_id').notNull().references(() => habits.id, { onDelete: 'cascade' }),
  time:      time('time').notNull(),                    // user-local wall time
  weekdays:  smallint('weekdays').array().notNull(),    // 0..6; [0..6] = every day
  enabled:   boolean('enabled').notNull().default(true),
  version:   integer('version').notNull().default(1),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});
```

Notes
- **Numbers:** Drizzle returns `numeric` as a string. Convert at the repository edge with a decimal helper; never use float maths for "amount >= target" (2.1 + 0.2 style errors). Integer-only units would avoid this, but distances like 2.5 km need decimals.
- **Week start** comes from `user_preferences.week_start` (0 = Monday default). **Timezone** from `user_preferences.timezone`.
- **No stored streaks, savers or stats.** All are computed (§3). This removes a whole class of "stored total drifted from history" bugs. If it gets slow, add a rebuildable cache table later; I don't expect a single user's history to need it.

---

## 2. Validation (Zod, `packages/shared/src/habits/schemas.ts`)

```ts
const ScheduleInput = z.discriminatedUnion('type', [
  z.object({ type: z.literal('daily') }),
  z.object({ type: z.literal('weekdays'), weekdays: z.array(z.number().int().min(0).max(6)).min(1).max(7) }),
  z.object({ type: z.literal('times_per_week'), timesPerWeek: z.number().int().min(1).max(7) }),
]);

const Decimal = z.string().regex(/^\d{1,8}(\.\d{1,2})?$/);   // sent as string to avoid float loss

const HabitFields = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(120),
  description: z.string().max(5_000).nullish(),
  kind: z.enum(['check', 'amount']),
  targetAmount: Decimal.nullish(),
  unit: z.string().trim().min(1).max(30).nullish(),
  attribute: Attribute,
  timeOfDay: z.enum(['morning', 'afternoon', 'evening', 'anytime']).default('anytime'),
  icon: z.string().max(40).nullish(),
  color: z.string().max(30).nullish(),
  startDate: IsoDate,                                   // server rejects > today + 365
  schedule: ScheduleInput,
});

export const HabitCreate = HabitFields.refine(h => (h.kind === 'amount') === (h.targetAmount != null && h.unit != null), 'amount habits need target and unit');

// kind and startDate are immutable after creation; schedule changes go through PUT /schedule.
// The server re-checks the amount-fields rule against the merged row.
export const HabitPatch = HabitFields
  .pick({ name: true, description: true, attribute: true, timeOfDay: true, icon: true, color: true, targetAmount: true, unit: true })
  .partial()
  .extend({ baseVersion: z.number().int().positive() });

export const CompletionSet = z.object({
  checked: z.boolean().optional(),
  amount: Decimal.optional(),
  note: z.string().max(1_000).nullish(),
  clientUpdatedAt: z.string().datetime(),
}).refine(c => (c.checked == null) !== (c.amount == null), 'send checked or amount, not both');

export const CompletionIncrement = z.object({
  by: z.string().regex(/^-?\d{1,6}(\.\d{1,2})?$/),     // negative allowed (the − button); result clamps at 0
  clientUpdatedAt: z.string().datetime(),
});
```

Changing `targetAmount` takes effect for every day, past included. (accepted) Simpler than versioning targets; past XP is not touched because the ledger is append-only. If you want old days judged by the old target, targets move into `habit_schedules`.

---

## 3. Rules (`packages/shared/src/habits/rules.ts`, pure functions)

These run on the server for real and on Android for display while offline.

```ts
scheduleOn(habit, schedules, date)      -> Schedule | null      // null before startDate
isScheduled(schedule, date)             -> boolean               // daily: true; weekdays: date's weekday listed;
                                                                 // times_per_week: true (any day can count)
isDone(habit, completion)               -> boolean               // check: checked === true
                                                                 // amount: amount >= targetAmount
isRest(restDays, habitId, date)         -> boolean               // all-habit or this-habit rest day
isEditable(date, today)                 -> boolean               // today - 7 <= date <= today
```

### 3.1 Daily and weekday streaks

`streak(habit, today)` walks backwards one day at a time:

```
count = 0; saversUsed = Map<month, number>()
day = today
if isDone(today): count++                        // today only ever adds, never breaks
day = today - 1
loop:
  if day < habit.startDate: stop
  s = scheduleOn(day)
  if s.type == 'times_per_week': stop            // the schedule changed type; streak cannot span it [see 3.3]
  if !isScheduled(s, day) or isRest(day): day--; continue      // skipped, no effect
  if isDone(day): count++; day--; continue
  m = month(day)
  if (saversUsed[m] ?? 0) < 2: saversUsed[m]++; day--; continue  // bridged by a saver, adds nothing
  stop
return { count, saversLeftThisMonth: 2 - (saversUsed[month(today)] ?? 0) }
```

- The streak number counts **done scheduled days**, not calendar days. Bridged days hold the streak together but do not add to it.
- Savers are a budget per calendar month of the missed day, not of today. A miss on 30 November uses November's savers.
- **Why calculated savers work:** backfilling a missed day within the 7-day window simply removes the miss on the next read, so the saver is "returned" with no bookkeeping.
- `bestStreak` = the largest run found by the same walk applied forwards over the full history (each run starts with fresh saver budgets as months change).
- `consistency(last N scheduled days)` = done ÷ (scheduled, not rest, not today unless done). Shown as "27 of 30".

### 3.2 Times-per-week streaks

Same walk, but by week (week start from preferences):
- `effectiveTarget(week) = min(timesPerWeek, 7 − restDaysInWeek)`. A week with `effectiveTarget <= 0` is skipped.
- The current week only counts if already met; otherwise it is ignored, never a miss.
- A week is done when completions in it `>= effectiveTarget`. The count is in **weeks**.
- A missed week uses a saver from the month containing the week's last day.
- A week partly before `startDate` uses the days from `startDate` onward for `effectiveTarget`.

### 3.3 Schedule changes

- `PUT /habits/:id/schedule` inserts a row with `effective_from = today`. A second change on the same day replaces that row (unique index).
- Past days are always evaluated with the schedule active then. The Detail screen's "not scheduled" weekends before November come from this.
- Switching between day-based and week-based types ends the walk at the boundary (accepted). Converting "done days" into "done weeks" has no obviously fair answer; the streak restarts at the new type and the best-streak record keeps both.

### 3.4 Backfill

- Server rejects any write for `date < (clientDate − 7)` or `date > clientDate`, where `clientDate` is the user-local date of the op's `clientUpdatedAt`, and `clientUpdatedAt` must be ≤ server now + 5 min.
- Online writes therefore use today's date; an offline op keeps the window it had when it was made (an op made on day 3 and synced on day 12 is accepted).
- Locked days are read-only in the UI everywhere.

### 3.5 Archive and delete

- Archive: hidden from Today and Overview, history and XP stay, reminders stop. Unarchive restores everything.
- Delete: soft delete. Earned XP stays (append-only ledger). Hard purge after 30 days, same job as tasks.

---

## 4. Reminders and notifications

- **Web:** the worker runs a job every minute that finds reminders whose local time is now for users in that zone, skips habits already done today or resting, and sends Web Push. Idempotency key `(reminder_id, local_date)` so a retried job never sends twice.
- **Android:** reminders are scheduled as **local notifications** on the device, rebuilt after every sync. They therefore work offline. The server does **not** send FCM pushes for habit reminders, so the phone never gets two. (accepted) Assumption: `expo-notifications` supports scheduled local notifications for this. I believe it does, but verify before building.
- A local notification can't know about a tick made on the website since the last sync. The app re-checks on open and cancels today's reminder after a sync shows the habit done. Accepted trade-off.

---

## 5. XP (reward rule version 1)

Stored in `reward_rules` like tasks. Ledger rows carry `rule_version`.

| Event | XP | Idempotency key |
|---|---|---|
| Daily or weekday habit done on a day | 5 to `habit.attribute` | `('habit_day', habit_id, date)` |
| Times-per-week completion, while the week's awarded count < `timesPerWeek` | 5 | `('habit_day', habit_id, date)` |
| Amount habit crosses its target | 5 (once, when it crosses) | `('habit_day', habit_id, date)` |
| Streak reaches 7 / 30 / 100 | +20 / +50 / +150 | `('habit_streak', habit_id, 7 \| 30 \| 100)` |

- **Daily cap:** 150 XP of `habit_day` awards per user-local date (the completion's date, so backfilled days count toward their own day). Awards past the cap are written with amount 0 and reason `daily_cap`. Milestone bonuses are outside the cap.
- **Times-per-week guard:** count the week's existing `habit_day` ledger rows before awarding. Because unticking never revokes XP, tick Monday, untick, tick Tuesday would otherwise pay twice; the guard caps it at `timesPerWeek` awards per week.
- **No XP for:** partial progress, rest days, saver-bridged days, unticking.
- **Milestones** are checked after every completion write (including backfill) by computing the streak in the same transaction. Each pays once per habit, ever.

---

## 6. REST API (`/api/v1`)

Same write pipeline as tasks: auth → `Idempotency-Key` → Zod → ownership → backfill window → one transaction (row + `sync_changes` + XP ledger + audit) → stored response.

| Method & path | Body | Success | Errors |
|---|---|---|---|
| `GET /habits?include=archived` | — | `200 { items: Habit[] }` (with current schedule) | |
| `POST /habits` | `HabitCreate` | `201 Habit` (replay-safe) | 400, 409 id with different body |
| `GET /habits/:id` | — | `200 Habit` + stats (streak, best, consistency, savers, xpTotal) | 404 |
| `PATCH /habits/:id` | `HabitPatch` | `200 Habit` | 409 version |
| `PUT /habits/:id/schedule` | `ScheduleInput` | `200 Habit` | |
| `POST /habits/:id/archive` · `/unarchive` | — | `200 Habit` | |
| `DELETE /habits/:id` | `{ baseVersion }` | `204` | 409 |
| `POST /habits/:id/move` | `{ beforeId?, afterId? }` | `200 Habit` | |
| `GET /habits/today` | — | `200 { date, groups: [{ timeOfDay, habits: HabitToday[] }] }` | |
| `GET /habits/:id/history?from&to` | — | `200 { days: [{ date, state: done\|saver\|rest\|missed\|off\|future\|partial, amount? }] }` | 400 if range > 400 days |
| `PUT /habits/:id/completions/:date` | `CompletionSet` | `200 { completion, xp: XpResult[], streak }` | 422 locked day, 422 wrong field for kind |
| `POST /habits/:id/completions/:date/increment` | `CompletionIncrement` | same | 422 |
| `PUT /rest-days/:date` | `{ habitId?: uuid, reason? }` | `200 RestDay` | 422 if more than 365 days ahead |
| `DELETE /rest-days/:date?habitId=` | — | `204` | 422 locked day |
| `GET/POST/PATCH/DELETE /habits/:id/reminders[/:rid]` | | | |

`HabitToday` = habit + today's completion + `streak`, `saversLeftThisMonth`, `weekProgress` (times-per-week: "2 of 3"), `xpPreview`. History `state` values map 1:1 to the heatmap legend.

Rest days can be planned up to a year ahead and removed while not locked.

---

## 7. Sync (habits-specific part)

Push ops use the shared `/sync/push` envelope from the Tasks spec. Entity-specific behaviour:

| Entity / op | Conflict rule |
|---|---|
| `habit` patch | Field-level merge, same as tasks. |
| `habit_schedule` put | No conflict possible; a same-day row is replaced by the later `clientUpdatedAt`. |
| completion `set` (check) | **Done wins**, unless the untick's `clientUpdatedAt` is later than the stored tick's. |
| completion `set` (amount) | Later `clientUpdatedAt` wins. Limited to one number on one day. |
| completion `increment` | Always applied: `amount = max(0, amount + by)`. No version check, so two offline phones adding glasses sum correctly. |
| `rest_day` put/delete | Put is idempotent by `(habit or all, date)`. Delete vs put: later `clientUpdatedAt` wins. |
| `habit_reminder` | Field-level merge. |

- A completion op for a habit deleted on the server is `rejected` (no XP), and the Android row is dropped on the next pull.
- XP and streaks returned by the server replace Android's local previews on pull.

---

## 8. Android (Expo + SQLite)

- Local tables mirror `habits`, `habit_schedules`, `habit_completions`, `rest_days`, `habit_reminders`, using the same `pending_ops` and `sync_state` tables as tasks.
- Tick, + and − write the local completion row and a `pending_ops` entry in one SQLite transaction. The + button queues an `increment`, never a `set`.
- Streaks, savers and "X of 6 done" are computed locally with `packages/shared` rules, so they are correct offline. XP shows as a preview until the server confirms it.
- v1 Android screens: Today (tick, +, rest today) and a read-only habit detail. Creating and editing habits is web only in v1. (accepted)
- Local notifications rebuilt after each sync (§4).

---

## 9. Web (Next.js)

- Routes: `/habits` (Today), `/habits/overview`, `/habits/[id]` (detail), editor as a drawer via `?edit=<id>` or `?new=1`.
- Optimistic updates for tick, +/− and rest day; streak and "done today" recalculated client-side with the shared rules, then replaced by the server response.
- Rapid + taps are sent as separate `increment` ops (each with its own idempotency key), not debounced into a `set`, so they merge correctly with other devices.
- Home dashboard widget reads `GET /habits/today`.
- Accessibility: real buttons with `aria-pressed` for ticks, a labelled stepper group for amounts, heatmap has a text summary (`role="img"` + `aria-label`) and the same data in a table view toggle.

---

## 10. Tests

| Level | What |
|---|---|
| Unit (`shared/habits`) | Streak walk: rest day inside a run; unscheduled weekday skipped; 2 misses in a month bridged, 3rd breaks; misses across a month boundary use separate budgets; backfilled miss returns the saver; today not done doesn't break; schedule history (weekdays → daily) judges old days by the old schedule; type switch ends the walk. Times-per-week: rest days lower the target; current unmet week ignored; partial first week after `startDate`. Amount: `2.10 + 0.20 >= 2.30` with the decimal helper. DST week in a non-UTC zone. |
| API integration | Same completion PUT replayed → one row, one XP row. Tick/untick/tick → one XP row. Times-per-week guard: tick-untick-tick on different days never exceeds the target in awards. Daily cap at 150 with a 0-amount row. Milestone 7 awarded once, not again after the streak breaks and returns to 7. Locked day → 422. Offline op with an old `clientUpdatedAt` inside its window → accepted. Two concurrent increments → summed. |
| Android | Increments queued offline from two "devices" (two app installs) sum after sync. Local notification cancelled after a sync shows the habit done. |
| E2E | Tick on Android offline → restart app → reconnect → web shows it ticked with XP once. |

---

## 11. Build order

1. Schema + migration (habits, schedules, completions, rest_days; reminders can wait).
2. `shared/habits` rules + the unit tests above. The streak walk is the riskiest code in the module; build it test-first.
3. API: create, schedule, today, completions (set + increment), rest days, history.
4. Web Today screen, then detail with heatmap.
5. Android Today, using the existing sync pipeline from the Tasks milestone.
6. XP + milestones, then reminders (web push first, Android local notifications second).
