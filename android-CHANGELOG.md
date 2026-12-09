## 0.1.70
- Added compatibility for shared QoL 0.3.17, including updated native storage, Report Link Collector, temporary Opened tracking and retained WebView version checks.
- Fixed failed, cancelled and malformed Cloud Sync storage reads being treated as successful empty objects in both the main WebView and Android QoL Options.
- Added validation of saved-list projections and journal operations before Cloud Sync reconciliation, preventing incomplete journals from silently removing local entries.
- Added native compare-and-set checks so stale Cloud Sync list or ledger replacements cannot overwrite newer local values.
- Protected blocked-bot settings mirrors from independent cloud replacements and checked mirror-only blocks before reconciliation.
- Added safeguards against unexplained large list reductions and destructive upload batches. Explicit local storage removals remain supported; suspicious bulk replacements require reconciliation.
- Preserved a first pre-shrink recovery copy of affected saved lists in a separate app-private recovery directory, without overwriting existing recovery snapshots or automatically restoring data.
- Required durable native storage for critical lists and the Cloud Sync list ledger, instead of silently accepting memory-only fallback writes.
- Added a bounded key-only storage revision journal so unchanged foreground resumes can skip shared-state hydration and changed resumes can request relevant keys.
- Kept conservative full-refresh recovery when storage revision coverage or acknowledgement is incomplete.
- Reduced unnecessary native file-path construction during ordinary storage reads and separated mutation waiting from snapshot preparation in the App Log.
- Updated health probes to avoid overlapping awaited checks and defer during observed generation/export activity, navigation, tab handoffs, Settings and storage restoration.
- Preserved experimental Adaptive multi-WebView tabs, protected conversations, manual renderer recovery and existing export checkpoints without introducing periodic automatic reloads.
- Improved Android QoL Options writes to return the committed native storage delta in one bridge request instead of performing a separate JavaScript pre-read.
- Strengthened native saved-list validation to reject malformed or blank list members and added regression coverage for stale writes, large list reductions, recovery copies and unchanged foreground revisions.
- Improved Android QoL Options removals to return committed deletion deltas in a single native bridge request, without a separate JavaScript storage read.
- Added opt-in Native Memories snapshots to normal and streamed Chat Export for shared QoL 0.3.17, including current-conversation checks, explicit incomplete/unavailable status and omission from censored copies.
- Kept Native Memory snapshots out of export checkpoints and retained modal state, with the existing native file streaming and checkpoint format preserved. Automatic short-capture replacement remains outside this release.

## 0.1.69
- Added compatibility for shared QoL 0.3.16, including reviewed deferred Story Reading Layout, creator bulk input and chat Lorebook suggestion modules.
- Added persistent Cloud Sync backoff shared by the main WebView and Android QoL Options, including daily quota protection, HTTP 429/server-error retry delays and support for Retry-After headers.
- Prevented upload-only saved-list synchronization from making unnecessary cloud requests when no local list changes are pending.
- Kept list-download progress separate from the general settings download cursor and rejected incomplete cloud pagination.
- Added support for the split current and legacy QoL changelog files, including checks for missing legacy release notes in downloaded bundles.
- Preserved Android Report Link Collector, automatic Persona rules, generation metadata, Memory folders, Context Keeper and temporary Opened tracking across the updated runtime.
- Reused the reviewed native streaming Chat Export adapter and preserved existing generation research data and conversation protection.

## 0.1.68
- Added compatibility for shared QoL 0.3.15.
- Enabled Report Link Collector on supported Android listing and creator pages, with native storage, duplicate prevention and document/foreground checks.
- Added Android QoL Options support for copying, clearing and refreshing collected report links. Collection does not submit reports automatically.
- Updated automatic Persona assignment to use the shared rule engine, including tags, whole-word name/title rules, exact chatbot IDs, compound conditions and exclusions.
- Preserved manual Persona selection, existing conversations and resumed Persona assignment after returning to a retained tab.
- Supported Persona rule suggestions based on locally saved Persona text while keeping desktop history-dependent suggestions unavailable.
- Improved generation metadata acknowledgement handling and retained response engine evidence in generation quota research.
- Updated the shared privacy policy and FAQ to clarify optional synchronization and feature telemetry.

