(() => {
  const F = (id, name, category, description, extra = {}) => ({ id, name, category, description, ...extra });

  window.SpicyChatQoLFeatureRegistry = [
    F("lorebook-keyword-layout", "Lorebook keyword layout", "Creation Tools", "Keep the native keyword clear control on the right.", { setting: "enableLorebookKeywordLayoutFix", target: "enableLorebookKeywordLayoutFix", added: "0.3.34" }),
    F("main-footer-management", "Main site footer customization", "Interface Cleanup", "Choose which native footer sections to display.", { setting: "enableMainFooterManagement", added: "0.3.34", target: "mainFooterManagementCard" }),
    F("manual-listing-refill", "Manual listing refill button", "Saved Lists & Bot Discovery", "Show the refill button independently of automatic refill.", { setting: "showListingRefillButton", added: "0.3.34", target: "showListingRefillButton" }),
    F("enableMobileChatLayoutFixes", "Mobile chat layout adjustments", "Interface Cleanup", "Adjust mobile composer and message editor layout", { setting: "enableMobileChatLayoutFixes", added: "0.3.34", target: "enableMobileChatLayoutFixes" }),
    F("enableMobileListingLayoutFix", "Mobile listing layout repair", "Interface Cleanup", "Repair native listing overflow on narrow screens", { setting: "enableMobileListingLayoutFix", added: "0.3.34", target: "enableMobileListingLayoutFix" }),
    F("trackBrowsedBotMetadata", "Remember browsed chatbot metadata", "Saved Lists & Bot Discovery", "Remember public chatbot card and profile details locally for Bot Status and recovery", { setting: "trackBrowsedBotMetadata", added: "0.3.34", target: "trackBrowsedBotMetadata" }),
    F("showDiscoveryTagFilterShortcut", "Discovery tag filter shortcut", "Saved Lists & Bot Discovery", "Show a shortcut to QoL blocked tags on Discover", { setting: "showDiscoveryTagFilterShortcut", added: "0.3.34", target: "showDiscoveryTagFilterShortcut" }),
    F("showPublicPersonalityFilterControl", "Public Personality filter shortcut", "Saved Lists & Bot Discovery", "Show a Public Personality toggle in the native Features filter", { setting: "showPublicPersonalityFilterControl", added: "0.3.34", target: "showPublicPersonalityFilterControl" }),
    F("rulebookCardNewTabLinks", "Rulebook card links", "Saved Lists & Bot Discovery", "Open your Rulebook cards in new tabs with modified clicks", { setting: "rulebookCardNewTabLinks", added: "0.3.34", target: "rulebookCardNewTabLinks" }),
    F("settings-search", "Settings search", "Setup & Compatibility", "Search feature names, descriptions and aliases, then open the matching section on demand. Includes enabled, recently changed, pinned and new feature views.", { builtIn: true, catalogueHidden: true, target: "settingsSearch", updated: "0.3.0", aliases: ["preference", "preferences", "option", "options", "setting", "settings"] }),
    F("settings-performance-center", "Settings Performance Center", "Setup & Compatibility", "Inspect local Settings timings, storage waits, manager initialization, and scan state on demand without polling or including chat text.", { builtIn: true, target: "settingsPerformanceCenter", added: "0.3.0", aliases: ["performance dashboard", "click to interactive", "slow settings", "storage timing", "reduce browser lag", "discovery slow"] }),
    F("command-palette", "QoL Command Palette", "Setup & Compatibility", "Press Ctrl/Cmd + K (or choose another shortcut) on SpicyChat to fuzzy-search common QoL actions plus locally known Favorite/Later bots, Lorebooks and Personas. Frequently used actions can be pinned and recent actions are ranked higher. Includes loaded Performance Metrics exports, existing response comparisons, listing position bookmarks and optional safe pinned chat shortcuts.", { setting: "enableCommandPalette", added: "0.1.9.97", target: "commandPaletteCard", aliases: ["ctrl k", "command menu", "quick actions", "keyboard shortcut", "fuzzy search", "recent actions", "pinned actions"] }),
    F("control-center", "Control Center", "Setup & Compatibility", "Quick access to data health, backups, storage use, performance comparisons and support reports.", { builtIn: true, added: "0.1.9.97", target: "controlDataHealthCard", aliases: ["health check", "storage breakdown", "migration test", "performance baseline", "creator workspace", "support check"] }),
    F("collapsible-settings", "Compact Settings sections", "Setup & Compatibility", "Collapse, pin, search or reset sections. Layout profiles can hide or reorder sections and create custom shortcut pages. These changes do not disable features.", { builtIn: true, added: "0.1.9.92", updated: "0.3.0", target: "settingsLayoutCard", aliases: ["collapse all settings", "settings dropdown", "settings accordion", "less scrolling", "pinned settings", "recent settings", "show enabled only", "reset section"] }),
    F("quick-setup", "Quick setup presets", "Setup & Compatibility", "Choose a starting setup or keep everything optional turned off. You can change it later.", { builtIn: true, target: "quickSetupCard", updated: "0.3.0" }),
    F("community-feedback", "Community & Feedback", "Setup & Compatibility", "Open honest review and voluntary survey links, or manage local feedback reminders. No centralized usage telemetry.", { builtIn: true, catalogueHidden: true, target: "communityFeedbackCard", added: "0.3.14", aliases: ["rating reminder", "review", "survey", "privacy policy", "permissions", "feedback"] }),
    F("whats-new", "What's New notifications", "Setup & Compatibility", "Show a small local notice after QoL updates with a shortcut to recent changes.", { setting: "showUpdateNotifications" }),
    F("sai-compat", "S.AI Toolkit compatibility", "Setup & Compatibility", "Detect S.AI Toolkit and coordinate individual overlapping controls and styles without disabling QoL-only features. Check current-page capabilities in Settings.", { setting: "saiToolkitCompatibility", updated: "0.3.0" }),
    F("sc-creators-compat", "SC Creators (SC-C) compatibility", "Setup & Compatibility", "Keep QoL card actions separate from SC Creators overlays without sharing account or review data.", { setting: "scCreatorsCompatibility", updated: "0.3.23", aliases: ["SC-C", "SC Creators", "extension compatibility"] }),
    F("diagnostics", "Safe diagnostics", "Setup & Compatibility", "Download support and performance information without including chat messages or private notes.", { builtIn: true, target: "diagnosticsCard", updated: "0.2.32" }),
    F("simple-feature-guide", "Simple feature guide", "Setup & Compatibility", "Not sure what a feature does? The Simple Feature Guide explains it without technical jargon.", { builtIn: true, added: "0.1.9.105", target: "simpleFeatureGuideCard", catalogueLabel: "Open guide", aliases: ["eli5", "beginner guide", "what does this do", "help features", "simple help"] }),
    F("per-tab-qol", "Per-tab QoL switch", "Setup & Compatibility", "Pause QoL in just this SpicyChat tab. Other tabs keep working normally.", { builtIn: true, catalogueLocation: "Browser extension popup → QoL in this tab", added: "0.1.9.64", aliases: ["this tab", "pause qol", "disable qol tab", "popup", "tab toggle"] }),
    F("bot-status-center", "Bot Status Center", "Saved Lists & Bot Discovery", "Check saved bot links and keep available bot details for recovery. Private or unknown bots are not automatically called deleted.", { builtIn: true, target: "botAvailabilityCard", added: "0.1.8.98", updated: "0.3.0", aliases: ["opened chats", "opened history", "opened chat tracking", "deleted bot detector", "profile change history", "local bot archive", "deleted bot backup", "recheck archived bots", "forget deleted bot", "profile snapshots", "deleted saved bots", "recovery copies", "archive export", "archive upload", "archive contribution", "public archive submission", "json.gz", "stale refresh", "scan speed", "scan limit", "scan duration", "ETA", "scan time estimate", "batch size"] }),
    F("favorites-recovery", "Favorites → Later recovery", "Saved Lists & Bot Discovery", "Recover saved or observed favorite IDs and copy them into Later or QoL folders. Review native collection assignments before each write; a limited Favorites display is not proof of removal.", { setting: "enableFavoritesRecovery", bundle: "listings", added: "0.2.63", aliases: ["bulk unfavorite", "recover removed favorites", "favorites 2000 limit", "move favorites to later", "native collections", "favorites migration", "save to collection"] }),
    F("favorites-collection-manager", "Favorites collection manager", "Saved Lists & Bot Discovery", "Review collection suggestions, sorting rules and assignments on Favorites without enabling Favorites recovery.", { setting: "enableFavoritesCollectionManager", bundle: "listings", added: "0.3.28", aliases: ["manage collections", "category sorting", "collection sorting", "main read", "genuine favorites"] }),
    F("favorite-history", "Favorite bot history", "Saved Lists & Bot Discovery", "Remember favorite bots seen on SpicyChat, then search/sort/filter them by creator, opened/blocked state, Later relationship and organizer folder.", { setting: "trackFavoriteBots", updated: "0.1.9.62" }),
    F("favorite-creators", "Favorite creators", "Saved Lists & Bot Discovery", "Save creators locally and optionally keep their bots visible when other filters would hide them.", { settings: ["showCreatorFavoriteButtons", "showCreatorFavoriteButtonsOnMyChatbots"], statusMode: "any", updated: "0.2.39" }),
    F("followed-creators", "Followed creators", "Saved Lists & Bot Discovery", "Maintain a separate local Follow / Following creator list without changing SpicyChat's account state. Any public creator can be followed locally; the follow is enabled by the user.", { setting: "showFollowCreatorButtons", added: "0.1.8.73", updated: "0.1.9.111" }),
    F("creator-new-bot-watch", "New bots from followed creators", "Saved Lists & Bot Discovery", "Optionally check locally followed public creators using SpicyChat's Latest listing and alert through browser notifications and/or a Discord webhook. The first successful check creates a baseline so existing bots do not alert.", { setting: "enableCreatorBotNotifications", added: "0.1.9.103", updated: "0.1.9.111", target: "followedCreatorsCard", platform: "Desktop browser", aliases: ["creator notifications", "new bots", "follow notifications", "discord webhook", "latest bots"] }),
    F("later", "Later bots", "Saved Lists & Bot Discovery", "Save bots for later from cards or chats, then search, sort and filter the local list by creator, opened/blocked state, favorite relationship and organizer folder.", { setting: "showLaterBotButtons", updated: "0.1.9.62" }),
    F("change-history", "Recently Changed / Undo", "Saved Lists & Bot Discovery", "Keep a short local history for supported QoL changes so selected actions can be reviewed or undone.", { setting: "enableLocalChangeHistory", added: "0.1.9.1" }),
    F("bot-organizer", "Bot Organizer", "Saved Lists & Bot Discovery", "Organize bots with your own folders, tags, notes and creator statuses. The public bots are unchanged.", { setting: "enableBotOrganizer", updated: "0.1.9.105" }),
    F("saved-bots-hub", "Saved Bots Hub", "Saved Lists & Bot Discovery", "Find bots QoL remembers from Favorites, Later, opened history and other saved lists in one place.", { builtIn: true, target: "savedBotsHubCard", updated: "0.1.9.109" }),

    F("auto-blocking", "Automatic word/tag blocking", "Card & Listing Tools", "Automatically add bots matching selected words or tags to your blocked list, while respecting manual unblocks.", { settings: ["autoBlockWordMatches", "autoBlockTagMatches"], statusMode: "any", bundle: "listings", added: "0.2.52", target: "botBlockingDislikesCard", requires: ["cards", "bot-blocking"] }),
    F("public-personality", "Public personality filter", "Card & Listing Tools", "Show only loaded cards where SpicyChat's profile control explicitly confirms the definition is public. No profile scans.", { setting: "publicPersonalityOnly", bundle: "listings", added: "0.2.63", aliases: ["public personality", "definition visible", "narrow by features"] }),
    F("card-filters", "Card filters", "Card & Listing Tools", "Hide or dim bots by words, tags, creators, groups and other saved filters.", { setting: "blockCards", updated: "0.2.35", aliases: ["full bot description", "show description", "card description", "no hover description", "auto block words", "blocked word auto block", "discovery titles", "long bot names", "hide unwanted bots"] }),
    F("card-token-estimates", "Card token estimates", "Card & Listing Tools", "Show estimated token counts for the bot fields SpicyChat actually exposes.", { setting: "showCardGreetingTokenInfo", updated: "0.1.9.88" }),
    F("exact-message-counts", "Exact bot message counts and rating scores", "Card & Listing Tools", "Show exact public message counts and optionally fill in missing bot rating percentages. Native rating displays take priority; only cards missing a score need a rating lookup.", { setting: "showExactMessageCounts", added: "0.1.9.112", updated: "0.3.12", aliases: ["exact messages", "message total", "message count", "typesense", "bot ratings", "rating score"] }),
    F("actual-nsfw-badge", "Actual NSFW classification", "Card & Listing Tools", "Show the API-confirmed NSFW classification on chatbot profiles independently of public tags.", { settings: ["showActualNsfwBadge"], added: "0.3.35" }),
    F("bot-creation-dates", "Bot creation dates", "Card & Listing Tools", "Show a bot's public creation date or an optional New badge when the date is available. Both options work independently from Exact Message Counts.", { settings: ["showBotCreationDates", "showNewBotBadge"], statusMode: "any", added: "0.2.14", updated: "0.2.72", aliases: ["creation date", "created at", "created date", "bot age", "new bot badge", "recent bots"] }),
    F("group-excluded-tags", "Collapsible excluded tags", "Card & Listing Tools", "Group negative tag filters on legacy layouts; native excluded-tag grouping takes precedence.", { setting: "groupExcludedTags", bundle: "listings", added: "0.2.99", aliases: ["negative tags", "collapse excluded tags", "tag filter order"] }),
    F("tag-defaults", "Tag defaults", "Card & Listing Tools", "Save include/exclude tag templates and optionally apply them automatically.", { setting: "autoTags" }),
    F("rulebook-listing", "Rulebook status filter", "Card & Listing Tools", "Optional My Creations filter with Has Rulebook, confirmed No Rulebook and Unknown. Unlisted/private Rulebooks are not considered absent just because there is no badge.", { setting: "showRulebookFilters", added: "0.2.47", bundle: "listings" }),
    F("rulebook-diagnostics", "Rulebook troubleshooting log", "Chat Tools", "Read-only log of Rulebook meter and status changes visible during this tab session. A compact drawer shows the last captured values and exports a JSON bug report without chat text, hidden rules or fabricated trigger history.", { setting: "enableRulebookDiagnostics", added: "0.2.49", target: "rulebookDiagnosticsCard", bundle: "chat" }),
    F("story-reading-layout", "Story Mode reading layout", "Chat Tools", "Optional visual-only message boundaries and wrapping on Story Mode pages. Does not change generation or replace native controls.", { setting: "storyReadingLayout", added: "0.2.49", target: "rulebookDiagnosticsCard", bundle: "chat" }),
    F("rulebook-chat-export", "Rulebook chat export", "Chat Tools", "Optional Rulebook HUD snapshot and separate Story Moments / Story Time status updates from currently mounted chat messages. Visible-only, partial coverage; not a full Rulebook backup.", { settings: ["chatExportIncludeRulebook", "chatExportIncludeRulebookState"], statusMode: "any", added: "0.2.47", updated: "0.2.80", bundle: "chat", aliases: ["rulebook snapshot", "rulebook state", "story moments", "story time"] }),
    F("lorebook-listing", "Lorebook listing tools", "Card & Listing Tools", "Filter and sort My Creations by Lorebook status and expose useful Lorebook counts and shortcuts.", { setting: "showLorebookFilters", added: "0.1.8.75", updated: "0.1.9.109" }),
    F("rulebook-status-history", "Rulebook Status & History", "Saved Lists & Bot Discovery", "Track observed public Rulebook metadata and changes by UUID; load and export local history on demand.", { setting: "rulebookTrackHistory", added: "0.3.6", target: "savedRulebooksCard", bundle: "listings" }),
    F("saved-rulebooks", "Saved Rulebooks", "Saved Lists & Bot Discovery", "Bookmark Rulebooks for later on Explore and profiles; manage saved records in Rulebook Status & History.", { setting: "saveRulebooksEnabled", added: "0.3.5", target: "savedRulebooksCard", bundle: "listings", aliases: ["favorite rulebooks", "later rulebooks", "save rulebooks for later"] }),
    F("public-rulebook-blocking", "Public Rulebook blocking", "Card & Listing Tools", "Hide public Rulebook cards by their UUID or your existing blocked names, descriptions and creators. Optional quick Block button. Rulebook meter names are not treated as tags. Off by default.", { settings: ["rulebookBlockingEnabled", "applyBotBlockingToRulebooks", "showRulebookBlockButtons"], statusMode: "any", added: "0.2.69", target: "rulebookBlockingCard", bundle: "listings", aliases: ["blocked rulebooks", "rulebook block", "TF141 rulebooks"] }),
    F("public-lorebook-blocking", "Public Lorebook blocking", "Card & Listing Tools", "Optionally apply the same normal blocked words, tags and creators to Public Lorebooks, plus exact Lorebook UUID blocks and an optional quick Block button. Hidden Lorebook grid cells collapse normally and Listing Refill can replace filtered Lorebook cards. Lorebook blocking is controlled separately.", { settings: ["lorebookBlockingEnabled", "applyBotBlockingToLorebooks", "showLorebookBlockButtons"], statusMode: "any", added: "0.2.31", target: "botBlockingDislikesCard", aliases: ["blocked lorebooks", "lorebook filters", "public lorebooks"] }),
    F("lorebook-status-history", "Lorebook Status & History", "Saved Lists & Bot Discovery", "Keep encountered Lorebooks in IndexedDB by exact UUID and scan only Lorebooks already tracked by QoL. Public checks use SpicyChat's current scoped Lorebook key, public recovery copies use the public Lorebook-entry collection, and one authenticated helper is kept only as a fallback for index misses or failed public recovery. Public-index hits remain Available if recovery fails, previous copies are retained, and history tracks metadata plus added/removed/changed entry IDs and versions. Archive export includes only Public-index-confirmed Lorebooks; private/restricted recovery data stays local.", { setting: "lorebookTrackHistory", added: "0.2.31", updated: "0.2.31", target: "lorebookStatusHistoryCard", aliases: ["lorebook center", "saved lorebooks", "lorebook history", "lorebook status", "check unchecked lorebooks", "scan lorebooks", "lorebook recovery"] }),
    F("lorebook-connections", "Public Lorebook discovery", "Saved Lists & Bot Discovery", "Optional creator navigation and locally known exact bot associations on public Lorebook pages, with a loaded-card creator filter on public listings. No bot profile fetches or automatic private editor scans.", { setting: "showLorebookConnections", added: "0.2.49", target: "lorebookStatusHistoryCard" }),
    F("archive-blocking-presets", "Archive Blocking Presets", "Card & Listing Tools", "Public title/name-only blocking presets for games, anime, franchises, characters, groups and themes. Per-franchise keep-female, keep-male and custom character exceptions. Unknown, group-only and gender-variant characters are kept in gender-selective modes. Separate from native blocks, Smart Filters and Community Themes; hide-only and reversible.", { settings: ["archiveBlockingPresetsEnabled", "archiveBlockingPresetsSelection"], statusMode: "primary", target: "archiveBlockingPresetsEnabled", added: "0.2.87", bundle: "listings", aliases: ["block presets", "franchise filter", "hide male characters", "keep female characters", "keep male characters", "games anime Marvel Call of Duty Resident Evil", "title-only filter"] }),
    F("smart-filters", "Smart Filter Presets", "Card & Listing Tools", "Combine discovery filters into reusable built-in or custom presets and pin favorites for quick access. Opened/Later/Favorite matching includes Android/WebView-safe card identity fallbacks.", { setting: "enableSmartFilterPresets", updated: "0.1.9.110" }),
    F("personal-for-you", "QoL For You (Experimental)", "Card & Listing Tools", "Personalized recommendations, profiles, reviews, learned interests, private sync and shared statistics enrichment.", { target: "personalForYouSettingsCard", settings: ["personalForYouPlacement", "personalForYouArchiveEnabled"], added: "0.3.31", aliases: ["for you", "recommendations", "personalization", "preference manager", "interests", "profiles", "learning", "scanner", "private sync"] }),
    F("recommendations", "Recommendation helpers", "Card & Listing Tools", "Add optional discovery controls for Favorite/Later/Not Interested state, opened/Lorebook filters, preferred or avoided tags, favorite-creator boosts, temporary hides, reason badges, and a random visible bot.", { setting: "enableRecommendationHelpers", added: "0.1.8.76", updated: "0.1.9.102" }),
    F("card-workflow", "Card / discovery workflow", "Card & Listing Tools", "Adjust card density and navigation, copy bot info, view Recently Seen, compare bots and add separate Not Interested, More Like This, Less Like This, Dislike or Unblock controls. These actions have different effects and remain optional.", { settings: ["showQuickBotPreview", "showSctOwnedActions", "showSctAssociationLookup", "showSctReferenceActions", "enablePrivateReviews", "showCopyBotInfoButtons", "trackRecentlySeenBots", "enableBotComparison", "showQuickNotInterestedButtons", "showQuickLessLikeButtons", "showQuickMoreLikeButtons", "showQuickDislikeButtons", "showQuickUnblockButtons", "showBlockButtonOnMyCreations"], searchSettings: ["cardDensityMode", "cardClickBehavior", "showRecentlySeenButton", "recentlySeenLimit"], statusMode: "any", updated: "0.2.71" }),
    F("report-link-collector", "Report link collector", "Card & Listing Tools", "Optionally add a small button to bot pictures on Home, Discovery, Search, Recommendations and public creator pages (including Android APK) to collect and copy report links without sending reports. Configure under Advanced.", { setting: "enableReportLinkCollector", target: "enableReportLinkCollector", updated: "0.3.0", aliases: ["report bots", "link collector", "collect bot urls", "advanced"] }),
    F("animated-images", "Animated bot images", "Card & Listing Tools", "Keep animated bot/avatar media static by default and animate only while the media is hovered, onscreen, and the tab is foregrounded, with separate page scopes.", { setting: "reduceAnimatedBotImages", added: "0.1.8.75", updated: "0.2.29" }),
    F("language-filter", "Language filter", "Card & Listing Tools", "Show or hide bots by 39 languages, with optional Lorebook and Rulebook filtering. Unknown or potentially matching language families stay visible; incompatible families can be filtered using visible titles and text.", { setting: "enableLanguageFilter", updated: "0.2.14", aliases: ["auto language", "untagged language", "non english", "detected language", "exclude language", "hide language"] }),
    F("text-normalization", "Text normalization", "Card & Listing Tools", "Normalize fancy Unicode, punctuation, invisible characters and selected decorations or emojis in bot cards and rendered chat messages. Matching uses the same normalized text; saved chat messages are untouched.", { setting: "textNormalizationEnabled", updated: "0.1.9.61" }),
    F("listing-refill", "Listing refill", "Card & Listing Tools", "When filtered results leave gaps, check later SpicyChat pages for more bots that match your current rules.", { setting: "autoFillListings", updated: "0.2.14", platform: "Desktop browser", aliases: ["fill now", "refill", "fill page", "helper page", "filled card tags", "filled favorite", "stale refill", "excluded tag refill", "cached refill", "page cache"] }),
    F("listing-filter-stats", "Listing filter statistics", "Card & Listing Tools", "Optionally add a QoL blocked/filtered count beside SpicyChat\'s native result count, with a separate detailed breakdown by explicit blocks, creator/tag/word rules, language, Smart Filters and other known reasons.", { setting: "showListingFilterStats", target: "listingFilterStatsSettings", added: "0.2.14", aliases: ["bots blocked", "filtered count", "results found", "filter breakdown", "blocked breakdown"] }),
    F("listing-name-sort", "Bot listing name sort", "Card & Listing Tools", "Sort the bots currently loaded on supported listings by SpicyChat order, Name A-Z or Name Z-A directly from the listing search/filter area; the chosen order re-applies when more cards load.", { setting: "enableListingNameSort", target: "enableListingNameSort", added: "0.1.9.83", updated: "0.3.34", aliases: ["alphabetical", "alphabetically", "A-Z", "Z-A", "bot order", "listing sort"] }),
    F("bulk-card-blocking", "Select creations / bulk blocking", "Card & Listing Tools", "Select multiple cards, then block them together using the normal QoL block process.", { setting: "enableBulkCardBlocking", added: "0.1.9.86", updated: "0.1.9.109", platform: "Browser / compatible Android source", aliases: ["select bots", "bulk block", "multi select bots", "select bot cards"] }),
    F("quick-dislike", "Quick Dislike on QoL Block", "Card & Listing Tools", "Optional and off by default. When enabled, blocked bots are queued after the configured period of normal SpicyChat inactivity and processed through a reusable native chat rating helper. Dislike and Stop recommending keep independent histories and completion counts.", { setting: "quickDislikeIdleEnabled", target: "quickDislikeOnBlock", statusControls: ["quickDislikeOnBlock"], added: "0.1.9.51", updated: "0.2.30", platform: "Desktop browser" }),
    F("blocked-bulk-dislike", "Blocked Bot Bulk Dislike", "Card & Listing Tools", "Process remaining blocked bot IDs one at a time through a reusable native chat rating helper, with independent completion history, filtering, progress and stop-after-current controls.", { builtIn: true, target: "blockedBotsCard", added: "0.1.9.55", updated: "0.2.30", platform: "Desktop browser", aliases: ["block", "blocked bots", "bulk dislike", "rating", "unblock", "private", "deleted", "404", "creator blocked", "already disliked", "stop"] }),

    F("chat-list-tools", "Chat list tools", "Chat Tools", "Search, sort and filter your conversations. Optional two-column cards, quick Rename and Open in window buttons are available separately.", { settings: ["showChatListTools", "showChatListBlockedBadge", "chatListTwoColumns", "chatListPopoutShortcut", "chatListRenameShortcut"], statusMode: "any", updated: "0.2.72", aliases: ["blocked chat", "blocked badge", "blocked filter", "chat filter", "chat columns", "two column chat list", "rename chat", "separate window"] }),
    F("chat-lorebook-suggestions", "Context Keeper Lorebook Suggestions", "Chat Tools", "Experimental: review local Lorebook suggestions based on facts already approved in Context Keeper.", { setting:"enableContextLorebookSuggestions", added:"0.2.57", aliases:["context keeper suggestions", "fact to lorebook", "lorebook review queue"] }),
    F("chat-lorebook-recall", "Local Lorebook Recall", "Chat Tools", "Experimental: add matching local Lorebook entries as visible OOC text when you send a message.", { setting:"enableLocalLorebookRecall", added:"0.2.57", experimental:true, physicalModules:["content/chat-lorebook-recall.js"], requiredFeatures:["reply-instructions"], optionalIntegrations:["context-keeper","chat-lorebook-manager"], relevantPages:["chat"], aliases:["local lorebook", "keywords", "recall"] }),
    F("composer-control", "Continue queue", "Chat Tools", "Manually request 1–10 native Continue presses in a saved chat. Waits for the previous reply to finish; cancel remaining presses at any time. Stops on errors, manual actions or leaving the chat; pauses in hidden tabs and resumes when visible (unless runtime suspension cancels it).", { setting: "enableContinueQueue", added: "0.3.17", aliases: ["auto continue", "repeat continue", "batch continue", "continue multiple times"] }),
    F("chat-continuation", "Chat Continuation / Transfer", "Chat Tools", "Experimental: create a reviewed continuity brief from existing chat history, optional approved Context Keeper details and local Lorebook drafts. Copy or export to continue in a new solo or group conversation without editing native history.", { setting: "enableChatContinuationAssistant", added: "0.2.63", aliases: ["chat transfer", "group chat continuation", "story summary", "conversation transfer"] }),
    F("chat-smart-folders", "Smart Chat Folders", "Chat Tools", "Experimental: manually scan chat metadata and preview persona/tag folders before applying them.", { setting: "enableChatSmartFolders", added: "0.2.57", aliases: ["persona chat folders", "sort chats by persona", "chat tag folders", "smart chat sorting", "find chats using a particular persona", "scan next batch"] }),
    F("chat-pins", "Pinned conversations", "Chat Tools", "Keep selected conversations linked at the top of Chats.", { setting: "enableChatPins", added: "0.2.69", aliases: ["pin chats", "pinned chats"] }),
    F("chat-organizer", "Chat folders & bulk organizing", "Chat Tools", "Create local folders, assign conversations individually or in bulk, and explicitly exclude unwanted automatic folder matches. Manual organization works without Smart Folders.", { setting: "enableChatOrganizer", added: "0.1.9.108", aliases: ["chat folders", "select chats", "bulk chats", "conversation organizer", "put chat in folder", "organize my conversations", "manual assignment"] }),
    F("saved-chat-actions", "Saved chat quick actions", "Chat Tools", "Add Change Title, Clone and Remove shortcuts in a responsive row under each saved conversation.", { setting: "showSavedChatQuickActions", updated: "0.1.9.93" }),
    F("random-chat", "Random Chat", "Card & Listing Tools", "Show Random Chat on Home / Recommended and Favorites. Uses SpicyChat's public character search API instead of rendering temporary helper pages; Favorites uses your saved Favorite IDs as the pool.", { setting: "showRandomChatButton", added: "0.1.9.52", updated: "0.2.28", aliases: ["roulette", "random bot", "discovery roulette", "home random", "favorites random", "recommended random"] }),
    F("chat-topbar", "Chat top-bar tools", "Chat Tools", "Clean up the current chat header and optionally hide rating, model, memory and upsell controls. QoL now repairs its chat-header controls when SpicyChat remounts the native header.", { settings: ["showChatTopBarTools", "hideChatReplyRatingButton", "hideChatReplyVoiceButton"], statusMode: "any", target: "chatTopBarCard", aliases: ["listen", "TTS", "text to speech", "voice button"], updated: "0.3.35" }),
    F("character-shortcuts", "Character shortcuts", "Chat Tools", "Optional shortcuts in a chat header: open the bot profile, jump to the start, open generation settings, open the chat in a window, or use Later and chat-history tools.", { settings: ["chatTopBarAddLaterButton", "chatTopBarPublicLorebook", "showPerCharacterChatHistory", "showQuickNewChatButton", "chatAlwaysShowProfileLink", "chatJumpToStartShortcut", "chatOpenWindowShortcut", "chatGenerationSettingsShortcut", "chatImageSettingsShortcut", "chatRpReviewShortcut", "chatRpInlineAssistant"], statusMode: "any", target: "characterShortcutsCard", updated: "0.2.72", aliases: ["bot profile", "private bot profile", "first chat message", "jump to start", "chat window", "open in separate window", "generation settings", "model options", "image settings", "lorebook preview", "public lorebook"] }),
    F("public-lorebook-header", "Public Lorebook preview in chats", "Chat Tools", "Show an optional dropdown of public attached Lorebooks with read-only previews. No requests when disabled.", { setting:"chatTopBarPublicLorebook", target:"chatTopBarPublicLorebook", updated:"0.3.34", aliases:["lorebook button","lorebook dropdown","public lorebook preview"] }),
    F("image-settings-shortcut", "Image Settings shortcut", "Chat Tools", "Open native image settings without generating an image.", { setting:"chatImageSettingsShortcut", target:"chatImageSettingsShortcut", added:"0.3.34" }),
    F("group-favorite-collections", "Favorite collections in group creation", "Saved Lists & Bot Discovery", "Browse saved Favorite collections while choosing group members.", { setting:"favoriteGroupCollectionPicker", target:"favoriteGroupCollectionPicker", added:"0.3.33" }),
    F("persona-id-display", "Show Persona IDs", "Chat Tools", "Show native UUID and QoL Mini ID on Persona cards, with copy controls.", { setting:"showPersonaIds", target:"showPersonaIds", updated:"0.3.34" }),
    F("auto-voice", "Auto Voice / TTS", "Chat Tools", "Show the Auto Voice and Voice controls shortcuts in the Mini Panel. Enable the Mini Panel first; turn automatic reading on per tab in chat. Volume, speed and seeking require observable native audio.", { setting: "quickPanelShowAutoVoice", bundle: "chat", updated: "0.3.6", aliases: ["voice", "tts", "text to speech", "read aloud", "voice controls", "voice mini player", "volume", "mute", "audio", "playback", "listen", "queue" ] }),
    F("ooc-presets", "OOC presets", "Chat Tools", "Save the out-of-character instructions you use often and insert them in a chat.", { setting: "showOocTools" }),
    F("reply-instructions", "Reply Instructions", "Chat Tools", "Add guidance about how the bot should answer, including narrative POV presets. It uses visible chat text, not a hidden prompt.", { setting: "enableReplyInstructions", added: "0.1.9.73", aliases: ["response style", "reply style", "shorter replies", "persistent instruction", "bot instruction", "system prompt", "bot keeps repeating itself", "bot controls my character", "unwanted phrases", "negative rules", "phrase test", "positive alternatives"] }),
    F("chat-scene-notes", "Per-chat Scene Notes", "Chat Tools", "Keep scene details separate for each conversation with optional visible OOC insertion. With a separate setting, stage a scene into an owned Private/Unlisted bot’s native Scenario editor for manual review and save. This changes the shared bot definition, not just one chat.", { setting: "enableChatSceneNotes", settings: ["chatSceneNotesAutoInclude", "chatSceneNotesAutoMode", "chatSceneNotesEnableBotApply"], bundle: "chat", added: "0.2.52", target: "chatSceneNotesSettingsCard", requires: ["reply-instructions"] }),
    F("global-memory", "Global Memory / Baseline Notes", "Chat Tools", "Keep notes across chats and optionally include them in outgoing messages as visible text.", { setting: "enableGlobalMemory", added: "0.1.9.101", aliases: ["baseline notes", "all chats memory", "universal memory", "global context"] }),
    F("formatting-toolbar", "Formatting toolbar", "Chat Tools", "Add shortcuts for *actions*, bold, backticks, brackets and custom formatting.", { setting: "showFormattingToolbar", added: "0.1.8.76", updated: "0.1.9.89" }),
    F("alternate-dialogue", "Alternate dialogue styling", "Chat Tools", "Locally style backtick dialogue for texting, thoughts, telepathy or comms without editing saved messages, using changed-message updates on long chats.", { setting: "styleAlternateDialogue", updated: "0.1.9.65" }),
    F("text-replacements", "Chat text replacements", "Chat Tools", "Apply local display replacements or optional reviewed saved edits using SpicyChat's normal message editor.", { setting: "enableChatTextReplacements", updated: "0.1.8.75" }),
    F("translation", "Chat translation", "Chat Tools", "Translate chat messages and the opening greeting with on-device translation, optional configured providers and a manual external fallback. Original text stays visible.", { setting: "enableTranslation", added: "0.1.8.73", updated: "0.1.9.65", maturity: "Experimental" }),
    F("disable-double-tap-edit", "Disable double-click / double-tap message editing", "Chat Tools", "Keep native text selection on message double-clicks while retaining the normal Edit menu and QoL Edit shortcut.", { setting: "disableDoubleTapMessageEdit", target: "disableDoubleTapMessageEdit", added: "0.2.99", aliases: ["double tap", "double click", "select text", "message edit", "highlight text"] }),
    F("message-actions", "Message quick actions", "Chat Tools", "Optional Copy, Edit, Delete, Report and other shortcuts on messages, including a three-dot menu beside the bottom reply buttons. Native actions are kept intact.", { settings: ["messageQuickActionCopy", "messageQuickActionEdit", "messageQuickActionDelete", "messageQuickActionReport", "messageQuickActionRemoveImage", "messageQuickActionResend", "messageBottomMenuShortcut"], statusMode: "any", updated: "0.2.83", aliases: ["bottom message menu", "delete message", "message three dots", "message options", "more message actions"] }),
    F("chat-search", "Search Inside Current Chat", "Chat Tools", "Search messages in the current chat and jump between results, with optional older-message loading.", { setting: "showChatSearch", updated: "0.1.9.65", aliases: ["find message", "regex", "case sensitive", "whole word", "search messages"] }),
    F("bookmarks", "Message bookmarks / multiple local pins", "Chat Tools", "Save important messages locally, add notes and jump back to them later.", { setting: "enableMessageBookmarks", added: "0.1.9.2", updated: "0.1.9.62" }),
    F("focus-mode", "Focus / Immersive Mode", "Chat Tools", "Temporarily hide selected navigation and chat UI while keeping an Exit control available.", { setting: "enableFocusMode", added: "0.1.8.87" }),
    F("scroll-nav", "Scroll navigation & reply-swipes", "Chat Tools", "Jump up or down and optionally load earlier chat messages or generated replies.", { settings: ["showScrollToTopButton", "showScrollToBottomButton", "showSwipeJumpButtons", "showSwipeJumpToNumber", "restoreFirstSwipeOnLoad"], statusMode: "any", updated: "0.1.9.31" }),
    F("memory-manager", "Bulk Memory Manager", "Chat Tools", "Manage native SpicyChat Memories with collapsible tools, bulk selection, pinning, import/export, reordering and local folders for verified V2 Memory cards.", { setting: "enableBulkMemoryManager", added: "0.1.8.71", updated: "0.3.1", aliases: ["collapse memory tools", "memory toolbar", "memory import", "memory export", "reorder pinned memory", "pinned memory order", "memory block order", "drag pinned memory"] }),
    F("private-lorebook-bridge", "Private Lorebook Bridge", "Chat Tools", "Experimental: review changes between your own private bot and its attached private Lorebook. The Archive stays separate.", { setting: "enablePrivateLorebookBridge", added: "0.2.57", aliases: ["archive lorebook", "private lorebook", "context keeper bridge", "hybrid continuity"] }),
    F("context-keeper", "Context Keeper", "Chat Tools", "Experimental: save important story facts locally, organize them into custom folders, review changes and insert recaps when needed. Native Memories are not required.", { setting: "enableContextKeeper", updated: "0.1.9.112", aliases: ["continuity", "recap", "remember detail", "saved details", "automatic memory", "auto context", "chat menu"] }),
    F("native-memory-probe", "Native Memory Improvements", "Chat Tools", "Experimental: separate saved Memory count and read-only quality checks; count-only mode refreshes manually. No saved capacity is assumed.", { settings: ["nativeMemoryQualityProbe", "showSavedMemoryIndicator"], target: "showSavedMemoryIndicator", statusMode: "any", updated: "0.3.22", aliases: ["native memory", "memory quality", "memory probe", "memory checker"] }),
    F("story-day-tracker", "Internal Day Tracker / Storydate", "Chat Tools", "Keep a numbered in-story day so earlier events have a clear time reference.", { setting: "enableStoryDayTracker", added: "0.1.9.112", updated: "0.1.9.122", target: "storyDayTrackerCard", aliases: ["day tracker", "storydate", "timeline", "yesterday", "tomorrow", "last night", "day 35"] }),
    F("rp-state-tracker", "RP State Tracker", "Chat Tools", "Track inventory, location, injuries, money and objectives separately from lasting story facts.", { setting: "enableRpStateTracker", added: "0.1.9.115", target: "rpStateTrackerCard", aliases: ["state tracker", "inventory tracker", "equipment", "worn clothing", "stats", "hp", "gold", "current location", "quest", "objective", "roleplay state"] }),
    F("chat-nudges", "Chat Nudges", "Chat Tools", "Optional reminders about chats you have not visited. QoL never sends a fake reply.", { settings: ["enableChatNudges", "chatNudgeDefaultHours", "chatNudgeBrowserNotifications"], statusMode: "primary", target: "chatNudgesCard", added: "0.1.9.66", aliases: ["reminder", "inactivity", "message reminder", "come back", "continue chat", "notification"] }),
    F("daily-message-limit", "Generation usage tracker", "Chat Tools", "Track generation usage and observed restrictions in chat. Show the counter at 90% of the locally observed rolling allowance or on restriction by default; detailed display is available at any time. Show a Support-based 24-hour reference only for suspected quota restrictions. Preserve recovery history and distinguish observed usage from server quota.", { setting: "dailyMessageLimitTrackerEnabled", target: "dailyMessageLimitSettingsCard", bundle: "chat", updated: "0.3.3", aliases: ["daily message limit", "generation quota", "quota tracker", "countdown", "time until you can send again", "time until u can send again", "rate limit", "reset timer", "SC-001-5201", "Track generation usage and observed restrictions in chat"] }),
    F("generation-profiles", "Generation profiles", "Chat Tools", "Use native generation presets where available; review and export saved legacy profiles or use the fallback editor.", { setting: "enableGenerationProfiles" }),
    F("generation-details", "Timestamps & generation details", "Chat Tools", "Show captured timestamps, requested model, returned engine, explicit actual model and generation settings independently. Expand Generation evidence when available; unknown fields remain unknown. Toolkit display compatibility is preserved.", { settings: ["showMessageTimestamps", "showGenerationModel", "showGenerationElapsed", "showGenerationSettings"], statusMode: "any", updated: "0.1.9.24" }),
    F("account-migration", "Account Migration Assistant", "Creation Tools", "Combine your own chatbot and Lorebook backup ZIPs into one package for another account. Import and save each creation yourself; ownership and chats do not transfer.", { setting: "enableAccountMigrationAssistant", target: "myCreationsBackupCard", bundle: "creator", added: "0.2.73", aliases: ["transfer bots", "move my chatbots", "new account", "export my bots", "migration zip", "transfer account"] }),
    F("model-quick-access", "Model Quick Access", "Chat Tools", "Add models to your quick shortcuts directly from the model picker, then arrange or remove them in Settings. Uses SpicyChat's own model selection.", { setting: "enableModelQuickAccess", bundle: "chat", target: "enableModelQuickAccess", added: "0.2.73", aliases: ["choose quick models", "one click model", "reorder quick models", "quick model shortcuts", "glam shortcut"] }),
    F("model-menu", "Model quick menu", "Chat Tools", "Favorite, order and optionally hide models in QoL's customized model menus. Compact mobile/WebView pickers stay native-safe so QoL cannot hide the whole model list during a re-render.", { setting: "customizeModelQuickMenu", updated: "0.2.1" }),
    F("auto-images", "Auto Image Generation", "Chat Tools", "Generate a native image after every new AI reply, choose an interval, request one image or start a finite image queue from the chat composer. Normal image allowances apply. Group chats require manual participant selection.", { settings: ["showAutoImageInlineButton", "autoImageEveryReply"], target: "showAutoImageInlineButton", aliases: ["auto img", "automatic conversation images", "auto image generation", "image queue", "generate picture every post", "picture after every reply", "automatic image button"], statusMode: "any", added: "0.2.51", updated: "0.3.21" }),
    F("chat-backgrounds", "Custom chat backgrounds", "Chat Tools", "Use local global and per-chat backgrounds, dimming, blur, image fitting and scene galleries without uploading images to SpicyChat.", { setting: "enableChatBackgrounds", added: "0.1.9.54", updated: "0.2.52", target:"chatBackgroundsCard" }),
    F("character-pictures", "Character Pictures", "Chat Tools", "Change how the character picture is shown locally in an individual conversation, without editing the bot profile.", { setting:"enableCustomCharacterPictures", added:"0.2.52", target:"customPicturesCard" }),
    F("persona-pictures", "Persona Pictures", "Chat Tools", "Choose a per-chat persona picture override without changing the saved persona.", { setting:"enableCustomPersonaPictures", added:"0.2.52", target:"customPicturesCard" }),
    F("picture-library", "Picture Library", "Chat Tools", "Save reusable local pictures, rename and organize them, and assign them to enabled picture roles. Starts off by default.", { setting:"enableCustomPictureLibrary", added:"0.2.52", target:"customPicturesCard" }),
    F("chat-width-controls", "Chat stream & input width", "Appearance & Interface", "Change the width of the message stream, bubbles and typing area separately on desktop.", { setting: "enableChatWidthControls", target: "chatWidthControlsCard", added: "0.2.57", aliases: ["wide chat", "composer width", "bubble width", "chat stream width", "page width"] }),
    F("chat-bubbles", "Chat bubble customization", "Chat Tools", "Advanced local bubble fonts, borders, decorations and optional colors; native Appearance colors take precedence by default. Chat content is unchanged.", { setting: "enableChatBubbleCustomization", updated: "0.2.22", aliases: ["chat colors", "message colors", "chat font", "font type", "chat appearance", "visual customization"] }),
    F("accessibility-text-size", "Accessibility & reading", "Appearance & Interface", "Customize fonts, spacing, contrast and control sizes in QoL Settings, alongside existing text-size options.", { builtIn: true, target: "accessibilityCard", added: "0.1.9.95", aliases: ["font size", "larger text", "eye strain", "line spacing", "readability"] }),
    F("rp-repair", "RP Format Repair", "Chat Tools", "Locally repair inconsistent speech/action Markdown into your preferred RP presentation without silently editing the saved reply.", { setting: "enableRpFormatRepair", updated: "0.1.8.92" }),
    F("context-window-warning", "RP context-full warning", "Chat Tools", "Show an independent context indicator and optional warnings using last captured prompt evidence. Saved Memories are separate. Exact recall and cutoff remain unknown.", { settings: ["enableContextWindowWarning", "contextWarningShowMeter"], target: "contextWarningShowMeter", statusMode: "any", updated: "0.3.22", added: "0.1.9.109", aliases: ["max tokens", "context tokens", "context full", "forgotten messages", "rp memory warning"] }),
    F("bulk-chat-research", "Bulk Chat & Memory Research Export", "Chat Tools", "Export every conversation for a chosen number of bots (50 by default) or all bots, with native Memories and original messages in verified ZIP parts.", { setting: "showBulkChatResearchExport", bundle: "chatList", added: "0.2.83", aliases: ["research export", "native memories export", "bulk export"] }),
    F("chat-export", "Chat Export", "Chat Tools", "Download a conversation as text, Markdown, HTML or JSON. Full exports can fetch older history without mounting it in chat, and optionally include a separate native Memory snapshot.", { settings: ["showChatExportButton", "showChatCopyButton", "showChatSummaryButton"], target: "showChatExportButton", statusMode: "any", updated: "0.3.27" }),
    F("auto-retry-failed-sends", "Auto retry failed sends", "Writing & Input", "Optionally retry a message when SpicyChat shows its native send-error banner. Uses backoff, waits for confirmation, and cancels if you edit the draft, leave the chat or the message succeeds.", { setting: "autoRetryFailedMessageSends", added: "0.2.18" }),
    F("auto-persona-assignment", "Automatic Persona assignment", "Chat Tools", "Automatically select and confirm a Persona using native character metadata and the new-chat picker or three-dot menu, including in loaded inactive desktop tabs. Review suggested rules from locally captured fictional Personas, recovered history and optional public Archive metadata. Existing chats are untouched.", { target: "enableAutoPersonaAssignment", bundle: "personas", added: "0.3.13", settings: ["enableAutoPersonaAssignment", "autoPersonaRules", "rememberLastPersonaPerBot"], statusMode: "any", aliases: ["auto persona switch", "new chat persona rules"] }),
    F("persona-full-backup", "Full Persona Backup", "Data & Backup", "Download current Persona names, highlights, avatars and observed Lorebook and Rulebook attachments. Missing or uncertain information is marked in the backup.", { setting:"personaFullBackupEnabled", bundle:"personas", added:"0.3.11", target:"personaFullBackupEnabled", physicalModules:["content/persona-full-backup.js","content/persona-reader.js"], requiredSharedHelpers:["persona-reader"], backgroundMessages:["DS_PERSONA_RENDERED_SNAPSHOT","DS_FETCH_PERSONA_IMAGE_DATA_URL"], nativeRequirements:["own Persona editor"], aliases:["backup all personas","export personas","persona zip"], limitations:["Unverified attachments are not guessed"] }),
    F("persona-organizer", "Persona Organizer", "Chat Tools", "Organize Personas with private display names, titles, notes, folders and favorites, and restore local copies when available.", { setting:"enablePersonaOrganizer", bundle:"personas", target:"enablePersonaOrganizer", physicalModules:["content/persona-organizer.js","content/persona-reader.js"], requiredSharedHelpers:["persona-reader"], optionalIntegrations:["personas"], aliases:["persona folders","sort personas","persona manager"] }),
    F("persona-manager", "Persona saving & Persona Manager", "Chat Tools", "Keep local persona copies and organize them with folders, favorites and notes.", { settings: ["savePersonasFromPages", "enablePersonaOrganizer", "showPersonaQuickSwitch"], statusMode: "any", updated: "0.2.1", aliases: ["persona library", "restore persona", "persona avatar", "persona backup", "refresh persona", "persona groups", "persona folders"] }),
    F("soundscapes", "Soundscapes / Ambience", "Chat Tools", "Play reusable background sounds while chatting, using local files or direct audio links.", { setting: "enableSoundscapes", added: "0.1.9.41", updated: "0.1.9.101" }),

    F("wiki-lorebook-import", "Wiki / Web Lorebook Importer", "Creation Tools", "Turn supported wiki pages or pasted text into Lorebook entries to review.", { setting: "enableWikiLorebookImporter", added: "0.1.9.94", updated: "0.1.9.96", aliases: ["fandom importer", "wiki importer", "web lorebook", "mediawiki import", "lorebook import", "category import"] }),
    F("lorebook-consistency", "Lorebook response consistency", "Chat Tools", "After a settled AI reply, compare newly introduced terms with locally backed-up Lorebook keywords, show matched entries, and optionally carry those creator-defined details into the next turn.", { setting: "enableLorebookConsistency", added: "0.1.9.101", aliases: ["post response lorebook", "self lookup", "lorebook continuity", "bot initiated lorebook"] }),
    F("lorebook-workflow", "Lorebook workflow & entry manager", "Creation Tools", "Manage Lorebook entry drafts, sorting, quick actions, reviewed loaded-entry keyword overlaps, colored entry folders and bulk copy/paste between owned Lorebooks.", { settings: ["lorebookDefaultEntriesTab", "lorebookRememberEntrySort", "lorebookProtectEntryDrafts", "lorebookEditShortcuts", "lorebookEntryManager", "lorebookEntryOrganizer"], statusMode: "any", added: "0.1.9.96", updated: "0.3.28", aliases: ["lorebook folders", "color code entries", "lorebook draft", "edit lorebook", "entry manager", "bulk lorebook", "entry sort", "tokens", "hidden keywords", "organize lorebook entries", "keyword overlap", "copy entries to another lorebook"] }),
    F("editor-snippets", "Bot editor snippets", "Creation Tools", "Add reusable {{char}}, {{user}}, CONTINUE, rule and custom snippet buttons to creator text fields.", { settings: ["botEditorShowCharButton", "botEditorShowUserButton", "botEditorShowContinueButton", "botEditorShowNoControlButton", "botEditorShowCustomSnippets"], statusMode: "any" }),
    F("editor-section-nav", "Chatbot editor quick navigation", "Creation Tools", "Jump to dynamically detected native editor sections on desktop or mobile without changing a draft.", { setting:"botEditorQuickNavigation", target:"botEditorQuickNavigation", aliases:["avatar","greeting","personality","scenario","example dialogue","lorebooks","editor section navigation"] }),
    F("persona-chat-history", "Persona-specific Chat History", "Chat Tools", "Find conversations by stable native Persona UUID or Mini ID, group by Persona or chatbot, include previously observed Personas and correct missing associations locally.", { setting:"enablePersonaChatHistory", target:"enablePersonaChatHistory", aliases:["chat history","chat index","persona conversations","unknown persona","persona history filter"] }),
    F("editor-save-actions", "Creator save workflow", "Creation Tools", "Add Save & Stay and Save & Chat helpers while keeping SpicyChat's normal save flow authoritative.", { setting: "botEditorSaveActions", added: "0.1.8.96" }),
    F("remember-image-prompt", "Remember chatbot image prompt", "Creation Tools", "Remember the image-generation prompt locally per chatbot edit page and restore it after a refresh or later edit visit when SpicyChat leaves the field blank.", { setting: "rememberBotImagePrompt", added: "0.1.9.109", aliases: ["image generator prompt", "avatar prompt", "character image prompt", "remember prompt"] }),
    F("editor-drafts", "Chatbot Editor Draft History", "Creation Tools", "Keep older chatbot-editor drafts and restore their text without publishing.", { setting: "enableBotEditorDraftHistory", added: "0.1.9.28" }),
    F("lorebook-helpers", "Lorebook creation helpers", "Creation Tools", "Optional Start New automation, bulk keyword paste, larger entry editor, entry text expansion, and complete expansion of collapsed public Lorebook tags or editor keyword lists using SpicyChat's current Lorebook indexes with an authenticated owned-Lorebook fallback.", { settings: ["lorebookAutoStartNew", "lorebookBulkKeywordPaste", "lorebookExpandEntryEditor", "lorebookExpandTags", "showLorebookEntryExpandButtons"], statusMode: "any", updated: "0.2.37" }),
    F("own-bot-backup", "Own chatbot backups", "Creation Tools", "Enable compact Save / Export / Version history controls on chatbot edit pages. Automatic backups keep rotating safety revisions and separate manual checkpoints, while meaningful Bot Version History records creator-content changes separately. Restores make a safety checkpoint, fill fields for review, and never save automatically.", { setting: "botBackupToolsEnabled", added: "0.1.9.89", updated: "0.2.1", target: "creatorBackupCard", aliases: ["bot backup", "character backup", "export bot json", "import bot json", "backup history", "manual backup", "restore tags"] }),
    F("bot-version-history", "Bot Version History", "Creation Tools", "Compare your own bot versions and restore selected text into the editor for review.", { setting: "botBackupToolsEnabled", added: "0.2.1", target: "creatorBackupManagerCard", aliases: ["bot history", "bot versions", "version history", "compare bot version", "character versions", "previous bot version"] }),
    F("lorebook-backup", "Lorebook backups", "Creation Tools", "Save local copies of Lorebooks, with separate manual and automatic backup switches.", { setting: "lorebookBackupToolsEnabled", added: "0.1.9.90", updated: "0.1.9.104", target: "creatorBackupCard", aliases: ["lore backup", "backup lorebook", "lorebook json", "lorebook history", "manual backup"] }),
    F("creator-backup-manager", "Creator backup manager", "Creation Tools", "Find and manage saved bot and Lorebook versions in one place.", { builtIn: true, added: "0.1.9.93", updated: "0.2.1", target: "creatorBackupManagerCard", aliases: ["backup manager", "bot revisions", "bot versions", "profile backups", "lorebook backups", "stale backup"] }),
    F("creator-workspace", "Creator Workspace", "Creation Tools", "Use the Control Center to see own-bot version/safety-revision counts, Lorebook backups, draft history and known bot ↔ Lorebook relationships. Chatbot history can be compared and selected writing fields queued back into the normal editor for review before saving.", { builtIn: true, added: "0.1.9.97", updated: "0.2.1", target: "creatorWorkspaceCard", aliases: ["restore individual fields", "compare bot backup", "bot lorebook relationship", "creator dashboard", "revision diff"] }),
    F("moderation-warnings", "Creator wording warnings", "Creation Tools", "Show unverified community wording reports and custom local terms in Lorebooks and chatbot editors. Not an official blacklist or a moderation diagnosis.", { setting: "creatorModerationWarnings", updated: "0.1.9.30" }),
    F("my-creations-filters", "My Creations filters", "Creation Tools", "Add creator-specific filtering, sorting and remembered views to My Creations chatbot cards.", { setting: "enableMyCreationsFilters", added: "0.1.8.95" }),
    F("my-creations-auto-load", "My Creations auto-load", "Creation Tools", "Automatically press SpicyChat's native Load More control for a configurable number of extra My Chatbots pages/batches, waiting for real card growth while SpicyChat loads.", { setting: "autoLoadMyCreations", added: "0.1.9.67", updated: "0.1.9.87", aliases: ["auto load creations", "load more my bots", "creator auto load"] }),
    F("my-creations-edit", "My Creations Edit buttons", "Creation Tools", "Add optional Edit links to My Chatbot and My Lorebook cards.", { settings: ["showMyChatbotEditButtons", "showMyLorebookEditButtons"], statusMode: "any", target: "myCreationsBackupCard", added: "0.2.39", aliases: ["edit my chatbots", "edit creations", "edit my lorebooks"] }),
    F("my-creations-backup", "My Creations bulk backup", "Creation Tools", "Download the newest live version of every owned chatbot or Lorebook from My Creations as one ZIP. The exporter loads remaining native listing batches first and fetches each current item from SpicyChat instead of local history.", { setting: "enableMyCreationsBulkBackup", added: "0.2.36", aliases: ["backup all chatbots", "backup all lorebooks", "bulk creations backup", "download all creations"] }),
    F("my-lorebook-edit-links", "My Lorebook Edit links", "Creation Tools", "Add a normal Edit link to owned Lorebook cards so browser-native click, Ctrl/Cmd+click, middle-click and context-menu behavior works without opening the three-dot menu first.", { setting: "showMyLorebookEditButtons", added: "0.2.36", aliases: ["lorebook edit button", "edit lorebook card", "ctrl click lorebook"] }),
    F("character-token-optimizer", "Character Token Optimizer", "Creation Tools", "Review native and estimated character tokens by field, local cleanup suggestions and public Archive recommendations. Apply individual changes only after review. No editor uploads or automatic saves.", { setting: "enableCharacterTokenOptimizer", added: "0.2.86", target: "characterTokenOptimizerCard", aliases: ["token optimization", "optimize tokens", "character definition tokens", "token savings"] }),
    F("creation-audit", "Creation Audit", "Creation Tools", "Check your own creations for missing fields, unusual definitions, tag problems and other things worth reviewing.", { setting: "enableCreationAudit", added: "0.1.8.76", updated: "0.1.9.111" }),

    F("creator-writing-assistant", "Creator Writing Assistant", "Creation Tools", "Review selected creator text or whole fields for spelling/grammar/phrasing, run whole-card consistency checks, and optionally use a browser-provided on-device language model for rewrites/translation with a review-before-apply diff.", { setting: "enableCreatorWritingAssistant", added: "0.1.9.102", target: "creatorWritingAssistantCard", aliases: ["spellcheck", "grammar", "phrasing", "browser ai", "multilingual creator"] }),
    F("profile-export", "Bot / profile export", "Creation Tools", "Export the fields actually exposed on a public SpicyChat bot profile as JSON, Markdown, or standalone HTML without guessing hidden definition fields.", { setting: "enableProfileExport", added: "0.1.9.102", target: "profileExportCard", aliases: ["markdown bot export", "html bot export", "profile archive"] }),
    F("chat-tags", "Bot tags in chats", "Chat Tools", "Restore bot tags in chat introductions, make tags clickable, add tags to filters, and optionally wrap group-chat speaker buttons or prioritize the last speaker.", { target: "showChatTags", settings: ["showChatTags", "showChatTagLinks", "showChatTagAddButtons", "wrapGroupChatPicker", "groupLastSpeakerFirst"], statusMode: "any", aliases: ["bot tags", "chat introduction", "tags at start of chat", "greeting tags"] }),

    F("creator-tools-integration", "Creator Tools integration", "Creator Tools", "Prepare and compare local creation packages, convert native Lorebook and Rulebook JSON, and validate managed job previews. Configure optional Inspector diagnostics and a separately authorized managed SCT connection. Personal synchronization and automated publication remain disabled.", { setting: "creatorToolsIntegrationEnabled", added: "0.3.01", updated: "0.3.4", aliases: ["SCT Inspector", "Inspector connection", "operation diagnostics", "Inspector extension ID", "committed delivery"] }),
    F("sidebar-redesign", "Redesigned navigation", "Interface Cleanup", "Customize navigation order, Discover grouping, Personas placement, Create chooser and creation shortcuts while preserving native cleanup settings.", {setting:"redesignedSidebarEnabled", target:"ds-redesigned-sidebar-settings", added:"0.3.01", updated:"0.3.2", aliases:["custom sidebar","menu order","creator analytics","my chats","create persona","discover","navigation"]}),
    F("sidebar-cleanup", "Sidebar cleanup & QoL launcher", "Interface Cleanup", "Hide SpicyChat sidebar items you do not use, or optionally confirm native sign-out clicks.", { settings: ["confirmSidebarSignOut", "showQolSidebarButton", "hideSidebarLogo", "hideSidebarHome", "hideSidebarChats", "hideSidebarPersonas", "restorePersonasSidebarPosition", "hideSidebarLeaderboard", "hideSidebarSubscribe"], statusMode: "any", updated: "0.2.39" }),
    F("topbar-cleanup", "Top bar cleanup", "Interface Cleanup", "Hide language, notification or theme controls and customize the text shown beside your avatar.", { settings: ["hideTopBarLanguage", "hideTopBarNotifications", "hideTopBarTheme"], statusMode: "any" }),
    F("composer-cleanup", "Composer cleanup", "Interface Cleanup", "Hide individual composer buttons or upsells you do not want.", { settings: ["hideChatPlusButton", "hideChatAdvancedMenu", "hideChatImageButton", "hideChatImageMenuAction", "hideChatVoiceButton", "replaceChatImageWithOocButton"], statusMode: "any" }),
    F("chat-keyboard-shortcuts", "Chat keyboard shortcuts", "Chat Tools", "Choose keys to browse reply alternatives, continue, regenerate and use chat controls. Disabled while editing or typing.", { setting: "enableChatKeyboardShortcuts", bundle: "chat", target: "chatKeyboardShortcutsCard", added: "0.3.23", aliases: ["hotkeys", "arrow keys", "keyboard controls", "shortcuts"] }),
    F("enter-key-behavior", "Enter / Return behavior", "Chat Tools", "Choose whether Enter follows SpicyChat, sends with Shift+Enter for a new line, or always inserts a new line while the native Send button submits. Handles mobile beforeinput/IME events too.", { builtIn: true, target: "chatEnterKeyBehavior", added: "0.2.29", aliases: ["mobile enter", "return key", "new line", "newline", "shift enter", "send key"] }),
    F("archive-website-link", "Archive website link", "Card & Listing Tools", "Open a bot on the independent SpicyChat Archive from a bot card or bot profile. Uses only the visible bot ID and never sends a background request.", { settings: ["showArchiveWebsiteLinks"], statusMode: "any", updated: "0.2.76" }),
    F("premium-cleanup", "Premium & promo cleanup", "Interface Cleanup", "Hide selected premium/subscription UI, floating upsells, promo banners and locked-model upgrade prompts while leaving the actual /subscribe plans, current-subscription notice and plan badges untouched.", { settings: ["hidePremium", "hideFloatingPremiumPopups", "hideAdvertBanners", "hideModelUpgradeButtons"], statusMode: "any", updated: "0.2.31" }),
    F("notification-cleanup", "Notification cleanup", "Interface Cleanup", "Hide SpicyChat notification UI/browser-tab badges, hide AnnounceKit feature-release popups separately, or clear product-update notifications in background tabs.", { settings: ["hideNotifications", "hideFeatureReleasePopups", "hideTabNotificationBadge", "autoReadNotifications"], statusMode: "any", updated: "0.2.29" }),
    F("mini-panel", "Mini Panel", "Interface Cleanup", "Keep a small movable toolbox with your chosen QoL shortcuts.", { setting: "showQuickPanel", updated: "0.2.17" }),
    F("auto-afk", "Inactive tab cleanup (Auto-AFK)", "Interface Cleanup", "Unload or close inactive SpicyChat tabs after a time you choose.", { setting: "autoAfkEnabled" }),
    F("duplicate-tabs", "Duplicate SpicyChat Tab Guard", "Interface Cleanup", "Prevent accidentally keeping multiple copies of the same SpicyChat page open.", { setting: "duplicateTabGuardEnabled" }),
    F("tab-session-library", "Tab Session Library", "Interface Cleanup", "Manually analyze large SpicyChat tab piles, save reviewable snapshots, group bots into topics and restore selected tabs safely.", { builtIn: true, target: "tabCleanupDiagnosticCard" }),

    F("backup", "Backup / import", "Data & Backup", "Export and import selected QoL settings and saved data, with a preview before changes.", { builtIn: true, target: "backupRestoreCard", updated: "0.2.14", aliases: ["mobile backup", "download backup", "upload backup", "restore backup", "schema", "migration", "safety copy"] }),
    F("storage", "Storage usage & recovery", "Data & Backup", "Inspect local QoL storage and keep one lightweight recovery snapshot that can be loaded through the normal import preview before destructive local-data maintenance.", { builtIn: true, target: "storageCard", updated: "0.1.9.700", aliases: ["recovery snapshot", "restore local data"] }),
    F("cleanup", "Local data cleanup", "Data & Backup", "Check for supported duplicate/orphaned records without changing anything first, then normalize saved lists, bookmarks, Smart Filter pins, Persona organization and related metadata with an automatic recovery snapshot.", { builtIn: true, target: "cleanLocalData", updated: "0.1.9.700" }),
    F("settings-health", "Settings check", "Data & Backup", "Check actionable setup problems, invalid values, interrupted bulk actions, broken local records and unusually large storage without filling the page with harmless disabled-feature notices.", { builtIn: true, target: "settingsHealthCard", added: "0.1.9.53", updated: "0.1.9.91" }),

    F("compact-mobile", "Mobile / compact controls", "Mobile / Android", "Use a compact chat top-bar QoL menu and mobile-focused controls in supported Android/WebView/browser environments.", { setting: "androidTopBarMenu", added: "0.1.8.84", platform: "Android / compact" }),
    F("performance", "Performance controls", "Advanced", "Reduce optional QoL work in large or slow chats. Choose a pace for a particular chatbot or conversation without changing the global setting, or optionally use system fonts for page text. Font presentation does not block downloads. The floating Show older / Show all bar has a separate visibility toggle.", { settings: ["chatPerformanceMode", "showChatWindowControls", "runtimePerformanceMode", "resourceSavingSystemFonts", "performanceConversationProfiles", "desktopAppPerformanceGuard", "pauseQolInHiddenTabs", "adaptiveTabLifecycle", "adaptiveTabLifecyclePace", "autoPerformanceLargeChats", "largeChatPerformanceThreshold", "deferQolWhileTyping", "reduceQolAnimations", "reduceOptionsAnimations", "deepSleepDisabledFeatures", "performanceDiagnostics"], aliases: ["older messages folded", "fold old", "show older", "show all", "long chat overlay", "floating chat bar", "resource saving", "system fonts", "conversation performance profile", "chat performance override"], statusMode: "any", updated: "0.3.16" }),
    F("character-profiles", "Per-character QoL profiles", "Advanced", "Override selected RP formatting and Auto voice behavior for individual characters while inheriting other global settings.", { setting: "enableCharacterQolProfiles", added: "0.1.8.88" }),

    F("planned-translations", "Community interface translations", "Planned", "Move UI strings into a maintainable localization workflow with reviewable community translation files.", { planned: true }),
    F("creator-qa-status", "Creator QA status shortcuts", "Creation Tools", "Optionally add local Needs work / Testing / Finished workflow statuses directly to Creation Audit cards, reusing Bot Organizer data without changing the public bot.", { settings: ["enableCreationAudit", "creationAuditQuickStatus"], statusMode: "all", added: "0.1.9.102" }),
    F("recommendation-preferences", "Recommendation preferences", "Card & Listing Tools", "Extend recommendation helpers with Later/Not Interested exclusion, preferred/avoided tags, favorite-creator boosts and optional reason badges while keeping SpicyChat as the recommendation source.", { setting: "enableRecommendationHelpers", updated: "0.1.9.102" }),
    F("native-rating-helpers", "Native rating helpers", "Chat Tools", "Add optional compact Dislike / Like / Double-like shortcuts that drive SpicyChat's visible Rate Chatbot dialog and native Done button rather than a hidden rating API.", { setting: "enableNativeRatingHelpers", added: "0.1.9.102" }),
    F("planned-recovery", "Further unsend / recovery helpers", "Planned", "Improve failed-message recovery where SpicyChat exposes a safe native workflow.", { planned: true }),
    F("planned-bot-recovery-assistant", "Bot Recovery Assistant", "Planned", "Build a reviewable remake draft for deleted bots from exact saved profile data plus surviving chat history, clearly separating recovered fields from AI-reconstructed Personality/Scenario and never publishing automatically.", { planned: true }),
    F("saved-lists-overlay", "Saved Lists organizer", "Saved Lists & Bot Discovery", "Open an on-site QoL organizer for local Favorite history and Later with search, sorting, folders/notes visibility and quick Later changes. Later remains QoL-local.", { setting: "enableSavedListsOverlay", added: "0.1.9.102" }),

    F("personal-usage", "Personal usage & context", "Data & Backup", "Optional read-only summary of existing local QoL records such as Opened, Favorites, Later, blocked/not-interested, organization and backups. It does not begin collecting chat text or new activity history.", { setting: "enablePersonalUsageSummary", added: "0.1.9.102", target: "personalUsageCard" }),
    F("account-sync", "Account & Sync", "Data & Backup", "Link QoL settings across devices through the sync service, with per-device upload/download/manual modes, configurable checks for remote changes, change-triggered upload timing on supported devices, read-only cloud usage checks, category selection, device management and local-only credentials. Normal backups stay separate and unsupported device settings remain preserved instead of being overwritten.", { builtIn: true, target: "accountSyncCard", added: "0.2.25", updated: "0.2.84", aliases: ["qol sync", "cloud sync", "link device", "sync settings", "sync interval", "12 hour sync", "syncqol"] }),
    F("planned-android-tabs", "Multiple Android chat tabs", "Planned", "Keep several SpicyChat conversations available inside the Android wrapper without relying on normal browser tabs.", { planned: true, platform: "Android" }),

    F("tag-aliases", "Local tag aliases / emoji handling", "Saved Lists & Bot Discovery", "Define personal alias → exact SpicyChat tag mappings with optional emoji. Aliases can help local recommendation preferences and display helpers without changing SpicyChat's real tags.", { setting: "enableTagAliases", added: "0.1.9.102", target: "tagAliasesCard" }),
    F("planned-lite", "Custom SpicyChat QoL builds", "Setup & Compatibility", "Experimental custom packages let you choose available tools. Full QoL remains the canonical runtime; not every combination has been tested in a browser.", { experimental:true, catalogueUrl: "https://spicychatqol.drache.uk/lite/", catalogueLabel: "Open custom builder", platform:"Chrome / Brave Custom packages" })
  ];
  // Separate metadata for physical legacy modules: not advertised as active features.
  window.SpicyChatQoLModuleMetadata = Object.freeze({
    "lorebook-search-filter": { physicalModules:["content/lorebook-search-filter.js"], legacyCleanup:true, description:"Removes obsolete local Lorebook filter controls; native Narrow by Features replaces the old filter." },
    "mobile-bot-organizer": { physicalModules:["content/mobile-bot-organizer.js"], requiredFeatures:["bot-organizer"], description:"Compact launcher for the existing Bot Organizer." }
  });
})();

