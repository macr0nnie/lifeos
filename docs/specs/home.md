# LifeOS — Home Dashboard: Implementation Spec (v1)

Status: decisions confirmed 2026-12-16.
- Home is a fully featured, customizable dashboard (desktop, tablet and phone layouts).
- No daily journal area. Journal is free plain-text notes; Home has Quick note, mood check-in and recent notes.
- New widgets: water (habit-powered), mood, sleep, focus, exercise, quick note, budget, countdowns, reading & watching, wish list with price insights.
- Mockup: "LifeOS Home mockup" canvas (desktop, customize mode, Android).

Same conventions as the Tasks and Habits specs. Nothing here is implemented. Items marked **[PROPOSAL]** are small defaults not yet discussed.

**Mockup correction:** the welcome line "light snow" implies a weather feature, which is not in the plan. v1 shows the date and a short greeting only. Weather could be added later from a free forecast API (Open-Meteo is one I believe needs no key, but verify); it would need the user's approximate location, so it would be opt-in.

---

## 1. Principles

1. **Home summarizes, modules manage.** Home has no tables of its own except layouts. Every action on Home (complete task, tick habit, add water, log mood, write note) calls the owning module's endpoint, so XP, sync and validation stay in one place.
2. **One widget failing never breaks Home.** Each widget loads independently and shows its own error or empty state.
3. **Never fake an integration.** Focus and Exercise show "Imported <time> from your … export", or an empty state explaining the import. Widgets for modules that don't exist yet are unavailable, not mocked.
4. **"Today" is the user's local date**, from `user_preferences.timezone`, everywhere on Home.

---

## 2. Widget registry (`packages/shared/src/home/widgets.ts`)

A static list, shared by web, Android and API.

```ts
export type WidgetSize = 'S' | 'M' | 'L' | 'XL';
export interface WidgetDef {
  id: WidgetId;               // stable string, never reused
  title: string;
  sizes: WidgetSize[];        // allowed sizes
  defaultSize: WidgetSize;
  module: ModuleId;           // availability follows the module's feature flag
  android: boolean;           // shown in the phone app
  offline: boolean;           // can render from local SQLite on Android
}

export const WIDGETS = [
  { id: 'welcome',    sizes: ['L','XL'],     defaultSize: 'XL', module: 'core',      android: true,  offline: true  },
  { id: 'character',  sizes: ['M','L'],      defaultSize: 'M',  module: 'rpg',       android: false, offline: false },
  { id: 'priorities', sizes: ['M','L'],      defaultSize: 'L',  module: 'tasks',     android: true,  offline: true  },
  { id: 'habits',     sizes: ['S','M','L'],  defaultSize: 'M',  module: 'habits',    android: true,  offline: true  },
  { id: 'water',      sizes: ['S','M'],      defaultSize: 'S',  module: 'habits',    android: true,  offline: true  },
  { id: 'quests',     sizes: ['M','L'],      defaultSize: 'M',  module: 'rpg',       android: false, offline: false },
  { id: 'upcoming',   sizes: ['M','L'],      defaultSize: 'M',  module: 'calendar',  android: true,  offline: true  },
  { id: 'countdowns', sizes: ['S','M'],      defaultSize: 'M',  module: 'calendar',  android: true,  offline: true  },
  { id: 'mood',       sizes: ['S','M'],      defaultSize: 'M',  module: 'journal',   android: true,  offline: true  },
  { id: 'sleep',      sizes: ['S','M'],      defaultSize: 'M',  module: 'health',    android: false, offline: false },
  { id: 'quickNote',  sizes: ['M','L'],      defaultSize: 'M',  module: 'journal',   android: true,  offline: true  },
  { id: 'focus',      sizes: ['S','M'],      defaultSize: 'S',  module: 'imports',   android: false, offline: false },
  { id: 'exercise',   sizes: ['S','M'],      defaultSize: 'S',  module: 'imports',   android: false, offline: false },
  { id: 'budget',     sizes: ['S','M'],      defaultSize: 'S',  module: 'money',     android: false, offline: false },
  { id: 'media',      sizes: ['S','M'],      defaultSize: 'S',  module: 'downtime',  android: false, offline: false },
  { id: 'wishList',   sizes: ['M','L'],      defaultSize: 'L',  module: 'money',     android: false, offline: false },
  { id: 'activity',   sizes: ['M','L'],      defaultSize: 'M',  module: 'rpg',       android: false, offline: false },
  { id: 'myRoom',     sizes: ['S','M'],      defaultSize: 'S',  module: 'room',      android: false, offline: false },
] as const satisfies readonly WidgetDef[];
```

