// v0.2.86 Stage 16: declarative, on-demand runtime assets.
// Previously every feature was parsed on every route. These heavy, independently
// registered modules are now imported only when the matching route+setting is
// active. No new observer, event listener, repeating task or background request.
if (!window.__DSQ_TAB_GATE__?.paused) (() => {
  "use strict";
  const DS = window.DragonScriptQoL;
  if (!DS) return;
  const jobs = new Map();
  const failed = new Map();
  const loaded = new Set();
  // Internal helpers follow their owning user-facing feature in Custom Lite.
  // Full QoL remains authoritative; omitting moderation cannot leave a helper
  // importing from a bundle that was deliberately excluded.
  const OWNER = Object.freeze({
    "creator-moderation-warnings": "moderation-warnings",
    "lorebook-moderation-review": "moderation-warnings",
    "chat-history-navigator": "chat-bookmarks", "sidebar-redesign": "sidebar"
  });
  const personaReaderOwners = ["personas", "persona-organizer", "persona-full-backup"];
  const installed = key => DS.featureBuildProfile?.isInstalled?.(OWNER[key] || key) !== false;
  const has = key => key === "persona-reader" ? personaReaderOwners.some(installed) : installed(key);
  const any = (s, names) => names.some(k => s?.[k] === true);
  const CHAT = /^\/(?:[a-z]{2}\/)?chat\/[0-9a-f-]{36}(?:\/[0-9a-f-]{36})?(?:\/|$)/i;
  const CHATS = /^\/(?:[a-z]{2}\/)?chats\/?$/i;
  const PROFILES = /^\/(?:[a-z]{2}\/)?chatbot\/[0-9a-f-]{36}(?:\/|$)/i;
  const PERSONAS = /^\/(?:[a-z]{2}\/)?personas\/?$/i;
  const FAV = /^\/(?:[a-z]{2}\/)?favorite-bots\/?$/i;
  const MY_CREATIONS = /^\/(?:[a-z]{2}\/)?my-creations(?:\/|$)/i;
  // The report-link + is a discovery tool, not a general card action.
  // Supported routes: Home, Recommendations and public creator listings.
  const REPORT_LISTING = /^\/(?:[a-z]{2}(?:-[a-z]{2})?(?:\/|$))?(?:(?:recommended-bots|discover|search-chatbot)\/?|creator(?:\/[^/]+)?\/?)?$/i;
  const LOREBOOK_EDITOR = /^\/(?:[a-z]{2}\/)?lorebook\/(?:edit(?:\/|$)|create(?:\/|$))/i;
  const LOREBOOK_PUBLIC = /^\/(?:[a-z]{2}\/)?(?:lorebook\/(?:[0-9a-f-]{20,})|lorebooks)(?:\/|$)/i;
  const LISTING = /^\/(?:[a-z]{2}\/)?(?:favorite-bots|recommended-bots|discover|search-chatbot|chatbots|search|my-creations\/chatbots|creator\/[^/]+)(?:\/|$)/i;
  const BOT_EDITOR = /^\/(?:[a-z]{2}\/)?(?:chatbot\/(?:create|edit|[0-9a-f-]{36}\/edit)|create-chatbot|edit-chatbot)(?:\/|$)/i;
  const MODULES = Object.freeze({
    // v0.2.93: work specific to chat formatting and listing routes stays
    // unparsed until the owning route actually needs its implementation.
    "story-reading-layout": "content/story-reading-layout.js",
    "creation-bulk-input": "content/creation-bulk-input.js",
    "chat-lorebook-suggestions": "content/chat-lorebook-suggestions.js",
    "rp-format-repair": "content/rp-format-repair.js",
    "text-replacements": "content/text-replacements.js",
    "chat-list": "content/chat-list.js",
    "language-filter": "content/language-filter.js",
    "card-workflow": "content/card-workflow.js",
    "chat-lorebook-manager": "content/chat-lorebook-manager.js",
    "report-link-collector": "content/report-link-collector.js",
    "chat-backgrounds": "content/chat-backgrounds.js",
    "chat-bookmarks": "content/chat-bookmarks.js",
    "command-palette": "content/command-palette.js",
    "generation-profiles": "content/generation-profiles.js",
    "model-quick-access": "content/model-quick-access.js",
    "chat-topbar": "content/chat-topbar.js",
    "premium-notifications": "content/premium-notifications.js",
    "ad-banners": "content/ad-banners.js",
    "reply-instructions": "content/reply-instructions.js",
    "chat-tags": "content/chat-tags.js",
    "native-rating-helpers": "content/native-rating-helpers.js",
    "formatting-toolbar": "content/formatting-toolbar.js",
    "alternate-dialogue": "content/alternate-dialogue.js",
    "failed-message-helper": "content/failed-message-helper.js",
    "pagination-tools": "content/pagination-tools.js",
    "bot-editor-actions": "content/bot-editor-actions.js",
    "bot-editor-memory": "content/bot-editor-memory.js",

    "bulk-chat-research": "content/bulk-chat-research.js",
    "soundscapes": "content/soundscapes.js",
    "sidebar": "content/sidebar.js",
    "sidebar-redesign": "content/sidebar-redesign.js",
    "creator-tools-integration": "content/creator-tools-integration.js",
    "quick-panel": "content/quick-panel.js",
    "animation-control": "content/animation-control.js",
    "exact-message-counts": "content/exact-message-counts.js",
    "previously-chatted-indicator": "content/previously-chatted-indicator.js",
    "native-memory-probe": "content/native-memory-probe.js",
    "memory-manager": "content/memory-manager.js",
    "memory-packs": "content/memory-packs.js",
    "context-keeper": "content/context-keeper.js",
    "creation-audit": "content/creation-audit.js",
    "favorites-recovery": "content/favorites-recovery.js",
    "lorebook-backup": "content/lorebook-backup.js",
    "my-creations-backup": "content/my-creations-backup.js",
    "chat-export": "content/chat-export.js",
    "persona-reader": "content/persona-reader.js",
    "persona-full-backup": "content/persona-full-backup.js",
    "profile-export": "content/profile-export.js",
    "creator-writing-assistant": "content/creator-writing-assistant.js",
    "character-token-optimizer": "content/character-token-optimizer.js",
    "chat-continuation": "content/chat-continuation.js",
    "chat-scene-notes": "content/chat-scene-notes.js",
    "lorebook-consistency": "content/lorebook-consistency.js",
    "smart-filter-presets": "content/smart-filter-presets.js",
    "wiki-lorebook-importer": "content/wiki-lorebook-importer.js",
    "persona-organizer": "content/persona-organizer.js",
    "private-lorebook-bridge": "content/private-lorebook-bridge.js",
    "archive-community-themes": "content/archive-community-themes.js",
    "archive-blocking-presets": "content/archive-blocking-presets.js",
    "chat-pins": "content/chat-pins.js",
    "chat-smart-folders": "content/chat-smart-folders.js",
    "chat-organizer": "content/chat-organizer.js",
    "my-creations-filters": "content/my-creations-filters.js",
    "bot-editor-snippets": "content/bot-editor-snippets.js",
    "bot-editor-history": "content/bot-editor-history.js",
    "story-day-tracker": "content/story-day-tracker.js",
    "rp-state-tracker": "content/rp-state-tracker.js",
    "lorebook-connections": "content/lorebook-connections.js",
    "lorebook-moderation-review": "content/lorebook-moderation-review.js",
    "creator-moderation-warnings": "content/moderation-warnings.js",
    "focus-mode": "content/focus-mode.js",
    "lorebook-workflow": "content/lorebook-workflow.js",
    "chat-search": "content/chat-search.js",
    "chat-nudges": "content/chat-nudges.js",
    "selection-memory": "content/selection-memory.js",
    "rulebook-diagnostics": "content/rulebook-diagnostics.js",
    "saved-snippets": "content/saved-snippets.js",
    "bot-organizer": "content/bot-organizer.js",
    "scroll-to-top": "content/scroll-to-top.js",
    "translation": "content/translation.js",
    "lorebook-tags": "content/lorebook-tags.js",
    "chat-history-navigator": "content/chat-history-navigator.js"
  });

  // v0.2.92: keep chat header settings as a single owned demand group.
  // The source module installs no work until its ordinary pass invokes it.
  const CHAT_TOP_BAR = Object.freeze([
    "showChatTopBarTools", "keepChatHeaderVisibleWhileTyping", "chatTopBarInlineCreator",
    "chatTopBarAddLaterButton", "chatTopBarPublicLorebook", "showPerCharacterChatHistory", "showQuickNewChatButton",
    "chatAlwaysShowProfileLink", "chatJumpToStartShortcut", "chatOpenWindowShortcut",
    "chatGenerationSettingsShortcut", "chatImageSettingsShortcut", "chatRpReviewShortcut", "chatRpInlineAssistant", "showChatExportButton", "showChatCopyButton", "showChatSummaryButton", "hideChatTopBarRatingButton", "hideChatReplyRatingButton", "hideChatReplyVoiceButton", "hideChatPlayingAsPersona",
    "hideChatTopBarModelButton", "hideChatTopBarContextDot", "hideChatDropdownVoiceUpsell",
    "hideChatDropdownMemoryItem", "hideUnlockCustomVoices"
  ]);
  // Query parameters do not change on ordinary DOM mutation callbacks.
  // Reparse only after an actual history/navigation change.
  let cachedQuery = "";
  let cachedParams = null;
  function queryParams() {
    const raw = location.search;
    if (cachedParams === null || raw !== cachedQuery) {
      cachedQuery = raw;
      cachedParams = new URLSearchParams(raw);
    }
    return cachedParams;
  }
  let lastWantedKey = "";
  let lastDemand = { wanted: [], deferred: [], reason: null };
  const startupDeadline=Date.now()+30000;
  const coldCosmeticModules=new Set(["alternate-dialogue","animation-control","chat-search","chat-nudges","chat-history-navigator","chat-bookmarks","story-reading-layout","soundscapes","chat-scene-notes","command-palette","quick-panel"]);
  function startupBackground(){return document.hidden||!document.hasFocus();}
  let contextInvalidated = false;
  function contextLost(error) {
    return /extension context invalidated|extension context (?:was )?destroyed/i.test(String(error?.message || error || ""));
  }
  function invalidateLoader() {
    if (!contextInvalidated) {
      contextInvalidated = true;
      // Existing runtime recovery owns reload decisions. Do not retry imports
      // or create another recovery/reload path from a stale content script.
      try { DS.diagEvent?.("feature-loader", "context-invalidated", {}); } catch {}
    }
    return false;
  }
  let startupPriority;
  function startupPriorityDelay() {
    if (startupPriority) return startupPriority;
    startupPriority = new Promise(resolve => {
      let settled=false;
      const timer=setTimeout(()=>finish(null), 350);
      function finish(reply) {
        if(settled)return;settled=true;clearTimeout(timer);
        const delay=reply?.ok && Number.isFinite(reply.delayMs) ? Math.max(0,Math.min(1400,reply.delayMs)) : 0;
        resolve(delay);
      }
      try {
        const pending=chrome.runtime.sendMessage({type:"DSQ_STARTUP_PRIORITY"},reply=>{
          try { if(chrome.runtime.lastError)return finish(null); } catch { return finish(null); }
          finish(reply);
        });
        if(pending?.then)pending.then(finish,()=>finish(null));
      }catch(error){if(contextLost(error))invalidateLoader();finish(null);}
    });
    return startupPriority;
  }
  async function waitStartupPriority(delay, deadline, perf) {
    if(!startupBackground()||!delay||Date.now()>=deadline)return;
    const start=performance.now();
    await new Promise(resolve=>{
      let timer;
      const finish=()=>{clearTimeout(timer);window.removeEventListener("focus",foreground);document.removeEventListener("visibilitychange",foreground);resolve();};
      const foreground=()=>{if(!startupBackground())finish();};
      timer=setTimeout(finish,Math.max(0,Math.min(delay,deadline-Date.now())));
      window.addEventListener("focus",foreground);document.addEventListener("visibilitychange",foreground);
      foreground();
    });
    perf.optionalStartupRecencyWaitMs=(perf.optionalStartupRecencyWaitMs||0)+Math.round(performance.now()-start);
  }
  async function admitStartupBatch(task, deadline, perf) {
    if(!startupBackground()||Date.now()>=deadline||!navigator.locks?.request)return task();
    const ctl=new AbortController(),startedAt=performance.now();let entered=false;
    const foreground=()=>{if(!startupBackground())ctl.abort();};
    const timer=setTimeout(()=>ctl.abort(),Math.max(0,deadline-Date.now()));
    document.addEventListener("visibilitychange",foreground);window.addEventListener("focus",foreground);
    const clean=()=>{clearTimeout(timer);document.removeEventListener("visibilitychange",foreground);window.removeEventListener("focus",foreground);};
    try {
      await navigator.locks.request("dsq-optional-module-startup-v1",{mode:"exclusive",signal:ctl.signal},async()=>{
        entered=true;clean();perf.optionalStartupBatchGrants=(perf.optionalStartupBatchGrants||0)+1;
        perf.optionalStartupWaitMs=(perf.optionalStartupWaitMs||0)+Math.round(performance.now()-startedAt);
        // Only cold optional imports hold this short-lived local lock. Core
        // state, native page loading and explicit tools never acquire it.
        await task();
      });
    }catch(error){
      if(entered)throw error;
      perf.optionalStartupBatchBypasses=(perf.optionalStartupBatchBypasses||0)+1;
      perf.optionalStartupWaitMs=(perf.optionalStartupWaitMs||0)+Math.round(performance.now()-startedAt);
      await task(); // focus, unsupported lock or bounded wait expiry
    }finally{clean();}
  }
  const dependencies = Object.freeze({ "memory-packs": ["memory-manager"],
    "lorebook-moderation-review": ["creator-moderation-warnings"],
    "chat-history-navigator": ["chat-bookmarks"],
    "persona-full-backup": ["persona-reader"], "persona-organizer": ["persona-reader"] });
  function ensureWithDependencies(name) {
    if (typeof name !== "string" || !Object.hasOwn(MODULES, name) || !has(name)) return Promise.resolve(false);
    const deps = dependencies[name];
    return deps?.length ? Promise.all(deps.map(ensureWithDependencies)).then(results => results.every(Boolean) && ensure(name)) : ensure(name);
  }
  // Module scripts run in the content script's isolated world (not a <script>
  // tag in SpicyChat's MAIN world). Every resource is declared in the manifest.
  function ensure(name) {
    if (contextInvalidated || typeof name !== "string" || !Object.hasOwn(MODULES, name) || !has(name)) return Promise.resolve(false);
    if (jobs.has(name)) return jobs.get(name);
    if (failed.has(name)) return Promise.resolve(false);
    const path = MODULES[name];
    if (!path) return Promise.resolve(false);
    const started = performance.now();
    // getURL can throw synchronously after an extension update; wrapping the
    // whole operation also catches errors from accessing the stale runtime.
    const promise = Promise.resolve().then(() => {
      if (contextInvalidated) return false;
      if (DS.isExtensionContextValid?.() === false) return invalidateLoader();
      if (!globalThis.chrome?.runtime?.getURL) { failed.set(name,"Module URL resolver unavailable"); return false; }
      // Only paths in the frozen, own-property module registry reach this call.
      // Keep the canonical WebExtension URL resolver visible to AMO lint.
      return import(chrome.runtime.getURL(path)).then(() => true);
    }).then(ok => {
      if (!ok || contextInvalidated) return false;
      // This also wraps late-loaded creator tools with the existing Private /
      // unknown-visibility guard; no timer or additional observer is needed.
      if (["creator-moderation-warnings", "lorebook-workflow"].includes(name)) {
        DS.installCreatorEditorPrivacyGuards?.();
      }
      loaded.add(name);
      DS.diagEvent?.("feature-loader", "module-loaded", { feature: name,
        durationMs: Math.round((performance.now()-started)*10)/10 });
      return true;
    }).catch(error => {
      if (contextLost(error)) return invalidateLoader();
      const info=String(error?.message||error).slice(0,180);
      failed.set(name,info);
      console.warn(`[DragonScript QoL] Could not load module: ${name}: ${info}`);
      DS.diagEvent?.("feature-loader", "module-failed", { feature: name });
      return false;
    });
    jobs.set(name,promise);
    return promise;
  }
  function wanted(settings, path = location.pathname) {
    path = DS.normalizedRoutePath?.(path) || path;
    // The explicit Research Export helper is NOT an ordinary /chats tab.
    // It only needs its own exporter module and shared eager auth readers;
    // unrelated optional panels must not load while thousands of bots scan.
    const startupParams = queryParams();
    if (CHATS.test(path) && startupParams.get("ds-research-export") === "1") {
      return has("bulk-chat-research") ? ["bulk-chat-research"] : [];
    }
    // Dedicated recommendation-rating and Bot Status helper tabs only need
    // the eager authenticated bridge/runtime. Do not parse optional chat UI or
    // Lorebook features while a background job uses a hidden helper page.
    if (["dsQuickDislike", "dsQuickLessLike", "dsBotStatus"].some(k => startupParams.get(k) === "1")) return [];
    const chat = CHAT.test(path);
    const myCreations = MY_CREATIONS.test(path);
    const page = DS.getPageState?.() || {};
    const lorebookEditor = LOREBOOK_EDITOR.test(path) || !!page.isLorebookEditor;
    const botEditor = BOT_EDITOR.test(path) || !!page.isBotEditor;
    const list = [];
    const s = settings;
    const listingOrProfile = LISTING.test(path) || PROFILES.test(path) || myCreations || path === "/" || ["listing", "creator-listing", "lorebook-listing"].includes(page.routeType);
    const add = (name,condition) => { if(condition && has(name))list.push(name); };
    // v0.2.93: native /chats search must work even with Chat List tools OFF.
    // Per-character RP profile overrides can turn repair on independently of
    // the global toggle, so test the effective profile before deciding.
    const rpEffective = chat && (DS.getEffectiveRpFormatSettings?.() || s);
    add("rp-format-repair", chat && (rpEffective?.enableRpFormatRepair === true ||
      DS.state?.rpFormatRepairWasActive === true));
    add("text-replacements", chat && (any(s, ["enableChatTextReplacements",
      "enableChatMutedWords", "enableChatWordCensor"]) || DS.state?.chatTextReplacementsWasActive === true));
    add("chat-list", CHATS.test(path) || !!page.isChatListPage);
    add("language-filter", s.enableLanguageFilter === true &&
      (listingOrProfile || lorebookEditor || page.isLorebookPage || page.isRulebookExplorePage || page.routeType === "rulebook-public"));
    const cardWorkflowDemand=any(s,["trackRecentlySeenBots","enablePrivateReviews","showQuickBotPreview","showCopyBotInfoButtons","showRecentlySeenButton","enableBotComparison","showQuickNotInterestedButtons","showQuickLessLikeButtons","showQuickMoreLikeButtons","showQuickDislikeButtons","showQuickUnblockButtons"]) || (s.cardDensityMode&&s.cardDensityMode!=="normal") || DS.state?.cardWorkflowWasActive===true;
    add("card-workflow", (listingOrProfile && cardWorkflowDemand) || (chat && s.trackRecentlySeenBots === true));
    add("story-reading-layout", /^\/story\/[^/]+/i.test(path) && s.storyReadingLayout===true);
    add("creation-bulk-input", (botEditor || lorebookEditor) && any(s,["lorebookBulkKeywordPaste","lorebookExpandEntryEditor","botTagBulkPaste"]));
    // v0.2.92: route+setting demand for independently registered visual helpers.
    add("chat-lorebook-manager", chat && s.enableChatLorebookManager === true);
    add("chat-backgrounds", chat && any(s, ["enableChatBackgrounds", "enableCustomCharacterPictures", "enableCustomPersonaPictures", "enableCustomPictureLibrary", "chatSceneGalleriesEnabled"]));
    add("chat-bookmarks", chat && any(s, ["enableMessageBookmarks", "showChatSearch"]));
    add("command-palette", s.enableCommandPalette === true);
    add("generation-profiles", chat && s.enableGenerationProfiles === true);
    add("model-quick-access", chat && s.enableModelQuickAccess === true);
    add("chat-topbar", chat && (any(s, CHAT_TOP_BAR) || DS.state?.chatTopBarWasActive === true));
    add("premium-notifications", any(s, ["hideNotifications","hideFeatureReleasePopups","hideTabNotificationBadge","autoReadNotifications","hidePremium","hideFloatingPremiumPopups","hideTopBarNotifications"]));
    add("ad-banners", s.hideAdvertBanners === true || jobs.has("ad-banners"));
    add("reply-instructions", chat && ((s.enableContextKeeper === true && s.contextKeeperAutoRecall === true) || any(s,["enableReplyInstructions","enableGlobalMemory","enableRpStateTracker","enableChatSceneNotes","enableConversationStyleProfiles","enableStoryDashboard","enableLocalLorebookRecall","enableLorebookConsistency"])));
    add("chat-tags", chat && any(s,["groupLastSpeakerFirst", "wrapGroupChatPicker", "showChatTags", "showChatTagLinks","showChatTagAddButtons"]));
    add("native-rating-helpers", s.enableNativeRatingHelpers === true);
    add("formatting-toolbar", chat && s.showFormattingToolbar === true);
    add("alternate-dialogue", chat && s.styleAlternateDialogue === true);
    add("failed-message-helper", chat && any(s,["failedMessageHelper","autoRetryFailedMessageSends"]));
    add("pagination-tools", listingOrProfile);
    // Local link collection only needs image cards, not chat/Settings startup.
    add("report-link-collector", settings.enableReportLinkCollector === true && REPORT_LISTING.test(path));
    add("bot-editor-actions", botEditor && (s.botEditorSaveActions === true || s.botEditorQuickNavigation === true));
    add("bot-editor-memory", botEditor || myCreations);
    // Keep these independent feature engines out of every page's eager
    // content-script graph. Their DS methods are installed before the normal
    // critical/slow feature pass when the owning setting actually needs them.
    add("bot-organizer", settings.enableBotOrganizer === true);
    add("scroll-to-top", any(settings, ["showScrollToTopButton", "showScrollToBottomButton",
      "showSwipeJumpButtons", "showSwipeJumpToNumber", "restoreFirstSwipeOnLoad"]));
    add("translation", chat && settings.enableTranslation === true);
    add("lorebook-tags", settings.lorebookExpandTags === true &&
      (lorebookEditor || LOREBOOK_PUBLIC.test(path) || page.isLorebookPage ||
        /^\/(?:[a-z]{2}\/)?my-creations\/lorebooks(?:\/|$)/i.test(path)));
    // History Navigator also serves explicit older-bookmark jumps when its
    // optional toolbar is off; it belongs to the Bookmarks feature in Lite.
    add("chat-history-navigator", chat && settings.enableMessageBookmarks === true);
    add("bulk-chat-research", CHATS.test(path) &&
      startupParams.get("ds-research-export") === "1");
    add("quick-panel",settings.showQuickPanel === true);
    add("sidebar-redesign",settings.redesignedSidebarEnabled === true);
    add("creator-tools-integration",settings.creatorToolsIntegrationEnabled === true && (botEditor || lorebookEditor || page.isRulebookEditor || (page.isGroupEditor && !/\/members(?:\/|$)/i.test(path))));
    add("sidebar",!!settings.redesignedSidebarEnabled || !!settings.showLaterFavoritesTab || !!settings.showQolSidebarButton ||
      !!settings.restorePersonasSidebarPosition || Object.keys(settings).some(k => k.startsWith("hideSidebar") && !!settings[k]));
    add("soundscapes",!!settings.enableSoundscapes);
    const animationScope=chat?any(s,["animatedImagesChats","animatedImagesChatMedia"]):PROFILES.test(path)?s.animatedImagesProfiles===true:s.animatedImagesListings===true;
    add("animation-control", (s.reduceAnimatedBotImages===true&&animationScope)||DS.state?.animationControlWasActive===true);
    add("exact-message-counts", (LISTING.test(path) || path === "/" || myCreations || PROFILES.test(path)) &&
      any(settings, ["showExactMessageCounts", "showBotRatingScores", "showBotCreationDates", "showNewBotBadge"]));
    add("previously-chatted-indicator", settings.enablePreviouslyChattedIndicator === true &&
      (chat || CHATS.test(path) || LISTING.test(path) || path === "/" || myCreations));
    add("native-memory-probe", chat && (settings.nativeMemoryQualityProbe === true || settings.showSavedMemoryIndicator === true));
    const memory = chat && any(settings,["enableBulkMemoryManager", "showCopyMemoryAction", "memoryAutoLoadAll"]);
    add("memory-manager",memory);
    add("memory-packs",memory);
    add("context-keeper",chat && settings.enableContextKeeper === true);
    add("creation-audit",(myCreations||botEditor) && settings.enableCreationAudit === true);
    add("favorites-recovery",FAV.test(path) && (settings.enableFavoritesRecovery === true || settings.enableFavoritesCollectionManager === true));
    // Include manual export helper tabs even when the regular editor tools are
    // disabled; they are a separate explicit user-initiated operation.
    const params = startupParams;
    if (params.get("dsPersonaRefresh") === "1" && /^\/personas\/edit\/[0-9a-f-]{36}\/?$/i.test(path)) return has("persona-reader") ? ["persona-reader"] : [];
    add("lorebook-backup",(lorebookEditor && any(settings,["lorebookBackupToolsEnabled","lorebookBackupsEnabled"])) ||
      params.has("dsQolLorebookExport") || params.has("dsQolLorebookBackupWorker"));
    add("my-creations-backup",myCreations && any(settings,["enableMyCreationsBulkBackup","enableAccountMigrationAssistant"]));
    add("chat-export",chat && any(settings,["showChatExportButton", "showChatCopyButton", "showChatSummaryButton","showQuickPanel","enableCommandPalette","showChatTopBarTools"]));
    add("persona-full-backup",PERSONAS.test(path) && settings.personaFullBackupEnabled === true);
    add("profile-export",(PROFILES.test(path) || /^\/(?:[a-z]{2}\/)?group\/[0-9a-f-]{36}\/?$/i.test(path)) && settings.enableProfileExport === true);
    add("creator-writing-assistant",(botEditor||lorebookEditor) && settings.enableCreatorWritingAssistant === true);
    add("character-token-optimizer",(botEditor || lorebookEditor || /^\/(?:[a-z]{2}\/)?personas?\/(?:create|edit)(?:\/|$)/i.test(path)) && settings.enableCharacterTokenOptimizer === true);
    add("chat-continuation",chat && settings.enableChatContinuationAssistant === true);
    add("chat-scene-notes",(chat||botEditor) && settings.enableChatSceneNotes === true);
    add("lorebook-consistency",chat && any(settings,["enableLorebookConsistency","enableCreatorTriggerPreview"]));
    add("smart-filter-presets",(LISTING.test(path)||path === "/"||page.routeType === "listing"||page.routeType === "creator-listing") && settings.enableSmartFilterPresets === true);
    add("wiki-lorebook-importer",lorebookEditor && settings.enableWikiLorebookImporter === true);
    add("persona-organizer",settings.enablePersonaOrganizer === true && !params.has("dsPersonaRefresh"));
    add("persona-reader",params.get("dsPersonaRefresh") === "1" || (installed("personas") && settings.savePersonasFromPages === true && /^\/personas?\/(?:edit|create)(?:\/|$)/i.test(path)));
    add("private-lorebook-bridge",(chat||lorebookEditor) && settings.enablePrivateLorebookBridge === true);
    add("archive-community-themes",(LISTING.test(path)||path === "/"||page.routeType === "listing"||page.routeType === "creator-listing") && settings.archiveCommunityThemesEnabled === true);
    add("archive-blocking-presets",(LISTING.test(path)||path === "/"||page.routeType === "listing"||page.routeType === "creator-listing"||page.isRulebookExplorePage||page.isLorebookExplorePage) && settings.archiveBlockingPresetsEnabled === true);
    // Stage 17 continuation: feature-owned tools no longer parse on every
    // navigation. The critical/slow pass already gates their actual work.
    add("chat-organizer", CHATS.test(path) && settings.enableChatOrganizer === true);
    add("chat-pins", CHATS.test(path) && settings.enableChatPins === true);
    add("chat-smart-folders", CHATS.test(path) && settings.enableChatOrganizer === true && settings.enableChatSmartFolders === true);
    add("my-creations-filters", myCreations && settings.enableMyCreationsFilters === true);
    const editorSnippets = any(settings, ["botEditorShowCharButton", "botEditorShowUserButton", "botEditorShowContinueButton",
      "botEditorShowNoControlButton", "botEditorShowCustomSnippets", "botEditorAutoOpenAdvanced"]);
    add("bot-editor-snippets", (botEditor || lorebookEditor) && editorSnippets);
    add("bot-editor-history", botEditor && settings.enableBotEditorDraftHistory === true);
    add("story-day-tracker", chat && settings.enableStoryDayTracker === true);
    add("rp-state-tracker", chat && settings.enableRpStateTracker === true);
    add("focus-mode", chat && settings.enableFocusMode === true);
    add("chat-search", chat && settings.showChatSearch === true);
    add("chat-nudges", chat && settings.enableChatNudges === true);
    add("selection-memory", chat && settings.enableSelectionRemember === true);
    add("rulebook-diagnostics", chat && settings.enableRulebookDiagnostics === true);
    add("saved-snippets", chat && settings.enableSavedTextSnippets === true);
    add("lorebook-connections", (lorebookEditor || LOREBOOK_PUBLIC.test(path)) && settings.showLorebookConnections === true);
    const creatorWarnings = (botEditor || lorebookEditor || myCreations || PROFILES.test(path)) &&
      any(settings, ["creatorModerationWarnings", "creatorModerationWarningsChatbots"]);
    add("creator-moderation-warnings", creatorWarnings);
    add("lorebook-moderation-review", lorebookEditor && settings.creatorModerationWarnings === true);
    const lorebookWorkflow = any(settings, ["lorebookDefaultEntriesTab", "lorebookRememberEntrySort",
      "lorebookProtectEntryDrafts", "lorebookEditShortcuts", "lorebookEntryManager", "lorebookEntryOrganizer"]);
    // Full-entry exports call a workflow helper even when editor UI is off.
    add("lorebook-workflow", (lorebookEditor && (lorebookWorkflow ||
      settings.lorebookBackupToolsEnabled || settings.lorebookBackupsEnabled)) ||
      params.has("dsQolLorebookExport") || params.has("dsQolLorebookBackupWorker"));
    return list;
  }
  DS.prepareOptionalModules = async function prepareOptionalModules(settings = DS.state?.settings||{}) {
    if(contextInvalidated || DS.isQolPausedForTab?.() || settings.enabled === false) return;
    const fullNames = wanted(settings);
    const params=queryParams();
    const explicitWork=params.has("dsQolLorebookExport")||params.has("dsQolLorebookBackupWorker")||params.has("dsPersonaRefresh")||params.get("ds-research-export")==="1"||!!DS.state?.qolBackgroundWorker||!!DS.state?.lorebookImportActive||!!DS.state?.lorebookNativeCaptureActive;
    const hiddenPaused=document.hidden&&settings.pauseQolInHiddenTabs===true&&!explicitWork&&!DS.isQolWorkerTab?.();
    // No optional visual scripts for normally paused hidden tabs. The small
    // safety and chat chrome modules below still support the pre-pause lane;
    // early generation observation is separate and never gated here.
    const keepHidden=new Set(["failed-message-helper","chat-topbar","chat-tags","chat-backgrounds","model-quick-access"]);
    const historyQuiet=!hiddenPaused&&!explicitWork&&!DS.isQolWorkerTab?.()&&DS.isChatStartupQuiet?.()===true;
    const deferDuringHydration=new Set(["alternate-dialogue","animation-control","chat-search","chat-nudges","chat-history-navigator"]);
    const names=hiddenPaused?fullNames.filter(name=>keepHidden.has(name)):historyQuiet?fullNames.filter(name=>!deferDuringHydration.has(name)):fullNames;
    lastDemand = { wanted: [...fullNames], deferred: fullNames.filter(name=>!names.includes(name)), reason: hiddenPaused?"hidden-tab":historyQuiet?"chat-hydration":null };
    const key=location.href+"|"+names.join(",")+"|"+hiddenPaused+"|"+historyQuiet;
    if(key === lastWantedKey) return;
    const perf=DS.state.runtimePerformance||(DS.state.runtimePerformance={});
    perf.optionalDemandPlans=(perf.optionalDemandPlans||0)+1;
    const deferred=fullNames.filter(name=>!names.includes(name)&&!jobs.has(name)).length;
    if(hiddenPaused)perf.optionalHiddenModuleDeferrals=(perf.optionalHiddenModuleDeferrals||0)+deferred;
    if(historyQuiet)perf.optionalHydrationModuleDeferrals=(perf.optionalHydrationModuleDeferrals||0)+deferred;
    // The key includes active features, not unrelated DOM revisions.
    lastWantedKey = key;
    // A navigation/setting change is an explicit new demand. Let previously
    // failed imports retry once then, never via a timer or repeated scan pass.
    // Imported modules that succeeded stay cached for the whole document.
    const demanded = new Set(names);
    for (const name of demanded) for (const dep of dependencies[name] || []) demanded.add(dep);
    for (const name of demanded) {
      if (failed.has(name)) {
        failed.delete(name);
        jobs.delete(name);
      }
    }
    // Independent optional modules can load concurrently. The existing
    // de-duplicated ensure() promises and dependency map enforce safe ordering.
    // No new work starts after a tab is paused.
    if (DS.isQolPausedForTab?.()) return;
    const href=location.href, planKey=key;
    const started=performance.now();
    // Bound optional imports in paused tabs; foreground and explicit jobs
    // retain concurrent loading. This is not a browser-wide native scheduler.
    const current=()=>!contextInvalidated&&!DS.isQolPausedForTab?.()&&location.href===href&&lastWantedKey===planKey&&(!DS.androidLifecycle?.managed||DS.canStartForegroundWork?.());
    const stagger=!explicitWork&&!DS.isQolWorkerTab?.()&&!DS.androidLifecycle?.managed&&startupBackground()&&Date.now()<startupDeadline&&!!navigator.locks?.request;
    const cold=stagger?names.filter(name=>coldCosmeticModules.has(name)&&!jobs.has(name)):[];
    const coldSet=new Set(cold),ordinary=cold.length?names.filter(name=>!coldSet.has(name)):names;
    const batchSize=hiddenPaused?2:ordinary.length||1;
    for(let i=0;i<ordinary.length;i+=batchSize){
      if(!current())break;
      await Promise.all(ordinary.slice(i,i+batchSize).map(ensureWithDependencies));
    }
    const deadline=Math.min(startupDeadline,Date.now()+4000);
    if(cold.length&&current()&&startupBackground()) {
      const delay=await startupPriorityDelay();
      if(current())await waitStartupPriority(delay,deadline,perf);
    }
    for(let i=0;i<cold.length&&current();i+=2){
      const batch=cold.slice(i,i+2);
      await admitStartupBatch(async()=>{if(current())await Promise.all(batch.map(ensureWithDependencies));},deadline,perf);
    }
    if(!current()&&lastWantedKey===planKey)lastWantedKey="";
    perf.optionalPreparationLastMs=Math.round((performance.now()-started)*10)/10;
  };
  DS.optionalModuleLoader = Object.freeze({
    names: Object.freeze(Object.keys(MODULES)),
    // Keep the existing loaded/failed arrays for current Inspector consumers.
    // Module paths and error text make Android/Custom Lite failures actionable,
    // without assuming that an APK's native loader can execute every module.
    getStatus: () => ({
      loaded: [...loaded],
      contextInvalidated,
      pending: contextInvalidated ? [] : [...jobs.keys()].filter(k=>!loaded.has(k)&&!failed.has(k)),
      failed: [...failed.keys()],
      failedDetails: [...failed].map(([name, error]) => ({ name, path: MODULES[name], error })),
      requested: [...jobs.keys()],
      demand: { wanted:[...lastDemand.wanted], deferred:[...lastDemand.deferred], reason:lastDemand.reason },
      availablePaths: Object.values(MODULES).filter(path => !!path)
    }),
    ensure: ensureWithDependencies,
    dependencies,
    isModuleInstalled: has,
    wanted
  });
})();
