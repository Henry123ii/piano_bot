# Validation report — v2.3.0 (10 December 2026)

**Status:** Development build tested against simulated HKU forms and mocked extension APIs. No live HKU booking, authentication, or real Google CAPTCHA challenge was performed.

## Executed checks

- All shipped JavaScript files passed `node --check`.
- **72/72 Node unit/background tests passed.** They cover the existing release-time, weekly scheduling, notification, permission, typing, precision-clock and duplicate safeguards, plus the new delay ranges, response/retry policy, durable arm ledger and single-retry budget.
- **8 focused simulated browser scenarios passed:**
  1. Scheduled booking, 0.200-second offset: fresh typing completed before CAPTCHA; one Create; observed local click error +2.3 ms in this test.
  2. Explicit retryable rejection, then success: two fresh forms, two Create clicks, exact first and second messages retained.
  3. Both attempts rejected: two fresh forms, two Create clicks, both messages retained; no third attempt.
  4. Accidental pointer action and forced focus interruption: mouse shielding prevented the pointer-induced focus change; simulated remaining focus drift caused one full re-entry, followed by one Create.
  5. Ambiguous confirmation prompt: exact message retained; one Create, no retry.
  6. Mocked fetch POST response: observed exact response text and expandable raw response; one Create.
  7. Manual/weekly interface: automatic mode defaults OFF on a fresh installation; consent/weekly Save and independent manual-run dispatch passed.
  8. Cancellation: pre-armed timer disarmed; zero Create clicks.

In the initial mock scenarios, ordinary typing was approximately 2.6–3.1 seconds after the input sequence began; second-attempt typing was approximately 1.9–2.1 seconds. These are fixture measurements, not HKU or Edge performance guarantees. The timed scenario exercised real Chromium-generated native typing events and a local in-page precision timer; extension APIs were mocked. The local timer worker source was used in the test fixture via a Blob URL; the extension loads it as a packaged local resource.

## Reproduce

```sh
node --test tests/*.cjs
HKU_RUNNER_TIMED=1 python tests/test_v230_runner.py
HKU_230_CASE=retry python tests/test_v230_runner.py
HKU_230_CASE=retry-fail python tests/test_v230_runner.py
HKU_230_CASE=interference python tests/test_v230_runner.py
HKU_230_CASE=unknown python tests/test_v230_runner.py
HKU_230_CASE=network python tests/test_v230_runner.py
python tests/test_v211_ui.py
HKU_RUNNER_CANCEL=1 python tests/test_v230_runner.py
```

## Limitations and recommended local check

- Physical keyboard input and native programmatic keyboard input are not universally distinguishable. The pointer shield is scoped to the booking tab only; input verification and one recovery handle remaining interference. It is not an OS-level keyboard lock.
- The exact live response markup, HTTP endpoint, native confirmation dialogs and authentication behavior may differ from the mock fixtures. An ambiguous response is displayed but never authorizes another request. Native CAPTCHA/confirmation prompts still require user action.
- Computer clock, network, page load, Edge background throttling and OS scheduling still affect timing. There is no guaranteed millisecond arrival at HKU's server.
- Use Test only for the first rehearsal after updating. Confirm that the log shows `fresh typing completed` before the CAPTCHA request. Then, if you intentionally make a normal live booking, read the HKU response and verify My Reservations.
- No new manifest permissions were added. Existing saved data should remain when replacing the files in the same installed extension folder.
