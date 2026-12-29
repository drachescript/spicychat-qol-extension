# SpicyChat QoL changelog

Current release series (v0.3 and newer). Older releases: [Legacy changelog](CHANGELOG-LEGACY.md).

## 0.3.38
- Continue independent saved-list uploads after a shard conflict, retain conflicting shards for delayed retry, report partial completion without issuing a full sync receipt, and keep retained-block review accessible when blocked-list downloads are enabled.
- Redesign Copy for ChatGPT as a responsive, keyboard-accessible in-page dialog with clearly styled primary, secondary and reset actions, labelled field groups and visible disabled states. Add scoped button affordances to other affected QoL-only dialogs without restyling native SpicyChat controls. <!-- qol-setting:chatExportCopyAction -->
- Restore the bundled legacy release notes and include the SCT association lookup page in official browser packages. Validate both at release time and preserve the Full runtime profile without regenerating away its paused-tab guard.
- Remember resumable chat export storage permission per browser device after the first decision. Allow or revoke it from Chat export settings; denied exports use a bounded in-memory path and existing captures can be cleared separately. Permission is excluded from Cloud Sync and portable settings backups.
- Extend Copy for ChatGPT with disk-backed verified exports, open-ended ranges, new-only and chatbot-only modes, optional definition fields, Markdown downloads, and a messages-only shortcut. For memory-backed histories, prepare numbered parts with configurable character limits, explicit oversized-message continuations, and checkpoint advancement only after all parts are successfully copied. <!-- qol-setting:chatExportCopyAction -->
- Differentiate native directive availability, explicit special roles, missing message bodies, verified active positions and export-relative numbering. Separate foreground ownership interruption from a changed conversation; permit one same-account, same-route in-memory retry after foreground recovery. Keep previous captures explicitly unverified when refreshing fails.
- Replace an obsolete unpublished recovery stage only when a verified active capture remains intact, two authenticated head observations agree and the stage revision matches. Preserve manual review for ambiguous or structurally invalid recovery states.
- Batch small Research Export discovery checkpoint reads into single read-only transactions without reusing them for explicit refresh; preserve durable writes and request pacing.
- Preserve concurrently changed private Persona folder-order snapshots using a device-bound observed baseline and authenticated upload confirmation. Keep the existing encrypted V1 Persona library format and review workflow.
- Extend local RP analysis to distinguish attributed fictional preferences, explicit correction questions and agency/knowledge/continuity complaints from personal preferences; retain opt-in and existing evidence.
- Add local Copy for ChatGPT in the conversation export menu, with optimized TXT/JSON clipboard and downloads, full/recent/incremental/range/budget modes, complete-message fitting, optional context and Persona details, observed generation metadata deduplication, preview and character statistics. Configure the existing Copy button to use optimized output or ask; original remains the default. <!-- qol-setting:chatExportCopyAction -->
- Bind optimized incremental checkpoints to the verified native account and conversation; compare stable IDs, content fingerprints, predecessor and position, report edits and removed active-chain messages, retain unsent records and advance only after clipboard success. Revalidate older bodies through the existing non-destructive staged recovery path rather than clearing the prior capture.
- Add browser-confirmed discard operation receipts, distinguish manual/idle/low-memory origins, log eligibility totals and skip reasons; keep active tabs excluded from discard and support callback/Promise acknowledgements. Distinguish explicit browser restoration from reload and visibility changes.
- Add local scanner HTTP body byte measurements separate from encrypted-value accounting and unavailable wire measurements, cloud revision and commit evidence, account verification and intentional queue pacing attribution. Retain Quick Dislike helper ownership after an unconfirmed closure.
- Record QoL Lorebook blocking dialog wall time separately from CPU attribution and consolidate protected Favorites cleanup selectors without changing filtering rules.
- Fix fresh creator image selection by initializing SpicyChat’s native Upload action before restoring the selected file and dispatching one change. The site installs its file handler lazily and clears the input during initialization. Suppress just that native input’s programmatic picker opening during this explicit action, restore it immediately, and fail safely if initialization cannot be confirmed.
- Share the creator picture handoff between Lorebooks and chatbots. Use the native input’s initialized DOM handler and retain a single change fallback only when that handler is already installed, and require a newly loaded native preview or crop editor before reporting progress. Default empty Picture from URL to the bundled Change Me image; restore the responsive Lorebook import toolbar and preserve native manual upload. Pause automatic Lorebook entry import if the created cover is not confirmed.
- Repair the Lorebook Change Me cover handoff: scope it to the native cover field, send a single file change, wait for a new preview or crop editor, and offer an explicit PNG download if SpicyChat does not confirm. Manual JSON creation now hands the selected temporary picture to the native uploader instead of only holding it for automatic creation.
- Add an explicit experimental encrypted causal format for scanner Favorites/Collections records and Persona history corrections. Reuse authenticated shards, retain tombstones, preserve independent changes, and keep concurrent corrections or unverifiable membership removals separate. Legacy remains the default until an uploading device opts in; older linked clients must be updated first.
- Extend local RP contextual analysis with broader agency/knowledge/consistency correction interpretation, bounded narrative and relationship cues, and ordered correction–repair–correction evidence. Incomplete reanalysis preserves previously verified observations. New themes remain subject to explicit user review before influencing For You.
- Observe only explicitly terminal complete native stream messages in opt-in live RP statistics, with a strict bounded reader and no additional requests or generation-statistics events. Unknown stream formats, partial frames and unverified alternatives are not treated as accepted narrative.
- Keep individual as well as bulk blocks when remote removal intent is unverified. Updated clients record explicit unblock proof against observed block revisions, preserve concurrent re-blocks, and continue safe additions and other list synchronization. Report retained and verified decisions without exposing blocked names in support diagnostics.
- Simplify Cloud Sync status and troubleshooting, group advanced presets and cloud diagnostics, distinguish a successful receipt from a retained block conflict, and explain common errors in plain language.
- Recognize the new native Favorites collection panel and cancel obsolete selection on collection changes; never guess a destructive menu action when the native controls cannot be verified. <!-- qol-setting:favoritePageFoldersEnabled -->
- Repair a matched Persona native dropdown stranded at the viewport origin and center the separate QoL actions dialog without replacing native actions. <!-- qol-setting:enablePersonaOrganizer -->
- Avoid repeat report-link writes when a canonical chatbot link is already confirmed in the collector.
- Add explicit experimental causal encrypted For You record migration with authenticated per-record operation identities and persistent tombstones. Reconcile disjoint edits, preserve deletion history, stop on ambiguous resurrection or conflicting edits, and verify cloud writes before acknowledging. Legacy and scanner formats remain unchanged until explicitly converted.
- Improve local RP analysis with bounded marked multiline OOC, behavior-versus-preference separation, explicit repair markers and correction recurrence. New historical samples follow native head/parent evidence; disconnected or flagged alternative replies are not analysed as accepted narrative. Preserve older observations when chain evidence is unavailable.
- Show correction and repair evidence in RP Help drafts; stop draft copying when the relevant permission is revoked. Verify live-observation storage before counting it. <!-- qol-setting:chatRpInlineAssistant -->
- Verify blocked bot mutations through the authoritative writer and saved list, including callback/Promise bridges. Keep unsuccessful selections visible for retry; close the selection toolbar after confirmed completion, avoid simulated clicks on recycled cards and respect the normal card hiding mode. <!-- qol-setting:enableBulkCardBlocking -->
- Prevent pending block additions from hiding remounted cards or deleting opened-chat history.
- Deduplicate report links by canonical chatbot ID across supported profile and bot-start URL variants; verify storage writes and keep unrecognized saved entries intact.
- Fix the inactive mobile listing layout cleanup reference and keep independent saved-list synchronization settings visible when settings sync is off. <!-- qol-setting:enableMobileListingLayoutFix -->
- Add an explicit quarantine review that can reassert reviewed local blocks on upload-capable devices without automatically accepting bulk removals. Protect managed blocked-list mirrors from stale whole-settings updates and reject conflicting same-shard uploads.
- Keep native Persona menu actions unobstructed; group QoL-only actions into one compact entry and correct their independent setting mapping. <!-- qol-setting:enablePersonaOrganizer -->
- Download individual verified Persona ZIP backups without requiring a complete roster backup; retain QoL organization metadata and integrity receipts. <!-- qol-setting:personaFullBackupEnabled -->
- Require a strict local readback before acknowledging an encrypted For You download, and support Promise-based bridge replies.
- Improve local RP clause-level contrast and distinguish scene-specific instructions from explicit theme preferences; do not reinterpret existing cached evidence automatically.

