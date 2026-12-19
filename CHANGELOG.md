# SpicyChat QoL changelog

Current release series (v0.3 and newer). Older releases: [Legacy changelog](CHANGELOG-LEGACY.md).

## 0.3.32
- Added an optional section navigator for creating and editing chatbots. Jump to visible fields and headings, follow the current section while scrolling, and choose instant or smooth scrolling, left or right placement, and a collapsible mobile menu. Optional required-field and character-limit hints use native information. <!-- qol-setting:botEditorQuickNavigation -->
- The navigator leaves drafts and native validation untouched. Advanced fields appear when opened; Creator Tools can take over navigation through the integration marker.
- Added optional Persona filters and grouping in Chat Index, with multiple Persona selection, native UUID and Mini ID search, Unknown/Unassigned, previous observed associations, exact chat links and conversation counts. Persona Organizer links directly to matching chats. <!-- qol-setting:enablePersonaChatHistory --> <!-- qol-setting:personaHistoryIncludePrevious -->
- Added manual Persona history corrections and optional encrypted correction sync under Account & Sync. Corrections and resets follow the device’s private scanner sharing direction and do not change native Personas or automatic assignments.
- Retain verified Persona associations from existing history and scanner data, including deleted or unavailable Persona IDs. Unknown history and original or message-level Persona identities are not guessed.
- Added deterministic Persona Mini IDs, individual copy actions, duplicate-name disambiguation and safe migration of unique legacy assignment names. Native UUIDs remain authoritative.
- Restored the 10,000-character private Persona notes field with counters, guarded autosave and manual recovery. Existing longer notes are preserved.
- Added optional Persona-linked recommendation profiles, configurable signal weights, verified usage evidence, feedback, manual-block weighting, creator diversity and discovery exploration.
- Improved shared scanner account detection and Persona usage lower bounds; cloned history is not summed as new activity.
- Added separate opt-in encrypted For You profile and review synchronization with configurable interval and direction through QoL Cloud Sync. Local and cloud conflicts retain both copies for manual resolution. Automatic checks run from the active Home recommendation workspace.
- Added dynamic conversation title tokens `{bot}`, `{persona}`, `{date}` and `{time}`. Missing evidence leaves native titles unchanged, and manual input and native clone confirmation remain intact.

## 0.3.31
- Chat Copy / Export: canonical saved-conversation routes (including localized paths and harmless URL changes), separate route epochs and exact per-operation checkpoint leases. Bounded retries for explicitly rejected, pre-transaction checkpoint authorization; never replay an uncertain write. Confirm returned message conversation IDs when present. Preserve older captures and stop genuine conversation/account changes.
- Speed Research Export: persist staged-history progress and terminal receipts, recover verified pending ZIPs atomically, expose the last durable run status on reopening, and require confirmation before repeating a completed snapshot. Finalize whole-conversation parts at up to 500 conversations or existing archive size/entry limits; retain staged histories and distinguish staged from ZIP-verified work. Give slow native history pages a longer bounded response deadline.
- Android export lifecycle: refresh the managed WebView activity marker on actual export progress, not an unconditional timer. This is QoL-side cooperation; the APK watchdog itself requires separate host testing.
- Large chat exports: restore checkpoint pages in bounded revision-checked batches and avoid sorting already ordered DOM message roots. Favorites history: record separate local write, readback and validation durations without weakening durable readback; actual browser storage latency requires device profiling.
- QoL For You: display a concise “What QoL thinks you like” list in profile preferences, with evidence, Right/Wrong, lower/higher priority and Reset. Corrections are saved per profile and applied to local ranking immediately. Wrong neutralizes an inference rather than teaching a dislike; explicit interests/dislikes and block rules remain independent.
- QoL For You: recommendations appear as ordinary inline Home listing cards, with configurable native/QoL placement, a separate searchable experimental settings section and private profile/review snapshot backup and transfer. Private sync is explicit and independent from Archive.
- Shared experimental scanner: discover a verified native account and enrich For You, Stats, Favorites, Collections, reviews/blocking evidence and public metadata. Bounded resumable background and manual scans, selectable tasks, pause/resume/cancel, plus explicit optional deep history. Preserve verified snapshots on partial results.
- Private scanner sync: automatically transfer encrypted compact scanner evidence through QoL Sync using an explicit shared passphrase; per-device presets for scan/share, receive-only, both, local-only or disabled. No raw conversations, message contents or scan checkpoints are shared. Preference/review snapshots remain a distinct opt-in transfer.
- Conversation defaults: optional new-chat and clone titles and native/full/partial clone choice; preserve existing conversations and native defaults unless configured. <!-- qol-setting:conversationDefaultTitle --> <!-- qol-setting:conversationCloneTitle --> <!-- qol-setting:conversationCloneMode -->
- Regression tests: saved and cloned conversation switching, stale authorization and lease isolation, interrupted Speed ZIP recovery, slow/retried pagination, export lifecycle progress guards and learned preference weighting (mocked browser/native bridge).
- Restored the Archive collection preview message ownership entry missing from the intermediate For You overlay; strict ownership validation remains enabled.
- Clarified the generation recovery warning to distinguish QoL statistics from chat messages; recovery durability checks remain unchanged.
- Corrected the English native Edit Persona page title and matching Open Graph title from the actual editor Name field, rather than the account default Persona. No native Persona data, QoL alias, title or notes are changed.
- Scope Copy and Export to the exact saved conversation ID. Stop and release obsolete export work and dismiss its controls on same-bot conversation changes, without clearing a newer operation's state. Unresolved new-chat routes no longer fetch the bot's implicit last conversation; retry after the saved conversation ID is available. Existing raw clone history and incomplete-chain evidence remain intact.
- Connected QoL For You to the merged Archive public recommendations v1 contract. Opt-in public discovery by topic and relevant/recent/lesser-known pool, bounded sample/pagination, native exact public-index verification, historical theme hints and dated public metrics, suppression and rate-limit safeguards. Ranking is computed locally; private reviews and usage are never sent to Archive. Native-only refresh remains available independently of Archive and the Chat List feature. Public Archive discovery is on demand. <!-- qol-setting:personalForYouArchiveEnabled -->
- Export checkpoint authorization verifies the current browser-owned tab route, initiating top-frame document nonce, route epoch and observed native account scope, allowing valid SPA transitions even when MessageSender contains the previous route. Real navigation/account changes still stop checkpoint operations; existing captures are not reset.
- Speed Research Export recovers from ordinary native token rotation with a bounded fresh same-account verification and retry of the identical unaccepted request. Authentication, rate-limit and account-change safeguards remain; progress distinguishes locally staged histories from verified ZIP parts.
- Export graph auditing distinguishes head-reachable, confirmed off-branch and unclassified raw rows. An unresolved older prefix with contiguous head-linked suffix is reported as possible inherited copy history, never automatically classified as an alternate branch or repaired using guessed links. Raw ordering and history are preserved.
- Prefer available character/profile tags over generic chat-header button text and exclude known meter-help and Persona-switch labels.
- Settings: opening Options no longer automatically enables the Maximum Performance preset's related toggles. Explicitly selecting Maximum still applies its helpers, with saved opt-outs honored.
- Settings: preserve explicit saved values when historical migration receipts are missing, including old performance thresholds and backup/metadata/lorebook choices. The retired immediate Quick Dislike switch stays off; it no longer grants consent to a queued native rating operation. Automatic onboarding only fills absent preferences. Refuse incomplete settings reads and protect externally changed fields from unrelated card-wide autosaves.
- Desktop settings: cold reads discover saved known granular keys even if omitted from the index; the background uses available key enumeration and storage-change events, and writers refresh the index before adding settings. Idle Favorites checks now read the granular settings projection instead of the obsolete legacy object.
- For You: added account-scoped local recommendation workspace in its own experimental QoL For You settings section and live Home workspace. Native recommendations remain available. Reuses existing private chatbot reviews, verified Favorites observations, and optional browser-wide legacy signals; bounded local ranking, profile presets and custom signal weights, explicit interests, feedback, review learning opt-out, explanations and private backup export. Public sample refresh is explicit and sends no personal profile. Manual block provenance is recorded for profile/card blocks; unknown and automated blocks do not automatically teach negative preferences. Experimental; recommendation quality depends on available verified evidence and public metadata. <!-- qol-setting:personalForYouPlacement -->
- Added an optional RP Formatting (Quotes & Phone Messages) OOC preset for italic narration, quoted speech and backtick messages with natural speaker attribution. Existing OOC presets are preserved; use Add missing default OOCs to obtain the new preset.
- Fixed Persona Notes escaping the QoL details panel when resized; resizing is now vertical only. Increased private Notes from 500 to 10,000 characters, added visible character counters for all three fields, and clarified that QoL names, titles and notes do not change what the AI receives. Existing notes and cross-tab edit checks are preserved.
- Moved the long-chat folding controls into the scrollable history, above the oldest visible message, with touch-friendly buttons and a matching section in the optional compact QoL menu. They no longer cover the chat header or Rulebook meters. Existing folding and visibility preferences are preserved.
- Extended Fancy Unicode display normalization to visible chatbot profile names, intros, greetings, Personality/Definition, Scenario and Example Dialogue. Preserve rich formatting, emojis and original profile export/archive text. <!-- qol-setting:normalizeFancyUnicode -->

