# Research Export analytics contract v1 (QoL 0.3.21)

This additive contract keeps the existing `ds-chat-memory-character-research-v2` ZIP manifest, paths, raw message chunks, character definitions, Memories, Rulebook state and OOC data. A consumer may continue importing the old format. `manifest.analyticsContract = "dsq-research-analytics-v1"` identifies the new projection. Older files without it remain supported; absent fields are unknown, not zero.

## Archive coverage

- `manifest.runId`, `part`, `files` (paths, byte counts and CRC32) identify parts. Keep every required part and validate each file. A part alone is not a complete archive.
- Full Export `summary.exportMode` remains `incremental-changed-conversations` for old readers; `requestedArchiveMode` distinguishes `fresh` and `incremental`. Read `previousArchivePartsRequired`, `githubRemoteOnlyIds`, `incompleteConversations`, selection and finalization metadata before asserting coverage. Fresh requests a new collection; it is not a guarantee of complete native history or definitions.
- Speed `summary.exportMode = messages-only-speed`, `snapshotId`, `fromConversation`, `throughConversation`, `selectedConversations` and `completeSnapshot` describe observed catalog coverage, not independently verified history completeness. No character definitions, Memories or Lorebooks are requested in Speed mode.
- For incremental imports use scoped run/part provenance and stable conversation/message identities. Do not overwrite a retained message version or definition with a failed/unknown refresh. Identical IDs do not guarantee identical contents; compare exact content and revision evidence. A missing conversation is not proof of deletion. Do not transfer private exports automatically.

## Per-conversation analytics

`conversations/<conversation-id>/conversation.json` retains legacy `history.expected`, `retrieved`, `complete`, `countWarning`, `sync` and raw API metadata. New `history.evidence.schema = dsq-research-history-evidence-v1` contains:

- `nativeCounts`: list `message_count`, list `num_messages`, history `num_messages`, chosen `expected` and its source. Nonnegative integers including zero are valid. `null` means unknown. Numeric strings with digits are accepted.
- `retrievedRows`, `retrievedUniqueMessages`, `duplicateRows`, `invalidIds`, `nativeMinusRetrieved` (signed, or null). Negative means more retrieved unique IDs than native reported; positive means fewer. Native counts include regenerated/deleted messages and are advisory. Neither sign estimates deleted or regenerated messages.
- `observedRoles` (`user`, `bot`, `other`) and `observedAlternatives` (`explicit`, `explicitNonAlternative`, `unknown`) count distinct retrieved records only, not all alternatives ever generated. `observedPredecessors.notInSnapshot` counts distinct referenced IDs absent from the snapshot, not confirmed missing history.
- `pagination.status`, `terminalEvidence`, `pages`, `syncMode`: observed terminal, retained checkpoint (not a full reread), incomplete/reused, or unverified. Legacy `complete` is a source claim, not independent completeness; `independentCompleteness` is always `not-established`.
- `orphanedCheckpointMessages` counts locally retained orphan records, not proven deletions. Their content is not added to current-history chunks.

The compact projection is calculated only during explicit export from already retrieved data. No additional analytics history fetches are performed. Normal retrieval may continue when a short page explicitly references older history; this is a pagination correction, not a diagnostic scan.

## Model evidence

Existing `generation-metadata.json` schema remains `dsq-research-message-evidence-v1`. Each row uses exact conversation ID, message ID, creation timestamp and recorded predecessor when available. `requestedModel`, `responseEngine`, `serverModel`, `actualModel` and `toolkitModel` are distinct. `provenance.sources` identifies the account-scoped durable ledger and/or a scope-tagged local cache whose scope matches the verified account or a known alias. No scope hash is included in individual evidence rows. A conflict flag must remain a conflict, not a model selection. A requested/response disagreement is not proof of fallback or routing cause. `routingCause` stays unknown. Toolkit labels are historical hints rather than native engine evidence; current selection is not used as a backfill.

## Definitions and revisions

Existing character files may be referenced by several conversations and parts. Linked Lorebooks/Rulebooks and their field availability/revision metadata are preserved as observed. No version is fabricated when the native source omits it. Cross-character definition deduplication should use an exact canonical payload/revision key, preserve association and historical versions, and distinguish unknown or failed reads; it is not part of this schema revision. Existing raw JSON is authoritative; analytical summaries are derived.

## Integration and privacy

Manual import of ZIP parts is supported. The external Research Analyser can index the additive projections instead of parsing every message on repeated analyses. There is no direct delivery endpoint in this release; any future delivery must be explicitly configured, authenticated and private. No new background analytics, network requests, periodic scans, or automatic changes to Discovery, folders or Persona rules are introduced.
