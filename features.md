# SpicyChat QoL — Feature List

A guide to the features available in SpicyChat QoL **v0.3.11**. See [CHANGELOG.md](CHANGELOG.md) for release changes. Planned features are at the bottom.

Many features start off and can be enabled individually or through setup presets. Some basic protections and generation tracking are enabled by default. Availability depends on the browser, build, native account features and supported page.

**Still experimental:** Context Keeper automation, local Lorebooks and keyword recall, private Lorebook/Archive tools, native Memory checks, Smart Chat Folders, Chat Continuation / Transfer, GitHub Backup and Custom Lite. Keep backups and review operations that change saved data. Retained Android tabs require a compatible APK; the browser extension alone does not provide multiple native WebViews.

## Setup and compatibility
- **SpicyChat beta features:** QoL detects beta-only tools when they're actually available on your account. It doesn't unlock them or assume Story Mode works like normal chats.
- **Browser support:** Chrome, Firefox and Opera share the main code, with browser-specific fixes when needed.
- **Firefox Android:** Firefox packages include the information needed for signing and supported Android installs.
- **Store compatibility:** The build avoids browser APIs and JavaScript patterns that commonly cause extension-store validation problems.
- **Settings layout:** Use normal tabs or grouped navigation, one column or several on wide screens. Sections can be collapsed, pinned, searched and reset without changing saved setting IDs.
- **Settings search:** Find a feature even if you don't remember its exact name. The search index loads when you open it.
- **Control Center:** Quick links, saved-data health checks, storage use, creator backups, performance comparisons and support reports in one place.
- **Command Palette:** Find QoL actions with a keyboard shortcut, including locally saved bots, Lorebooks and personas. Pin the actions you use most.
- **Collapsible Settings:** Close long sections, open them from search, or pin frequently used ones. You can choose to start with everything collapsed.
- **What's New notice:** Optional update notice that links to the changelog.
- **Quick setup:** Minimal, Recommended and Creator presets, plus a way to switch optional features off again.
- **S.AI Toolkit compatibility:** Avoid running duplicate helpers when Toolkit already handles the same action.
- **Update indicators:** Popup notices and NEW/UPDATED markers for recently changed Settings.
- **Safe diagnostics:** Download useful bug reports without including chat text or private notes. QoL keeps a small history of versioned performance checks across updates, compresses older records and offers .txt.gz downloads for large reports. Download all support info or use Clear history to start fresh.

- **Settings Performance Center:** Inspect local Settings timings, storage waits, manager initialization, and scan state on demand without polling or including chat text.
- **Simple feature guide:** Not sure what a feature does? The Simple Feature Guide explains it without technical jargon.
- **Per-tab QoL switch:** Pause QoL in just this SpicyChat tab. Other tabs keep working normally.
- **Setup views:** Basic, Enabled, Recently changed, What's new and Pinned views, with individual section resets and recent setting undo.
- **Custom Lite:** Experimental tailored builds with independently selectable features; feature availability depends on the selected build.

## Saved lists and bot discovery
- **Bot Status Center:** Check saved bot links, keep accessible profile copies and tell available, private/unknown and confirmed unavailable bots apart. Recheck archived bots without changing your block list. It reuses one helper page instead of opening every profile.
- **Favorite history:** Remember bots you've favorited, including ones you later removed from Favorites.
- **Favorite creators:** Save creators you like and optionally protect their bots from some filters.
- **Follow creators:** Keep a separate QoL follow list. It doesn't change native SpicyChat following.
- **Later:** Save bots you might want to try later without favoriting them.
- **Blocked and Not Interested:** Manage hidden bots with search, links and saved details. Blocked IDs take priority over recommendation labels.
- **Recently Changed / Undo:** Review or undo supported changes to lists, notes, bookmarks and other local data.
- **Bot Organizer:** Make your own folders, private notes, tags and creator statuses. These don't change the public bot.
- **Saved Bots Hub:** Search bots QoL remembers across Favorites, Later, opened history and other lists. Organize several at once without adding them to Later.