## 0.3.30
- Added configurable native Home discovery defaults for tags, definition sizes and features, plus an optional Favorites-only native card menu. Existing settings remain unchanged; explicit native selections win over automatic defaults.
- Keep explicitly approved collection additions running when switching tabs on the same account and Favorites page, followed by a verified scan. Reduced repeated manager renders and passive Favorites reconciliation; yield during large metadata merges.
- Fixed Read scanning to use the native per-character saved-chat endpoint instead of expensive global discovery. Retain completed checks on interruption for 24 hours, support restarting unknown checks, distinguish account changes from tab visibility, and allow explicitly started read-only scans to continue in background tabs. Explicitly approved collection additions can continue in background tabs; other native management actions retain their foreground restrictions.
- Added an explicit previous-chat API scan for Read fallback and Main/Read pairs using Speed Export’s native conversation discovery and bounded history probes. Save positive account-scoped evidence only, preserve progress on interruption, and do not fetch or persist full chat exports. Existing membership changes remain a separate reviewed sort.
- Added opt-in Read fallback for previously chatted, otherwise unassigned Favorites after theme rules; only confirmed user-message evidence counts. Older local evidence requires account review.
- Added existing-collection maintenance previews, verified preservation copies and guarded native rename, selection and empty-delete menu handoffs. Refresh and compare Favorites on reopening the manager; native removal semantics remain unverified and no automatic removal is performed.
- Automatically refresh native Favorites and collection membership once after the full assignment queue completes. The post-write scan does not start new sorting rules or recommendation previews; interrupted queues retain their saved progress.
- Made Favorites planning backups self-describing for offline AI-assisted rule planning, including matching semantics, built-in tag catalogue, local tag counts, import format, limits and privacy safeguards. No additional network requests.
- Added portable JSON import/export for saved collection sorting rules with merge or replace, exact destination validation, first-match preview and separate save/apply steps. Existing Favorites memberships are never changed by importing rules.
- Added explicit Archive collection recommendation previews with local matching and current suppression checks. Related terms remain advisory; native writes are not automatic.
- Made the collection manager a larger scrollable dialog with persistent header, collapsed advanced tools, and a private Favorites planning export including available bot metadata, collections and saved rules.
- Initialize route-performance scope before optional refresh tracker installation and keep document identity stable.
- Count QoL-owned account reads by health, private account and stats lanes in local diagnostics; leave native account and queue requests untouched. Reuse chat title action hosts within a pass and the sidebar navigation root during stable checks.
- Separated durable generation evidence receipts from display-cache failures. Failed display writes remain queued with bounded retries; local recovery storage is checked before claiming it retained evidence.
- Reconcile cancelled card-filter passes through the existing scheduler when a revision changes without another caller. Retained revision and foreground safety checks.
- Paginated the Settings moderation-warning term manager to reduce mounted rows and avoid duplicate initialization. Search and editing still cover the full list.
- Improved local chat summaries for current-scene-only selections, sparse categories and multiline OOC attribution. Clarified the fresh API capture fallback.
- Improved saved collection keyword matching across separate name, title and subtitle fields, Unicode word boundaries and collectively established sorting rules. Established suggestions render only when expanded.
- Added graph-based recovery for Android in-memory API captures with regenerated replies, including head verification and previous-capture preservation on failed retries.
- Reduced automatic large-export previews on Android and excluded export dialogs from premium-popup scanning. Download limits are unchanged.
- Preserved additional numeric long-task overlap measurements in existing Android support history.
- Added safe reconciliation of missed saved-list additions before sync and clearer reporting of journal errors. Existing removal records are respected; unrecorded removals are not inferred.
- Fixed the optional Profile shortcut appearing on mobile even when disabled.
- Made chat export dialogs scrollable on small screens and with larger accessibility settings, keeping recovery and partial download actions reachable.
- Added 80% and 90% text and QoL interface scales, plus an optional compact two-column layout for supported mobile bot grids. <!-- qol-setting:mobileCardColumns -->
- Isolated failed optional runtime checks so they cannot block unrelated QoL startup work. Support reports now identify the failed startup step and any unavailable optional checks without including private page content.

## 0.3.29
- Made Fresh API capture the first action after an interrupted export. Short chats are verified before replacing saved captures, without a separate recovery review.
- Fixed short-chat export recovery rejecting valid alternative replies returned alongside the active message chain. Verified branches are retained and labeled, while missing links, changed history and other genuine conflicts still stop replacement.

