# December 1 performance handoff — QoL v0.3.9

Baseline: supplied v0.3.8 Chrome ZIP. Investigate the 12h38m post-bulk-request interval without assuming the cause. The new markers separate local retrieval-loop completion (which includes local packing and pacing), worker queue observation, archive assembly, download verification, checkpoint bookkeeping, local completion, GitHub staging and terminal completion. `lastRetrievalStepAt` is a completed retrieval step, potentially cached, not a network timestamp. Compare with actual HAR timestamps.

Local cooperative yields use MessageChannel when available; committed IDB slices no longer wait on an extra timer. Browser freezing can still suspend work; download polling and native API pacing are unchanged. Existing checkpoint transaction sizes are preserved. No new quota-consuming requests are made. Native message confirmation and history recovery remain separate.

Still open: equivalent hidden/visible export regression, startup freeze profiling, further checkpoint read/write reduction, linked Lorebook network/pacing attribution, My Creations layout shift causal analysis, deeper card performance, storage-error reproduction and cross-tab scope/summary consistency testing. Current changes do not prove the overnight delay resolved. No actual Inspector capture or HAR from December 1 supplied in this turn, only summarized findings.