## 0.1.67
- Added compatibility for shared QoL 0.3.14.
- Updated the native Chat Export adapter for newer Story Clock, Story Moment, journal and Rulebook export information while preserving native streaming and saved capture checkpoints.
- Added native generation metadata merging with conversation and document checks, preserving recorded model evidence rather than replacing unrelated records.
- Added native Memory folder storage with conversation-scoped validation.
- Added native Context Keeper storage with conflict-aware updates and trusted chat-route checks.
- Kept browser-extension store-rating reminders unavailable on Android while preserving relevant community and feedback links.
- Extended retained WebView, temporary Opened, protected conversation and private-storage compatibility without resetting saved data.

## 0.1.66
- Added compatibility for shared QoL 0.3.13.
- Added native temporary Opened tracking based on Android chat-tab routes rather than desktop browser tabs.
- Distinguished a temporarily open bot from permanent Opened history; opening a chat alone does not permanently mark it as opened.
- Promoted Opened history only when supported interaction evidence is confirmed, including a user message, greeting save, manual mark or verified existing history.
- Preserved original Opened metadata and respected blocked or ignored bots, disabled tracking and foreground ownership restrictions.
- Removed temporary membership when the last corresponding native chat tab closes and deduplicated membership across tabs.
- Reused the reviewed native exporter and quota engine while extending protected conversation and retained WebView compatibility.

## 0.1.65
- Extended compatibility for the reviewed shared QoL runtime and native private-storage interfaces.
- Added Android-native protected conversation support for the saved-tab and retained WebView policies.
- Prevented ordinary cleanup, tab-budget pruning and bulk closing from discarding protected conversations, while retaining explicit manual close and necessary memory-pressure handling.
- Distinguished an unavailable protection preference from a confirmed empty protected-conversation list.
- Added bounded Android chat-list pagination diagnostics without depending on the Inspector extension or introducing extra network requests.
- Added tests for exact conversation identity, storage validation, protected tab limits and safe cleanup behavior.

## 0.1.64
- Improved native shared-storage coordination between Android QoL Options and main/retained WebViews.
- Added in-flight read sharing for identical projections, bounded projection concurrency and revision checks that reject stale reads.
- Prevented a cancelled consumer from cancelling another still-valid read or reporting a failed projection as confirmed missing data.
- Improved confirmed deletion handling during foreground restoration, retaining the conservative native refresh fallback where required.
- Improved generation research deduplication using exact attempt or response evidence rather than timestamps or reused request keys alone.
- Added regression tests for storage ordering, read cancellation, projection failures and foreground acknowledgement.

## 0.1.63
- Updated the native Chat Export adapter and private-storage version support for newer shared QoL releases.
- Improved retained WebView handoff with compact key-only storage invalidations before foreground ownership changes.
- Bound generation and export activity hints to the correct document, tab, lifecycle epoch and expiry window.
- Preserved native generation/checkpoint work when a chat moves between temporary and saved conversation routes.
- Avoided sending fabricated storage change values to retained runtimes and kept foreground restoration checks document-bound.
- Added regression tests for lifecycle handoff, activity evidence, background completion and stale observations.

## 0.1.62
- Expanded experimental Android chat tabs with an Adaptive multi-WebView host alongside the lightweight mode.
- Added a bounded retained-renderer budget and distinguished saved chat tabs from live WebView instances.
- Preserved observed generation and checkpoint work in retained views where supported, while limiting background operations to reviewed native interfaces.
- Added foreground ownership handoff and shared-storage mutation draining before another live WebView becomes active.
- Added memory-pressure and unsupported-version fallback behavior without automatically reloading healthy chats.
- Updated native Chat Export and private storage compatibility, including safe retries for transient local database reads without repeating generation requests.
- Added regression tests for renderer limits, background operation restrictions and retained work observations.

## 0.1.61
- Improved Android storage and runtime diagnostics, including timed storage projections and separate reporting of stale or cancelled reads.
- Added bounded process-exit history with deduplication across app startups and protection against reused process IDs.
- Improved native tab anchor persistence, tab identity checks and saved-tab restoration.
- Scoped generic storage reads to the current document so normal same-document SPA navigation does not unnecessarily invalidate them.
- Updated native private-storage compatibility and added tests for process-exit evidence, foreground read timing and tab anchor validation.

## 0.1.60
- Added compatibility for shared QoL 0.3.6 and 0.3.7, including an updated native Chat Export adapter.
- Updated generation quota research to support the newer recovery evidence and schema while retaining existing observations and saved exports.
- Improved Android saved chat-tab identity, temporary-to-saved conversation resolution and atomic tab restoration.
- Preserved the selected tab when applying saved-tab limits and prevented stale title updates from targeting another chat.
- Kept the desktop-only Your Stats dashboard and idle worker unavailable on Android without resetting synchronized preferences.
- Added regression tests for tab restoration, native route identity and private-storage scope validation.

