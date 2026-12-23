# Large chat export

## Firefox and long histories

Full fetch uses the native history endpoint and extension-owned IndexedDB checkpoints with exact conversation and account binding. The reported native message count is advisory: it controls storage strategy, not completeness. Captures enter disk-backed mode at 20,000 reported or retrieved messages, or an 8 Mi-character retained text budget. Existing completed and partial checkpoints remain readable. Older browsers without Web Locks and Android hosts without durable checkpoint storage still use the legacy path.

Firefox's injected page bridge can miss the first native authenticated request. An exact-route history read may establish the missing observed scope after successful authentication; a rejected response or a different account cannot establish it. The request bridge permits slower pages and falls back to a smaller page size for eligible timeout/oversize errors at the same cursor. Rate limits, account changes, and uncertain checkpoint writes are not bypassed. A new account, changed route, or contradictory chain is not silently accepted.

The large-capture file dialog reads saved pages rather than mounting the entire chat. Firefox generally uses the browser-managed Blob download rather than a direct writable file picker; compressed export is preferable for very large files when available.

## Incremental Speed Research Export

Restore Research ZIP cache accepts previous Speed, normal or merged Research ZIPs. Leave **Speed: export only new or changed chats when a ZIP cache is restored** checked to save only histories that differ from verified archive receipts. Uncheck it to include every conversation. Resume always keeps the mode selected when the interrupted run began.

The exporter checks the current catalog and catches up against saved history, falling back to native pagination when the saved anchor or count no longer fits. It compares the complete retained native message rows against account-scoped archive fingerprints, not just the number of messages. Live caches are separate from archive receipts; a failed download does not mark a history as backed up. Older untouched restored records can be upgraded automatically; re-import existing ZIPs if their original cache rows were already replaced. Enable **Speed: Verify all (check older messages too)** to read all native history pages instead of catching up from the saved anchor. With changed-only enabled, only differing verified histories are written. This may take considerably longer; without a restored ZIP cache, a full snapshot requires confirmation. Resume retains the original verification mode. Native pagination limits still apply; unavailable histories stop the run rather than silently skipping them.

Incremental ZIPs contain whole changed conversations, not just their newly added messages. Their manifest explicitly identifies partial account coverage. Checked, unchanged and ZIP-verified counts are tracked separately and resume from durable progress. A run with no changes completes without downloading an empty ZIP. Keep the original backups or merge them with the new parts using Merge Research ZIPs. Normal Research and Memory backups are not replaced by Speed.

## Regression coverage

`tests/large-chat-firefox.cjs` exercises the production page ingestion, verification and saved graph functions against 160,000 synthetic messages, restoring checkpoints after 80,000 rows and reducing a timed-out 200-row request to 100 rows. Its storage and transport are simulated. `tests/firefox-history-bridge.cjs` exercises the JSON event path with synthetic authenticated responses and an account change.

This is not a live Firefox/SpicyChat validation. The reported 160k conversation's native response shape, actual storage availability, network behavior, and browser download completion still need testing on that installation. Inspector's export error kind, page count and checkpoint preflight reason help distinguish these failures without providing private chat content.
