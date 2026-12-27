# Reliability and verification — 0.3.37

Public catalog metadata is now projected exclusively from independent, current-session public character API checks. Private editor data, definitions, greetings, descriptions, scenarios, examples and historical revisions are excluded. Recheck bots before submitting. Existing local backups are preserved. Public catalog receipts cannot authorize deleting a private archive. Explicit permanent removal requires an exact matching stored revision. Archive administrators should enforce independent server-side allowlists, provenance and visibility, preserve previously known public metadata when fields are omitted, and investigate historical submissions without assuming a historical incident.

LibreTranslate approvals are local and bound to the exact endpoint; redirects are rejected. Re-save and approve the instance following this update. GitHub plaintext backups require an immutable repository identity and private visibility before writes. Re-select and reapprove readable backup settings; existing Git history cannot be retroactively secured by this change.

Raw captured bearer-token page-event responses are removed. Existing browser-local credential retrieval remains; sessions that only expose tokens through native requests may need the native editor handoff. Never retry an ambiguous write.

Manual Only Sync Now journals explicit edits and stops on unresolved conflicts or unjournaled changes. It no longer automatically uploads a full stale snapshot. Encrypted For You reconciliation uses an acknowledged common record-fingerprint baseline with the existing authenticated shard protocol; disjoint edits and absence relative to a common ancestor reconcile, conflicting same-record edits stop. This is not a durable distributed causal tombstone protocol; legacy/manual overwrites and scanner membership deletion remain open. Update linked devices before migrating. Receive-only mode is preserved.

Creation Audit separates incomplete verification from confirmed core issues. Unknown attachments are not missing Lorebooks. Cached owner evidence supplies positive evidence but cached empty fields do not prove current emptiness. Default stays off. Native editor rendering and cross-feature request deduplication require authenticated verification.

Basic scanner sync does not supply historical message timestamps. Enable the existing deep-history scanner task or perform a native history scan to build dated activity without Research Export. Visible Stats now refresh on local background history progress. No invented timestamps or extra private uploads are introduced.

Bulk Lorebook deletion requires review of native confirmations; ambiguous rows stop. Tab cleanup verifies recovery and current URL/window before removal; browser APIs cannot make compare-and-close atomic. Cached chat-export head content is checked but unseen older edits need a fresh capture. Load All Chats alarms survive background worker suspension when the original document is still running. Existing history scanner page checkpoints are retained; exceptional long-conversation starvation and exhaustive failure isolation require further work.

## Handoff
- Android: implement the authoritative DS_BLOCKED_BOT_ADD_RECORDS handler in the host. Older hosts use explicit-addition same-origin Web Locks where supported. Verify large-store expected-record removal, translation approval, scanner activity, and encrypted sync.
- Archive: require server-side public-field projection and investigate historical submission provenance without assuming a leak.
- Inspector: check existing privacy-safe diagnostics and timings using new recordings.
- Chrome/Firefox: verify signed-in Lorebook, Memory, cleanup, audit, manual-only sync, large export and suspension behavior.

Build and focused local regression checks are not live verification. No external telemetry is added.

## Additional local reliability changes

- Quick scanning includes queued history only when the existing Deep history recovery choice is selected. Message days come from verified native history, never from inventory timestamps. This uses the same account-scoped store and scanner. Background progress refresh is deferred while the dashboard is busy or hidden. Encrypted remote usage snapshots still do not contain per-conversation dated aggregate activity.
- The scanner retries explicit unavailable-history or repeated/page-limit evidence once and then marks the affected conversation as deferred/partial. Known valid previous snapshots are retained. Reset or run a new full history scan to retry deferred records; authentication, throttling, cancellation, generic transport and storage failures are not classified as conversation-specific failures. The bounded failure ledger is local and diagnostics contain only reason/count.
- Manual settings reconciliation re-reads complete remote change pages and permits a compare-and-write retry only if every touched remote field matches the local operation or was unchanged. Conflicts, unknown revision history and incomplete journals remain blocked.
- Private For You acknowledgements retain local deletion identities and reject unverified remote resurrection. This is a conservative *local* guard, not synchronized causal tombstones. No new encrypted snapshot wire format or migration is introduced. Explicit matching manual snapshots can establish a new common baseline; concurrent same-record edits still require review.
- Common user block/unblock operations share an authoritative writer. Older Android hosts may use the existing Web Locks fallback where possible; full-list imports, sync and historical maintenance paths still require wider concurrency reconciliation. Android must implement the new DS_BLOCKED_BOT_REMOVE_RECORDS companion operation and verify live compatibility.
- Recent verified owner backups contribute only fields actually present in the rendered editor, including observed empty optional fields. Cached backup verification expires after 15 minutes; fresh checks bypass it. Mixed archive records are no longer represented as owner-editor evidence. No public contribution path receives private editor values.
- Cached chat exports now explicitly label older message bodies as not revalidated in plain text, Markdown, HTML and JSON. Complete freshness for unseen message revisions requires a fresh native capture.

No browser/device lifecycle behavior or server compatibility is claimed as live-verified by these changes.
