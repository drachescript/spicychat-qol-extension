# SpicyChat QoL changelog

Current release series (v0.3 and newer). Older releases: [Legacy changelog](CHANGELOG-LEGACY.md).

## 0.3.21
### Automatic image generation
- Find **Auto Image Generation** in Settings → Writing & Generation. Enable its chat controls to generate a picture after every AI reply or at a chosen interval, or request one with IMG now.
- Added an experimental 1–10 image queue. It waits for each new image and stops if the result cannot be confirmed. Group chats use the native participant picker manually. Normal image allowances apply. <!-- qol-setting:showAutoImageInlineButton -->
### Smoother chatting and browsing
- The compact mobile Bot Organizer no longer watches the page while Bot Organizer is turned off.
- Reduced unnecessary background picture refreshes while you type, scroll or wait for a reply. Custom Pictures changes you make yourself still apply directly. <!-- qol-setting:enableChatBackgrounds -->
- Reduced repeat bot archive checks while opening chats, and moved optional work out of busy typing and scrolling periods. Older storage paths no longer process unrelated bot records when reading a few saved bots.
- Broke up some longer chat and card-filter updates so the browser has more chances to respond to input, with smaller work batches during busy chat periods.
- Avoided rebuilding unchanged chat backgrounds or scanning the same message headers twice for custom pictures. Pictures still recover after native chat layout changes.
- Improved performance reports so time spent waiting is easier to distinguish from work that may interrupt typing or scrolling.
- Avoided repeated captures of unchanged Persona editor fields and prevented older avatar reads from replacing newer edits.
- Reduced repeated chat-list scans and fixed pop-out and rename shortcuts that could target the wrong conversation after a list update.
- Reduced memory retained by closed Chat Index and Chat Search tools; old search highlights are cleared when switching chats. <!-- qol-setting:showChatSearch -->

### Safer automatic tab cleanup
- Added extra checks before Auto-AFK or duplicate-tab cleanup closes or suspends a chat. Chats with observed active replies, unsent drafts, pending edits or protection are skipped, as are chats that cannot be checked safely.
- Recheck the tab and its conversation immediately before cleanup, including the duplicate tab that will remain open. Existing cleanup settings and protected helper jobs are respected.

### Language filtering and Discovery
- Expanded the language filter to 39 languages, including separate Malay and Indonesian options. Existing selections and include/exclude behavior are preserved. <!-- qol-setting:enableLanguageFilter -->
- Improved recognition of Cyrillic, Arabic-script and Devanagari languages. Uncertain languages remain visible instead of being guessed as Russian, Arabic, Chinese or Hindi.
- Added optional historical language review using public Archive metadata you have already downloaded. Historical guesses do not hide bots or assign Personas.
- Added suggestions for Discovery tags based on your observed chat history. Suggestions never change your saved filters or blocked tags automatically.

### Personas and Story Dashboard
- Made Persona sorting and the Persona picker smoother for large collections. Avoid rebuilding unchanged dropdowns or moving cards that are already in order. <!-- qol-setting:enablePersonaOrganizer -->
- Storydate and RP State Tracker now protect saved progress when another tab changes a conversation. Failed reads do not replace saved state with empty data.
- Full Persona Backup now shares its reader with Persona Organizer, so backing up Personas no longer needs the organizer interface.
- Disabled Persona Organizer tools stop watching storage and menus until they are needed again.
- Preview Persona rules across up to 100 previously observed bots at a time, including competing matches and which rule takes priority. Nothing is applied automatically. <!-- qol-setting:autoPersonaRules -->
- Added manual Persona rotation suggestions based on locally observed conversation usage. <!-- qol-setting:rememberLastPersonaPerBot -->
- Restored Story Dashboard side panels with adjustable widths on larger screens, preferred gallery previews and local conversation preference backup/restore. <!-- qol-setting:enableStoryDashboard -->
- Restored the Persona switch guard in Story Dashboard. It protects against QoL-initiated switches, not native SpicyChat switches. <!-- qol-setting:enableStoryDashboard -->

### Custom Pictures
- Show eight Picture Library previews at a time instead of loading the whole gallery at once. The existing storage limits remain unchanged. <!-- qol-setting:enableCustomPictureLibrary -->
- Preserve character assignments and expression labels in backups. Preferred gallery pictures work as a fallback without replacing a manually selected chat portrait. Oversized imports are rejected rather than silently removing pictures. <!-- qol-setting:enableCustomPictureLibrary -->
- Protect picture changes against conflicting edits from another tab. Picture removal and reassignment use in-page confirmations.

### Lorebooks, Memory and folders
- Chat folder edits now check that selected chats and folder settings are still current before saving. Renaming or deleting a folder stops if another tab added chats to it. <!-- qol-setting:enableChatOrganizer -->
- Fixed outdated Context Keeper reads after switching chats or changing saved facts. Local Lorebook Recall pauses in recognized Group Chats until individual chatbot attachments can be verified. <!-- qol-setting:enableContextKeeper -->
- Fixed Local Lorebook Recall when used without other reply tools. Recall and reply helpers stop watching chats when they are turned off.
- Fixed bot backups and imports mixing up Title, Description, Personality and Scenario. The public title is no longer copied into Description, and missing fields are not guessed. Create fresh backups if older ones contain mixed-up text. <!-- qol-setting:botBackupToolsEnabled -->
- Clarified public Title labels in saved bot metadata without changing existing backups.
- Fixed Lorebook backup/import controls showing the wrong Details or Entries state when switching editor tabs.
- Fixed stale Memory Pack edits and deletions. In-page confirmations do not block other tabs, and native memories are not deleted. <!-- qol-setting:enableBulkMemoryManager -->
- Restored support for more than 10,000 Smart Folder assignments and more than ten memberships per conversation, without silently dropping saved data. <!-- qol-setting:enableChatOrganizer -->

### Chat Export and Your Stats
- Fixed historical model recovery when matching saved evidence is available. Imported Toolkit labels remain separate, and missing models are never filled with the currently selected model. <!-- qol-setting:chatExportIncludeGenerationDetails -->
- Fixed zero message counts incorrectly showing as unknown. Research Export now separates the native counter, retrieved messages, observed alternatives and history retrieval status.
- Full Research Export continues when an explicit older-message reference shows that more history is needed. An unresolved continuation no longer claims a complete read.
- Clarified Fresh versus incremental exports and improved evidence for private research tools while preserving the existing JSON format.
- Added optional local engagement summaries with adjustable user-message thresholds. These do not change Opened, ratings, Queue or folder membership.
- Improved recovery of locally saved generation details after a failed write, using later normal generation activity rather than extra generations or polling.

