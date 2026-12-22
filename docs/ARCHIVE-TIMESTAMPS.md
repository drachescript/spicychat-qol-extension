# Archive entity timestamps

## Status

The `archive-entity-timestamps-v1` projection is optional. The published Archive recommendation-v1 descriptor does not yet advertise this extension. Existing native date displays and public recommendations remain unchanged.

## Field semantics

- `nativeCreatedAt`: observed native creation timestamp.
- `nativePublishedAt`: observed native publication timestamp.
- `nativeUpdatedAt`: general native update timestamp. This can advance with counters and does not prove a creator edit.
- `archiveLastContentChangeAt`: Archive-observed meaningful content change. The actual edit may have occurred earlier.
- `latestAttachedLorebookUpdateAt`: native timestamp from a known publicly attached Lorebook.
- `latestAttachedLorebookContentChangeAt`: observed meaningful public Lorebook change.
- `effectiveUpdatedAt` / `effectiveContentChangeAt`: composite dates; incomplete attachment coverage makes these lower bounds, not exact results.
- `archiveFirstObservedAt`, `archiveLastObservedAt`, `archiveLastScannedAt`: observation dates, never creation/edit dates.

## Integration

The existing recommendation metadata bridge reads a structured timestamp projection only when the current Archive manifest explicitly declares `archive-entity-timestamps-v1`. Each field requires a parseable date, observation timestamp, source, and explicit availability state. Unsupported or absent fields are ignored. Current native public metadata remains authoritative. Suppression and native visibility checks are unaffected.

Verified public candidates may include `archiveTimestamps` as supplemental metadata. The implementation does not change date labels, ranking, sorting or recommendation pools before the server contract is published and live-verified. No new endpoint requests, polling, private data transfers, or client preference learning are introduced.

## Verification needed

Confirm the exact deployed manifest capability key and timestamp projection structure, including attachment coverage. Confirm group and Lorebook entity support separately. Validate native metadata precedence, 20-ID batching, six-hour positive and five-minute negative cache, public-only requests, and date-label/For You pool behavior before enabling UI surfaces.

Run `node tests/archive-timestamp-contract.cjs` to test the parsing and capability guard.
