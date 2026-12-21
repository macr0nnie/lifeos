# LifeOS — Hearth Design System: Implementation Spec (v1)

Status: confirmed 2026-12-17. Replaces the original oat-milk palette and rounded-card style.
Canvas: "LifeOS Home mockup" → pages "Hearth · Home" and "Hearth · design system".
Tokens: `hearth-tokens.json` (generated; all four flavors pass WCAG AA by script).

## 1. Flavors and roles

| Flavor | Mode | Default accent |
|---|---|---|
| Dawn | light, warm | moss |
| Fern | light, cool | lake |
| Dusk | dark, plum-slate | heather |
| Ember | dark, warm | clay |

- **Neutrals (12):** `crust` (sidebar), `mantle` (app background), `base` (panels), `s0` (hover/insets), `s1` (hairlines), `s2` (strong borders), `o0` (disabled), `o1` (control borders), `o2` (placeholders), `sub0` (secondary text), `sub1` (labels), `text`.
- **Accents (10):** rosehip, blossom, heather, lavender, lake, rain, sage, moss, honey, clay.
- **Semantic (fixed in every flavor):** `ok`=moss, `warn`=honey, `bad`=rosehip, `info`=lake, each with `Soft` (tinted background) and `Ink` (readable text on Soft).
- **Attributes (fixed):** Intelligence=lake, Creativity=heather, Discipline=clay, Vitality=moss, Financial Wisdom=honey, Exploration=rain.
- **Action colour:** `acc` = the user's chosen accent (any of the 10), with `onAcc` and `accSoft`. Changing it never changes status or attribute colours.

## 2. Package `packages/tokens`

- Source of truth: `flavors.ts` (the hex values from `hearth-tokens.json`) plus `derive.ts` (Soft/Ink/onAcc mixing, same maths as the generator).
- Build outputs:
  - `hearth.css`: one block per flavor, `:root[data-flavor="dawn"] { --crust: …; … }`, plus `[data-accent="moss"] { --acc: var(--moss); … }`.
  - `tokens.ts`: typed object for React Native and charts.
- **Contrast test in CI:** for every flavor and accent, `text/sub1/sub0` on `base/mantle/s0` ≥ 4.5, `onAcc` on every accent ≥ 4.5, `*Ink` on `*Soft` ≥ 4.5, accents on `base` ≥ 3 (graphics). A failing value fails the build.
- Web: Tailwind (if used) maps colours to CSS variables only (`bg-base`, `text-sub0`, `border-s1`), never raw hex, so flavor switching is one attribute change.
- Android: `useHearth()` hook returns the active flavor's `tokens.ts` object; components read from it.

## 3. Flavor schedule ("Follow time of day", the default)

`user_preferences.appearance` (JSON, validated by Zod):
```ts
{
  mode: 'schedule' | 'pinned',          // default 'schedule'
  pinned: 'dawn' | 'fern' | 'dusk' | 'ember',
  schedule: { source: 'fixed' | 'sun', dawn: '07:00', dusk: '18:00', ember: '22:00', lightFlavor: 'dawn' | 'fern' },
  accent: 'moss' | …,                   // default: the flavor's default accent
  density: 'compact' | 'cozy' | 'roomy',
  typeface: 'fraunces-inter' | 'newsreader-inter' | 'inter',
  nav: 'sidebar' | 'rail' | 'top',
  landscape: 'full' | 'slim' | 'off',
  rewards: 'celebrate' | 'quiet' | 'off'
}
```

Rules (pure function in `packages/shared`, unit-tested):
- `flavorAt(localTime, prefs, sunTimes?)`:
  - `[dawn, dusk)` → `lightFlavor` (Dawn by default)
  - `[dusk, ember)` → Dusk
  - `[ember, dawn)` → Ember (wraps past midnight)
- `source: 'sun'`: dawn = sunrise, dusk = sunset − 60 min, ember stays the fixed time. Sun times are computed **on the device** from approximate latitude/longitude with a standard solar-position formula; no network service. Location is opt-in and stored rounded to 1 decimal place (~11 km). Polar day/night falls back to fixed times.
- Re-evaluated every minute and on app focus. A change fades over 400 ms (instant under reduced motion) and is **deferred while a text field is focused**, so the screen never changes mid-typing.
- `mode: 'pinned'` ignores the schedule.
- Server stores preferences; each device computes the flavor with its own clock and timezone. Web reads it before first paint (inline script sets `data-flavor`) to avoid a light flash at night.

Tests: boundaries at exactly 07:00 / 18:00 / 22:00; wrap at midnight; custom times where ember < dusk is rejected by validation; sun source at a mid-latitude in summer and winter; polar fallback; DST change day.

## 4. Foundations

- **Type:** Fraunces 500 for the hero (44/46), titles (26/30) and one key metric per panel (34). Inter for UI (13.5/20 body, 11 uppercase +0.1em labels). JetBrains Mono, tabular, for every number, time, amount and XP.
- **Spacing:** 4 px base: 4, 8, 12, 16, 20, 24, 32, 40. Density scales row heights (compact 30 / cozy 36 / roomy 44 px) and panel padding, not type.
- **Radius:** 0 panels, 3 chips and kbd, 4 controls, 6 popovers, full for toggles and avatars.
- **Elevation:** content is flat on 1 px hairlines. Only menus, toasts and dialogs get a shadow (`0 8px 24px` at 10% light, 45% dark).
- **Motion:** 120 ms ease-out for hover and toggles, 200 ms for panels, 400 ms flavor fade. All off under `prefers-reduced-motion`.
- **Icons:** Lucide outline, 16 px (14 px in panel headers), 1.8 stroke.

## 5. Panel (widget) anatomy

1. Icon tile in its meaning colour (status or attribute).
2. Uppercase label.
3. The question the panel answers, with a live number ("4 left today").
4. One link to the owning room.
5. Body: one key metric in Fraunces, then detail.
6. Footer naming the data source when it isn't typed in LifeOS ("imported 14:20 from Pomodoro export", "progress entered by you").

## 6. Components (v1 set)

Button (primary, secondary, ghost, danger, icon; with optional kbd hint) · Text input, search with ⌘K, select, textarea (default, focus ring `accSoft` 3 px, error) · Checkbox (task, square) · Habit check (round) · Toggle · Segmented control · Chips (status, attribute, priority, tag) · Progress bar · Panel and panel header · List row · Toast with undo · Menu with shortcuts · Tooltip · Empty state · Kbd.

Each component lives in `packages/ui` (web) with a matching `packages/ui-native` (Android), both reading only tokens.