- **Favorites → Later recovery:** Copy current and previously remembered favorites into Later, then optionally unfavorite selected loaded cards after verifying the Later save.
- **New bots from followed creators:** Optionally check locally followed public creators using SpicyChat's Latest listing and alert through browser notifications and/or a Discord webhook. The first successful check creates a baseline so existing bots do not alert.
- **Saved Lists organizer:** Open an on-site QoL organizer for local Favorite history and Later with search, sorting, folders/notes visibility and quick Later changes. Later remains QoL-local.
- **Saved Rulebooks:** Bookmark Rulebooks for later on Explore and profiles; manage saved records in Rulebook Status & History.
- **Rulebook Status & History:** Track observed public Rulebook metadata and changes by UUID; load and export local history on demand.
- **Public Lorebook discovery:** Optional creator navigation and locally known exact bot associations on public Lorebook pages, with a loaded-card creator filter on public listings. No bot profile fetches or automatic private editor scans.
- **Local tag aliases / emoji handling:** Define personal alias → exact SpicyChat tag mappings with optional emoji. Aliases can help local recommendation preferences and display helpers without changing SpicyChat's real tags.
- **Lorebook Status & History:** Keep encountered Lorebook records by exact UUID, review changes and recover accessible public entries. Previous copies survive failed checks; private recovery data stays local and unknown status is not treated as deletion.
- **Favorites Keeper:** Account-verified Favorites membership snapshots through the shared idle scanning workflow, with recovery and review instead of automatic native favorites changes.

## Card and listing tools
- **Listing Refill tag checks:** Refill respects every included native tag (AND) and any excluded tags. OR tag search is planned separately.
- **Bot filters:** Hide or dim cards by tags, words, creators, language, group type, saved state or exact bot ID. Language detection also recognizes explicit labels such as `[FR]` and refreshes decisions when visible evidence changes.
- **For You cleanup:** Optionally hide the Home For You area.
- **Longer descriptions:** Show more of a bot's card text without opening its profile.
- **Lorebook filters:** Find bots with Lorebooks, including a Has Lorebook toggle beside SpicyChat's own filters where supported. On My Creations, distinguish confirmed attached, confirmed none and unknown; an unchecked profile or missing badge is not proof of absence.
- **Card blocking:** Recognize bot and creator names across different card layouts. Test your rules in Settings; QoL Block stays off your My Creations by default.
- **Smart Filter Presets:** Save and pin combinations of filters for Lorebooks, opened history, Favorites, Later and creators.
- **Favorites / Later managers:** Search and organize saved bots by creator, name, folder, tags and status.
- **Recommendation helpers:** Filter bots by saved state, creator preference or Lorebook presence, and optionally hide cards temporarily.
- **Card quick actions:** Change card density, compare bots, copy bot info, mark Not Interested or unblock a dimmed bot.
- **Animated image controls:** Freeze GIFs or only let them animate while visible or hovered.
- **Listing Refill:** Fill gaps after filtering by checking later result pages. Every candidate must still pass the current block, tag, language and duplicate checks.
- **Bot Organizer on listings:** Make folders and move several bots into folders, tags, Later or creator statuses at once.
- **Bulk blocking:** Select multiple bots on Home or Recommendations and send them through the normal block process.
- **Quick Dislike on Block:** Optional delayed negative feedback after blocking. It's OFF by default and waits for normal user activity to settle.
- **My Creations auto-load:** Optionally press SpicyChat's native Load More button and wait for the next set of cards.
- **Text normalization:** Make unusual fonts and punctuation easier to read and match in filters.

