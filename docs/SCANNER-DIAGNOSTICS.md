# Scanner and recommendation diagnostics

QoL sends passive numeric diagnostics through the existing Inspector connection, only when Inspector records. No external telemetry, chat contents, preference labels, account IDs or bot IDs are included in these events.

## For You

`scanner-ranking-end` retains schema 1 and its existing fields. `eligible` / `eligibleCandidates` count candidates accepted by ranking before the output cap; `prefilterEligible` is the number after listing and hard eligibility filters. `evidenceRows` counts the historical input rows, not messages. `positiveFacets` / `positivePreferenceFacets` count positive model facets. `profileReady` uses the same readiness rule as ranking. `coldSample` / `coldStartSample` indicates a candidate sample existed but the profile was not ready. `rejections` / `rejectionReasons` contain fixed reason counts only; unrecognized reasons are grouped as other.

The first positive, non-neutral recommendation emits `scanner-first-recommendations`. The first connected grid emits `scanner-first-cards-mounted`; `firstCardsMs` remains the mount latency. `scanner-first-rendered-card` records the first subsequent visible animation frame (`firstRenderedCardMs`), not an image-load or paint-completion guarantee. The times are measured from the page's recommendation session start, not the start of a background scanner. Unavailable timings remain null.

## Encrypted scanner sync

`scanner-sync-end` retains `bytes`, which now measures serialized encrypted value data actually returned or acknowledged, rather than including reused cache chunks. `downloadBytes` and `uploadBytes` separate directions; these exclude transport headers and unrelated cloud keys. `changedCloudKeys` counts scanner-specific ciphertext key changes and deletions, not conversations. `fullRead` identifies a full or recovered cloud-ledger read. `serializationMs` and `encryptionMs` measure snapshot preparation (including compression and key derivation). The existing encrypted snapshot protocol is unchanged; an actual changed snapshot is uploaded as a whole. Cached unchanged snapshots are not rewritten unnecessarily. Timestamp-only refreshes are coalesced until a six-hour freshness check; per-bot native verification timestamps remain significant.

## RP Intelligence

Completed and interrupted historical analysis reports numeric sample/retention counts, processed and reused pages, checkpoint time (including lock waiting), cancelled pages and analysis time. These timings do not include native request latency. Live generation observation events contain only retained counts. RP config, evidence and temporary stages (including live receipts) are excluded from ordinary sync.

## Performance scope

Existing scanner pacing, Home incremental card tracking and Sidebar dirty reconciliation remain intact. Premium cleanup skips an identical short-lived DOM revision, repeated reply-quiet timers are coalesced, and editor keyword expansion reuses account-scoped bounded caches and pending work. Native saves and verified pagination are not altered. Recorded temporal overlaps do not prove exclusive QoL CPU cost. Actual browser and Android measurements are required to confirm improvements.
