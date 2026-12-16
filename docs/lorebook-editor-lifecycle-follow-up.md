# Lorebook editor lifecycle and native import follow-up — 2026-12-16

Status: development patch, simulated browser verification complete; live verification pending.

## Inspector evidence

Source: `spicychat-inspector-2026-12-16T06-09-18-211Z.json.gz` (81,892 retained events). The recording's explicit QoL version stamps identify 0.3.27; this is not evidence that the earlier 0.3.28 background-editor fix failed.

The compact DOM change samples contain 459 additions and 613 removals of `ds-creation-bulk-tools` across 14 page IDs. The most affected document contains 151 removals over 84.847 seconds. These are observed samples, not a complete count of every DOM operation. Five explicit import interruption events report `chip-readback`, `preparing-form`, visible document, `pendingWrite:false`, `previousConfirmed:true`, and no recorded field recovery. The recording does not identify the exact keyword or prove that editor churn caused the readback failures.

## Changes

- Retain the earlier shared creator/Lorebook route-lifecycle fix and hidden-import readiness changes.
- Anchor the keyword toolbar to the stable native keyword field instead of the replaceable text-input wrapper. A temporarily absent input or full chip list does not tear down the toolbar. Mark the injected toolbar as owned; native form and modal remain native-owned. Skip redundant class writes; reuse a toolbar in its existing host. Real route changes and disabled settings still clean up.
- Scope keyword recognition to the native keyword field when present. Preserve exact string and chip-set checks. A full field can have no remaining text input.
- Wait for native mutations with a short-lived observer and a timer fallback only while an explicit native import step is waiting. Use a one-shot task boundary for ready drafts, independent of animation frames and focus. Cap UI recovery at five minutes wall time and maintain an active observation budget; existing checkpoint/lease/watchdog restrictions can stop earlier. Browser freeze or discard is not bypassed.
- Reacquire an input replaced before Enter only when the previous draft is exact and no conflicting text is present. Permit at most two distinct input preparations. Once Enter is dispatched, never repeat it automatically; wait for exact chip settlement. Never infer a successful server write from a chip or modal change. Keep existing chips when only additions are required. Do not repeat a clear operation on an uncertain draft.
- Preserve server receipt confirmation, prior writes, baseline digests, duplicate prevention, cancellation, and existing checkpoint reconciliation. No new API requests, chat/keyword logging, permanent observers, or changes to native API writes.

## Verification

26 earlier simulated Chromium assertions plus 18 additional assertions passed: stable toolbar over 100 unchanged applies, wrapper replacement, absent input, disable cleanup, delayed chip settlement (1.5 seconds), pre-Enter replacement, hidden post-Enter replacement, 12th chip removing the input, cancellation, changed draft rejection, and hidden replacement preserving existing chips with exactly one checkpoint/save/confirmation. These use mock native markup and a simulated document.hidden value, not actual browser freezing or live server requests.

Live check: install the cumulative replacement files on the matching development source and reload the editor once. Observe the same open entry while switching tabs, then run an approved Replace or Merge import, background it, and return. Verify a single confirmed write per entry, no duplicate additions, no repeated toolbar removals while the native field remains mounted, and exact readback after an input remount. If an import stops, retain the checkpoint, review the open unsaved draft, and resume rather than restarting. Inspector should distinguish native modal remounts from QoL toolbar churn; compare version-stamped recordings rather than pooling old and new builds.

## Deferred performance candidates

See [Performance follow-up](performance-follow-up-2026-12-16.md) for the subsequent development optimizations addressing Home/Favorites filtering, repeated chat top-bar/UI passes, sidebar work, optional listing startup coordination and long-chat rendering work. Live native DOM/heap attribution, process-level behavior and cross-tab performance improvement remain unverified.