### Storage and reliability
- Chat Nudges no longer keep a recurring background check running while turned off. Fixed stopping creator notification checks when disabled.
- Support and performance reports now show more information about installed, loaded and disabled tools, without including chat or Persona text.
- Improved Settings and Cloud Sync handling so failed or incomplete reads are not mistaken for empty saved data. Reduced repeated reads when tabs request Settings together.
- Improved safety when restoring conversation preferences or updating shared picture and Memory Pack data.
- Replaced more blocking browser confirmations with in-page dialogs, including local counter resets, observation clearing and conversation preference export. Cancel leaves saved data unchanged.

## 0.3.20
### Multi-tab performance (experimental)
- Reduce repeated chat-list row collection, sorting key reads and unchanged DOM writes; avoid unnecessary descendant checks in the shared page observer. Native row updates and saved/opened tracking remain active.
- Coordinate optional listing maintenance across visible unfocused desktop tabs, with bounded admission waits and foreground bypass. Recognized protected conversations, observed generation activity, edits and explicit helper work bypass experimental suspension. Missing activity evidence never authorizes conversation teardown. <!-- qol-setting:adaptiveTabLifecycle -->
- Avoid rebuilding saved-list caches for known presentation-only settings changes. Release obsolete message-root references on route changes and detached animation resources during eligible listing deep idle; retain current conversation caches and live media.
- Replace local chat-folder and bot-folder removal confirmations with asynchronous dialogs that recheck the target before applying changes. Cancellation leaves saved data unchanged.
- Report optional admission waits, shared row collection, cache-reference release and protection evidence separately from processing time; no additional native requests or polling.
- Prevent hidden cosmetic scheduler timers and repeated paused message-decoration continuations from waking without doing useful work; preserve pending dirty groups and resume when the tab becomes visible. Native generation tracking, saved/opened history, automatic Persona assignment and storage synchronization are unchanged.
- Added optional adaptive background resource saving for desktop tabs using the existing hidden-tab pause. Defer Mini Panel presentation after two minutes and drop only recreatable idle card-list cache references after ten minutes when safe (configurable idle pace). No extra network calls, polling, automatic reloads, discard decisions or guaranteed memory savings. Settings: Advanced → Performance. <!-- qol-setting:adaptiveTabLifecycle -->
### Chat & startup reliability
- Improved Keep my current chat position while typing on desktop and mobile. Preserve the native message-list position during composer focus and delayed input scroll jumps; manual scrolling, sending and conversation changes release the guard. Existing preference remains unchanged. Settings: Writing & Generation → Composer and draft helpers. <!-- qol-setting:keepChatPositionWhileTyping -->
- Handle extension-context invalidation during lazy module URL resolution and imports without uncaught promise errors or repeated imports from the stale page. Existing runtime recovery owns reload decisions.
- Keep on-demand module imports restricted to the packaged module registry and restore the standard browser URL resolver expression for Firefox add-on validation.
- Give recently accessed background desktop tabs an earlier chance at optional cold-module admission, using a shared short-lived browser tab snapshot and bounded local delays. Focused tabs and explicit work keep priority; native startup is unchanged. No native requests or polling.

### Browser startup & Research Export
- Replaced blocking Research Export confirmations (including Speed, Fresh, resume and unresolved ZIP recovery) with non-blocking in-page dialogs. Cancel preserves checkpoints; exact account and export-lock safeguards remain. Confirmation wait time is labeled separately from processing time. <!-- qol-setting:showBulkChatResearchExport -->
- Coordinate cold cosmetic module loading across background desktop tabs during startup using short browser-local admission locks, with a bounded wait and foreground bypass. Essential controls, filtering, native loading and explicit helper jobs are not deferred. Hidden tabs no longer claim update notifications before becoming visible.
- Defer new optional slow maintenance in visible but unfocused desktop tabs while the existing Research Export lock is unavailable; resume on release or foreground activation. No new native requests, polling, reloads or persistent coordination records.
### Runtime performance
- Reduced repeated profile-section scans and card-filter setup work, and combined chat-header cleanup queries. Existing card rules, archive capture, native controls and scheduling safeguards remain active.
- Separated diagnostic profile extraction, existing API waits, queued saves, storage read/write waits and merge processing. Card diagnostics now report explicit yield waits separately from filtering wall time; neither is a CPU profiler. No extra native requests, polling or generation activity.
### Chat interface
- Fixed extra blank space below the latest reply when focusing the mobile composer with Keep native chat header visible while typing enabled. Native reply controls remain accessible through the existing visibility repair; native list padding is no longer overridden.
- Added an independent option to hide the rating star under AI replies without hiding the chat-header rating button or modifying ratings. Settings: Chat → Chat top bar. <!-- qol-setting:hideChatReplyRatingButton -->

### Personas & historical metadata
- Added optional local native Persona association history and reviewed bot-specific fallback suggestions, including Android. Only already occurring native responses are observed. User-message evidence and consistent known associations are required for automatic fallback; uncertain or mixed history stays review-only. Settings: Personas & Memory → Automatic Persona assignment. <!-- qol-setting:rememberLastPersonaPerBot -->
- Fixed Chat Export recovery of retained generation evidence by matching the actual request-account scope and parsing native ISO message timestamps. Previously imported model labels remain separate from native engine evidence; unknown and conflicting models are not inferred.
- Added field-by-field coverage for optional Archive enrichment of selected local chat history. Missing metadata stays unknown, historical suggestions always require review, and conflicting labels in retained historical observations are flagged without treating them as current tags. No new Archive requests, crawling or private Persona uploads. Settings: Personas & Memory → Automatic Persona assignment. <!-- qol-setting:autoPersonaRules -->

## 0.3.19
### Chat composer fixes
- Moved extra formatting shortcuts above the native V2 message composer to avoid overlapping text and native buttons. Preserved native text mirror, caret and autosize font styling when system fonts or typing-while-generating are enabled. Settings: Writing & Generation → Composer and draft helpers. <!-- qol-setting:showFormattingToolbar --> <!-- qol-setting:allowTypingWhileAiResponding -->

### Chat folders
- Improved manual folder save conflict checks, including rename and removal, to retain unrelated changes from other tabs and reject malformed storage. Smart Folder assignments are no longer silently truncated at 10,000 conversations or ten memberships per conversation. Settings: Chat List → Conversation tools. <!-- qol-setting:enableChatOrganizer --> <!-- qol-setting:enableChatSmartFolders -->

### Storage & recovery
- Added strict shared settings and folder storage reads for sensitive operations. Incomplete projections and malformed sync list snapshots stop reconciliation rather than being treated as empty data. This is an extension-side safeguard, not a server quota or native APK fix.
- When a scoped generation-metadata save fails, QoL attempts to keep the record in a bounded local recovery queue and reports whether storage was confirmed. A later generation in the same conversation can recover pending records without sending new generation requests. Browser storage, Web Locks and account identification must be available; recovery after abrupt termination is not guaranteed.

