if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";

  try {
    if (new URLSearchParams(location.search || "").get("dsQolRecommendationWorker") === "1") return;
  } catch {}

  const DS = window.DragonScriptQoL;
  const CHAT_IMPORT_STATE_KEY = "dsQolChatImportState";
  const CHAT_IMPORT_PROGRESS_KEY = "dsQolChatImportProgressV1";
  const CHAT_IMPORT_CHECKPOINT_PAGES = 4; // 100 conversations at 25 per page
  const CHAT_IMPORT_CHECKPOINT_MS = 30_000;
  const BOT_STATUS_IGNORED_KEY = "botStatusIgnoredIdsV1";
  let ignoredBotIds = new Set();

  function setIgnoredBotIds(value) {
    ignoredBotIds = new Set(
      (Array.isArray(value) ? value : [])
        .map(id => String(id || "").trim().toLowerCase())
        .filter(id => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))
    );
  }

  function isIgnoredBotId(idValue) {
    return ignoredBotIds.has(String(idValue || "").trim().toLowerCase());
  }

  async function refreshIgnoredBotIds() {
    const stored = await localStorageGet([BOT_STATUS_IGNORED_KEY]);
    setIgnoredBotIds(stored?.[BOT_STATUS_IGNORED_KEY]);
    return ignoredBotIds;
  }

  function localStorageGet(keys) {
    return new Promise(resolve => {
      try {
        chrome.storage.local.get(keys, result => resolve(result || {}));
      } catch {
        resolve({});
      }
    });
  }

  function localStorageSet(values) {
    return new Promise(resolve => {
      try {
        chrome.storage.local.set(values || {}, () => resolve(!chrome.runtime.lastError));
      } catch {
        resolve(false);
      }
    });
  }

  function normalizeChatImportState(value) {
    const raw = value && typeof value === "object" ? value : {};
    return {
      version: 1,
      fullImportCompletedAt: Math.max(0, Number(raw.fullImportCompletedAt || 0) || 0),
      lastRefreshAt: Math.max(0, Number(raw.lastRefreshAt || 0) || 0),
      lastFullConversationCount: Math.max(0, Number(raw.lastFullConversationCount || 0) || 0),
      lastRefreshConversationCount: Math.max(0, Number(raw.lastRefreshConversationCount || 0) || 0)
    };
  }

  async function readChatImportState() {
    const stored = await localStorageGet([CHAT_IMPORT_STATE_KEY]);
    const state = normalizeChatImportState(stored?.[CHAT_IMPORT_STATE_KEY]);
    DS.state.chatImportBaselineReady = !!state.fullImportCompletedAt;
    DS.state.chatImportState = state;
    return state;
  }

  async function writeChatImportState(patch = {}) {
    const current = normalizeChatImportState(DS.state.chatImportState);
    const next = normalizeChatImportState({ ...current, ...patch });
    DS.state.chatImportState = next;
    DS.state.chatImportBaselineReady = !!next.fullImportCompletedAt;
    await localStorageSet({ [CHAT_IMPORT_STATE_KEY]: next });
    return next;
  }

  async function readChatImportProgress() {
    const saved = (await localStorageGet([CHAT_IMPORT_PROGRESS_KEY]))?.[CHAT_IMPORT_PROGRESS_KEY];
    if (!saved || saved.version !== 1 || !["running", "paused"].includes(saved.phase)) return null;
    if (typeof saved.cursor !== "string" || !/^([0-9a-f-]{36})?$/i.test(saved.cursor)) return null;
    return saved;
  }

  async function saveChatImportProgress(state, phase = "running") {
    // Save a small cursor only after metadata and the optional Chat Index have
    // been committed. A crash between saves will replay a few rows, never skip
    // unsaved rows. Existing per-bot/chat deduplication makes replays safe.
    if (state.dirty) {
      await flushConfirmedOpenedImports();
      state.dirty = false;
    }
    await DS.chatIndexCheckpoint?.();
    const payload = {
      version: 1, phase, cursor: String(state.cursor || ""),
      apiPages: Number(state.apiPages || 0),
      conversationsImported: Number(state.conversationsImported || 0),
      newConversationsSeen: Number(state.newConversationsSeen || 0),
      refreshMode: !!state.refreshMode,
      forceFullRescan: !!state.forceFullRescan,
      updatedAt: Date.now()
    };
    if (!(await localStorageSet({ [CHAT_IMPORT_PROGRESS_KEY]: payload }))) throw new Error("Could not save the chat importer checkpoint");
    state.lastCheckpointAt = Date.now();
    state.lastCheckpointPage = state.apiPages;
  }

  function conversationIdFromUrl(value) {
    const match = String(value || "").match(/\/chat\/[^/?#]+\/([0-9a-f-]{20,})(?:[/?#]|$)/i);
    return match?.[1] ? String(match[1]).toLowerCase() : "";
  }

  function knownConversationIds() {
    const ids = new Set();
    const meta = DS.state.openedChatMeta && typeof DS.state.openedChatMeta === "object" ? DS.state.openedChatMeta : {};
    for (const entry of Object.values(meta)) {
      const urls = [entry?.chatUrl, ...(Array.isArray(entry?.chatUrls) ? entry.chatUrls : [])];
      for (const url of urls) {
        const id = conversationIdFromUrl(url);
        if (id) ids.add(id);
      }
    }
    return ids;
  }

  async function acquireBackgroundJob(jobType, meta = {}) {
    const started = Date.now();
    const result = await sendBackgroundMessage({
      type: "DS_BACKGROUND_JOB_ACQUIRE",
      jobType: String(jobType || "generic"),
      maxHoldMs: Math.max(1000, Number(meta.maxHoldMs || 30000)),
      detail: meta.detail || ""
    });
    return {
      ok: !!result?.ok,
      leaseId: String(result?.leaseId || ""),
      waitMs: Math.max(0, Number(result?.waitMs || (Date.now() - started)) || 0)
    };
  }

  async function releaseBackgroundJob(leaseId) {
    if (!leaseId) return false;
    const result = await sendBackgroundMessage({ type: "DS_BACKGROUND_JOB_RELEASE", leaseId });
    return !!result?.ok;
  }

  function isChatListPage() {
    if (typeof DS.isChatListPage === "function") {
      return DS.isChatListPage();
    }

    return (
      location.pathname === "/chat" ||
      location.pathname === "/chat/" ||
      location.pathname === "/chats" ||
      location.pathname === "/chats/"
    );
  }

  function sendBackgroundMessage(message) {
    return new Promise(resolve => {
      try {
        chrome.runtime.sendMessage(message, response => {
          try { void chrome.runtime.lastError; } catch {}
          resolve(response || null);
        });
      } catch {
        resolve(null);
      }
    });
  }

  function loadAllState() {
    if (!DS.state.loadAllChats) {
      DS.state.loadAllChats = {
        running: false,
        cancel: false,
        stepping: false,
        clicked: 0,
        importedTotal: 0,
        noChange: 0,
        lastBeforeLinks: 0,
        userStarted: false,
        mode: "",
        apiPages: 0,
        conversationsImported: 0,
        cursor: "",
        dirty: false,
        statusText: "",
        statusVisibleUntil: 0,
        refreshMode: false,
        forceFullRescan: false,
        knownConversationIds: new Set(),
        refreshBoundaryReached: false,
        newConversationsSeen: 0,
        lastCheckpointAt: 0,
        lastCheckpointPage: 0,
        diagRunToken: null
      };
    }

    return DS.state.loadAllChats;
  }


  function cleanMetaText(value) {
    return String(value || "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function canonicalConversationImage(value) {
    const raw = String(value || "").trim();
    if (!raw) return "";
    if (/^https?:\/\//i.test(raw)) {
      return raw.replace(/^https:\/\/(?:www\.)?spicychat\.ai\/avatars\//i, "https://cdn.nd-api.com/avatars/");
    }
    if (/^(?:\/)?avatars\//i.test(raw)) {
      return `https://cdn.nd-api.com/${raw.replace(/^\/+/, "")}`;
    }
    return raw;
  }

  function conversationMessageText(message) {
    if (!message || typeof message !== "object") return "";
    const direct = message.content ?? message.text ?? message.message ?? message.value ?? "";
    if (typeof direct === "string") return cleanMetaText(direct).slice(0, 4000);
    if (Array.isArray(direct)) {
      return cleanMetaText(direct.map(item => typeof item === "string" ? item : (item?.text || item?.content || "")).join(" ")).slice(0, 4000);
    }
    return "";
  }

  function exactConversationUrl(botId, conversationId) {
    if (!botId) return "";
    return conversationId
      ? `${location.origin}/chat/${encodeURIComponent(botId)}/${encodeURIComponent(conversationId)}`
      : `${location.origin}/chat/${encodeURIComponent(botId)}`;
  }

  function confirmedApiRow(row) {
    const count = row?.num_user_messages ?? row?.user_message_count ?? row?.user_messages_count;
    if (Number.isSafeInteger(Number(count)) && Number(count) > 0) return true;
    const last = row?.last_text_message || row?.last_message;
    return last?.role === 'user' && /^[0-9a-f-]{36}$/i.test(String(last?.id || ''));
  }
  const pendingOpenedImports = new Map();
  function importConversationApiRows(rows) {
    let added=0, conversations=0, metadataChanged=false;
    for (const row of Array.isArray(rows)?rows:[]) {
      const character=row?.character||{}, id=String(row?.character_id||character.id||'').toLowerCase();
      if(!/^[0-9a-f-]{36}$/.test(id)||isIgnoredBotId(id))continue;
      conversations++;
      if(!confirmedApiRow(row)){openedLifecycleCount('unresolved');continue;}
      const conversationId=String(row?.id||'').toLowerCase();
      const meta={id,name:cleanMetaText(character.name||''),image:canonicalConversationImage(character.avatar_url||character.avatar||character.image||''),description:cleanMetaText(character.description||character.title||''),chatUrl:exactConversationUrl(id,conversationId),profileUrl:`${location.origin}/chatbot/${id}`,userMessageCount:Math.max(1,Number(row?.num_user_messages??row?.user_message_count??row?.user_messages_count)||0)};
      if(DS.isBlockedForOpenedHistory?.(id,meta))continue;
      if(DS.state.openedChatMeta?.[id]?.hasConfirmedUserMessage===true||pendingOpenedImports.has(id))continue;
      if(!DS.state.openedChats.has(id))added++;
      pendingOpenedImports.set(id,{id,evidence:'history',meta});metadataChanged=true;
    }
    return {added,conversations,metadataChanged};
  }
  async function flushConfirmedOpenedImports(){
    if(!pendingOpenedImports.size)return;
    const rows=[...pendingOpenedImports.values()];
    for(let offset=0;offset<rows.length;offset+=100){const batch=rows.slice(offset,offset+100);const result=await promoteOpenedRows(batch);if(!result?.ok)throw Error('Could not save confirmed Opened entries');for(const r of batch)pendingOpenedImports.delete(r.id);}
  }

  function getCardCreator(card) {
    const anchor = card?.querySelector?.("a[href*='/creator/']");
    const text = cleanMetaText(anchor?.textContent || "");
    if (text) return text.startsWith("@") ? text : `@${text}`;

    const href = anchor?.getAttribute?.("href") || "";
    const match = href.match(/\/creator\/([^/?#]+)/i);
    return match?.[1] ? `@${decodeURIComponent(match[1])}` : "";
  }

  function getCardDescription(card) {
    const direct = DS.getCardDescriptionText?.(card);
    if (cleanMetaText(direct)) return cleanMetaText(direct);

    const title = cleanMetaText(DS.getCardTitle?.(card));
    const pieces = DS.qsa("p, span", card)
      .map(el => cleanMetaText(el.textContent))
      .filter(Boolean)
      .filter(text => text !== title)
      .filter(text => !/^@/.test(text))
      .filter(text => !/^\d+$/.test(text))
      .sort((a, b) => b.length - a.length);

    return pieces.find(text => text.length > 35) || "";
  }

  function getCurrentChatHeaderMeta(id) {
    const name = cleanMetaText(
      DS.qs?.("a[aria-label='chatbot-profile'] h1")?.textContent ||
      DS.qs?.("h1")?.textContent ||
      DS.getCurrentBotName?.() ||
      id
    );
    const creatorLink = DS.qs?.("a[aria-label='creator-profile'], a[href*='/creator/']");
    const creatorText = cleanMetaText(creatorLink?.textContent || "");
    const creator = creatorText ? (creatorText.startsWith("@") ? creatorText : `@${creatorText}`) : "";
    const image = DS.qs?.("a[aria-label='chatbot-profile'] img, img[alt]")?.currentSrc ||
      DS.qs?.("a[aria-label='chatbot-profile'] img, img[alt]")?.src ||
      "";

    return {
      id,
      name,
      image,
      creator,
      chatUrl: `${location.origin}/chat/${id}`,
      profileUrl: `${location.origin}/chatbot/${id}`,
      savedAt: Date.now()
    };
  }

  function saveOpenedMetaFromCard(id, card, anchor, preparedMeta = null) {
    if (!id) return;

    const base = preparedMeta || DS.makeBotMeta?.({ id, card, anchor }) || {};
    DS.saveOpenedChatMeta?.(id, {
      ...base,
      id,
      name: base.name || DS.getCardTitle?.(card) || id,
      image: base.image || DS.getCardImageUrl?.(card) || "",
      creator: base.creator || getCardCreator(card),
      // /chat and /chats cards show the latest conversation message in the
      // same visual area that normal discovery cards use for descriptions.
      // Keep that preview separate so it can never become the bot description.
      description: "",
      lastMessagePreview: getCardDescription(card),
      chatUrl: base.chatUrl || (id ? `${location.origin}/chat/${id}` : anchor?.href || ""),
      profileUrl: base.profileUrl || (id ? `${location.origin}/chatbot/${id}` : ""),
      savedAt: base.savedAt || Date.now(),
      cardMetaCaptured: true
    });
  }

  function updateLoadAllButton() {
    const button = document.getElementById("ds-qol-load-all-chats");
    const progress = document.getElementById("ds-qol-load-all-status");
    const state = loadAllState();

    if (button) {
      button.disabled = !!state.running && state.mode !== "api";
      const baselineReady = !!DS.state.chatImportBaselineReady;
      const idleLabel = baselineReady ? "Refresh API" : "Import via API";
      DS.setTextIfChanged?.(button, state.running ? "Stop loading" : idleLabel);
      button.setAttribute("aria-busy", state.running ? "true" : "false");
      button.title = state.running
        ? "QoL is importing conversations through SpicyChat's API. The visible chat cards stay small for performance."
        : baselineReady
          ? "Fetch only the newest conversation pages until QoL reaches already-known chat history."
          : "Import all conversations through SpicyChat's API without mounting thousands of extra chat cards.";
    }

    const fullRescan = document.getElementById("ds-qol-full-rescan-chats");
    if (fullRescan) {
      const show = !!DS.state.chatImportBaselineReady && !state.running;
      fullRescan.style.display = show ? "inline-flex" : "none";
      fullRescan.disabled = !!state.running;
      fullRescan.title = "Reread the entire conversation history from page 1 to repair or rebuild imported chat data.";
    }

    const nativeButton = document.getElementById("ds-qol-load-native-chats");
    if (nativeButton) {
      DS.setTextIfChanged?.(nativeButton, state.running && state.mode === "dom" ? "Stop native load" : "Load native cards");
      nativeButton.disabled = !!state.running && state.mode !== "dom";
    }
    if (progress) {
      const showProgress = !!state.statusText && (state.running || Date.now() < Number(state.statusVisibleUntil || 0));
      DS.setTextIfChanged?.(progress, state.statusText || "");
      progress.style.display = showProgress ? "block" : "none";
    }
  }

  function setLoadAllStatus(text, sticky = true) {
    const state = loadAllState();
    state.statusText = String(text || "");
    state.statusVisibleUntil = state.running || sticky ? Number.MAX_SAFE_INTEGER : Date.now() + 10000;

    // Keep the normal Quick Panel status in sync when the user has it enabled,
    // but Load all also owns a dedicated progress line so disabling the generic
    // status can never make a long-running API import look frozen/broken.
    DS.setQuickStatus?.(state.statusText, sticky);
    updateLoadAllButton();

    clearTimeout(state.statusHideTimer);
    if (!state.running && !sticky && state.statusText) {
      state.statusHideTimer = setTimeout(() => {
        state.statusVisibleUntil = 0;
        updateLoadAllButton();
      }, 10050);
    }
  }

  DS.findLoadMoreButton = function findLoadMoreButton() {
    // Only click the native chat-list pager. Never hit our own "Load older"
    // current-chat search button, helper panels or hidden controls.
    for (const button of DS.qsa("button")) {
      if (button.disabled || button.hidden || button.closest("#ds-qol-panel,[data-ds-qol-owned='1'],[id^='ds-qol-']")) continue;
      const text = DS.normalize(button.textContent).trim().toLowerCase();
      const hasLoadMoreKey = !!button.querySelector("[data-translate-key='common:loadMore']");
      if (!["load more", "show more", "load older", "show older"].includes(text) && !hasLoadMoreKey) continue;
      if (!button.getClientRects().length) continue;
      return button;
    }
    return null;
  };

  DS.waitForMoreChatLinks = function waitForMoreChatLinks(beforeCount, timeoutMs = 7000) {
    return new Promise(resolve => {
      let done = false;

      const finish = () => {
        if (done) return;

        done = true;
        observer.disconnect();

        resolve(DS.qsa("a[href*='/chat/']").length);
      };

      const observer = new MutationObserver(mutations => {
        const addedChatLink = mutations.some(mutation => {
          if (DS.mutationIsQolOnly?.(mutation)) return false;
          return [...(mutation.addedNodes || [])].some(node => {
            if (!(node instanceof Element) || DS.isQolOwnedNode?.(node)) return false;
            return node.matches?.("a[href*='/chat/']") || !!node.querySelector?.("a[href*='/chat/']");
          });
        });
        if (!addedChatLink) return;

        const now = DS.qsa("a[href*='/chat/']").length;
        if (now > beforeCount) finish();
      });

      observer.observe(document.body, {
        childList: true,
        subtree: true
      });

      setTimeout(finish, timeoutMs);
    });
  };

  DS.importVisibleOpenedChats = async function importVisibleOpenedChats(options = {}) {
    if (location.pathname === "/chats" && new URLSearchParams(location.search).get("ds-research-export") === "1")
      return { added: 0, visible: 0, skipped: "dedicated-research-export" };
    const { settings, openedChats } = DS.state;
    const force = options === true || options?.force === true;

    if (
      !settings.enabled ||
      !settings.trackOpenedChats ||
      !settings.importOpenedFromChatsPage
    ) {
      return { added: 0, visible: 0 };
    }

    if (!isChatListPage()) {
      return { added: 0, visible: 0 };
    }

    const revision = Number(DS.state.domRevision || 0);
    if (!force && DS.state.openedImportRevision === revision) {
      return {
        added: 0,
        visible: Number(DS.state.openedImportVisibleCount || 0)
      };
    }

    let added = 0;
    let visible = 0;
    let metadataChanged = false;
    // On /chats, use the existing chat-row collector rather than the
    // general discovery-card crawler. Fall back if React's current layout
    // has no recognizable rows so opened history still works on new layouts.
    const chatRows = typeof DS.collectChatRows === "function" ? DS.collectChatRows() : [];
    const entries = chatRows.length
      ? chatRows.map(({ row, anchor }) => ({ card: row, anchor }))
      : (typeof DS.collectCards === "function"
          ? DS.collectCards()
          : DS.qsa("a[href*='/chat/']").map(anchor => ({
              card: DS.getCardFromChatLink?.(anchor),
              anchor
            })));

    for (const { card, anchor } of entries) {
      const id = DS.chatIdFromHref(anchor?.href || "");
      if (!id || isIgnoredBotId(id)) continue;

      visible++;
      // A visible conversation row does not establish user participation.
      // The same bot may already have confirmed evidence; keep it unchanged.
      if (!openedChats.has(id)) openedLifecycleCount('unresolved');
    }

    DS.state.openedImportRevision = revision;
    DS.state.openedImportVisibleCount = visible;

    if (added > 0 || metadataChanged) {
      await DS.saveOpenedChats();
    }

    return { added, visible };
  };

  DS.startLoadAllChats = async function startLoadAllChats(userInitiated = false, options = {}) {
    const { settings } = DS.state;

    if (!userInitiated) return;

    if (!isChatListPage()) {
      DS.setQuickStatus?.("Go to /chat or /chats first.");
      return;
    }

    const state = loadAllState();
    if (state.running) return;

    await refreshIgnoredBotIds();
    const importState = await readChatImportState();
    const forceFullRescan = !!options?.forceFullRescan;
    const previousProgress = !forceFullRescan && !options?.startFresh ? await readChatImportProgress() : null;
    const refreshMode = previousProgress ? !!previousProgress.refreshMode : !!importState.fullImportCompletedAt && !forceFullRescan;

    state.running = true;
    state.userStarted = true;
    state.cancel = false;
    state.stepping = false;
    state.clicked = 0;
    state.importedTotal = 0;
    state.noChange = 0;
    state.lastBeforeLinks = DS.qsa("a[href*='/chat/']").length;
    state.mode = "api";
    state.apiPages = previousProgress ? Math.max(0, Number(previousProgress.apiPages || 0)) : 0;
    state.conversationsImported = previousProgress ? Math.max(0, Number(previousProgress.conversationsImported || 0)) : 0;
    state.cursor = previousProgress ? String(previousProgress.cursor || "") : "";
    state.dirty = false;
    state.refreshMode = refreshMode;
    state.forceFullRescan = forceFullRescan;
    state.knownConversationIds = knownConversationIds();
    state.refreshBoundaryReached = false;
    state.newConversationsSeen = previousProgress ? Math.max(0, Number(previousProgress.newConversationsSeen || 0)) : 0;
    state.lastCheckpointAt = 0;
    state.lastCheckpointPage = state.apiPages;
    state.diagRunToken = DS.diagOperationStart?.("chat-import", refreshMode ? "incremental-refresh" : "full-import", {
      knownConversations: state.knownConversationIds.size,
      baselineAt: Number(importState.fullImportCompletedAt || 0)
    }) || null;

    if (typeof DS.fetchConversationListPage !== "function") {
      await DS.finishLoadAllChats("API chat import is not available on this page yet. Reload /chats and try Load all again; QoL did not start native Load More.");
      return;
    }

    // The optional chat index consumes pages from this SAME importer. Failure
    // to prepare the index must never prevent the normal opened-chat import.
    try { await DS.chatIndexImportStart?.(); }
    catch (error) { console.warn(`[${DS.EXT_NAME}] chat index setup failed`, error); }

    try { await saveChatImportProgress(state); }
    catch (error) {
      console.warn(`[${DS.EXT_NAME}] Could not start a resumable chat import`, error);
      await DS.finishLoadAllChats("Could not save an initial chat-import checkpoint. No API scan started; check browser storage and retry.");
      return;
    }
    setLoadAllStatus(previousProgress
      ? `Resuming saved API import at page ${state.apiPages + 1} (${state.conversationsImported} conversations previously scanned)...`
      : refreshMode
        ? "Refreshing recent chats by API... QoL will stop when it reaches already-known history."
        : "Importing all chats by API... You can switch tabs; extra chat cards will not be mounted.", true);
    Promise.resolve(DS.runLoadAllChatsApi?.()).catch(() => {});
  };

  DS.stopLoadAllChats = async function stopLoadAllChats() {
    const state = loadAllState();

    state.cancel = true;

    await sendBackgroundMessage({
      type: "DS_LOAD_ALL_CHATS_STOP"
    });

    setLoadAllStatus("Stopping after current step...", true);
  };

  DS.finishLoadAllChats = async function finishLoadAllChats(message) {
    const state = loadAllState();

    if (state.dirty) {
      setLoadAllStatus(`Saving ${DS.state.openedChats.size} imported bots...`, true);
      const saveDiag = DS.diagOperationStart?.("chat-import", "save", {
        botsStored: Number(DS.state.openedChats?.size || 0),
        conversations: Number(state.conversationsImported || 0),
        mode: state.refreshMode ? "incremental" : "full"
      }) || null;
      let saveOk = false;
      try {
        await flushConfirmedOpenedImports();
        state.dirty = false;
        saveOk = true;
      } catch { message = "Paused: confirmed history could not be saved. Resume the API import."; }
      DS.diagOperationEnd?.(saveDiag, {
        scanned: Number(state.conversationsImported || 0),
        changed: saveOk ? Number(state.importedTotal || 0) : 0,
        skipped: 0,
        errors: saveOk ? 0 : 1,
        outcome: saveOk ? "ok" : "failed"
      });
    }

    const completedNormally = /^Done\./.test(String(message || ""));
    const apiMode = state.mode === "api";
    if (completedNormally && apiMode) {
      const now = Date.now();
      if (state.refreshMode) {
        await writeChatImportState({
          lastRefreshAt: now,
          lastRefreshConversationCount: Number(state.conversationsImported || 0)
        });
      } else {
        await writeChatImportState({
          fullImportCompletedAt: now,
          lastRefreshAt: now,
          lastFullConversationCount: Number(state.conversationsImported || 0),
          lastRefreshConversationCount: Number(state.conversationsImported || 0)
        });
      }
    }

    if (apiMode) {
      try { await DS.chatIndexImportFinish?.({ complete: completedNormally, full: !state.refreshMode }); }
      catch (error) { console.warn(`[${DS.EXT_NAME}] final chat index save failed`, error); }
    }

    // Only clear a completed scan after the final metadata/index save. A
    // stopped or failed scan remains resumable after a browser restart.
    if (apiMode && completedNormally && !state.dirty) {
      if (!(await localStorageSet({ [CHAT_IMPORT_PROGRESS_KEY]: null }))) {
        console.warn(`[${DS.EXT_NAME}] Could not clear completed chat import checkpoint`);
      }
    } else if (apiMode) {
      try { await saveChatImportProgress(state, "paused"); }
      catch (error) { console.warn(`[${DS.EXT_NAME}] Could not save final chat import cursor`, error); }
    }

    if (state.diagRunToken) {
      DS.diagOperationEnd?.(state.diagRunToken, {
        scanned: Number(state.conversationsImported || 0),
        changed: Number(state.importedTotal || 0),
        skipped: 0,
        errors: completedNormally ? 0 : 1,
        outcome: completedNormally ? "ok" : (state.cancel ? "stopped" : "incomplete"),
        meta: {
          pages: Number(state.apiPages || 0),
          mode: state.refreshMode ? "incremental" : "full",
          botsStored: Number(DS.state.openedChats?.size || 0),
          newConversations: Number(state.newConversationsSeen || 0)
        }
      });
      state.diagRunToken = null;
    }

    state.running = false;
    state.userStarted = false;
    state.cancel = false;
    state.stepping = false;
    state.mode = "";

    await sendBackgroundMessage({
      type: "DS_LOAD_ALL_CHATS_DONE"
    });

    setLoadAllStatus(message, false);
    DS.updateQuickPanel?.();
  };

  DS.runLoadAllChatsApi = async function runLoadAllChatsApi() {
    const state = loadAllState();
    if (!state.running || state.mode !== "api" || state.stepping) return;
    state.stepping = true;

    const pageLimit = 25;
    const maxPages = 500;
    let firstPage = state.apiPages === 0;

    try {
      try { window.DSCardTokenBridgeLoader?.ensure?.(); } catch {}

      while (state.running && state.mode === "api" && !state.cancel) {
        if (state.apiPages >= maxPages) {
          await DS.finishLoadAllChats(
            `Stopped at the API safety limit. Imported ${state.conversationsImported} conversations; ${DS.state.openedChats.size} bots stored.`
          );
          return;
        }

        setLoadAllStatus(
          `${state.refreshMode ? "Refreshing" : "Importing"} chat page ${state.apiPages + 1}... ${state.conversationsImported} conversations · ${DS.state.openedChats.size} bots stored.`,
          true
        );

        const pageNumber = state.apiPages + 1;
        const pageDiag = DS.diagOperationStart?.("chat-import", "page", {
          page: pageNumber,
          mode: state.refreshMode ? "incremental" : "full"
        }) || null;
        let response = null;
        let lastError = null;
        let coordinatorWaitMs = 0;
        const pageStartedAt = performance.now?.() || Date.now();
        for (let attempt = 0; attempt < 2; attempt++) {
          let lease = null;
          try {
            lease = await acquireBackgroundJob("chat-import", { maxHoldMs: 30000, detail: `page-${pageNumber}` });
            coordinatorWaitMs += Number(lease?.waitMs || 0);
            response = await DS.fetchConversationListPage({ limit: pageLimit, lastId: state.cursor || "" });
            lastError = null;
            break;
          } catch (error) {
            lastError = error;
            if (attempt === 0 && !state.cancel) {
              await new Promise(resolve => setTimeout(resolve, Number(error?.httpStatus || 0) === 429 ? 1200 : 500));
            }
          } finally {
            if (lease?.leaseId) await releaseBackgroundJob(lease.leaseId);
          }
        }
        const pageElapsedMs = Math.max(0, (performance.now?.() || Date.now()) - pageStartedAt);

        if (lastError || !response?.ok || !Array.isArray(response?.data)) {
          throw lastError || new Error("conversation list API returned no chat list");
        }

        const rows = response.data;
        firstPage = false;
        if (!rows.length) {
          DS.diagOperationEnd?.(pageDiag, { scanned: 0, changed: 0, skipped: 0, errors: 0, outcome: "empty", meta: { page: pageNumber, coordinatorWaitMs, pageElapsedMs } });
          await DS.finishLoadAllChats(
            state.refreshMode
              ? `Done. Checked ${state.conversationsImported} recent conversations · ${state.newConversationsSeen} new. ${DS.state.openedChats.size} bots stored.`
              : `Done. Imported ${state.conversationsImported} conversations without mounting extra chat cards. ${DS.state.openedChats.size} bots stored.`
          );
          return;
        }

        let previouslyKnownRows = 0;
        let newlySeenConversationIds = 0;
        for (const row of rows) {
          const conversationId = String(row?.id || "").trim().toLowerCase();
          if (!conversationId) continue;
          if (state.knownConversationIds.has(conversationId)) previouslyKnownRows += 1;
          else {
            state.knownConversationIds.add(conversationId);
            newlySeenConversationIds += 1;
          }
        }

        const imported = importConversationApiRows(rows);
        try { await DS.chatIndexCaptureRows?.(rows); }
        catch (error) { console.warn(`[${DS.EXT_NAME}] chat index page save failed`, error); }
        state.importedTotal += imported.added;
        state.conversationsImported += imported.conversations;
        state.newConversationsSeen += newlySeenConversationIds;
        state.apiPages++;
        if (imported.added || imported.metadataChanged) state.dirty = true;
        DS.diagOperationEnd?.(pageDiag, {
          scanned: Number(rows.length || 0),
          changed: Number(newlySeenConversationIds || 0),
          skipped: Number(previouslyKnownRows || 0),
          errors: 0,
          outcome: "ok",
          meta: {
            page: pageNumber,
            mode: state.refreshMode ? "incremental" : "full",
            coordinatorWaitMs,
            pageElapsedMs: Math.round(pageElapsedMs * 10) / 10,
            apiElapsedMs: Number(response?.elapsedMs || 0),
            newConversationIds: newlySeenConversationIds,
            knownRows: previouslyKnownRows
          }
        });

        if (state.refreshMode && newlySeenConversationIds === 0 && previouslyKnownRows === rows.length) {
          state.refreshBoundaryReached = true;
          await DS.finishLoadAllChats(
            `Done. Checked ${state.conversationsImported} recent conversations · ${state.newConversationsSeen} new · stopped at already-known history. ${DS.state.openedChats.size} bots stored.`
          );
          return;
        }

        const last = rows[rows.length - 1] || {};
        const nextCursor = String(last.character_id || last?.character?.id || "").trim().toLowerCase();
        // A repeated/missing cursor is NOT proof that we reached the end.
        // Otherwise an incomplete index could be marked as a full import.
        if (rows.length === pageLimit && (!nextCursor || nextCursor === state.cursor)) {
          await DS.finishLoadAllChats(
            `Paused at page ${state.apiPages}: the chat API did not advance its cursor. Stored ${DS.state.openedChats.size} bots; the index may be incomplete.`
          );
          return;
        }
        const finished = rows.length < pageLimit;
        state.cursor = nextCursor;
        if (state.apiPages - state.lastCheckpointPage >= CHAT_IMPORT_CHECKPOINT_PAGES ||
            Date.now() - state.lastCheckpointAt >= CHAT_IMPORT_CHECKPOINT_MS) {
          try { await saveChatImportProgress(state); }
          catch (error) {
            console.warn(`[${DS.EXT_NAME}] Chat import checkpoint failed`, error);
            await DS.finishLoadAllChats(`Paused at page ${state.apiPages}: could not save the checkpoint. Previously saved progress is safe; press Load all to resume.`);
            return;
          }
        }

        setLoadAllStatus(
          `${state.refreshMode ? "Refreshed" : "Imported"} ${state.conversationsImported} conversations · ${DS.state.openedChats.size} bots stored. ${finished ? "Finishing..." : "Continuing in background..."}`,
          true
        );

        if (finished) {
          await DS.finishLoadAllChats(
            `Done. ${state.refreshMode ? "Refreshed" : "Imported"} ${state.conversationsImported} conversations without mounting extra chat cards. ${DS.state.openedChats.size} bots stored.`
          );
          return;
        }
      }

      if (state.cancel) {
        await DS.finishLoadAllChats(
          `Stopped. Imported ${state.conversationsImported} conversations; ${DS.state.openedChats.size} bots stored.`
        );
      }
    } catch (error) {
      console.warn(`[${DS.EXT_NAME}] API chat-list import failed`, error);
      if (firstPage || state.apiPages === 0) {
        const suffix = Number(error?.httpStatus || 0) === 401
          ? " SpicyChat auth was not ready for the API request."
          : "";
        await DS.finishLoadAllChats(
          `API chat import could not start.${suffix} Reload /chats or wait for it to finish signing in, then press Load all again. Native Load More was not started.`
        );
        return;
      }

      await DS.finishLoadAllChats(
        `Paused after ${state.conversationsImported} conversations because the chat API stopped responding. Saved what was imported; press Load all to retry.`
      );
    } finally {
      state.stepping = false;
      updateLoadAllButton();
    }
  };

  DS.loadAllChatsStep = async function loadAllChatsStep(source = "content") {
    const { settings } = DS.state;
    const state = loadAllState();

    if (!state.running || !state.userStarted || state.mode !== "dom") {
      state.running = false;
      state.userStarted = false;
      updateLoadAllButton();
      return {
        running: false
      };
    }

    if (state.stepping) {
      return {
        running: true
      };
    }

    if (state.cancel) {
      await DS.finishLoadAllChats(
        `Stopped. Stored ${DS.state.openedChats.size} opened chats.`
      );

      return {
        running: false
      };
    }

    if (!isChatListPage()) {
      await DS.finishLoadAllChats("Stopped. Chat list page is not open anymore.");

      return {
        running: false
      };
    }

    state.stepping = true;

    try {
      const imported = await DS.importVisibleOpenedChats({ force: true });
      state.importedTotal += imported.added;

      const maxPages = state.mode === "dom"
        ? Math.max(1, Math.min(20, Number(state.nativeMaxPages || 1)))
        : Number(settings.deepImportMaxPages || 80);

      if (state.clicked >= maxPages) {
        await DS.finishLoadAllChats(
          `Stopped at max pages. Stored ${DS.state.openedChats.size} opened chats.`
        );

        return {
          running: false
        };
      }

      const button = DS.findLoadMoreButton();

      if (!button) {
        await DS.finishLoadAllChats(
          `Done. Imported ${state.importedTotal} new chats. Stored ${DS.state.openedChats.size}.`
        );

        return {
          running: false
        };
      }

      const beforeLinks = DS.qsa("a[href*='/chat/']").length;

      state.lastBeforeLinks = beforeLinks;
      state.clicked++;

      setLoadAllStatus(
        `Loading page ${state.clicked}... Stored ${DS.state.openedChats.size}.`,
        true
      );

      DS.realClick(button, { scroll: true });

      const afterLinks = await DS.waitForMoreChatLinks(
        beforeLinks,
        document.hidden ? 15000 : 7000
      );

      await DS.importVisibleOpenedChats({ force: true });

      if (afterLinks <= beforeLinks) {
        state.noChange++;
      } else {
        state.noChange = 0;
      }

      if (state.noChange >= 2) {
        await DS.finishLoadAllChats(
          `Done. Load More stopped adding chats. Stored ${DS.state.openedChats.size}.`
        );

        return {
          running: false
        };
      }

      setLoadAllStatus(
        `Loading continues... ${state.clicked} pages clicked, ${DS.state.openedChats.size} stored.`,
        true
      );

      if (document.hidden || source === "background") {
        await sendBackgroundMessage({
          type: "DS_LOAD_ALL_CHATS_RESCHEDULE"
        });
      } else {
        setTimeout(() => {
          DS.runLoadAllChatsLoop?.();
        }, 350);
      }

      DS.applyChatListTools?.();

      return {
        running: true
      };
    } catch (error) {
      console.warn(`[${DS.EXT_NAME}] load all chats step failed`, error);

      await DS.finishLoadAllChats("Load all failed. Check console.");

      return {
        running: false
      };
    } finally {
      state.stepping = false;
      updateLoadAllButton();
    }
  };

  DS.runLoadAllChatsLoop = async function runLoadAllChatsLoop() {
    const state = loadAllState();

    if (!state.running || state.stepping) return;

    await DS.loadAllChatsStep("content");
  };

  DS.manualLoadAllChatsAndImport = async function manualLoadAllChatsAndImport() {
    const state = loadAllState();

    if (state.running) {
      await DS.stopLoadAllChats();
      return;
    }

    await DS.startLoadAllChats(true, { forceFullRescan: false });
  };

  DS.manualNativeLoadChats = async function manualNativeLoadChats() {
    const state = loadAllState();
    if (state.running) {
      if (state.mode === "dom") await DS.stopLoadAllChats();
      return;
    }
    if (!isChatListPage()) return;
    if (document.hidden) { setLoadAllStatus("Open the chat list tab to load native cards.", false); return; }
    if (!DS.findLoadMoreButton?.()) {
      setLoadAllStatus("SpicyChat has no native Load More button right now. Clear native search filters and try again.", false);
      return;
    }
    state.running = true;
    state.userStarted = true;
    state.cancel = false;
    state.stepping = false;
    state.mode = "dom";
    state.nativeMaxPages = Math.max(1, Math.min(20, Number(document.getElementById("ds-qol-native-load-pages")?.value || 1)));
    state.clicked = 0;
    state.importedTotal = 0;
    state.noChange = 0;
    state.dirty = false;
    state.statusText = "";
    setLoadAllStatus("Manually loading native cards. This adds actual page elements and can be slow for large lists.", true);
    updateLoadAllButton();
    void DS.runLoadAllChatsLoop?.();
  };

  DS.manualFullRescanChatsAndImport = async function manualFullRescanChatsAndImport() {
    const state = loadAllState();
    if (state.running) return;
    await DS.startLoadAllChats(true, { forceFullRescan: true });
  };

  const TEMP_OPENED_KEY='dsqTemporaryOpenedV1';
  const openedUuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  const confirmedInFlight=new Map();
  const earlyEvidence=Array.isArray(window.__DSQ_OPENED_EVIDENCE_BUFFER__)?window.__DSQ_OPENED_EVIDENCE_BUFFER__:[];
  function openedLifecycleCount(key,n=1){const perf=DS.state.runtimePerformance||=(Object.create(null));const counters=perf.openedLifecycle||=(Object.create(null));counters[key]=Math.min(1000000,Number(counters[key]||0)+n);}
  function currentBot(){return String(DS.getPageState?.()?.chatId||'').toLowerCase();}
  function tempMembership(ids){
    const next=new Set((Array.isArray(ids)?ids:[]).filter(id=>openedUuid.test(id)));
    const old=DS.state.temporaryOpenedChats||new Set();
    if(old.size===next.size&&[...next].every(id=>old.has(id)))return;
    openedLifecycleCount('temporaryAdded',[...next].filter(id=>!old.has(id)).length);
    openedLifecycleCount('temporaryRemoved',[...old].filter(id=>!next.has(id)).length);
    DS.state.temporaryOpenedChats=next;
    DS.state.cardFilterStateRevision=Number(DS.state.cardFilterStateRevision||0)+1;
    DS.state.listingDirtyNeedsFullPass=true;
    if(DS.state.settings?.enabled&&DS.state.settings?.hideOpenedChats&&DS.canStartForegroundWork?.()!==false&&!DS.isSingleChatPage?.())void Promise.resolve(DS.applyCardHiding?.({force:true})).catch(()=>{});
  }
  DS.isTemporarilyOpened=id=>DS.state?.settings?.trackOpenedChats===true&&DS.state.temporaryOpenedChats?.has(id)===true;
  DS.isOpenedForHiding=id=>DS.state.openedChats?.has(id)||DS.isTemporarilyOpened(id);
  async function promoteOpenedRows(rows){
    const result=await sendBackgroundMessage({type:'DSQ_OPENED_PROMOTE',rows});
    if(result?.ok){for(const id of result.accepted||[])DS.state.openedChats.add(id);DS.updateQuickPanel?.();}
    return result;
  }
  async function confirmCurrentOpened(evidence,botId=currentBot()){
    const s=DS.state.settings||{};
    if(!s.enabled||!s.trackOpenedChats||!openedUuid.test(botId)||botId!==currentBot()||!DS.isSingleChatPage?.()||isIgnoredBotId(botId))return false;
    const previous=DS.state.openedChatMeta?.[botId];
    if((['history','user-message'].includes(evidence)&&previous?.hasConfirmedUserMessage===true)||(evidence==='greeting-save'&&previous?.hasConfirmedGreetingSave===true)||(evidence==='manual'&&previous?.openedConfirmedAt))return true;
    const key=botId+':'+evidence;
    if(confirmedInFlight.has(key))return confirmedInFlight.get(key);
    const meta=getCurrentChatHeaderMeta(botId);
    if(DS.isBlockedForOpenedHistory?.(botId,meta))return false;
    const task=(async()=>{
      const result=await promoteOpenedRows([{id:botId,evidence,meta}]);
      if(!result?.ok||!result.accepted?.includes(botId)){openedLifecycleCount('unresolved');return false;}
      const prior=DS.state.openedChatMeta?.[botId]||{};
      DS.state.openedChatMeta[botId]={...prior,id:botId,openedConfirmedAt:prior.openedConfirmedAt||Date.now(),openedEvidence:prior.openedEvidence||evidence,...(['history','user-message'].includes(evidence)?{hasConfirmedUserMessage:true}:evidence==='greeting-save'?{hasConfirmedGreetingSave:true,greetingSavedAt:prior.greetingSavedAt||Date.now()}:{})};
      openedLifecycleCount(result.added?'promoted':'preserved');return true;
    })().finally(()=>confirmedInFlight.delete(key));
    confirmedInFlight.set(key,task);return task;
  }
  DS.confirmCurrentOpened=confirmCurrentOpened;
  DS.markCurrentChatAsOpened=function(){
    // Only consume server-confirmed observations, never the rendered greeting,
    // optimistic user bubbles, drafts, or merely a conversation URL.
    if(!DS.state.settings?.enabled||!DS.state.settings?.trackOpenedChats||!DS.isSingleChatPage?.())return;
    for(const entry of earlyEvidence.splice(0))if(entry.botId===currentBot())void confirmCurrentOpened(entry.evidence,entry.botId).catch(()=>{});
  };
  DS.flushCurrentOpenedSave=()=>Promise.allSettled([...confirmedInFlight.values()]);
  DS.installOpenedClickTracker=function(){
    if(DS.state.openedClickTrackerInstalled)return;DS.state.openedClickTrackerInstalled=true;
    // Link clicks are intent, not proof. Native tab creation/navigation owns
    // temporary membership, including ctrl-click, cancelled and discarded tabs.
    const refresh=()=>{if(DS.state.settings?.enabled&&DS.state.settings?.trackOpenedChats)void sendBackgroundMessage({type:'DSQ_OPENED_TEMP_REFRESH'}).then(r=>{if(r?.ok)tempMembership(r.ids);});else tempMembership([]);};
    try{chrome.storage.onChanged.addListener((changes,area)=>{
      if(area&&area!=='local')return;
      if(changes[TEMP_OPENED_KEY])tempMembership(changes[TEMP_OPENED_KEY].newValue);
      if(changes.settings||changes['dsSettingV1:enabled']||changes['dsSettingV1:trackOpenedChats'])queueMicrotask(refresh);
    });}catch{}
    // Separate request-account-scoped evidence for opt-in Main/Read planning.
    // Existing unscoped opened history is never silently promoted to this store.
    window.__DSQ_ORGANIZER_READ_RECEIVE__=event=>{
      let row;try{row=JSON.parse(event.detail);}catch{return;}
      if(!DS.state.settings?.enabled||!(DS.state.settings?.enableFavoritesRecovery||DS.state.settings?.enableFavoritesCollectionManager)||!DS.state.settings?.trackOpenedChats||!openedUuid.test(row?.botId||'')||! /^[a-f0-9]{64}$/.test(row?.scopeKey||'')||!navigator.locks?.request)return;
      const scope=row.scopeKey,bot=row.botId,configKey='dsqCollectionOrganizerV1:'+scope,key='dsqCollectionReadV1:'+scope;
      void navigator.locks.request('dsq-collection-read:'+scope,async()=>{
        const config=(await DS.storageGet([configKey],{strict:true}))?.[configKey];
        if(config?.version!==1||config.scopeKey!==scope||!Array.isArray(config.pairs)||(!config.pairs.length&&config.readFallback!==true))return;
        const old=(await DS.storageGet([key],{strict:true}))?.[key];
        if(old!=null&&(!Array.isArray(old)||old.some(id=>!openedUuid.test(id))))return;
        const ids=new Set(old||[]);if(ids.has(bot)||ids.size>=150000)return;
        ids.add(bot);await DS.storageSet({[key]:[...ids]},{immediate:true});
      }).catch(()=>{});
    };
    for(const detail of (window.__DSQ_ORGANIZER_READ_BUFFER__||[]).splice(0))window.__DSQ_ORGANIZER_READ_RECEIVE__({detail});
    window.addEventListener('ds-qol-opened-evidence-v1',event=>{
      let item;try{item=JSON.parse(event.detail);}catch{return;}
      if(!openedUuid.test(item?.botId||'')||!['history','user-message','greeting-save'].includes(item.evidence)||item.botId!==currentBot())return;
      void confirmCurrentOpened(item.evidence,item.botId).catch(()=>{});
    });
    refresh();DS.markCurrentChatAsOpened();
  };

  DS.resetChatListLoaderForRoute = function resetChatListLoaderForRoute() {
    const state = loadAllState();
    state.running = false;
    state.userStarted = false;
    state.cancel = false;
    state.stepping = false;
    state.mode = "";
    state.cursor = "";
    state.dirty = false;
    state.refreshMode = false;
    state.forceFullRescan = false;
    state.knownConversationIds = new Set();
    state.refreshBoundaryReached = false;
    if (state.diagRunToken) {
      DS.diagOperationEnd?.(state.diagRunToken, { scanned: 0, changed: 0, skipped: 0, errors: 0, outcome: "route-reset" });
      state.diagRunToken = null;
    }
    updateLoadAllButton();
    sendBackgroundMessage({ type: "DS_LOAD_ALL_CHATS_STOP" });
  };

  // A new page must never inherit an old background loader. Loading only
  // starts again after the user presses the panel's Load all button.
  DS.resetChatListLoaderForRoute();

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type !== "DS_LOAD_ALL_CHATS_STEP") {
      return false;
    }

    DS.loadAllChatsStep("background").then(result => {
      sendResponse(result);
    });

    return true;
  });

  document.addEventListener("visibilitychange", () => {
    const state = loadAllState();

    if (!state.running) return;

    if (state.mode === "api") {
      // API import does not depend on DOM growth or browser alarm pacing, so it
      // keeps running normally in a background tab.
      return;
    }

    if (document.hidden) {
      sendBackgroundMessage({
        type: "DS_LOAD_ALL_CHATS_RESCHEDULE"
      });
    } else {
      setTimeout(() => {
        DS.runLoadAllChatsLoop?.();
      }, 300);
    }
  });

  Promise.all([readChatImportState(), refreshIgnoredBotIds(), readChatImportProgress()]).then(([, , savedProgress]) => {
    updateLoadAllButton();
    if (savedProgress && isChatListPage()) {
      setLoadAllStatus(`Saved chat-import progress: ${savedProgress.conversationsImported || 0} conversations over ${savedProgress.apiPages || 0} pages. Press Load all to resume; Full rescan starts from the beginning.`, false);
    }
    DS.updateQuickPanel?.();
  }).catch(() => {});

  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local" || !changes?.[BOT_STATUS_IGNORED_KEY]) return;
      setIgnoredBotIds(changes[BOT_STATUS_IGNORED_KEY].newValue);
    });
  } catch {}

  const oldUpdateQuickPanel = DS.updateQuickPanel;

  DS.updateQuickPanel = function patchedUpdateQuickPanel(...args) {
    const result = oldUpdateQuickPanel?.(...args);
    if (DS.isChatListPage?.()) updateLoadAllButton();
    return result;
  };
})();
}
