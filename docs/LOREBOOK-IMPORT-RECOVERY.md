# Lorebook entry import and recovery

The importer uses the native editor for entry creation and replacement. Form preparation and server confirmation are separate: a verified draft is required before submitting an Update, and a verified receipt is required before committing a write.

## Native importer

- Acquire a unique Update form for the intended existing name. Verify its initial name, body and keyword multiset against the complete existing server snapshot already read at the import boundary. For new jobs, compare that snapshot to the downloaded safety backup when available.
- Acquire fresh connected controls after every field change. Wait for an exact, stable readback and an enabled keyword input after clearing. A text/clear stage can be tried once more only when the full preceding draft is still exact. Never repeat an unconfirmed keyword Enter action. Exact remounts can be adopted without writing.
- Stop on trusted manual editor input, ambiguous identity, unexpected draft, lost route, visibility change at a write boundary, or unavailable Update button. Do not automatically close an unsaved form. Check the complete final draft after the durable pending slot has been written. Arm the existing response correlation and click once only. No additional native API requests.
- After a confirmed save, wait for the form to close and for the native list/count to settle. A post-save UI interruption cannot rewind the committed cursor.

## Resume and local checkpoint additions

- `updateBaseline`: remaining source index, existing entry UUID (or null), and SHA-256 digest (or null). Stored only in the existing private local job database; never emitted to Inspector. New jobs record before-state, and known remaining entry changes halt rather than overwrite user edits.
- `pending.targetId`: expected existing entry UUID when updating. Receipt identity must agree before committing. Existing pending slots keep their old rules.
- `reconcile-existing`: explicit Resume only, no pending slot, current cursor, unique already-existing ID, exact approved replacement digest. Result action `already-matched`, provenance `verified-live-match`. This advances the cursor without increasing the native updated/created count or moving `lastSuccess`. It is checked again by normal final verification.
- Legacy jobs lacking per-entry before-state can still recognize exact existing matches; remaining nonmatching entries require explicit review/approval. Do not assume a later PATCH belongs to QoL or automatically retry an uncertain save. Close/review any open native form before resuming. Existing backups and confirmed results are retained.

## Diagnostic events

Existing `lorebook-import` / `phase` feature events retain `phase`, `index`, `processed`, `pendingWrite`, `previousConfirmed`, `hidden`, and `previousPhase` where supplied.

Recovery phases: `form-recovery`, `existing-entry-reconciled`. Repeated identical recovery outcomes within one entry are coalesced. Existing `native-step-interrupted`, `interrupted` and `watchdog-interrupted` boundaries remain.

- `fieldFailure`: `none`, `unclassified`, `form-unavailable`, `name-readback`, `body-readback`, `chip-readback`, `chip-input-not-empty`, `chip-input-unavailable`, `manual-interaction`, `ambiguous-entry`, `list-not-ready`, `editor-changed`, `entry-identity`, `editor-already-open`, `visibility-changed`, `submit-unavailable`, `baseline-mismatch`, `post-save-list-not-ready`.
- `recoveryOutcome`: `none`, `retrying`, `exhausted`, `remounted-exact`, `stage-recovered`, `readback-recovered`, `verified-live-match` (reconciliation event). Recovery is not evidence of a native save.
- `interruptionCategory`: `field-verification-failed`, `native-step-failed`, `post-save-list-not-ready`, `watchdog-stall`, `route-changed`, `cancelled-or-watchdog`, `import-stopped`; local checkpoint also supports `user-stop`. Full human-readable interruption reason stays in the local job, not protocol events.
- Persistent operation end `meta` includes `formRecoveries` (successful recoveries in this run, not distinct entries), `fieldFailure`, `recoveryOutcome`, `reconciledExisting` (exact matches reconciled this run). `import-summary` includes `reconciledExisting` (checkpoint total, null if unavailable); it is not included in native `updated`. Distinguish checkpoint-total and current-run metrics.
- Card filtering operation end `meta.cancelReason`: `none`, `foreground-changed`, `disabled`, `route-changed`, `filter-revision-changed`. Missing on older producers means unknown. Active and explicit-yield timing semantics unchanged. Metadata-only membership updates and recent-view history do not invalidate hide decisions; genuine changes still do. A queued pass following a filter revision cancellation waits for a short bounded quiet interval (at most three requested 100 ms waits, actual scheduling may be delayed).

No names, entry contents, keyword values, URLs, hashes or native entry identities are added to the diagnostic fields above. No new observers, background polling, automatic uploads or live reproduction workload. Protocol remains v2.

## Testing

Test disabled keyword inputs at the 12-tag limit, exact form remounts, reverted values, ambiguous identities, manual interaction, visibility changes, delayed list refresh and remounts during checkpoint persistence. An update must click once after successful preparation and never click on failed verification. Test mismatched receipts, interrupted pending slots, exact live matches and legacy checkpoint review. Simulated storage tests do not replace a browser IndexedDB transaction test or live editor verification.

The import runtime is in `content/wiki-lorebook-importer.js`; durable job handling is in `background/features/background-lorebook-import.js`. `content/lorebook-backup.js` provides the entries-only import and backup UI. See [Inspector diagnostics](INSPECTOR-DIAGNOSTIC-CONTRACT.md) for the transport.