## 0.3.37
- Include the legacy changelog in release packages so Android can validate and install shared QoL updates.
- Support callback and Promise storage bridges for Cloud Sync; verify persisted receipts and list mirrors, distinguish skipped/failed checks, return ordinary sync receipts independently of private scanner work, and quarantine suspicious remote bulk blocked-list removals instead of silently deleting local entries.
- Keep native Favorites visible during folder organization, sorting and native multi-select; restore stale discovery hiding and avoid filtering into a newly created empty folder. <!-- qol-setting:favoritePageFoldersEnabled -->
- Filter confidently incompatible language families without claiming a precise language; keep unknown or potentially permitted languages visible and improve French text recognition. <!-- qol-setting:enableLanguageFilter -->
- Explain temporary Archive upload pauses without implying unsent copies were accepted.
- Include queued dated message activity in Quick scanning when Deep history recovery is explicitly selected. Do not start history reads when that task is off. Refresh visible Your Stats after a busy dashboard or hidden-tab delay.
- Retry conversation-specific pagination and unavailable-history failures once, then isolate them as partial coverage and continue other conversations; retain existing verified statistics and checkpoints.
- Retain locally acknowledged private For You record deletions and stop on an unverified resurrection; safely rebase Manual Only edits only after verifying the remote change history contains no conflicting field. Existing formats and device modes remain compatible.
- Use the authoritative blocked-list writer for explicit unblock, Settings card/bulk removal and manual addition; remove the associated legacy mirror entries without replacing unrelated blocks.
- Share recent verified rendered owner-editor backup fields with Creation Audit when enabled; distinguish their provenance from API data and unverified cached observations. Fresh audit checks bypass the cache. <!-- qol-setting:enableCreationAudit -->
- Label reused older chat-export message content as not fully revalidated in readable and JSON exports; retain fresh API capture for complete older-edit checks.
- Tighten local RP correction and explicit repair recognition without treating uncertain or fictional dialogue as enduring preferences.
- Separate Creation Audit verification gaps from actionable recommendations, with neutral badges, filters, per-field evidence labels and consistent reports; recheck incomplete audit evidence. <!-- qol-setting:enableCreationAudit -->
- Tighten public catalog transfers, private backups, imported settings, authentication and destructive maintenance boundaries; require current verification and exact archive revisions before deletion.
- Reconcile disjoint encrypted For You edits and deletions against the last acknowledged record fingerprints; retain the existing encrypted shard format and stop on conflicting changes.
- Journal Manual Only settings changes; stop on an unresolved conflict instead of automatically uploading a stale full snapshot.
- Serialize explicit content-side blocking additions; verify tab recovery writes, tab identity and cached chat-export head content.
- Resume Load All Chats alarms after worker suspension and refresh visible Your Stats after background history progress; distinguish usage summaries from dated activity.
- Treat uncertain and conditional explicit RP observations conservatively; retain local-only analysis and independent permissions.
- Reuse merged scanner evidence within the current For You session, avoid discovery work after the generated-profile limit, and carry explicit tag, trait and signal exclusions into suggested interest profiles. <!-- qol-setting:personalForYouPlacement -->
- Recover bounded native message identities when a clone receipt is detected after a history was cached. Preserve conservative lower bounds for larger histories; route successful generation invalidations through the existing manual Stats and RP-history permission checks.
- Add an explicit experimental encrypted record-shard migration and legacy recovery for private scanner and For You snapshots. Atomic authenticated manifests bind each shard to its snapshot; unchanged encrypted shards are reused, and changed/removed records replace only affected shards. Existing snapshots stay in their original format until migrated. Update linked devices before migrating.
- Improve optional local RP analysis of explicit contrast, negation, reported speech, questions, scene-specific instructions and corrections; add bounded relationship, pacing, transition and character-consistency cues. Do not interpret fictional dialogue or alternative generations as preferences.
- Reconcile the Full Settings audit with lazy panel mounting and dynamic paired readers/loaders; retain legacy compatibility values and add missing historical changelog setting links.
- Eliminate known-empty Speed Export working-checkpoint reads in newly cleared exclusive runs; preserve exhaustive fresh discovery, resume reads and verified ZIP commits. Consolidate startup journaling and verified checkpoint slices; reuse already committed staged histories and bound normal export character checkpoint reads to a run-scoped eight-record cache. Keep the queued/resumed character refresh mode consistent throughout retrieval.
- Reuse the freshly resolved chatbot editor form across field, tag, avatar and read-only checks. Skip unused moderation presentation inspection, sidebar storage callbacks, unrelated native statistics listeners and update notifications in dedicated backup helpers. Recycle inactive owned helpers after failed or cancelled captures.
- Consolidate live scanner configuration/job/device-role reads into a single storage snapshot per request guard. Keep idle eligibility, account locks, cancellation and research contention checks; distinguish account-lock, idle-policy and configuration waits from Research Export contention.
- Consolidate premium visibility restoration traversals without changing feature ownership or popup detection.
- Keep first-run setup non-modal, allow immediate manual dismissal and verify completion writes. Report setup-save errors without blocking Settings navigation.
- Restore custom chat appearance when the native Appearance drawer is mounted but closed; preserve explicit native/Toolkit color ownership. Apply custom message range colors and keep all color pickers editable, activating custom mode when edited. <!-- qol-setting:enableChatBubbleCustomization -->
- Freeze potentially animated avatar-derived backgrounds locally and recognize WebP/PNG message, listing and profile media within opt-in animation scopes. Bound canvas size and keep image viewers intact. <!-- qol-setting:reduceAnimatedBotImages -->
- Add an explicit manual discard action for eligible inactive tabs; retain active, pinned, audible, draft, protected and job exclusions, and protect native editor routes from automatic cleanup. Show skip reasons and browser-confirmed discard results, including unsupported API results. <!-- qol-setting:autoAfkEnabled -->
- Retry explicitly failed extension-update reloads with bounded delay. Keep previous runtime checks and reload safety guards.
- Recycle verified chatbot backup helpers sooner to limit retained heap; preserve editor field verification.
- Reduce repeated sidebar lookups and global notification cleanup, retain targeted mutation checks. Serialize Bot Status helper lifecycles and cache only explicitly public affirmative results.
- Preserve custom saved idle thresholds in Settings and gate manual browser discard actions on desktop capabilities.
- Improve Research Export cancellation checks during native Memory retrieval and interruption classification; preserve durable checkpoints.
- Distinguish scanner sync skips, failures, partial results and measured completed transfers with privacy-safe failure phases; add unchanged-render evidence to For You ranking diagnostics.
- Release expired or mismatched Lorebook import protection records without changing durable import ownership or write reconciliation.

## 0.3.36
- Fix Lorebook import continuation and backup count verification when the native counter uses singular “entry”; guard import reader initialization and allow cancellation during preparation.

## 0.3.35
- Restore focused stale-runtime recovery after extension reloads, with a grace period, runtime rechecks and one automatic reload attempt per tab/update.
- Set new Auto-AFK defaults to four hours while retaining saved settings; added browser-confirmed discard lifecycle diagnostics. <!-- qol-setting:autoAfkEnabled -->
- Recycle verified backup helpers after bounded reuse or high sampled heap; retain native field verification.
- Throttle repeated non-listing maintenance, classify Speed export cancellation, and separate scanner pacing from guard delay and measured sync payloads.
- Restored observed Favorites addition-date tracking for complete native collection scans, scoped to the verified account. Loaded-card sorting keeps unknown dates last. <!-- qol-setting:favoritePageSortEnabled -->
- Hardened automatic tab cleanup inventory, overlapping scans and discard confirmation; added explicit skip-reason counts without tab identities. <!-- qol-setting:autoAfkEnabled -->
- Added an optional API-confirmed NSFW badge on chatbot profiles, independent of public tags. <!-- qol-setting:showActualNsfwBadge -->
- Tap or click the Creation Audit badge on My Creations to see the exact checks and their verified source, including on phones. <!-- qol-setting:enableCreationAudit -->
- Added optional local RP narrative cue counts and counts of explicitly flagged alternative bot replies. These are separate from accepted messages and never automatically become preferences.
- Persona chat history and Your Stats can display saved QoL Persona names for known native IDs without changing native names or exports. <!-- qol-setting:enablePersonaOrganizer --> <!-- qol-setting:personaOrgDisplayNames -->
- Fixed listing page restoration losing the saved scroll position when a return requires a native URL navigation. <!-- qol-setting:paginationRememberBrowsing -->
- Improved history change tracking after starting a manual statistics scan, even with background history scanning disabled.
- Reduced repeated recommendation ranking work and redundant encrypted scanner uploads without changing the existing sync format. <!-- qol-setting:personalForYouPlacement -->
- Fixed the Persona Library & Wardrobe opening on My Personas and added visible account and storage error messages. Full Persona backups now include QoL display names, titles, notes, folders, favorites, order and ID-based assignment rules. Native names remain separate. <!-- qol-setting:personaOrgLibrary --> <!-- qol-setting:personaOrgDisplayNames --> <!-- qol-setting:personaFullBackupEnabled -->
- Added a separate option to hide the reply Listen / text-to-speech button. The microphone and other voice features are unaffected. <!-- qol-setting:hideChatReplyVoiceButton -->
- The Blocked bots manager shows a compact reason: Manual, Auto with the matched word or tag, or Unknown for entries without recorded evidence. <!-- qol-setting:blockedBotSearch -->
- Added an independent option to show a Blocked badge on conversations with blocked chatbots in My Chats without enabling all conversation list tools. <!-- qol-setting:showChatListBlockedBadge --> <!-- qol-setting:showChatListTools -->
- Added optional live RP message-length observations and an in-chat RP instruction assistant. Review drafts before copying; nothing is sent automatically. <!-- qol-setting:chatRpInlineAssistant -->
- Improved detection of contrasting preferences in explicit OOC instructions. Live generation receipts remain separate from verified chat history.
- Share an account-specific Persona folder order through optional encrypted Persona sync and review it before applying on another device.
- Improved For You diagnostics, including eligible candidates, rejection counts, profile readiness and time to the first recommendation and visible cards. <!-- qol-setting:personalForYouPlacement -->
- Reduced unnecessary repeat chat maintenance, premium cleanup and Lorebook editor work. Scanner pacing remains unchanged. <!-- qol-setting:hidePremium -->
- Improved scanner sync measurements and avoid repeatedly uploading unchanged data from timestamp-only refreshes. Added private RP analysis timing and checkpoint diagnostics.
- Added an optional quick Persona folder browser on My Personas and in the chat picker. Reorder folders by dragging or using arrows, and sort by known native creation dates from saved Persona copies. Folder order is included in backups. <!-- qol-setting:personaOrgFolderNavigator -->
- Reanalyse an individual saved conversation without disturbing the main scanner checkpoint. Set retention limits for local RP observations, prepare Persona or Rulebook instruction drafts and review Memory/Lorebook checklists. Added an optional RP review shortcut in single chats and numeric RP analysis diagnostics. <!-- qol-setting:chatRpReviewShortcut -->
- Added a JSON export of all blocked chatbots, saved block rules and available local bot details for private review. <!-- qol-setting:exportBlockedBotsJson -->
- Simplified Bot Status scan controls. Less common recovery actions remain under Advanced scan recovery.
- Your Stats can now show local and synced scanner usage separately from recovered chat history.
- Added optional experimental local RP observations in Your Stats. User and chatbot samples are kept separate, with independent permissions, exclusions and deletion controls. Confirm fictional themes yourself to optionally use them for local For You ranking. <!-- qol-setting:personalForYouPlacement -->
- Review RP observations by Persona or date range, compare recent activity, and inspect tentative OOC feedback. Choose preferred or soft-avoid themes for each profile, including temporary preferences. Copy draft RP instructions based on repeated corrections.
- Clear individual RP data categories or all observations without losing reviewed preferences. Restore reviewed preferences from a private JSON export without importing chat evidence.
- Prevented the optional chat scroll arrows from covering the mobile composer while typing. <!-- qol-setting:showScrollToTopButton --> <!-- qol-setting:showScrollToBottomButton -->

