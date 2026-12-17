# HKU Piano Companion v2.3.1

**An unofficial Microsoft Edge extension for personal HKU music-room reservations.**

Select a one-hour room slot, or save a weekly timetable. The extension prepares the HKUFBS form in a **separate Edge window**, requests one reCAPTCHA checkbox interaction, and checks the actual portal response. An optional **Automatic weekly booking** switch runs each eligible saved weekly occurrence without another manual confirmation.

**Not affiliated with or endorsed by HKU.** The software is experimental, not a guaranteed reservation service. The latest tests used simulated HKU pages, not a live reservation.

![Automatic weekly planner preview](docs/screenshots/automatic-weekly-v211.png)

![Dedicated runner preview](docs/screenshots/runner-v220.png)

## Install or update

1. Download and extract the repository ZIP.
2. Open `edge://extensions` in Microsoft Edge, and enable **Developer mode**.
3. Choose **Load unpacked**, then select the extracted folder containing `manifest.json`.
4. Pin **HKU Piano Companion** in Edge's Extensions menu. Click it to open the companion.
5. For an update from an earlier version, **replace the files in the same installed folder**, click **Reload** in `edge://extensions`, and reopen the companion. Avoid removing the installed extension if you want to keep its existing saved preferences.

The extension uses **Chrome/Edge debugger permission** for keyboard-level entry in the specifically selected HKU tab. Approve permissions only if you trust the local source. No Python, Node.js or `auth.json` is required for ordinary use.

## First-time setup

1. Click **Portal login** and complete HKU SSO/2FA.
2. Open **Reservation**. Enter your student UID, phone number, and number of room users. Leave **Remember** checked so your saved weekly schedule can use these details later.
3. Read the room rules, then check **I have read the agreement**. You can revoke this saved consent any time.
4. Choose a room and a whole-hour session, e.g. **14:00-15:00**. The extension only supports one full hour, on the hour.
5. Consider a safe rehearsal: tick **Test only** and confirm. It fills the form but never clicks Create. **Test only is OFF by default**, so check it deliberately for rehearsals.
6. Turn on desktop notifications in Edge and Windows/macOS, and use **Test notification** in Scheduled booking.

## One-off booking - a separate Edge window

1. Under **Reservation**, set the room, date, start/end time, and submission settings. You can import a recognized booking link from the real HKUFBS calendar, but a listed time is not a guaranteed available slot.
2. Click **Review reservation** and check the summary, then **Confirm live booking**.
3. The extension immediately opens a **dedicated Edge booking window**. After that, **you may close the original companion** without cancelling this attempt. Do not close the dedicated booking window.
4. Inside that new Edge window, the assistant validates your HKU login and opens a separate HKU tab. It clears and freshly retypes all three fields, even when they already contain your saved values.
5. If CAPTCHA requires an image or audio challenge, the booking window alerts you and brings the HKU tab forward. **Solve the challenge manually.**
6. After verification, the assistant attempts the **initial Create**, at or after the configured release + offset. It displays the captured HKUFBS response and leaves the site open for inspection. A definite retryable rejection can trigger one fresh-form retry with fresh CAPTCHA verification. Both responses are retained.

When the original browser window is in use, creating the dedicated booking window may briefly appear on the screen, but normal browsing should otherwise be unaffected. Background windows can be throttled, so millisecond-level submission is not guaranteed. Always keep the laptop awake.

## Weekly timetable - manual or automatic

Choose **Scheduled booking** and add a weekday, starting hour and room. You can edit or delete records at any time. The next 14 days of dated occurrences roll forward automatically.

**Release formula, using the project owner's supplied rule:**

`Release = end of the selected one-hour session - 6 calendar days`

For example, a **Monday 30 November, 14:00-15:00 HKT** session is calculated to release on **Tuesday 24 November at 15:00 HKT**. Midnight-ending sessions are correctly assigned to the next calendar day. HKU's actual rules take precedence over these calculations.

### Manual weekly mode (default)

Automatic booking is **OFF** initially. Your weekly timetable and its 30-minute reminders are planning aids. Click the dated run-time entry to open the usual Review dialog; confirm a real booking run (one conditional retry at most) or choose Test only.

### Automatic weekly booking (opt-in)

