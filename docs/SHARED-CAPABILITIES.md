# Shared runtime capabilities (v0.3.23)

This reference covers the existing QoL desktop handlers and the optional native-host equivalents. It is not a claim that every Android adapter is implemented. Capabilities describe operations, not devices or subscriptions. The underlying native service remains the authority for native membership and permissions.

## Capability declaration

The native host exposes the following object in the same execution world as QoL, before feature initialization. Only advertise operations that actually implement the associated contract, including durable success/error handling.

```js
window.DSQNativeCapabilities = Object.freeze({
  schemaVersion: 1,
  operations: Object.freeze({
    favoritesScanJournal: true,
    favoritesRecoverySearch: true,
    historicalModelLookup: true,
    durableModelEvidence: true,
    savedMemoryCount: true,
    savedMemoryQuality: true,
    personaAvatarFetch: true,
    renderedPersonaEditor: true,
    nativeCollectionRead: false,
    nativeCollectionWrite: false
  })
});
```

Example only: the host must set each flag from its actual implementation. `DS.sharedRuntimeCapability(operation)` is the shared feature query. Desktop uses the existing feature-owned handlers and checks installed feature ownership when available. Unrecognized native schemas and missing native operation flags are unavailable. A positive declaration is not itself successful readback. Native storage, foreground lifecycle, account, route and locking safeguards still apply. The Favorites journal and native collection queue require shared locking (`navigator.locks.request` in the existing shared implementation). A native host lacking that facility must not advertise a fully supported journal or writer until a safe equivalent is supplied.

## Favorites

`DSQ_FAVORITES_SCAN_JOURNAL` uses `{scope, action, ...}`. Scope is the observed account hash used by the existing journal (prefer the verified imported/quota scope when available). The journal stores public card metadata observed during an explicit scan, not proof of current Favorites membership.

| Action | Additional input | Successful response |
| --- | --- | --- |
| ready | None | `{ok:true,count}` |
| append | `scan` UUID, `rows` (1–300 observations with UUID `id` and `observationAt`) | `{ok:true,count}` after durable commit |
| read | `after` null or `[scan,id]` | `{ok:true,rows:[{scan,meta}],next}` (up to 500) |
| clear | `scan` UUID | `{ok:true}` after durable deletion |

Errors return `ok:false`. Do not clear an interrupted scan before its metadata has been merged and verified. Keep account and scan namespaces isolated. The legacy Favorite History projection remains compatible with backups and sync. A host without journal capability uses the existing checkpoint path, not a fake acknowledgement.

`DS_FAVORITES_RECOVERY_SEARCH` accepts `ids` (1–40 distinct UUIDs) and returns `{ok:true,bots:[...]}` containing public metadata for matched IDs only. Missing results do not prove deletion or unfavoriting. This is an explicitly requested metadata lookup, never a membership check.

### Collection transactions

The existing MAIN-world Favorites request event (`ds-qol-favorites-account-request-v1`) uses `requestId`, `action`, and for `collection-write`, `plan`. The read response includes `schemaVersion:1`, `accountKey`, `ids`, `listIds`, `collections`, `listComplete`, `membershipComplete`, `observedAt`, `status`, and `ok`. The two completeness flags are independent. Preserve partial observations without treating them as complete. Collection count mismatches require readback, not a guessed native capacity limit. Archive is a metadata source only.

A write plan carries `transactionVersion:1`, `transactionId` (UUID), `accountKey`, `collectionId` (UUID or empty for a named destination), `name`, `ids` (1–500), and optional user-selected `maxItems`. The existing Favorites identity hash is SHA-256 of `dsq-favorites-native-v1:` plus the observed native bearer identity. Do not mix it with Your Stats account hashes. The shared caller durably saves `pendingPass:{version:1,id,accountKey,collectionId,name,ids}` in the existing version-1 queue before dispatch.

Require explicit confirmation. Verify the active account, exact collection identity and complete target membership before writing. Reuse an exact unique collection name only after confirmation if an earlier create may have succeeded. Recheck native favorite eligibility; read back assignments. No blind resubmission of uncertain mutations. Cancellation stops future groups but preserves confirmed progress. A verified response echoes `transactionVersion:1`, `transactionId`, verified `accountKey`, `collectionId`, `verified`, `notCurrent`, `ok`, `status`. IDs must be disjoint subsets of the intended pass; `ok:true` accounts for the entire pass. On interruption or invalid receipt, retain the pending pass and explicitly resume with native membership checks. The transaction UUID is a local correlation identifier, not a server-supported idempotency key. Do not export or sync private pending queues automatically.

## Historical model evidence

`DSQ_MESSAGE_METADATA_LOOKUP` accepts `accountScope`, optional verified `importedScope`, `conversationId` and `refs` (up to 200 exact message/version references). A successful response is `{ok:true,rows}`; only exact account, conversation, message UUID and creation timestamp matches may be returned. Preserve conflicting versions and never substitute the selected model for missing evidence.