## 0.1.59
- Added compatibility for shared QoL 0.3.5 while preserving the existing native export, quota and private-storage data.
- Added Android support for the public optimization guide using a fixed endpoint, validated editor routes and bounded responses.
- Prevented duplicate guide downloads and rejected malformed, oversized or unverified guide content.
- Improved QoL asset verification with worker-side validation and a bounded process-local cache of already verified content.
- Kept full source verification for downloaded updates and added regression tests for guide and asset validation.

## 0.1.58
- Added compatibility for shared QoL 0.3.4 using the reviewed native quota, storage and export interfaces.
- Improved Android QoL Options close handling so read-only visits do not trigger a full main-WebView refresh.
- Waited for admitted Settings writes to settle before requesting the required refresh, including partially failed operations.
- Added a native guard for desktop-only SpicyChat Creator Tools (SCT) connections and requests, while retaining synchronized desktop preferences.
- Added tests for Options route ownership, pending writes, close behavior and reviewed private-storage versions.

## 0.1.57
- Added compatibility for shared QoL 0.3.3 with a native private-storage engine for generation quota research and Chat Export captures.
- Added Android-native Chat Export checkpoints and streaming file delivery, preserving captured history without requiring desktop browser downloads or background workers.
- Bound quota observations and export operations to trusted saved conversations, active documents and reviewed runtime versions.
- Added explicit Settings maintenance for supported private stores without automatically enumerating or clearing saved captures.
- Kept generation research, export captures and ordinary synchronized QoL preferences separate.
- Added tests for trusted conversation scope, unsupported versions and native streaming/checkpoint behavior.

## 0.1.56
- Added compatibility for shared QoL 0.3.2 and aligned Android bundle validation with the public QoL release numbering.
- Improved large native storage reads and writes by moving substantial JSON projection work off the Flutter UI isolate.
- Added native large-store reads, explicit replacements and record-level merging/removal for supported QoL data.
- Preserved unrelated records and metadata when updating individual entries and rejected malformed store replacements before writing.
- Improved durable large-file replacement and memory-pressure diagnostics, including historical Android process-exit information.
- Updated Android QoL Options to use the same native large-storage interfaces without requiring a relay through the main WebView.
- Kept unsupported Inspector requests out of Android Settings and added storage merge regression tests.

## 0.1.55
- Added compatibility for shared QoL 0.3.1, including private native Lorebook import and backup job checkpoints.
- Preserved unresolved Lorebook write attempts across app restarts and required confirmed receipts rather than automatically repeating uncertain writes.
- Scoped Lorebook jobs to trusted editor routes, current documents and the correct account; retained complete backups across interrupted replacement attempts.
- Improved native Back and same-document SPA navigation tracking, including bounded repair behavior.
- Improved native storage timing diagnostics and standardized App Log timestamps in UTC for correlation with QoL reports.
- Kept desktop-only SCT functionality unavailable on Android while preserving its saved preferences.
- Added native Lorebook job regression tests for restart recovery, scope validation and conflicting operations.

## 0.1.54
- Updated Android Cloud Sync to match the shared QoL 0.3.0 synchronization interval preferences.
- Supported the shared 3-, 6-, 12- and 24-hour interval choices, with the 12-hour default.
- Rechecked automatic synchronization scheduling when Android QoL Options closes after a relevant change.
- Preserved account, visibility, automatic-sync and existing synchronization ownership checks.

## 0.1.53
- Added native record-count reporting for the Android QoL storage overview.
- Counted records in supported large stores on a worker isolate and returned summary numbers rather than loading complete records into Settings.
- Cached only counts associated with the current raw stored values and invalidated them when the underlying data changed.
- Kept count inspection read-only, without migrating, rewriting or clearing stored QoL data.

## 0.1.52
- Improved the Android renderer-loss notice and manual recovery controls.
- Separated renderer death from notice dismissal and prevented a queued recovery banner from appearing over Android or QoL Settings.
- Avoided querying or stopping an already-dead controller during manual recovery.
- Preserved explicit recovery behavior rather than silently recreating healthy chats or discarding unfinished work.