### Chat & roleplay
- Added Active NPC Control as a single-line built-in OOC preset, encouraging independent NPC dialogue and actions while leaving the player under their own control. Existing users can add missing default OOCs without replacing custom presets. Settings: Writing & Generation → OOC presets. <!-- qol-setting:addDefaultOocTemplates -->
- Reworked automatic conversation images into compact Start/Stop controls above the composer, with a reply interval and immediate native image request. Uses SpicyChat’s actual Generate Image button, independently of backgrounds and portraits. Only new completed replies in the foreground chat qualify; unavailable requests are skipped and automatic images pause during Continue Queue. Normal image allowances apply. Settings: Writing & Generation → Composer and draft helpers. <!-- qol-setting:showAutoImageInlineButton --> <!-- qol-setting:autoImageEveryReply --> Auto IMG and IMG now also work when the native image icon is hidden by QoL’s own Hide chat image button setting; the icon stays hidden and native restrictions remain respected.
- Added optional desktop Story Dashboard side panels when the native chat has sufficient free space, with the existing dialog available on narrower screens. Character meter ownership is not inferred and native meters remain read-only. A saved Persona reference can guard QoL-initiated switches and show alternative saved Personas; native switches and AI prompt changes are not locked. Settings: Writing & Generation → Reply Instructions. <!-- qol-setting:enableStoryDashboard -->
- Added explicit conversation-specific style and Persona-reference backup/import for the same saved chat. These private records are not automatically uploaded to Cloud Sync. <!-- qol-setting:enableConversationStyleProfiles -->
- Preferred character gallery images can act as a fallback portrait when custom character pictures are enabled; explicit chat portraits take precedence. Image backup normalization preserves character assignments and expression labels, and oversized image merges are rejected instead of silently evicting images. Existing 30-image / 24 MB limits remain. <!-- qol-setting:enableCustomPictureLibrary -->

### Chat export & performance
- Explicit generation-detail exports can look up retained local model evidence by exact account, conversation, message ID and timestamp, even when the display cache has pruned that evidence. Missing or mismatched evidence is not replaced with the current model. No additional native history requests. <!-- qol-setting:chatExportIncludeGenerationDetails -->
- Reduced repeated folder snapshot normalization and folder-rule lookup work, while retaining storage and route checks. No new routine polling or telemetry.

## 0.3.18
### Generation metadata & performance
- Delayed native generation responses remain associated with their original request; the observer does not impose a 60-second generation timeout. Failed HTTP responses and application error payloads no longer produce successful generation-model evidence, even when the quota tracker reads the same response. Mismatched conversation identities and non-bot response messages are rejected; failed or unconfirmed responses do not acquire successful reply attribution in quota tracking. Requested models, reported engines and explicitly resolved models remain separate; historical mappings are not inferred.
- Reduced redundant generation metadata rendering and context-warning DOM updates. Avoid sorting the entire shared metadata display cache when both retention classes are within their existing limits, and persist required evictions even if a patch adds no new evidence. No additional network requests or periodic scans.

### Settings & documentation
- Changelog entries can now link directly to the relevant QoL setting. The shortcut opens the correct Settings section and highlights the control without changing it. Older entries without links still work normally.

## 0.3.17
### Performance & reliability
- Android foreground refresh retains cached lists if a storage projection is incomplete, avoids rebuilding settings/filter caches when settings are unchanged, and uses a set for granular settings key reconciliation. Native storage preparation and memory-pressure improvements still require the APK service.
- Reduced repeated card-rule matching, retained the original exact/token boundary and alias checks, and shortened Android listing work slices even on small grids.
- Browser Cloud Sync now aborts list reconciliation when existing local members have no journal operation, instead of treating missing journal entries as deletions. Explicit removal records still work; storage read failures no longer look like empty lists in initialization or merge verification. This does not change the Android host storage service.

### Chat & roleplay
- Added Casual Text Chat Mode as a single-line built-in OOC preset (existing users can add missing defaults). Optional conversation-specific style profiles save a local preference for saved chats, support manual insertion and configurable reinforcement on user-initiated native Send-button clicks, and never generate a message independently. Settings: Writing & Generation → OOC presets; Writing & Generation → Reply Instructions. <!-- qol-setting:addDefaultOocTemplates --> <!-- qol-setting:enableConversationStyleProfiles -->
- Added an opt-in Story Dashboard with on-demand native Memories, read-only mounted Rulebook meters and journals, local Persona reference snapshots, and links to existing RP State Tracker, Context Keeper and picture tools. No native status edits or automatic Memory reads; Persona reference snapshots do not enforce server prompt changes. Settings: Writing & Generation → Reply Instructions. <!-- qol-setting:enableStoryDashboard -->
- Existing local Picture Library supports character assignment, manual expression labels, a character filter and a preferred gallery image while retaining its existing 30-image / 24 MB safety limits. No automatic image generation, creator-side writes or gallery upload was added. Settings: Custom Pictures → Picture Library. <!-- qol-setting:enableCustomPictureLibrary -->
- Added an independent, opt-in automatic picture request after every completed new AI reply. Existing per-chat IMG settings support interval 1 and can override or inherit the global default; native readiness, allowance and availability still apply. No image requests on history hydration or hidden tabs; busy requests are skipped rather than queued. Settings: Custom Pictures → Automatic conversation images. <!-- qol-setting:autoImageEveryReply -->
- Added an optional Continue queue: choose 1–10 native Continue presses and start manually. QoL waits for each new reply and the latest native Continue control before proceeding. Cancel remaining presses anytime; errors, manual actions and chat changes stop the queue. Hidden tabs pause remaining presses and resume in the same visible chat; explicit runtime suspension still stops the queue. It does not retry failed requests, send user messages or bypass normal generation limits. Settings: Writing & Generation → Composer and draft helpers. <!-- qol-setting:enableContinueQueue -->

- Fixed the Continue queue crowding out native composer controls by moving it to a compact separate row. Added pause/resume diagnostics and a five-minute hidden-tab pause limit.

### Chat export
- Normal chat export can optionally include native Memories using the Research Export API and its 50-item cursor pagination, scoped to the current conversation. Memory status is independent of transcript verification; partial or unavailable snapshots are clearly labeled. No background capture, no memory text in message checkpoints, and censored exports omit native Memory content. Settings: Chat → Chat Export. <!-- qol-setting:chatExportIncludeNativeMemories -->
- Chat export now verifies the active API chain separately from the native reported message counter. A stable count discrepancy no longer makes a fully linked terminal capture incomplete. Missing IDs, broken links, duplicate rows, changed snapshots, interrupted pagination and conflicting mounted message IDs/order still prevent verification; append-only snapshots retain their older-history warning. JSON and human-readable formats preserve the native count as an advisory.
- Normal Export now refreshes verified short API captures in place, including newly generated messages and edits. Longer terminal captures can automatically append new messages when the saved head overlaps in order; older history is not revalidated by an append. Unsafe or interrupted refreshes retain the old checkpoint and show the fresh-capture action outside Advanced. Native count discrepancies remain visible and do not become proof of complete history.

