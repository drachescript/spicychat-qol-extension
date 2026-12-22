# For You and shared scanner

## Onboarding
Quick onboarding prioritizes saved signals and available local or synchronized metadata, followed by a bounded batch of up to 20 missing public records. The staged option continues into lightweight metadata enrichment and deep history using the existing checkpointed scanner. Deep history is not required before ranking. Manual requests use adaptive pacing; rate-limit and retry controls still apply.

## Discovery and privacy
Recommendations exclude chatbot IDs already visible on the native page. Candidate retrieval uses an independent public catalog sample. Profiles can opt into learned-topic native catalog queries and separately opt into sending bounded public topic words to Archive (requires the existing Archive setting). Those lookups are bounded samples, not a full scan of the catalog; no private conversation records, ratings or message counts are sent to Archive. Strict explicit interests and soft avoid tags are optional. Not interested excludes a chatbot without teaching negative affinities. Profile feedback remains local unless the existing separately opted-in encrypted private sync is enabled.

## Performance and verification
The provided Home captures showed 12 of 12 QoL candidate cards duplicated in the native listing in each of two captures. Native listing candidates are no longer used as recommendation fallback. Background updates are deferred while users browse below the recommendation section. My Chats sidebar and premium cleanup are throttled. Idle duplicate Dislike helpers with confirmed current ownership and no active job can be removed without retrying uncertain writes.

Scanner traces include numeric task/request/checkpoint timings, cache decisions, scheduler waiting, candidate ranking and first personalized display. Partial scanner snapshots use existing encrypted sharing with coalesced background scheduling. First encrypted scanner transfer timing ends on a successful acknowledged upload or applied download; bytes measure encrypted payload size rather than total network traffic. Existing enrollments without a start timestamp time from their first observed attempt.

Production Cloud Sync, native rating confirmation, physical Android, and the reported 160k-message Firefox full-fetch failure require live verification. The archive timestamp contract remains capability-gated. Package validation does not establish browser runtime behavior.

## Stable recommendation browsing

Public catalog samples can be reused between tabs for up to ten minutes, with per-row freshness retained. Automatic results and private profile changes queue an Apply new recommendations action rather than reordering existing cards. Invalid, blocked or duplicate native listing cards are hidden without moving the remaining cards. Strict-interest profile suggestions require user confirmation.

The private For You reconciliation path also runs opportunistically on eligible verified foreground pages, subject to the existing separate private consent, configured interval, direction, account and conflict checks. Android host support and unattended background execution are separate requirements. New Archive content-change pools are queried only if explicitly advertised by the manifest; unavailable data does not turn into creator-edit dates.


## Inventory and timing

Manual scanner slices can use their configured request budget (up to 24), subject to the time, account and resource guards. Adaptive pacing measures time between request starts; native response time already spent is not added again as a fixed delay. Background pacing remains conservative. Read-only inventory checkpoints flush every three pages or two seconds when processing continues, and at normal slice completion or interruption; an abrupt process termination may replay uncommitted pages.

Recent complete per-chatbot conversation lists may be reused when the native outer inventory seed and first saved inner row agree on the conversation ID, explicit head ID, native activity timestamp, message counter and Persona ID. Cache age is limited to 15 minutes for manual jobs and 24 hours for automatic jobs. Changed or missing evidence forces a native read. Edits or removals in older conversations that do not affect the seed may only be detected at the next full refresh. No message contents are stored by this cache.

## Inspector compatibility

Existing scannerSchema 1 events retain their original fields. Optional additions to scanner-ranking-end are candidates, eligible, evidenceRows, positiveFacets (counts), profileReady and coldSample (booleans), and rejections (fixed reason-code to count map). scanner-first-recommendations includes firstCardsMs as well as firstRecommendationMs; the latter requires at least one card with a positive recommendation reason. scanner-request-end includes rows when observed, and scanner-wait distinguishes plannedWaitMs from actualWaitMs. scanner-sync-end includes firstSyncMs only on the first acknowledged private scanner transfer and bytes when measurable. No private names, keywords, IDs or contents are emitted. Inspector readers may need a matching optional-field projection update.

The December 21 Inspector capture established zero ranked recommendations in 18 operations, but did not retain candidate rejection reasons. The initialization error and fixed inventory sub-budget were confirmed in source. Native recommendation eligibility, live timing improvements and cross-device transfer remain to be verified with the updated extension.

## Deep history page recovery