## 0.3.28
- Added a separate option to hide the advanced composer menu entirely, without hiding Suggest Prompt or the separate OOC shortcut. <!-- qol-setting:hideChatAdvancedMenu -->
- Fixed page-based chat exports losing ordinary dialogue when a message also contains a native command. The OOC checkbox now controls the command portion independently in this case.
- Android now defaults to Maximum Performance and lightweight chat rendering. Saved performance choices and desktop defaults are unchanged.
- Reduced unnecessary card-filter yields, repeated chat controls and sidebar work, and overlapping optional listing maintenance. Long-chat rendering updates now cancel obsolete work and only queue changed message classes.
- Kept Lorebook keyword tools attached to the native field when its input changes or fills up. Reduced repeated editor updates and improved keyword verification and recovery during imports, including background tabs. Confirmed saves are not repeated.
- Restored settings and backup registration for the Lorebook and Favorites collection organizers alongside Summarize Chat.
- Fixed Lorebook editor helpers disappearing when switching tabs, including Insert copied and the expanded editor. Running entry imports can continue in background tabs when the native editor is ready, without bypassing save verification.
- Added an optional Summarize Chat button that selects and organizes source excerpts locally, with adjustable scope, length and focus. No AI service, generation credits or automatic recap injection. <!-- qol-setting:showChatSummaryButton -->
- Copy and Export now finish checking an already recovered chat automatically when only the end of the conversation needs verification. Incomplete or changed history still triggers a warning.
- Added an OOC preset to help the AI respect your persona and avoid inventing weaknesses or treating NPC assumptions as facts.
- Added an OOC preset to reduce repetitive narration and unnecessary callbacks to past events while keeping story continuity.
- Organize Lorebook entries into colored folders, search across them, and move selected entries together. Folders are saved locally, included in QoL backups, and never change how the AI uses your Lorebook. <!-- qol-setting:lorebookEntryOrganizer -->
- Hiding the plus icon now shows a three-dot menu instead, so you can still access advanced chat tools and Suggest Prompt.
- Reduced repeated bot filtering and report-link scans, especially on mobile. Filters still recheck when rules change and recover more quickly when you return to a tab.
- Removed repeated generation recovery notices when information is safely saved locally. Important warnings still appear if the information could not be saved.
- Android chat exports now show progress and Cancel while loading, with an option to use the slower page-loading method instead. Memory limits also apply to Android browser exports that cannot save progress to disk.
- Fixed a conflict that could make Follow buttons disappear and reappear on bot listings. Reduced unnecessary card updates and prevented text cleanup from blanking card names or removing native card markup.
- Fixed the Manage collections button disappearing when Later or Favorites recovery is disabled.
- Research Export now protects running jobs from accidental navigation and remembers the queue when you reload the same tab. Interrupted jobs can resume before the next queued export without clearing saved progress.
- Save sorting rules for multiple collections, combine several tags or name/title keywords into one collection, and sort all matching Favorites together without reviewing established categories again. An optional review setting lets you check the plan first.
- Added a separate setting for the Favorites collection manager, so you can sort bots into collections without enabling Favorites recovery. <!-- qol-setting:enableFavoritesCollectionManager -->
- Improved large chat export verification when SpicyChat returns alternate replies. QoL checks saved message links locally, keeps alternate replies in the backup, and shows the actual conversation length separately. You no longer need to download the whole chat again just to check these saved messages.
- Research Export now lets you queue several exports or scans, including Speed followed by Fresh (or the other way around). Jobs run one at a time, and you can pause or remove pending work.
- Improved Copy reliability when chat history takes longer to load. The full verified chat is copied automatically when the browser allows it, without needing to reload the page.

## 0.3.27
- Added a Favorites collection manager to help organize your bots, with suggested collections, previews and collection capacity information. <!-- qol-setting:enableFavoritesRecovery -->
- Updated Favorites to support SpicyChat's limits of 60 collections, 2,000 bots per collection and 2,000 main Favorites. Added private collection backups and options to split overflowing collections.
- Added collection suggestions based on bot tags, names and titles. Similar suggestions are grouped so you can avoid creating nearly identical collections.
- Added collection rules for existing and newly favorited bots. Choose which categories take priority when a bot matches several rules.
- Collection suggestions and bulk assignments now focus on bots without a collection by default. You can still choose to include all Favorites.
- Added Main and Read collection pairs for bots you have actually chatted with. Bots can be copied into Read collections without removing them from their original collections.
- Added private Genuine Favorites markers to protect your favorite bots from automatic sorting plans.
- Added bulk transfer from Later to main Favorites on desktop, without assigning a collection. Already favorited bots are skipped, and you can optionally remove verified Favorites from Later.
- Bulk Favorites transfers and collection assignments now continue automatically through the entire reviewed selection. Progress is saved, and you can stop and resume without confirming every small batch.
- Fixed collection manager layout, saved rules, transfer progress and Later removal issues. Improved recovery after incomplete Favorites scans.
- Added a manual check for the public Archive collection recommendation catalogue. Archive-powered matching is not enabled yet.
- Added separate settings for the Copy and Export buttons in the chat header. <!-- qol-setting:showChatCopyButton --> <!-- qol-setting:showChatExportButton -->
- Fixed Copy and Export unnecessarily opening the large-chat window after refreshing a normal-sized saved chat. Copy automatically copies verified history when possible.
- Added a preferred chat history method and restored the option to load older messages through the page. <!-- qol-setting:chatExportHistoryMode -->
- Improved large chat exports so they continue across batches automatically, save progress and can resume after interruptions.
- Improved repeat exports and recovery when SpicyChat returns messages in an unexpected order. Earlier saved exports are kept while recovery is checked.
- Improved chat export accuracy and warnings for missing or incomplete history. JSON and GZIP exports now include verified message links when available.
- Improved normal, Research and Speed Export performance by reducing unnecessary storage reads and using larger history pages where supported.
- Added a Research Export shortcut to the extension popup when Research Export is enabled.
- Fixed recovered Favorites cards ignoring the animated-image reduction setting. <!-- qol-setting:reduceAnimatedBotImages -->
- Reduced memory usage from saved bot thumbnails and improved card filtering performance.
- Improved settings loading reliability and performance reports.

## 0.3.26
- Split Persona Manager features into separate settings and added a choice of native name, display name or title in chat.
- Fixed missing Persona Manager controls on the new Persona cards.
- Added separate Persona display names, titles and notes on cards and editor pages, and a chat profile shortcut.
- Reduced repeated generation-evidence recovery notices and added save-failure diagnostics.
- Reduced duplicate bookmark preparation and unnecessary bookmark UI updates.
- Clarified message-lane diagnostics so queued roots are not mistaken for processed messages.
- Improved compatibility with individual S.AI Toolkit message colors and chat backgrounds.
- Fixed chat bubble styling when Toolkit statistics are inserted.
- Improved generation metadata display when Toolkit is enabled.
- Reduced conflicts between Continue Queue, Auto IMG, automatic retries and external chat actions.

## 0.3.25
- Fixed Lorebook replacement imports stopping when native editor fields reload between entries.
- Improved interrupted Lorebook imports so entries already saved with matching contents are not submitted again.
- Reduced repeated card filtering after unchanged storage updates and rapid filter changes.
- Added clearer Lorebook import recovery and card-filter cancellation diagnostics.
- Made Replace matching entries the default for Lorebook JSON entry imports and removed the extra confirmation after starting the safety backup.

## 0.3.24
- Fixed Android chat exports trying to use unavailable desktop checkpoint storage and opening the keyboard unnecessarily.
- Improved chat export copying on mobile and kept the preview read-only.
- Added bounded retries for temporary Android storage read failures during startup.
- Improved automatic Persona assignment when native chat controls load late.
- Improved bot backup handling of temporarily conflicting editor fields.
- Clarified Pause and Resume in Voice controls.
- Fixed Favorites scans losing verified results when one of the native lists failed.
- Improved collection migration checks and recovery of partial Favorites scans.
- Fixed local Lorebook imports and chat transfers losing source or participant restrictions.
- Added better route and performance diagnostics for Inspector, including clearer Bulk Dislike results.
- Fixed duplicate layout imports and added a backup for all Options layouts.
- Added section visibility, a customizable Basic view and Options layouts in general backups.
- Improved automatic Persona assignment checks when Persona names overlap or a chat changes during a retry.
- Improved collection suggestion previews and prevented outdated rules from creating a migration queue.
- Moved newly saved desktop Favorites recovery snapshots into IndexedDB, keeping existing local backups.
- Added custom Options pages for shortcuts to sections across Settings.
- Fixed ambiguous group chat speaker names and avatars being attributed to the wrong participant in exports.
- Fixed model evidence from newer Research Exports not being recognized on import, and kept its original source information.