## 0.3.16
### Settings & documentation
- Reorganized the changelog into current and legacy release histories, with clearer language and grouped changes.
- Every release and category can be expanded or collapsed. Search release notes locally, and open older releases only when needed.
- Expanded collapsible Settings sections, including Help, Features, Changelog and named groups inside Settings cards.

### Performance & reliability
- Reduced repeated background settings reads and combined nearby tab activity saves when many tabs open at once. Existing tab protection rules remain unchanged.
- Combined repeated SpicyChat beta capability checks across desktop tabs so the same observation does not need to be saved repeatedly. Idle Stats scans now skip account and research checks when all enrolled daily work is already current.
- Avoided repeatedly saving identical generation details when the same chat history is loaded again. Improved local performance reports for generation metadata saves and Research Export startup. Waiting for the browser is measured separately from local processing. No extra SpicyChat requests are made.

### Cloud Sync
- Cloud sync no longer checks the server just because its background runtime wakes up. Local changes are saved for later upload, with separate waiting times for blocked bots, other saved lists and settings. Existing choices about what to sync and in which direction stay intact.
- Choose how often this device checks for changes from other devices, or check manually. Cloud service limits pause requests temporarily without deleting local changes. The updated timing controls require the corresponding sync service on Android.
- Reduced redundant saved-list reads and prevented list-only checks from advancing the general settings download position. Linked devices load when requested, rather than whenever Settings opens. The service still uses a shared download feed, not separate server-side streams for each category.

### Cards & listings
- Restored the optional bot rating percentage as a per-card fallback, including Favorites. Native percentages take priority, even if they load later; QoL reuses available score data and only queues rating lookups for supported cards still missing a score.

### Lorebooks & creator tools
- Improved bulk Lorebook backup checks for navigation within SpicyChat. Backups and imports now wait for the actual entry list and count rather than failing as soon as the editor opens. If the API cannot verify entry IDs, QoL can use fresh editor data without inventing IDs or accepting incomplete backups.
- Fixed the importer missing native EntryListItem cards, including short entries. The existing-entry check and backup reader now recognize nested list headers, delayed rows and native count changes; filtered or incomplete lists cannot authorize imports or full backups. Long editor-based verification reports progress to the saved import so it can finish without resending confirmed entries.

### Loading & resource saving
- Avoid loading several optional creator and Story Mode tools until their page or an explicit action needs them. Tabs paused in the background defer most optional module loading until opened again. Some visual and search tools also wait for the initial chat history to settle. Early generation tracking and dedicated workers remain available.
- Added optional system-font presentation and performance pacing rules for exact chatbot or saved conversation IDs. These do not change global feature switches or block native resources.
- Improved local diagnostics for optional module loading and Lorebook editor readiness.
- Repeated history responses that contain no changed generation details no longer restart the visual metadata update. Added optional measurements for reading generation responses, visible and hidden tab stalls, and missing native subscription labels. Quota accounting and research behavior remain unchanged.

## 0.3.15
### Chat & roleplay
- Automatically choose a Persona for new chats using your rules. QoL reads available bot information, works in loaded inactive desktop tabs, and uses SpicyChat's own Persona picker. Existing chats and manual choices are protected; unknown information is not guessed. Settings: Personas & Memory → Automatic Persona assignment. <!-- qol-setting:enableAutoPersonaAssignment -->
- Improved manual Persona switching through the native three-dot menu. Rules support priorities, whole words, combined conditions and exceptions. Review suggestions based on your saved Personas and chat history, with optional public Archive lookups for missing bot details. No private chat data is uploaded or converted into rules automatically.
- Improved public Archive suggestions using exact bot IDs, source dates and tag/text evidence. Optional bulk metadata lookups run one manually selected group at a time, with cancellation and a small local cache. Conflicting labels are flagged for review; short labels such as GL and BL do not match unrelated words or words joined by underscores.
- Added an experimental Negative Rules manager in Reply Instructions for unwanted phrases. Choose where rules apply, exceptions, whole-word or case-sensitive matching, and preferred alternatives. Test against sample text, preview guidance and import or export rule files.
- Save private Negative Rules collections for a selected account and append reviewed guidance to Reply Instructions without replacing existing instructions. Conflicting edits are checked before saving. Automatic reply detection, instruction insertion and direct rule sync are not available yet.
- Added optional last-speaker-first ordering for the manual Group Chat picker. It changes the display order only and does not select a speaker or generate a reply.
- Fixed chat bubble opacity with native Appearance colors without fading text or overriding Toolkit colors. Improved custom backgrounds so native chat surfaces do not cover the picture.
- Made per-chat Character Pictures accessible even when other picture shortcuts are off. Improved avatar replacement and restoration, including responsive image sources.
- Made the OOC popup scrollable and refresh its saved presets when opened. Synced presets take priority over outdated local copies, with fallback for older installations.

### Discovery & chat organization
- Improved support for Discovery beta, including longer names and titles, blocked tags (even when clipped), and repeated appearances of the same bot. Added a shortcut to the existing blocked-tag settings; no separate blocklist or extra bot requests.
- Made Discovery card collection faster by reusing unchanged rows and updating only changed cards. Added local performance measurements to help investigate remaining lag.
- Improved manual chat folders: create folders without hiding conversations, choose folders in bulk, and recognize localized chat links. Settings: Chat List → Conversation tools. <!-- qol-setting:enableChatOrganizer -->
- Smart Folders preserve existing matches when information is missing, support manual exclusions that survive rescans and backups, and can continue large scans after applying a batch.
- Resume manual Smart Folder scans after reloading when the account and rules still match. Verify the same account for scan pages and before applying changes; preserve unrelated folder changes and reject conflicting edits. No extra account request just to restore a checkpoint. Older folder memberships are unchanged.
- Improved manual folder saves across tabs, using browser locks where available and rejecting stale edits to the same conversation instead of overwriting them.
- Dislike and Stop recommending now have separate completion counts. Reuse verified helper tabs, pause rather than clear the disabled idle queue, and do not repeat actions whose outcome is uncertain.
- Temporarily disabled QoL's extra public rating percentage and its rating-only lookups because SpicyChat restored native ratings. Saved preferences, native ratings, exact message counts and creation dates are preserved.

