# Appearance settings

Settings (`/settings`) contains an Appearance panel, with links to Account and Connections.

- Fonts: Geist Sans, Nunito Sans, DM Sans, Manrope, Plus Jakarta Sans and Lexend.
- Text sizes: original 13.5 px, 14 px and 16 px. CSS text sizes scale together; controls retain their layout sizes.
- Reading spacing: compact, comfortable and spacious.
- Card corners: original page-specific shape, square, 8 px or 20 px. Circles, pills and charts retain their shapes.
- Headings: match the app font, journal (Lora), or bold.
- Home widget backgrounds: transparent by default; enable to restore the theme's card backgrounds. Content, borders, interactive controls and customization drag feedback remain visible.
- Habits page: tiles, check-in list, list and week, or cards. Saved to the account (`user_preferences.app.looks`), so it follows you to other devices; Reset appearance leaves it alone.
- Live preview and immediate application. Reset restores the original typography and corners, with transparent Home cards.

The other preferences use `lifeos-appearance` in localStorage, like the existing local theme setting. They persist across navigation and reopening and update other tabs of the same browser. They do not sync between devices or browser profiles. Corrupt preferences fall back to defaults. Storage failures show an error instead of claiming a successful save.

Fonts are bundled from the Google Fonts repository with each font's OFL license in `apps/web/public/fonts`. The app uses `next/font/local`; builds and font loading do not call Google Fonts. Font files are not preloaded. Numbers and code retain Geist Mono.

Verification: unit coverage for preference recovery and before-paint restoration; Playwright coverage in `apps/web/e2e/appearance.spec.ts` for font changes, size, headings, corner styling, background scope, persistence, navigation, reset and phone overflow.
