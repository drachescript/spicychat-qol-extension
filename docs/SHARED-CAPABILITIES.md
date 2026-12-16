# Shared runtime capabilities

The desktop handlers define the runtime contract. Android can provide equivalent adapters for individual operations. Capabilities describe operations, not devices or subscriptions. The underlying native service remains the authority for native membership and permissions.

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

The existing MAIN-world Favorites request event (`ds-qol-favorites-account-request-v1`) uses `requestId`, `action`, and for `collection-write`, `plan`. The read response includes `schemaVersion:1`, `accountKey`, `ids`, `listIds`, `collections`, `listComplete`, `membershipComplete`, `observedAt`, `status`, and `ok`. The two completeness flags are independent. The additive `collectionListVerified` flag means a validated collection header list was returned, even if some memberships remain unverified. Older replies without this flag only establish the count when `membershipComplete:true`. Preserve partial observations without treating them as complete. Collection count mismatches require readback, not a guessed native capacity limit. Archive is a metadata source only.

A write plan carries `transactionVersion:1`, `transactionId` (UUID), `accountKey`, `collectionId` (UUID or empty for a named destination), `name`, `ids` (1–500), and optional user-selected `maxItems` (1–2,000, default 2,000; callers now send an explicit bound). The official native limits are 60 collections and 2,000 members per collection; a new destination must be refused at 60 collections, and existing destinations must not receive new members beyond the smaller of the plan bound and 2,000. Do not truncate larger historical read evidence. Native adapters must enforce the same bounds, recheck actual collection count and target membership, and return partial verified receipts when capacity stops a pass. A local guard status is not evidence of an observed server response. The existing Favorites identity hash is SHA-256 of `dsq-favorites-native-v1:` plus the observed native bearer identity. Do not mix it with Your Stats account hashes. The shared caller durably saves `pendingPass:{version:1,id,accountKey,collectionId,name,ids}` in the existing version-1 queue before dispatch.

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
  "recordCount": 0,
  "rowsSha256": "<SHA-256 of UTF-8 JSON.stringify(rows)>",
  "rows": []
}
```

`recordCount` must equal the length of `rows`. Derive the verified account key with SHA-256 of `dsq-your-stats-native-account-v1:` plus native ID (UUID lowercased); canonical generation scope uses `dsq-quota-account-v1:` plus the verified native ID as in the existing generation/account implementation. Rows include `accountScope`, `conversationId`, `id`, `createdAt` (epoch ms); optional `requestedModel`, `serverModel`, `actualModel`, `responseEngine`, `toolkitModel`, `previousId`, `modelResponseObserved`, `conflictingModel`, whitelisted numeric generation settings and timing/token fields. `observations` preserves distinct alternatives, model values, settings provenance (`native-request`, `native-response`, `retained-legacy`, `unknown`) and origin (`local-native`, `toolkit-hint`, `retained-legacy`, `imported-portable`, `imported-legacy`). Imported observations retain `sourceOrigin`; `evidenceSourceScopes` records source provenance, not authorization to read another account. A mixed top-level settings provenance is `mixed`. Preserve individual observations on merge. A conflict must not be resolved by guessing or choosing the current model.

Validate whole input account, canonical scope, count, checksum, exact identities and bounds before writing. Merge by conversation, message UUID and creation timestamp. No destructive replacement. Durable import batches may stop partially; report committed progress. The checksum detects accidental corruption, not authorship or signature. Legacy v1 requires a matching account and an explicit canonical scope on every row; unscoped legacy data is rejected and retained in its original file. Current format bounds: 200,000 rows, 128 MiB, 64 distinct observations per version; exceeding a bound stops safely. No chat text, raw tokens, Memory fingerprints or scan journals are included. No automatic upload or ordinary settings sync. Other private recovery stores remain separate; there is no general private-evidence archive in this contract.

Android and SCT can use the same format for explicit same-account import/export. Do not re-label imported observations as locally observed native events or use them as new quota generations.

## Saved Memories

`DS_NATIVE_MEMORY_PROBE` accepts `conversationId`, live `authToken`, optional `appVersion`, `qualityRequested` (strict boolean). The native adapter must verify the exact chat/account and enforce existing cadence, pagination, rate-limit and cancellation rules. Auth is transient. Count-only is manual; it does not read or write comparison fingerprints. Quality monitoring requires an explicit setting and its separate capability.

A complete response has `schemaVersion:1`, `ok:true`, `count`, `observedCount`, `paginationComplete:true`, `savedTokenEstimate` (approximate or null), `comparisonAvailable`, `comparisonStatus`, `baseline`, `changed`, `added`, `removed`, `updated`, and aggregate `quality` or null. `status` distinguishes count-only, success and comparison-storage-unavailable. A partial result is `ok:false`, `paginationComplete:false`, `observedCount`, `status`, with optional HTTP/backoff fields. A complete count remains valid when baseline reads/writes fail. Delta fields are null without a valid comparison. Never replace the baseline from partial pages. Quality flags are heuristics, not verified Memory errors or active context usage. Return only aggregates. Keep fingerprints separately account/conversation-scoped; never store raw Memory text, bearer tokens or unscoped last-result caches. The old last-result key is no longer read/written by this feature.

## Persona Backup

`DS_PERSONA_RENDERED_SNAPSHOT` uses the existing Persona ID and list-evidence hints. The host can render and observe a native editor without using desktop browser tabs. A verified `persona` result contains the matching UUID, actual editor `name`, `highlights`, `avatar`, native limits, observed timestamp, `captureMethod:"rendered-editor"`, and `editorObservation:{schemaVersion:1,kind:"rendered-editor",personaId,hydrated:true,stableForMs}`. Require a stable hydrated form (at least 1,800 ms) and settled attachment observations (`readiness:"settled-observation"`). A timeout, unknown attachment, conflicting list evidence, static HTML or an editor in loading state is partial, not a complete hydrated backup. List evidence is a hint, not proof of attachment identity or absence.

`DS_FETCH_PERSONA_IMAGE_DATA_URL` retains its existing restricted image URL, sender and payload checks. Do not expand allowed origins or include arbitrary private URLs or bearer tokens in backups. Android supplies an equivalent restricted fetch adapter only when advertised.

## Compatibility tests

- Exact Dislike helper job vs ordinary conversation, invalid job identity, paused tab; fresh document navigation and existing native rating verification retained.
- Native capabilities missing, unknown schema, individually enabled operations, omitted desktop feature.
- Model round-trip with conflicting engine/model values and mixed settings provenance, imported origin, exact regenerated version, repeated import, wrong account/scope, corrupted checksum, unscoped legacy data.
- Collection queue with interrupted pass, mismatched account/target, duplicate/out-of-plan IDs, overlapping outcomes, incomplete success receipt and changed collection membership. Use mock native responses only.
- Complete count without quality, baseline read/write error, partial page, missing account; no raw text or bearer tokens in stored output.
- Hydrated editor vs static HTML/loading form, mismatched ID, unresolved attachments, restricted image origin; test native hosts separately.

## S.AI Toolkit capabilities

`content/compatibility.js` reads `data-sai-toolkit-capabilities` and the existing `sai-toolkit-capabilities-changed` event. Schema 1 accepts `version` or `toolkitVersion` and allowlisted feature states. Missing states are unknown; only enabled states defer an overlapping feature. `botMessageColors` and `userMessageColors` control each bubble background separately. `buttonHoverColors` describes button hover overrides, not message backgrounds. If a legacy publisher supplies none of the individual color fields, use `customMessageColors` for both sides. A published false or unknown individual state does not inherit the broad flag. Native Chat Appearance preferences still apply.

Metadata capture remains independent. Only a unique Toolkit statistics block with the matching native message version and no hidden marker is used for display de-duplication or a historical label. A Toolkit label is not an explicit actual model. Settings not shown by Toolkit (including repetition penalty and different observed values) remain available. Imported observations are never new native generations.