## 0.3.23
- Fixed an issue with chat backgrounds not saving or restoring correctly on Android.
### Options & performance
- Reorganized Options and added local layout profiles.
- Simplified Quick diagnostics.
- Added customizable chat keyboard shortcuts.
- Reduced repeated listing and mobile chat work.
- Added document and route-specific performance reporting.

### Settings
- Grouped S.AI Toolkit and SC Creators compatibility in General.
- Moved chat Lorebook tools to Personas & Memory and gave creator wording review its own section.
- Clarified community wording warnings and fixed inconsistent warning lists.

### Chat export
- Fixed an issue with Chat Export using outdated messages after the conversation changed.
- Added clearer warnings for incomplete exports.

### Personas
- Added sorting by saved message counts and improved Persona usage statistics using Your Stats history. <!-- qol-setting:enablePersonaOrganizer -->
- Added a folder manager for creating folders and organizing multiple Personas at once. <!-- qol-setting:enablePersonaOrganizer -->

### Performance & compatibility
- Reduced unnecessary startup work in Bulk Dislike helper tabs.
- Improved Favorites collection migration recovery and saved Memory checks.
- Added a private model metadata backup format with better account and source tracking.
- Improved Persona backup verification and shared Android compatibility.

## 0.3.22

### Bulk Dislike and performance
- Fixed an issue with Bulk Dislike only doing 1 bot at a time.
- Improved Bulk Dislike performance and queue reliability.
- Improved Settings loading and responsiveness.

### Favorites, collections and Later
- Updated Favorites, Later and Recovered to work with the new Favorites collections.
- Added bulk copying of Favorites to Later and QoL folders without unfavoriting bots.
- Keep and import older Favorites backups, even when bot details are missing.
- Use saved Archive bot details to sort and filter Recovered Favorites.
- Added an option to copy excess Favorites to Later.
- Added bulk assignments to existing or new native collections, with pause and resume support (experimental).
- Fixed empty spaces left by hidden cards in Favorites and improved Listing Refill. <!-- qol-setting:autoFillListings -->
- Paused the old bulk unfavorite tools on the new Favorites layout. <!-- qol-setting:enableFavoritesRecovery -->
- Added a separate scan for native Favorites and collection memberships. <!-- qol-setting:showFavoritesScanButton -->
- Added two-way merging between native collections and QoL folders.
- Automatically split Favorites into numbered collections, with a preview before applying changes.
- Updated Recovered cards to match the native Favorites layout.
- Improved Favorites scanning and partial scan reports.
- Fixed missing tags in Recovered and added a Missing tags filter and metadata refresh.
- Added collection suggestions based on saved bot tags and Archive data.
- Added recovery for interrupted Favorites scans on desktop.
- Recovered now combines native Favorites, collections and saved history without duplicates. Added filters for collections and membership status.
- Removed QoL's 2,000-bot collection size limit. Actual native collection limits are still unknown.
- Added rules to suggest collections for newly observed Favorites. Assignments require confirmation.

### Personas
- Added private QoL names for Personas without changing their actual names or AI context. Search names, notes and folders in the Persona list and picker.
- Added ascending and descending name sorting, sorting by QoL name, observed chat usage and recent use. <!-- qol-setting:enablePersonaOrganizer -->

### Community fixes
- Improved protection against the native sidebar disappearing.
- Improved startup and settings recovery on Chrome and Firefox.
- Improved chat background and picture saving across tabs.

### Performance and diagnostics
- Reduced unnecessary storage writes and card filtering during Favorites scans.
- Protected saved Favorites and Later details from storage cleanup.
- Improved diagnostics for paused tabs and tabs that need refreshing after an extension update.

### Context and saved Memories
- Added a customizable context meter with color-coded warnings. Shows captured context usage when available. <!-- qol-setting:contextWarningShowMeter -->
- Added an optional saved Memory counter with manual refresh. <!-- qol-setting:showSavedMemoryIndicator -->

### Chat stability
- Improved historical model display using saved generation details and S.AI Toolkit labels, when available. <!-- qol-setting:showGenerationModel -->
- Improved automatic Persona assignment and Discovery Beta compatibility.
- Added local Lorebook drafts for individual Group Chat participants (manual use only).
- Group chats use manual image generation instead of automatic image queues.
- Improved typing while the AI responds. Continue Queue stops during automatic image generation. <!-- qol-setting:allowTypingWhileAiResponding -->

## 0.3.21

### Automatic image generation
- Added Auto Image Generation controls to generate images after replies, at a chosen interval, or with IMG now.
- Added an experimental queue for 1–10 images. Group chats use the manual participant picker. <!-- qol-setting:showAutoImageInlineButton -->

### Smoother chatting and browsing
- Reduced background work when the mobile Bot Organizer is disabled.
- Improved chat background and custom picture performance. <!-- qol-setting:enableChatBackgrounds -->
- Reduced unnecessary bot archive checks when opening chats.
- Improved typing and scrolling performance in chats and bot listings.
- Improved performance reports.
- Improved Persona editor performance and fixed older avatar reads replacing new edits.
- Improved chat list performance and fixed pop-out and rename shortcuts targeting the wrong chat.
- Reduced memory usage of Chat Index and Chat Search. Old search highlights clear when switching chats. <!-- qol-setting:showChatSearch -->

### Safer automatic tab cleanup
- Improved Auto-AFK and duplicate-tab cleanup to protect active chats, drafts, pending edits and protected tabs.

### Language filtering and Discovery
- Expanded language filtering to 39 languages, including Malay and Indonesian. <!-- qol-setting:enableLanguageFilter -->
- Improved language detection for Cyrillic, Arabic and Devanagari scripts. Uncertain matches stay visible.
- Added optional historical language review using downloaded Archive metadata.
- Added Discovery tag suggestions based on saved chat history.

### Personas and Story Dashboard
- Improved Persona sorting and picker performance for large collections. <!-- qol-setting:enablePersonaOrganizer -->
- Improved Storydate and RP State Tracker saving across tabs.
- Full Persona Backup now works independently of the Persona Organizer interface.
- Reduced background work when Persona Organizer is disabled.
- Preview automatic Persona rules for up to 100 previously observed bots, including conflicting rules. <!-- qol-setting:autoPersonaRules -->
- Added manual Persona rotation suggestions based on saved chat usage. <!-- qol-setting:rememberLastPersonaPerBot -->
- Restored adjustable Story Dashboard side panels, preferred gallery previews and conversation preference backups. <!-- qol-setting:enableStoryDashboard -->
- Restored the Story Dashboard guard against unwanted QoL Persona switches. <!-- qol-setting:enableStoryDashboard -->

### Custom Pictures
- Picture Library now loads eight previews at a time. <!-- qol-setting:enableCustomPictureLibrary -->
- Improved picture backups and preferred gallery portraits. Manual chat portraits take priority. <!-- qol-setting:enableCustomPictureLibrary -->
- Improved picture saving across tabs and added in-page removal and reassignment confirmations.

