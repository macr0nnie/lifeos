# LifeOS mobile preview 0.1

This Expo preview tracks daily checkboxes in a separate SQLite database on the phone. Use sample entries. They do not sign in, sync, earn XP or update the website. Uninstalling can erase the preview history.

## Android

Open [Android preview builds](https://github.com/macr0nnie/lifeos/actions/workflows/android-preview.yml), select a successful run and download the LifeOS-preview artifact while signed into GitHub. Extract the ZIP and install the APK on a 64-bit Android phone. This is a debug-signed test build. A later build with a different signing key may require uninstalling the preview.

## Development

From the repository root with Node 22.18+ and the pinned pnpm version, run:

    pnpm install --frozen-lockfile
    pnpm --filter @lifeos/mobile typecheck
    node --test tests/mobile/store.test.mjs
    pnpm --filter @lifeos/mobile android

The last command requires the Android SDK and a device or emulator. On a Mac with Xcode, use the ios script instead. For a bundle-only check use:

    pnpm --filter @lifeos/mobile exec expo export --platform android --platform ios

## Device checks

Add a habit, check it off, close the app, then reopen offline. Confirm it stays checked. Select yesterday and confirm the new habit is absent. Return to today and undo the check. Verify the keyboard and safe areas on small screens.

## Before wider testing

Verify native builds and the device checks on each platform. For TestFlight, confirm the bundle ID, Apple signing team, provisioning and App Store Connect record. Web integration still needs mobile authentication, a sync API and offline conflict handling. Health data, usage access and reminders are outside this preview.
