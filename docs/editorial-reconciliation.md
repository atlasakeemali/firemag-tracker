
## Editorial scoresheet reconciliation

The shared submission Sheet is the editorial data source. The public repository
contains application code and operating guidance, not submission names, scores,
editorial notes, or copies of the scoresheet.

For the October 1, 2026 reconciliation of FIRE-SCORESHEET.pdf:

- Use the existing interface only. Do not add scoring columns, rubric controls,
  filters, or a new schema. Store the component scores and corrected total in the
  existing notes field, preserving prior notes.
- Green maps to `Shortlist`, blue to `Second read`, and red to `Declined`.
  Ignore yellow rows entirely.
- Explicit second-round shortlist and second-read annotations override earlier
  colors/statuses for the same identified submission.
- Use the latest scored round and calculate total as pitch quality + writing
  (or presentation for conversation entries) + value. Retain the printed total
  in the reconciliation note when it differs from the component sum.
- Preserve explicit accepted decisions for the identified submission. Never
  infer acceptance from score alone.
- Match by submission ID after resolving name and piece form. Multiple pieces
  by the same author require title or equivalent evidence; neither row order
  nor a coincidentally matching current status proves identity.
- Leave unmatched and ambiguous records unchanged pending editorial resolution.
  Keep a private reconciliation log; do not commit applicant-level data.
- Preserve reviewer, contract, payment, rate, deadline, and decision-date fields.
  Do not send author notifications as part of data reconciliation.
- Save through the existing verified-save workflow. Re-read before each write
  to avoid overwriting concurrent edits, and require backend readback to match
  the intended fields. Do not automatically retry an uncertain write.
- Keep Claude Design's existing dashboard aligned with the GitHub implementation,
  including protected drafts and verified saves. Both views must read the same
  shared backend rather than embedding a separate editorial-data snapshot.

The original FIRE SCORESHEET is a read-only reference for this reconciliation.