**Width (changed 2026-12-17):** each widget stores a column span from 2 to 12 on the 12-column desktop grid, set with −/+ or `[` `]` in customize mode, limited by the widget's `minSpan`/`maxSpan` in the registry. Tablet (6 columns) halves the span, rounded up, minimum 3; phone is always full width. `sizes`/`defaultSize` in the registry become `minSpan`, `maxSpan`, `defaultSpan`.

**Grid (changed 2026-12-29):** the grid has 1, 2, 3 or 4 columns by the width of its container (620, 930 and 1240 px), not the screen. Customize steps widths in quarters (3, 6, 9 or 12 of 12), and `rowSpans` keeps the order and stretches a row that would end in a gap. No x/y coordinates are stored: a layout is an **ordered list**, which avoids overlap and collision logic entirely.

**Library (changed 2026-12-31):** the code of a widget is in its own file next to Home, which also exports its entry: topic, one line about it and its styles (`Widget` in `apps/web/app/(app)/Widgets.tsx`). `LIBRARY` lists the entries, and Home and the library panel in Customize (`Gallery.tsx`) read only that.
- *A new style:* write the component and add a line to `styles` in that widget's file. The first style is the default, and people pick another in Customize. A style's `id` is saved in layouts, so never change or reuse one.
- *A new widget:* also add its id, name and widths to `WIDGETS` in `packages/shared/src/home.ts` (the API checks layouts with them) and its entry to `LIBRARY`; the type check fails until both are there. Give it `optional: true` there, so it waits in the library. New widgets go in `apps/web/app/(app)/widgets/` with their own CSS file; `AGENTS.md` has the short version.
- *Cards of other pages:* `widgets/HealthGoals.tsx` and `widgets/Projects.tsx` show the Health page's cards, the milestones timeline and the commit chart with the same components those pages use, so a change there shows on Home too.
- *Copies:* a layout item is `{ id, span, hidden, style? }`. The second copy of Water has the id `water:2`; `widgetOf` finds its widget. Removing a copy drops it, removing the widget itself hides it, so it keeps its width and style.
- A widget can be on the page several times: take element ids from `useId`. Shortcuts (`Keys`) work once, from the first copy.

**Customize (changed 2026-12-31):** the page shows the real widgets in the real grid (`Customize.tsx`), as wide as Home is and zoomed to fit beside the library.
- *Slots:* Home stretches a row that would end in a gap. Customize leaves the gap open as an empty slot when a widget fits in it (`rowSpans(…, slot)`), and there is always one at the end. A widget dropped in a slot takes its width; dropped on another widget it goes before or after it (`placeWidget`). Order and widths are still all that is saved.
- *Size:* drag the right edge (`Edge.tsx`), or use the arrow keys on it. The widget beside it gives or takes the difference when it can (`resizeWidget`). Sizes are shown in words, never as twelfths. A phone has no sizes.
- *Without dragging:* pressing a slot opens the library and its Add buttons fill that slot; Edit on a widget has size, place and style. Moving, adding, removing and resizing have Undo.
- *Stacking:* a widget can go above or below another one in the same column. The item then has `under: true`, the first item of a column holds its width, and `columnsOf` reads them.
- *Dragging (2027-01-02, "iOS level of fluid"):* `lift.ts` keeps the widget under the pointer and changes the layout while it is held, always counted from where the drag started. The others slide from where they are drawn to their new place, also when they were still moving. Places are measured at rest, so a sliding widget is never hit by mistake, and a short rest on a place (90 ms, 260 ms to stack) is needed before anything moves. With reduced motion nothing slides.
- Below 1100 px the library lies over the page and moves away while a widget is dragged out of it.