- **Automatic word/tag blocking:** Automatically add bots matching selected words or tags to your blocked list, while respecting manual unblocks.
- **Public personality filter:** Show only loaded cards where SpicyChat's profile control explicitly confirms the definition is public. No profile scans.
- **Collapsible excluded tags:** Group negative tag filters and show included tags first without changing active filters.
- **Tag defaults:** Save include/exclude tag templates and optionally apply them automatically.
- **Rulebook status filter:** Optional My Creations filter with Has Rulebook, confirmed No Rulebook and Unknown. Unlisted/private Rulebooks are not considered absent just because there is no badge.
- **Public Rulebook blocking:** Hide public Rulebook cards by their UUID or your existing blocked names, descriptions and creators. Optional quick Block button. Rulebook meter names are not treated as tags. Off by default.
- **Public Lorebook blocking:** Optionally apply the same normal blocked words, tags and creators to Public Lorebooks, plus exact Lorebook UUID blocks and an optional quick Block button. Hidden Lorebook grid cells collapse normally and Listing Refill can replace filtered Lorebook cards. Lorebook blocking is controlled separately.
- **Archive Blocking Presets:** Public title/name-only blocking presets for games, anime, franchises, characters, groups and themes. Per-franchise keep-female, keep-male and custom character exceptions. Unknown, group-only and gender-variant characters are kept in gender-selective modes. Separate from native blocks, Smart Filters and Community Themes; hide-only and reversible.
- **Listing filter statistics:** Optionally add a QoL blocked/filtered count beside SpicyChat's native result count, with a separate detailed breakdown by explicit blocks, creator/tag/word rules, language, Smart Filters and other known reasons.
- **Bot listing name sort:** Sort the bots currently loaded on supported listings by SpicyChat order, Name A-Z or Name Z-A directly from the listing search/filter area; the chosen order re-applies when more cards load.
- **Random Chat:** Show Random Chat on Home / Recommended and Favorites. Uses SpicyChat's public character search API instead of rendering temporary helper pages; Favorites uses your saved Favorite IDs as the pool.
- **Archive website link:** Open a bot on the independent SpicyChat Archive from a bot card or bot profile. Uses only the visible bot ID and never sends a background request.
- **Recommendation preferences:** Extend recommendation helpers with Later/Not Interested exclusion, preferred/avoided tags, favorite-creator boosts and optional reason badges while keeping SpicyChat as the recommendation source.
- **Report Link Collector:** Collect report links from supported cards without submitting reports; copy, refresh or clear them from Advanced Settings or the popup.
- **Blocked Bot Bulk Dislike:** Review remaining blocked bots and use native rating controls with progress, stop controls and duplicate-rating protection. Missing native rating controls are skipped, not treated as failed ratings.
- **Archive Community Themes and implied themes:** Reversible local filters for community theme presets and inferred blocked themes, with user-configured exceptions.