### Lorebooks & creator tools
- Added a shortcut to make a private copy of your own Lorebook using the existing verified backup/import workflow.
- Added read-only reviews for loaded Lorebook entries, including search, sorting, shared keywords, identical text and estimated token costs.
- Organize local chat Lorebook drafts with folders, personal tags and notes, plus search and sorting. Improved manual keyword recall previews and comparisons of overlapping keywords or identical entries in selected Persona and Chatbot Lorebook backups. These are estimates; native entry order, activation and context allocation are unchanged.

### Generation details & Your Stats
- Moved generation usage into a compact header icon. Tap it for the full count and recovery details without pushing down the three-dot menu.
- Save native generation details as soon as they are available, even when Toolkit displays the message badges or cosmetic features are paused. Retry temporary save failures and keep evidence separated by account.
- Added a lasting local model evidence store, same-account metadata-only backup and merge, and optional S.AI Toolkit Export All Data import matched to existing Research Export bot and AI message IDs. No extra native history requests or generations are required.
- Your Stats keeps requested models, returned engines, explicitly reported actual models and separate historical hints distinct. Rebuild grouped comparisons from retained records, show coverage for each type of evidence, and expand message generation details without duplicating Toolkit's display. Unknown or conflicting models are not guessed; older unmatched evidence does not affect quota counts.
- Added a local per-conversation model timeline with available generation times, durations, tokens and related message alternatives. No new history scan is needed.
- Added compact local storage and timing diagnostics for generation evidence, without extra requests or diagnostic storage scans.

### Android & sync
- Report Link Collector now uses Android's existing local storage bridge, checks saved changes, supports Copy and Clear in Settings, and has larger touch targets. Desktop and Android can collect links on Discovery and Search. No reports are sent automatically.
- Automatic Persona assignment can resume interrupted read-only work when an Android tab becomes active. It verifies the native picker and avoids submitting twice. The optional last-used Persona lookup from Your Stats is not available on the APK.
- Added shortcuts to include text rules, writing presets and automatic Persona settings in your existing sync choices. Fixed saving and syncing OOC presets across older and newer storage formats. Negative Rules collections themselves are not synced automatically.

### Settings & reliability
- Added goal-based Quick Setup previews and more everyday search terms. Review recommended additions without replacing your existing settings.
- Added on-demand feature timing breakdowns using existing local measurements, plus health checks for missing Persona rules, folder prerequisites and empty Reply Instructions.
- Fixed the Your Stats reader trying to start when QoL was paused or had not finished loading.

## 0.3.14
### Creator tools & native compatibility
- Fixed Lorebook entry expansion on the new native entry layout.
- Prefer native generation presets where available, with a safe JSON export for older QoL profiles. Native formatting keys, placeholder buttons and excluded-tag grouping no longer need duplicate QoL controls.
- Native chat colors and appearance previews take priority by default. Advanced QoL bubble styling and optional custom color overrides remain available, and saved appearance settings are preserved.
- Improved native Memory selection compatibility and highlight incorrectly rated Memories for manual review without changing or deleting them.
- Recognize visible native Story Clocks and Story Moments in chat tools and exports. Local trackers remain independent, and the context meter can use the displayed native capacity without claiming exact usage.
- Added a manual JSON snapshot of native creator performance, including available chart rows and reporting-range evidence. Private creator metrics remain separate from Your Stats and are not uploaded.
### Your Stats, exports & organization
- Generation and model details are collected when the usage tracker is enabled, even with message badges hidden. Tabs now save individual metadata updates without replacing another tab's records.
- Your Stats can recover popular tags, creators, languages, Memory creation dates and retained response branches from exports. More model-bearing records are kept locally; unknown or conflicting models are not guessed.
- Organize loaded native Memories into local folders, and create custom Context Keeper folders independently.
- Added narrative perspective presets in Reply Instructions, optional native sidebar sign-out confirmation, and safe shortcuts for pinned chat tools.
- Command Palette can export loaded Performance Metrics tables, compare retained response branches and save or restore a position on the same loaded listing.
- Added an option to hide the NSFW switch status in the extension popup and moved Community & Feedback above Open settings.
- Reorganized Your Stats into seven sections, with shared account and date controls and clearer import coverage.
- Reimports and scans now enrich saved statistics without replacing newer histories or counting the same observation twice. Normal Research Export again includes retained generation and action observations, plus locally available message metadata when it matches the conversation, message and timestamp.
- Fixed statistics scans rejecting larger-than-requested native history pages; history identity and completion checks remain in place.
### Reliability & community feedback
- Your Stats now includes imported model comparisons in aggregate downloads, shows unknown models separately, counts explicit OOC instructions correctly, and summarizes Memory, story and character information from full Research Exports.
- Fresh Speed exports no longer clear the historical character information saved by full Research Export.
- Added optional community feedback reminders, honest review links and the community survey, with local-only preferences and a permanent Help section.
- Normal Research Export now delivers verified part and completion diagnostics reliably through the same critical delivery path as Speed.
- Fresh Research Export preserves account-matched verified character snapshots for historical fallback if a live refresh fails.
- Fixed Context Keeper save issues on localized chat pages and when another tab updates the same conversation. Unsaved chats now explain why Keep is unavailable instead of repeatedly attempting to save.
- Added six focused OOC presets for continuity, corrections, character knowledge, repetition, independent characters and natural pacing. Add missing defaults without replacing your own presets.
### Chat & memory improvements
- Clarified that Context Keeper is a free local alternative and can be used independently of native Memory Manager tools, or alongside them.
- Context Keeper no longer skips distinct facts just because they use similar words, and keeps pinned facts when automatic notes reach their limit.
- Keep selected Memories now carries verified pins into Context Keeper. Long Memories that exceed the native import limit are clearly marked instead of blocking other selected Memories.
- Explicit OOC and /cmd instructions are no longer treated as automatic story facts.
- Full Research Export now includes locally saved generation, model and action observations when available. Your Stats shows imported observations separately from live tracking; Speed Export remains messages-only.
### Export, backup & support fixes
- Fixed chatbot folder controls appearing on app download pages.
- Fixed Your Stats imports stopping when their connected SpicyChat tab disconnects. Reconnect safely without losing saved statistics.
- Improved Research Export timing reports to distinguish slow downloads from waiting between requests. Existing download and history checks are unchanged.
- Clarified when SpicyChat returns an empty character record rather than a failed connection. Earlier saved character information is kept when available.
- Improved support reports to distinguish tabs that do not respond from connection errors and timeouts.
- Improved Token Optimizer handling of conflicting Lorebook dates and unverified entry IDs, so uncertain data does not produce misleading token comparisons.