### Lorebooks, Memory and folders
- Improved chat folder saving, renaming and deleting across tabs. <!-- qol-setting:enableChatOrganizer -->
- Fixed outdated Context Keeper data after switching chats. Automatic local Lorebook Recall pauses in Group Chats. <!-- qol-setting:enableContextKeeper -->
- Fixed Local Lorebook Recall when other reply tools are disabled.
- Fixed bot backups and imports mixing up Title, Description, Personality and Scenario. Recreate affected older backups. <!-- qol-setting:botBackupToolsEnabled -->
- Fixed Lorebook backup and import controls showing the wrong editor tab.
- Improved Memory Pack editing and removal with non-blocking confirmations. <!-- qol-setting:enableBulkMemoryManager -->
- Restored support for more than 10,000 Smart Folder assignments and more than ten folders per conversation. <!-- qol-setting:enableChatOrganizer -->

### Chat Export and Your Stats
- Improved historical model recovery in Chat Export using saved generation details. Unknown models are not guessed. <!-- qol-setting:chatExportIncludeGenerationDetails -->
- Fixed zero message counts showing as unknown and clarified Research Export message counts.
- Improved Full Research Export history retrieval and incomplete-history detection.
- Clarified Fresh and incremental export options.
- Added optional local engagement summaries with adjustable message thresholds.
- Improved recovery of saved generation details after storage errors.

### Storage and reliability
- Reduced background checks when Chat Nudges and creator notifications are disabled.
- Improved support reports for loaded and disabled features.
- Improved Settings and Cloud Sync reliability across tabs and during storage errors.
- Improved conversation preference, picture and Memory Pack recovery.
- Replaced more blocking confirmations with in-page dialogs.

## 0.3.20

### Multi-tab performance (experimental)
- Improved chat list and page update performance.
- Added experimental multi-tab workload management. Active and protected chats keep priority. <!-- qol-setting:adaptiveTabLifecycle -->
- Reduced unnecessary saved-list refreshes and memory usage.
- Replaced blocking folder removal confirmations with in-page dialogs.
- Improved multi-tab performance diagnostics.
- Reduced unnecessary background timers and message updates while tabs are hidden.
- Added optional adaptive background resource saving for desktop tabs with adjustable idle pacing. <!-- qol-setting:adaptiveTabLifecycle -->

### Chat & startup reliability
- Improved Keep my current chat position while typing on desktop and mobile. <!-- qol-setting:keepChatPositionWhileTyping -->
- Improved extension update recovery and Firefox compatibility.
- Prioritized recently used tabs when loading optional tools.

### Browser startup & Research Export
- Replaced Research Export's blocking confirmations with in-page dialogs, including Resume and Fresh. <!-- qol-setting:showBulkChatResearchExport -->
- Improved startup performance with many tabs open. Update notices wait until a tab becomes visible.
- Reduced optional background work during Research Export.

### Runtime performance
- Improved profile, card-filtering and chat-header performance.
- Improved diagnostics for filtering, storage and API wait times.

### Chat interface
- Fixed extra blank space below replies when typing on mobile with the native chat header kept visible.
- Added a separate option to hide the rating star under AI replies. <!-- qol-setting:hideChatReplyRatingButton -->

### Personas & historical metadata
- Added optional saved Persona usage history and bot-specific Persona suggestions, including Android. <!-- qol-setting:rememberLastPersonaPerBot -->
- Fixed historical model recovery in Chat Export using matching saved message details.
- Improved Archive-assisted Persona suggestions and conflicting-tag warnings. <!-- qol-setting:autoPersonaRules -->

## 0.3.19

### Chat composer fixes
- Moved formatting shortcuts above the native message box to prevent overlapping text and buttons. <!-- qol-setting:showFormattingToolbar --> <!-- qol-setting:allowTypingWhileAiResponding -->

### Chat folders
- Improved chat folder saving across tabs and removed old Smart Folder assignment limits. <!-- qol-setting:enableChatOrganizer --> <!-- qol-setting:enableChatSmartFolders -->

### Storage & recovery
- Improved settings, folder and Cloud Sync recovery when saved data cannot be read correctly.
- Added local recovery for generation details that fail to save.

### Chat & roleplay
- Added the Active NPC Control OOC preset. Existing users can add missing defaults without replacing custom presets. <!-- qol-setting:addDefaultOocTemplates -->
- Reworked Auto IMG with Start/Stop controls, a reply interval and IMG now. Works even when QoL hides the native image button; normal image limits apply. <!-- qol-setting:showAutoImageInlineButton --> <!-- qol-setting:autoImageEveryReply -->
- Added optional desktop Story Dashboard side panels and a guard against unwanted QoL Persona switches. <!-- qol-setting:enableStoryDashboard -->
- Added local conversation-specific style and Persona preference backup and import. <!-- qol-setting:enableConversationStyleProfiles -->
- Added preferred character gallery images as fallback portraits and improved picture backup handling. <!-- qol-setting:enableCustomPictureLibrary -->

### Chat export & performance
- Improved Chat Export recovery of historical model details from local saved data. <!-- qol-setting:chatExportIncludeGenerationDetails -->
- Improved chat folder performance.

## 0.3.18

### Generation metadata & performance
- Fixed delayed or failed generations being incorrectly attributed in model details and quota tracking.
- Reduced unnecessary generation detail and context meter updates.

### Settings & documentation
- Changelog entries can now open and highlight their related Settings option.

## 0.3.17

### Performance & reliability
- Improved Android settings refresh and saved-list recovery.
- Improved card filtering performance, especially on Android.
- Improved browser Cloud Sync to prevent saved lists being cleared by incomplete data.

### Chat & roleplay
- Added Casual Text Chat Mode as a built-in OOC preset and optional per-chat style profiles for manual or Send-time guidance. <!-- qol-setting:addDefaultOocTemplates --> <!-- qol-setting:enableConversationStyleProfiles -->
- Added an optional Story Dashboard with Memories, read-only Rulebook meters, Persona references and shortcuts to story tools. <!-- qol-setting:enableStoryDashboard -->
- Added character assignments, expression labels, filters and preferred images to Picture Library. <!-- qol-setting:enableCustomPictureLibrary -->
- Added an option to automatically request an image after each new AI reply, with per-chat overrides. <!-- qol-setting:autoImageEveryReply -->
- Added an optional 1–10 Continue queue with cancellation, hidden-tab pause and resume, and compact chat controls. Normal generation limits apply. <!-- qol-setting:enableContinueQueue -->

### Chat export
- Added optional native Memories to normal Chat Export. Censored exports omit Memory content. <!-- qol-setting:chatExportIncludeNativeMemories -->
- Fixed complete chat exports being marked incomplete due to differences in the native message count.
- Improved repeat exports by refreshing short histories or appending new messages to longer verified captures.

## 0.3.16

### Settings & documentation
- Reorganized the changelog into current and legacy release histories, with clearer language and grouped changes.
- Every release and category can be expanded or collapsed. Search release notes locally, and open older releases only when needed.
- Expanded collapsible Settings sections, including Help, Features, Changelog and named groups inside Settings cards.

### Performance & reliability
- Reduced repeated settings reads and tab activity saves when many tabs open.
- Reduced repeated beta capability checks and unnecessary idle Stats scans.
- Reduced duplicate generation-detail saves and improved export performance reports.

### Cloud Sync
- Reduced unnecessary Cloud Sync checks and added separate upload delays for settings and saved lists.
- Added adjustable sync check intervals and manual refresh. Local changes remain saved when service limits are reached.
- Improved saved-list sync and linked-device loading.

### Cards & listings
- Restored optional bot rating percentages where native scores are missing, including Favorites.

