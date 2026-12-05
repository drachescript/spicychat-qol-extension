# QoL performance and resource saving

## What users can configure

Open Settings → Advanced / Compatibility → Performance. Normal, Adaptive, Aggressive and Maximum continue to use the existing QoL scheduler. Existing manual controls remain independent. The new **Resource saving (experimental)** group offers system fonts for ordinary page text. It changes rendering only; it does not block font downloads. Use the existing animated-image and chat performance controls separately. Nothing is automatically enabled by this update.

**Performance profiles for specific chats** accepts one line per exact UUID, for example `chat 00000000-0000-0000-0000-000000000000 maximum` or `bot 00000000-0000-0000-0000-000000000000 adaptive`. Replace the example UUID with your own. Conversation rules override chatbot rules; the last duplicate rule wins. Invalid lines are ignored. Removing the rule restores the global configuration. These are local preference rules for pacing, not full feature allowlists or an account-specific research identity. They do not change the global feature switches. Existing emergency performance protection is preserved.

## Existing architecture and improvements

| Page/workload | Immediate / preserved | Deferred or avoided |
| --- | --- | --- |
| Home, Favorites, Recommendations, Discovery and Search | Native navigation, existing card filtering and protections | Card workflow only when needed; shared Discovery cache remains intact |
| Chats | Saved/opened evidence, native history and search | Existing optional organizer and listing tools follow demand |
| Individual and group conversations | Native composer, message identity, early generation/quota capture, draft safety, existing protection | Selected visual and search modules wait during the existing startup quiet window; identical history evidence does not restart visual metadata work |
| Story Mode | Native Story controls and history | Optional Story reading layout loads only on demand |
| My Creations, editors, public profiles | Existing explicit editor actions, backup/import verification and native controls | Independent bulk input and Lorebook suggestion modules load when requested; creator and profile tools retain their existing route checks |
| Settings | Core controls and settings storage | Existing lazy feature panels, collapsible sections and on-demand archived changelog |
| Internal workers, Research Export | Existing worker ownership, native readers, checkpoints and critical completion delivery | Preserve dedicated-worker route restrictions; hidden cosmetic work is not required for a worker |

The full extension is the implementation baseline. Custom Lite packaging should derive its selected asset graph from it. No new routine native request, general network blocker, broad mutation observer or recurring diagnostic loop was introduced here.

## Reading diagnostics

The opt-in Performance Diagnostics setting adds cumulative sampled counters for the existing metadata observer: fetch clone count and synchronous clone time, fetch body-read wall time (including wait and parsing), XHR reads, synchronous normalization/processing time, and parse failures. Snapshots are sent on existing relevant responses at most once per 30 seconds; they can lag the last response. They are not browser-wide totals, and overlapping phases must not be summed as exclusive CPU time. Existing storage counters separately measure queue wait, cache reads, durable ledger work, writes and round trips. Requested model, returned engine, explicit actual model and generic model hint remain different fields.

Long tasks are grouped using the observed document visibility timeline, with an unknown group for tasks before observation or across a recorded transition. Event delivery may itself be delayed; this is not direct process, OS or compositor instrumentation. An overlap with QoL is not proof that QoL caused the task. Header observation counters distinguish missing account header, unrecognized label, conflicting recognized labels and a recognized native label. They do not provide a fallback research tier or change attribution to a request.

## Still requires live research

A global startup admission queue, whole-browser pressure attribution, exact native resource download blocking, full Research Minimal capability allowlist, broad cross-workload arbitration, native virtualization, and host-side Android changes are not included. Use read-only equivalent-condition comparisons and explicitly approved research workflows; do not generate messages for ordinary regression testing. Preserve the Driver's native workflow, cadence, cooldowns, ownership, checkpoint and verification gates. Keep generation capture and quota research independent.

For Android, include both changelogs and the moved optional assets in the host's bundled-file and dynamic-module handlers. Confirm that retained WebViews resume optional modules when foregrounded. No Android host changes are included in this package.

## Cloud Sync and database usage

Cloud Sync is optional. Existing per-device directions and selected settings remain unchanged. In Settings → Account & Sync, **Upload timing — only after changes** gives blocked bots a default two-minute quiet period, other saved lists a default one-hour quiet period, and general settings a 30-minute quiet period. Each list's delay is independently configurable (2, 5, 15, 30, 60, 180 or 720 minutes). The periodic remote-check interval is a separate choice: manual checks, 30 minutes, 1, 3, 6, 12 or 24 hours. Existing configured intervals are preserved; new defaults still check every 12 hours. A local change may require a remote read for safe conflict resolution or list merging. The current server has one shared download feed: different local upload timings are not independent server download streams. A faster check on a receive-only device increases cloud reads. Local pending setting deltas and list journals survive a suspended browser worker. During an explicitly reported daily D1 limit, requests wait until after the next UTC reset with a small randomized delay; other 429/5xx errors honor Retry-After and back off. Local changes are retained. Manual sync does not bypass an active backoff. This is client-side mitigation, not a proactive account-wide D1 budget guard. Android needs a corresponding host-side sync service update; the new timing controls are hidden on older hosts.

### Server audit still needed (no production SQL or deployment in this update)

Obtain the currently deployed Worker source and schema/migrations, not an old setup ZIP. Cloudflare D1 Insights can report the expensive query templates and cumulative rows read/written. Inspect query plans for device-token authentication, account/revision delta lookups, chunk and saved-list retrieval, cleanup, and link-code checks before adding indexes. Verify actual `meta.rows_read` and `meta.rows_written`, including indexes and writes. Do not assume a missing index solely from aggregate row counts. A guarded authenticated revision-only endpoint and separate list cursors could make fast blocked-list downloads substantially cheaper, while keeping the existing `/v1/sync` contract for old clients. The account-wide free quota is shared across D1 databases: use external account analytics and a persistent, concurrency-safe budget gate outside the metered D1 database, with reserved headroom, UTC reset, bounded retry advice and no public caching of private values. Account for analytics lag and concurrent requests. No data, removals/tombstones or history should be deleted to reduce read usage.

The existing idle reader now checks whether any enrolled daily task is actually due before probing protected research tabs or requesting native account evidence. It still checks workload ownership, account identity, permission and interruption before every actual native workload. No extra native requests were added.