/* BEGIN SPICYCHAT QOL OPTIONS ENHANCEMENTS */
// Options enhancement layer.
// This code is merged into feature-registry.js by the local test patch.
(() => {
  "use strict";
  if (globalThis.__dsQolOptionsEnhancements) return;
  globalThis.__dsQolOptionsEnhancements = true;

  const PAGE = 10;
  const DISCOVERY_KEY = "botDiscoveryIndexV1";
  let discoveries = { meta: {} };
  let temporaryRetryActive = false;

  const later = (fn, ms = 0) => setTimeout(() => {
    try { fn(); } catch (error) { console.warn("[SpicyChat QoL options]", error); }
  }, ms);
  const clean = value => String(value || "")
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, "")
    .replace(/\s+/g, " ").trim();
  const genericNames = new Set([
    "unknown", "unknown bot", "unknown character", "chatbot", "character", "bot",
    "for you", "recommended for you", "chatbot under review", "character under review",
    "under review", "view chatbot", "open chatbot", "private chatbot", "deleted chatbot",
    "not available", "unavailable", "404", "404 not found", "not found", "page not found",
    "error", "error loading chatbot", "failed to load chatbot"
  ]);

  function looksLikeGenericBotName(value, id = "") {
    const text = clean(value);
    const lower = text.toLowerCase();
    if (!text || lower === String(id || "").toLowerCase() || genericNames.has(lower)) return true;
    if (/^(?:404(?:\s+not\s+found)?|not\s+found|page\s+not\s+found)(?:\b|[.!…])/i.test(text)) return true;
    if (/^(?:for\s+you|recommended\s+for\s+you|chatbot\s+under\s+review|character\s+under\s+review)(?:\b|[.!…])/i.test(text)) return true;
    return false;
  }

  function cleanBotName(value, id = "") {
    let text = clean(value);
    if (looksLikeGenericBotName(text, id)) return "";
    const keepSeparator = token => /^(?:\||\/|[-–—]|[x×])$/i.test(token);
    const ornamentOnly = token => /^(?:୨୧|[⏝⟡⁀➴ೃ࿔̊☾✦★☆♡♥ღ༄࿐])+$/u.test(token);
    text = text.split(/\s+/).filter(token => {
      if (ornamentOnly(token)) return false;
      if (/[\p{L}\p{N}]/u.test(token)) return true;
      return keepSeparator(token);
    }).join(" ")
      .replace(/^(?:\||\/|[-–—]|[x×])\s+/i, "")
      .replace(/\s+(?:\||\/|[-–—]|[x×])$/i, "")
      .replace(/(?:\s+\|){2,}/g, " |")
      .replace(/\s+/g, " ").trim();
    return looksLikeGenericBotName(text, id) ? "" : text.slice(0, 180);
  }

  function storageGet(keys) {
    return new Promise(resolve => {
      try { chrome.storage.local.get(keys, value => resolve(chrome.runtime.lastError ? {} : (value || {}))); }
      catch { resolve({}); }
    });
  }

  function addStyles() {
    if (document.getElementById("ds-options-enhancements-style")) return;
    const style = document.createElement("style");
    style.id = "ds-options-enhancements-style";
    style.textContent = `
      .account-sync-category-details { margin: 12px 0; }
      .account-sync-category-details > summary { cursor: pointer; font-weight: 600; }
      .account-sync-category-grid { display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px 14px;margin:10px 0; }
      .account-sync-category-grid .row { margin:0; }
      .ds-sync-transfer,.ds-backup-pager { margin-top:10px; }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  // Every manager that previously started at 20 now visually starts at 10.
  // The original renderers can continue creating 20/40/etc rows; this layer
  // only limits what is shown, so we do not have to fork their large code.
  function capList(host) {
    if (!host) return;
    const limit = Math.max(PAGE, Number(host.dataset.dsOptionsVisible || PAGE));
    const rows = host.children;
    for (let index = 0; index < rows.length; index++) {
      const shouldHide = index >= limit;
      if (rows[index].hidden !== shouldHide) rows[index].hidden = shouldHide;
    }
  }

  function makeCoalescedListRefresh(callback) {
    let pending = false;
    return () => {
      if (pending) return;
      pending = true;
      const run = () => {
        pending = false;
        try { callback(); } catch (error) { console.warn("[QoL options paging]", error); }
      };
      if (typeof requestAnimationFrame === "function") requestAnimationFrame(run);
      else setTimeout(run, 16);
    };
  }

  function installListPaging() {
    for (const host of document.querySelectorAll(".bot-manager-list")) {
      if (host.dataset.dsOptionsPaging === "1") continue;
      host.dataset.dsOptionsPaging = "1";
      host.dataset.dsOptionsVisible = String(PAGE);
      capList(host);
      const scheduleCap = makeCoalescedListRefresh(() => capList(host));
      new MutationObserver(scheduleCap).observe(host, { childList: true });

      const pager = host.nextElementSibling?.classList?.contains("bot-manager-pager")
        ? host.nextElementSibling
        : host.parentElement?.querySelector?.(".bot-manager-pager");
      if (!pager) continue;
      for (const button of pager.querySelectorAll("button")) {
        const original = clean(button.textContent);
        if (original === "Show 20 more") {
          button.textContent = "Show 10 more";
          button.addEventListener("click", () => {
            host.dataset.dsOptionsVisible = String(Number(host.dataset.dsOptionsVisible || PAGE) + PAGE);
            later(() => capList(host), 0);
          }, true);
        } else if (original === "Show first 20") {
          button.textContent = "Show first 10";
          button.addEventListener("click", () => {
            host.dataset.dsOptionsVisible = String(PAGE);
            later(() => capList(host), 0);
          }, true);
        }
      }
    }
  }

  function installBackupPaging() {
    const host = document.getElementById("creatorBackupManager");
    if (!host || host.dataset.dsOptionsPaging === "1") return;
    host.dataset.dsOptionsPaging = "1";
    host.dataset.dsOptionsVisible = String(PAGE);
    const pager = document.createElement("div");
    pager.className = "button-row ds-backup-pager";
    pager.innerHTML = '<button type="button" data-action="more">Show 10 more</button><button type="button" data-action="first">Show first 10</button><button type="button" data-action="all">Show all</button>';
    host.insertAdjacentElement("afterend", pager);
    const refresh = () => {
      capList(host);
      const total = host.children.length;
      const visible = Number(host.dataset.dsOptionsVisible || PAGE);
      const more = pager.querySelector('[data-action="more"]');
      const first = pager.querySelector('[data-action="first"]');
      if (more) more.hidden = visible >= total;
      if (first) first.hidden = visible <= PAGE;
      pager.hidden = total <= PAGE;
    };
    const scheduleRefresh = makeCoalescedListRefresh(refresh);
    new MutationObserver(scheduleRefresh).observe(host, { childList: true });
    pager.addEventListener("click", event => {
      const action = event.target?.closest?.("button")?.dataset?.action;
      if (!action) return;
      if (action === "more") host.dataset.dsOptionsVisible = String(Number(host.dataset.dsOptionsVisible || PAGE) + PAGE);
      else if (action === "first") host.dataset.dsOptionsVisible = String(PAGE);
      else if (action === "all") host.dataset.dsOptionsVisible = String(Math.max(PAGE, host.children.length));
      refresh();
    });
    for (const id of ["creatorBackupSearch", "creatorBackupType"]) {
      document.getElementById(id)?.addEventListener(id.endsWith("Search") ? "input" : "change", () => {
        host.dataset.dsOptionsVisible = String(PAGE);
        later(refresh);
      });
    }
    refresh();
  }

  function injectLessLikeOnBlock() {
    if (document.getElementById("quickLessLikeOnBlock")) return;
    const dislike = document.getElementById("quickDislikeOnBlock");
    const row = dislike?.closest?.("label.row");
    if (!row) return;
    const label = document.createElement("label");
    label.className = "row";
    label.innerHTML = '<input id="quickLessLikeOnBlock" type="checkbox"><span>Also use Less Like This after I block it (desktop browsers only)</span>';
    row.insertAdjacentElement("beforebegin", label);
    storageGet(["settings"]).then(data => {
      const input = document.getElementById("quickLessLikeOnBlock");
      if (input) input.checked = data.settings?.quickLessLikeOnBlock === true;
    });
    label.querySelector("input")?.addEventListener("change", event => {
      try { queueSettingsAutosaveValue("quickLessLikeOnBlock", !!event.target.checked, { delay: 0 }); } catch {}
    });
  }

  function patchSettingsReaders() {
    try { DEFAULT_SETTINGS.quickLessLikeOnBlock = false; } catch {}
    const readAll = readSettingsFromPage;
    readSettingsFromPage = function enhancedReadSettings() {
      return { ...readAll(), quickLessLikeOnBlock: !!document.getElementById("quickLessLikeOnBlock")?.checked };
    };
    const readOne = readSingleSettingFromPage;
    readSingleSettingFromPage = function enhancedReadOne(key) {
      if (String(key) === "quickLessLikeOnBlock") return !!document.getElementById("quickLessLikeOnBlock")?.checked;
      return readOne(key);
    };
  }

  function explainBlockedTags() {
    const blocked = document.getElementById("blockedTags");
    if (!blocked || document.querySelector(".ds-blocked-tags-help")) return;
    const hint = document.createElement("p");
    hint.className = "hint ds-blocked-tags-help";
    hint.innerHTML = '<strong>Blocked tags</strong> is the permanent QoL-side hide rule. <strong>Exclude tags</strong> is only the saved SpicyChat tag-filter template and applies when you use that filter.';
    blocked.closest("label")?.insertAdjacentElement("afterend", hint);
  }

  async function loadDiscoveries() {
    const data = await storageGet([DISCOVERY_KEY]);
    const raw = data[DISCOVERY_KEY];
    discoveries = raw && typeof raw === "object" ? (raw.meta ? raw : { meta: raw }) : { meta: {} };
  }

  function safeStateMeta(store, id) {
    try { return store?.meta?.[id] && typeof store.meta[id] === "object" ? store.meta[id] : null; }
    catch { return null; }
  }

  // These stores can be tens of MB on a large account. Do not call the full
  // normalizeBotArchive()/normalizeBotAvailability() helpers once per bot while
  // rendering Bot Status Center; doing that turns one render into O(n²) work.
  function currentBotNameSources() {
    const objectMap = value => value && typeof value === "object" ? value : {};
    return {
      archive: objectMap(botArchiveState?.meta),
      availability: objectMap(botAvailabilityState?.meta),
      opened: objectMap(openedChatMetaState),
      favorite: objectMap(favoriteBotState?.meta),
      later: objectMap(laterBotState?.meta),
      organizer: objectMap(botOrganizationState?.meta),
      blocked: objectMap(blockedState?.meta),
      notInterested: objectMap(notInterestedState?.meta),
      discovered: objectMap(discoveries?.meta)
    };
  }

  function bestKnownBotName(idValue, row = {}, sources = null) {
    const id = clean(idValue || row?.id).toLowerCase();
    if (!id) return "";
    const maps = sources || currentBotNameSources();
    const archive = maps.archive?.[id] || null;
    const availability = maps.availability?.[id] || null;

    const candidates = [
      row?.snapshot?.name,
      row?.baseline?.name,
      row?.name,
      availability?.snapshot?.name,
      availability?.baseline?.name,
      availability?.name,
      archive?.fields?.name,
      archive?.name,
      maps.opened?.[id]?.name,
      maps.favorite?.[id]?.name,
      maps.later?.[id]?.name,
      maps.organizer?.[id]?.name,
      maps.blocked?.[id]?.name,
      maps.notInterested?.[id]?.name,
      maps.discovered?.[id]?.name
    ];
    for (const candidate of candidates) {
      const name = cleanBotName(candidate, id);
      if (name) return name;
    }
    return "";
  }

  function isExactEmptyCharacterResult(raw) {
    if (!raw || typeof raw !== "object") return false;
    const status = String(raw.status || "").trim().toLowerCase();
    const evidence = String(raw.unavailableEvidenceType || raw.unavailableEvidence || "").trim().toLowerCase();
    const reason = clean(raw.reason || raw.message || raw.detail || raw.description || "").toLowerCase();
    const httpStatus = Number(raw.httpStatus || raw.statusCode || 0);
    if (raw.emptyObject === true || status === "api-empty" || evidence === "api-empty-200") return true;
    if (httpStatus !== 200) return false;
    return /empty(?:\s+character)?\s+object|character api[^.]{0,80}empty|empty[^.]{0,80}character/.test(reason);
  }

  function isTemporaryAvailability(raw) {
    const status = String(raw?.status || "").toLowerCase();
    const candidate = Number(raw?.unavailableEvidenceCount || 0) > 0 && status !== "unavailable";
    return status === "unknown" || status === "temporary" || status === "api-empty" || candidate;
  }

  function temporaryAvailabilityEntries() {
    const meta = botAvailabilityState?.meta && typeof botAvailabilityState.meta === "object"
      ? botAvailabilityState.meta
      : {};
    const out = [];
    for (const [id, raw] of Object.entries(meta)) {
      if (isTemporaryAvailability(raw)) out.push([id, raw]);
    }
    return out;
  }

  function temporaryAvailabilityCount() {
    const meta = botAvailabilityState?.meta && typeof botAvailabilityState.meta === "object"
      ? botAvailabilityState.meta
      : {};
    let count = 0;
    for (const raw of Object.values(meta)) if (isTemporaryAvailability(raw)) count++;
    return count;
  }

  function updateTemporaryRetryButton() {
    const button = document.getElementById("retryTemporaryBotAvailability");
    if (!button) return;
    const count = temporaryAvailabilityCount();
    button.disabled = !!botAvailabilityScanRunning || count === 0;
    button.textContent = count ? `Retry temporary / unknown (${count})` : "No temporary / unknown";
  }

  async function retryTemporaryAvailability() {
    if (botAvailabilityScanRunning) return;
    const ids = new Set(temporaryAvailabilityEntries().map(([id]) => String(id || "").toLowerCase()).filter(Boolean));
    if (!ids.size) { updateTemporaryRetryButton(); return; }

    const currentCollect = collectTrackedAvailabilityBots;
    collectTrackedAvailabilityBots = function temporaryOnlyAvailability(scopeValue = "all") {
      // Retry explicit candidates even when normal scans exclude blocked/recovery bots.
      // Never fall back to a broad scan if none of the requested IDs remain.
      const byId = new Map();
      for (const source of ["all", "blocked", "recovery", "archive", "recent", "opened", "favorite", "later", "organizer"]) {
        for (const entry of currentCollect(source)) {
          const id = String(entry?.id || "").toLowerCase();
          if (ids.has(id) && !byId.has(id)) byId.set(id, entry);
        }
      }
      for (const id of ids) {
        if (!byId.has(id) && botAvailabilityState?.meta?.[id]) byId.set(id, { ...botAvailabilityState.meta[id], id });
      }
      return [...byId.values()];
    };
    temporaryRetryActive = true;
    try {
      await runBotAvailabilityScan({ mode: "all" });
      // runBotAvailabilityScan queues a deferred archive/recovery refresh after
      // its light result paint. Keep the temporary-only guard active long enough
      // for that queued finalizer to see the guard and skip the huge 80+ MB
      // Saved Bots rebuild that previously froze the Options document.
      await new Promise(resolve => setTimeout(resolve, 900));
    } finally {
      collectTrackedAvailabilityBots = currentCollect;
      temporaryRetryActive = false;
      // The scan already updated the in-memory state and status text. Paint only
      // Bot Status itself here; do not force archive/recovery/storage managers to
      // rebuild a second time.
      try { renderBotAvailability({ skipRecoveryRerender: true }); } catch {}
      try { await repairConfirmedUnavailableRecovery({ renderDeleted: true }); } catch {}
      updateTemporaryRetryButton();
    }
  }

  function injectTemporaryRetryButton() {
    if (document.getElementById("retryTemporaryBotAvailability")) { updateTemporaryRetryButton(); return; }
    const anchor = document.getElementById("scanStaleBotAvailability") || document.getElementById("scanUncheckedBotAvailability") || document.getElementById("scanBotAvailability");
    const row = anchor?.parentElement;
    if (!row) return;
    const button = document.createElement("button");
    button.id = "retryTemporaryBotAvailability";
    button.type = "button";
    button.textContent = "Retry temporary / unknown";
    button.addEventListener("click", () => retryTemporaryAvailability().catch(error => {
      console.warn("[SpicyChat QoL options] temporary Bot Status retry failed", error);
      updateTemporaryRetryButton();
    }));
    const stop = document.getElementById("stopBotAvailabilityScan");
    row.insertBefore(button, anchor || stop || null);
    updateTemporaryRetryButton();
  }


  let recoveryRepairTimer = 0;
  let recoveryRepairRunning = false;
  let recoveryRepairAgain = false;

  function archiveFieldsForBot(idValue) {
    const id = clean(idValue).toLowerCase();
    const record = botArchiveState?.meta?.[id];
    if (!record || typeof record !== "object") return {};
    return record.fields && typeof record.fields === "object" ? record.fields : record;
  }

  function bestKnownMetadataForBot(idValue, availabilityRow = {}) {
    const id = clean(idValue || availabilityRow?.id).toLowerCase();
    const archive = archiveFieldsForBot(id);
    const discovered = discoveries?.meta?.[id] && typeof discoveries.meta[id] === "object" ? discoveries.meta[id] : {};
    const opened = openedChatMetaState?.[id] && typeof openedChatMetaState[id] === "object" ? openedChatMetaState[id] : {};
    const cleanFirst = (...values) => {
      for (const value of values) {
        const text = clean(value);
        if (text) return text;
      }
      return "";
    };
    return {
      name: bestKnownBotName(id, availabilityRow, currentBotNameSources()),
      creator: cleanFirst(opened.creator, archive.creator, availabilityRow.creator, discovered.creator),
      image: cleanFirst(opened.image, archive.image, availabilityRow.image, discovered.image),
      description: cleanFirst(opened.description, archive.description, archive.title, availabilityRow.description, discovered.description),
      profileUrl: `https://spicychat.ai/chatbot/${id}`,
      chatUrl: cleanFirst(opened.chatUrl, availabilityRow.chatUrl) || `https://spicychat.ai/chat/${id}`
    };
  }

  function repairOpenedMetadataForBot(idValue, availabilityRow = {}) {
    const id = clean(idValue).toLowerCase();
    if (!id || !openedChatMetaState || typeof openedChatMetaState !== "object") return false;
    const current = openedChatMetaState[id];
    if (!current || typeof current !== "object") return false;

    const best = bestKnownMetadataForBot(id, availabilityRow);
    const next = { ...current };
    let changed = false;

    if (looksLikeGenericBotName(next.name, id) && best.name) {
      next.name = best.name;
      changed = true;
    }
    for (const field of ["creator", "image", "description"]) {
      if (!clean(next[field]) && clean(best[field])) {
        next[field] = best[field];
        changed = true;
      }
    }
    if (!clean(next.profileUrl) && best.profileUrl) {
      next.profileUrl = best.profileUrl;
      changed = true;
    }
    if (!clean(next.chatUrl) && best.chatUrl) {
      next.chatUrl = best.chatUrl;
      changed = true;
    }

    if (changed) openedChatMetaState[id] = next;
    return changed;
  }

  async function repairConfirmedUnavailableRecovery({ renderDeleted = true } = {}) {
    if (recoveryRepairRunning) {
      recoveryRepairAgain = true;
      return;
    }
    recoveryRepairRunning = true;
    try {
      const availabilityMeta = botAvailabilityState?.meta && typeof botAvailabilityState.meta === "object"
        ? botAvailabilityState.meta
        : {};
      botUnavailableRecoveryState = normalizeBotUnavailableRecovery(botUnavailableRecoveryState);

      let recoveryChanged = false;
      let openedChanged = false;
      const captureContext = typeof buildUnavailableRecoveryCaptureContext === "function"
        ? buildUnavailableRecoveryCaptureContext()
        : null;

      for (const [id, entry] of Object.entries(availabilityMeta)) {
        const status = String(entry?.status || "").toLowerCase();
        if (status !== "unavailable" && entry?.confirmedUnavailable !== true) continue;

        if (!botUnavailableRecoveryState?.meta?.[id] && typeof captureUnavailableRecoveryEntry === "function") {
          const captured = captureUnavailableRecoveryEntry(id, entry, captureContext);
          if (captured || botUnavailableRecoveryState?.meta?.[id]) recoveryChanged = true;
        }

        if (repairOpenedMetadataForBot(id, entry)) openedChanged = true;
      }

      if (recoveryChanged || openedChanged) {
        const payload = {};
        if (recoveryChanged) payload[BOT_UNAVAILABLE_RECOVERY_KEY] = botUnavailableRecoveryState;
        if (openedChanged) payload[OPENED_META_KEY] = openedChatMetaState;
        if (Object.keys(payload).length) {
          try { await storageSet(payload); }
          catch (error) { console.warn("[SpicyChat QoL options] could not persist recovery repair", error); }
        }
      }

      if (renderDeleted && !temporaryRetryActive && typeof renderDeletedSavedBots === "function") {
        try { renderDeletedSavedBots(); } catch {}
      }
    } finally {
      recoveryRepairRunning = false;
      if (recoveryRepairAgain) {
        recoveryRepairAgain = false;
        later(() => repairConfirmedUnavailableRecovery({ renderDeleted }).catch(() => {}), 120);
      }
    }
  }

  function scheduleConfirmedUnavailableRecovery({ renderDeleted = true, delay = 180 } = {}) {
    clearTimeout(recoveryRepairTimer);
    recoveryRepairTimer = setTimeout(() => {
      recoveryRepairTimer = 0;
      repairConfirmedUnavailableRecovery({ renderDeleted }).catch(error => {
        console.warn("[SpicyChat QoL options] unavailable recovery repair failed", error);
      });
    }, Math.max(0, delay));
  }

  function patchBotStatusCenter() {
    const scope = document.getElementById("botAvailabilityScope");
    if (scope && !scope.querySelector('option[value="discovered"]')) {
      const option = document.createElement("option");
      option.value = "discovered";
      option.textContent = "Browsed / discovered bots only";
      scope.appendChild(option);
    }

    const sourceLabel = availabilitySourceLabel;
    availabilitySourceLabel = source => source === "discovered" ? "Browsed / discovered" : sourceLabel(source);

    const collect = collectTrackedAvailabilityBots;
    collectTrackedAvailabilityBots = function enhancedCollectTracked(scopeValue = "all") {
      const rows = collect(scopeValue);
      const nameSources = currentBotNameSources();
      const byId = new Map((rows || []).map(row => [String(row.id || "").toLowerCase(), { ...row }]));
      if (scopeValue === "all" || scopeValue === "discovered") {
        for (const [rawId, raw] of Object.entries(discoveries.meta || {})) {
          const id = String(rawId || raw?.id || "").trim().toLowerCase();
          if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) continue;
          if (typeof botStatusIdIgnored === "function" && botStatusIdIgnored(id)) continue;
          const previous = byId.get(id) || { id, sources: [] };
          const merged = { ...raw, ...previous };
          const directName = cleanBotName(merged.name, id);
          byId.set(id, {
            ...merged,
            id,
            name: directName || bestKnownBotName(id, merged, nameSources) || "",
            creator: clean(previous.creator || raw?.creator || ""),
            image: previous.image || raw?.image || "",
            profileUrl: `https://spicychat.ai/chatbot/${id}`,
            sources: [...new Set([...(previous.sources || []), "discovered"])]
          });
        }
      }
      const result = [];
      for (const row of byId.values()) {
        const id = String(row.id || "").toLowerCase();
        const directName = cleanBotName(row.name, id);
        result.push({
          ...row,
          name: directName || bestKnownBotName(id, row, nameSources) || "",
          profileUrl: id ? `https://spicychat.ai/chatbot/${id}` : row.profileUrl
        });
      }
      return result;
    };

    // A transient/empty/error check may update availability evidence, but it
    // must never downgrade a name or other display metadata that was already
    // known from a good local copy. Exact HTTP-200 `{}` responses are normalized
    // into the existing candidate-evidence path here because this layer also has
    // the previous check available. One independent empty result stays temporary;
    // the next independent empty result can confirm unavailable without touching
    // the saved profile copy.
    const reconcile = reconcileBotUpdate;
    reconcileBotUpdate = function safeReconcileBotUpdate(previousValue, checkedValue) {
      let previousForReconcile = previousValue;
      let checkedForReconcile = checkedValue;

      if (isExactEmptyCharacterResult(previousValue) && Number(previousValue?.unavailableEvidenceCount || 0) < 1) {
        previousForReconcile = {
          ...(previousValue || {}),
          unavailableEvidenceType: "api-empty-200",
          unavailableEvidenceCount: 1,
          unavailableCandidateAt: Number(previousValue?.unavailableCandidateAt || previousValue?.checkedAt || 0) || Date.now()
        };
      }
      if (isExactEmptyCharacterResult(checkedValue)) {
        checkedForReconcile = {
          ...(checkedValue || {}),
          unavailableCandidate: true,
          unavailableEvidenceType: "api-empty-200",
          emptyObject: true
        };
      }

      const result = reconcile(previousForReconcile, checkedForReconcile);
      const id = String(result?.id || checkedValue?.id || previousValue?.id || "").toLowerCase();
      const status = String(checkedForReconcile?.status || result?.status || "").toLowerCase();
      if (status !== "available") {
        for (const field of ["image", "creator", "profileUrl", "chatUrl"]) {
          const previous = clean(previousValue?.[field]);
          const next = clean(result?.[field]);
          if (previous && !next) result[field] = previousValue[field];
        }
      }
      const merged = { ...(checkedValue || {}), ...(result || {}) };
      const directName = cleanBotName(result?.name, id);
      const previousName = cleanBotName(previousValue?.name, id);
      const goodName = directName || previousName || bestKnownBotName(id, merged, currentBotNameSources());
      if (goodName) result.name = goodName;
      else if (looksLikeGenericBotName(result?.name, id)) result.name = "";

      if (String(result?.status || "").toLowerCase() === "unavailable" || result?.confirmedUnavailable === true) {
        scheduleConfirmedUnavailableRecovery({ renderDeleted: !temporaryRetryActive, delay: temporaryRetryActive ? 700 : 180 });
      }
      return result;
    };

    // Temporary-only retries should not rebuild every Saved Bots/archive/recovery
    // manager at scan completion. Those stores are huge on real installs and the
    // helper/API work itself is cheap; the previous freeze happened in Options
    // finalization. Keep normal full-scan behavior unchanged.
    if (typeof renderSavedBotInfo === "function") {
      const original = renderSavedBotInfo;
      renderSavedBotInfo = function lightweightRenderSavedBotInfo(...args) {
        if (temporaryRetryActive) return;
        return original(...args);
      };
    }
    if (typeof renderDeletedSavedBots === "function") {
      const original = renderDeletedSavedBots;
      renderDeletedSavedBots = function lightweightRenderDeletedSavedBots(...args) {
        if (temporaryRetryActive) return;
        return original(...args);
      };
    }
    if (typeof refreshArchiveTransferUi === "function") {
      const original = refreshArchiveTransferUi;
      refreshArchiveTransferUi = function lightweightRefreshArchiveTransferUi(...args) {
        if (temporaryRetryActive) return Promise.resolve();
        return original(...args);
      };
    }
    if (typeof refreshStorageUsageIfVisible === "function") {
      const original = refreshStorageUsageIfVisible;
      refreshStorageUsageIfVisible = function lightweightRefreshStorageUsageIfVisible(...args) {
        if (temporaryRetryActive) return;
        return original(...args);
      };
    }

    const render = renderBotAvailability;
    renderBotAvailability = function enhancedRenderBotAvailability(...args) {
      if (temporaryRetryActive) {
        const supplied = args[0] && typeof args[0] === "object" ? args[0] : {};
        args[0] = { ...supplied, skipRecoveryRerender: true };
      }
      const result = render(...args);
      later(() => {
        injectTemporaryRetryButton();
        updateTemporaryRetryButton();
      });
      return result;
    };

    injectTemporaryRetryButton();
  }

  function syncGroups() {
    try {
      return SETTINGS_BACKUP_SCOPE_IDS.map(id => ({
        id,
        label: SETTINGS_BACKUP_GROUPS[id]?.label || id,
        keys: settingKeysForBackupScope(id)
      }));
    } catch {
      return [{ id: "all", label: "All settings", keys: Object.keys(DEFAULT_SETTINGS || {}) }];
    }
  }

  function injectSyncRules() {
    const linked = document.getElementById("accountSyncLinked");
    if (!linked || document.getElementById("accountSyncMode")) return;
    const host = document.createElement("div");
    host.className = "ds-sync-rules";
    host.innerHTML = `
      <label>Sync rules for this device
        <select id="accountSyncMode">
          <option value="off">Settings sync off (saved-list rules are independent)</option>
          <option value="two-way">Two-way sync (changes go both directions)</option>
          <option value="upload-only">This device is the source (upload only)</option>
          <option value="download-only">The cloud is the source (download only)</option>
          <option value="manual">Do not sync automatically (manual only)</option>
        </select>
      </label>
      <p class="hint">New accounts start source/upload-only. Newly linked devices start cloud/download-only so a fresh device cannot overwrite the cloud before you choose its rules.</p>
      <details class="account-sync-category-details"><summary>Choose what this device imports / uploads</summary><div class="account-sync-category-grid" id="accountSyncCategoryList"></div><div class="button-row"><button type="button" id="accountSyncSelectAll">Everything</button><button type="button" id="accountSyncSelectNone">Nothing</button></div></details>
      <div class="button-row ds-sync-transfer"><button type="button" id="accountSyncUpload">Upload Settings</button><button type="button" id="accountSyncDownload">Download Settings</button></div>`;
    const oldButtons = [...linked.querySelectorAll(".button-row")].find(row => row.querySelector("#accountSyncNow"));
    linked.insertBefore(host, oldButtons || linked.firstChild);

    const categoryHost = document.getElementById("accountSyncCategoryList");
    for (const group of syncGroups()) {
      const label = document.createElement("label");
      label.className = "row";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.dataset.syncScope = String(group.id);
      const caption = document.createElement("span");
      caption.textContent = `${group.label} (${group.keys.length})`;
      label.append(input, caption);
      categoryHost.appendChild(label);
    }

    const selectedPrefs = () => {
      const scopes = [...categoryHost.querySelectorAll("input[data-sync-scope]:checked")].map(input => input.dataset.syncScope);
      const groups = new Map(syncGroups().map(group => [group.id, group.keys]));
      return {
        mode: document.getElementById("accountSyncMode")?.value || "off",
        scopes,
        allowedKeys: [...new Set(scopes.flatMap(id => groups.get(id) || []))]
      };
    };
    const message = (type, extra = {}, timeout = 120000) => runtimeMessageWithTimeout({ type, ...extra }, timeout);
    const render = async () => {
      const response = await message("DS_QOL_SYNC_STATUS", {}, 15000);
      if (!response?.ok) return;
      const prefs = response.prefs || {};
      const mode = document.getElementById("accountSyncMode");
      if (mode) mode.value = [...mode.options].some(option => option.value === prefs.mode) ? prefs.mode : "off";
      const allowed = Array.isArray(prefs.allowedKeys) ? new Set(prefs.allowedKeys) : null;
      for (const input of categoryHost.querySelectorAll("input[data-sync-scope]")) {
        const group = syncGroups().find(item => item.id === input.dataset.syncScope);
        input.checked = allowed == null || !!group?.keys?.some(key => allowed.has(key));
      }
    };
    const save = async () => { await message("DS_QOL_SYNC_SET_DEVICE_PREFS", { prefs: selectedPrefs() }, 30000); await render(); };
    document.getElementById("accountSyncMode")?.addEventListener("change", () => save().catch(() => {}));
    categoryHost.addEventListener("change", () => save().catch(() => {}));
    document.getElementById("accountSyncSelectAll")?.addEventListener("click", () => { categoryHost.querySelectorAll("input").forEach(input => { input.checked = true; }); save().catch(() => {}); });
    document.getElementById("accountSyncSelectNone")?.addEventListener("click", () => { categoryHost.querySelectorAll("input").forEach(input => { input.checked = false; }); save().catch(() => {}); });
    document.getElementById("accountSyncUpload")?.addEventListener("click", async () => {
      const status = document.getElementById("accountSyncActionStatus");
      if (status) status.textContent = "Uploading selected settings…";
      const result = await message("DS_QOL_SYNC_UPLOAD");
      if (status) status.textContent = result?.ok ? "Upload complete." : (result?.message || "Upload failed.");
    });
    document.getElementById("accountSyncDownload")?.addEventListener("click", async () => {
      const status = document.getElementById("accountSyncActionStatus");
      if (status) status.textContent = "Downloading selected settings…";
      const result = await message("DS_QOL_SYNC_DOWNLOAD");
      if (status) status.textContent = result?.ok ? "Download complete." : (result?.message || "Download failed.");
    });
    render().catch(() => {});
  }

  // Analyze used raw runtimeMessage() and could wait forever on a dead tab.
  function installDiagnosticWatchdog() {
    const original = runtimeMessage;
    runtimeMessage = function diagnosticRuntimeMessage(message) {
      const type = String(message?.type || "");
      if (!type.startsWith("DS_TAB_DIAGNOSTIC_")) return original(message);
      const timeout = type === "DS_TAB_DIAGNOSTIC_COLLECT" ? 20000 : 45000;
      let timer = 0;
      return Promise.race([
        original(message),
        new Promise(resolve => { timer = setTimeout(() => resolve({ ok: false, status: "watchdog-timeout", error: `No response after ${Math.round(timeout / 1000)}s` }), timeout); })
      ]).finally(() => clearTimeout(timer));
    };
  }

  function boot(attempt = 0) {
    // The feature registry is loaded before options.js. Its function declarations
    // can already be visible while the controller's top-level `let` state has
    // not been initialized yet (especially on a slow Settings page). Never
    // install the Bot Status render wrapper until all of that state is ready.
    const ready = typeof botAvailabilityState !== "undefined"
      && typeof botArchiveState !== "undefined"
      && typeof openedChatMetaState !== "undefined"
      && typeof favoriteBotState !== "undefined"
      && typeof laterBotState !== "undefined"
      && typeof botOrganizationState !== "undefined"
      && typeof blockedState !== "undefined"
      && typeof notInterestedState !== "undefined"
      && typeof readSettingsFromPage === "function"
      && typeof readSingleSettingFromPage === "function"
      && typeof collectTrackedAvailabilityBots === "function"
      && typeof runtimeMessageWithTimeout === "function"
      && typeof renderBotAvailability === "function";
    if (!ready) {
      if (attempt < 120) later(() => boot(attempt + 1), 50);
      else console.warn("[SpicyChat QoL options] options controller unavailable; skipped optional Bot Status enhancements");
      return;
    }
    addStyles();
    installListPaging();
    installBackupPaging();
    injectLessLikeOnBlock();
    patchSettingsReaders();
    explainBlockedTags();
    installDiagnosticWatchdog();
    loadDiscoveries().then(() => {
      patchBotStatusCenter();
      scheduleConfirmedUnavailableRecovery({ renderDeleted: true, delay: 250 });
    }).catch(() => {
      patchBotStatusCenter();
      scheduleConfirmedUnavailableRecovery({ renderDeleted: true, delay: 250 });
    });
    injectSyncRules();
    try {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === "local" && changes[DISCOVERY_KEY]) {
          const raw = changes[DISCOVERY_KEY].newValue;
          discoveries = raw && typeof raw === "object" ? (raw.meta ? raw : { meta: raw }) : { meta: {} };
          scheduleConfirmedUnavailableRecovery({ renderDeleted: true, delay: 300 });
        }
      });
    } catch {}
  }

  // All classic Settings scripts, including options.js, have executed by
  // DOMContentLoaded. Waiting avoids races with deferred script fetches.
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => boot(), { once: true });
  } else {
    later(() => boot());
  }
})();
/* END SPICYCHAT QOL OPTIONS ENHANCEMENTS */