### Lorebooks & creator tools
- Improved bulk Lorebook backups and imports on the native entry layout, including delayed and short entries.

### Loading & resource saving
- Reduced startup work by loading optional creator and Story Mode tools only when needed.
- Added per-bot and per-chat system font and performance preferences.
- Improved diagnostics and reduced unnecessary generation detail refreshes.

## 0.3.15

### Chat & roleplay
- Added automatic Persona selection for new chats using your rules, including inactive desktop tabs. Existing chats and manual choices are protected. <!-- qol-setting:enableAutoPersonaAssignment -->
- Improved manual Persona switching and rule matching, priorities, exceptions and suggestions from saved chat history and Archive data.
- Improved Archive-assisted Persona suggestions and short tag matching, including GL and BL.
- Added an experimental Negative Rules manager for unwanted phrases, with exceptions, testing, previews and import/export.
- Added private Negative Rules collections that can be manually added to Reply Instructions.
- Added optional last-speaker-first sorting in the Group Chat picker.
- Fixed bubble opacity and custom backgrounds with native Appearance and Toolkit colors.
- Improved access to per-chat Character Pictures and avatar replacement.
- Made the OOC popup scrollable and fixed outdated synced presets.

### Discovery & chat organization
- Improved Discovery Beta support, including blocked tags and repeated bots. Added a blocked-tag settings shortcut.
- Improved Discovery card loading and filtering performance.
- Improved manual chat folders, including bulk assignment and localized chat links. <!-- qol-setting:enableChatOrganizer -->
- Improved Smart Folder scans with saved progress, manual exclusions and account-safe resume.
- Improved manual folder saving across tabs.
- Separated Dislike and Stop recommending counts and improved queue recovery and helper-tab reuse.
- Temporarily disabled QoL's extra rating percentages because SpicyChat restored native ratings.

### Lorebooks & creator tools
- Added a shortcut to make a private copy of your own Lorebook.
- Added Lorebook entry search, sorting, duplicate checks and estimated token costs.
- Added folders, tags and notes for local Lorebook drafts, plus keyword and duplicate comparisons for saved Lorebooks.

### Generation details & Your Stats
- Moved generation usage into a compact header icon.
- Improved generation detail saving, including when Toolkit displays the badges or cosmetic tools are paused.
- Added local model evidence backup and import of matching S.AI Toolkit data.
- Improved model comparisons in Your Stats, with separate requested models, engines and confirmed actual models.
- Added a local per-chat model timeline with available timing, token and reply version details.
- Improved generation storage diagnostics.

### Android & sync
- Improved Android Report Link Collector storage, touch controls and Copy/Clear options.
- Improved interrupted automatic Persona assignment recovery on Android.
- Added sync shortcuts for text rules, writing presets and automatic Persona settings. Fixed OOC preset syncing.

### Settings & reliability
- Added goal-based Quick Setup previews and improved Settings search.
- Added feature timing details and checks for missing rules or settings.
- Fixed Your Stats trying to start while QoL is paused or still loading.

## 0.3.14

### Creator tools & native compatibility
- Fixed Lorebook entry expansion on the new native entry layout.
- Prefer native generation presets, formatting buttons and excluded-tag grouping where available. Older QoL profiles can still be exported.
- Native chat appearance takes priority by default. Optional QoL bubble styling and color overrides remain available.
- Improved native Memory selection and added highlighting for incorrectly rated Memories.
- Added support for native Story Clocks and Story Moments in chat tools and exports.
- Added manual JSON exports of native creator performance metrics.

### Your Stats, exports & organization
- Improved generation detail saving across tabs, even with message badges hidden.
- Expanded Your Stats recovery of tags, creators, languages, Memories, reply versions and model details from exports.
- Organize loaded native Memories into local folders, and create custom Context Keeper folders independently.
- Added narrative perspective presets in Reply Instructions, optional native sidebar sign-out confirmation, and safe shortcuts for pinned chat tools.
- Added Command Palette shortcuts to export Performance Metrics, compare replies and save or restore listing positions.
- Added an option to hide the NSFW switch status in the extension popup and moved Community & Feedback above Open settings.
- Reorganized Your Stats into seven sections with shared account and date controls.
- Improved Stats imports and scans to avoid duplicates or overwriting newer data. Restored saved generation and action details in Research Export.
- Fixed statistics scans rejecting larger native history pages.

### Reliability & community feedback
- Expanded Your Stats with imported model comparisons, OOC counts, Memory, story and character summaries.
- Fresh Speed exports no longer clear the historical character information saved by full Research Export.
- Added optional community feedback reminders, review links and a community survey in Help.
- Improved Research Export completion and download diagnostics.
- Fresh Research Export keeps previously verified character data as a fallback.
- Fixed Context Keeper saving on localized pages and across tabs. Added clearer messages for unsaved chats.
- Added six OOC presets for continuity, corrections, character knowledge, repetition, independent characters and pacing.

### Chat & memory improvements
- Clarified that Context Keeper can be used independently of native Memory Manager or alongside it.
- Fixed Context Keeper skipping distinct facts with similar words or dropping pinned facts.
- Keep selected Memories now preserves pins and marks Memories that exceed native import limits.
- Explicit OOC and /cmd instructions are no longer treated as automatic story facts.
- Full Research Export includes available local generation, model and action details. Speed remains messages-only.

### Export, backup & support fixes
- Fixed chatbot folder controls appearing on app download pages.
- Improved Your Stats import recovery after a SpicyChat tab disconnects.
- Improved Research Export timing reports.
- Improved empty character record detection and preservation of earlier saved character information.
- Improved support reports for disconnected tabs and connection errors.
- Improved Token Optimizer comparisons when Lorebook dates or entry IDs cannot be verified.

## 0.3.13

### Automatic Persona assignment
- Added optional automatic Persona selection for new chats using SpicyChat's Persona picker. Existing chats and manual choices are left alone.
- Choose Personas by bot tags, names, titles, descriptions or IDs, with combined rules, exceptions and previews.
- Added whole-word, exact and partial matching for Persona rules, including short labels like GL.
- Added a chatbot tag picker and helpful warnings for unknown tags when creating Persona rules.
- Added text import for up to 2,000 Persona rules with duplicate and conflict checks.
- Optionally reuse the last known Persona from your saved chat history. Your Stats can also suggest rules for you to review.
- Prevented automatic Persona selection from repeating when the picker refreshes or you manually switch Personas.
- Removed Show more buttons from chat Persona selection to make the selection buttons easier to use. Expandable descriptions remain on My Personas.

### Discovery & conversation history
- Opening a bot temporarily hides it from Discovery until you interact or close its last chat tab.
- Mark bots as Opened after sending a message, saving a greeting edit, finding past activity or manually marking them as seen.
- Saved greeting edits no longer count as user messages when recording confirmed Opened activity.
- Added a review in Your Stats to find bots you've actually chatted with.
- Improved chat tags at the start of conversations, including when switching Personas or when bot information takes longer to load.
- Moved bot tags and group-chat selection options into Chat Settings.
- Fixed Settings search sometimes taking you to the wrong option.
- Changed public bot rating scores from decimals to percentages.
- Removed the duplicate Has Lorebook discovery filter because SpicyChat now offers its own. Public Personality and My Creations filters remain available.

