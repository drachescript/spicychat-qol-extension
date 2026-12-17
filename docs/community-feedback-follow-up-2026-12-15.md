# Community feedback follow-up — December 15, 2026

## S.AI Toolkit — recurring missing generation statistics

- Reporter: starkhcy.exe. Desktop Brave and Chrome. Statistics intermittently disappear, especially after regenerating a reply. Multiple reloads sometimes restore them; the symptom recurred after apparent recovery. The maintainer also observed intermittent disappearance.
- Related generation-statistics loss and regeneration issues were previously documented during Toolkit v1.3.4 development. This is a recurrence report, not proof of the same root cause. The reporter's installed version is not established in the screenshot.
- Status: open; Toolkit-side investigation. Check selected regeneration/message-version identity, DOM remount and stats reattachment, persistence versus display loss, and QoL coexistence with Toolkit alone as a control. Do not automatically reload healthy or protected chats. Collect privacy-safe diagnostics before and after regeneration, including whether evidence is retained, without chat text or tokens. No user reinstall or data reset required for diagnosis.

## QoL — advanced composer tools when Plus is hidden

- Reporter: Lily (Android). Disabling Hide plus button in chat input restored the advanced options. The maintainer confirmed the requested behavior: keep the advanced options even when the plus icon is hidden.
- Status: implemented in local QoL v0.3.28 patch; live validation pending. The existing preference now changes the native Plus icon to a three-dot menu, rather than hiding the menu trigger or its wrapper. Native menu handlers, image-sharing options and Suggest Prompt remain independent. The preference key and default are unchanged; no new setting or polling.
- Acceptance: with the setting on, tap the three-dot native menu and verify all advanced options and Suggest Prompt remain available where supported by SpicyChat; with the setting off, verify the original plus icon and menu; verify typing, regeneration, navigation, remounts and keyboard interaction. Do not claim that QoL can expose controls the native site does not provide.

## QoL — Lorebook entry organization

- Reporter: ToughFingers. Requests folders and possibly color coding to make large sets of entries easier to create, edit and organize. Creator-side usability request; no claimed AI benefit.
- Status: implemented in local v0.3.28 patch; live verification pending. Independent organizer uses complete live API entry UUIDs and verified owner/account, stores only local folder metadata, supports bulk assignment, search, collapsed folders, colors and scoped QoL backup/restore. Native entries remain untouched. No fallback to names or list positions if the API cannot verify identities. Existing whole-Lorebook and local draft organization is distinct from entry organization.
- Proposed: optional per-Lorebook organizer with collapsible named folders, optional colors with text labels, an Uncategorized view, bulk assignment using existing selection tools, search across folders and remembered view state. Keep the native list accessible and make deleting a folder unassign entries rather than delete them.
- Store organization as local QoL metadata, scoped to the verified account and Lorebook, keyed by stable native entry IDs (not names or list indices). Verify reliable entry identity and pagination before implementing. Preserve assignments through edits/reloads; do not guess identity after duplication or import. Include metadata in QoL backup/restore, separately from ordinary portable Lorebook exports.
- No changes to native keywords, content, enabled state, priority, creation order, activation, token budgets or model context. Do not add folder labels to the lorebook text or API payloads. No automatic reordering of native rows or extra continuous scanning. Mobile-friendly controls and bounded rendering for large books.
- Acceptance: folders persist after reload, names/colors can be edited, bulk assignments and removal work, identical entry names remain distinct, switching account/book cannot mix metadata, native entry editing and ordinary backups still work, and disabling the feature leaves native behavior unchanged. Test partially loaded lists, deleted/duplicated entries, pagination and Android/Firefox compatibility.

This is a local follow-up record for the supplied reports, not a replacement for the existing Android community feedback implementation tracker. No repository publication or Toolkit code change performed.

## December 16 — Cerespirin: mixed command export

Reported ordinary message text missing when a native `/cmd` directive is attached. Confirmed the page-based extractor classified the enclosing content wrapper as a directive using its descendant aside. Saved native HTML includes a mixed message and a standalone command. Both page extractors now read the native command aside separately from ordinary message text. API export already preserved the tested raw user message; reporter-specific API behavior and live verification remain outstanding. The advanced menu also gains a separate full-hide setting, preserving the compact preference.

## December 16 — Sama and Lily: mobile layout

Sama reported fetching 2678 unique API rows versus 3596 native reported, with an unverified chain conflict and exhausted endpoint. Download controls were outside the viewport. The dialog now scrolls, including at larger QoL interface scales. The chain conflict remains a separate Android in-memory export investigation; no verification was relaxed. Preserve partial data and offer fresh capture without falsely claiming completeness.

The maintainer reported Profile despite the shortcut being disabled; removed the automatic narrow-viewport override, retaining the native title link. Lily/Lilith Rose reported one oversized native card per row on a Kyocera DuraForce Pro E7200, in Chrome and the APK. Chrome 90% zoom restored two columns. This suggests a native grid sizing threshold; exact Home markup on that device has not been captured. Optional two-column CSS targets known native grid structure only, without loading desktop card workflow. Smaller QoL and chat text sizes are independent. Actual site-wide page zoom in the standalone APK is a separate native-app request.

Maintainer APK 0.1.84+162 / QoL 0.3.29: three low-memory app exits across the recording (background importance), one update exit, one user-requested/legacy-update exit, no reported renderer exits. Peak sampled app-only PSS 588.7 MiB, prior support history maximum long task 31326 ms, current /chats runtime ready, Options 11903 nodes and storage 16.3 MB. No causal attribution of renderer memory, stalls or OOM to QoL. Continue APK memory/acknowledgement investigation separately.
