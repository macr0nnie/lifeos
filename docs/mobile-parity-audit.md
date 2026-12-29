# Mobile web parity and quick logging audit

Audited against canonical `milestone-0-foundations` at `663817a`. This is the installable mobile website, not the unmerged native Android app. Screenshots and interaction checks used disposable synthetic data in Chromium with touch emulation; no private account or device was opened.

## Verified improvements

| Daily Habit control | 320px before | 320px after | 390px before | 390px after | Desktop |
|---|---:|---:|---:|---:|---|
| Check mark | 24px | 44px | 24px | 44px | 24px |
| Amount increment/decrement | 10px | 44px | 28px | 44px | 28px |
| Checklist chip height | 24px | 44px | 24px | 44px | 24px |

The former two-column layout could shrink an amount control to 10px on a narrow phone. Today's tiles now use compact full-width rows at phone widths; the check, counting and substep controls remain the same actions and data. Starting a vertical swipe on an amount control no longer logs an amount. A tap logs on release, a deliberate hold still repeats, and the habit name is keyboard-focusable to open details. Desktop mouse hold and click behavior is unchanged. Browser measurement found no document horizontal overflow at 320, 390 or 1440px. Browser touch tests verified toggling a check, incrementing an amount, swiping without logging, deliberate holding, a checklist step and keyboard-opening details. Existing Tasks quick capture worked from the phone tab, using the same task workflow. Existing Today habit add and tracker/history remain available.

## Navigation and parity

Desktop sidebar and phone More menu exposed the same 14 routes: Home, Tasks, Habits, Calendar, Reset, Projects, Content, Notes, Learning, Money, Health, Meals, Downtime and Connections. Phone tabs are Home, Tasks, Habits and Meals; all other routes can be reached with one additional More action. Account/theme are available from that sidebar; the separate theme picker cleanup is not part of this patch. No navigation or workflow was duplicated.

The existing desktop/mobile web code shares the same task and habit APIs and Catppuccin theme. The mobile manifest advertises standalone installation; canonical source has no service-worker/offline-sync implementation. Do not describe the installable web app as offline-capable. The shared site has a broader native parity blocker: Android source is separate and unmerged; the native app, APK, mobile bearer auth, background/real-device sync, Health Connect/usage access, and notifications were not exercised in this audit. Keep the native branch independent until its own install, version, sync and permission acceptance cases are run on the actual device. No duplicated native UI or permissions were added here.

## Further follow-up (not changed here)

- Month habit history deliberately scrolls horizontally and has compact date cells. A clearer mobile week correction view could be considered independently; do not remove existing monthly history or locked-date rules.
- Validate the real-device browser keyboard/viewport and installed web app, plus native and web sharing of actual API data only with explicit owner-device access.
- Inspect calendar drag/time entry, Home widgets, and remaining More routes using purpose-specific fixtures before claiming full responsive parity. Those workflows were not exercised by this narrow daily logging audit.
- Maintain the existing style system: existing card borders, color roles, Geist typography, no global page width, no navigation redesign; this change only affects the Habits daily tile internals at phone/coarse-pointer sizes.