1. Save your UID, phone number, **Remember**, and agreement consent under Reservation. Add one or more weekly rows.
2. On the Scheduled booking page, turn on **Automatic weekly booking (OFF by default)** and read/accept the explicit authorization. **This authorizes the initial Create attempt and at most one retry after a definite retryable rejection for each future eligible weekly occurrence, without another confirmation.**
3. **30 minutes before release**, the background scheduler opens a private HKUFBS check window to verify your current login. If login is missing, it opens/focuses that page and requests a desktop notification so you can complete SSO/2FA.
4. **90 seconds before release**, the scheduler starts a separate Edge booking window in the background (provided Edge is running and the task has not been missed). The ordinary booking engine checks login again, opens the actual reservation form **60 seconds before release**, and completes the fields before requesting CAPTCHA.
5. After Create, the separate window shows the captured HKU response. **A desktop notification is requested** for success, rejection, pending approval, unknown result, or interruption. Click the notification to locate the booking window when available.
6. Turn Automatic weekly booking **OFF** to stop future starts. Turning it off does **not** cancel a booking already running; use Cancel in its dedicated window before Create if needed.

A normal reminder can also appear 30 minutes ahead if **Remind me** is enabled; it is separate from the login check. **Edge must be running and the computer must remain awake.** Alarms cannot wake a sleeping computer; a missed startup window is reported rather than silently triggering an uncontrolled late booking.

### When automatic retry is permitted

Only one run is allowed at a time. A dated slot is recorded durably before each Create is armed. An explicit retryable rejection permits exactly one fresh-form retry; uncertain outcomes, existing bookings, conflicts, quota or policy restrictions, and crashes are **not** automatically retried. Inspect **HKUFBS My Reservations** before selecting **Reset after checking HKU** in the timetable. This prevents duplicate bookings.

Saving a weekly row or turning on automatic mode is not proof that the room will be available. Notifications can be delayed or muted by OS settings. Interactive CAPTCHA cannot be completed unattended.

## High-precision local Create timing (retained from v2.2.0)

When CAPTCHA verification and the form are ready, the dedicated booking runner
**reserves/arms the initial attempt before the deadline**. The HKU page then owns a
one-shot timer measured against `performance.now()` (a monotonic clock). The
extension samples its relationship to wall-clock time and records the actual
Create **click event** and the difference from the requested target. It uses
normal waiting for the countdown and a bounded final ~8 ms precision phase.
No background-controller round trip is made at the moment of the click.

For a 15:00:00 HKT release with a **0.200 s** Create offset, the local *target*
is **15:00:00.200 HKT**. This is not a promise of exact wall-clock, network or
HKU-server receipt timing. The booking page verifies fields, agreement and
CAPTCHA again at firing time and will not click when validation fails.

**Tradeoff: to reduce background-tab timer throttling, the booking window comes
to the foreground for about the final five seconds before Create.** You can
browse separately beforehand, but expect that brief interruption. Keep Edge
open, the computer awake, and Windows time synchronized. An interactive CAPTCHA
still requires you to solve it yourself; a late CAPTCHA can cause a late click
or an unconfirmed outcome. The runner's **Local timing accuracy** section and
exported log help you assess actual local performance. An ambiguous result is
never automatically retried.

## Booking timing (Hong Kong time)

| Action | Relative to release |
|---|---:|
| Precheck login for automatic weekly mode | -30 minutes |
| Launch automatic booking controller | -90 seconds |
| Open the actual reservation form | -60 seconds |
| Request CAPTCHA checkbox | configured seconds *before* release |
| Send initial Create attempt | release + chosen Create offset |

All timestamps are calculated independently from the **same** release instant. Changing the Create offset must not move the form-opening or CAPTCHA targets. Bounded character delays are 50-110 ms on the initial typing pass, 25-60 ms on recovery or retry, with all fields committed and verified before CAPTCHA is requested. If loading/typing overruns, the assistant logs the delay rather than skipping characters or solving CAPTCHA itself.

## v2.3.1 — automatic booking and review controls

Click Automatic weekly booking to open an in-panel confirmation dialog. After explicit confirmation, the companion checks saved personal details, agreement, at least one valid weekly entry, keyboard permission and notifications. If a prerequisite is missing, a visible error explains the required action. The switch reflects saved authorization; scheduler errors are displayed separately and Refresh timetable requests another scheduler check. Turning OFF stops new automatic starts, not a dedicated window already running.

