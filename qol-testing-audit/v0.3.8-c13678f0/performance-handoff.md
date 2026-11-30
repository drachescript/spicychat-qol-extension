# QoL v0.3.8 — Android performance follow-up

Evidence: Android 0.1.59+137 / QoL 0.3.6, November 29–30. The exact 0.3.7 baseline already has blocked-ID sets, incremental card collection, dirty tracking, stable-pass skips, filter chunking, lazy managers, and Android message-lane pacing. This patch makes narrower changes and does not establish an improvement in actual device latency.

## Android project handoff
- Review native storage projection/serialization on background/resume. The 4,911,828 ms wall-time sample crossed an app suspension; separate elapsed time, active processing, queued wait and lifecycle transitions. Do not interpret it as CPU time.
- Check per-key storage read payload size and bridge queue behavior. Preserve native private storage, verified exports and compatibility; use bounded record reads rather than indiscriminate full database transfers.
- Retest virtual tabs separately (disabled in source recordings). Verify current bundle, Android bridge, idle capability gating, report export and navigation.
- No native APK files have been modified by this patch.

## Automated testing handoff
Run equivalent native-disabled vs QoL-enabled fixtures and baseline vs new build for Home, favorites, recommendations, long chat, Settings, and native export. Use 7,539 synthetic blocked IDs, 8,000+ archive records, 600+ favorites, recycled React cards, native pagination, language visibility and immediate blocks. Measure visible-route long tasks, input delay, wall time and yield time separately. Test forced filter during an in-flight pass, SPA route changes, disabled feature cleanup, bridge read rejection, manual support history clear and confirmed export.

## Pending shared runtime work
- Validate filter slicing and coalescing in a real browser; further reduce layout reads and button scanning only with a reliable mutation contract.
- Compare long chat runs; no broad message-lane rewrite without controlled evidence.
- Settings: quantify remaining duplicate reads, lazy manager/DOM cost and active-site competition.
- Earlier backlog: Research Export checkpoint hydration/write batching and metadata retries, Bot Backup incremental worker scheduling/cancellation, native dislike/rating readback and failure classification, remaining Stats discovery/action coverage, token optimizer, legacy suite and ownership/default discrepancies. These are not resolved by this patch.

History reduction from 107 to 37 is consistent with the old verified-export checkpoint clearing path; manual clearing is not established. The new behavior retains Android history on export, while desktop verified-export behavior stays unchanged. Retention bounds remain in force.