## 0.3.34
- Added individual switches for Rulebook card links, Public Personality and Discover filter shortcuts, public chatbot metadata tracking, alphabetical card sorting, Lorebook keyword layout, mobile layout adjustments, manual listing refill and footer customization. Newly exposed features start off; existing saved settings and data are kept. <!-- qol-setting:showPublicPersonalityFilterControl --> <!-- qol-setting:showDiscoveryTagFilterShortcut --> <!-- qol-setting:enableListingNameSort --> <!-- qol-setting:enableLorebookKeywordLayoutFix -->
- Turning off optional layout controls restores the native layout. Optional metadata collection stops when disabled. Improved the initial opt-in presets for older features.
- Improved generation statistics recovery after backgrounding or a storage failure. Exports can save model evidence even when the statistics display is off. Routine retries no longer show a warning, and genuine save failures are reported separately from chat messages. <!-- qol-setting:showGenerationMetadata -->
- Improved compatibility with S.AI Toolkit 1.3.8. Both extensions keep their own statistics storage, and QoL uses native message identity to avoid mixing reply versions.
- The optional Lorebook header shortcut is now off by default. Hover over or select a public book to preview its description and available entries without leaving the chat. <!-- qol-setting:chatTopBarPublicLorebook -->
- Fixed custom chat colors and fonts targeting the wrong part of a message when statistics are present. QoL colors are preferred by default; the existing native Appearance option is preserved for users who enabled it. <!-- qol-setting:enableChatBubbleCustomization --> <!-- qol-setting:chatBubblePreferNativeColors -->
- Check saved Personas for missing pictures or damaged backups and retry linked copies. Automatic setup remembers unfinished work and waits for the shared scanner.
- On supported Persona menus, automatic backup can now save a fresh copy before you delete. Choose Delete again to continue to SpicyChat’s confirmation.
- Filter the Library by folder, sort your Personas and build assignment rules by choosing a match type. Reuse pictures from older revisions.
- Wardrobe keeps your prepared picture during a rotation and warns you when linked books differ. <!-- qol-setting:personaOrgLibrary -->
- Chat exports wait longer for account checks and slow down when SpicyChat asks them to retry. Switching chats stops the old operation. <!-- qol-setting:showChatExportButton -->
- Large exports give the browser more time to respond. Old message pages leave memory sooner, and Inspector gets fewer repeated updates.
- Automatic Persona backup can discover missing Personas from the native roster, including those outside the visible cards. <!-- qol-setting:personaFullBackupEnabled -->
- Fixed Wardrobe rotation for local Personas with unverified book information. Review and confirm the missing information before continuing. <!-- qol-setting:personaOrgLibrary -->
- Open Library & Wardrobe on My Personas to create local Personas, organize them, save backups and compare older versions. Automatic backups are optional. <!-- qol-setting:personaOrgLibrary -->
- Restore individual fields or an entire revision, protect important copies and import older Full Persona ZIPs. Keep portable backups outside your browser. <!-- qol-setting:personaFullBackupEnabled -->
- Prepare a native Persona from a local copy. Review the draft before creating it. After recreation, confirm the new ID to keep earlier chat links and assignment rules together. QoL never deletes a native Persona for you. <!-- qol-setting:personaOrgLibrary -->
- Load a Persona avatar from an HTTPS image link or a local file. Saved copies can share the same image.
- Added optional encrypted Persona sync for linked devices. Review received versions before importing. You can separately enable avatar sharing. Keep a portable backup for pictures that do not fit.
- Added Speed Verify All to check entire chat histories for older edits, regenerations and deletions while still skipping unchanged backed-up chats. Interrupted runs keep their original mode. <!-- qol-setting:showBulkChatResearchExport -->
- Added an optional Image Settings shortcut in the chat header. It opens native generation settings without generating an image. <!-- qol-setting:chatImageSettingsShortcut -->
- Improved Firefox compatibility for native locks, account checks, Favorites recovery and quota information, and improved scanner sync availability messages without removing Persona correction sync. <!-- qol-setting:enableFavoritesRecovery -->
- Speed Export can now skip unchanged conversations that are already backed up in a restored ZIP cache. New and changed conversations are saved together in smaller incremental backups. You can still export every conversation, and no ZIP is created if nothing changed. Keep your previous backups. <!-- qol-setting:showBulkChatResearchExport -->
- Added Restore Research ZIP cache. Existing normal, Speed and merged ZIPs can seed an account-scoped history baseline for future incremental exports. Live catch-up checks recent overlapping messages and falls back to a full history read when necessary. Fresh and Verify all still perform full checks. <!-- qol-setting:showBulkChatResearchExport -->
- Speed and normal Research Export ZIPs can now be merged together. The newest verified chat history wins, while memories and character metadata are retained independently. Older story and generation snapshots are marked as historical, not current. <!-- qol-setting:showBulkChatResearchExport -->
- The local ZIP merger now also supports normal Research Exports. It preserves memories, character metadata, Rulebooks, Story Moments, directives and available generation evidence, and combines split conversations without fetching them again. <!-- qol-setting:showBulkChatResearchExport -->
- Added a local tool to merge existing Speed Export ZIP parts without fetching chats again. It verifies the original files and keeps new parts below 250 MB. You can also merge separate exports from the same account; duplicate conversations keep the newest verified history, even when a newer incomplete copy exists. Older ZIPs without account IDs can be merged after manual confirmation; known account mismatches are still blocked. <!-- qol-setting:showBulkChatResearchExport -->
- Chat exports now label greetings, normal messages, regenerated replies and continuations when confirmed. Older alternative replies and unknown types are kept separate. <!-- qol-setting:showChatExportButton -->
- Chat and Research exports distinguish confirmed new and cloned conversations from conversations with unknown origins. <!-- qol-setting:showChatExportButton --> <!-- qol-setting:showBulkChatResearchExport -->
- Exports check for new messages before saving or copying and retain unverified backups instead of silently treating them as complete.
- Improved checkpoint handling for larger native history pages.
- Speed Export now fills ZIP parts by compressed size instead of splitting after every 500 conversations. New parts have a 250 MB limit. <!-- qol-setting:showBulkChatResearchExport -->
- Improved Bulk Dislike helper tab reuse and readiness checks. <!-- qol-setting:bulkDislikeBlockedBots -->
- Support info now includes scanner progress, For You ranking totals, private sync status and verified incoming/outgoing list changes. <!-- qol-setting:personalForYouPlacement -->
- Simplified the large chat export heading.