## 0.3.13
### Automatic Persona assignment
- Added optional automatic Persona selection for new chats using SpicyChat's Persona picker. Existing chats and manual choices are left alone.
- Choose Personas based on bot tags, names, titles, descriptions or IDs. Combine rules, add exceptions and preview which Persona would be chosen.
- Added whole-word, exact and partial text matching. Short labels such as GL no longer match unrelated words like "single" or "glowing" in older rules.
- Added a chatbot tag picker and helpful warnings for unknown tags when creating Persona rules.
- Import up to 2,000 Persona rules from a text file or pasted text, with checks for duplicates and conflicting rules.
- Optionally reuse the last known Persona from your saved chat history. Your Stats can also suggest rules for you to review.
- Prevented automatic Persona selection from repeating when the picker refreshes or you manually switch Personas.
- Removed Show more buttons from chat Persona selection to make the selection buttons easier to use. Expandable descriptions remain on My Personas.
### Discovery & conversation history
- Opening a bot temporarily hides it from discovery. Close its last chat tab without interacting and it can appear again.
- Bots are now permanently marked as Opened after sending a successful message, saving a greeting edit, finding confirmed past activity or manually marking them as seen. Existing Opened history is preserved.
- Saved greeting edits no longer count as user messages when recording confirmed Opened activity.
- Added a review in Your Stats to find bots you've actually chatted with.
- Improved chat tags at the start of conversations, including when switching Personas or when bot information takes longer to load.
- Moved bot tags and group-chat selection options into Chat Settings.
- Fixed Settings search sometimes taking you to the wrong option.
- Changed public bot rating scores from decimals to percentages.
- Removed the duplicate Has Lorebook discovery filter because SpicyChat now offers its own. Public Personality and My Creations filters remain available.
### Chat and creator tools
- Removed the extra asterisk shortcut and avoided duplicate action and quote formatting buttons when SpicyChat's own formatting tools are available. Additional formatting options remain available.
- Fixed formatting buttons moving around near the message box.
- Fixed duplicate Review writing buttons, overlapping writing tools and potential typing-cursor alignment problems in creation editors.
- Added picture imports from supported image links and a temporary "Change Me" cover for Chatbots and Lorebooks.
- Improved Persona Lorebook backup and restore guidance.
- Improved Lorebook backups to retain original entry IDs, creation and edit dates, and saved order information when available. Missing information is left unknown.
### Lorebooks, SCT & performance
- Improved Lorebook imports to avoid updating the wrong entry when several entries have the same name. New entries may receive new creation dates.
- Token Optimizer can now compare estimated token usage for Persona and Chatbot Lorebooks together or separately, using local backups or supplied matching results.
- Compare different token limits, repeated entries and possible older-first or newer-first entry selection. These are estimates for planning, not confirmed SpicyChat activation or token usage.
- Download selected Lorebook entry information for use with compatible tools without including private entry text or chat messages.
- Added a manual SCT project association check using a one-time approval code, without sharing your SpicyChat login or saving credentials.
- Reduced unnecessary work when using Lorebooks, saved bot lists and Archive transfer settings, and made repeat Lorebook backups more efficient.
- Improved Opened tracking during tab changes and failed updates, and reduced unnecessary background work in Custom Lite builds without generation and action tracking.
- Improved support reports for Opened history and missing bot ratings.
- Added Macgyver16502 to the tester credits as a Top 2 Bug Hunter.

## 0.3.12
### Organization & creator tools
- Added shortcuts to manage your creations in SCT or save public resources as references, without sharing your SpicyChat login.
- Added private star ratings and written reviews for bots, Lorebooks and Rulebooks, separate from public scores and native votes.
- Save Lorebooks and Rulebooks for Later and organize them with personal folders, tags and notes.
- Added personal review statistics, preference suggestions and individual conversation statuses in Your Stats. Recovered chats with user messages are marked as played.
- Added Quick Bot Preview to inspect public bot details and greetings without starting a chat.
- Improved compatibility with SC Creators so QoL card actions stay separate from its overlay.
### Chat & bot cards
- Added an option to show bot tags at the start of a chat again.
- Added an option to display group-chat bot choices across multiple rows instead of scrolling sideways.
- Fixed ad hiding sometimes removing the group-chat bot selector and chat introduction.
- Added bot rating scores to cards, including My Creations, when available. Scores are shown as reported by SpicyChat, not as vote percentages.
- Added rating score sorting and filters in My Creations, plus locally recorded rating changes in Your Stats.
### Interface & performance
- Fixed Create and My Creations opening incorrectly from the mini sidebar, with smoother transitions.
- Fixed clipped mini-sidebar shortcuts and badges; Your Stats and Later now use icons when collapsed.
- Made hidden sidebar and top-bar items stay hidden when the website refreshes its interface.
- Improved performance when browsing large bot lists, using Bot Organizer, filtering creators and displaying tag aliases.
- Reduced unnecessary work in long chats, animated images, composer shortcuts and draft recovery.
- Reduced unnecessary background checks, especially in inactive tabs and on Android.
- Fixed interrupted card filtering so it can resume safely after switching tabs.
- Improved troubleshooting information for chat loading, tab cleanup, Persona backups, Creation Audit and Lorebook imports.
- Improved Speed Export troubleshooting so important ZIP verification and completion events are sent without waiting for routine diagnostic batches.

## 0.3.11
### Creator tools & organization
- Persona backups now wait for Rulebook and Lorebook information to finish loading. Unresolved conflicts and missing IDs remain marked as unknown.
- Added a direct folder button on conversation cards to add or remove local folder assignments without entering bulk selection.
- Fixed Creation Audit and My Creations Lorebook filters reporting unchecked attachments as missing; distinguish confirmed attachments, confirmed none and unknown, and reuse manual profile checks.
- Improved plain Lorebook JSON merge review directly on Entries without requiring a cover or detour through Details.
- Improved language filtering for explicit language labels such as [FR] in bot descriptions and refreshed cached decisions when language evidence changes.
- Added a Chat top bar setting to hide the native Playing as Persona section while preserving Persona detection and switching.
### Export, Android & generation tracking
- Research Export remembers its selected mode when resumed, improves how conversations are discovered, and provides clearer privacy-safe ZIP completion reports.
- Fixed Android tabs restoring data that was deleted elsewhere, including Persona settings. Failed or outdated storage reads no longer remove saved copies.
- Aligned Speed Research Export archive size limits with normal exports, keeping per-conversation checkpoints without unnecessary ZIP fragmentation.
- Fixed Persona backup editor loading and avatar fallback, preserved 2,000-character Highlights, and recorded separate Lorebook and Rulebook attachment evidence with timestamps and integrity hashes.
- Improved generation tracking after interruptions. Match confirmed history to pending attempts without counting them twice or guessing the subscription tier.
- Your Stats now separates generations confirmed directly, recovered from history, interrupted, or recorded without a known subscription tier.
- Improved Research Export timing reports for each stage, including request delays and download times. Fixed cancellation while export helpers are starting.
### Tab protection & import fixes
- Added persistent protected conversations to prevent QoL tab cleanup, discarding and closing without pinning tabs.
- Improved plain Lorebook JSON import compatibility with entry-limit validation and a cover selection step for files without a picture.
- Automatically load more native conversation cards when folder or chat filters leave fewer than 25 matches visible, with bounded pagination and stop controls.

