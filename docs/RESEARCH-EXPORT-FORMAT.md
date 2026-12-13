# Research Export format

The existing ZIP format is `ds-chat-memory-character-research-v2`. The manifest's `analyticsContract` value `dsq-research-analytics-v1` identifies the optional analytics fields. Older exports remain readable.

## Archive parts

`manifest.runId`, `part` and `files` identify the run, part and file checksums. Keep all required parts. Full Export uses `summary.exportMode = incremental-changed-conversations`; `requestedArchiveMode` distinguishes fresh from incremental. Check `previousArchivePartsRequired`, `githubRemoteOnlyIds` and `incompleteConversations` before importing. Speed Export uses `messages-only-speed`, `snapshotId`, `fromConversation`, `throughConversation`, `selectedConversations` and `completeSnapshot`. Speed does not retrieve character definitions, Memories or Lorebooks.

## Conversation files

`conversations/<conversation-id>/conversation.json` contains history counts, completion state and synchronization information. The optional `history.evidence` schema is `dsq-research-history-evidence-v1`:

| Field | Meaning |
| --- | --- |
| `nativeCounts` | Counts reported by native list and history responses, with expected-count source |
| `retrievedRows`, `retrievedUniqueMessages`, `duplicateRows`, `invalidIds` | Counts from the retrieved records |
| `nativeMinusRetrieved` | Signed difference, not a deletion or regeneration count |
| `observedRoles`, `observedAlternatives` | Roles and explicitly observed alternative status |
| `observedPredecessors.notInSnapshot` | Referenced predecessors not present in this snapshot |
| `pagination` | Terminal evidence, page count and sync mode |
| `orphanedCheckpointMessages` | Retained local orphan records, not proven deleted messages |

`null` means unknown. Native message counts are advisory. The legacy `complete` flag is a source claim; independent completeness remains `not-established`. Raw message chunks and exact message versions are retained separately from the analytics.

## Generation metadata

`generation-metadata.json` uses `dsq-research-message-evidence-v1`. Match records by conversation, message ID, creation time and predecessor when available. `requestedModel`, `responseEngine`, `serverModel`, `actualModel` and `toolkitModel` are distinct. `provenance.sources` describes the matching account-scoped ledger or local cache. Preserve conflicts and unknown values. A requested/response disagreement is not proof of why a model was routed. Current model selection is not historical evidence.

### Import and observation provenance

The Research importer accepts both `local-cache-matched-message-conversation-date` and `verified-account-local-evidence-matched-message-conversation-date` sidecar sources under `dsq-research-message-evidence-v1`. Exact conversation, message, timestamp and available previous-ID checks remain required. Imported Research observations use the additive origin `imported-research`, with `sourceOrigin` retaining the original origin where known. Chat Export and the historical display recognize this origin. Requested model, response engine, explicit actual model, server hint and Toolkit hint remain separate. Original `modelResponseObserved` describes historical evidence, not a fresh native generation. No quota or generation event is created on import. The Research Export preserves bounded observation details and sets `observationCoverageIncomplete` if its merged observations exceed the existing 64-observation bound. See [Shared capabilities](SHARED-CAPABILITIES.md#historical-model-evidence) for the separate portable backup contract.

## Definitions and imports

Character, Lorebook and Rulebook definitions may be shared across conversations or parts. Retain observed associations and revisions. Do not replace a known definition with a failed or unavailable refresh. Match exact payloads and revisions before deduplicating. Raw JSON is the source of truth; analytics are derived.

Exports may contain private chats, Memories and Persona information. Import ZIP parts manually into a private destination. There is no automatic external Research Export delivery endpoint.