Armed and running occurrences remain locked against duplicate booking. An orphaned running or armed occurrence offers a deliberate Reset only after you check HKU My Reservations. Errors from a manual confirmation remain visible in its review dialog. The existing booking execution, typing, precision timer, CAPTCHA handling and conditional retry implementation have not changed.

## v2.3.0 — input recovery and actual response capture

- **Typing isolation:** The separate booking tab temporarily intercepts accidental mouse actions while it enters the three fields. The user's other tabs and windows are not locked. The helper verifies native edits, exact values, field validity and committed changes. If focus or values are disrupted, the runner restarts entry once, before asking for CAPTCHA. It does not bypass login, the form's validation, or CAPTCHA.
- **Faster bounded preparation:** The local timer worker handles ordinary waits without relying on the hidden controller document's timer queue. Initial character pauses are 50–110 ms; recovery and retry pauses are 25–60 ms. The worker cannot guarantee hard real-time wakeups. The runner logs actual total typing duration, requested versus observed waiting time, and maximum timer overshoot. The reservation form still opens 60 seconds before release.
- **Actual portal response:** The dedicated runner captures fresh booking dialogs, result nodes, native alert/confirmation text and observed same-origin POST responses. It retains the text for both attempts, when applicable, and shows the latest report in the main companion. Raw observed response bodies are expandable in the runner and are not persisted in the main panel's last-result record. A confirmation prompt is not a confirmed reservation. Complete any required user confirmation yourself.
- **One conditional retry:** The same slot is reopened in a fresh tab and all three fields are retyped with fresh CAPTCHA verification if a retryable rejection is explicit and the first click was acknowledged. A successful or pending result, conflicting evidence, a timeout, an unavailable/already-booked slot, a rate limit or quota/policy restriction never authorizes a retry. If attempt 2 fails, the two messages remain visible. The extension never sends a third Create automatically.

## Troubleshooting

| Issue | What to do |
|---|---|
| Nothing opens | Reload the unpacked extension in `edge://extensions`; check its error panel |
| Automatic mode cannot turn on | Save UID and phone with Remember, accept agreement, add a weekly record, and allow notifications |
| Login notification appears | Finish HKU SSO/2FA in the opened window; the booking runner checks login again before preparing |
| CAPTCHA prompt appears | Bring the dedicated booking window forward and complete the challenge in the HKU tab |
| Create was not sent | Inspect the dedicated window's log: disabled Create, changed fields, expired login, incomplete CAPTCHA, and closed tab all stop submission |
| Result is unknown | Do **not** immediately retry. Verify the original HKU page and My Reservations |
| Automatic job was missed | Keep Edge running/awake in advance of the 30-minute check; inspect the weekly status and Reset only after checking HKU |
| Need a rehearsal | Select a new one-off slot and tick Test only before confirming; it will never click Create |

## Privacy, authorization and limitations

- Uses your existing Edge HKU login. The extension does **not** collect SSO passwords, export cookies, call a third-party server, or solve challenge puzzles.
- UID/phone, agreement consent, scheduled weekly preferences and attempt history are saved **locally in your Edge extension profile**. Automatic runs require those saved details. Clear saved details also turns automatic weekly booking OFF.
- Debugger is a powerful browser permission. Here it is used narrowly for native keyboard events on the selected HKUFBS tab. It detaches after typing; inspect `typing.js` and `auto-backend.js` if you audit permissions.
- Browser alarms, background timers, CAPTCHA, login state, operating-system sleep and network latency may delay or interrupt an attempt. Exact millisecond timing and booking success **cannot be guaranteed**.
- Only use this tool for authorized, normal-frequency bookings compliant with HKU's service rules.
- This project is not certified against the current HKU site; selectors, booking policies, and SSO behavior can change without notice.

## Source files

`app.html` / `app.js` / `planner.js`: companion interface and weekly controls. `background.js` / `auto-backend.js`: alarms, background scheduling, session checks, notifications, run locking. `auto.js` / `schedule.js` / `shared.js`: pure scheduling and validation. `runner.html` / `runner.js`: dedicated independent booking window. `typing.js` / `precision.js` / `content.js` / `captcha-frame.js` / `response-bridge.js`: native form typing, manual CAPTCHA assistance and actual HKU result observation.

Developers can run `node --test tests/*.cjs` and the focused simulated Chromium checks in `tests/README.md`. None send requests to HKU.

**Unofficial and experimental. Not affiliated with the University of Hong Kong.**