## 0.3.10
- Fixed Speed Research Export stopping when SpicyChat returns more messages than requested on a page. Keep all returned messages within safe response-size limits.
- Improved Speed Export recovery with limited retries, saved progress for unfinished history, safer ZIP checks and clearer privacy-safe reports.
- Increased Speed archive parts to up to 500 conversations (with byte and ZIP entry limits), while retaining per-conversation local checkpoints.
- Fixed hidden Rulebook cards leaving empty spaces in Explore by collapsing their full grid cells.
- Fixed the Token Optimizer button overlapping native Markdown editor text by keeping it outside the layered editor field.
- Improved Android tab handling so maintenance runs in the active tab, ongoing generation and export activity stays limited, and shared saved data restores safely.
- Fixed Your Stats imports for conversations spread across multiple Research Export ZIP parts, with missing-chunk checks and account verification for newly identified exports.
- Improved Research Export Resume so an interrupted export can reuse its saved conversation list instead of repeating discovery.
- Speed mode now saves downloaded messages before building ZIP parts, so interrupted batches do not need to download completed conversations again.
- Protected Research Export and active idle-scanning tabs from QoL's inactive-tab cleanup, low-memory protection and duplicate-tab closing.
- Your Stats idle scanning now gives Research Export priority and resumes on later idle checks.
- Bulk Dislike now skips bots without native rating controls instead of counting them as failed ratings. They can be checked again later.

## 0.3.9
### Chat, Persona & export tools
- Added a messages-only Speed mode for Research Export. Export every chat without downloading Memories, character definitions or linked books; unfinished exports can resume independently of normal backups.
- Fixed reply version navigation overlapping when chats have large numbers of generated replies. Uses native first/last buttons when available.
- Updated Persona quick switching and detection for SpicyChat’s new Playing as button. Persona groups, favorites, notes and sorting are available in the updated Persona picker when Persona Organizer is enabled.
- Added the currently visible Persona to JSON chat exports without changing older message speaker names.
- Improved feature-release and premium popup dismissal by clicking the native X, including the “Want More Control?” upgrade prompt.
- Added a readable Research Export copy for private GitHub backups. Keep your normal backups encrypted while separately saving chat research as readable files.
- The generation counter now stays hidden until you reach 90% of your known message limit or SpicyChat reports a restriction. Enable the detailed counter in Settings to keep it visible all the time.
- Improved Research Export speed and recovery, especially when exporting in a background tab or resuming a saved export.
### Export and browser fixes
- Improved Research Export progress information and reduced unnecessary repeated downloads of saved character and Lorebook data.
- Fixed a character-data issue when sending saved Research Export data to GitHub.
- Clarified that the recent-bot export count is a maximum, not a requirement.
- Improved Firefox compatibility for Chat Export and Bulk Research Export, and made the page-loading fallback easier to find when full chat retrieval fails.
- Fixed the Firefox popup sizing and horizontal scrolling. Chrome keeps its existing layout.
- Improved compatibility with SpicyChat's native PNG character card importer.
- Added Copy and Export buttons to Group Chat headers and improved Group Chat profile links.
### Group chats, sync & performance
- Added visible Group Chat profile exports with member information. Chat exports preserve observed speaker names and identify unknown group speakers rather than guessing.
- Improved linked-device loading and error messages in Account & Sync. Failed device requests no longer look like an empty account.
- Improved the generation counter when switching accounts or using multiple tabs, including temporary storage errors.
- Improved My Creations filtering and sorting, including restoring the original card order.
- Improved card filtering and reduced unnecessary work when changing pages or disabling features.
- Improved diagnostics for Research Export, generation tracking and performance testing.

## 0.3.8
- Expanded Your Stats with bot variety and conversation length statistics. Record observed Rulebook attachments without guessing whether they activated or how many items were used.
- Token Optimizer now distinguishes SpicyChat counts from estimates, explains that titles are excluded and context depends on the model, improves protected-text review, and no longer assumes an unverified shared Lorebook limit.
- Context Keeper automatic capture is off when no choice has been saved. Existing choices are preserved.
- Fixed custom text size and line spacing being applied more than once inside chat bubbles.
- Fixed creator moderation warnings overlapping editor text. Warnings stay associated with their own fields.
- Reduced repeat listing scans, fixed hidden cards reappearing after native updates, and combined queued message updates safely when switching pages.
- Made Settings start faster by avoiding repeated setup and saved-setting lookups.
- Made older Research Export data upgrades faster by processing summaries in small batches and saving verified ZIP progress safely. Existing resume points are preserved.
- Cancel queued creator backup checks when the run stops or leaves My Creations. Read-only checks and helper-tab protections remain in place.
- Manual rating shortcuts now check SpicyChat’s saved result. Missing rating controls are reported without assuming a bot is unavailable.
- Reduced listing lag by combining repeated filtering and text display updates into smaller batches.
- Reduced repeated card-button and premium-selector lookup work.
- Combined simultaneous Android Settings reads without keeping outdated copies.
- Added warnings for repeated or long browser slowdowns, clearer elapsed-time labels and counts of checks that found no messages.
- Preserved Android support history after verified report downloads for regression comparisons.

## 0.3.7
- Expanded Your Stats with writing and session statistics, conversation length, personal records, date filters, testing-bot exclusions, screenshot privacy, local model comparisons and confirmed native actions.
- Updated saved history without duplicates. Kept recovered history, locally recorded actions and generation quota separate.
- Added bot titles and account-verified ranking metadata refresh, screenshot privacy mode, and Research Export shortcuts in Your Stats.
- Added offline access to saved generation records and counts by generation type. Generation tracking starts enabled for new settings.
- Added shared Report Link Collector copy, clear and refresh controls in Advanced Settings for mobile and desktop.
- Fixed the Bot Organizer folder button flickering and shifting the chat header, especially on mobile.
- Added Your Stats with native account detection, account-separated Research Export imports, resumable conversation scanning, daily activity, milestones, estimated words, bot rankings, and aggregate exports.
- Added a Your Stats sidebar shortcut
- Expanded Your Stats with character metadata, persona activity, interactive activity calendar, milestone progress, activity recaps, and clearer generation tracker controls.
- Added optional idle scanning of verified account chat history and daily Favorites backups. Read-only checks run in small batches and can resume later.
- Improved idle scanning to use an existing authenticated SpicyChat tab and respect enabled Favorites features.

