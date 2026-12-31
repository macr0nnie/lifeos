# Private Android updates

The website and Android companion use the same LifeOS repository. Android releases are compiled and signed with the existing owner's Android signing identity. Increment Expo android.versionCode and versionName for each release. The v0.2.1 APK (code 3) is the final manual install needed to enable the updater; installs still require Android confirmation.

Private delivery: the release service runs in the LifeOS Compose project, binds port 53003 only to loopback, and is routed by Tailscale Serve at /android-updates. It only serves latest.json and version-numbered APKs from its read-only release directory. Do not use Funnel or expose it publicly. Never store signing keys, credentials, private data or logs in the release directory. Keep signing material on the owner PC.

To publish: verify the package ID, increased version code and same signing certificate with apksigner; calculate SHA-256 and byte count; copy the signed APK as lifeos-CODE.apk into infra/data/android-releases; write a small latest.json containing versionCode, versionName, bytes and lowercase sha256 to a temporary file, then atomically rename it after the APK is ready. The app checks when open/reconnected, and downloads automatically by default (can be paused in Settings). The app checks length, SHA-256, package identity, newer version and exact installed signer before showing the Android installer. It cannot install silently. No subscription, background service or public host is required.

Use infra/publish-android-release.ps1 with the signed APK, the private release directory, and Android SDK build-tools directory. The script refuses signature changes, package changes, version downgrades and mismatched copied bytes; it switches the manifest atomically.

## Building a release

Every pull request that touches the app builds it and opens it on an emulator (`.github/workflows/android.yml`). The run's `lifeos-android` file holds that APK, signed with a throwaway key that the updater refuses. To release it, sign it on the owner PC with the owner's key, then publish it:

```powershell
apksigner.bat sign --ks <your keystore> --out lifeos-signed.apk app-release.apk
infra/publish-android-release.ps1 -ApkPath lifeos-signed.apk -ReleaseDirectory <release directory> -BuildToolsDirectory <SDK build-tools directory>
```

To build it on the PC instead, run `pnpm --filter @lifeos/shared build` first: the app uses the shared rules for reminders.