The statistics database (schema 3) retains one unfinished history checkpoint per verified account and scanner lane (shared, dashboard, recent). An IndexedDB transaction saves each successfully processed page and its continuation together. The journal contains message identifiers, parent links, roles, timestamps and compact numeric statistics, but not transcript text or media URLs. It stays local and is not included in private sync. A terminal checkpoint is removed only after the aggregate statistics and outer inventory position are saved.

On resume, the scanner restores the compact measurements and checks the first native history page against the stored digest before continuing from the saved cursor. Changed heads, conversation identity, inventory marker or generation evidence invalidate the old continuation. Older edits that do not affect those markers may require a full refresh. An interrupted transaction may replay its last uncommitted page. Existing completed statistics remain intact. The pre-upgrade in-memory accumulator cannot be recovered by the new journal. Explicit statistics reset removes the corresponding journals.

Restart, terminal-write failure, account/lane isolation and aggregate parity are covered by fresh-process regression fixtures with simulated durable storage. Native IndexedDB durability and APK lifecycle behavior still need live verification.

## Incremental enrichment and private profiles

The deep-history task can reuse complete per-bot inventories from the same scanner job. Successful observed native mutations and generation/clone receipts identify conversations for subsequent bounded incremental history passes when automatic history scanning is enabled. Unknown mutations still depend on periodic reconciliation. Verified user-message lower bounds are published after completed histories without summing cloned message counts.

Profile signal exclusions are per chatbot and signal; recommendation exclusion and explicit feedback remain independent. Inferred-topic categories use local evidence, and opted-in public topic discovery caches bounded results. Archive date categories require matching timestamp evidence and do not substitute scan dates for native or detected changes.

Private For You snapshots retain the small encrypted version-1 format. Larger data uses a compressed version-2 manifest and individually authenticated chunks, with account-bound encryption, revision-checked replacement and bounded decompression. Upgrade all linked devices before using large snapshots. Desktop alarms request sync from an existing verified tab without opening helpers; an unavailable tab, missing consent or account mismatch prevents transfer. The deployed Cloud Sync server and Android host still require compatibility verification.

## Native feature evidence and generated profiles

Existing deep-history reads project numeric Rulebook and Story Moment state evidence, explicit per-message Persona UUIDs and historical server model hints. Only explicit message-level Persona IDs contribute to the additional per-Persona usage lower bounds. Historical model hints do not establish the actual serving model. Counts survive durable checkpoint replay and remain account-local; no Rulebook text or journal contents are stored by the numeric projection. Older checkpoints remain readable and can have missing metadata.

Normal native Memory reads are observed only when the device has enabled deep-history collection, an authenticated account and matching conversation are verified, and the device is not receive-only or disabled. The most recent observed first page per conversation is retained (up to 2,000 conversations). Counts are not a complete Memory inventory. No extra requests are made. Local statistics deletion clears these observations.

Linked histories may retain native message IDs, roles and timestamps locally (up to 5,000 records per conversation, selected only from explicit clone receipts). When every retained history in a linked group has complete, consistent ID evidence, repeated native IDs are counted exactly. The count after known overlap is not a guarantee of unique inherited messages if native cloning rewrites IDs. Longer histories and older captures without ID evidence retain conservative lower bounds. No message text or IDs are included in the existing encrypted scanner projection.

Global profiles can opt into automatic creation of up to five distinct, strict-interest profiles from repeated local evidence. Suggestions use distinctive tags and title terms, exclude rejected or already-generated interests, and preserve existing exclusions. Automatic creation does not select a profile, overwrite a profile, or initiate public topic requests. Users may also generate another bounded batch manually.

### Recommendation profile refinements

Preferred tags, excluded tags and soft-avoid tags are stored separately from keyword interests/dislikes. Multiple Persona associations use stable native UUIDs and the greatest verified usage lower bound per chatbot, not summed cloned histories. With no Persona selected, usage is account-wide. Explicit tag preferences remain usable even for neutral capability tags. Native listing tag/definition-size filters are applied independently, and unavailable size metadata cannot establish a match. Public-index greeting and scenario evidence is optional; scenario requires explicit public-definition evidence. Raw greeting/scenario text is not added to private scanner sync payloads. A native Favorites heart supports individual add and remove operations, with independent Favorites checks before and after the change. Unconfirmed writes are not retried. Explicit personality preferences support prefer, okay with, soft avoid and exclude; exact tags are stronger evidence than bounded, explicitly public definition text. These preferences travel with existing private profiles. Live authentication, the individual removal request and Android bridge behavior require verification.