**Other pages (2027-01-02):** `<PageWidgets page="money" title="Money" head={…} parts={{ … }} />` draws a page from its parts and has the same Customize. The parts, their names and widths are listed per page in `packages/shared/src/page-widgets.ts`; ids are saved, as `money.goals`.
- *A new part:* add `part('id', 'Name', width, narrowest)` and the part itself to `parts`. Someone who changed that page before gets it at the end. `UNDER` stacks it below the one before it. A part that is `null` right now takes no room. Several looks: `{ styles: [{ id, name, node }] }`.
- *A page about one thing*, such as a project: pass `of={id}`, and each one keeps its own layout.
- *Home's widgets* can be on any page. Their data loads only when one is there or while customizing.
- The header stays in place and holds `<CustomizeLink />`. Inside a part use `@container part (…)` instead of `@media`.
- A part that saves by itself, such as an open note, must not be drawn twice: show a stand-in while `useCustomizing().customizing` is set.

**Module availability:** `GET /users/me` returns `modules: { tasks: true, money: false, … }` from server config. A widget whose module is off is hidden and not offered in the tray. When the module ships, its widgets appear in the "Hidden widgets" tray with a small "New" badge **[PROPOSAL]**: nothing new lands on Home uninvited.

---

## 3. Layouts

```ts
// packages/db/src/schema/home.ts
export const breakpoint = pgEnum('home_breakpoint', ['desktop', 'tablet', 'phone']);
export const dashboardLayouts = pgTable('dashboard_layouts', {
  userId:     uuid('user_id').notNull().references(() => users.id),
  page:       text('page').notNull().default('home'), // home, a page of PAGE_WIDGETS, or page:<uuid>
  breakpoint: breakpoint('breakpoint').notNull(),
  layout:     jsonb('layout').notNull(),          // HomeLayout below
  version:    integer('version').notNull().default(1),
  updatedAt:  timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, t => [primaryKey({ columns: [t.userId, t.page, t.breakpoint] })]);
```

```ts
export const HomeLayout = z.object({
  v: z.literal(1),
  items: z.array(z.object({
    id: z.string(),                 // unknown ids are kept but ignored, so an old client can't delete a newer widget
    span: z.number().int().min(2).max(12),
    hidden: z.boolean().default(false),
    options: z.record(z.unknown()).optional(),   // validated by the widget's own schema
  })).max(50),
}).refine(l => new Set(l.items.map(i => i.id)).size === l.items.length, 'duplicate widget');
```

