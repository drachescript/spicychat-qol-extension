# Android runtime compatibility

Android shares QoL extension modules but uses a native WebView host for storage, navigation and platform services. A loaded bundle and a responsive document do not establish that the QoL runtime is ready.

## Shared runtime behavior

- Retry only the initial state read for known transient storage failures, with three bounded delays (350, 900, 1800 ms). Revalidate foreground ownership before another attempt. Do not treat failed reads as empty settings or replay migrations/writes. An exhausted, pre-initialization transient read failure allows one retry on a subsequent foreground transition. Other startup failures are not blindly retried.
- `DS.getRuntimeStartup()` and the lightweight diagnostics report `failureKind` alongside `stage`, `errorType` and `failedPhase`. Allowed values: storage-busy, storage-unavailable, storage-timeout, settings-projection-incomplete, foreground-required, other. No raw exception strings, identity data or chat content are added.
- Android uses the existing verified-chain in-memory history exporter rather than the desktop private IndexedDB checkpoint handler. The fallback stops on navigation/foreground changes and, for very large mobile captures, at a page boundary after 20,000 raw rows or approximately 16 Mi UTF-16 code units of message text. This is a conservative safety bound, not a native limit, and partial captures require explicit confirmation. Do not advertise durable resume until supported. Desktop is unaffected by this bound.
- Export preview is read-only and does not take keyboard focus. Direct Copy tries within the user gesture; if asynchronous full-chat Copy fails, the already retrieved capture can be reviewed and copied from the modal without fetching history again.
- The automatic Persona scheduler rechecks late-mounted fresh-chat controls in a bounded route-specific window. Manual interactions and changed routes win; saved conversation identity is not treated as a fresh greeting.

## Native adapter requirements and open integration work

1. Initial authoritative settings reads need bounded native admission retries, including after resume/handoff. Return an explicit failure/cancellation result (never an empty successful projection), preserving the exact category. Avoid duplicate initialization and unrelated full-store reads. QoL retries are already bounded; coordinate the combined budget.
2. The native diagnostics snapshot should include the existing startup `stage`, `failedPhase`, `errorType`, `failureKind` and the retry count. Missing runtime counters are unavailable, not measured zeros. Verify that a responsive document with a failed runtime is not marked ready.
3. Provide a reviewed account/conversation-scoped durable native adapter for the existing `DS_CHAT_EXPORT_CHECKPOINT` contract before enabling resumable mobile API captures. Preserve revision/lease semantics, exact message chain verification and explicit clear confirmation. Keep private pages local, no automatic upload. Until then the QoL mobile compatibility path is intentional.
4. Verify native clipboard behavior after asynchronous full-chat retrieval. If WebView permissions prevent direct copy even on the explicit Copy button, implement an app-owned, explicitly authorized clipboard adapter with a verified outcome and no logging of clipboard text. Do not advertise an unsupported operation or infer success from an accepted request. Verify actual file save byte counts separately.
5. The native floating QoL settings button can overlap the export dialog. Adjust native overlay visibility/placement during modals without hiding it permanently. Verify export opening while the composer is focused dismisses the keyboard without submitting or losing drafts.
6. OS low-memory exits, package-update exits and renderer crashes are separate outcomes. Investigate process pressure independently of startup. Retain the existing lightweight Inspector diagnostics, no new periodic sampling, polling, network traffic or forced reproductions.

## Testing

Use the device's normal saved settings when testing:

- Cold launch and resume while a storage projection is busy.
- Automatic Persona assignment in a fresh chat and an existing conversation.
- Copy and JSON Export, including file contents, clipboard results and keyboard focus.
- Navigation away during export and an explicitly partial large-chat capture.

Compare startup and read failure categories as well as elapsed time. Use existing diagnostics.

See [Shared capabilities](SHARED-CAPABILITIES.md) for operation flags and [Inspector diagnostics](INSPECTOR-DIAGNOSTIC-CONTRACT.md) for measurement semantics.