`DSQ_MESSAGE_METADATA_PATCH` retains its existing `rows` input and response fields. The durable acknowledgement adds `ledgerAck:{schemaVersion:1,committed,requested,complete}`. `requested` counts eligible native model-bearing rows, `committed` counts durably retained rows, and `complete` requires no ledger error and equality of those counts. Existing display-cache retention is a separate measure. The native adapter advertising `durableModelEvidence` must return this acknowledgement rather than a successful cache-only write.

### Private portable backup

Your Stats uses an explicit private JSON download/import (`dsq-model-evidence-backup-v2`):

```json
{
  "format": "dsq-model-evidence-backup-v2",
  "schemaVersion": 2,
  "accountKey": "<64 lowercase hex characters>",
  "accountScope": "<64 lowercase hex characters>",
  "createdAt": "<ISO timestamp>",
  "recordCount": 1,
  "rowsSha256": "<SHA-256 of UTF-8 JSON.stringify(rows)>",
  "rows": []
}
```

The example uses an empty illustrative rows array; in a real file `recordCount` must equal its length. Derive the verified account key with SHA-256 of `dsq-your-stats-native-account-v1:` plus native ID (UUID lowercased); canonical generation scope uses `dsq-quota-account-v1:` plus the verified native ID as in the existing generation/account implementation. Rows include `accountScope`, `conversationId`, `id`, `createdAt` (epoch ms); optional `requestedModel`, `serverModel`, `actualModel`, `responseEngine`, `toolkitModel`, `previousId`, `modelResponseObserved`, `conflictingModel`, whitelisted numeric generation settings and timing/token fields. `observations` preserves distinct alternatives, model values, settings provenance (`native-request`, `native-response`, `retained-legacy`, `unknown`) and origin (`local-native`, `toolkit-hint`, `retained-legacy`, `imported-portable`, `imported-legacy`). Imported observations retain `sourceOrigin`; `evidenceSourceScopes` records source provenance, not authorization to read another account. A mixed top-level settings provenance is `mixed`. Preserve individual observations on merge. A conflict must not be resolved by guessing or choosing the current model.

Validate whole input account, canonical scope, count, checksum, exact identities and bounds before writing. Merge by conversation, message UUID and creation timestamp. No destructive replacement. Durable import batches may stop partially; report committed progress. The checksum detects accidental corruption, not authorship or signature. Legacy v1 requires a matching account and an explicit canonical scope on every row; unscoped legacy data is rejected and retained in its original file. Current format bounds: 200,000 rows, 128 MiB, 64 distinct observations per version; exceeding a bound stops safely. No chat text, raw tokens, Memory fingerprints or scan journals are included. No automatic upload or ordinary settings sync. Other private recovery stores remain separate; this release does not yet provide a general private-evidence archive.

Android and SCT can adopt the same format for explicit same-account import/export. Do not re-label imported observations as locally observed native events or use them as new quota generations.

## Saved Memories

`DS_NATIVE_MEMORY_PROBE` accepts `conversationId`, live `authToken`, optional `appVersion`, `qualityRequested` (strict boolean). The native adapter must verify the exact chat/account and enforce existing cadence, pagination, rate-limit and cancellation rules. Auth is transient. Count-only is manual; it does not read or write comparison fingerprints. Quality monitoring requires an explicit setting and its separate capability.

A complete response has `schemaVersion:1`, `ok:true`, `count`, `observedCount`, `paginationComplete:true`, `savedTokenEstimate` (approximate or null), `comparisonAvailable`, `comparisonStatus`, `baseline`, `changed`, `added`, `removed`, `updated`, and aggregate `quality` or null. `status` distinguishes count-only, success and comparison-storage-unavailable. A partial result is `ok:false`, `paginationComplete:false`, `observedCount`, `status`, with optional HTTP/backoff fields. A complete count remains valid when baseline reads/writes fail. Delta fields are null without a valid comparison. Never replace the baseline from partial pages. Quality flags are heuristics, not verified Memory errors or active context usage. Return only aggregates. Keep fingerprints separately account/conversation-scoped; never store raw Memory text, bearer tokens or unscoped last-result caches. The old last-result key is no longer read/written by this feature.

## Persona Backup

`DS_PERSONA_RENDERED_SNAPSHOT` uses the existing Persona ID and list-evidence hints. The host can render and observe a native editor without using desktop browser tabs. A verified `persona` result contains the matching UUID, actual editor `name`, `highlights`, `avatar`, native limits, observed timestamp, `captureMethod:"rendered-editor"`, and `editorObservation:{schemaVersion:1,kind:"rendered-editor",personaId,hydrated:true,stableForMs}`. Require a stable hydrated form (at least 1,800 ms) and settled attachment observations (`readiness:"settled-observation"`). A timeout, unknown attachment, conflicting list evidence, static HTML or an editor in loading state is partial, not a complete hydrated backup. List evidence is a hint, not proof of attachment identity or absence.

`DS_FETCH_PERSONA_IMAGE_DATA_URL` retains its existing restricted image URL, sender and payload checks. Do not expand allowed origins or include arbitrary private URLs or bearer tokens in backups. Android supplies an equivalent restricted fetch adapter only when advertised.

## Regression cases for compatibility maintenance

