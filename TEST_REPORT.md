# Validation report — v2.3.1 (10 December 2026)

This focused UI repair starts from the shipped v2.3.0 ZIP. The clean-install automatic opt-in test passed on the original version. Source review found that prerequisite failures revert the checkbox and place the explanation in a distant top-page alert; the old asynchronous native confirmation and storage-refresh path also make failures difficult to diagnose. The exact cause on the user's Edge installation was not observed. A concrete status defect was found: the weekly UI failed to recognize an armed occurrence even though the background controller already protected it.

## Executed checks

- Syntax validation of shipped JavaScript.
- 73/73 Node unit/background tests, including a new armed-state regression.
- 18/18 saved-state UI assertions with mocked storage-change events, including explicit enable authorization, cancellation, ON/OFF, background refresh during authorization, missing details, blocked notifications, missing keyboard permission, scheduler failure, refresh recovery, active armed rows, orphaned rows, deliberate reset, and inline manual-confirm errors.
- 14/14 existing manual/weekly UI checks, including Save validation, weekly review, switching to manual mode, and protected previously attempted rows.
- Existing automatic enable/disable, weekly Save and independent manual dispatch browser scenario passed with the new confirmation dialog.

All UI tests use inert Chromium pages and mocked browser APIs. No HKU submission or login was made. The previous v2.3.0 booking-engine tests are historical results, not new live validation; see TEST_REPORT_v2.3.0_archived.md. The runner, background scheduler, typing, response capture and precision timer implementation are byte-for-byte unchanged from the v2.3.0 ZIP. The shared weekly status helper has a narrow armed-state correction. No new permissions.

## Reproduce

```sh
node --test tests/*.cjs
python tests/test_v231_ui.py
python tests/test_manual_weekly_ui.py
python tests/test_v211_ui.py
```

Raw results are in docs/validation/v231-*.txt. To check on Edge, update the existing installed folder and reload the extension. Open Scheduled booking; the checkbox should open a confirmation dialog, or turn off an enabled schedule. Any validation error should be visible in the dialog. If scheduling confirmation is unavailable, use Refresh timetable. Do not confirm an actual booking merely to test the UI. Check HKU before resetting an uncertain or attempted occurrence.
