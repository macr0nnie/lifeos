# Android background sync

A switch in the app's Health tab, off until the owner turns it on. It sends the last seven days of health totals and screen time about once an hour without opening the app. Turning it off removes the scheduled job; the app then syncs only while open, as before. Tasks and habits still sync only while the app is open.

- `src/backgroundSync.ts` defines the job with `expo-background-task` (Android WorkManager). `index.ts` loads it before the screens, because Android can start the app without them.
- It adds no new permission to share: health needs "Allow Health Connect access", screen time needs "Allow screen-time import", and pausing either one stops it here too. Both are checked again before each upload. Values typed in LifeOS still win on the server.
- Reading Health Connect in the background needs its own permission (`READ_HEALTH_DATA_IN_BACKGROUND`), asked for when the switch is turned on. If it is refused, or the phone does not support it, the card says so and only screen time is sent.
- If Android restricts background use for LifeOS (app settings, Battery), the job cannot run. The card says so and links to the settings.
- The card shows when the last background sync ran and what it sent. A failed one is tried again at the next run.

Android decides the exact time, waits for a network and delays jobs to save battery. Force-stopping the app stops the job until the app is opened. Some phone makers stop background work earlier. The server and Tailscale on the phone must be on.

## Check on a real phone

1. Turn the switch on, allow background reading in Health Connect, and leave the app.
2. After an hour or more, open the app: the card shows the last background sync. To avoid the wait: `adb shell dumpsys jobscheduler | grep com.macr0nnie.lifeos` for the job number, then `adb shell cmd jobscheduler run -f com.macr0nnie.lifeos JOB_NUMBER`.
3. Set Battery to Restricted: the card shows the warning. Set it back.
4. Turn the switch off: the job is gone from `dumpsys jobscheduler`.