## Chat tools
- **Chat folders:** Organize individual conversations into local folders. Add or remove multiple folder assignments directly from each conversation card or use bulk Select chats. Manual folders do not automatically assign chats by name.
- **Chat top-bar shortcuts:** Hide unwanted header controls, including the native Playing as Persona section independently of other top-bar tools, while preserving Persona detection and switching. Add quick Later, chat-history and new-chat actions.
- **Chat Nudges:** Optional reminders for up to two chats after a chosen period of inactivity. They don't generate or send a fake message.
- **Chat-list saved-state filters:** Show chats with Favorites, Later, other saved bots or none of those states.
- **Message bookmarks:** Bookmark important messages locally, add notes and jump back/forward between saved places.
- **Saved-chat quick actions:** Rename, clone or remove a conversation from the chat list.
- **OOC presets:** Save your usual RP instructions, including a stricter preset that tells the bot not to control your character.
- **Reply Instructions:** Add global or bot-specific guidance when you send messages. This is visible OOC text, not a hidden prompt.
- **Global Memory / Baseline Notes:** Reuse local notes across chats, manually or on a schedule. QoL adds them as visible chat text, not hidden system instructions.
- **Soundscapes:** Save ambient sound scenes with up to five local or direct-URL layers, volume and playback controls.
- **Asterisk/backtick shortcuts:** Put quick `*action*` and backtick buttons beside or inside the typing box.
- **Formatting toolbar:** Wrap text in actions, bold, quotes, brackets, backticks or your own custom pairs.
- **Keep typing while generating:** Continue drafting while SpicyChat responds without forcing the Send button.
- **Alternate dialogue styles:** Display backtick text as thoughts, telepathy, messages or comms without changing saved replies.
- **Text replacements:** Change how words look locally or choose a reviewed saved edit through SpicyChat's own editor. Some edits can be undone.
- **Translation:** Translate messages with supported services while keeping the originals visible.
- **Message quick actions:** Faster Copy, Edit, Report and optional Remove Image or safe Resend. Resend fills the composer; it never sends automatically or replaces a draft silently.
- **Search Inside Current Chat:** Search by speaker, phrase, whole word, case or regex. You can choose to load older messages too.
- **Scroll navigation:** Add Top/Bottom buttons on selected pages and optionally load older chat messages through SpicyChat's normal controls.
- **Native Memory Manager tools:** Select, pin, delete, import/export or reorder native Memories using SpicyChat's own controls. Requires access to native Memories.
- **Native Memory Improvements — experimental:** Independent read-only checks for Memory changes and possible quality problems. No native Memory text is saved in QoL reports and no automatic corrections are made.
- **Context Keeper — experimental:** Save lasting story facts locally, review and edit them, and choose what a recap includes. Automatic capture checks small batches of finished messages. Older replaced facts remain in history and aren't recalled as current canon.
- **Generation profiles & details:** Save model settings and optionally display message timestamps, model names and generation information when available.
- **RP context warning & meter:** See when a long chat may be nearing its context limit. It labels estimates clearly and never claims an exact forgotten-message boundary.
- **Model quick menu:** Favorite, reorder or hide models in QoL menus without removing them from SpicyChat.
- **Stacked message layout:** Put user and AI messages in one column instead of separate sides.
- **Chat bubble appearance:** Customize colors, fonts, spacing and shapes locally. Optional appearance lock can restore certain native bubble colors after site updates.
- **RP Format Repair:** Improve how messy action/dialogue formatting looks without silently changing the saved reply.
- **Chat Export:** Copy or download full chats as TXT, Markdown, HTML or JSON. API history keeps older messages out of the live chat page where possible.
- **Persona Manager:** Save local Persona copies and pictures, organize them with folders, favorites, notes, search and custom order, and switch through the native Persona picker. Incomplete copies can be refreshed from visible editor pages.
- **Lorebook text expansion:** Show full Lorebook entry text when you need it.
- **Auto voice:** Use SpicyChat's own Listen button for new AI replies when available.
- **Performance modes:** Reduce extra QoL work in large chats and background tabs. Baseline optimizations also work without a special mode.
- **Large Settings lists:** Load big saved-data lists in smaller batches so opening Settings stays responsive.
- **Performance diagnostics:** Collect optional timings and counters for support reports. Nothing is uploaded automatically.

- **Long-chat runtime:** Shared message batching updates only changed or newly loaded messages instead of repeatedly rebuilding the whole chat. Context Keeper also works on the active conversation only.

