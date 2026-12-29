# Downtime collection — preview refinement

This isolated design preview starts from the reviewed collection commit `2c1dc07`; no production or shared theme files are changed. User approval of the actual before/after is the next decision. The existing Catppuccin roles, Geist typography, app navigation, local media API, and external catalog/integration behavior remain in place. Original fictional sample covers and records are only part of the comparison fixture, not application assets or user data.

## Design diagnosis and response

Impeccable upstream `627cccb` (skill 4.13.22) informed the Operate-mode refinement: `SKILL.md`, critique, layout, craft-floor and mode-operate guidance. The official context command ran in an isolated temporary home with telemetry/update checks disabled. This narrow preview preserves the incumbent color identity and functionality, not a new project-wide visual world.

- Reading order: the former eyebrow, detached metrics, boxed catalog search and stacked filters preceded the collection. The new hierarchy starts with the title, small collection inventory and compact catalog tools.
- Grouping: remove large repeated rounded shelf containers, give the shelf index its own desktop column, and let physical book spines/pages, wide disc sleeves and narrow game cases make each collection distinct. Actual catalog imagery or named fallback jackets remain supported.
- Density: replace the default repeated management forms with status/rating summaries and direct progress controls for active titles. Native in-place **Manage** expands all original list actions, 1–10 rating stars (same click again clears), cover editing, book-page editing and delete. No additional dialog or panel.
- Responsive structure: on a phone, the same shelf rows become vertical cover-and-copy entries; management, amount and star buttons are sized for touch. All search/filter controls remain present; no need to look for a hidden navigation section.
- The official layout detector did not flag the baseline. The final changed-source detector reports one intentional exception: `dt-stand::after` is the horizontal, unrounded physical shelf edge, not an ornamental side-tab on a card. Its material reads as a shelf in the rendered app. No other findings.

## Evidence and limitations

Chromium captured the actual route at 1440×900 and 390×844 in both Latte and Mocha, before and after, using identical synthetic API responses. The comparisons include full page and desktop/mobile Manage-open evidence. No document horizontal overflow or page errors in the four final captures. Interaction checks covered keyboard-opening Manage, mobile control sizing, page/episode progress, 1–10 stars with clear, status changes, cover-editor access, kind/status filters, manual add/search-empty fallback and delete. Existing DB-backed Playwright cases are updated for opening Manage; the production DB and live providers were not used. No full DB-backed test suite or physical-device check was performed.

The preview does not replace the wider LifeOS theme or redesign other pages. No deploy/push/merge, account sign-in, import or real data changed.
