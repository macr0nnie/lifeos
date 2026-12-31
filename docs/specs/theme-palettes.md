# Additional LifeOS appearance palettes

LifeOS offers nine distinct palettes plus System mode, with Latte and Mocha as its single light and dark Catppuccin choices. The same semantic CSS token names
are available across every flavor, so existing widgets, charts, buttons and page surfaces switch
without creating a parallel design system.

| Family / variant | Mode | Base | Main action accent |
|---|---|---|---|
| Coffee & Cream | Light | #f7f0e6 | #805135 |
| Rosé Pine | Dark | #191724 | #ebbcba |
| Rosé Pine Dawn | Light | #faf4ed | #a34e52 |
| Pink Cat Boo | Dark | #202330 | #fe7c8e |
| Forest | Dark | #17271f | #afd2a2 |
| Pink Macaron | Light | #fff3f3 | #993c68 |
| Cloud | Light | #eff7fc | #285e8d |

Coffee & Cream is a LifeOS-specific warm cream, caramel and espresso palette. Rosé Pine uses
the published [Rosé Pine palette](https://rosepinetheme.com/palette/) (source:
[rose-pine/palette](https://github.com/rose-pine/palette)); its original rose, love, gold,
pine, foam and iris aliases are available too. Pink Cat Boo is adapted from Fiona Fan's
[Pink Cat Boo](https://github.com/ftsamoyed/PinkCatBoo) VS Code theme, especially its editor
background/foreground, rose accent, lavender, gold and sky hues. Secondary surface and
semantic shades are adapted for app contrast, rather than copying editor-specific assignments.
Original Catppuccin and Pink Cat Boo colors and System defaults (Latte/Mocha) remain unchanged. Stored Frappé and Macchiato preferences resolve to Mocha; Rosé Pine Moon resolves to original Rosé Pine, including the pre-paint script. Legacy palette IDs remain valid for compatibility. Forest uses deep moss surfaces, sage and earthy chart accents; Pink Macaron uses blush and cream surfaces with dark berry text and accents; Cloud uses clear sky-blue surfaces and deep slate/navy text. The new palettes use an overlay shade for form/control borders with at least 3:1 contrast against the primary panes.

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