- **Chat list tools:** Search, sort and filter your conversations. Optional two-column cards, quick Rename and Open in window buttons are available separately.
- **Smart Chat Folders:** Experimental: manually scan chat metadata and preview persona/tag folders before applying them.
- **Pinned conversations:** Keep selected conversations linked at the top of Chats.
- **Chat Continuation / Transfer:** Experimental: create a reviewed continuity brief from existing chat history, optional approved Context Keeper details and local Lorebook drafts. Copy or export to continue in a new solo or group conversation without editing native history.
- **Character shortcuts:** Optional shortcuts in a chat header: open the bot profile, jump to the start, open generation settings, open the chat in a window, or use Later and chat-history tools.
- **Per-chat Scene Notes:** Keep scene details separate for each conversation with optional visible OOC insertion. With a separate setting, stage a scene into an owned Private/Unlisted bot’s native Scenario editor for manual review and save. This changes the shared bot definition, not just one chat.
- **Disable double-click / double-tap message editing:** Keep native text selection on message double-clicks while retaining the normal Edit menu and QoL Edit shortcut.
- **Focus / Immersive Mode:** Temporarily hide selected navigation and chat UI while keeping an Exit control available.
- **Internal Day Tracker / Storydate:** Keep a numbered in-story day so earlier events have a clear time reference.
- **RP State Tracker:** Track inventory, location, injuries, money and objectives separately from lasting story facts.
- **Model Quick Access:** Add models to your quick shortcuts directly from the model picker, then arrange or remove them in Settings. Uses SpicyChat's own model selection.
- **Automatic conversation images:** Optionally request a native SpicyChat conversation image after a chosen number of AI replies, with a separate inline IMG button setting. Uses the native image button and never sends chat text.
- **Custom chat backgrounds:** Use local global and per-chat backgrounds, dimming, blur, image fitting and scene galleries without uploading images to SpicyChat.
- **Character Pictures:** Change how the character picture is shown locally in an individual conversation, without editing the bot profile.
- **Persona Pictures:** Choose a per-chat persona picture override without changing the saved persona.
- **Picture Library:** Save reusable local pictures, rename and organize them, and assign them to enabled picture roles. Starts off by default.
- **Enter / Return behavior:** Choose whether Enter follows SpicyChat, sends with Shift+Enter for a new line, or always inserts a new line while the native Send button submits. Handles mobile beforeinput/IME events too.
- **Auto retry failed sends:** Optionally retry a message when SpicyChat shows its native send-error banner. Uses backoff, waits for confirmation, and cancels if you edit the draft, leave the chat or the message succeeds.
- **Native rating helpers:** Add optional compact Dislike / Like / Double-like shortcuts that drive SpicyChat's visible Rate Chatbot dialog and native Done button rather than a hidden rating API.
- **Rulebook troubleshooting log:** Read-only log of Rulebook meter and status changes visible during this tab session. A compact drawer shows the last captured values and exports a JSON bug report without chat text, hidden rules or fabricated trigger history.
- **Story Mode reading layout:** Optional visual-only message boundaries and wrapping on Story Mode pages. Does not change generation or replace native controls.
- **Rulebook chat export:** Optional Rulebook HUD snapshot and separate Story Moments / Story Time status updates from currently mounted chat messages. Visible-only, partial coverage; not a full Rulebook backup.
- **Filtered conversation pagination:** Load more native conversation cards when active folder or chat filters leave fewer than 25 matching conversations visible. Bounded passes, progress and stop controls prevent endless scans; loading stops when the target, known folder coverage or native list exhaustion is reached.
- **Generation usage tracker:** Track locally observed usage and restrictions, with a counter that normally appears near the observed allowance or on restriction. Confirmed network responses and native-history recovery can corroborate the same generation without counting it twice. Interrupted attempts, unknown subscription tiers and ordinary history reads are distinguished from confirmed new generations; estimated cooldowns are not authoritative server limits.
- **Full Persona backup:** Enable Show full Persona backup on My Personas in Persona helpers, then manually export all Personas with accessible avatars, full Highlights (up to the native 2,000-character limit), separate Rulebook and Lorebook observations, timestamps and SHA-256 integrity hashes. Unresolved attachments or missing native IDs remain incomplete; no automatic attachment or synchronization.
- **Bulk Chat & Memory Research Export:** Export every conversation for selected recent bots or all bots, including available messages, Memories, character definitions and linked books in normal mode. Speed mode exports messages only. Both retain verified ZIP parts and resumable progress, and resume the original mode. Speed checkpoints individual histories independently of ZIP creation and uses the shared archive limits. Missing or incomplete native history is reported, not fabricated.
- **Chat Export details:** Compressed JSON.GZ, available image metadata, observed Persona names and Group Chat speakers, native history completeness checks and an available page-loading fallback. Visible Rulebook HUD and updates are not a complete Rulebook definition.
- **Memory Packs and draft review:** Import/export categorized packs, split longer text and prepare reviewed combinations of selected native Memories while retaining originals.

## Experimental Context Keeper and Lorebook integration
- **Local keyword tester:** Preview the entries that match your message, what the context budget would leave out, and which old facts are excluded. No message is sent during testing.
- **Standalone Context Keeper:** Does not require native Memories. Each conversation keeps its own facts, including separate chats with the same bot.
- **Local Chat Lorebook:** Make and edit conversation-specific Name/Keywords/Content entries with pins, disable controls, backup/import and history. Optional recall adds visible OOC text; it isn't native Lorebook injection.
- **Reviewed Lorebook suggestions:** Turn approved Context Keeper facts into reviewable local entries. Detect duplicates, old versions and conflicts rather than silently changing canon.
- **Private Lorebook Bridge:** Only for a private bot and its attached private Lorebook that you own. Native creation/handoff is reviewed and experimental. Public and unowned Lorebooks are blocked; existing-entry updates/deletes are not automatic.
- **Shared private Archive:** Optional storage for older conversation facts, using local storage, a private Archive Lorebook or both. QoL never attaches the Archive to a bot. Automatic uploads require permission and verification.
- **Archive audit/recovery:** Check remote entries against local facts, recover interrupted operations and preview possible duplicate copies. Remote cleanup/deletion is still disabled.
- **Cross-tab protection:** Local Context Keeper and Lorebook saves detect stale changes instead of overwriting another tab's edits.
- **Context Keeper performance:** Uses cached messages, processes the active chat only and loads large review lists in smaller pages.

