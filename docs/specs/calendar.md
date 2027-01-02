# Calendar (Milestone 5)

From the "Calendar" artboard. Built 22 Dec 2026.

- **Events** (`calendar_events`): your own events (timed or all-day, multi-day all-day with a last day), editable, with "Count down to it on Home".
  Times are local wall time ("HH:MM"), like task due times.
- **`.ics` import:** parsed in the browser (`parseIcs` in `packages/shared`), so UTC times become your local clock; stored as read-only copies
  tagged with the file name. Preview the readable and skipped events before adding them. Importing the same file again replaces its events only after confirmation; an empty replacement is refused and a file can be removed as a whole. Repeating events (RRULE)
  are skipped and counted; TZID times are read as local wall time (`shortcut:` comment in the parser). No Google or phone calendar sync.
- **Task blocks are tasks with a time:** dropping a task on the week sets its due date and time; its estimate is the length (30 min without one).
  Unplan (or Delete) clears the time; Done completes the task (XP as in Tasks). "Find a time" is the keyboard way to plan one.
- **Tasks with only a date** show on their day in every view (all-day row in Week), with a checkbox. Drag one onto an hour to plan it or onto another day;
  drag a block to the all-day row to take its time off. Week shows 5 per day, then "+N more". They hide with "Tasks" under Calendars.
- Blocks snap to the first free 15-minute slot after events (plus a 15-minute buffer when on; the setting is kept in the browser) and other blocks,
  within 08:00–22:00 (`placeBlock`).
- **Slipped blocks:** open blocks today that ended before now get a banner: "Find new times" moves them to the next free slot today, else
  tomorrow from 09:00; "Back to list" unplans them.
- **Quick event:** clicking or dragging on empty time in Week opens a small popup beside it: a name and Enter saves. Picking another time moves it and keeps the text;
  More options opens the full form with it. With the full form already open, picking a time moves that form instead.
- **Typed times** (`parseEvent`): a new event reads its day and time from the name, on Home's timeline, in the popup and in the full form: "Dentist fri 3pm",
  "Lunch 12-1:30pm", "Gym tomorrow at 18:00 for 90 min", "Birthday sat all day". Days count from today, as for tasks. Renaming an event never reads times.
- Views: Week (hour grid, all-day row, free time per day), Month (click a day to open its week), Agenda (next 14 days). Calendars can be hidden.
- Home: **Upcoming** (events and blocks in the next 24 hours) and **Countdowns**. Reset's week at a glance counts events too.
- API: `GET /calendar/events?from&to`, `POST/PATCH/DELETE /calendar/events`, `POST /calendar/import { file, events }`, `GET /calendar/files`, `DELETE /calendar/files/:file`.