### Chat and creator tools
- Removed duplicate formatting shortcuts when native controls are available.
- Fixed formatting buttons moving around near the message box.
- Fixed duplicate Review writing buttons, overlapping writing tools and typing-cursor issues in editors.
- Added picture imports from supported image links and a temporary "Change Me" cover for Chatbots and Lorebooks.
- Improved Persona Lorebook backup and restore guidance.
- Improved Lorebook backups to retain entry IDs, dates and order when available.

### Lorebooks, SCT & performance
- Fixed Lorebook imports targeting the wrong entry when names are identical.
- Token Optimizer can compare estimated Persona and Chatbot Lorebook usage, including duplicates, token limits and entry order.
- Added exports of selected Lorebook entry information without private entry text or chat messages.
- Added manual SCT project linking using a one-time approval code.
- Improved Lorebook, saved-list and Archive transfer performance.
- Improved Opened tracking and reduced unnecessary background work in Custom Lite builds.
- Improved support reports for Opened history and missing bot ratings.
- Added Macgyver16502 to the tester credits as a Top 2 Bug Hunter.

## 0.3.12

### Organization & creator tools
- Added shortcuts to manage creations in SCT or save public reference resources.
- Added private star ratings and written reviews for bots, Lorebooks and Rulebooks, separate from public scores and native votes.
- Added Later, folders, tags and notes for Lorebooks and Rulebooks.
- Expanded Your Stats with private review statistics, preference suggestions and conversation statuses.
- Added Quick Bot Preview to inspect public bot details and greetings without starting a chat.
- Improved compatibility with SC Creators so QoL card actions stay separate from its overlay.

### Chat & bot cards
- Added an option to show bot tags at the start of a chat again.
- Added an option to display group-chat bot choices across multiple rows instead of scrolling sideways.
- Fixed ad hiding sometimes removing the group-chat bot selector and chat introduction.
- Added available native bot rating scores to cards, including My Creations.
- Added rating score sorting and filters in My Creations, plus locally recorded rating changes in Your Stats.

### Interface & performance
- Fixed Create and My Creations opening incorrectly from the mini sidebar, with smoother transitions.
- Fixed clipped mini-sidebar shortcuts and badges; Your Stats and Later now use icons when collapsed.
- Made hidden sidebar and top-bar items stay hidden when the website refreshes its interface.
- Improved large bot listing, Bot Organizer, creator filtering and tag alias performance.
- Improved long-chat, animated image, composer and draft recovery performance.
- Reduced unnecessary background checks, especially in inactive tabs and on Android.
- Fixed interrupted card filtering so it can resume safely after switching tabs.
- Improved troubleshooting for chat loading, tab cleanup, Persona backups, Creation Audit and Lorebook imports.
- Improved Speed Export ZIP verification and completion diagnostics.

## 0.3.11

### Creator tools & organization
- Improved Persona backup checks for Lorebook and Rulebook attachments.
- Added a direct folder button on conversation cards to add or remove local folder assignments without entering bulk selection.
- Fixed Creation Audit and My Creations filters treating unchecked Lorebook attachments as missing.
- Improved plain Lorebook JSON merge review directly on the Entries tab.
- Improved language filtering for explicit labels like [FR].
- Added an option to hide Playing as Persona without disabling Persona detection or switching.

### Export, Android & generation tracking
- Improved Research Export Resume, conversation discovery and ZIP completion reports.
- Fixed Android tabs restoring deleted data, including Persona settings.
- Aligned Speed and normal Research Export archive size limits.
- Improved Persona backups, including avatar fallback, 2,000-character Highlights and attachment information.
- Improved interrupted generation tracking without double-counting replies or guessing subscription tiers.
- Your Stats now separates directly confirmed, recovered, interrupted and unknown-tier generations.
- Improved Research Export timing reports and cancellation during startup.

### Tab protection & import fixes
- Added persistent protected conversations to prevent QoL tab cleanup, discarding and closing without pinning tabs.
- Improved plain Lorebook JSON import, entry-limit checks and cover selection.
- Automatically load more chats when filters leave fewer than 25 visible, with stop controls.

## 0.3.10
- Fixed Speed Export stopping when a history page contains more messages than requested.
- Improved Speed Export retries, resume, ZIP checks and error reports.
- Increased Speed Export parts to up to 500 conversations, within file size limits.
- Fixed empty spaces left by hidden Rulebook cards in Explore.
- Fixed the Token Optimizer button overlapping editor text.
- Improved Android tab performance and shared saved-data recovery.
- Fixed Your Stats imports of conversations split across multiple Research Export ZIPs.
- Improved Research Export Resume by reusing saved conversation lists.
- Speed Export saves downloaded messages before creating ZIPs to improve recovery.
- Protected Research Export and idle scanning from automatic tab cleanup.
- Your Stats idle scanning now gives Research Export priority and resumes on later idle checks.
- Bulk Dislike now skips bots without native rating controls instead of counting them as failed ratings. They can be checked again later.

## 0.3.9

### Chat, Persona & export tools
- Added messages-only Speed mode for Research Export, with independent resume support.
- Fixed reply version navigation overlapping when many replies exist.
- Updated Persona switching for the new Playing as button, including groups, favorites, notes and sorting.
- Added the visible Persona to JSON chat exports without changing older speaker names.
- Improved native feature and premium popup dismissal.
- Added readable Research Export copies for private GitHub backups, separate from encrypted backups.
- Generation counter stays hidden until 90% of a known limit or a native restriction. Detailed counts can remain visible in Settings.
- Improved Research Export speed and recovery in background tabs.

### Export and browser fixes
- Improved Research Export progress and reduced repeated character and Lorebook downloads.
- Fixed a character-data issue when sending saved Research Export data to GitHub.
- Clarified that the recent-bot export count is a maximum, not a requirement.
- Improved Firefox Chat Export and Research Export compatibility and history retrieval fallback.
- Fixed the Firefox popup sizing and horizontal scrolling. Chrome keeps its existing layout.
- Improved compatibility with SpicyChat's native PNG character card importer.
- Added Copy and Export buttons to Group Chat headers and improved Group Chat profile links.

### Group chats, sync & performance
- Added Group Chat profile exports with member information and improved speaker detection in chat exports.
- Improved linked-device loading and error messages in Account & Sync.
- Improved generation counter reliability across accounts, tabs and storage errors.
- Improved My Creations filtering, sorting and restoration of native order.
- Improved card filtering and reduced unnecessary work when changing pages or disabling features.
- Improved diagnostics for Research Export, generation tracking and performance testing.

## 0.3.8
- Expanded Your Stats with bot variety, conversation length and observed Rulebook attachments.
- Improved Token Optimizer accuracy, separating native counts from estimates and removing the assumed shared Lorebook limit.
- Context Keeper automatic capture is off when no choice has been saved. Existing choices are preserved.
- Fixed custom text size and line spacing being applied twice inside chat bubbles.
- Fixed creator moderation warnings overlapping editor text. Warnings stay associated with their own fields.
- Improved listing performance and fixed hidden cards reappearing after native updates.
- Made Settings start faster by avoiding repeated setup and saved-setting lookups.
- Improved older Research Export data upgrades and saved progress handling.
- Fixed queued creator backup checks continuing after stopping or leaving My Creations.
- Improved manual rating verification and missing rating control detection.
- Reduced listing lag during filtering and text updates.
- Reduced repeated card-button and premium-selector lookup work.
- Combined simultaneous Android Settings reads without keeping outdated copies.
- Improved slowdown warnings and performance diagnostics.
- Keep Android support history after downloading reports.

