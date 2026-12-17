# Changelog

## 2.3.1 — Automatic booking controls and weekly review reliability

- Replace asynchronous browser-native enable confirmation with an explicit in-panel confirmation dialog; never enable on opening the dialog alone.
- Display missing details, agreement, weekly entries, notification and keyboard permissions inline, and retain the saved ON/OFF state during background updates. Report scheduler sync errors separately; Refresh timetable retries synchronization.
- Register weekly controls before loading saved data so recoverable load failures can be addressed using the controls.
- Include armed occurrences in weekly status and reminder filtering. Keep active rows locked; expose deliberate Reset for orphaned rows only after a user verifies HKU.
- Validate that a reviewed weekly occurrence still matches the saved entry; keep confirmation errors visible instead of silently closing the review dialog.
- Preserve all existing reservation engine files, permissions, precision timing and retry behavior. No new permissions or storage migration.
- Validation: 73 Node tests, 18 focused saved-state UI checks, 14 manual/weekly checks, and the existing automatic opt-in/out + manual dispatch UI scenario passed. No live HKU booking performed.

## 2.3.0 — Input reliability, explicit portal responses, conditional retry

- Keep the personal v2.2.0 precision scheduler, 60-second form opening, editable offset/CAPTCHA settings, weekly scheduling and saved preferences.
- Use a local timer worker for ordinary preparation waits; 50–110 ms initial character pauses and 25–60 ms recovery/retry pauses, plus browser overhead. Log measured input duration and timer delays.
- Temporarily protect the dedicated HKU tab from accidental mouse actions during native input; verify all edited fields and recover once from a focus/value/validation interruption before CAPTCHA.
- Capture actual fresh HKU messages, dialogs and observed POST responses; keep both attempt messages and update the companion panel. Observe but never automatically accept native confirmation dialogs.
- Persist an arm intent before Create. Retry the exact same slot once only on a definite retryable rejection and an acknowledged first click, using a fresh form and fresh CAPTCHA. No retries on ambiguity, conflicts, quota/policy restrictions or crashes.
- Retain original booking settings and permissions. No changes to the friend evaluation build.

## 2.2.0 - Pre-armed, measured Create click

- Removes the last-moment service-worker acknowledgement from the Create click path.
- Schedules one validated click in the active HKU reservation tab using a monotonic clock and a bounded final precision phase.
- Adds local click-event timestamp, target/error, timer wakeup samples, and a dedicated timing report in the booking window.
- Brings the separate booking window to the foreground for about five seconds before the click, reducing background timer throttling.
- Keeps one-attempt locking before arming, manual CAPTCHA requirements, weekly auto-booking and result notifications. Never retries an uncertain click.
- Focused tests use simulated Chromium pages; no real HKU submission or precision guarantee.

## 2.1.1 - Independent booking windows and optional automatic weekly bookings

- **New dedicated runner window:** manual Review/Confirm immediately opens a separate Edge window that owns login verification, fresh typing, CAPTCHA, the timed Create attempt and the result. Closing the original companion does not cancel the runner.
- **New opt-in Automatic weekly booking toggle:** OFF by default. Requires Remember, saved UID/phone, agreement consent, notifications, a weekly row, and an explicit warning/authorization.
- **30-minute login precheck:** verifies an HKUFBS dashboard via the existing Edge session. Alerts and opens/focuses SSO if login is needed.
- **Background scheduled automatic run:** launches a separate runner 90 seconds before the release, then opens the HKUFBS form 60 seconds before release.
- **Final result notification:** notified for success, rejection, pending approval, unknown result and interrupted automatic attempts. Always confirm the actual result in HKU.
- **Crash/duplicate protection:** global run lock, an attempt marker before Create, persisted per-date weekly history, no automatic retry on unclear responses, single Create request.
- **Manual and weekly modes preserved:** same date/release calculation, one-hour restriction, fresh native randomized typing, manual CAPTCHA and calculated Create offset. The standalone companion remains usable for one-off reservations.
- **Safety:** Clear saved details also disables automatic weekly booking. A missed automatic launch is marked for attention rather than submitted hours later.

### Limits

Real HKU SSO, the live booking form, OS notifications, and actual Edge installation still require local testing. Browser sleep and throttling can interrupt scheduled tasks; a separate background window cannot guarantee millisecond precision.

## 1.2.x

Previous releases introduced the weekly planner, six-day release calculation, one-hour restrictions, typing-before-CAPTCHA, 60-second form opening, saved agreement, and manual booking review controls.
