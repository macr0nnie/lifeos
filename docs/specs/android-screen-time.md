# Android screen time
Separate opt-in from Health Connect. The Android Usage Access settings grant PACKAGE_USAGE_STATS; LifeOS does not use Accessibility, notification, SMS, screenshot, location or browsing-history permissions. Only daily per-package foreground seconds and optional app label/category travel to the existing private HTTPS server. Pause on the phone stops subsequent collection/transfer and clears buffered data; revoke in Android settings additionally disables OS access. Already-synced history can be deleted in LifeOS Health; manual totals stay.

The native bridge uses UsageStatsManager.queryEvents, closes time on foreground/background, screen off, lock and shutdown events, and counts at most one package at a time. It warms up from the previous day for midnight boundaries. Missing event history is omitted rather than zero-filled; Android retains events for a limited period, split-screen and dropped events can affect the estimate, and app labels/categories can be unavailable because of package visibility. Hourly patterns are intentionally not collected or uploaded. This is not a precise reproduction of Digital Wellbeing.

The app buffers a daily aggregate in its private SQLite before attempting upload, retries on foreground/reconnect and during background sync when that is on (`android-background-sync.md`), and updates when permission is still granted. Only the latest server observation replaces the prior day; replays never add minutes. Existing typed screen-time total wins over phone data; the detailed breakdown remains independently available.

Android docs: https://developer.android.com/reference/android/app/usage/UsageStatsManager and https://developer.android.com/reference/android/app/usage/UsageEvents.Event.

## Verification checklist
- Expo prebuild from clean checkout should register ScreenTimePackage and manifest Usage Access permission, retain package com.macr0nnie.lifeos and existing signing setup; generate Android only locally.
- Use a disposable account and phone. Decline permission, confirm no uploads. Grant permission explicitly, use several apps, compare approximate totals with device settings. Verify per-app counts, 7-day plot, unknown days, category fallback.
- Disconnect Wi-Fi/Tailscale after allowing usage. Reopen Health and confirm pending state; reconnect and verify the web shows one day per date, retries do not add duplicates, and a typed total remains authoritative. Pause, revoke Android permission, and confirm subsequent usage is not uploaded. Delete synced history after pause.
- No real device data or actual production deployment is used by this branch's tests.
## Upgrade from the native preview
The canonical screen-usage migration is 0032, after account settings and Boards. Preview installations already applied an earlier screen-usage migration; the new migration keeps the existing table and rows and adds its foreign key only when missing. A fresh database creates the table normally. Rehearse both paths in an isolated database before deployment.