## 0.3.33
- Added a Favorites heart to add or remove bots from For You, plus a quick block button. You can undo newly added Favorites. Live removal verification is still pending. <!-- qol-setting:personalForYouPlacement -->
- Added easier For You preferences for tags, personalities and multiple Personas. Mark interests as preferred, okay, avoid or excluded.
- Improved recommendations using message activity, names, titles, descriptions and available public greetings, personalities and scenarios. Common words and image-generation features no longer automatically influence recommendations.
- For You now respects native tag filters, definition sizes and the NSFW setting. Unverified bots are excluded when required by those filters.
- Added optional profiles for up to five separate interests, with manual and automatic profile suggestions. Existing exclusions and the selected profile stay unchanged.
- Added per-bot learning controls, neutral Not interested feedback and clearer explanations with examples of bots that influenced your recommendations.
- Expanded optional Archive and native catalog discovery with topic-specific results, creation and publication dates, and detected content changes. Incomplete dates are not treated as exact.
- Improved For You cards with up to 18 suggestions, full names and introductions, consistent pictures and touch scrolling. Blocked and duplicate cards are removed without leaving gaps.
- Improved recommendation loading across tabs. Empty results retry other public samples, and updates no longer rearrange cards while you browse farther down.
- Fixed the For You preference manager sometimes failing to open.
- Improved encrypted For You sync for larger profiles and reviews, including automatic sync from other verified desktop pages without opening helper tabs.
- Added quick scanner onboarding and a queue for quick onboarding, lightweight enrichment and deep history. Recent activity, Favorites and cached details take priority.
- Improved scanner speed, request pacing and reuse of saved conversation details. Verified partial results can be shared before a scan finishes.
- Improved deep-history recovery with saved progress for individual conversations and pages, including after browser or worker restarts. No message text or media links are stored in these scanner checkpoints.
- Expanded Your Stats with available Rulebook, Story Moment, Persona and model evidence, plus optional saved Memory counts. Memory text is not collected, and receive-only or disabled devices do not collect these counts. <!-- qol-setting:showGenerationMetadata -->
- Improved detection of newly created and cloned conversations. Your Stats shows verified repeated messages separately from normal totals; unverified clone history is not guessed.
- Added verified clone information to JSON Chat Export and Research Export where available. Full and partial clone history still need live verification. <!-- qol-setting:showBulkChatResearchExport -->
- Chat Export now shows captured user, bot and unknown-speaker message counts, including for large saved exports. <!-- qol-setting:showChatExportButton -->
- Improved very large chat exports and Firefox history recovery, with saved progress, longer timeouts and smaller-page retries. Tested interruption and resume with 160,000 rows in a simulated history.
- Favorites can remember your selected folder and sort order when browsing restoration is enabled. <!-- qol-setting:paginationRememberBrowsing -->
- Added an optional jump-to-page box and remembered Favorites filters, page and scroll position when returning to the list. <!-- qol-setting:paginationBottomJumpBox --> <!-- qol-setting:paginationRememberBrowsing -->
- Added Favorite collection browsing when choosing Group Chat members. You can search or copy bot IDs, and confirm exact native matches before adding them. <!-- qol-setting:favoriteGroupCollectionPicker -->
- Added an optional shortcut to public Lorebooks from the chat header, without leaving the conversation. <!-- qol-setting:chatTopBarPublicLorebook -->
- Added options to hide the manual image-generation button or its menu action without disabling Auto IMG or attachments. <!-- qol-setting:hideChatImageButton --> <!-- qol-setting:hideChatImageMenuAction -->
- Improved Auto IMG after replies and when switching tabs. Added clearer reasons when an image request is skipped.
- Improved the context meter to show native capacity and the last generation's capacity separately. <!-- qol-setting:contextWarningShowMeter -->
- Added optional native and QoL Mini ID display for Personas. Existing automatic assignments are unchanged. <!-- qol-setting:showPersonaIds -->
- Reduced unnecessary My Chats updates, card processing, Dislike helper tabs and duplicate Dislike requests.
- Prevented unnecessary reloads during initial settings loading and brief connection issues. Large-chat recovery waits for sustained issues and avoids active exports.
- Fixed Firefox card communication (OnyxMizuna, [#58](https://github.com/drachescript/spicychat-qol-extension/pull/58)).
- Improved local Inspector reports for scanner speed, recommendation results, encrypted sync, card communication errors and cache reuse.
- Added an experimental Recommended Lite build preview for Chrome and Firefox. Full remains the release version.

## 0.3.32
- Added optional quick navigation for chatbot creation and editing. Jump to editor sections, choose smooth scrolling or a different position, and show available character limits or required fields. Drafts and native validation are preserved. <!-- qol-setting:botEditorQuickNavigation -->
- Added Persona filters, grouping and search to Chat Index. Select multiple Personas, find unknown assignments, include previously used Personas and open matching chats directly from Persona Organizer. <!-- qol-setting:enablePersonaChatHistory --> <!-- qol-setting:personaHistoryIncludePrevious --> <!-- qol-setting:enablePersonaOrganizer --> <!-- qol-setting:enableChatIndex -->
- Added manual Persona history corrections and optional encrypted sync. Corrections do not change native Personas or automatic assignments.
- Improved saved Persona history, including renamed, deleted and unavailable Personas. Unverified associations are not guessed.
- Added stable Persona Mini IDs with copy buttons and support for duplicate names. Existing assignments use native IDs, and unique older name-based rules migrate safely. <!-- qol-setting:showPersonaIds -->
- Restored 10,000-character private Persona notes with character counters, autosave and manual recovery. Longer existing notes are preserved.
- Added optional Persona-linked For You profiles, adjustable recommendation weights, feedback and discovery preferences. <!-- qol-setting:personalForYouPlacement -->
- Improved scanner account detection and Persona usage tracking without counting cloned history as new activity.
- Added separate opt-in encrypted For You profile and review sync, with adjustable intervals and device directions. Conflicting copies are kept for manual resolution.
- Added conversation title templates using `{bot}`, `{persona}`, `{date}` and `{time}`. Native titles and manual choices are preserved when information is missing.

## 0.3.31
- Fixed Copy and Export using the wrong conversation when switching between saved, new or cloned chats with the same bot. Existing exports are protected.
- Improved large chat export recovery and saved progress, including harmless URL changes, slow history requests and temporary authentication failures.
- Improved Speed Research Export with saved progress, recovery of verified ZIPs, completion status and up to 500 conversations per part within file limits. <!-- qol-setting:showBulkChatResearchExport -->
- Improved Android export progress reporting to help prevent unnecessary WebView recovery during active exports. APK recovery still requires separate testing.
- Improved large export verification, including alternate replies and possible inherited clone history. Missing message links are not guessed, and original history is preserved.
- Added experimental QoL For You Home recommendations, local profiles, adjustable learning signals, feedback, reviews, explanations and private backups. Native recommendations remain available. <!-- qol-setting:personalForYouPlacement -->
- Added “What QoL thinks you like” with supporting evidence, Right/Wrong, priority and Reset options. Corrections apply immediately to the profile without turning every rejected suggestion into a dislike.
- Added optional public Archive discovery for relevant, recent and lesser-known bots. Recommendations are ranked locally, and private reviews or usage are never sent to Archive. <!-- qol-setting:personalForYouArchiveEnabled --> <!-- qol-setting:enablePrivateReviews -->
- Added an experimental shared scanner for For You, Your Stats, Favorites, collections and public metadata. Choose tasks, scan manually or in the background, and pause or resume. Deep history is optional.
- Added opt-in encrypted scanner sync using a shared passphrase, with scan/share, receive-only, both, local-only and disabled device presets. Message contents and individual scan checkpoints are not shared.
- Added default titles for new and cloned conversations, plus optional Full or Partial Clone defaults. Native defaults remain unchanged unless configured. <!-- qol-setting:conversationDefaultTitle --> <!-- qol-setting:conversationCloneTitle --> <!-- qol-setting:conversationCloneMode -->
- Restored the Archive collection preview and its existing safety checks.
- Improved chat tag detection and fixed generic help buttons or Persona labels appearing as tags.
- Fixed the Edit Persona page and browser title showing the account's default Persona instead of the one being edited.
- Fixed Options applying Maximum Performance settings without user approval. Existing preferences and opt-outs are preserved.
- Improved Desktop settings loading, autosave and migration to protect saved choices, including Favorites and older performance settings.
- Added an optional RP Formatting OOC preset for italic narration, quoted dialogue and backtick phone messages. Add missing default OOCs to use it. <!-- qol-setting:showOocTools -->
- Increased private Persona notes to 10,000 characters, added counters and fixed resizing. QoL names, titles and notes do not affect AI context.
- Moved long-chat folding controls above the oldest visible message and into the compact QoL menu, where they no longer cover the header or Rulebook meters.
- Extended Fancy Unicode normalization to visible chatbot profile content without changing original text or exports. <!-- qol-setting:normalizeFancyUnicode -->
- Improved export, Favorites storage and generation recovery diagnostics. Added simulated regression checks for conversation switching, export recovery and recommendation weighting.

## 0.3.30
- Added native Home discovery defaults for tags, definition sizes and features, plus an optional Favorites-only card menu. Manual selections take priority.
- Improved Favorites collection assignment across tabs, with saved progress and an automatic membership refresh after the queue finishes.
- Improved Read collection scans to find bots you have actually chatted with, including previous conversations. Interrupted scans can resume; full chat exports are not required.
- Added optional Read fallback for unassigned Favorites after collection rules. Only confirmed user messages count. <!-- qol-setting:enableFavoritesCollectionManager -->
- Added collection maintenance previews, preservation copies and guarded rename, selection and empty-delete shortcuts. Automatic native removal remains disabled.
- Added private Favorites planning backups with bot details, tags, collection rules and limits, including information for offline AI-assisted sorting. <!-- qol-setting:enableFavoritesCollectionManager -->
- Added JSON import/export for collection sorting rules, with merge, replace and preview. Importing rules does not alter collection membership.
- Added optional Archive collection suggestions with local previews and suppression checks. Suggestions are not automatically applied. <!-- qol-setting:enableFavoritesCollectionManager -->
- Improved the collection manager with a larger scrollable layout, persistent header and collapsible advanced tools. <!-- qol-setting:enableFavoritesCollectionManager -->
- Improved Favorites collection matching by name, title, subtitle and keywords, and reduced unnecessary previews and repeated updates.
- Improved Android chat export recovery for regenerated replies, while keeping previously saved exports if verification fails.
- Reduced memory use from Android large-export previews and improved export dialogs on smaller screens and with larger text.
- Added 80% and 90% text and interface scales, plus optional compact two-column mobile bot cards. <!-- qol-setting:mobileCardColumns -->
- Fixed the mobile Profile shortcut appearing when disabled.
- Improved local chat summaries for current scenes, sparse categories and multiline OOC messages.
- Made the Settings moderation-warning manager faster when many terms are saved.
- Improved saved-list sync recovery for missed additions without guessing removals.
- Improved generation recovery so a failed display update does not lose saved generation details. <!-- qol-setting:showGenerationMetadata -->
- Improved card-filter recovery when filters change during processing.
- Reduced repeated account reads, sidebar updates and chat-header work.
- Improved startup reliability, route performance reports and Android slowdown diagnostics. Optional tool failures no longer prevent unrelated QoL features from loading.

## 0.3.29
- Made Fresh API capture the first action after an interrupted export. Short chats are verified before replacing saved captures, without a separate recovery review.
- Fixed short-chat export recovery rejecting valid alternative replies returned alongside the active message chain. Verified branches are retained and labeled, while missing links, changed history and other genuine conflicts still stop replacement.

## 0.3.28
- Added a separate option to hide the advanced composer menu entirely, without hiding Suggest Prompt or the separate OOC shortcut. <!-- qol-setting:hideChatAdvancedMenu --> <!-- qol-setting:showOocTools -->
- Fixed page-based chat exports losing ordinary dialogue when a message also contains a native command. The OOC checkbox now controls the command portion independently in this case.
- Android now defaults to Maximum Performance and lightweight chat rendering. Saved performance choices and desktop defaults are unchanged.
- Reduced unnecessary card-filter yields, repeated chat controls and sidebar work, and overlapping optional listing maintenance. Long-chat rendering updates now cancel obsolete work and only queue changed message classes.
- Kept Lorebook keyword tools attached to the native field when its input changes or fills up. Reduced repeated editor updates and improved keyword verification and recovery during imports, including background tabs. Confirmed saves are not repeated.
- Restored settings and backup registration for the Lorebook and Favorites collection organizers alongside Summarize Chat. <!-- qol-setting:lorebookBackupsEnabled -->
- Fixed Lorebook editor helpers disappearing when switching tabs, including Insert copied and the expanded editor. Running entry imports can continue in background tabs when the native editor is ready, without bypassing save verification.
- Added an optional Summarize Chat button that selects and organizes source excerpts locally, with adjustable scope, length and focus. No AI service, generation credits or automatic recap injection. <!-- qol-setting:showChatSummaryButton -->
- Copy and Export now finish checking an already recovered chat automatically when only the end of the conversation needs verification. Incomplete or changed history still triggers a warning.
- Added an OOC preset to help the AI respect your persona and avoid inventing weaknesses or treating NPC assumptions as facts. <!-- qol-setting:showOocTools -->
- Added an OOC preset to reduce repetitive narration and unnecessary callbacks to past events while keeping story continuity. <!-- qol-setting:showOocTools -->
- Organize Lorebook entries into colored folders, search across them, and move selected entries together. Folders are saved locally, included in QoL backups, and never change how the AI uses your Lorebook. <!-- qol-setting:lorebookEntryOrganizer --> <!-- qol-setting:lorebookBackupsEnabled -->
- Hiding the plus icon now shows a three-dot menu instead, so you can still access advanced chat tools and Suggest Prompt.
- Reduced repeated bot filtering and report-link scans, especially on mobile. Filters still recheck when rules change and recover more quickly when you return to a tab.
- Removed repeated generation recovery notices when information is safely saved locally. Important warnings still appear if the information could not be saved.
- Android chat exports now show progress and Cancel while loading, with an option to use the slower page-loading method instead. Memory limits also apply to Android browser exports that cannot save progress to disk. <!-- qol-setting:showChatExportButton -->
- Fixed a conflict that could make Follow buttons disappear and reappear on bot listings. Reduced unnecessary card updates and prevented text cleanup from blanking card names or removing native card markup.
- Fixed the Manage collections button disappearing when Later or Favorites recovery is disabled. <!-- qol-setting:enableFavoritesRecovery -->
- Research Export now protects running jobs from accidental navigation and remembers the queue when you reload the same tab. Interrupted jobs can resume before the next queued export without clearing saved progress. <!-- qol-setting:showBulkChatResearchExport -->
- Save sorting rules for multiple collections, combine several tags or name/title keywords into one collection, and sort all matching Favorites together without reviewing established categories again. An optional review setting lets you check the plan first.
- Added a separate setting for the Favorites collection manager, so you can sort bots into collections without enabling Favorites recovery. <!-- qol-setting:enableFavoritesCollectionManager --> <!-- qol-setting:enableFavoritesRecovery -->
- Improved large chat export verification when SpicyChat returns alternate replies. QoL checks saved message links locally, keeps alternate replies in the backup, and shows the actual conversation length separately. You no longer need to download the whole chat again just to check these saved messages.
- Research Export now lets you queue several exports or scans, including Speed followed by Fresh (or the other way around). Jobs run one at a time, and you can pause or remove pending work. <!-- qol-setting:showBulkChatResearchExport -->
- Improved Copy reliability when chat history takes longer to load. The full verified chat is copied automatically when the browser allows it, without needing to reload the page.

## 0.3.27
- Added a Favorites collection manager to help organize your bots, with suggested collections, previews and collection capacity information. <!-- qol-setting:enableFavoritesRecovery --> <!-- qol-setting:enableFavoritesCollectionManager -->
- Updated Favorites to support SpicyChat's limits of 60 collections, 2,000 bots per collection and 2,000 main Favorites. Added private collection backups and options to split overflowing collections.
- Added collection suggestions based on bot tags, names and titles. Similar suggestions are grouped so you can avoid creating nearly identical collections. <!-- qol-setting:enableFavoritesCollectionManager -->
- Added collection rules for existing and newly favorited bots. Choose which categories take priority when a bot matches several rules. <!-- qol-setting:enableFavoritesCollectionManager -->
- Collection suggestions and bulk assignments now focus on bots without a collection by default. You can still choose to include all Favorites. <!-- qol-setting:enableFavoritesCollectionManager -->
- Added Main and Read collection pairs for bots you have actually chatted with. Bots can be copied into Read collections without removing them from their original collections.
- Added private Genuine Favorites markers to protect your favorite bots from automatic sorting plans.
- Added bulk transfer from Later to main Favorites on desktop, without assigning a collection. Already favorited bots are skipped, and you can optionally remove verified Favorites from Later. <!-- qol-setting:showFavoritesBulkSelect -->
- Bulk Favorites transfers and collection assignments now continue automatically through the entire reviewed selection. Progress is saved, and you can stop and resume without confirming every small batch.
- Fixed collection manager layout, saved rules, transfer progress and Later removal issues. Improved recovery after incomplete Favorites scans. <!-- qol-setting:enableFavoritesCollectionManager --> <!-- qol-setting:enableFavoritesRecovery -->
- Added a manual check for the public Archive collection recommendation catalogue. Archive-powered matching is not enabled yet.
- Added separate settings for the Copy and Export buttons in the chat header. <!-- qol-setting:showChatCopyButton --> <!-- qol-setting:showChatExportButton -->
- Fixed Copy and Export unnecessarily opening the large-chat window after refreshing a normal-sized saved chat. Copy automatically copies verified history when possible.
- Added a preferred chat history method and restored the option to load older messages through the page. <!-- qol-setting:chatExportHistoryMode -->
- Improved large chat exports so they continue across batches automatically, save progress and can resume after interruptions.
- Improved repeat exports and recovery when SpicyChat returns messages in an unexpected order. Earlier saved exports are kept while recovery is checked.
- Improved chat export accuracy and warnings for missing or incomplete history. JSON and GZIP exports now include verified message links when available.
- Improved normal, Research and Speed Export performance by reducing unnecessary storage reads and using larger history pages where supported. <!-- qol-setting:showBulkChatResearchExport -->
- Added a Research Export shortcut to the extension popup when Research Export is enabled. <!-- qol-setting:showBulkChatResearchExport -->
- Fixed recovered Favorites cards ignoring the animated-image reduction setting. <!-- qol-setting:reduceAnimatedBotImages --> <!-- qol-setting:enableFavoritesRecovery -->
- Reduced memory usage from saved bot thumbnails and improved card filtering performance.
- Improved settings loading reliability and performance reports.

## 0.3.26
- Split Persona Manager features into separate settings and added a choice of native name, display name or title in chat.
- Fixed missing Persona Manager controls on the new Persona cards.
- Added separate Persona display names, titles and notes on cards and editor pages, and a chat profile shortcut. <!-- qol-setting:personaOrgDisplayNames --> <!-- qol-setting:personaOrgNotes -->
- Reduced repeated generation-evidence recovery notices and added save-failure diagnostics.
- Reduced duplicate bookmark preparation and unnecessary bookmark UI updates.
- Clarified message-lane diagnostics so queued roots are not mistaken for processed messages.
- Improved compatibility with individual S.AI Toolkit message colors and chat backgrounds.
- Fixed chat bubble styling when Toolkit statistics are inserted.
- Improved generation metadata display when Toolkit is enabled. <!-- qol-setting:showGenerationMetadata -->
- Reduced conflicts between Continue Queue, Auto IMG, automatic retries and external chat actions. <!-- qol-setting:enableContinueQueue -->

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
- Improved automatic Persona assignment when native chat controls load late. <!-- qol-setting:enableAutoPersonaAssignment -->
- Improved bot backup handling of temporarily conflicting editor fields.
- Clarified Pause and Resume in Voice controls.
- Fixed Favorites scans losing verified results when one of the native lists failed. <!-- qol-setting:enableFavoritesRecovery -->
- Improved collection migration checks and recovery of partial Favorites scans. <!-- qol-setting:enableFavoritesRecovery -->
- Fixed local Lorebook imports and chat transfers losing source or participant restrictions.
- Added better route and performance diagnostics for Inspector, including clearer Bulk Dislike results. <!-- qol-setting:bulkDislikeBlockedBots -->
- Fixed duplicate layout imports and added a backup for all Options layouts. <!-- qol-setting:settingsAppearanceJson -->
- Added section visibility, a customizable Basic view and Options layouts in general backups. <!-- qol-setting:settingsAppearanceJson -->
- Improved automatic Persona assignment checks when Persona names overlap or a chat changes during a retry. <!-- qol-setting:enableAutoPersonaAssignment -->
- Improved collection suggestion previews and prevented outdated rules from creating a migration queue.
- Moved newly saved desktop Favorites recovery snapshots into IndexedDB, keeping existing local backups. <!-- qol-setting:enableFavoritesRecovery -->
- Added custom Options pages for shortcuts to sections across Settings.
- Fixed ambiguous group chat speaker names and avatars being attributed to the wrong participant in exports.
- Fixed model evidence from newer Research Exports not being recognized on import, and kept its original source information. <!-- qol-setting:showGenerationMetadata --> <!-- qol-setting:showBulkChatResearchExport -->

## 0.3.23
- Fixed an issue with chat backgrounds not saving or restoring correctly on Android.
- Reorganized Options and added local layout profiles.
- Simplified Quick diagnostics.
- Added customizable chat keyboard shortcuts. <!-- qol-setting:enableChatKeyboardShortcuts -->
- Reduced repeated listing and mobile chat work.
- Added document and route-specific performance reporting.
- Grouped S.AI Toolkit and SC Creators compatibility in General.
- Moved chat Lorebook tools to Personas & Memory and gave creator wording review its own section.
- Clarified community wording warnings and fixed inconsistent warning lists.
- Fixed an issue with Chat Export using outdated messages after the conversation changed.
- Added clearer warnings for incomplete exports.
- Added sorting by saved message counts and improved Persona usage statistics using Your Stats history. <!-- qol-setting:enablePersonaOrganizer -->
- Added a folder manager for creating folders and organizing multiple Personas at once. <!-- qol-setting:enablePersonaOrganizer -->
- Reduced unnecessary startup work in Bulk Dislike helper tabs. <!-- qol-setting:bulkDislikeBlockedBots -->
- Improved Favorites collection migration recovery and saved Memory checks.
- Added a private model metadata backup format with better account and source tracking.
- Improved Persona backup verification and shared Android compatibility. <!-- qol-setting:personaFullBackupEnabled -->

## 0.3.22
- Fixed an issue with Bulk Dislike only doing 1 bot at a time. <!-- qol-setting:bulkDislikeBlockedBots -->
- Improved Bulk Dislike performance and queue reliability. <!-- qol-setting:bulkDislikeBlockedBots -->
- Improved Settings loading and responsiveness.
- Updated Favorites, Later and Recovered to work with the new Favorites collections.
- Added bulk copying of Favorites to Later and QoL folders without unfavoriting bots. <!-- qol-setting:showFavoritesBulkSelect -->
- Keep and import older Favorites backups, even when bot details are missing.
- Use saved Archive bot details to sort and filter Recovered Favorites. <!-- qol-setting:enableFavoritesRecovery -->
- Added an option to copy excess Favorites to Later.
- Added bulk assignments to existing or new native collections, with pause and resume support (experimental). <!-- qol-setting:enableFavoritesCollectionManager -->
- Fixed empty spaces left by hidden cards in Favorites and improved Listing Refill. <!-- qol-setting:autoFillListings -->
- Paused the old bulk unfavorite tools on the new Favorites layout. <!-- qol-setting:enableFavoritesRecovery --> <!-- qol-setting:showFavoritesBulkSelect -->
- Added a separate scan for native Favorites and collection memberships. <!-- qol-setting:showFavoritesScanButton --> <!-- qol-setting:enableFavoritesRecovery -->
- Added two-way merging between native collections and QoL folders. <!-- qol-setting:enableFavoritesCollectionManager -->
- Automatically split Favorites into numbered collections, with a preview before applying changes.
- Updated Recovered cards to match the native Favorites layout.
- Improved Favorites scanning and partial scan reports.
- Fixed missing tags in Recovered and added a Missing tags filter and metadata refresh.
- Added collection suggestions based on saved bot tags and Archive data. <!-- qol-setting:enableFavoritesCollectionManager -->
- Added recovery for interrupted Favorites scans on desktop. <!-- qol-setting:enableFavoritesRecovery -->
- Recovered now combines native Favorites, collections and saved history without duplicates. Added filters for collections and membership status.
- Removed QoL's 2,000-bot collection size limit. Actual native collection limits are still unknown.
- Added rules to suggest collections for newly observed Favorites. Assignments require confirmation.
- Added private QoL names for Personas without changing their actual names or AI context. Search names, notes and folders in the Persona list and picker. <!-- qol-setting:personaOrgDisplayNames --> <!-- qol-setting:personaOrgNotes -->
- Added ascending and descending name sorting, sorting by QoL name, observed chat usage and recent use. <!-- qol-setting:enablePersonaOrganizer -->
- Improved protection against the native sidebar disappearing.
- Improved startup and settings recovery on Chrome and Firefox.
- Improved chat background and picture saving across tabs.
- Reduced unnecessary storage writes and card filtering during Favorites scans. <!-- qol-setting:enableFavoritesRecovery -->
- Protected saved Favorites and Later details from storage cleanup.
- Improved diagnostics for paused tabs and tabs that need refreshing after an extension update.
- Added a customizable context meter with color-coded warnings. Shows captured context usage when available. <!-- qol-setting:contextWarningShowMeter -->
- Added an optional saved Memory counter with manual refresh. <!-- qol-setting:showSavedMemoryIndicator -->
- Improved historical model display using saved generation details and S.AI Toolkit labels, when available. <!-- qol-setting:showGenerationModel --> <!-- qol-setting:showGenerationMetadata -->
- Improved automatic Persona assignment and Discovery Beta compatibility. <!-- qol-setting:enableAutoPersonaAssignment -->
- Added local Lorebook drafts for individual Group Chat participants (manual use only).
- Group chats use manual image generation instead of automatic image queues.
- Improved typing while the AI responds. Continue Queue stops during automatic image generation. <!-- qol-setting:allowTypingWhileAiResponding --> <!-- qol-setting:enableContinueQueue -->

## 0.3.21
- Added Auto Image Generation controls to generate images after replies, at a chosen interval, or with IMG now. <!-- qol-setting:showAutoImageInlineButton -->
- Added an experimental queue for 1–10 images. Group chats use the manual participant picker. <!-- qol-setting:showAutoImageInlineButton -->
- Reduced background work when the mobile Bot Organizer is disabled.
- Improved chat background and custom picture performance. <!-- qol-setting:enableChatBackgrounds -->
- Reduced unnecessary bot archive checks when opening chats.
- Improved typing and scrolling performance in chats and bot listings.
- Improved performance reports.
- Improved Persona editor performance and fixed older avatar reads replacing new edits.
- Improved chat list performance and fixed pop-out and rename shortcuts targeting the wrong chat.
- Reduced memory usage of Chat Index and Chat Search. Old search highlights clear when switching chats. <!-- qol-setting:showChatSearch --> <!-- qol-setting:enableChatIndex -->
- Improved Auto-AFK and duplicate-tab cleanup to protect active chats, drafts, pending edits and protected tabs. <!-- qol-setting:autoAfkEnabled -->
- Expanded language filtering to 39 languages, including Malay and Indonesian. <!-- qol-setting:enableLanguageFilter -->
- Improved language detection for Cyrillic, Arabic and Devanagari scripts. Uncertain matches stay visible.
- Added optional historical language review using downloaded Archive metadata. <!-- qol-setting:enableLanguageFilter -->
- Added Discovery tag suggestions based on saved chat history.
- Improved Persona sorting and picker performance for large collections. <!-- qol-setting:enablePersonaOrganizer -->
- Improved Storydate and RP State Tracker saving across tabs. <!-- qol-setting:enableRpStateTracker -->
- Full Persona Backup now works independently of the Persona Organizer interface. <!-- qol-setting:enablePersonaOrganizer --> <!-- qol-setting:personaFullBackupEnabled -->
- Reduced background work when Persona Organizer is disabled. <!-- qol-setting:enablePersonaOrganizer -->
- Preview automatic Persona rules for up to 100 previously observed bots, including conflicting rules. <!-- qol-setting:autoPersonaRules -->
- Added manual Persona rotation suggestions based on saved chat usage. <!-- qol-setting:rememberLastPersonaPerBot -->
- Restored adjustable Story Dashboard side panels, preferred gallery previews and conversation preference backups. <!-- qol-setting:enableStoryDashboard -->
- Restored the Story Dashboard guard against unwanted QoL Persona switches. <!-- qol-setting:enableStoryDashboard -->
- Picture Library now loads eight previews at a time. <!-- qol-setting:enableCustomPictureLibrary -->
- Improved picture backups and preferred gallery portraits. Manual chat portraits take priority. <!-- qol-setting:enableCustomPictureLibrary -->
- Improved picture saving across tabs and added in-page removal and reassignment confirmations.
- Improved chat folder saving, renaming and deleting across tabs. <!-- qol-setting:enableChatOrganizer -->
- Fixed outdated Context Keeper data after switching chats. Automatic local Lorebook Recall pauses in Group Chats. <!-- qol-setting:enableContextKeeper -->
- Fixed Local Lorebook Recall when other reply tools are disabled.
- Fixed bot backups and imports mixing up Title, Description, Personality and Scenario. Recreate affected older backups. <!-- qol-setting:botBackupToolsEnabled -->
- Fixed Lorebook backup and import controls showing the wrong editor tab.
- Improved Memory Pack editing and removal with non-blocking confirmations. <!-- qol-setting:enableBulkMemoryManager -->
- Restored support for more than 10,000 Smart Folder assignments and more than ten folders per conversation. <!-- qol-setting:enableChatOrganizer -->
- Improved historical model recovery in Chat Export using saved generation details. Unknown models are not guessed. <!-- qol-setting:chatExportIncludeGenerationDetails --> <!-- qol-setting:showGenerationMetadata -->
- Fixed zero message counts showing as unknown and clarified Research Export message counts. <!-- qol-setting:showBulkChatResearchExport -->
- Improved Full Research Export history retrieval and incomplete-history detection. <!-- qol-setting:showBulkChatResearchExport -->
- Clarified Fresh and incremental export options.
- Added optional local engagement summaries with adjustable message thresholds. <!-- qol-setting:enablePersonalUsageSummary -->
- Improved recovery of saved generation details after storage errors. <!-- qol-setting:showGenerationMetadata -->
- Reduced background checks when Chat Nudges and creator notifications are disabled. <!-- qol-setting:enableChatNudges -->
- Improved support reports for loaded and disabled features.
- Improved Settings and Cloud Sync reliability across tabs and during storage errors.
- Improved conversation preference, picture and Memory Pack recovery.
- Replaced more blocking confirmations with in-page dialogs.

## 0.3.20
- Improved chat list and page update performance.
- Added experimental multi-tab workload management. Active and protected chats keep priority. <!-- qol-setting:adaptiveTabLifecycle -->
- Reduced unnecessary saved-list refreshes and memory usage.
- Replaced blocking folder removal confirmations with in-page dialogs.
- Improved multi-tab performance diagnostics.
- Reduced unnecessary background timers and message updates while tabs are hidden.
- Added optional adaptive background resource saving for desktop tabs with adjustable idle pacing. <!-- qol-setting:adaptiveTabLifecycle -->
- Improved Keep my current chat position while typing on desktop and mobile. <!-- qol-setting:keepChatPositionWhileTyping -->
- Improved extension update recovery and Firefox compatibility.
- Prioritized recently used tabs when loading optional tools.
- Replaced Research Export's blocking confirmations with in-page dialogs, including Resume and Fresh. <!-- qol-setting:showBulkChatResearchExport -->
- Improved startup performance with many tabs open. Update notices wait until a tab becomes visible.
- Reduced optional background work during Research Export. <!-- qol-setting:showBulkChatResearchExport -->
- Improved profile, card-filtering and chat-header performance.
- Improved diagnostics for filtering, storage and API wait times.
- Fixed extra blank space below replies when typing on mobile with the native chat header kept visible.
- Added a separate option to hide the rating star under AI replies. <!-- qol-setting:hideChatReplyRatingButton -->
- Added optional saved Persona usage history and bot-specific Persona suggestions, including Android. <!-- qol-setting:rememberLastPersonaPerBot -->
- Fixed historical model recovery in Chat Export using matching saved message details.
- Improved Archive-assisted Persona suggestions and conflicting-tag warnings. <!-- qol-setting:autoPersonaRules -->

## 0.3.19
- Moved formatting shortcuts above the native message box to prevent overlapping text and buttons. <!-- qol-setting:showFormattingToolbar --> <!-- qol-setting:allowTypingWhileAiResponding -->
- Improved chat folder saving across tabs and removed old Smart Folder assignment limits. <!-- qol-setting:enableChatOrganizer --> <!-- qol-setting:enableChatSmartFolders -->
- Improved settings, folder and Cloud Sync recovery when saved data cannot be read correctly.
- Added local recovery for generation details that fail to save. <!-- qol-setting:showGenerationMetadata -->
- Added the Active NPC Control OOC preset. Existing users can add missing defaults without replacing custom presets. <!-- qol-setting:addDefaultOocTemplates --> <!-- qol-setting:showOocTools -->
- Reworked Auto IMG with Start/Stop controls, a reply interval and IMG now. Works even when QoL hides the native image button; normal image limits apply. <!-- qol-setting:showAutoImageInlineButton --> <!-- qol-setting:autoImageEveryReply -->
- Added optional desktop Story Dashboard side panels and a guard against unwanted QoL Persona switches. <!-- qol-setting:enableStoryDashboard -->
- Added local conversation-specific style and Persona preference backup and import. <!-- qol-setting:enableConversationStyleProfiles -->
- Added preferred character gallery images as fallback portraits and improved picture backup handling. <!-- qol-setting:enableCustomPictureLibrary -->
- Improved Chat Export recovery of historical model details from local saved data. <!-- qol-setting:chatExportIncludeGenerationDetails -->
- Improved chat folder performance.

## 0.3.18
- Fixed delayed or failed generations being incorrectly attributed in model details and quota tracking.
- Reduced unnecessary generation detail and context meter updates. <!-- qol-setting:contextWarningShowMeter -->
- Changelog entries can now open and highlight their related Settings option.

## 0.3.17
- Improved Android settings refresh and saved-list recovery.
- Improved card filtering performance, especially on Android.
- Improved browser Cloud Sync to prevent saved lists being cleared by incomplete data.
- Added Casual Text Chat Mode as a built-in OOC preset and optional per-chat style profiles for manual or Send-time guidance. <!-- qol-setting:addDefaultOocTemplates --> <!-- qol-setting:enableConversationStyleProfiles --> <!-- qol-setting:showOocTools -->
- Added an optional Story Dashboard with Memories, read-only Rulebook meters, Persona references and shortcuts to story tools. <!-- qol-setting:enableStoryDashboard -->
- Added character assignments, expression labels, filters and preferred images to Picture Library. <!-- qol-setting:enableCustomPictureLibrary -->
- Added an option to automatically request an image after each new AI reply, with per-chat overrides. <!-- qol-setting:autoImageEveryReply -->
- Added an optional 1–10 Continue queue with cancellation, hidden-tab pause and resume, and compact chat controls. Normal generation limits apply. <!-- qol-setting:enableContinueQueue -->
- Added optional native Memories to normal Chat Export. Censored exports omit Memory content. <!-- qol-setting:chatExportIncludeNativeMemories -->
- Fixed complete chat exports being marked incomplete due to differences in the native message count.
- Improved repeat exports by refreshing short histories or appending new messages to longer verified captures.

## 0.3.16
- Reorganized the changelog into current and legacy release histories, with clearer language and grouped changes.
- Every release and category can be expanded or collapsed. Search release notes locally, and open older releases only when needed.
- Expanded collapsible Settings sections, including Help, Features, Changelog and named groups inside Settings cards.
- Reduced repeated settings reads and tab activity saves when many tabs open.
- Reduced repeated beta capability checks and unnecessary idle Stats scans.
- Reduced duplicate generation-detail saves and improved export performance reports.
- Reduced unnecessary Cloud Sync checks and added separate upload delays for settings and saved lists.
- Added adjustable sync check intervals and manual refresh. Local changes remain saved when service limits are reached.
- Improved saved-list sync and linked-device loading.
- Restored optional bot rating percentages where native scores are missing, including Favorites.
- Improved bulk Lorebook backups and imports on the native entry layout, including delayed and short entries. <!-- qol-setting:lorebookBackupsEnabled -->
- Reduced startup work by loading optional creator and Story Mode tools only when needed.
- Added per-bot and per-chat system font and performance preferences.
- Improved diagnostics and reduced unnecessary generation detail refreshes.

## 0.3.15
- Added automatic Persona selection for new chats using your rules, including inactive desktop tabs. Existing chats and manual choices are protected. <!-- qol-setting:enableAutoPersonaAssignment -->
- Improved manual Persona switching and rule matching, priorities, exceptions and suggestions from saved chat history and Archive data.
- Improved Archive-assisted Persona suggestions and short tag matching, including GL and BL.
- Added an experimental Negative Rules manager for unwanted phrases, with exceptions, testing, previews and import/export.
- Added private Negative Rules collections that can be manually added to Reply Instructions. <!-- qol-setting:enableReplyInstructions -->
- Added optional last-speaker-first sorting in the Group Chat picker. <!-- qol-setting:groupLastSpeakerFirst -->
- Fixed bubble opacity and custom backgrounds with native Appearance and Toolkit colors.
- Improved access to per-chat Character Pictures and avatar replacement.
- Made the OOC popup scrollable and fixed outdated synced presets.
- Improved Discovery Beta support, including blocked tags and repeated bots. Added a blocked-tag settings shortcut. <!-- qol-setting:blockedTags -->
- Improved Discovery card loading and filtering performance.
- Improved manual chat folders, including bulk assignment and localized chat links. <!-- qol-setting:enableChatOrganizer -->
- Improved Smart Folder scans with saved progress, manual exclusions and account-safe resume.
- Improved manual folder saving across tabs.
- Separated Dislike and Stop recommending counts and improved queue recovery and helper-tab reuse.
- Temporarily disabled QoL's extra rating percentages because SpicyChat restored native ratings.
- Added a shortcut to make a private copy of your own Lorebook.
- Added Lorebook entry search, sorting, duplicate checks and estimated token costs. <!-- qol-setting:lorebookEntryManager -->
- Added folders, tags and notes for local Lorebook drafts, plus keyword and duplicate comparisons for saved Lorebooks.
- Moved generation usage into a compact header icon.
- Improved generation detail saving, including when Toolkit displays the badges or cosmetic tools are paused.
- Added local model evidence backup and import of matching S.AI Toolkit data. <!-- qol-setting:showGenerationMetadata -->
- Improved model comparisons in Your Stats, with separate requested models, engines and confirmed actual models.
- Added a local per-chat model timeline with available timing, token and reply version details. <!-- qol-setting:showGenerationModel -->
- Improved generation storage diagnostics.
- Improved Android Report Link Collector storage, touch controls and Copy/Clear options. <!-- qol-setting:enableReportLinkCollector -->
- Improved interrupted automatic Persona assignment recovery on Android. <!-- qol-setting:enableAutoPersonaAssignment -->
- Added sync shortcuts for text rules, writing presets and automatic Persona settings. Fixed OOC preset syncing. <!-- qol-setting:showOocTools -->
- Added goal-based Quick Setup previews and improved Settings search.
- Added feature timing details and checks for missing rules or settings.
- Fixed Your Stats trying to start while QoL is paused or still loading.

## 0.3.14
- Fixed Lorebook entry expansion on the new native entry layout.
- Prefer native generation presets, formatting buttons and excluded-tag grouping where available. Older QoL profiles can still be exported.
- Native chat appearance takes priority by default. Optional QoL bubble styling and color overrides remain available.
- Improved native Memory selection and added highlighting for incorrectly rated Memories.
- Added support for native Story Clocks and Story Moments in chat tools and exports.
- Added manual JSON exports of native creator performance metrics.
- Improved generation detail saving across tabs, even with message badges hidden.
- Expanded Your Stats recovery of tags, creators, languages, Memories, reply versions and model details from exports.
- Organize loaded native Memories into local folders, and create custom Context Keeper folders independently. <!-- qol-setting:enableContextKeeper -->
- Added narrative perspective presets in Reply Instructions, optional native sidebar sign-out confirmation, and safe shortcuts for pinned chat tools. <!-- qol-setting:enableReplyInstructions --> <!-- qol-setting:confirmSidebarSignOut -->
- Added Command Palette shortcuts to export Performance Metrics, compare replies and save or restore listing positions. <!-- qol-setting:paginationRememberBrowsing --> <!-- qol-setting:enableCommandPalette -->
- Added an option to hide the NSFW switch status in the extension popup and moved Community & Feedback above Open settings.
- Reorganized Your Stats into seven sections with shared account and date controls.
- Improved Stats imports and scans to avoid duplicates or overwriting newer data. Restored saved generation and action details in Research Export. <!-- qol-setting:showBulkChatResearchExport -->
- Fixed statistics scans rejecting larger native history pages.
- Expanded Your Stats with imported model comparisons, OOC counts, Memory, story and character summaries.
- Fresh Speed exports no longer clear the historical character information saved by full Research Export. <!-- qol-setting:showBulkChatResearchExport -->
- Added optional community feedback reminders, review links and a community survey in Help.
- Improved Research Export completion and download diagnostics. <!-- qol-setting:showBulkChatResearchExport -->
- Fresh Research Export keeps previously verified character data as a fallback. <!-- qol-setting:showBulkChatResearchExport -->
- Fixed Context Keeper saving on localized pages and across tabs. Added clearer messages for unsaved chats. <!-- qol-setting:enableContextKeeper -->
- Added six OOC presets for continuity, corrections, character knowledge, repetition, independent characters and pacing. <!-- qol-setting:showOocTools -->
- Clarified that Context Keeper can be used independently of native Memory Manager or alongside it. <!-- qol-setting:enableContextKeeper -->
- Fixed Context Keeper skipping distinct facts with similar words or dropping pinned facts. <!-- qol-setting:enableContextKeeper -->
- Keep selected Memories now preserves pins and marks Memories that exceed native import limits.
- Explicit OOC and /cmd instructions are no longer treated as automatic story facts.
- Full Research Export includes available local generation, model and action details. Speed remains messages-only. <!-- qol-setting:showBulkChatResearchExport -->
- Fixed chatbot folder controls appearing on app download pages.
- Improved Your Stats import recovery after a SpicyChat tab disconnects.
- Improved Research Export timing reports. <!-- qol-setting:showBulkChatResearchExport -->
- Improved empty character record detection and preservation of earlier saved character information.
- Improved support reports for disconnected tabs and connection errors.
- Improved Token Optimizer comparisons when Lorebook dates or entry IDs cannot be verified.

## 0.3.13
- Added optional automatic Persona selection for new chats using SpicyChat's Persona picker. Existing chats and manual choices are left alone. <!-- qol-setting:enableAutoPersonaAssignment -->
- Choose Personas by bot tags, names, titles, descriptions or IDs, with combined rules, exceptions and previews.
- Added whole-word, exact and partial matching for Persona rules, including short labels like GL.
- Added a chatbot tag picker and helpful warnings for unknown tags when creating Persona rules.
- Added text import for up to 2,000 Persona rules with duplicate and conflict checks. <!-- qol-setting:enableAutoPersonaAssignment -->
- Optionally reuse the last known Persona from your saved chat history. Your Stats can also suggest rules for you to review. <!-- qol-setting:rememberLastPersonaPerBot -->
- Prevented automatic Persona selection from repeating when the picker refreshes or you manually switch Personas. <!-- qol-setting:enableAutoPersonaAssignment -->
- Removed Show more buttons from chat Persona selection to make the selection buttons easier to use. Expandable descriptions remain on My Personas.
- Opening a bot temporarily hides it from Discovery until you interact or close its last chat tab.
- Mark bots as Opened after sending a message, saving a greeting edit, finding past activity or manually marking them as seen.
- Saved greeting edits no longer count as user messages when recording confirmed Opened activity.
- Added a review in Your Stats to find bots you've actually chatted with.
- Improved chat tags at the start of conversations, including when switching Personas or when bot information takes longer to load.
- Moved bot tags and group-chat selection options into Chat Settings.
- Fixed Settings search sometimes taking you to the wrong option.
- Changed public bot rating scores from decimals to percentages.
- Removed the duplicate Has Lorebook discovery filter because SpicyChat now offers its own. Public Personality and My Creations filters remain available.
- Removed duplicate formatting shortcuts when native controls are available.
- Fixed formatting buttons moving around near the message box.
- Fixed duplicate Review writing buttons, overlapping writing tools and typing-cursor issues in editors.
- Added picture imports from supported image links and a temporary "Change Me" cover for Chatbots and Lorebooks.
- Improved Persona Lorebook backup and restore guidance.
- Improved Lorebook backups to retain entry IDs, dates and order when available. <!-- qol-setting:lorebookBackupsEnabled -->
- Fixed Lorebook imports targeting the wrong entry when names are identical.
- Token Optimizer can compare estimated Persona and Chatbot Lorebook usage, including duplicates, token limits and entry order.
- Added exports of selected Lorebook entry information without private entry text or chat messages.
- Added manual SCT project linking using a one-time approval code.
- Improved Lorebook, saved-list and Archive transfer performance.
- Improved Opened tracking and reduced unnecessary background work in Custom Lite builds.
- Improved support reports for Opened history and missing bot ratings.
- Added Macgyver16502 to the tester credits as a Top 2 Bug Hunter.

## 0.3.12
- Added shortcuts to manage creations in SCT or save public reference resources.
- Added private star ratings and written reviews for bots, Lorebooks and Rulebooks, separate from public scores and native votes. <!-- qol-setting:enablePrivateReviews -->
- Added Later, folders, tags and notes for Lorebooks and Rulebooks.
- Expanded Your Stats with private review statistics, preference suggestions and conversation statuses.
- Added Quick Bot Preview to inspect public bot details and greetings without starting a chat. <!-- qol-setting:showQuickBotPreview -->
- Improved compatibility with SC Creators so QoL card actions stay separate from its overlay.
- Added an option to show bot tags at the start of a chat again. <!-- qol-setting:showChatTags -->
- Added an option to display group-chat bot choices across multiple rows instead of scrolling sideways. <!-- qol-setting:wrapGroupChatPicker -->
- Fixed ad hiding sometimes removing the group-chat bot selector and chat introduction.
- Added available native bot rating scores to cards, including My Creations. <!-- qol-setting:showBotRatingScores -->
- Added rating score sorting and filters in My Creations, plus locally recorded rating changes in Your Stats. <!-- qol-setting:enableMyCreationsFilters -->
- Fixed Create and My Creations opening incorrectly from the mini sidebar, with smoother transitions.
- Fixed clipped mini-sidebar shortcuts and badges; Your Stats and Later now use icons when collapsed.
- Made hidden sidebar and top-bar items stay hidden when the website refreshes its interface.
- Improved large bot listing, Bot Organizer, creator filtering and tag alias performance.
- Improved long-chat, animated image, composer and draft recovery performance.
- Reduced unnecessary background checks, especially in inactive tabs and on Android.
- Fixed interrupted card filtering so it can resume safely after switching tabs.
- Improved troubleshooting for chat loading, tab cleanup, Persona backups, Creation Audit and Lorebook imports. <!-- qol-setting:personaFullBackupEnabled --> <!-- qol-setting:lorebookBackupsEnabled --> <!-- qol-setting:enableCreationAudit -->
- Improved Speed Export ZIP verification and completion diagnostics. <!-- qol-setting:showBulkChatResearchExport -->

## 0.3.11
- Improved Persona backup checks for Lorebook and Rulebook attachments. <!-- qol-setting:personaFullBackupEnabled --> <!-- qol-setting:lorebookBackupsEnabled -->
- Added a direct folder button on conversation cards to add or remove local folder assignments without entering bulk selection. <!-- qol-setting:enableChatOrganizer -->
- Fixed Creation Audit and My Creations filters treating unchecked Lorebook attachments as missing. <!-- qol-setting:enableCreationAudit -->
- Improved plain Lorebook JSON merge review directly on the Entries tab.
- Improved language filtering for explicit labels like [FR]. <!-- qol-setting:enableLanguageFilter -->
- Added an option to hide Playing as Persona without disabling Persona detection or switching. <!-- qol-setting:hideChatPlayingAsPersona -->
- Improved Research Export Resume, conversation discovery and ZIP completion reports. <!-- qol-setting:showBulkChatResearchExport -->
- Fixed Android tabs restoring deleted data, including Persona settings.
- Aligned Speed and normal Research Export archive size limits. <!-- qol-setting:showBulkChatResearchExport -->
- Improved Persona backups, including avatar fallback, 2,000-character Highlights and attachment information. <!-- qol-setting:personaFullBackupEnabled -->
- Improved interrupted generation tracking without double-counting replies or guessing subscription tiers.
- Your Stats now separates directly confirmed, recovered, interrupted and unknown-tier generations.
- Improved Research Export timing reports and cancellation during startup. <!-- qol-setting:showBulkChatResearchExport -->
- Added persistent protected conversations to prevent QoL tab cleanup, discarding and closing without pinning tabs.
- Improved plain Lorebook JSON import, entry-limit checks and cover selection.
- Automatically load more chats when filters leave fewer than 25 visible, with stop controls.

## 0.3.10
- Fixed Speed Export stopping when a history page contains more messages than requested. <!-- qol-setting:showBulkChatResearchExport -->
- Improved Speed Export retries, resume, ZIP checks and error reports. <!-- qol-setting:showBulkChatResearchExport -->
- Increased Speed Export parts to up to 500 conversations, within file size limits. <!-- qol-setting:showBulkChatResearchExport -->
- Fixed empty spaces left by hidden Rulebook cards in Explore.
- Fixed the Token Optimizer button overlapping editor text.
- Improved Android tab performance and shared saved-data recovery.
- Fixed Your Stats imports of conversations split across multiple Research Export ZIPs. <!-- qol-setting:showBulkChatResearchExport -->
- Improved Research Export Resume by reusing saved conversation lists. <!-- qol-setting:showBulkChatResearchExport -->
- Speed Export saves downloaded messages before creating ZIPs to improve recovery. <!-- qol-setting:showBulkChatResearchExport -->
- Protected Research Export and idle scanning from automatic tab cleanup. <!-- qol-setting:showBulkChatResearchExport -->
- Your Stats idle scanning now gives Research Export priority and resumes on later idle checks. <!-- qol-setting:showBulkChatResearchExport -->
- Bulk Dislike now skips bots without native rating controls instead of counting them as failed ratings. They can be checked again later. <!-- qol-setting:bulkDislikeBlockedBots -->

## 0.3.9
- Added messages-only Speed mode for Research Export, with independent resume support. <!-- qol-setting:showBulkChatResearchExport -->
- Fixed reply version navigation overlapping when many replies exist.
- Updated Persona switching for the new Playing as button, including groups, favorites, notes and sorting.
- Added the visible Persona to JSON chat exports without changing older speaker names.
- Improved native feature and premium popup dismissal.
- Added readable Research Export copies for private GitHub backups, separate from encrypted backups. <!-- qol-setting:showBulkChatResearchExport -->
- Generation counter stays hidden until 90% of a known limit or a native restriction. Detailed counts can remain visible in Settings.
- Improved Research Export speed and recovery in background tabs. <!-- qol-setting:showBulkChatResearchExport -->
- Improved Research Export progress and reduced repeated character and Lorebook downloads. <!-- qol-setting:showBulkChatResearchExport -->
- Fixed a character-data issue when sending saved Research Export data to GitHub. <!-- qol-setting:showBulkChatResearchExport -->
- Clarified that the recent-bot export count is a maximum, not a requirement.
- Improved Firefox Chat Export and Research Export compatibility and history retrieval fallback. <!-- qol-setting:showBulkChatResearchExport -->
- Fixed the Firefox popup sizing and horizontal scrolling. Chrome keeps its existing layout.
- Improved compatibility with SpicyChat's native PNG character card importer.
- Added Copy and Export buttons to Group Chat headers and improved Group Chat profile links. <!-- qol-setting:showChatCopyButton --> <!-- qol-setting:showChatExportButton -->
- Added Group Chat profile exports with member information and improved speaker detection in chat exports.
- Improved linked-device loading and error messages in Account & Sync.
- Improved generation counter reliability across accounts, tabs and storage errors.
- Improved My Creations filtering, sorting and restoration of native order.
- Improved card filtering and reduced unnecessary work when changing pages or disabling features.
- Improved diagnostics for Research Export, generation tracking and performance testing. <!-- qol-setting:showBulkChatResearchExport -->

## 0.3.8
- Expanded Your Stats with bot variety, conversation length and observed Rulebook attachments.
- Improved Token Optimizer accuracy, separating native counts from estimates and removing the assumed shared Lorebook limit.
- Context Keeper automatic capture is off when no choice has been saved. Existing choices are preserved. <!-- qol-setting:enableContextKeeper -->
- Fixed custom text size and line spacing being applied twice inside chat bubbles.
- Fixed creator moderation warnings overlapping editor text. Warnings stay associated with their own fields.
- Improved listing performance and fixed hidden cards reappearing after native updates.
- Made Settings start faster by avoiding repeated setup and saved-setting lookups.
- Improved older Research Export data upgrades and saved progress handling. <!-- qol-setting:showBulkChatResearchExport -->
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
- Added bot titles, ranking metadata refresh, screenshot privacy mode and Research Export shortcuts to Your Stats. <!-- qol-setting:showBulkChatResearchExport -->
- Added offline generation records and counts by generation type. Generation tracking starts enabled for new settings. <!-- qol-setting:showGenerationMetadata -->
- Added shared Report Link Collector copy, clear and refresh controls in Advanced Settings for mobile and desktop. <!-- qol-setting:enableReportLinkCollector -->
- Fixed the Bot Organizer folder button flickering and shifting the chat header, especially on mobile.
- Added Your Stats with account-specific imports, resumable chat scans, activity, milestones, word estimates, bot rankings and exports. <!-- qol-setting:enablePersonalUsageSummary -->
- Added a Your Stats sidebar shortcut
- Expanded Your Stats with character details, Persona activity, calendars, milestones and activity recaps.
- Added optional idle chat history scans and daily Favorites backups, with resume support.
- Improved idle scanning to use an existing authenticated SpicyChat tab and respect enabled Favorites features.

## 0.3.6
- Updated Auto Voice for the native chat interface, including reply queues and voice controls.
- Improved generated-image links, image-only message capture and image metadata in Chat Export.
- Made Auto Voice and TTS controls easier to find in Settings.
- Improved voice controls and fixed Skip not advancing to the next reply.
- Moved Saved Rulebooks to Saved Bots & Lists and improved the Later buttons on public Rulebook cards. <!-- qol-setting:showLaterBotButtons -->
- Fixed Saved Rulebooks setting persistence, added profile Later buttons, and grouped saved Rulebooks with status and history. <!-- qol-setting:showLaterBotButtons -->
- Added local Rulebook observation history and bulk selection for public Lorebooks and Rulebooks.
- Improved detection of short Portuguese and Spanish descriptions across creation listings.
- Placed Rulebook Status & History directly below Lorebook Status & History in Settings.
- Improved Creator Tools connection recovery after browser background services restart.
- Limited automatic Creator Tools connection retries and combined simultaneous checks.
- Added an optional Creator Tools bulk-import index to My Creations backups. <!-- qol-setting:enableMyCreationsBulkBackup -->

## 0.3.5
- Changed redesigned navigation settings to start disabled and improved dependent controls.
- Fixed Lorebooks incorrectly disappearing from Persona attachment pickers.
- Improved Persona editor and backup support for Lorebook attachments. <!-- qol-setting:lorebookBackupsEnabled -->
- Improved Token Optimizer with native counts, Example Dialogue, Persona support and editable previews.
- Added Archive optimization guides, JSON import, saved recommendations and review hints.
- Added Saved Rulebooks with search and JSON backup support.
- Improved language filtering for public Lorebooks and Rulebooks. <!-- qol-setting:enableLanguageFilter -->
- Improved blocking and Archive preset matching across creation types.
- Updated default protections, performance settings, Creator Setup and Creator Tools setup.
- Improved preset previews and support reports to distinguish enabled and inactive settings.
- Improved Creator Tools connection reliability and saved login protection.
- Improved Creator Tools connection checks when the server changes its status reporting.
- Reduced unnecessary QoL startup work in chatbot backup helpers and improved helper cleanup.
- Improved Group Chat member and first-speaker comparisons, text review and Persona Lorebook backups. <!-- qol-setting:lorebookBackupsEnabled -->

## 0.3.4
- Made Lorebook backups smaller and improved checks for conflicting entries in older backups. <!-- qol-setting:lorebookBackupsEnabled -->
- Improved Chatbot, Lorebook, Rulebook and Group Chat editor support.
- Added Creator Tools connection management
- Added multi-message selection and memory draft preparation in Memory Manager. <!-- qol-setting:enableBulkMemoryManager -->
- Added a way to combine selected memories into shorter, reviewable drafts while keeping the originals. <!-- qol-setting:enableBulkMemoryManager -->
- Improved Memory Manager compatibility with native selection, editing and longer existing memories.
- Added memory import checks to protect unfinished drafts and respect character limits.
- Improved Research Export layout on smaller screens and kept export results visible during GitHub uploads. <!-- qol-setting:showBulkChatResearchExport -->
- Improved Research Export memory refreshes and incomplete-download handling. <!-- qol-setting:showBulkChatResearchExport -->
- Added separate GitHub Research upload progress, time estimates and a resume button.
- Improved GitHub upload verification and retries
- Improved Context Keeper duplicate checks for changed or conflicting facts, and made reading saved facts faster. <!-- qol-setting:enableContextKeeper -->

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
- Fixed Later and Recovered Favorites not opening after SpicyChat updated its Favorites layout on desktop and mobile. <!-- qol-setting:enableFavoritesRecovery -->
- Improved generation usage tracking, subscription detection, estimated recovery countdowns, daily-limit warnings and restriction history.
- Improved large Lorebook import recovery after editor refreshes or background tab delays.
- Fixed Lorebook backups stopping after 100 entries and improved bulk backup recovery and progress. <!-- qol-setting:lorebookBackupsEnabled -->
- Improved chatbot JSON imports to recognize more card formats and editor fields.
- Improved chat background compatibility with native appearance settings.
- Added a collapsible Memory Manager menu, especially useful on mobile. <!-- qol-setting:enableBulkMemoryManager -->
- Improved Bot Status resume and handling of excluded bots and changed saved lists.
- Improved loading and retry messages for Bot Status maintenance tools.

## 0.3.0

### Settings & navigation
- Improved Settings search to find features by name, description and related terms.
- Added Enabled, Recently changed, What's new and Pinned views, a simpler Basic view, and the ability to undo recent setting changes. <!-- qol-setting:enableLocalChangeHistory -->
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
- Extended the Report Link Collector to public creator pages. <!-- qol-setting:enableReportLinkCollector -->
- Improved S.AI Toolkit compatibility for message statistics, appearance, overlapping tools and recovery. Added a Settings compatibility check.
- Fixed Lorebook and Rulebook attachment choices being affected by QoL features in the chatbot editor.
- Fixed support history access and clearing from Settings opened in a browser tab.
- Improved Settings, Bot Status and chat performance.
- Improved individual and bulk Lorebook backups, including large Lorebooks and exports without tag expansion. <!-- qol-setting:lorebookBackupsEnabled -->
- Improved large Lorebook imports with saved progress, pause, resume and recovery.

