# Inspector diagnostic protocol

Protocol v2 carries QoL runtime metrics and operation events. The existing v1 transport remains compatible. Unknown additive fields can be ignored; missing measurements are not zero. The transport uses the existing recording cadence and does not initiate native requests.

## Route performance scope

`DS.getRoutePerformanceScope()` (`content/main-refresh-trackers.js`) is included in the v2 metrics snapshot. Metrics path: `payload.routePerformanceScope` in the existing `type: "metrics"` envelope. Missing producer or unsupported schema => null/absent, never fabricated zero counts. Retain at most 12 visits, oldest to newest.

```ts
interface RoutePerformanceScopeV1 {
  schema: 1;
  document: string;       // document-local session identifier; not an account/chat ID
  documentAgeMs: number;
  reset: number;          // diagnostic reset sequence
  visits: Array<{
    visit: number;        // monotonically increasing per document, including resets
    route: string;       // fixed route family, no URL, query, conversation or bot IDs
    elapsedMs: number;
    count: number;       // observed Long Tasks
    totalMs: number;
    maxMs: number;
    overlap: number;     // any recorded feature-wall overlap
    syncOverlap: number; // any separately measured synchronous overlap
    inputCount: number;
    worstInputMs: number;
    steps: Record<string, {calls: number | null; totalWallMs: number | null; maxWallMs: number | null}>;
    stepsOmitted?: number; // excluded invalid labels or rows beyond the 256-step cap
  }>;
}
```

Existing schema fields are retained. Malformed numeric values in the projection become null rather than invented measurements; consumers should accept number or null. The v2 metrics envelope projects the internal route scope separately from the generic sanitizer, which still has its original depth and property limits. Visits are limited to 12, and each visit projects at most 256 step rows; `stepsOmitted` reports any excluded labels or excess rows. Step labels are internal feature-step names and are restricted to a bounded character pattern; spaces and slashes in fixed labels are supported (for example, `public lorebook profile/history`). URL-like labels, UUIDs and prototype names are rejected. `/favorite-bots` maps to `favorites`, `/recommended-bots` and `/recommendations` to `recommendations`, including the existing locale-prefix normalization. Unknown routes map to `other`. Document identity is separate from conversation identity. Raw paths and query strings are not included.

Visits are document-local cumulative snapshots, not intervals. Group by page/document identity, reset sequence and visit sequence; calculate deltas only between compatible snapshots. Route attribution uses operation/task start time, and a feature that continues after a transition may have wall duration attributed to its starting visit. A wall overlap is correlation only. `overlap` and `syncOverlap` are independently counted; synchronous intervals can be recorded outside the feature-wall windows, so do not subtract them to infer route-level wall-only counts. The global counters below distinguish those outcomes explicitly.

## Adaptive lifecycle

Numeric path: `payload.counters.scheduler.adaptiveLifecyclePhase`. Related string fields: `adaptiveLifecyclePhaseName`, `adaptiveLifecycleState`, `adaptiveLifecycleEligibility`. Keep the numeric value unchanged. Numeric phases describe scheduler phase, whereas state/eligibility explain why it is or is not active.

| Numeric phase | Phase name | Meaning |
|---|---|---|
| 0 | inactive | Off/exempt; no active adaptive phase. Inspect eligibility for the precise reason. |
| 1 | foreground | Visible ordinary adaptive runtime. |
| 2 | background | Hidden background phase. |
| 3 | idle | Hidden long enough for idle presentation deferral. |
| 4 | deep | Deep sleep: hidden long enough for deep presentation deferral/cache release eligibility. |

| Existing eligibility reason | Reported state |
|---|---|
| settings-not-ready | not-ready |
| master-disabled / adaptive-disabled / hidden-pause-disabled | disabled |
| platform-not-supported | exempt |
| tab-paused | suspended |
| protected-or-active-work | protected |
| eligible-hidden / eligible-visible | current phase name |
| missing / unknown | unknown |