- Server clamps each known id's span to its `minSpan`/`maxSpan` rather than rejecting the layout.
- No row yet → server returns the default layout for that breakpoint (the mockup's arrangement). Defaults live in `shared/home/defaults.ts`.
- Breakpoints: desktop ≥ 1100 px, tablet 700–1099 px, phone < 700 px (matches the mockup's CSS). The Android app always uses `phone`.
- **Sync / conflicts:** a layout is one small document edited deliberately. Last write wins per breakpoint, by `updatedAt`. This is a conscious exception to "no blanket last-write-wins": nothing of value is lost, and merging two orderings would surprise more than it helps.
- "Reset to default" deletes the row for that breakpoint.

| Method & path | Purpose |
|---|---|
| `GET /page-layouts` | Every saved layout of the other pages, loaded once |
| `GET /home/layout?page=&breakpoint=` (`page` is `home` when left out, here and below) | Saved or default layout |
| `PUT /home/layout?breakpoint=` | `{ layout, baseVersion }` → 200, or 409 with the current layout |
| `DELETE /home/layout?breakpoint=` | Reset to default |

---

## 4. Data loading

`GET /home/summary?breakpoint=desktop`

```jsonc
{
  "date": "2026-12-16",                       // user-local today
  "generatedAt": "2026-12-16T09:00:00Z",
  "widgets": {
    "water":   { "status": "ok", "data": { … } },
    "budget":  { "status": "unavailable" },   // module off
    "focus":   { "status": "empty", "reason": "no_import" },
    "wishList":{ "status": "error" }           // loader threw or timed out
  }
}
```

- Loads only the **visible** widgets of that breakpoint's layout.
- Loaders run in parallel, each with a 1.5 s timeout **[PROPOSAL]**. A slow or failing loader returns `status: "error"` and the widget shows "Couldn't load, retry"; the rest of Home renders.
- `GET /home/widgets/:id` returns one widget's payload for retry and for refresh after an action (e.g. water after "Add a glass").
- Web: Next.js server component fetches the summary for the first paint; widgets then refresh individually through TanStack Query (same client as Tasks).
- Caching: none in v1. A single user's dashboard is a few small indexed queries.

---

## 5. Widget data contracts

All types in `shared/home/contracts.ts`. Each widget lists its source and empty state.

| Widget | Payload | Source | Empty state |
|---|---|---|---|
| `welcome` | `{ greeting, tasks: {done, total}, habits: {done, total}, xpToday }` | tasks, habits, xp ledger | never empty |
| `character` | `{ level, xp, xpToNext, attributes: [{ id, level, share }] }` | characters, character_attributes | phase 4: hidden |
| `priorities` | `{ items: Task[≤6], openCount }` (Today view, sorted overdue → urgent → high → due time) | tasks rules | "Nothing due today. Add one?" |
| `habits` | `{ items: HabitToday[≤6], done, total }` | habits rules | "No habits yet" + link |
| `water` | `{ habitId, amount, target, unit, streak }` | the linked amount habit | "Link a water habit" (picker of amount habits) |
| `quests` | `{ items: [{ title, progress, target }], rewardXp, resetsAt }` | quests | phase 4: hidden |
| `upcoming` | `{ items: [{ start, title, allDay }] }` next 24 h, max 5 | calendar_events | "Nothing scheduled" |
| `countdowns` | `{ items: [{ eventId, title, date, daysLeft }] }` max 5 | calendar_events with `show_countdown` | "Add a countdown" |
| `mood` | `{ todayLatest?: MoodCheckin, feelings: Feeling[] }` | mood_checkins | the 1–5 picker itself |
| `sleep` | `{ last?: SleepLog, last7: [{ wakeDate, hours }], avg7 }` | sleep_logs | "Log last night" |
| `quickNote` | `{ recent: [{ id, title, snippet, entryDate }] }` max 3 | journal_entries | the note box itself |
| `focus` | `{ todayMinutes, weekMinutes, sessionsToday, lastImportAt }` | external_activities (focus) | `no_import`: "Import from your Pomodoro app" |
| `exercise` | `{ weekDistanceKm, weekSessions, longestKm, lastImportAt }` | external_activities (exercise) | `no_import`: "Import from your running tracker" |
| `budget` | `{ month, spent, budget, currency, topCategory }` | Money (contract only; Money not designed) | phase 5: hidden |
| `media` | `{ items: MediaItem[] }` status in_progress, max 3 | media_items | "Add what you're reading or watching" |
| `wishList` | `{ alerts: WishAlert[≤1], items: [{ id, title, price, currency, tag }] max 3, total }` | wish_items, wish_alerts | "Add something you want" |
| `activity` | `{ items: [{ at, label, xp? }] }` max 5 | xp_transactions + selected audit events | "Your progress will show up here" |
| `myRoom` | `{ newRewards: number, latest?: string }` | room_items | phase 7: hidden |

**Character hexagon [PROPOSAL]:** each axis shows that attribute's level relative to the highest attribute level (`share = level / maxLevel`), with the level numbers in the label. This shows balance at a glance and never shrinks when XP is earned. The final formula belongs to the RPG phase.

**Water link:** `user_preferences.water_habit_id`. On first use the widget offers the amount habits to choose from, or creates "Drink water, 8 glasses, every day, Vitality" in one tap. "Add a glass" calls the Habits `increment` endpoint, so the streak, XP and offline sync rules all come from Habits.

---

## 6. Small modules Home depends on

Full specs for Calendar, Journal (mood), Money, Health and Downtime come with those modules. These are the minimum tables Home needs, so they can be built when the widget is.

### 6.1 Countdowns (Calendar)
- **Event sources (decided 17 Dec 2026):** events created in LifeOS, plus `.ics` files the user imports (for example US federal holidays). Imported events are stored as copies, read-only, tagged with their source file. No Google or phone calendar sync, and no calendar logins or secret feed URLs are stored.
- `calendar_events.show_countdown boolean not null default false`.
- Recurring events (birthdays) count down to their next occurrence. **Depends on Calendar recurrence**, which isn't specified yet.

### 6.2 Sleep (Health)
```ts
export const sleepLogs = pgTable('sleep_logs', {
  id: uuid('id').primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id),
  wakeDate: date('wake_date').notNull(),            // the morning you woke up
  bedtime: time('bedtime').notNull(),               // local wall time
  wakeTime: time('wake_time').notNull(),
  quality: smallint('quality'),                      // 1..5
  note: text('note'),
  version: integer('version').notNull().default(1),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
}, t => [uniqueIndex('sleep_user_day').on(t.userId, t.wakeDate), check('q', sql`${t.quality} is null or ${t.quality} between 1 and 5`)]);
```
- `hours` is computed: if `bedtime > wakeTime` the night crossed midnight (`24h − bedtime + wakeTime`), else same-day nap/late sleep (`wakeTime − bedtime`). Unit-test both, plus a DST night.
- No XP. Editable any time (no XP means no backfill lock is needed).
- API: `GET /sleep?from&to`, `PUT /sleep/:wakeDate`, `DELETE /sleep/:wakeDate`.

### 6.3 Reading & watching (Downtime)
```ts
export const mediaKind = pgEnum('media_kind', ['book', 'show', 'movie', 'game']);
export const mediaStatus = pgEnum('media_status', ['want', 'in_progress', 'done', 'dropped']);
export const mediaItems = pgTable('media_items', {
  id, userId, title: text().notNull(), creator: text(), kind: mediaKind().notNull(), status: mediaStatus().notNull(),
  progressCurrent: integer(), progressTotal: integer(), progressUnit: text(),   // 'pages' | 'episodes' | 'percent'
  startedOn: date(), finishedOn: date(), rating: smallint(), notes: text(),
  version, createdAt, updatedAt, deletedAt,
});
```
- XP: a book moving to `done` awards **+30 Intelligence**, once ever per item (ledger key `('media_finished', item_id)`). Re-reading doesn't pay again. Other kinds: no XP.
- API: standard CRUD at `/media`, plus `POST /media/:id/progress { current }`.

### 6.4 Mood (Journal)
Tables `mood_checkins`, `feelings`, `mood_checkin_feelings` as in the Journal plan; their full spec comes with Journal. Home uses `POST /mood` and `GET /mood?from&to`.

### 6.5 Focus and exercise (Imports, phase 6)
Read from `external_activities` filtered by source type. Home never calls the Pomodoro or running apps; it only reads what an import batch stored. `lastImportAt` comes from the latest successful `import_batches` row.

### 6.6 Activity feed (RPG, phase 4)
A read model, not a table: the newest `xp_transactions` with human labels (stored on the ledger row as `label` at award time, so renaming a task later doesn't rewrite history) plus a few audit events without XP (e.g. "Archived habit"). No separate storage.

---

## 7. Wish list with price insights (Money, phase 5)

The basic list (add, edit, mark bought) can ship earlier; price checking and alerts need the worker and job queue.

### 7.1 Tables
```ts
export const wishStatus = pgEnum('wish_status', ['wanted', 'bought', 'dropped']);
export const wishItems = pgTable('wish_items', {
  id, userId,
  title: text().notNull(), url: text(), store: text(),          // store = URL hostname, editable
  imageUrl: text(), category: text(), priority: taskPriority().notNull().default('normal'),
  currency: char({ length: 3 }).notNull(),                       // ISO 4217
  targetPrice: numeric({ precision: 12, scale: 2 }),
  currentPrice: numeric({ precision: 12, scale: 2 }),
  priceCheckedAt: timestamp({ withTimezone: true }),
  tracking: boolean().notNull().default(false),
  trackingFailures: smallint().notNull().default(0),
  trackingStatus: text(),                                         // 'ok' | 'no_price_found' | 'blocked' | 'disabled'
  status: wishStatus().notNull().default('wanted'),
  boughtPrice: numeric({ precision: 12, scale: 2 }), boughtAt: date(),
  notes: text(), version, createdAt, updatedAt, deletedAt,
});
export const wishPriceHistory = pgTable('wish_price_history', {
  id, itemId: uuid().notNull().references(() => wishItems.id, { onDelete: 'cascade' }),
  checkedAt: timestamp({ withTimezone: true }).notNull(), price: numeric({ precision: 12, scale: 2 }).notNull(),
  currency: char({ length: 3 }).notNull(), source: text().notNull(),   // 'auto' | 'manual'
}, t => [index().on(t.itemId, t.checkedAt)]);
export const saleEvents = pgTable('sale_events', {
  id, userId, name: text().notNull(), startsOn: date(), endsOn: date(),
  stores: text().array(),                       // hostnames; empty = any store
  recurrence: text(),                           // 'black_friday' | null (see 7.4)
  version, updatedAt, deletedAt,
});
export const wishAlerts = pgTable('wish_alerts', {
  id, itemId, rule: text().notNull(), price: numeric({ precision: 12, scale: 2 }),
  message: text().notNull(), createdAt, readAt: timestamp({ withTimezone: true }),
  notifiedAt: timestamp({ withTimezone: true }),
});
```
`lowest_seen` is computed from history rather than stored.

### 7.2 Price checker job (worker)
- Runs once a day per tracked item, spread across the day with random jitter, at most **1 request per host per minute**.
- **Security: the URL is user input fetched by the server, so it must be protected against SSRF:**
  - Only `http`/`https`, default ports.
  - Resolve DNS and reject private, loopback, link-local, CGNAT, Tailscale (100.64.0.0/10) and cloud-metadata addresses, for IPv4 and IPv6. Re-check after **every redirect** (max 3) and connect to the checked IP, so a DNS change between check and request can't slip through.
  - 10 s timeout, 2 MB response limit, no cookies, no credentials, no JavaScript execution.
- Requests use a generic user agent (`LifeOS-PriceCheck/1.0`) with no personal details. `robots.txt` is fetched and cached per host for 24 h; a disallowed path sets `trackingStatus = 'blocked'` without fetching.
- **Extraction order:**
  1. JSON-LD `<script type="application/ld+json">` with `@type` `Product` → `offers` (`Offer` or `AggregateOffer.lowPrice`) → `price` + `priceCurrency`.
  2. Meta tags `product:price:amount` / `og:price:amount` with their currency tags.
  3. Nothing found → `trackingStatus = 'no_price_found'`.
- Parse with a real HTML parser, never regex over the page; prices go through the decimal helper.
- A price in a different currency than the item's is stored in history but not compared **[PROPOSAL]** (no conversion in v1).
- HTTP 403/429/5xx or extraction failure increments `trackingFailures` with exponential backoff (1, 2, 4, 8 days). After **5** consecutive failures: `tracking = false`, `trackingStatus = 'disabled'`, and one in-app notice: "We couldn't read the price for X. You can still update it by hand."
- Manual price entry (`POST /wish/:id/price`) always works and feeds the same history and rules.
- **Honest limits:** large stores (Amazon especially) often block automated requests, and some stores' terms prohibit them. A once-a-day check of the user's own items is low impact, but it is the user's call per item. I'm not a lawyer.

### 7.3 Insight rules
Evaluated after every new price record and daily for time-based rules. Each rule has a stable id stored on the alert.

| Rule id | Fires when | Needs |
|---|---|---|
| `target_reached` | price ≤ target price | target set |
| `price_drop` | price ≤ 0.90 × median of last 30 days | ≥ 5 history points in 30 days |
| `lowest_90d` | price < every price in last 90 days | history spanning ≥ 21 days |
| `sale_started` | a sale event starts today and matches the item's store (or any store) | tracked sale events |
| `wait_for_sale` | a matching sale starts within 14 days and no other rule fired | sale events |
| `affordable_now` | Money's remaining monthly budget ≥ price, or a linked savings goal ≥ price | Money module (rule inactive until then) |

- **Throttle:** at most 1 notification per item per 3 days (all rules combined). Alerts still record in `wish_alerts`; only the push is suppressed. Highest-value rule wins when several fire together: `target_reached` > `lowest_90d` > `price_drop` > `sale_started` > `affordable_now` > `wait_for_sale`.
- **Digest:** `notification_preferences.wish_digest = true` sends one daily summary instead of individual pushes.
- Every alert message states its reason with numbers ("12% below its 30-day median of £181"). It never claims to predict future prices.

### 7.4 Sale events
- Seeded on first use as editable suggestions:
  - "Black Friday", `recurrence = 'black_friday'`: computed as the day after the fourth Thursday of November (US Thanksgiving), with `endsOn` = following Monday. Stores empty (any).
  - Name-only suggestions with no dates, for the user to fill in when announced (e.g. a games store's seasonal sales), since their dates vary each year.
- Users add their own (store anniversaries, newsletters).

### 7.5 API
| Method & path | Purpose |
|---|---|
| `GET /wish?status=` · `POST /wish` · `PATCH /wish/:id` · `DELETE /wish/:id` | CRUD |
| `POST /wish/:id/price` | Manual price `{ price, currency }` |
| `POST /wish/:id/track` · `DELETE /wish/:id/track` | Start/stop automatic checks (start does one immediate check and returns its result) |
| `GET /wish/:id/history` | Price history for a chart |
| `GET /wish/alerts?unread=true` · `POST /wish/alerts/:id/read` | Alerts |
| `*` `/sale-events` | CRUD |

---

## 8. Notifications from Home features

All go through the shared notification service: in-app always; Web Push and Android FCM per `notification_preferences`. Each carries an idempotency key so a retried job never notifies twice: wish alert `('wish', alert_id)`, tracking disabled `('wish_disabled', item_id)`.

---

## 9. Android Home

- Phone layout from `dashboard_layouts` (`phone`), limited to widgets with `android: true`.
- **Local-first:** every phone widget is `offline: true` and renders from local SQLite using `packages/shared` rules; the app does not call `/home/summary`. XP figures show as previews until the next sync.
- Actions (tick, add a glass, mood, quick note) use the same queued operations as their modules.
- "Edit phone layout" offers reorder and hide in a simple list (no drag grid on the phone; every widget is full width) **[PROPOSAL]**.

---

## 10. Web details

- Route `/` (Home). Customize mode at `/?customize=desktop|tablet|phone`; edits apply locally and save on "Save layout" (one `PUT`), Cancel discards. The inspector edits per-widget options (stored in the layout item as `options`, validated per widget by its own Zod schema in the registry).
- Drag and drop with keyboard support: focus a handle, arrow keys move by one position, announced via `aria-live`. (Assumption: use a maintained drag-and-drop library such as dnd-kit, which I believe supports keyboard sensors; verify before adopting.)
- Each widget is a `<section aria-labelledby>` with its heading, so screen-reader users can jump between widgets.
- Widget animations respect `prefers-reduced-motion`.
- The landscape is one static illustration in v1. Seasonal variants are phase 7.

---

## 11. Tests

| Level | What |
|---|---|
| Unit (`shared/home`) | Layout validation (duplicates, unknown ids kept, span clamped to min/max); span per breakpoint (desktop, tablet halving, phone full); sleep hours across midnight and DST; hexagon share; Black Friday date for several years (e.g. 2026 → 27 Nov). |
| Unit (worker) | JSON-LD extraction from saved sample pages (Product with Offer, AggregateOffer, nested @graph); meta-tag fallback; no-price page; insight rules with crafted histories, incl. throttle and priority order. |
| Security | SSRF: URLs resolving to 127.0.0.1, 10.x, 169.254.169.254, ::1, 100.64.x, a redirect from a public host to a private one, a non-http scheme — all refused without a request. |
| API integration | `/home/summary` with one loader forced to throw → others still `ok`; module off → `unavailable`; layout PUT with stale version → 409; water via Home increments the habit and XP once. |
| E2E | Customize desktop layout, reload, layout persists; phone layout independent. |

---

## 12. Build order

1. Registry, default layouts, `dashboard_layouts`, layout API (phase 2).
2. `/home/summary` with Phase 2 widgets: welcome, priorities, habits, water, upcoming, countdowns, mood, quick note.
3. Web Home + customize mode; Android phone Home.
4. Phase 4 adds character, quests, activity. Phase 5 adds sleep, media, budget, wish list (basic list first, then price checker and alerts, SSRF tests before the checker is turned on). Phase 6 adds focus and exercise. Phase 7 adds My Room and seasonal landscapes.