## 0.3.6
- Updated Auto Voice for the current native chat interface, added reply queueing and voice controls where native audio is observable.
- Improved generated-image links, image-only message capture and image metadata in Chat Export.
- Made Auto Voice and TTS controls easier to find in Settings.
- Improved voice controls for detached native audio and made Skip advance to the next queued or loaded reply.
- Moved Saved Rulebooks to Saved Bots & Lists and improved the Later buttons on public Rulebook cards.
- Fixed Saved Rulebooks setting persistence, added profile Later buttons, and grouped saved Rulebooks with status and history.
- Added local Rulebook observation history and bulk selection for public Lorebooks and Rulebooks.
- Improved detection of short Portuguese and Spanish descriptions across creation listings.
- Placed Rulebook Status & History directly below Lorebook Status & History in Settings.
- Improved Creator Tools connection status after browser background services restart, with local troubleshooting details.
- Limited automatic Creator Tools connection retries and combined simultaneous checks.
- Added an optional Creator Tools bulk-import index to My Creations backups, with file integrity hashes and partial export recovery.

## 0.3.5
- Changed redesigned navigation settings to start disabled and improved dependent controls.
- Fixed Lorebooks incorrectly disappearing from Persona attachment pickers.
- Improved Persona editor and backup support for Lorebook attachments.
- Improved Character Token Optimizer with native token counts, Example Dialogue, Persona support and editable previews.
- Added Archive optimization guide downloads, JSON import, cached recommendations and local review hints.
- Added Saved Rulebooks with search and JSON backup support.
- Improved language filtering for public Lorebooks and Rulebooks.
- Improved blocking and Archive preset matching across creation types.
- Updated default protections and performance settings, expanded Creator Setup and added a dedicated Creator Tools setup.
- Improved preset previews and support reports to distinguish enabled and inactive settings.
- Improved managed Creator Tools connection status, protected saved login details and recovery, while keeping setup lightweight.
- Improved Creator Tools connection checks when the server changes its status reporting.
- Reduced unnecessary QoL startup work in chatbot backup helpers and improved helper cleanup.
- Improved Group Chat membership and first-speaker comparisons, added local text review, and improved Persona Lorebook backup observations.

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
- Improved Memory JSON import on mobile browsers, including viewport-aware layouts, accessible import controls, visible progress, error and completion feedback, and protection against duplicate imports.
- Improved Generation Quota Tracker reliability across page reloads, background tabs and account changes, with persistent history reconciliation and clearer reporting of incomplete observation coverage.
- Corrected estimated quota restriction cycles, countdowns and partial recovery handling. Added separate controls for resetting estimated usage and clearing historical generation observations.
- Improved privacy-safe troubleshooting for generation limits, recovery, saved counts and storage, including Inspector support.

## 0.3.2
- Expanded sidebar customization with independent navigation options, adjustable menu order, grouped discovery and creation shortcuts, and a dedicated creation chooser. Existing cleanup preferences remain available.
- Improved generation usage tracking and restriction recovery. Partial recovery preserves the original estimated countdown, successful generations remain recorded, and unconfirmed reset times are clearly distinguished from actual recovery.
- Improved Android navigation responsiveness, archive record storage handling, animation memory use, card selection and support report reliability. Obsolete route work is cancelled, unavailable storage measurements are reported accurately, and native Android recovery no longer depends on automatic QoL reloads.
- Bot Status now removes blocked bots from pending and held scan queues automatically, without removing blocks, saved copies or status history.
- Improved custom chat background restoration and saved picture loading, compatibility with native Appearance, and access through the compact QoL menu.
- Added Inspector support for Creator Tools troubleshooting, reliable delivery of diagnostic events and confirmation of saved results. Automated publishing remains disabled.

## 0.3.01
- Added a redesigned sidebar with grouped discovery and creation shortcuts, a Create chooser, configurable landing page, remembered menus and compact spacing. Existing navigation and cleanup controls remain available.
- Added Creator Tools integration for local chatbot and Lorebook packages, account-specific project associations, version comparisons and release previews. Automated publishing is disabled.
- Improved chat-to-listing navigation cleanup and protection against accidentally hidden pages, with clearer layout diagnostics.
- Improved Bot Status reports when SpicyChat returns character information that cannot be verified.
- Improved support report compression and diagnostic wording.
- Reduced unnecessary animation checks for static images.
- Fixed Later and Recovered Favorites not opening after SpicyChat updated its Favorites layout on desktop and mobile.
- Improved the generation usage tracker with local generation counts, subscription detection and refresh, estimated restriction countdowns that retain earlier observed restriction times across restarts, last successful generation time, native daily-limit warning detection, restriction history and research exports, without browser warnings for unavailable rate-limit headers.
- Improved large Lorebook import recovery when the native entry editor refreshes or a background tab is throttled. Saved entries are confirmed before waiting for the next editor, with clearer interruption messages and entry-limit detection.
- Fixed large Lorebook backups stopping after the first 100 entries, improved connection recovery, and made bulk backups wait for active imports to finish. Backup results now explain individual failures, retain verified capture progress and save new or changed entries without rewriting unchanged local data.
- Improved chatbot JSON imports to recognize more card formats and editor fields.
- Improved chat background compatibility with native appearance settings.
- Added a collapsible Memory Manager menu to make more room for memories, especially on mobile. Remembers your choice.
- Improved Bot Status to distinguish checks that can be resumed from excluded bots retained for review, and reconsider saved checks when tracked lists change.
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
- Improved Chat Export for very large conversations, with saved progress, resume, estimated time remaining, pause and partial exports.
- Added compressed JSON.GZ exports and removed the previous history page limit.
- Improved repeat exports by reusing saved chat history and retrieving new messages without downloading the entire conversation again.
- Added clearer export completeness checks, download status, detailed export timings and a Clear all saved exports action.
### Discovery, compatibility & performance
- Added a three-hour automatic sync interval for linked devices.
- Improved Dislike and Less Like reliability, including duplicate request prevention and safer bulk actions.
- Extended the Report Link Collector to public creator pages.
- Improved S.AI Toolkit compatibility for overlapping features, message statistics, appearance settings and message recovery. Added a compatibility check in Settings.
- Fixed Lorebook and Rulebook attachment choices being affected by QoL features in the chatbot editor.
- Fixed support history access and clearing from Settings opened in a browser tab.
- Improved Settings, Bot Status scanning and chat performance by reducing unnecessary loading, refreshes and background processing.
- Improved individual and bulk Lorebook backups, including large Lorebooks and exports with tag expansion disabled.
- Improved large Lorebook JSON imports with saved progress, safe pause and resume, server write receipts, clearer recovery status and less editor background work.
