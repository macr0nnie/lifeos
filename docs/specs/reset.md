# Reset (Milestone 4)

The weekly look-back and plan, from the "Reset" artboard. Built 22 Dec 2026.

## Weeks
- The planned week starts on the Monday after today, counting tomorrow (`resetWeeks`). On Sunday that is next week; mid-week ("catching up") it is this week. The look-back is the 7 days before it.
- Home's **This week** widget shows the priorities of the week containing today, so priorities set on Sunday appear from Monday.

## Steps
1. **Look back:** tasks due in the look-back week, done vs planned. Each open one: **Let go** (deletes the task) or **Pick a day** (one of the next 5 days, undoable). Habit grid per day with a score (weekly habits: done / times per week).
   Money and body show what was spent, and the average sleep, steps and energy. Projects list how many tasks each one finished that week.
   **Against the week before** sets tasks, habits, study days, workouts and spending next to the week before, and the average sleep, steps and screen time when both weeks have them.
2. **Clear your head:** the brain dump sends one inbox item per line (it is not stored itself). Inbox items come from the global **Catch a thought** box (⌘J / Ctrl+J, top bar on every page). Each item becomes a Task (quick-add rules apply) or is let go. Chores are routines due by the end of the planned week, ticked through the Routines endpoint.
3. **Plan:** up to 3 priorities and "Finish the reset". Week at a glance counts open tasks per day (Calendar events join with Calendar).

## Data and API
- `inbox_items (id, user_id, text, created_at)`; writes recorded in `sync_changes`.
- `weekly_resets (user_id, week_start, priorities jsonb, finished_at)`, keyed by the week's Monday.
- `GET/POST /inbox`, `DELETE /inbox/:id`, `GET/PUT /resets/:monday` (`{ priorities ≤ 3, finished }`).
