# QoL v0.3.38 — export reliability and backlog maintenance

## Local export permission

The first supported API capture asks whether resumable message pages may be
stored locally. A separate extension-origin IndexedDB database stores only the
device-wide permission choice. It is not part of the ordinary settings store,
portable backup schema, or cloud sync. A denied choice persists until explicitly
changed in Chat export settings. Revocation denies new accesses and aborts active
checkpoint transactions; it does not delete already saved captures. Use the
separate reviewed Clear all saved exports control to delete them.

Platforms that do not expose the desktop checkpoint adapter continue to use the
existing bounded in-memory API exporter. Denying local storage also uses a bounded
in-memory exporter, with a partial-history safety limit rather than risking an
unbounded renderer allocation.

## Optimized history

The ordinary comprehensive JSON export remains available, with additive evidence
for explicit native special-message roles, OOC coverage and verified positions.
Unknown message roles and unavailable content are not assigned fabricated types.
Native counts remain advisory. Optimized output requires a verified active chain,
including all identifiable rows, with a matching account and conversation.

The disk-backed optimized path indexes IDs, fingerprints, lengths and selection
flags rather than retaining every message body. It reads the exact saved revision
again during output generation. Full, recent, range, new-only, incremental and
character-budget modes are available; an open-ended range such as 101- selects the
remaining verified messages. Bot-only output never advances message checkpoints.
Optional definition metadata and Persona fields must be selected separately.
Disk-backed character savings are estimates relative to the original text export.
The clipboard/Blob path is bounded to four million characters. Direct file
streaming requires a browser File System Access picker; where unavailable,
select a bounded range or use the original backup exporter.

Numbered parts are available for verified memory-backed captures. Part preparation
uses the selected mode and splits across complete message boundaries, splitting an
individual oversized message only when necessary and marking the continuation.
The part character limit is independent of the single-output budget. A checkpoint
advances only when all prepared parts are successfully copied in order. On
interruption, prepare again; no part queue is uploaded or persisted. Disk-backed
histories still use explicit ranges or directly streamed files, not the numbered
clipboard-part queue.

## Recovery

Only an unpublished stage with a different authenticated head may be replaced
automatically. The previous active checkpoint must be independently complete, the
new head must be corroborated, and the exact stored stage revision must match.
The replacement transaction touches only the obsolete staged pages; the prior
active capture remains until a complete replacement is independently verified.
The published previous snapshot can then be promoted atomically using the
existing recovery mechanism. Explicit audits, boundary repairs and uncertain
stages retain the review flow.

An in-memory capture differentiates route identity changes from foreground
ownership changes. One fresh in-memory retry is allowed after foreground ownership
returns, only with the same verified account, exact conversation route and route
epoch. No bodies are joined across ownership epochs. Android WebView foreground
ownership and process termination still require APK-side verification; this is
not a durable Android pagination adapter.

## Research Export and private Persona organization

Discovery cache reads are grouped into bounded read-only transactions. Missing
records are not substituted for failed reads. Explicit refresh/fresh runs and
native pacing are unchanged. Actual speedups require a new recording.

Folder order now uses a device/account-bound acknowledgement of observed local
and cloud snapshots. Conflicting changes are retained locally with a review
message; an explicit re-share after observing the remote order can resolve the
conflict. The authenticated Persona library wire format is unchanged; its
revision/archive exchange remains append-only. This is local observed-baseline
reconciliation, not a new global record-level tombstone format for all remaining
stores. Existing scanner, For You and Persona correction causal migrations are
unchanged. Older linked clients may still use timestamp-based folder order
behavior, so update both clients before relying on the new conflict guard.

## Local RP analysis

Expanded explicit correction and attribution cues remain finite, rule-based and
local. Fictional roleplay dialogue is not used as an explicit real-user preference.
Historical evidence is preserved; changed interpretation becomes available during
new analysis or targeted reanalysis. Unknown, conditional and contradictory
preferences remain ambiguous. No private message text or preferences are sent to
Inspector, external AI services or Archive.

## Verification boundaries

Focused local tests exercise optimized selection, exact output character counts,
part splitting, stale row rejection, consent transitions and failure injection,
obsolete-stage comparison, discovery read failures, folder order reconciliation,
local RP clause interpretation and explicit message types. Browser-authenticated
capture, multi-device cloud reconciliation, Android WebView background/recovery,
Inspector performance and actual file/clipboard handling require live testing.
