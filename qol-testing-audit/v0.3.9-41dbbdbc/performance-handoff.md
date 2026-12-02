# December 1 follow-up

- Fresh Research Export skips redundant empty checkpoint reads only following committed clear under an acquired exclusive Web Lock. Resume and fallback retain established checkpoint checks. Native request pacing and verified download recovery stay intact. Cache hits skip unnecessary local pacing waits.
- My Creations toolbar updates are idempotent; QoL sorting resets only QoL-owned order styles. Async hydration is guarded against user changes and navigation.
- Generation usage tracker is warning-only by default at 90% of known local plan ceiling or native restriction. Detailed always-visible mode is a separate preference. Tracking continues while hidden.
- Retry a transient local summary read once, not native generation or writes. Guard account-switch and stale summary results.

## Pending evidence

Run a fresh export with the tab hidden for a controlled interval; compare retrieval/worker/assembly/verification timestamps, checkpoints and startup freezes. Measure My Creations layout shift with matched QoL-on/off workloads. Capture sanitized quota storage error names and check cross-tab account transitions. Do not introduce quota-consuming diagnostic requests. Android and actual site verification remain separate.