- Exact Dislike helper job vs ordinary conversation, invalid job identity, paused tab; fresh document navigation and existing native rating verification retained.
- Native capabilities missing, unknown schema, individually enabled operations, omitted desktop feature.
- Model round-trip with conflicting engine/model values and mixed settings provenance, imported origin, exact regenerated version, repeated import, wrong account/scope, corrupted checksum, unscoped legacy data.
- Collection queue with interrupted pass, mismatched account/target, duplicate/out-of-plan IDs, overlapping outcomes, incomplete success receipt and changed collection membership. Use mock native responses only.
- Complete count without quality, baseline read/write error, partial page, missing account; no raw text or bearer tokens in stored output.
- Hydrated editor vs static HTML/loading form, mismatched ID, unresolved attachments, restricted image origin; test native hosts separately.

Source fingerprints below identify the specific desktop sources for this contract. They are informational, not a reason to perform blind source-string substitutions. Recheck semantics on each published release.

| Source | Before this batch (SHA-256) | Updated (SHA-256) |
| --- | --- | --- |
| `content/core.js` | `5a23d22f159fcf9b21bf1b510d773333bf5398c98f5728900c288ca786c625a3` | `6ff04b20418b85ea639fc0b807037bbcdec9c02a486011fb9b07f887fcfcae83` |
| `content/main.js` | `5a3570476388e54e96cb099dcefafe41e07bdbdea70e69e7d9e62961fddcea22` | `8a835f8616a06664a8211dd38d306e675b72d808c4bb2a1656599caad76d82de` |
| `content/main-startup.js` | `cce562f0cc474f59f2b4ab29c2d67feab6cae49dbe2c9684c0bc92a03bdb02cd` | `7d959201077d3e75668f54db402dd6d4cf791a81050e9972aa28f2161a519215` |
| `content/favorite-bots.js` | `f73204c74197cc93f9fbcc8932ea1dbff8bdcfff1b49fbec4d53d54d523a956e` | `7065744186085815b8ca63ae98038f06e37de262895e09af8d2b9a79ec77707f` |
| `content/favorites-recovery.js` | `6ba245a6c078106cdd3569235da028c3d04fad2d4ff7bb8fc75cf079aefa9de5` | `b86a0f5ecc93a9ee3d09373bee657606e444b3b22751e0ff1522c7d8646c2d69` |
| `content/card-token-main.js` | `3cc267b1c3857cc2e7e1ed947b42198dd0de243ee4f63acad0d97358346cdb1e` | `035677b71be2df14c71b193158147b61027e8028cbcbebc932543702227fcc6a` |
| `content/generation-metadata-loader.js` | `0f96213eb25e9266579b12cf343041f0bf26a9713a5daec6b39fd0e3e5a60e54` | `19c00b1f8adbed31678bf700796a6afb7bd36f85f876b99a9fa71bc481a1601f` |
| `content/generation-metadata-bridge.js` | `78c76fa27ae79a0de37f0eeaf5e402d0566b20321afa7246ffc20c359f69708e` | `9b7295ffc548334efc216f548932b43322fadaf96538b567baf3ecc76603c9e9` |
| `background/events/runtime-messages.js` | `25b89e24daea335a400b115cd82108f66e9fc769da67b349d12b80d787860709` | `a82f91041fe3e668d8bb7821851fa2b719c4072a46281127db81df62b0d85b3d` |
| `shared/your-stats-storage.js` | `099ddc6fd41f29c230c3450d529cb8e71bb5e2daab16fa1f52ab447870d9dea6` | `2051ed8bc442522f78ffddbd96b949653f954df883fed23fbd1fc7df61c7d0a3` |
| `your-stats.js` | `ce90ce8dcc60fa11525e026d079683bb91c91378c1f8291c007a748e9f05410e` | `fd98129310a3d8653f1517370b53c65d6087b2b4d9abf438313a27eb0386db60` |
| `content/native-memory-probe.js` | `a75683583103f9abf4c0deb2463eae510fbf61c02ddab344cf3bf67aa4d20df2` | `eed3731523545a88a11cf1e1298ddfd6fad4fe9f266d1af26bff2b9e64b2d1bc` |
| `background/features/background-native-memory-probe.js` | `1a64e4488ad59c1a152246f353dfc4f1bc2758f38e7dda002af0f84af3446fd4` | `5c80fa94503952099fa59443a3d82803170ed2f539b39ffffff469ed52002695` |
| `content/persona-reader.js` | `32846e934a4c94917daffb46e24f1c1b7dc0f3dc499177988443facfb78e3f9b` | `bfd2fd4bcf9d4afa87d9e7ba7defacad4da327671ac50aa4bcc9a8efd0d2f554` |
| `content/persona-full-backup.js` | `2d87a68041eeefd56bf7668b7d83c98df8b99b09e60f0c2af375546759dafaac` | `a9f095cd86cf65066da9d7498d9637feaa76129aa4b06565f33210a994414676` |
| `background/features/background-browser-tabs.js` | `8a6fe5fc4cd4819f5946897a3b24704ca711328e97d740fe316131637e306e6e` | `a30c53756305b53001585ea8317e9dd177c71c4864659099a72aeb049fa078b4` |
