# Booking timing in v2.2.0

Every deadline is derived from the *same* Hong Kong release timestamp.

| Event | Scheduled time |
| --- | --- |
| Automatic login check | Release - 30 minutes |
| Automatic runner startup | Release - 90 seconds |
| Reservation form opening | Release - 60 seconds |
| CAPTCHA checkbox request | Release - selected CAPTCHA lead |
| In-page Create click | Release + selected Create offset |

The three fields are freshly typed and verified before CAPTCHA. If it requires
manual attention, submission waits for verification. No CAPTCHA challenge is
solved automatically. There is no guarantee a verified CAPTCHA will be available
before the Create target.

## What changed

v2.1.1 called the background worker at Create time, then messaged the booking
tab to click. This could add hundreds of milliseconds. In v2.2.0 the runner
records a one-shot authorization in advance and arms an independent timer in
`content.js`, using `precision.js` for monotonic time and local clock fit.

At the target, the page rechecks form/CAPTCHA validity synchronously and calls
Create directly. It records the browser click event's local timestamp and
error relative to the requested time. The final <=8 ms may use a bounded busy
wait. If the page is blocked or Chromium delays its callback, the click may
still be late. The booking window receives focus ~5 seconds before the target
to reduce background throttling, which can briefly interrupt browsing.

**Local click timing is not HKU server receipt timing.** Timer precision,
computer-clock agreement with HKU, browser rendering, and network conditions
are separate sources of uncertainty. User must confirm actual reservation in
HKU My Reservations. A lost click acknowledgement is never automatically retried.