Eligibility uses existing precedence in `DS.getAdaptiveLifecycleEligibility()`; protected combines nonordinary routes and active work and cannot distinguish those subreasons from existing evidence. A visible protected route can retain phase 1; do not rewrite phase based on state. Android/mobile exemption is not a suspension or crash. Idle/deep refers to QoL presentation, not native browser process suspension. The current phase is read from the existing runtime closure so a diagnostics reset does not manufacture phase 0 while the scheduler remains in another phase. An unavailable phase is omitted on v2; its name is `unknown`.

Phase 4 does not require a cache release. `syncAdaptiveTabLifecycle()` attempts release at most once per uninterrupted hidden stay, only on a listing route with no active scheduler lane or protected work. Chat routes are excluded. `releaseIdleListingCaches()` can refuse a release while filtering or other listing work is active, or report zero retained references. A bypass or zero release count is not a failure. Released entries count references, not bytes or confirmed garbage collection. No retry is scheduled in deep sleep.

## Performance measurements

Existing scheduler counter paths (preserve both even if the generic sanitizer's key cap is reached):
- `payload.counters.scheduler.longTasksWithQolMeasuredSyncOverlap`: Long Tasks with any measured synchronous interval overlap.
- `payload.counters.scheduler.longTasksWithQolWallOnlyOverlap`: Long Tasks with wall overlap and no measured synchronous overlap.

These are mutually exclusive global categories, not proof of full Long Task causation. Both counters are measured-only: absent before the first valid Long Task observation after document start/reset; initialized to observed zero when the existing observer processes a valid task, then incremented by classification. Do not substitute zero for an absent field. A route visit with `count:0` has no observed Long Tasks; its zero overlap counts are captured-event counts, not evidence of a stall-free page. Scheduler counters are projected from the producer’s existing explicit counter selection, rather than being truncated at the generic 60-property cap. Existing `longTasksVisible`, `longTasksHidden`, `longTasksUnknown` and duration/overlap variants remain under `counters.chat`. Preserve existing runtime `timings` report (`name`, `calls`, `totalMs`, `averageMs`, `maxMs`, `initialSyncMaxMs`, `initialSyncTotalMs`, `lastMs`, `lastAt`, `lastTrigger`). An awaited feature duration is not CPU time.

| Operation-end field | Semantics |
|---|---|
| durationMs | Whole operation wall duration. Existing. |
| initialSyncCallMs | Direct invocation before first yield; may be part of active processing. Existing. |
| activeProcessingMs | Producer-reported active measurement; may be wall-minus-explicit-yield, not CPU. Existing. |
| queueWaitMs | Producer-measured queue wait; may be outside operation wall time. Existing. |
| unattributedWallMs | Legacy wall minus reported active processing; not necessarily wait. Retain. |
| explicitYieldMs | Uses existing producer `meta.yieldMs` or explicitYieldMs. Null if absent. |
| activeMeasurement | Fixed label; e.g. initial-synchronous-call-only, wall-minus-explicit-yield-not-cpu, reported-active, not-isolated. |
| unclassifiedWallMs | Calculated only for an explicitly compatible measurement partition, otherwise null. For initial-call-only with no separately reported active/yield measurement, wall minus initial call is unclassified, not CPU or pure wait. |

For `message-lane` / `process-dirty-message-roots`, the legacy `counts.scanned` is the starting dirty-root backlog, not the number of processed messages. `meta.dirtyRootBacklog` repeats that scope explicitly. `meta.selectedRoots` is the number selected for the current chunk, `meta.remainingRoots` is the backlog immediately after selection, and `meta.completedPassRoots` counts still-connected selected roots at the successful end of the decorator pass (not proof every feature changed them). Null means that stage was not reached. `bookmarkPassCoalesces` under `counters.chat` counts calls sharing an in-flight bookmark preparation; it is not a storage read or write count.

Never sum initial synchronous and active time as independent components. Do not interpret null/missing as zero. `metricMs` rejects invalid numeric inputs and prevents null, empty strings and booleans becoming a measured zero. Existing Normal-mode trace aggregation retains wall and active totals/max and queue total. Additional aggregates for `initialSyncCallMs`, `explicitYieldMs`, `unattributedWallMs`, `unclassifiedWallMs` use `<field>Total`, `<field>Max`, `<field>Samples`. Do not add aggregate and detailed events as duplicate operations; no new transport intervals.

## Bulk Dislike

`content/main-startup.js` uses worker-only startup for exact helper job documents. `background/features/background-feedback-history.js` verifies bot, job and document identities. Terminal markers are emitted independently of the normal scheduler.

| Existing marker | Meaning |
|---|---|
| quickDislikeCompleted | Reported successful outcome; inspect status/nativeUiConfirmed, as confirmed unavailable bots are not successful rating writes. |
| quickDislikeSkipped | Skipped with no request sent. |
| quickDislikeUnconfirmed | Pending/ambiguous result; never count as a confirmed rating or blindly resubmit. |
| quickDislikeFailed | Failure, inspect status and requestSent. |
| native-rating-result-unknown | Status: native result did not match the exact bot/job/document; may have sent request. |
| native-rating-unconfirmed | Status: prior uncertain rating not resolved by verification. |

Existing lifecycle metadata: `action`, `status`, `executor`, `elapsedMs`, `navigationMode`, `readyMs`, `journalMs`, `nativeMs`, `requestSent`, `nativeUiConfirmed`, `pendingRecorded`. Navigation modes: `new-helper`, `full-navigation`, `spa-reuse` (legacy capability). No retries or rating outcome changes are implied by diagnostics.

`helperJobCorrelation`: only an opaque per-job correlation suffix from known legacy job formats, never the bot UUID prefix. Omit unrecognized identifiers. Quick-dislike lifecycle diagnostic summaries exclude `botId`, `botName`, raw `jobId` and raw `runId`. The verified helper operation carries the same correlation suffix at start/end and reports `status`, `requestSent`, `nativeUiConfirmed`, `verificationOnly`, `controlsMs`, `submitMs`, `verifyMs`. Its outcome is `completed`, `skipped`, `unconfirmed` or `failed`; only a confirmed new rating increments `counts.changed`. Background terminal events keep their existing source and are retained by the existing queue without increasing the metrics interval or adding a new flush timer. Keep existing worker and page-session envelope fields. Functional recovery still uses private original identities; old persisted diagnostic records are not retroactively rewritten. 

## Chat Export

Existing `feature: "chat-export"` operation markers in `content/chat-export.js` (no new observers required). Operation `counts` are named quantities, not universally equivalent message totals.

| Operation | Existing outcomes and evidence |
|---|---|
| saved-chain-audit | checked / contradictions. `pages`, `rawRowsChecked`, `distinctSavedIds`, `duplicateSavedIds`, `rawCountMatches`, `linksChecked`, `contradictions`, `originalLinksChecked`, `originalContradictions`, `missingLinkEvidence`, `explicitStartBeforeEnd`, `examplesOmitted`, `verificationWallMs`, `pageReadWallMs`, `comparisonCpuMs`; first contradiction page/row positions and reason/target only. No message IDs or text. |
| api-history-append | appended / no-new-rows / append-not-confirmed. `requests`, `pages`, `checkpointMs`, `requestMs`, `elapsedMs`, current session timings and `completeness`; errors retain checkpoint. |
| api-history-resume | restored. `counts.scanned`, `pages` report cached progress, not newly retrieved rows. |
| api-history-progress | phase-specific outcome label. `counts.scanned`, `counts.changed`, `pages`, `expectedCount`, `duplicateRawRows`, `filteredCount`, `elapsedMs`, `etaMs`, `requestMs`, `checkpointMs`, `retries`, `authRefreshes`. |
| api-history-export | completion/interrupt reason or api-error/auto-appended. `expectedCount`, `rawUniqueCount`, `duplicateRawRows`, `filteredCount`, `rawCountDifference`, `completeness`, `chainBreaks`, `linksChecked`, `headChanged`, current/cumulative timings, request/checkpoint/verification and retry fields. |
| api-export-file | file-saved / download-completed / download-interrupted / download-in-progress / download-unconfirmed / file-error. `format`, row count, byte count, timing fields below. A download started is not a verified saved file. |

Current-run timing fields: `cachedMessagesReused`, `newlyRetrievedMessages`, `currentRetrievalMs`, `currentVerificationMs`, `currentRestoreMs`, `currentRunMs`. In the no-new-rows append marker these are nested in `currentSessionTimings`; other paths flatten them. `elapsedMs` with `elapsedTimingKind: "current-session-wall"` is current run, not cumulative retrieval. `cumulativeSessionWallMs` is retained cumulative session wall; `originalRetrievalMs` is historical retrieval. `requestMs`, `checkpointMs`, `chainVerificationCpuMs`, `retries`, `authRefreshes` must retain the producer's current or cumulative scope; don't merge unlike fields.

File pipeline fields: `fileGenerationWallMs`, `compressionPipelineWallMs`, `fileTotalWallMs`, `serializationCpuMs`, `encodingCpuMs`, `pageReadWallMs`, `pipelineWallMs`, `compressionEnabled`, `sinkWriteWallMs`, `downloadConfirmationWallMs`, `outputBytes`. Pipeline phases can overlap and must not be added as disjoint costs. Compression CPU is not independently observable. Existing audit marker token is created after auditing; use explicit audit timing fields, not its short operation duration, for the audit duration. The operation marker metadata is preserved under the existing normal/deep trace batching policy, with targeted retention of these existing markers. Raw checkpoint `jobId` stays redacted. A strict numeric-only exception is applied before the existing raw-key redaction in v1, v2 and background sanitizers for exactly `rawUniqueCount`, `rawRowsChecked`, `rawRowsSeen`, `duplicateRawRows`, `missingRawIds` (nonnegative safe integers), and `rawCountDifference` (signed safe integer). Null remains unknown. Strings, arrays, objects, booleans, fractional values, invalid negative counts and unrelated `raw*` keys are not exempt. The legacy `rawCountMatches` boolean is not made an exception to the numeric rule. Raw checkpoint IDs and content remain private.

Completeness from `checkpointExportVerification()`:

- `chain-start-count-consistent` / `endpoint-exhausted-count-consistent`: verified active chain with reported count agreement.
- `active-chain-verified-native-count-advisory`: verified active chain despite a count mismatch or unavailable native count.
- `incremental-snapshot-unverified`: appended/incremental snapshot is not equivalent to a new full-chain proof.
- `active-chain-conflict-unverified`, `snapshot-changed-unverified`, `endpoint-ended-unverified`, `pagination-unverified`: not verified complete.

The raw count difference is `expectedCount - rawUniqueCount` (null when no positive count is known), not a count of missing messages. Filtered/exported rows differ from raw rows. Complete means terminal pagination, all adjacent links verified, no dangling predecessor, no changed head/count, missing IDs, contradictions, duplicates, incremental snapshot, mounted conflict or unconfirmed checkpoint write. `verificationEvidence.nativeCountPolicy` is `advisory-not-active-chain-length`; scope `active-api-chain`. Do not infer all alternate/hidden/deleted branches were exported. A file outcome and chain completeness are separate.

## Private model evidence

Existing shared contracts: `DSQ_MESSAGE_METADATA_LOOKUP`, `DSQ_MESSAGE_METADATA_PATCH`, `dsq-model-evidence-backup-v2` (see `docs/SHARED-CAPABILITIES.md`). Keep identity and detailed evidence in explicitly requested private backups/research exports, not ordinary Inspector metrics. Exact matching: account scope + conversation UUID + message UUID + creation timestamp (regenerated versions remain distinct).

| Field | Meaning |
|---|---|
| requestedModel | Requested model, never proof of actual model. |
| responseEngine | Server-reported response engine, not automatically an actual model. |
| serverModel | Explicit server model field; do not substitute it for actualModel without explicit evidence. |
| actualModel | Explicit actual-model evidence only; null/missing when not reported. |
| toolkitModel | Toolkit hint, separate evidence. |
| conflictingModel | Conflict flag; preserve alternatives, do not choose the selected model. |
| modelResponseObserved | Evidence that a native response was observed in the appropriate originating context; imported retention is not a new generation. |
| observations | Distinct evidence observations and settings provenance. |
| origin / sourceOrigin | Current observation origin and retained original origin on import. |
| evidenceSourceScopes | Provenance, never authorization for cross-account lookup. |

Origins: `local-native`, `toolkit-hint`, `retained-legacy`, `imported-portable`, `imported-legacy`; Research imports also use `imported-research` (see [Research Export](RESEARCH-EXPORT-FORMAT.md)). Settings provenance: `native-request`, `native-response`, `retained-legacy`, `unknown`; top-level `mixed` for differing observations. Preserve sourceOrigin when importing, and never treat an import as a live generation, new quota consumption or a new native response event. Keep missing actual evidence missing. Do not backfill using selected model.

Durable patch acknowledgement: `ledgerAck:{schemaVersion:1,committed:number,requested:number,complete:boolean}`. `requested` counts eligible model-bearing rows, `committed` counts durably retained rows, and `complete` requires no ledger error plus equality. Display cache acceptance and durable ledger retention are different. Preserve existing `payload.counters.storage` model counters, including `generationMetadataAccepted`, `generationMetadataModelBearing`, `generationMetadataEvicted`, `generationMetadataSaveFailures`, `generationMetadataLedgerSaved`, `generationMetadataLedgerFailures`, `generationMetadataLedgerCandidates`, `generationMetadataLedgerAdded`, `generationMetadataLedgerUpdated`, and measured storage durations. They are document-local cumulative measurements, not native generation counts. Consumers should prefer `counters.storage` and retain older `counters.chat` paths as fallback without merging unrelated samples. Research Analyser should separate evidence provenance and generation observations in its reporting.

Generation-evidence recovery uses the existing scoped local outbox and bounded write retries. A successful cache-only reply does not acknowledge the durable ledger. The additional storage counters distinguish transport failures (`generationMetadataTransportFailures`), rejected replies (`generationMetadataRejectedReplies`), unconfirmed cache retention (`generationMetadataRetentionUnconfirmed`), cache-only replies (`generationMetadataCacheOnlyReplies`), missing or rejected durable acknowledgements (`generationMetadataLedgerAckMissing`, `generationMetadataLedgerAckRejected`), outbox operations (`generationMetadataRecoveryQueued`, `generationMetadataRecoveryCommitted`, `generationMetadataRecoveryQueueFailures`), and coalesced UI notices (`generationMetadataRecoveryNoticesSuppressed`). These count observed attempts/operations, not unique generations. A locally queued row is not a committed ledger row. Notices are deferred until write retries are exhausted, except for overflow without a retry path; dismissing a pending notice suppresses repeated notices for five minutes. Exact committed rows are removed from their outbox only after acknowledgement. No raw error strings, account scopes, or message IDs are added to the diagnostic counters.


Portable backup retains `format`, `schemaVersion`, `accountKey`, `accountScope`, `createdAt`, `recordCount`, `rowsSha256`, `rows`. Validate account, scope, checksum, counts, bounds and exact version identities; merge non-destructively. A successful import is not a generation. The explicit portable private backup must not be automatically uploaded or folded into ordinary diagnostic telemetry.

## Lorebook import and card filtering

See [Lorebook import recovery](LOREBOOK-IMPORT-RECOVERY.md#diagnostic-events) for import phases, field verification failures, reconciliation and filter cancellation reasons.

## Source files

- `content/diagnostic-protocol.js`: event envelopes, sanitization and metrics projection.
- `content/main-refresh-trackers.js`, `content/main.js`, `content/main-diagnostics.js`: route scope, lifecycle and timing measurements.
- `content/bot-blocking.js`: filtering operations.
- `background/features/background-browser-tabs.js`, `background/features/background-feedback-history.js`, `background/features/background-diagnostics.js`: helper events and background transport.
- `content/chat-export.js`: history and file export markers.

## Testing

Check route and step bounds, rejected labels, numeric redaction exceptions, missing measurements, lifecycle labels and helper job correlation. Test normal/deep aggregation, background relay and native-host delivery separately. Isolated sanitizer tests do not verify a live browser recording.
