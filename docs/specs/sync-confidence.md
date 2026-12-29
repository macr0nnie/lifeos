# Web sync confidence

The signed-in top bar shows this browser's connection and request activity. Open the small status control to distinguish:

- Last successful check for newer server changes (`GET /changes`), not a claim that every device or integration is current.
- Last server-acknowledged write request (a successful response carrying the existing change marker), not inferred from a read-only check.
- Requests and write requests in flight, and intentional deletions still in the five-second Undo window. These are not durable queued offline changes. Individual pages still own their drafts and recovery.

The first check on a freshly loaded page establishes connection status without replacing the view. The browser checks again on focus, visibility, reconnect, and every ten seconds while visible. The **Check for changes** / **Retry server check** button only checks for newer saves; it never silently repeats a failed write or flushes an Undo-window deletion early. A check that doesn't answer in eight seconds times out so it can be retried. A new server count is noticed even during editing, but refreshing still waits for the existing draft, pending write, Undo, drag and customization guards. A sign-in failure uses the existing signed-out bar.

A failed write is shown until dismissed. A lost reply or server error can leave the final outcome uncertain; verify the original page before repeating it. A later, unrelated acknowledged request does not prove that failure recovered. Time and request counters describe the current browser visit only. This does not add a native Android queue, a new server endpoint or migration, or change the existing server counter's limitations (background syncs and multiple API processes are not counted).