## 0.1.51
- Improved Android diagnostic relay handling, including passive browser Long Task observations and native failure categories.
- Improved diagnostic Promise handling between the live WebView and Android QoL Options.
- Added cleanup of updater-owned APK cache files after Android confirms installation of the replacement version.
- Preserved user Downloads, QoL files, chat data and unconfirmed installer handoffs during update cleanup.

## 0.1.50
- Added a read-only Cloud Sync storage inspection action to both Android bridges, without making synchronization writes or exposing account credentials.
- Improved startup injection recovery with a bounded, event-driven fallback for a document that becomes ready without another normal load-stop event.
- Distinguished successful JavaScript evaluation from confirmed QoL runtime readiness.
- Preserved trusted document and navigation checks during startup recovery.

## 0.1.49
- Expanded Android optional-module loading so newly published, compatible QoL modules can be used without requiring a new APK for every module addition.
- Required downloaded modules to be declared by the reviewed manifest/loader, verified by hash and screened for unsupported desktop APIs.
- Improved deferred script handling and verified support-file loading in the inlined Android QoL Options page.
- Retained conservative rejection of modules requiring unsupported browser capabilities.
- Published an additional same-version Android hotfix build with internal build number 127.

## 0.1.48
- Improved native Open Options handling for both Promise-based and callback-based shared QoL calls.
- Added bounded native runtime metrics, privacy-conscious network failure categories and timing information for QoL bundle loading and hash verification.
- Improved native bridge epoch and startup-readiness tracking, and corrected Android Command Palette JavaScript compatibility.
- Added automatic VirusTotal scanning for newly published signed Android APKs and updated local build and scanning documentation.

## 0.1.47
- Added compatibility for the shared QoL 0.2.89 exact-count functionality using available, verified in-page SpicyChat data instead of desktop background lookups.
- Added Android-specific compatibility information to user-initiated App Log exports without recording private URLs or chat content.
- Improved downloaded module compatibility reporting while preserving the existing Android capability restrictions.

## 0.1.46
- Added a confirmation before clearing the Android App Log, enabled by default.
- Added a setting to turn the Clear App Log confirmation on or off without affecting other app data.
- Added individual visibility switches for 14 shortcuts in the Android cog-wheel menu.
- Kept Android Settings, QoL Options and Recover Black Screen accessible even when the optional shortcuts are hidden.
- Added Show all cog shortcuts to restore the normal menu without resetting other settings.
- Gave the two chat-scrolling checks separate Quick and Detailed labels.
- Saved cog-menu preferences locally on Android without changing desktop QoL settings.
- Added the updated Android app privacy policy.

## 0.1.45
- Added compatibility for the new on-demand features introduced in shared QoL 0.2.86 and 0.2.87.
- Expanded support for optional chat, Persona, Lorebook, editor, filtering and Rulebook tools without loading every feature at startup.
- Added Android-native Archive Blocking Presets with a cached catalog, six-hour refresh interval and an offline fallback.
- Updated the Android runtime-message bridge to handle both Promise-based and callback-based requests.
- Added stricter checks for downloaded QoL modules before activating an update.
- Rechecked already-downloaded QoL bundles after an Android app update to catch incompatible module changes.
- Improved Chat Nudges compatibility without depending on its desktop background-sync handler.
- Kept desktop-only Bulk Research Export helpers and Archive Community Themes background lookups disabled where Android lacks the required browser worker.
- Limited simultaneous optional-module requests to help keep the WebView responsive.
- Updated extension-to-Android build checks to use the same optional-module policy as the app updater.

## 0.1.44
- Reduced unnecessary WebView health and layout checks after short app switches when the page is healthy.
- Improved startup by reading QoL JavaScript and stylesheets in small concurrent batches while preserving their injection order.
- Reduced repeated tab-state writes and limited temporary scroll-position history.
- Reduced duplicate page-load, title-refresh and diagnostic work.
- Batched routine App Log writes while keeping error and recovery information available.
- Changed Android APK releases to wait for successful validation of the exact commit being published.
- Added checks that stop an Android build if the shared QoL optional-loader contract changes unexpectedly.
- Preserved existing chat drafts, tab state and manual renderer recovery rather than automatically discarding or reloading pages.

## 0.1.43
- Added an Android bridge for QoL features that load only when their page and settings need them.
- Added a reviewed allowlist for optional JavaScript modules instead of allowing arbitrary files to run.
- Checked the active WebView, trusted page URL and document token before loading a module.
- Added a second document check before evaluating an optional module to avoid injecting into a reloaded page.
- Adjusted desktop dynamic imports to work through Android's native WebView bridge.
- Kept unsupported desktop background-worker features separate from Android-compatible tools.
- Preserved manual recovery after renderer loss so the app does not silently recreate a chat with an unfinished draft.

