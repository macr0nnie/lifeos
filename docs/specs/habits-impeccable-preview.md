# Habits — Impeccable preview direction

A local-only, isolated comparison branch from canonical `663817a`. User approval of the actual before/after is required before applying the direction more widely. All records and charts displayed in the preview use a shared fictional fixture, not private data. The existing Catppuccin roles, Geist typography, site shell, API, undo, XP, milestones and habit scheduling logic are preserved.

## Impeccable critique and refinement

Official Impeccable upstream commit `627cccb` (skill 4.13.22) was inspected; its Operate-mode, layout, critique and craft-floor guidance informed the changes. The official context and detector ran locally with telemetry and update checks disabled. No skill global install, hook edits or external sharing were performed.

- Prior screen: large colored tiles use the same mechanism for different jobs, leave empty cells in the last row, and make 24–28px controls secondary to visual fills. The month grid occupies only part of a wide screen, and mobile users scroll across tiny historical date cells.
- New direction: a journal-like **Today’s rhythm** layout leads with completion and add input. Check-ins are a calm unboxed list, amount trackers use real current/target values and proportional meters, and step routines show each actionable group. Icons are decorative Lucide symbols chosen from explicit familiar title words or stored type, units, schedule, and attribute. Labels remain the source of meaning; icon choice never changes tracking behavior.
- Real action ergonomics: 44px phone check/counter/checklist buttons; mouse and deliberate touch hold preserve repeated counts, but touch swipe/scroll does not inadvertently log an amount. Habit titles are explicit keyboard-accessible detail actions. Weekly session markers derive from actual count; no fabricated data.
- History: desktop starts with a full-width month. Mobile starts with the most recent seven dates, with the complete month one tap away. Existing month/weekly score remains visible beside names in recent mode. Each date uses its true calendar month in its label; the same seven-day editing and locked-history rules apply in both views. Weekly recap, rest days, archive and settings are retained.

## Verification

Actual Chromium captures at 1440×900 and 390×844 in Latte and Mocha used identical synthetic data and date context. Four captures had no document overflow and no page errors. Browser interaction QA verified check/undo, amount +/- and touch target size, scrolling on a counter without logging, step toggles, the recent/full month view and history correction/lock, rest-day toggle, keyboard detail opening, archive restore and quick add with a mock API. The official layout baseline detector and final changed-source detector both returned no findings. Canonical shared libraries rebuilt, web TypeScript and relevant ESLint checked. Added a DB-backed Playwright regression but did not run the full DB-backed suite or real device/real account. Nothing is deployed, merged, or pushed.
