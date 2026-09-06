# firemag-tracker
Internal submissions tracker dashboard for tracker.firemag.org

## Review saving

Select **Save changes** to persist an edit. The drawer stays open and displays
**Saved and verified in the sheet** only after a fresh backend read returns the
changed fields. A timeout or rejected save keeps the draft visible. Closing a
dirty drawer or navigating away warns before discarding unsaved work.

The update captures the submission ID before any UI transitions and sends only
changed review fields. Writes are never automatically retried; read-back
verification can retry safely. A backend acknowledgement by itself is not
treated as evidence that the expected values persisted.

## Regression tests

Run `node --test tests/*.test.cjs` using Node 22 or later. The tests evaluate the
actual inline application script with synthetic submissions and a stubbed
network. No production data or credentials are used. GitHub Actions runs the
same tests on pushes and pull requests.

## Production verification

After deployment, confirm the live document contains the new save handler, then
perform an authorized reversible notes-only test on a selected submission:

1. Preserve its exact original notes and other review fields.
2. Append a unique temporary marker through the profile UI.
3. Select Save changes and wait for verified status.
4. Fully reload, reopen the same submission ID, and confirm the marker persists.
5. Remove only the test marker, save, fully reload, and confirm restoration.

Do not alter editorial decisions, payment status, or contract fields for testing.
Do not claim a fix based solely on an optimistic table change or `{ok:true}`.