## Creation tools
- `{{char}}`, `{{user}}`, CONTINUE, no-control, and custom editor snippets.
- Optional automatic Advanced-section opening on new chatbots, saved drafts, and edit pages.
- Optional Save & Stay and Save & Chat actions on chatbot create/edit pages, including a new-tab testing mode that keeps the editor available.
- Chatbot and Lorebook backup controls are separately enableable from automatic saving. With the controls on and autosave off, Save / Export / History are manual-only; both master backup-tool switches remain opt-in.
- **Chatbot Editor Draft History:** Keep earlier drafts and restore text into the editor for review; no automatic publishing.
- Optional own-bot backup tools on chatbot edit pages, including read-only Under Review pages. The compact **Save backup now / Export / History** strip is controlled by its own switch; automatic changed-revision saves are a separate opt-in child setting.
- Meaningful local Bot Version History records creator-controlled content changes separately from manual checkpoints/safety revisions, shows changed-field summaries, supports compare/rename/delete, and can restore selected content back into the normal editor for review without auto-saving or publishing.
- **Wiki/Web Lorebook Importer:** Prepare entries from supported wiki pages or pasted content, with previews, duplicates and retryable imports.
- **Lorebook response consistency:** Check new AI replies against known Lorebook keywords and optionally bring relevant entries into later context, not past replies.
- **Lorebook entry tools:** Remember sorting, protect unfinished drafts, show keyword/token info and use optional quick or bulk actions.
- **Lorebook backups:** Keep details and entries separately from bot JSON. Manual tools and automatic saving have separate switches.
- **Full Lorebook export and import:** Combine Details and Entries into JSON. Accept ordinary name/description/entries JSON as well as QoL backups; validate native entry limits, choose a cover for a new coverless Lorebook, and review merge changes directly on Entries. Existing cover and metadata remain unchanged when merging entries.
- **Creator backup manager:** Search previous bot/Lorebook versions, see stale backups and remove unwanted local history.
- **Creator Workspace:** Check which bots and Lorebooks have backups, compare versions and prepare reviewed editor restores.
- **Remember image prompt:** Keep the last chatbot image prompt in case SpicyChat clears the field.
- Optional automatic Start New on Create Lorebook.
- Optional default Public or Unlisted visibility for newly created chatbots.
- Optional automatic Community Guidelines agreement.
- **Community wording warnings:** Optional advisory warnings for words other creators reported as moderation-sensitive. The list is not official and may be wrong; it never blocks or rewrites text.
- Clickable chat-page bot tags with shortcuts for saved tag filters.
- **Exact bot message counts:** Replace rounded card totals with the public exact count when available, without repeatedly rewriting unchanged cards.
- **Bot creation dates:** Show public creation dates on cards and profile pages, independent of message-count display.
- **My Creations filters:** Sort and filter your own bots by visibility, activity, Lorebook, size or local work status, including Needs attention.
- **Language detection:** Try to identify the language of bot cards from available public text when tags are missing, without changing native tags.
- **Card token estimates:** Estimate tokens for exposed bot fields, using cached data and bounded requests. Hidden character fields remain hidden.
- **Creation Audit:** Review your own creations for missing or very short fields, tag issues, unusual sizes, Lorebook problems and basic writing concerns. Missing attachment badges and failed checks are unknown, not confirmed absent; manual profile checks can supply additional evidence.

