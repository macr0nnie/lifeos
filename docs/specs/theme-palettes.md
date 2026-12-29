# Additional LifeOS appearance palettes

LifeOS retains its four Catppuccin flavors and System mode. The same semantic CSS token names
are available in all nine flavors, so existing widgets, charts, buttons and page surfaces switch
without creating a parallel design system.

| Family / variant | Mode | Base | Main action accent |
|---|---|---|---|
| Coffee & Cream | Light | #f7f0e6 | #805135 |
| Rosé Pine | Dark | #191724 | #ebbcba |
| Rosé Pine Moon | Dark | #232136 | #ea9a97 |
| Rosé Pine Dawn | Light | #faf4ed | #a34e52 |
| Pink Cat Boo | Dark | #202330 | #fe7c8e |

Coffee & Cream is a LifeOS-specific warm cream, caramel and espresso palette. Rosé Pine uses
the published [Rosé Pine palette](https://rosepinetheme.com/palette/) (source:
[rose-pine/palette](https://github.com/rose-pine/palette)); its original rose, love, gold,
pine, foam and iris aliases are available too. Pink Cat Boo is adapted from Fiona Fan's
[Pink Cat Boo](https://github.com/ftsamoyed/PinkCatBoo) VS Code theme, especially its editor
background/foreground, rose accent, lavender, gold and sky hues. Secondary surface and
semantic shades are adapted for app contrast, rather than copying editor-specific assignments.
Original Catppuccin values and System defaults (Latte/Mocha) remain unchanged.

New flavors map the existing Catppuccin-shaped variables to their own colors; do not add
page-specific palette overrides or hard-code hex values into components. Standard shared role
variables include `--acc`, `--muted`, `--on-acc`, status and link colors, focus, selection,
and a panel background for Money. All new variants test WCAG AA contrast for text and
interactive roles on common panes. Family, label and light/dark behavior are defined alongside
tokens and used by the grouped theme chooser. A selected appearance persists on the browser;
the OS mode and existing stored preferences continue to work. Browser chrome and native
scrollbars/signals follow the selected mode.

This is the web/PWA token extension, not a new native Android APK. Native theme parity requires
the canonical mobile source to be integrated through the existing Android review path.
