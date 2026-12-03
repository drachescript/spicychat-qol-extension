# QoL v0.3.8 follow-up

Implemented: small read-only legacy index slices and atomic post-download verified-part commits; skip only unnecessary cached Lorebook delay, retain actual request pacing and every full Memory-page commit; run-scoped owner-editor cancellation, source route checks, serial helper reuse, cooperative yielding, cancel list discovery between pages; manual native rating readback, clearer bulk missing control evidence, no new rating POST retry.

Reload existing QoL tabs after the update. Old content scripts lack the backup run ID and fail closed. Cancellation cannot retract an already dispatched native read, and the background poll checks source every 500 ms during editor response. No native creation writes added.

Automated test project: compare 0.3.8 initial vs this build using isolated IndexedDB (real transaction commit/abort), exact native SPA navigation and tab lifecycle, 100+ editor jobs, cancelled queued and running requests, user-owned/pinned/active tab preservation, large checkpoint fixture and verified ZIP parts, native rating UI with unchanged/ambiguous/persisted selection and route transitions. Measure per-operation latency, payload hydration, long tasks, request count. No real-site requests for fixtures.

Remaining: actual browser and Android measurements; deeper listing/long-chat/Settings performance; broader Bot Backup scheduling beyond owner-editor path; further Research Export serialization and metadata retry analysis; remaining Stats coverage, token optimizer, legacy suite, ownership and Context Keeper defaults. Native Android changes belong to Android project.