- **Account Migration Assistant:** Combine your own chatbot and Lorebook backup ZIPs into one package for another account. Import and save each creation yourself; ownership and chats do not transfer.
- **My Creations Edit buttons:** Add optional Edit links to My Chatbot and My Lorebook cards.
- **My Creations bulk backup:** Download the newest live version of every owned chatbot or Lorebook from My Creations as one ZIP. The exporter loads remaining native listing batches first and fetches each current item from SpicyChat instead of local history.
- **Character Token Optimizer:** Review native and estimated character tokens by field, local cleanup suggestions and public Archive recommendations. Apply individual changes only after review. No editor uploads or automatic saves.
- **Creator Writing Assistant:** Review selected creator text or whole fields for spelling/grammar/phrasing, run whole-card consistency checks, and optionally use a browser-provided on-device language model for rewrites/translation with a review-before-apply diff.
- **Bot / profile export:** Export the fields actually exposed on a public SpicyChat bot profile as JSON, Markdown, or standalone HTML without guessing hidden definition fields.
- **Creator Tools integration:** Prepare and compare local creation packages, convert native Lorebook and Rulebook JSON, and validate managed job previews. Configure optional Inspector diagnostics and a separately authorized managed SCT connection. Personal synchronization and automated publication remain disabled.
- **Creator QA status shortcuts:** Optionally add local Needs work / Testing / Finished workflow statuses directly to Creation Audit cards, reusing Bot Organizer data without changing the public bot.
- **Group Chat support:** Export visible Group Chat profiles and members, review local text and compare membership or first-speaker information without guessing hidden fields.
- **Creator Tools backup index:** My Creations backups can include an SCT bulk-import index with hashes and partial export recovery. Private definitions are not synchronized automatically.
- **Token Optimizer coverage:** Review Chatbot, Lorebook, Rulebook, Group Chat and Persona editor text where supported; native and estimated token counts are distinguished. Model-specific budgets and title exclusion are handled conservatively.

## Interface cleanup
- **Appearance Settings:** Mini Panel, Soundscapes and cleanup controls are grouped under Appearance & Interface.
- Individual sidebar and top-bar cleanup switches, including separate controls for every footer link, supported social icon, and app-download target.
- Chat composer cleanup for plus/image/voice controls and voice upsells.
- Premium, notification, model, and advert/banner cleanup.
- Optional browser-tab notification badge hiding and background product-update clearing.
- **Mini Panel:** A movable toolbar for selected QoL features and optional chat message counts.
- Optional Mini Panel one-click shortcuts for up to three pinned Smart Filter presets on bot listings.
- **Mobile helpers:** Compact menus and selected editing tools work on supported Android browsers, installed apps and the QoL wrapper when enabled.
- Optional Auto-AFK cleanup for inactive SpicyChat tabs.
- **Duplicate tab guard:** Close duplicate SpicyChat tabs based on selected rules, while protecting pinned tabs and configured protected conversations.
- **Tab Session Library:** Combine and clean saved browser-tab lists without touching open tabs.
- **Tab cleanup analysis:** Manually inspect and group a large set of open tabs; save and restore exact URLs. Scanning doesn't close anything, and closing selected tabs is a separate reviewed step.

- **Redesigned navigation:** Customize navigation order, Discover grouping, Personas placement, Create chooser and creation shortcuts while preserving native cleanup settings.
- **Chat stream & input width:** Change the width of the message stream, bubbles and typing area separately on desktop.
- **Accessibility & reading:** Customize fonts, spacing, contrast and control sizes in QoL Settings, alongside existing text-size options.
- **Per-character QoL profiles:** Override selected RP formatting and Auto voice behavior for individual characters while inheriting other global settings.
- **Protected conversations:** Save exact conversation URLs or UUIDs in Browser Settings to exclude them from QoL duplicate cleanup, Auto-AFK, low-memory discarding and session cleanup. Protection survives browser restarts and does not pin tabs or prevent manual browser closing.
- **Active-job protection:** Inactive-tab cleanup protects active Research Exports and Your Stats idle scans.
- **Android lifecycle compatibility:** Compatible retained-WebView APKs provide foreground ownership and shared-state restoration. QoL pauses new expensive background work, preserves supported in-flight generation/export observation, and applies confirmed storage deletions without resetting unrelated data. This does not mean experimental APK multi-tab behavior is fully verified.