## 0.3.7
- Expanded Your Stats with writing, sessions, personal records, date filters, model comparisons, testing-bot exclusions and native actions.
- Improved history deduplication and separated recovered history, local actions and generation usage.
- Added bot titles, ranking metadata refresh, screenshot privacy mode and Research Export shortcuts to Your Stats.
- Added offline generation records and counts by generation type. Generation tracking starts enabled for new settings.
- Added shared Report Link Collector copy, clear and refresh controls in Advanced Settings for mobile and desktop.
- Fixed the Bot Organizer folder button flickering and shifting the chat header, especially on mobile.
- Added Your Stats with account-specific imports, resumable chat scans, activity, milestones, word estimates, bot rankings and exports.
- Added a Your Stats sidebar shortcut
- Expanded Your Stats with character details, Persona activity, calendars, milestones and activity recaps.
- Added optional idle chat history scans and daily Favorites backups, with resume support.
- Improved idle scanning to use an existing authenticated SpicyChat tab and respect enabled Favorites features.

## 0.3.6
- Updated Auto Voice for the native chat interface, including reply queues and voice controls.
- Improved generated-image links, image-only message capture and image metadata in Chat Export.
- Made Auto Voice and TTS controls easier to find in Settings.
- Improved voice controls and fixed Skip not advancing to the next reply.
- Moved Saved Rulebooks to Saved Bots & Lists and improved the Later buttons on public Rulebook cards.
- Fixed Saved Rulebooks setting persistence, added profile Later buttons, and grouped saved Rulebooks with status and history.
- Added local Rulebook observation history and bulk selection for public Lorebooks and Rulebooks.
- Improved detection of short Portuguese and Spanish descriptions across creation listings.
- Placed Rulebook Status & History directly below Lorebook Status & History in Settings.
- Improved Creator Tools connection recovery after browser background services restart.
- Limited automatic Creator Tools connection retries and combined simultaneous checks.
- Added an optional Creator Tools bulk-import index to My Creations backups.

## 0.3.5
- Changed redesigned navigation settings to start disabled and improved dependent controls.
- Fixed Lorebooks incorrectly disappearing from Persona attachment pickers.
- Improved Persona editor and backup support for Lorebook attachments.
- Improved Token Optimizer with native counts, Example Dialogue, Persona support and editable previews.
- Added Archive optimization guides, JSON import, saved recommendations and review hints.
- Added Saved Rulebooks with search and JSON backup support.
- Improved language filtering for public Lorebooks and Rulebooks.
- Improved blocking and Archive preset matching across creation types.
- Updated default protections, performance settings, Creator Setup and Creator Tools setup.
- Improved preset previews and support reports to distinguish enabled and inactive settings.
- Improved Creator Tools connection reliability and saved login protection.
- Improved Creator Tools connection checks when the server changes its status reporting.
- Reduced unnecessary QoL startup work in chatbot backup helpers and improved helper cleanup.
- Improved Group Chat member and first-speaker comparisons, text review and Persona Lorebook backups.

## 0.3.4
- Made Lorebook backups smaller and improved checks for conflicting entries in older backups.
- Improved Chatbot, Lorebook, Rulebook and Group Chat editor support.
- Added Creator Tools connection management
- Added multi-message selection and memory draft preparation in Memory Manager.
- Added a way to combine selected memories into shorter, reviewable drafts while keeping the originals.
- Improved Memory Manager compatibility with native selection, editing and longer existing memories.
- Added memory import checks to protect unfinished drafts and respect character limits.
- Improved Research Export layout on smaller screens and kept export results visible during GitHub uploads.
- Improved Research Export memory refreshes and incomplete-download handling.
- Added separate GitHub Research upload progress, time estimates and a resume button.
- Improved GitHub upload verification and retries
- Improved Context Keeper duplicate checks for changed or conflicting facts, and made reading saved facts faster.

## 0.3.3
- Improved mobile Memory JSON imports with better layout, progress, errors and duplicate protection.
- Improved Generation Quota Tracker reliability across reloads, tabs and accounts.
- Fixed estimated quota cycles and partial recovery. Added separate usage reset and history clearing controls.
- Improved generation limit and storage diagnostics, including Inspector support.

## 0.3.2
- Expanded sidebar customization with menu ordering, grouped shortcuts and a creation chooser.
- Improved generation usage tracking and estimated restriction recovery times.
- Improved Android navigation, archive storage, animation memory usage, card selection and support reports.
- Bot Status automatically skips blocked bots without removing blocks or saved history.
- Improved custom chat backgrounds, saved picture loading and native Appearance compatibility.
- Improved Creator Tools troubleshooting and Inspector diagnostics. Automated publishing remains disabled.

## 0.3.01
- Added a redesigned sidebar with grouped shortcuts, a Create chooser, configurable landing page and remembered menus.
- Added Creator Tools integration for local bot and Lorebook packages, project linking, version comparisons and release previews.
- Improved chat-to-listing navigation and protection against accidentally hidden pages.
- Improved Bot Status reports when SpicyChat returns character information that cannot be verified.
- Improved support report compression and diagnostic wording.
- Reduced unnecessary animation checks for static images.
- Fixed Later and Recovered Favorites not opening after SpicyChat updated its Favorites layout on desktop and mobile.
- Improved generation usage tracking, subscription detection, estimated recovery countdowns, daily-limit warnings and restriction history.
- Improved large Lorebook import recovery after editor refreshes or background tab delays.
- Fixed Lorebook backups stopping after 100 entries and improved bulk backup recovery and progress.
- Improved chatbot JSON imports to recognize more card formats and editor fields.
- Improved chat background compatibility with native appearance settings.
- Added a collapsible Memory Manager menu, especially useful on mobile.
- Improved Bot Status resume and handling of excluded bots and changed saved lists.
- Improved loading and retry messages for Bot Status maintenance tools.

## 0.3.0

### Settings & navigation
- Improved Settings search to find features by name, description and related terms.
- Added Enabled, Recently changed, What's new and Pinned views, a simpler Basic view, and the ability to undo recent setting changes.
- Expanded Quick setup with presets for performance, mobile, recovery, research, roleplay and local controls. Preview changes without replacing existing preferences.
- Improved Settings navigation with numbered layouts, layout previews, shareable appearance presets and a quick return to Classic.
- Added individual Settings section resets and made related settings easier to find.
- Added a Performance Center to review extension performance directly in Settings.

### Export & sync
- Added a dedicated Bot Status scan workspace with clearer progress, scan scope, unchecked bots and retry controls.
- Improved large Chat Exports with saved progress, resume, time estimates, pause and partial exports.
- Added compressed JSON.GZ exports and removed the previous history page limit.
- Improved repeat exports by downloading new messages instead of the entire chat again.
- Improved export completeness checks, progress, timings and added Clear all saved exports.

### Discovery, compatibility & performance
- Added a three-hour automatic sync interval for linked devices.
- Improved Dislike and Less Like reliability, including duplicate prevention and bulk actions.
- Extended the Report Link Collector to public creator pages.
- Improved S.AI Toolkit compatibility for message statistics, appearance, overlapping tools and recovery. Added a Settings compatibility check.
- Fixed Lorebook and Rulebook attachment choices being affected by QoL features in the chatbot editor.
- Fixed support history access and clearing from Settings opened in a browser tab.
- Improved Settings, Bot Status and chat performance.
- Improved individual and bulk Lorebook backups, including large Lorebooks and exports without tag expansion.
- Improved large Lorebook imports with saved progress, pause, resume and recovery.