## 0.1.42
- Improved WebView and shared QoL bundle integration.
- Improved Android-specific compatibility handling around the Options screen and page recovery.
- Added an Android toolchain-check helper for local builds.
- Improved release and validation workflow checks.

## 0.1.41
- Improved Android message long-press actions and their interaction with the native WebView.
- Updated Android Settings and native controls for newer mobile layouts.
- Continued chat interaction and recovery improvements without changing saved conversations.

## 0.1.40
- Updated the in-page JavaScript bridge for newer shared QoL behavior.
- Updated the Android Options bridge to match those runtime changes.

## 0.1.39
- Improved the Android Options bridge and its communication with the active chat WebView.
- Refined WebView integration and compatibility with shared QoL.

## 0.1.38
- Expanded the Android JavaScript bundle loader for newer shared QoL functionality.
- Continued separating Android-specific behavior from normal extension updates.

## 0.1.33–0.1.37
- Improved native Android file handling, including verified save and export behavior.
- Improved communication between the Android Options screen and the live SpicyChat page.
- Updated WebView recovery, diagnostics and runtime compatibility handling.
- Continued support for newer shared QoL files without requiring a separate implementation of each browser feature.

## 0.1.28–0.1.32
- Improved Android App Log storage, diagnostics and support exports.
- Improved native file saving and the Android-to-JavaScript bridge.
- Updated the Android Options screen and its support for shared QoL tools.
- Improved reliability when navigating between chats and handling WebView events.

## 0.1.8–0.1.27
- Continued Android WebView reliability, navigation and chat interaction improvements.
- Expanded the native bridge for shared QoL storage, files, imports and exports.
- Improved Android Options compatibility as the desktop extension added new features.
- Improved app diagnostics, support information and recovery behavior.
- Continued updates to native controls, long-press actions and mobile layout compatibility.

## 0.1.7
- Continued cleanup of the native Android cog and mobile control placement.
- Improved Android-specific message long-press and clipboard behavior.
- Added automatic website update-manifest synchronization after successful Android APK releases.

## 0.1.6
- Fixed Android Options becoming stuck on Version loading when an incompatible helper could not initialize.
- Improved the shared QoL bundle loader and updater.
- Added same-visible-version APK hotfix builds with a higher internal Android version code.
- Kept the normal APK filename for a new hotfix and allowed the previous build to be retained as an `_old` file.
- Updated the local release helper to continue from the newest published version code.
- Continued Android clipboard and cog improvements.

## 0.1.5
- Added the shared QoL updater so compatible extension changes can be installed without replacing the Android APK.
- Added automatic 12-hour checks and a manual Check QoL updates now action.
- Added separate Android APK update checks and a manual Check for updates now action.
- Improved Android Options loading for newer extension files and dependencies.
- Improved extension-to-Android asset synchronization without overwriting Android-only loader behavior.

## 0.1.4
- Improved WebView reliability, navigation and page recovery.
- Improved communication between the native Android controls and the SpicyChat page.
- Continued work on the cog, Focus Mode, clipboard support and mobile interactions.
- Reduced unnecessary Android-side work while browsing long chats.

## 0.1.3
- Improved Android update detection and release metadata handling.
- Improved WebView navigation and recovery.
- Improved Android build synchronization and native bridge compatibility.

## 0.1.2
- Added native Android APK update checking.
- Added installed-version, last-check and update-status information to Android Settings.
- Added manual update checks that bypass the automatic-check timer.
- Exposed native Android app-version details through the Flutter bridge.
- Improved startup and update handling.

## 0.1.1
- Improved the GitHub Actions Android release workflow.
- Added the local release_next_android helper for preparing new versions.
- Improved Android diagnostics and compatibility with the shared QoL runtime.
- Updated the packaged QoL fallback files.

## 0.1.0
- Released the first public SpicyChat QoL Android APK.
- Added a signed APK, checksum and update metadata.
- Added a persistent SpicyChat WebView with login and session support.
- Included the shared QoL runtime with Android-specific native bridges.
- Added Android-compatible file saving, imports, exports and backups.
- Added native quick controls, message long-press actions and clipboard support.
- Added diagnostics, page recovery, storage compatibility and mobile media controls.
- Added experimental lightweight Android chat tabs, disabled by default.