## Data and backup
- **Exports:** Download QoL settings and saved lists as JSON/text using browser-compatible download handling.
- **Settings check:** Flag actionable problems with enabled features or saved data, without reporting harmless disabled settings.
- **Data & Backup:** Pick exactly which Settings and data lists to export. Active / Used selects changed settings and nonempty saved lists.
- **Backup coverage:** Supports bot and chat lists, organization, backups, Lorebooks, Context Keeper, RP State, Storydate, bookmarks, snippets, tab sessions, Soundscapes and other local data categories.
- **Local media backups:** Large sound and image files are a separate choice. API keys, webhook links and temporary caches stay out of normal backups.
- **Import preview:** Review categories before merging or replacing anything. Older and newer backup versions are handled conservatively.
- **Selective restore:** Merge or replace only the categories you selected.
- **Storage details & recovery:** See where local storage is used and create a safety snapshot before selected risky operations.
- **Control Center checks:** Test data health and backup/migration compatibility without writing to saved data.
- **Local data cleanup:** Find duplicates or orphaned records; cleanup only runs when you choose it.
- Recently Seen history is a separate selectable backup/import/storage category.
- Chatbot Editor Draft History and pinned Smart Filter presets are separate selectable backup/import/storage categories.

- **Account & Sync:** Link QoL settings across devices through the sync service, with per-device upload/download/manual modes, 6/12/24-hour reconciliation, read-only cloud usage checks, category selection, device management and local-only credentials. Normal backups stay separate and unsupported device settings remain preserved instead of being overwritten.
- **Personal usage & context:** Optional read-only summary of existing local QoL records such as Opened, Favorites, Later, blocked/not-interested, organization and backups. It does not begin collecting chat text or new activity history.
- **GitHub Backup — experimental:** Back up selected local data to a private GitHub repository through the QoL Backup GitHub App, with Device Flow sign-in, encryption, verified snapshots and reviewed recovery. Separately choose readable Research Export copies in the private repository; these copies are not encrypted. GitHub backup is independent of QoL Cloud sync.
- **Your Stats:** Account-separated activity and retained-history statistics, daily calendar, milestones, estimated words, session and conversation-depth metrics, bot rankings with titles, Persona activity, personal records, observed model and action evidence, date ranges, testing-bot exclusions and screenshot privacy mode. Export aggregate statistics and use account-verified multipart Research Export imports or resumable native history scans. Retained history is not counted as new generations.
- **Generation evidence in Your Stats:** Offline access to linked ledgers, confirmed network and history-recovered evidence, interrupted attempts, unknown-tier counts and overlapping-source reconciliation without double-counting. Native quota and historical chat totals remain distinct.
- **Shared idle scanning:** Account-verified conversation history and Favorites membership checks run in bounded read-only slices, with resumable checkpoints. Research Export has priority; idle work resumes on later idle checks.
- **Research Export to GitHub:** Separate upload progress, retries, verification and resumable upload checkpoints for saved research exports.
- **Research diagnostics:** Privacy-safe phase timing, requested versus actual pacing, native request and bridge measurements, verified archive sizes, finalization reasons and cancellation cleanup. Timings may overlap; locally staged histories are not verified ZIP parts.

## Planned
- **AND/OR tag search:** Optional Any/All matching for selected search tags, keeping SpicyChat’s normal AND behavior as the default. First confirm how to combine results efficiently without opening many helper tabs.
- **Native Memory improvement assistant:** Review the original Memory, proposed wording and overlapping details before approving a correction. Backups and approval would be required.
- **Native Lorebook update/delete & Archive cleanup:** Verify SpicyChat's actual save and delete behavior, then add recovery and ownership checks before allowing changes to existing entries.
- **Context Keeper follow-ups:** Improve nuanced contradiction review and integration testing, without making automatic changes to story canon.
- **Bot Recovery Assistant:** Make a reviewable draft for a lost bot from real saved profile/chat data. Reconstructed material must be clearly labeled and never published automatically.
