if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";

  const DS = window.DragonScriptQoL;

  DS.normalize = text =>
    (typeof DS.normalizeTextForMatching === "function"
      ? DS.normalizeTextForMatching(text)
      : String(text || ""))
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();

  DS.qsa = (selector, root = document) => {
    try {
      if (!selector || !root?.querySelectorAll) return [];
      return [...root.querySelectorAll(selector)];
    } catch (error) {
      if (DS.state?.settings?.debug) {
        console.warn(`[${DS.EXT_NAME}] selector skipped`, selector, error);
      }
      return [];
    }
  };

  DS.qs = (selector, root = document) => {
    try {
      if (!selector || !root?.querySelector) return null;
      return root.querySelector(selector);
    } catch (error) {
      if (DS.state?.settings?.debug) {
        console.warn(`[${DS.EXT_NAME}] selector skipped`, selector, error);
      }
      return null;
    }
  };

  DS.sleep = ms =>
    new Promise(resolve => setTimeout(resolve, ms));

  // Keep route parsing in one place. A surprising number of QoL features used to
  // re-read location.pathname and run their own regexes on every scheduler pass.
  // This cache is intentionally route-only; DOM refs have their own connected-node
  // cache below so React remounts cannot leave stale elements behind.
  let pageStateCacheHref = "";
  let pageStateCache = null;
  const stablePageElements = new Map();

  function normalizedRoutePath(path = location.pathname) {
    const raw = String(path || "/").replace(/\/+$/, "") || "/";
    // Locale-only Home and regional/script-qualified locale prefixes.
    return raw.replace(/^\/[a-z]{2}(?:-[a-z]{4})?(?:-(?:[a-z]{2}|[0-9]{3}))?(?=\/|$)/i, "") || "/";
  }
  DS.normalizedRoutePath = normalizedRoutePath;
  DS.isTaskForce141Rule = rule => /^(?:tf141|taskforce141)$/.test(String(rule || "").normalize("NFKC").toLowerCase().replace(/[^a-z0-9]/g, ""));
  DS.matchesTaskForce141Alias = (value, rule) => {
    if (!DS.isTaskForce141Rule(rule)) return false;
    return /(?:^|[^\p{L}\p{N}])(?:t[\s_\p{Pd}]*f|task[\s_\p{Pd}]*force)[\s_\p{Pd}]*141(?![\p{L}\p{N}])/iu.test(String(value || "").normalize("NFKC"));
  };

  // Native selection surfaces are not discovery cards or advertisements.
  // Only use this at existing decoration/hide boundaries; no new observer.
  const NATIVE_PICKER = "form, dialog, [role='dialog'], [role='listbox'], [role='option'], [role='combobox'], [aria-modal='true'], [data-testid*='LorebookPicker' i], [data-testid*='LorebookSelect' i], [data-testid*='LorebookAttach' i], [data-testid*='AttachLorebook' i], [data-testid='PersonaForm-LorebookSection-Picker'], [data-testid^='PersonaForm-LorebookSection-Picker-'], [data-testid='ChoosePersona'], [data-testid='ChoosePersona_index'], [data-testid='ChoosePersona-PersonaOptions']";
  // The chatbot editor's attachment chooser can be an ordinary portal div,
  // not a role=dialog or form. Recognize the actual chooser, not its launch
  // button or the editor's entire form. This is deliberately editor-only:
  // public Explore and the chat Rulebook Discover filter keep their own scope.
  const ATTACH_TESTID = "[data-testid*='Lorebook' i], [data-testid*='Rulebook' i]";
  const ATTACH_SEARCH = "input[type='search'],input[placeholder],input[aria-label],[role='searchbox']";
  const ATTACH_HEADING = /^(?:attach|select|choose)\s+(?:a\s+)?(?:lorebook|rulebook)$/i;
  const ATTACH_OWNED = "#ds-qol-panel,[data-ds-owned='1'],[data-ds-owner='qol'],[id^='ds-']";
  let editorAttachmentRoot = null;
  let lastProtectedAttachment = null;
  let lastAttachmentResultCount = null;
  let attachmentCountSamples = 0;
  function attachmentEditorRoute() {
    const path = normalizedRoutePath();
    return /^\/chatbot\/(?:create(?:\/|$)|edit(?:\/|$)|[^/]+\/edit(?:\/|$))/i.test(path) || /^\/(?:create|create\/chatbot)$/i.test(path) || /^\/group\/(?:create|edit)(?:\/|$)/i.test(path) || /^\/personas?\/(?:create|edit)(?:\/|$)/i.test(path);
  }
  function visibleAttachmentRoot(node) {
    if (!node?.isConnected || node.closest?.("[hidden],[aria-hidden='true'],.hidden") || node.closest?.(ATTACH_OWNED)) return false;
    // Check the candidate (and portal ancestors) without forcing layout.
    for (let el = node; el && el !== document.body; el = el.parentElement) {
      if (el.style?.display === "none" || el.style?.visibility === "hidden") return false;
    }
    return true;
  }
  function hasAttachmentHeading(node) {
    const label = String(node.getAttribute?.("aria-label") || "").trim();
    if (ATTACH_HEADING.test(label)) return true;
    const labelledBy = node.getAttribute?.("aria-labelledby");
    if (labelledBy && labelledBy.split(/\s+/).some(id => ATTACH_HEADING.test(String(document.getElementById(id)?.textContent || "").trim()))) return true;
    return Array.from(node.querySelectorAll?.("h1,h2,h3,h4,[role='heading'],[data-translate-key],p,span,div") || []).some(el => {
      // Plain portal headings are not necessarily semantic HTML. The editor's
      // launch button and selectable result rows are not modal headings.
      if (el.closest?.("button,a,[role='button'],[role='option']")) return false;
      const key = String(el.getAttribute?.("data-translate-key") || "");
      if (/(?:lorebook|rulebook)/i.test(key) && /(?:attach|picker|select)/i.test(key) && /(?:title|heading)/i.test(key)) return true;
      return el.childElementCount === 0 && ATTACH_HEADING.test(String(el.textContent || "").trim());
    });
  }
  function attachmentSearch(input) {
    const label = [input.getAttribute?.("placeholder"),input.getAttribute?.("aria-label"),input.getAttribute?.("data-testid"),input.getAttribute?.("data-translate-key")].join(" ");
    return /(?:lorebook|rulebook)/i.test(label) && /search/i.test(label);
  }
  function validAttachmentCandidate(node) {
    return node && !node.matches?.("body,html,main,form,button,a,input,select,[role='button']") && node.id !== "root" && visibleAttachmentRoot(node);
  }
  function explicitAttachmentModal(node) {
    const key = String(node?.getAttribute?.("data-testid") || "");
    return key === "PersonaForm-LorebookSection-Picker" || /(?:lorebook|rulebook)/i.test(key) && /(?:picker|attach|select)/i.test(key) && /(?:modal|dialog)$/i.test(key);
  }
  function hasChooserControls(node) {
    return node.matches?.("dialog,[role='dialog'],[aria-modal='true']") || Array.from(node.querySelectorAll?.("button,[role='button']") || []).some(button => {
      const key = String(button.getAttribute?.("data-testid") || "") + " " + String(button.querySelector?.("[data-translate-key]")?.getAttribute("data-translate-key") || "");
      return /cancel/i.test(key) || /^(?:cancel|close|attach lorebook|attach rulebook)$/i.test(String(button.textContent || "").trim());
    });
  }
  DS.getNativeEditorAttachmentPicker = function getNativeEditorAttachmentPicker() {
    if (!attachmentEditorRoute()) { editorAttachmentRoot = null; return null; }
    if (editorAttachmentRoot && visibleAttachmentRoot(editorAttachmentRoot) && (explicitAttachmentModal(editorAttachmentRoot) || editorAttachmentRoot.querySelector?.(ATTACH_SEARCH))) return editorAttachmentRoot;
    editorAttachmentRoot = null;
    for (const node of document.querySelectorAll(ATTACH_TESTID)) {
      const key = String(node.getAttribute("data-testid") || "");
      if (!/(?:picker|attach|select|selection)/i.test(key) || !/(?:modal|dialog|picker|selection)/i.test(key) || !validAttachmentCandidate(node)) continue;
      // A named modal also protects the initial loading state before the
      // search field is mounted. Other IDs must describe a real chooser.
      if (explicitAttachmentModal(node) || (node.querySelector?.(ATTACH_SEARCH) && hasChooserControls(node))) return (editorAttachmentRoot = node);
    }
    // Older/plain portals: anchor at the search input and walk only as far as
    // the enclosing chooser (heading + controls). Never climb into the form.
    for (const input of document.querySelectorAll(ATTACH_SEARCH)) {
      if (!visibleAttachmentRoot(input)) continue;
      const explicit = attachmentSearch(input);
      const semantic = input.matches?.("input[type='search'],[role='searchbox']");
      for (let node = input.parentElement, depth = 0; node && depth < 12; node = node.parentElement, depth++) {
        if (node.matches?.("html,body,main,form,[role='main']") || node.id === "root") break;
        if (!validAttachmentCandidate(node)) continue;
        if (!explicit && !semantic && !node.matches?.("dialog,[role='dialog'],[aria-modal='true']")) continue;
        if (hasChooserControls(node) && hasAttachmentHeading(node)) return (editorAttachmentRoot = node);
      }
    }
    return null;
  };
  DS.isNativeEditorAttachmentPickerOpen = () => !!DS.getNativeEditorAttachmentPicker();
  DS.isNativeEditorAttachmentTarget = el => {
    if (!el || !attachmentEditorRoute()) return false;
    const picker = DS.getNativeEditorAttachmentPicker();
    return !!picker && (picker === el || picker.contains(el) || el.contains?.(picker));
  };
  DS.isNativePickerSurface = el => !!el?.closest?.(NATIVE_PICKER) || (!!el && attachmentEditorRoute() && !!DS.getNativeEditorAttachmentPicker()?.contains(el));
  DS.containsNativePickerSurface = el => !!el?.querySelector?.(NATIVE_PICKER) || (!!el && attachmentEditorRoute() && !!el.contains?.(DS.getNativeEditorAttachmentPicker()));

  // Share the existing runtime observer and lanes. Repair only our own hide
  // markers on the chooser/ancestors; never change native visibility or click
  // any native control. No saved attachment IDs or picker contents are read.
  function recordAttachmentResultCount(picker) {
    if (attachmentCountSamples >= 20 || !DS.isDiagnosticTraceActive?.("normal")) return;
    // Numeric native count only; no title, search text, row IDs or response body.
    for (const node of picker.querySelectorAll("p,span,[data-testid*='resultcount' i]")) {
      if (node.childElementCount) continue;
      const m = String(node.textContent || "").trim().match(/^(\d[\d,]*)\s+results?\s+found$/i);
      if (!m) continue;
      const count = Number(m[1].replace(/,/g, ""));
      if (Number.isSafeInteger(count) && count !== lastAttachmentResultCount) {
        lastAttachmentResultCount = count;
        attachmentCountSamples++;
        DS.diagPerformance?.("native-editor-attachment-result-count", { count });
      }
      break;
    }
  }
  // Native character-card PNG import populates controlled fields asynchronously.
  // Never intercept the file or change its values. Let the native form settle
  // before QoL resumes decoration or local auto-capture. No persistent state.
  let nativePngImport=null, nativePngTimer=null, nativePngImportedFormRoute="";
  function pngEditorRoute() { return /^\/(?:chatbot\/(?:create|edit)(?:\/|$)|chatbot\/[^/]+\/edit(?:\/|$)|create(?:\/chatbot)?$)/i.test(normalizedRoutePath()); }
  function finishPngImport() {
    const previous=nativePngImport; nativePngImport=null;
    clearTimeout(nativePngTimer); nativePngTimer=null;
    if(previous && previous.route===location.href && DS.state?.settings?.enabled) {
      DS.diagPerformance?.('native-png-import-quiet-end',{protected:true});
      DS.invalidatePageStateCache?.();
      DS.scheduleRun?.({priority:'both',dirty:'all',source:'native-png-import-settled'});
    }
  }
  DS.nativePngImportQuiet = () => {
    if(!nativePngImport)return false;
    if(!DS.state?.settings?.enabled || nativePngImport.route!==location.href || Date.now()>=nativePngImport.until){finishPngImport();return false;}
    return true;
  };
  function schedulePngResume() {
    clearTimeout(nativePngTimer);
    nativePngTimer=setTimeout(()=>{if(!DS.nativePngImportQuiet())return;schedulePngResume();},Math.max(1,nativePngImport.until-Date.now()));
  }
  function observeNativePngFile(event) {
    const field=event.target;
    if(!DS.state?.settings?.enabled || !pngEditorRoute() || !field?.matches?.('input[type="file"]') || field.closest?.('[data-ds-owned], [id^="ds-"], [class^="ds-"]'))return;
    if(!Array.from(field.files||[]).some(f=>f.type==='image/png'||/\.png$/i.test(f.name||'')))return;
    const now=Date.now();nativePngImportedFormRoute=location.href;nativePngImport={route:location.href,until:now+3000,cap:now+15000};
    DS.diagPerformance?.('native-png-import-quiet-start',{protected:true});schedulePngResume();
  }
  document.addEventListener('change',observeNativePngFile,true);
  document.addEventListener('input',observeNativePngFile,true);
  // Default visibility applies to newly initialized editors, not imported cards.
  DS.nativePngImportedEditor=()=>{if(nativePngImportedFormRoute!==location.href)nativePngImportedFormRoute='';return !!nativePngImportedFormRoute;};
  document.addEventListener('input',event=>{
    if(!DS.nativePngImportQuiet() || !event.target?.matches?.('textarea,input[type="text"],input:not([type]),[contenteditable="true"]') || event.target.closest?.('[data-ds-owned], [id^="ds-"]'))return;
    nativePngImport.until=Math.min(nativePngImport.cap,Math.max(nativePngImport.until,Date.now()+1200));schedulePngResume();
  },true);
  DS.syncNativeEditorAttachmentPicker = function syncNativeEditorAttachmentPicker(observeNativeCount = false) {
    if(DS.nativePngImportQuiet())return true;
    if (!DS.state?.settings?.enabled) { lastProtectedAttachment = null; return false; }
    const picker = DS.getNativeEditorAttachmentPicker();
    const previous = lastProtectedAttachment;
    if (picker === previous) {
      if (picker && observeNativeCount) recordAttachmentResultCount(picker);
      return !!picker;
    }
    lastProtectedAttachment = picker;
    lastAttachmentResultCount = null;
    attachmentCountSamples = 0;
    if (picker) {
      const targets = [picker, ...picker.querySelectorAll("[data-ds-hidden='1'],.ds-hidden,.ds-dimmed")];
      for (let el = picker.parentElement; el && el !== document.documentElement; el = el.parentElement) targets.push(el);
      for (const el of targets) {
        if (el.hasAttribute("data-ds-hidden") || el.classList.contains("ds-hidden") || el.classList.contains("ds-dimmed")) DS.unhideElement?.(el);
      }
      DS.runtimeLog?.("info", "native-attachment-picker", "Native editor attachment chooser protected");
      DS.diagPerformance?.("native-editor-attachment-picker-open", { protected: true });
      if (observeNativeCount) recordAttachmentResultCount(picker);
    } else if (previous) {
      DS.runtimeLog?.("info", "native-attachment-picker", "Native editor attachment chooser closed; QoL tools resumed");
      DS.diagPerformance?.("native-editor-attachment-picker-closed", { protected: false });
      DS.scheduleRun?.({ priority: "both", dirty: "all", source: "native-attachment-picker-closed" });
    }
    return !!picker;
  };

  DS.invalidatePageStateCache = function invalidatePageStateCache() {
    DS.nativePngImportedEditor?.();
    pageStateCacheHref = "";
    pageStateCache = null;
    stablePageElements.clear();
  };

  DS.getPageState = function getPageState(options = {}) {
    const href = String(location.href || "");
    if (!options.refresh && pageStateCache && pageStateCacheHref === href) return pageStateCache;

    const path = normalizedRoutePath();
    const singleChatMatch = path.match(/^\/chat\/([^/?#]+)(?:\/([^/?#]+))?/i);
    const storyModeMatch = path.match(/^\/story\/([^/?#]+)(?:\/([^/?#]+))?/i);
    const lorebookExplore = path === "/lorebooks/explore" || path.startsWith("/lorebooks/explore/");
    const rulebookExplore = path === "/rulebooks/explore" || path.startsWith("/rulebooks/explore/");
    const rulebookEditor = path === "/rulebooks/editor" || path.startsWith("/rulebooks/editor/") || path === "/rulebooks/create";
    const groupEditor = /^\/group\/(?:create|edit)(?:\/|$)/i.test(path);
    const myCreationsGroups = path === "/my-creations/groups" || path.startsWith("/my-creations/groups/");
    const rulebookMatch = path.match(/^\/rulebook\/([^/?#]+)/i);
    const botEditor = /^\/chatbot\/(?:create(?:\/|$)|edit(?:\/|$)|[^/]+\/edit(?:\/|$))/i.test(path);
    const botProfileMatch = !botEditor ? path.match(/^\/chatbot\/([^/?#]+)/i) : null;
    const lorebookEditor = /^\/lorebook\/(?:create(?:\/|$)|edit(?:\/|$)|[^/]+\/edit(?:\/|$))/i.test(path);
    const lorebookMatch = path.match(/^\/lorebook\/([^/?#]+)/i);
    const chatsPage = path === "/chats" || path.startsWith("/chats/");
    const chatRoot = path === "/chat";
    const favoriteBots = path === "/favorite-bots" || path.startsWith("/favorite-bots/");
    const publicCreator = /^\/creator\/[^/]+(?:\/|$)/i.test(path);
    const myCreationsChatbots = path === "/my-creations/chatbots" || path.startsWith("/my-creations/chatbots/");
    const myCreationsLorebooks = path === "/my-creations/lorebooks" || path.startsWith("/my-creations/lorebooks/");
    const myCreationsRulebooks = path === "/my-creations/rulebooks" || path.startsWith("/my-creations/rulebooks/");
    const personaPage = /^\/(?:persona|personas)(?:\/|$)/i.test(path);
    const home = path === "/";
    const singleChat = !!singleChatMatch;
    const chatList = chatsPage || chatRoot;
    const botProfile = !!botProfileMatch;
    const lorebookPage = path === "/lorebook" || path.startsWith("/lorebook/") || lorebookExplore || myCreationsLorebooks;
    const rulebookPage = path === "/rulebook" || path.startsWith("/rulebook/") || path === "/rulebooks" || path.startsWith("/rulebooks/") || myCreationsRulebooks;

    let routeType = "other";
    if (singleChat) routeType = "chat";
    else if (storyModeMatch) routeType = "story";
    else if (chatList) routeType = "chat-list";
    else if (botEditor) routeType = "bot-editor";
    else if (lorebookEditor) routeType = "lorebook-editor";
    else if (rulebookEditor) routeType = "rulebook-editor";
    else if (groupEditor) routeType = "group-editor";
    else if (myCreationsGroups) routeType = "group-listing";
    else if (lorebookExplore) routeType = "lorebook-explore";
    else if (rulebookExplore) routeType = "rulebook-explore";
    else if (lorebookMatch) routeType = "lorebook-public";
    else if (rulebookMatch) routeType = "rulebook-public";
    else if (botProfile) routeType = "bot-profile";
    else if (myCreationsChatbots) routeType = "creator-listing";
    else if (myCreationsLorebooks || path === "/lorebook") routeType = "lorebook-listing";
    else if (myCreationsRulebooks || path === "/rulebook" || path === "/rulebooks") routeType = "rulebook-listing";
    else if (personaPage) routeType = "persona";
    else if (home || favoriteBots || publicCreator || /^\/(?:search|discover|recommended(?:-bots)?|trending)(?:\/|$)/i.test(path)) routeType = "listing";

    pageStateCacheHref = href;
    pageStateCache = {
      href,
      path,
      routeType,
      isHome: home,
      isChatsPage: chatsPage,
      isChatRootPage: chatRoot,
      isChatListPage: chatList,
      isSingleChatPage: singleChat,
      chatId: singleChatMatch?.[1] || "",
      conversationId: singleChatMatch?.[2] || "",
      isStoryModePage: !!storyModeMatch,
      storyBotId: storyModeMatch?.[1] || "",
      storyId: storyModeMatch?.[2] || "",
      isBotEditor: botEditor,
      isBotProfilePage: botProfile,
      botId: botProfileMatch?.[1] || "",
      isLorebookEditor: lorebookEditor,
      isLorebookPage: lorebookPage,
      isLorebookExplorePage: lorebookExplore,
      lorebookId: lorebookMatch?.[1] && !["create", "edit"].includes(String(lorebookMatch[1]).toLowerCase()) ? lorebookMatch[1] : "",
      isRulebookEditor: rulebookEditor,
      isGroupEditor: groupEditor,
      isMyCreationsGroupsPage: myCreationsGroups,
      isRulebookPage: rulebookPage,
      isRulebookExplorePage: rulebookExplore,
      rulebookId: rulebookMatch?.[1] || "",
      isFavoriteBotsPage: favoriteBots,
      isPublicCreatorPage: publicCreator,
      isSubscribePage: path === "/subscribe" || path.startsWith("/subscribe/"),
      isMyCreationsChatbotsPage: myCreationsChatbots,
      isMyCreationsLorebooksPage: myCreationsLorebooks,
      isMyCreationsRulebooksPage: myCreationsRulebooks,
      isPersonaPage: personaPage,
      // Rulebooks are still early beta. Keep them out of the generic creator
      // runtime until dedicated Rulebook tooling exists, while still exposing
      // route flags so unrelated scanners can explicitly stay quiet there.
      isCreatorPage: botEditor || lorebookEditor || myCreationsChatbots || myCreationsLorebooks
    };
    return pageStateCache;
  };

  DS.getStablePageElement = function getStablePageElement(key, selector, root = document) {
    const cacheKey = String(key || selector || "");
    if (!cacheKey || !selector || !root?.querySelector) return null;
    const route = DS.getPageState?.().href || String(location.href || "");
    const cached = stablePageElements.get(cacheKey);
    if (cached?.route === route && cached.element?.isConnected) return cached.element;
    let element = null;
    try { element = root.querySelector(selector); } catch {}
    stablePageElements.set(cacheKey, { route, element });
    return element;
  };

  DS.isHomePage = () => !!DS.getPageState().isHome;
  DS.isChatsPage = () => !!DS.getPageState().isChatsPage;
  DS.isChatRootPage = () => !!DS.getPageState().isChatRootPage;
  DS.isChatListPage = () => !!DS.getPageState().isChatListPage;
  DS.isSingleChatPage = () => !!DS.getPageState().isSingleChatPage;
  DS.isStoryModePage = () => !!DS.getPageState().isStoryModePage;
  DS.isBotProfilePage = () => !!DS.getPageState().isBotProfilePage;
  DS.isFavoriteBotsPage = () => !!DS.getPageState().isFavoriteBotsPage;
  DS.isSubscribePage = () => !!DS.getPageState().isSubscribePage;
  DS.isMyCreationsChatbotsPage = () => !!DS.getPageState().isMyCreationsChatbotsPage;
  DS.isMyCreationsLorebooksPage = () => !!DS.getPageState().isMyCreationsLorebooksPage;
  DS.isMyCreationsRulebooksPage = () => !!DS.getPageState().isMyCreationsRulebooksPage;
  DS.isMyCreationsPage = () => {
    const page = DS.getPageState();
    return !!(page.isMyCreationsChatbotsPage || page.isMyCreationsLorebooksPage || page.isMyCreationsRulebooksPage);
  };
  DS.isLorebookPage = () => !!DS.getPageState().isLorebookPage;
  DS.isLorebookExplorePage = () => !!DS.getPageState().isLorebookExplorePage;
  DS.isRulebookPage = () => !!DS.getPageState().isRulebookPage;
  DS.isRulebookExplorePage = () => !!DS.getPageState().isRulebookExplorePage;
  DS.isGroupEditor = () => !!DS.getPageState().isGroupEditor;
  DS.isRulebookEditor = () => !!DS.getPageState().isRulebookEditor;

  DS.chatIdFromHref = function chatIdFromHref(href) {
    try {
      const url = new URL(href, location.origin);
      const match = url.pathname.match(/^\/chat\/([^/?#]+)/i);
      return match ? match[1] : null;
    } catch {
      return null;
    }
  };

  // /chat/<character>/<conversation> is the real persisted chat scope.
  // The first segment is the character id, so using it alone makes local
  // per-chat tools leak state into every conversation with the same bot.
  // Fresh unsaved chats do not have the second segment yet; give those a
  // temporary page-session scope and expose it for a one-time handoff once
  // SpicyChat creates the conversation id.
  let draftChatScopeHref = "";
  let draftChatScopeBotId = "";
  let draftChatScopeKey = "";
  const recentDraftScopeByBot = new Map();

  DS.getCurrentChatScope = function getCurrentChatScope() {
    const page = DS.getPageState?.() || {};
    if (!page.isSingleChatPage || !page.chatId) return null;

    const botId = String(page.chatId || "").trim();
    const conversationId = String(page.conversationId || "").trim();
    if (!botId) return null;

    if (conversationId) {
      const draftKey = recentDraftScopeByBot.get(botId) || "";
      // Force a new temporary key if the user later starts another fresh chat
      // with this same bot at /chat/<character>.
      draftChatScopeHref = `persisted:${String(location.href || "")}`;
      return {
        key: `conversation:${conversationId}`,
        botId,
        conversationId,
        persisted: true,
        legacyKey: botId,
        draftKey
      };
    }

    const href = String(location.href || "");
    if (!draftChatScopeKey || draftChatScopeBotId !== botId || draftChatScopeHref !== href) {
      draftChatScopeKey = `draft:${botId}:${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
      draftChatScopeBotId = botId;
      draftChatScopeHref = href;
      recentDraftScopeByBot.set(botId, draftChatScopeKey);
    }

    return {
      key: draftChatScopeKey,
      botId,
      conversationId: "",
      persisted: false,
      legacyKey: botId,
      draftKey: draftChatScopeKey
    };
  };

  DS.botIdFromHref = function botIdFromHref(href) {
    if (!href) return null;

    const chatId = DS.chatIdFromHref?.(href);
    if (chatId) return chatId;

    try {
      const url = new URL(href, location.origin);
      const match = url.pathname.match(/^\/chatbot\/([^/?#]+)/i);
      if (match) {
        const value = String(match[1] || "").trim();
        if (["create", "edit"].includes(value.toLowerCase())) return null;
        return value || null;
      }

      // Some compact/WebView listing builds keep the character id in a query
      // parameter even when the visible card link itself is not /chatbot/<id>.
      // Accept only UUID-like values so generic ?id= pagination/search values
      // cannot be mistaken for chatbot ids.
      for (const key of ["chatbotId", "characterId", "botId", "chatbot_id", "character_id"]) {
        const value = String(url.searchParams.get(key) || "").trim();
        if (/^[0-9a-f]{8}-[0-9a-f-]{20,}$/i.test(value)) return value;
      }
      return null;
    } catch {
      return null;
    }
  };

  function botIdentityFromRawValue(value) {
    const text = String(value || "").trim();
    if (!text) return "";
    const fromHref = DS.botIdFromHref?.(text) || DS.chatIdFromHref?.(text);
    if (fromHref) return String(fromHref).trim();
    const direct = text.match(/(?:^|[^0-9a-f])([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:[^0-9a-f]|$)/i);
    return direct?.[1] || "";
  }

  DS.cardBotIdentityCandidates = function cardBotIdentityCandidates(card, anchor = null) {
    const ids = [];
    const seen = new Set();
    const add = value => {
      const id = botIdentityFromRawValue(value);
      const key = String(id || "").trim().toLowerCase();
      if (!key || seen.has(key)) return;
      seen.add(key);
      ids.push(String(id).trim());
    };

    add(anchor?.href || anchor?.getAttribute?.("href"));
    add(anchor?.getAttribute?.("data-href"));

    const root = card || anchor;
    if (!root?.querySelectorAll) return ids;

    for (const link of root.querySelectorAll("a[href], [data-href]")) {
      add(link.getAttribute?.("href") || link.href);
      add(link.getAttribute?.("data-href"));
    }

    // Android/WebView builds have occasionally moved the id off the anchor and
    // onto the card/wrapper. Keep this intentionally narrow to identity-looking
    // attributes instead of scanning every text node on the card.
    const identityNodes = [root, ...root.querySelectorAll("[data-bot-id], [data-chatbot-id], [data-character-id], [data-chat-id], [data-id]")];
    for (const node of identityNodes) {
      for (const name of ["data-bot-id", "data-chatbot-id", "data-character-id", "data-chat-id", "data-id", "id"]) {
        add(node.getAttribute?.(name));
      }
      const dataset = node.dataset || {};
      for (const [key, value] of Object.entries(dataset)) {
        if (!/(?:bot|chatbot|character|chat).*id|^id$/i.test(key)) continue;
        add(value);
      }
    }

    return ids;
  };

  DS.realClick = function realClick(el, options = {}) {
    if (!el) return false;
    // Only QoL's synthetic helper is guarded; user clicks remain native.
    if (DS.isNativeEditorAttachmentPickerOpen?.()) return false;

    if (options?.scroll === true) {
      try {
        el.scrollIntoView({
          block: "center",
          inline: "center"
        });
      } catch {}
    }

    try {
      el.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          cancelable: true
        })
      );

      el.dispatchEvent(
        new MouseEvent("mousedown", {
          bubbles: true,
          cancelable: true
        })
      );

      el.dispatchEvent(
        new MouseEvent("mouseup", {
          bubbles: true,
          cancelable: true
        })
      );

      el.dispatchEvent(
        new PointerEvent("pointerup", {
          bubbles: true,
          cancelable: true
        })
      );
    } catch {}

    el.click();
    return true;
  };

  DS.hideElement = function hideElement(el, reason = "") {
    if (!el) return;
    if (DS.isNativeEditorAttachmentTarget?.(el)) return;

    // Optional interface cleanup must never hide native chat history or one
    // of its ancestors. A broad promotional/sidebar selector can otherwise
    // hide the whole conversation with the shared .ds-hidden class.
    // Check only at the point where an optional feature requests a hide;
    // don't add observers, scans or automatic history repairs.
    if ((DS.isSingleChatPage?.() || /^\/(?:[a-z]{2}\/)?chat\/[^/]+/i.test(String(location.pathname || ""))) &&
        el instanceof Element &&
        // #root and the native chat's main region must remain accessible even
        // before React mounts the first message. Otherwise a broad selector
        // could hide a still-loading chat and the later messages would inherit
        // that hidden ancestor. Respect intentional small-control hides.
        (el.matches?.("#root,main,[role='main'],[data-testid='ChatMessages']") ||
         el.matches?.("div[id^='message-']") ||
         el.querySelector?.("div[id^='message-'],textarea[placeholder*='Message'],[data-testid='ChatV2MessageBox-Textarea-Input']"))) {
      const perf = DS.state?.runtimePerformance;
      if (perf) perf.preventedChatContainerHides = Number(perf.preventedChatContainerHides || 0) + 1;
      return;
    }

    const wantedReason = String(reason || "");
    if (el.dataset.dsHidden !== "1") el.dataset.dsHidden = "1";
    if (el.dataset.dsReason !== wantedReason) el.dataset.dsReason = wantedReason;
    if (!el.classList.contains("ds-hidden")) el.classList.add("ds-hidden");
  };

  DS.unhideElement = function unhideElement(el) {
    if (!el) return;

    const hasHiddenClass = el.classList.contains("ds-hidden");
    const hasDimmedClass = el.classList.contains("ds-dimmed");
    const hasHiddenState = el.hasAttribute("data-ds-hidden");
    const hasReason = el.hasAttribute("data-ds-reason");
    if (!hasHiddenClass && !hasDimmedClass && !hasHiddenState && !hasReason) return;

    if (hasHiddenClass) el.classList.remove("ds-hidden");
    if (hasDimmedClass) el.classList.remove("ds-dimmed");
    if (hasHiddenState) delete el.dataset.dsHidden;
    if (hasReason) delete el.dataset.dsReason;
  };

  DS.setAttributeIfChanged = function setAttributeIfChanged(el, name, value) {
    if (!el || !name) return false;
    const wanted = String(value ?? "");
    if (el.getAttribute(name) === wanted) return false;
    el.setAttribute(name, wanted);
    return true;
  };

  DS.setDatasetIfChanged = function setDatasetIfChanged(el, key, value) {
    if (!el?.dataset || !key) return false;
    const wanted = String(value ?? "");
    if (el.dataset[key] === wanted) return false;
    el.dataset[key] = wanted;
    return true;
  };

  DS.setTextIfChanged = function setTextIfChanged(el, value) {
    if (!el) return false;
    const wanted = String(value ?? "");
    if (el.textContent === wanted) return false;
    el.textContent = wanted;
    return true;
  };

  DS.setClassState = function setClassState(el, className, enabled) {
    if (!el || !className) return false;
    const has = el.classList.contains(className);
    if (!!enabled === has) return false;
    el.classList.toggle(className, !!enabled);
    return true;
  };

  // Shared MutationObserver guard. Several QoL features watch broad SpicyChat
  // subtrees, and without a common ownership check one feature can wake another
  // simply by adding/updating its own controls. Keep this intentionally
  // conservative: it only classifies nodes that are explicitly QoL-owned.
  DS.isQolOwnedNode = function isQolOwnedNode(node) {
    const el = node instanceof Element ? node : node?.parentElement;
    if (!el) return false;
    // CSS decoration on a *native* React message/card never gives QoL
    // ownership of that node or its children. Otherwise streaming tokens and
    // toolbar remounts can be wrongly discarded as "QoL-only" mutations.
    const ownedRootSelector = [
      "[data-ds-owned='1']", "[data-ds-owner='qol']",
      "[id^='ds-']", "#ds-qol-panel", "#ds-chat-export-modal",
      ".ds-qol-swipe-jump", ".ds-message-quick-actions",
      ".ds-message-quick-action", ".ds-message-bookmark-button",
      ".ds-generation-metadata", ".ds-translation-output",
      ".ds-rp-repair-toggle", ".ds-rp-repair-output"
    ].join(",");
    return !!el.closest?.(ownedRootSelector);
  };

  DS.mutationIsQolOnly = function mutationIsQolOnly(mutation) {
    if (!mutation) return false;
    const target = mutation.target instanceof Element ? mutation.target : mutation.target?.parentElement;
    const nodes = [...(mutation.addedNodes || []), ...(mutation.removedNodes || [])];

    // QoL decorates *native* listing grids/cards with ds-* classes. A React
    // insertion into one of those elements remains a native mutation, even
    // when its parent has ds-grid-dense or ds-listing-card-lite. Otherwise a
    // refreshed blocked card can bypass the observer's re-hide pass entirely.
    if (mutation.type === "childList" && nodes.some(node =>
      node instanceof Element && (
        node.matches?.('[data-testid="CharacterCard"], a[aria-label^="chat-with-"][href*="/chat/"]') ||
        node.querySelector?.('[data-testid="CharacterCard"], a[aria-label^="chat-with-"][href*="/chat/"]')
      )
    )) return false;

    if (target && DS.isQolOwnedNode(target)) return true;
    if (!nodes.length) return false;
    return nodes.every(node => DS.isQolOwnedNode(node));
  };

  DS.mutationsHaveNativeChanges = function mutationsHaveNativeChanges(mutations) {
    return Array.from(mutations || []).some(mutation => !DS.mutationIsQolOnly?.(mutation));
  };

  DS.searchableTextForMatching = function searchableTextForMatching(value) {
    let text = "";

    try {
      text = typeof DS.normalizeTextForMatching === "function"
        ? DS.normalizeTextForMatching(value, { stripDecorativeSymbols: true })
        : String(value || "");
    } catch {
      text = String(value || "");
    }

    return text
      .toLowerCase()
      .replace(/[’']/g, "")
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
  };

  DS.matchesSearchTerm = function matchesSearchTerm(text, term) {
    const haystack = DS.searchableTextForMatching(text);
    const needle = DS.searchableTextForMatching(term);

    if (!haystack || !needle) return false;

    return ` ${haystack} `.includes(` ${needle} `);
  };

  DS.unhideAllDragonScriptElements = function unhideAllDragonScriptElements(reasonPrefix = "") {
    DS.qsa('[data-ds-hidden="1"]').forEach(el => {
      const reason = String(el.dataset.dsReason || "");

      if (reasonPrefix && !reason.startsWith(reasonPrefix)) {
        return;
      }

      DS.unhideElement(el);
    });

    DS.qsa('.ds-dimmed').forEach(el => {
      if (!el.dataset.dsHidden) {
        el.classList.remove("ds-dimmed");
      }
    });

    // Compact-listing mode adds this helper class only to card grids. Always
    // remove any stale markers when QoL is disabled so a past bad match can
    // never keep SpicyChat's outer app grid in a squeezed/reordered state.
    DS.qsa('.ds-grid-dense').forEach(el => el.classList.remove('ds-grid-dense'));
  };

})();
}
