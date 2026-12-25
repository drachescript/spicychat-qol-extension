if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";

  const DS = window.DragonScriptQoL;

  // Native /chats search uses a separate Search button. Enter should perform
  // the same native action, without poking React state or submitting a form.
  // This is independent of the optional local Chat Index and chat list tools.
  function nativeHistoryInput(input) {
    return input instanceof HTMLInputElement
      && input.matches('input[placeholder="Search conversations, names"]')
      && !!input.closest('[data-testid="Input-Container"]');
  }
  document.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.repeat || event.isComposing || event.defaultPrevented
        || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey
        || !/^\/(?:[a-z]{2}\/)?chats\/?$/i.test(location.pathname)
        || DS.state?.settings?.enabled !== true || DS.isQolPausedForTab?.()
        || !nativeHistoryInput(event.target)) return;
    const searchRow = event.target.closest('[data-testid="Input-Container"]')?.parentElement?.parentElement;
    const searchButton = searchRow?.querySelector('button[aria-label="Search-button"]');
    if (!searchButton || searchButton.disabled) return;
    event.preventDefault();
    event.stopPropagation();
    searchButton.click();
  });

  const classText = el => DS.classText?.(el) || String(el?.className || "");
  const normalizedRowTextCache = new WeakMap();
  const messageCountCache = new WeakMap();

  function normalizedRowText(row, signature) {
    if (!(row instanceof Element)) return "";
    const raw = String(row.textContent || "");
    const cached = normalizedRowTextCache.get(row);
    if (cached?.raw === raw && cached.signature === signature) return cached.normalized;
    const normalized = DS.normalize(raw);
    normalizedRowTextCache.set(row, { raw, normalized, signature });
    return normalized;
  }

  function setRowClass(row, className, enabled) {
    if (typeof DS.setClassState === "function") return DS.setClassState(row, className, !!enabled);
    const has = row?.classList?.contains?.(className);
    if (has === !!enabled) return false;
    row?.classList?.toggle?.(className, !!enabled);
    return true;
  }

  function setRowDataset(row, key, value) {
    if (typeof DS.setDatasetIfChanged === "function") return DS.setDatasetIfChanged(row, key, value);
    if (!row?.dataset) return false;
    const next = String(value ?? "");
    if (row.dataset[key] === next) return false;
    row.dataset[key] = next;
    return true;
  }

  function setText(node, value) {
    if (typeof DS.setTextIfChanged === "function") return DS.setTextIfChanged(node, value);
    const next = String(value ?? "");
    if (!node || node.textContent === next) return false;
    node.textContent = next;
    return true;
  }

  function hasChatLink(el) {
    return DS.qsa("a[href*='/chat/']", el).some(link => DS.chatIdFromHref(link.href));
  }

  function ancestors(el) {
    const list = [];

    for (let node = el; node && node !== document; node = node.parentElement) {
      list.push(node);
    }

    return list;
  }

  function findCommonAncestor(elements) {
    if (!elements.length) return null;

    const paths = elements.map(ancestors);

    return paths[0].find(candidate => paths.every(path => path.includes(candidate))) || null;
  }

  function isGoodChatListHost(el) {
    const cls = classText(el);

    return (
      cls.includes("flex") &&
      cls.includes("flex-col") &&
      DS.qsa("a[href*='/chat/']", el).filter(link => DS.chatIdFromHref(link.href)).length >= 2
    );
  }

  function findChatListHost(rows) {
    if (!rows.length) return null;

    const parents = [...new Set(rows.map(item => item.row.parentElement).filter(Boolean))];
    if (parents.length === 1) return parents[0];

    const common = findCommonAncestor(rows.map(item => item.row));

    if (common && common !== document.body && common.id !== "root" && isGoodChatListHost(common)) {
      return common;
    }

    let node = common;

    while (node && node !== document.body && node.id !== "root") {
      if (isGoodChatListHost(node)) return node;
      node = node.parentElement;
    }

    return parents[0] || null;
  }

  function findInsertionMarker(host) {
    const loadMore = DS.findLoadMoreButton?.();
    if (!loadMore) return null;

    return DS.findDirectChildUnder?.(host, loadMore) || null;
  }

  function unhideOldSortContainers() {
    DS.qsa("[data-ds-qol-empty-chat-batch='1']").forEach(el => {
      el.style.display = "";
      delete el.dataset.dsQolEmptyChatBatch;
    });
  }

  function hideEmptyOldParents(parents, host) {
    const loadMore = DS.findLoadMoreButton?.();

    parents.forEach(parent => {
      if (!parent || parent === host) return;
      if (loadMore && parent.contains(loadMore)) return;
      if (hasChatLink(parent)) return;

      const cls = classText(parent);
      if (!cls.includes("flex-col")) return;

      parent.dataset.dsQolEmptyChatBatch = "1";
      parent.style.display = "none";
    });
  }

  function directNodeUnder(parent, descendant) {
    if (!parent || !descendant || parent === descendant) return null;

    let child = descendant;

    while (child && child.parentElement && child.parentElement !== parent) {
      child = child.parentElement;
    }

    return child?.parentElement === parent ? child : null;
  }

  function orderAlreadyCorrect(host, sortedRows, marker) {
    const wanted = sortedRows.map(item => item.row);
    const wantedSet = new Set(wanted);
    const current = [];

    for (const child of [...host.children]) {
      if (child === marker) break;
      if (wantedSet.has(child)) current.push(child);
    }

    if (current.length !== wanted.length) return false;

    return current.every((child, index) => child === wanted[index]);
  }

  function numberFromText(text) {
    const clean = String(text || "").trim();
    if (!/^\d{1,6}$/.test(clean)) return null;

    const value = Number(clean);
    return Number.isFinite(value) ? value : null;
  }

  function chatRowBotId(href) {
    try {
      const url = new URL(href, location.origin);
      if (url.origin !== location.origin) return null;
      return url.pathname.match(/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?chat\/([^/?#]+)/i)?.[1]?.toLowerCase() || null;
    } catch { return null; }
  }

  function chatRowBlocked(id) {
    return !!DS.state.blockedBotIdSet?.has(id);
  }

  // Only decorate confirmed blocked IDs. The badge is independent of sorting,
  // search and filtering, and never hides or deletes a conversation.
  DS.applyChatListBlockedBadges = function applyChatListBlockedBadges(rows = [], enabled = false) {
    if (!enabled && !DS.state.chatListBlockedBadgesWereActive) return;
    const wanted = new Set();
    if (enabled) for (const item of rows) {
      if (!chatRowBlocked(item.id) || DS.pendingBlockedBotAdds?.get(item.id)?.state === "pending") continue;
      wanted.add(item.row);
      setRowClass(item.row, "ds-qol-chat-row-blocked", true);
    }
    for (const row of DS.qsa(".ds-qol-chat-row-blocked")) {
      if (!wanted.has(row)) setRowClass(row, "ds-qol-chat-row-blocked", false);
    }
    DS.state.chatListBlockedBadgesWereActive = enabled === true;
  };

  DS.collectChatRows = function collectChatRows() {
    const rows = [];
    const seen = new Set();
    const tested = new WeakMap(); // Per-pass cache, never reused after React mutations.

    DS.qsa("a[href*='/chat/']").forEach(anchor => {
      const id = chatRowBotId(anchor.href);
      if (!id) return;

      let el = anchor;

      for (let i = 0; el && i < 12; i++, el = el.parentElement) {
        if (el === document.body || el.id === "root") break;

        let looksLikeRow = tested.get(el);
        if (looksLikeRow === undefined) {
          const cls = classText(el);
          looksLikeRow = false;
          if (cls.includes("rounded") && cls.includes("relative")) {
            // Most ancestors are not rows. Avoid querying descendants and
            // reading large text trees until they pass cheap class checks.
            const chatLinks = DS.qsa("a[href*='/chat/']", el);
            const validLinks = chatLinks.filter(link => chatRowBotId(link.href)).length;
            if (validLinks >= 1 && validLinks <= 3) {
              const textLen = DS.normalize(el.textContent).length;
              looksLikeRow = textLen > 10 && textLen < 2600;
            }
          }
          tested.set(el, looksLikeRow);
        }

        if (looksLikeRow) {
          if (!seen.has(el)) {
            seen.add(el);
            setRowDataset(el, "dsQolChatRow", "1");
            setRowDataset(el, "dsQolChatId", id);
            rows.push({ row: el, anchor, id, index: rows.length });
          }

          return;
        }
      }
    });

    return rows;
  };

  DS.getChatRowTitle = function getChatRowTitle(row) {
    const heading = DS.qsa("p.text-heading-6, span.text-heading-6, h2, h3", row)
      .map(el => String(el.textContent || "").trim())
      .find(text => text && text !== "•" && text.length <= 100);

    if (heading) return heading;

    const titleCandidates = DS.qsa("p, span, h2, h3", row)
      .map(el => String(el.textContent || "").trim())
      .filter(text => text && text !== "•" && text.length <= 100);

    return titleCandidates[0] || "";
  };

  DS.getChatRowMessageCount = function getChatRowMessageCount(row) {
    if (!(row instanceof Element)) return null;
    const rawText = String(row.textContent || "");
    const cached = messageCountCache.get(row);
    if (cached?.rawText === rawText) return cached.count;

    let count = null;
    const icons = DS.qsa("svg.lucide-message-square-text", row);

    for (const icon of icons) {
      let wrapper = icon.parentElement;

      for (let i = 0; wrapper && wrapper !== row && i < 5; i++, wrapper = wrapper.parentElement) {
        const numbers = DS.qsa("p", wrapper)
          .map(el => numberFromText(el.textContent))
          .filter(value => value !== null);

        if (numbers.length) {
          count = numbers[numbers.length - 1];
          break;
        }
      }
      if (count !== null) break;
    }

    if (count === null) {
      const text = rawText.replace(/\s+/g, " ");

      const afterTime = text.match(/(?:ago|yesterday|today)\s*[•·]\s*(\d{1,6})\b/i);
      if (afterTime) count = Number(afterTime[1]);

      if (count === null) {
        const bulletNumbers = [...text.matchAll(/[•·]\s*(\d{1,6})\b/g)]
          .map(match => Number(match[1]))
          .filter(Number.isFinite);
        if (bulletNumbers.length) count = bulletNumbers[bulletNumbers.length - 1];
      }

      if (count === null) {
        const messageWords = text.match(/(\d{1,6})\s+(?:messages?|msgs?)\b/i);
        if (messageWords) count = Number(messageWords[1]);
      }
    }

    messageCountCache.set(row, { rawText, count });
    return count;
  };

  // The Mini Panel's DOM filter cannot find native cards which SpicyChat never mounted.
  // Search compact locally imported metadata separately; no network, no extra cards.
  const CHAT_INDEX_KEY = "dsQolChatIndexV1";
  const CHAT_RESULTS_LIMIT = 12;
  let importedSearchTimer = 0;
  let importedSearchSerial = 0;
  let importedIndexCache = null;
  let importedIndexLoadedAt = 0;
  let importedIndexPromise = null;
  let importedLastQuery = "";
  let importedLastRenderedAt = 0;
  const searchNormalize = value => String(value ?? "").normalize("NFKC").toLocaleLowerCase().trim();
  const uuidLike = value => /^[0-9a-f]{8}-[0-9a-f-]{20,}$/i.test(String(value || ""));
  async function readImportCatalog() {
    if (importedIndexCache && Date.now() - importedIndexLoadedAt < 12000) return importedIndexCache;
    if (importedIndexPromise) return importedIndexPromise;
    importedIndexPromise = Promise.resolve(DS.storageGet?.([CHAT_INDEX_KEY]))
      .then(data => {
        importedIndexCache = data?.[CHAT_INDEX_KEY]?.entries || {};
        importedIndexLoadedAt = Date.now();
        return importedIndexCache;
      }).catch(() => ({})).finally(() => { importedIndexPromise = null; });
    return importedIndexPromise;
  }
  function importedChatCandidates(entries, query) {
    const results = new Map();
    const normalizedQuery = searchNormalize(query);
    const openedMeta = DS.state?.openedChatMeta || {};
    for (const [conversationId, item] of Object.entries(entries || {})) {
      const botId = String(item?.botId || "").toLowerCase();
      if (!uuidLike(botId) || !uuidLike(conversationId)) continue;
      const name = String((item?.name && item.name !== botId ? item.name : "") || openedMeta[botId]?.name || botId);
      if (!searchNormalize(`${name} ${botId} ${conversationId}`).includes(normalizedQuery)) continue;
      results.set(conversationId.toLowerCase(), { id: conversationId, botId, name,
        url: `/chat/${botId}/${conversationId}`, messageCount: Number(item?.messageCount || 0), exact: true });
    }
    // Previous API imports stored bot metadata even when Chat Index was OFF.
    // Reuse their exact conversation links until the user chooses an API refresh.
    for (const [botId, item] of Object.entries(openedMeta)) {
      if (!uuidLike(botId)) continue;
      const name = String(item?.name || botId);
      if (!searchNormalize(`${name} ${botId}`).includes(normalizedQuery)) continue;
      const urls = [item?.chatUrl, ...(Array.isArray(item?.chatUrls) ? item.chatUrls : [])];
      for (const rawUrl of urls.slice(0, 50)) {
        let url;
        try { url = new URL(rawUrl, location.origin); } catch { continue; }
        if (url.origin !== location.origin) continue;
        const found = url.pathname.match(/^\/chat\/([0-9a-f-]{36})\/([0-9a-f-]{36})\/?$/i);
        if (!found || found[1].toLowerCase() !== botId.toLowerCase()) continue;
        const key = found[2].toLowerCase();
        if (!results.has(key)) results.set(key, { id:key, botId, name, url:url.pathname,
          messageCount:Number(item?.messageCount || 0), exact:true });
      }
    }
    return [...results.values()].sort((a,b) =>
      (searchNormalize(a.name).startsWith(normalizedQuery) ? -1 : 0) - (searchNormalize(b.name).startsWith(normalizedQuery) ? -1 : 0)
      || b.messageCount - a.messageCount || a.name.localeCompare(b.name));
  }
  async function renderImportedChatMatches(serial) {
    const container = document.getElementById("ds-qol-imported-chat-results");
    const input = document.getElementById("ds-qol-chat-search");
    if (!container || !input || !DS.isChatListPage?.() || DS.state?.settings?.showChatListTools !== true
        || DS.state?.settings?.quickPanelShowChatSearch !== true) return;
    const query = String(input.value || "").trim();
    if (query.length < 2) { container.hidden = true; container.replaceChildren(); return; }
    const records = await readImportCatalog();
    if (serial !== importedSearchSerial || String(input.value || "").trim() !== query || !container.isConnected) return;
    const matches = importedChatCandidates(records, query);
    container.replaceChildren();
    const status = document.createElement("div");
    status.className = "ds-qol-small-note";
    status.textContent = `${matches.length.toLocaleString()} matching imported conversations · ${Object.keys(records).length.toLocaleString()} indexed`;
    container.append(status);
    const list = document.createElement("div"); list.className = "ds-qol-imported-chat-list";
    for (const match of matches.slice(0, CHAT_RESULTS_LIMIT)) {
      const a = document.createElement("a");
      a.href = match.url;
      a.className = "ds-qol-imported-chat-link";
      a.title = "Open exact conversation from local import";
      a.textContent = `${match.name} · ${match.messageCount.toLocaleString()} msgs`;
      list.append(a);
    }
    if (!matches.length) {
      const hint = document.createElement("p"); hint.className = "ds-qol-small-note";
      hint.textContent = "No locally saved match. API full rescan can rebuild the index; native cards may still be incomplete.";
      list.append(hint);
    } else if (matches.length > CHAT_RESULTS_LIMIT) {
      const hint = document.createElement("p"); hint.className = "ds-qol-small-note";
      hint.textContent = `Showing first ${CHAT_RESULTS_LIMIT} matches. Enable Chat Index to browse the whole catalog.`;
      list.append(hint);
    }
    container.append(list); container.hidden = false;
  }
  DS.scheduleImportedChatMatches = function scheduleImportedChatMatches() {
    const query = String(document.getElementById("ds-qol-chat-search")?.value || "").trim();
    if (query === importedLastQuery && Date.now() - importedLastRenderedAt < 1500) return;
    importedLastQuery = query;
    importedLastRenderedAt = Date.now();
    clearTimeout(importedSearchTimer);
    const serial = ++importedSearchSerial;
    importedSearchTimer = setTimeout(() => { void renderImportedChatMatches(serial); }, 180);
  };
  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local" || !changes[CHAT_INDEX_KEY]) return;
      importedIndexCache = null; importedIndexLoadedAt = 0; importedLastRenderedAt = 0;
      if (document.getElementById("ds-qol-chat-search")?.value) DS.scheduleImportedChatMatches();
    });
  } catch {}

  DS.applyChatListSearch = function applyChatListSearch(rows) {
    const input = document.getElementById("ds-qol-chat-search");
    const query = DS.normalize(input?.value || "");
    const settings = DS.state?.settings || {};
    const signature = [settings.textNormalizationEnabled !== false, settings.normalizeInvisibleCharacters !== false, settings.normalizeFancyUnicode !== false, settings.normalizePunctuation !== false, !!settings.normalizeDecorativeSymbols, !!settings.normalizeEmojis].join(":");

    for (const { row } of rows) {
      const hidden = !!query && !normalizedRowText(row, signature).includes(query);
      setRowClass(row, "ds-chat-row-hidden-by-search", hidden);
    }
  };

  function matchesMessageFilter(count, filter) {
    if (filter === "all") return true;
    if (!Number.isFinite(count)) return filter === "unknown";
    if (filter === "0") return count === 0;
    if (filter === "1-9") return count >= 1 && count <= 9;
    if (filter === "10-49") return count >= 10 && count <= 49;
    if (filter === "50-99") return count >= 50 && count <= 99;
    if (filter === "100-499") return count >= 100 && count <= 499;
    if (filter === "500+") return count >= 500;
    return true;
  }

  function matchesSavedFilter(id, filter) {
    if (filter === "all") return true;
    const favorite = !!(id && DS.state.favoriteBotIdSet?.has(id));
    const later = !!(id && DS.state.laterBotIdSet?.has(id));
    if (filter === "favorite") return favorite;
    if (filter === "later") return later;
    if (filter === "both") return favorite && later;
    if (filter === "saved") return favorite || later;
    if (filter === "neither") return !favorite && !later;
    return true;
  }

  DS.applyChatListFilters = function applyChatListFilters(rows) {
    const settings = DS.state?.settings || {};
    const messageFilter = document.getElementById("ds-qol-chat-message-filter")?.value || settings.chatListMessageFilter || "all";
    const savedFilter = document.getElementById("ds-qol-chat-saved-filter")?.value || settings.chatListSavedFilter || "all";
    const blockedFilter = document.getElementById("ds-qol-chat-blocked-filter")?.value || settings.chatListBlockedFilter || "all";
    let visible = 0;

    for (const item of rows) {
      const blocked = chatRowBlocked(item.id);
      const count = messageFilter === "all" ? NaN : DS.getChatRowMessageCount(item.row);
      const messagesMatch = matchesMessageFilter(count, messageFilter);
      const savedMatches = matchesSavedFilter(item.id, savedFilter);
      const blockedMatches = blockedFilter === "all" || (blockedFilter === "blocked" ? blocked : !blocked);
      const matches = messagesMatch && savedMatches && blockedMatches;
      setRowDataset(item.row, "dsQolBlocked", blocked ? "1" : "0");
      setRowClass(item.row, "ds-chat-row-hidden-by-filter", !matches);
      if (matches && !item.row.classList.contains("ds-chat-row-hidden-by-search")) visible += 1;
    }

    const summary = document.getElementById("ds-qol-chat-filter-summary");
    if (summary) setText(summary, `Showing ${visible}/${rows.length}`);
  };

  DS.findDirectChildUnder = function findDirectChildUnder(parent, descendant) {
    return directNodeUnder(parent, descendant);
  };

  DS.sortChatRows = function sortChatRows(rows) {
    if (DS.state.chatListSorting) return;

    const rawMode =
      document.getElementById("ds-qol-chat-sort")?.value ||
      DS.state.settings.chatListSortMode ||
      "default";
    const mode = rawMode;

    if (mode === "default") return;
    if (rows.length < 2) return;

    DS.state.chatListSorting = true;

    try {
      unhideOldSortContainers();

      const host = findChatListHost(rows);
      if (!host) return;

      const oldParents = [...new Set(rows.map(item => item.row.parentElement).filter(Boolean))];

      const byCount = mode === "messages-asc" || mode === "messages-desc";
      const values = new Map(rows.map(item => [item, byCount ? DS.getChatRowMessageCount(item.row) : DS.getChatRowTitle(item.row).toLowerCase()]));
      const sorted = [...rows].sort((a, b) => {
        if (mode === "messages-asc" || mode === "messages-desc") {
          const aCount = values.get(a);
          const bCount = values.get(b);
          if (!Number.isFinite(aCount) && Number.isFinite(bCount)) return 1;
          if (Number.isFinite(aCount) && !Number.isFinite(bCount)) return -1;
          if (Number.isFinite(aCount) && Number.isFinite(bCount)) {
            const diff = mode === "messages-desc" ? bCount - aCount : aCount - bCount;
            if (diff !== 0) return diff;
          }
        } else {
          const nameA = values.get(a);
          const nameB = values.get(b);
          const diff = mode === "alpha-desc"
            ? nameB.localeCompare(nameA)
            : nameA.localeCompare(nameB);

          if (diff !== 0) return diff;
        }

        return a.index - b.index;
      });

      const marker = findInsertionMarker(host);

      if (orderAlreadyCorrect(host, sorted, marker)) return;

      sorted.forEach(({ row }) => {
        if (marker && marker.parentElement === host) {
          host.insertBefore(row, marker);
        } else {
          host.appendChild(row);
        }
      });

      hideEmptyOldParents(oldParents, host);
    } finally {
      setTimeout(() => {
        DS.state.chatListSorting = false;
      }, 0);
    }
  };

  const LAST_HOME_DISCOVERY_URL_KEY = "dsLastHomeDiscoveryUrl";
  let randomChatRunning = false;

  function runtimeMessage(message) {
    return new Promise(resolve => {
      try {
        chrome.runtime.sendMessage(message, response => {
          if (chrome.runtime.lastError) resolve(null);
          else resolve(response || null);
        });
      } catch { resolve(null); }
    });
  }

  function randomChatScope() {
    if (DS.isFavoriteBotsPage?.()) return "favorites";
    const path = String(location.pathname || "/").replace(/\/+$/, "") || "/";
    if (DS.isHomePage?.() || /^\/(?:recommended|recommended-bots)$/.test(path)) return "home";
    return "";
  }

  async function randomHomeSourceUrl() {
    const settings = DS.state?.settings || {};
    if (settings.randomChatUseLastHomeFilters === false) return `${location.origin}/`;
    if (randomChatScope() === "home" && DS.isHomePage?.()) return location.href;
    try {
      const stored = await DS.storageGet?.([LAST_HOME_DISCOVERY_URL_KEY]);
      const raw = String(stored?.[LAST_HOME_DISCOVERY_URL_KEY] || "");
      const url = new URL(raw || `${location.origin}/`);
      if (url.origin !== location.origin) return `${location.origin}/`;
      return url.href;
    } catch {
      return `${location.origin}/`;
    }
  }

  function localRandomCandidateAllowed(candidate, scope) {
    const settings = DS.state?.settings || {};
    const id = String(candidate?.id || "").trim().toLowerCase();
    if (!id) return false;
    if (DS.state?.blockedBotIdSet?.has?.(id) || DS.state?.blockedBotIds?.has?.(id)) return false;
    if (settings.randomChatIncludeOpened === false && DS.state?.openedChats?.has?.(id)) return false;
    if (settings.randomChatIncludeLater === false && DS.state?.laterBotIdSet?.has?.(id)) return false;
    if (scope !== "favorites" && settings.randomChatIncludeFavorites === false && DS.state?.favoriteBotIdSet?.has?.(id)) return false;
    return true;
  }

  function visibleListingBotIds() {
    const ids = [];
    const seen = new Set();
    for (const item of DS.collectCards?.() || []) {
      const id = String(DS.botIdFromHref?.(item?.anchor?.href || "") || DS.chatIdFromHref?.(item?.anchor?.href || "") || "").trim().toLowerCase();
      if (!id || seen.has(id)) continue;
      const hiddenReason = DS.shouldHideCard?.(item?.card, item?.anchor, {
        discovery: true,
        home: randomChatScope() === "home",
        ignoreOpened: true
      });
      if (hiddenReason) continue;
      seen.add(id);
      ids.push(id);
    }
    return ids;
  }

  async function chooseApiRandomBot(scope) {
    const settings = DS.state?.settings || {};
    const visibleIds = visibleListingBotIds();
    const favoriteIds = scope === "favorites"
      ? [...new Set([...(DS.state?.favoriteBotIdSet || new Set()), ...visibleIds])]
      : [];
    const sourceUrl = scope === "home" ? await randomHomeSourceUrl() : "";
    const excludedIds = new Set();

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await runtimeMessage({
        type: "DS_RANDOM_CHAT_PICK",
        scope,
        sourceUrl,
        favoriteIds,
        visibleIds: scope === "home" ? visibleIds : [],
        excludeIds: [...excludedIds].slice(0, 200),
        batchSize: 24
      });
      if (!response?.ok) throw new Error(response?.error || response?.status || "SpicyChat character API did not return a random bot");
      const candidates = Array.isArray(response.candidates) ? response.candidates : [];
      for (const candidate of candidates) {
        const id = String(candidate?.id || "").trim().toLowerCase();
        if (!id) continue;
        excludedIds.add(id);
        if (!localRandomCandidateAllowed(candidate, scope)) continue;
        return { ...candidate, href: candidate.href || `${location.origin}/chat/${id}` };
      }
      if (!candidates.length) break;
    }
    return null;
  }

  function findRandomChatButtonHost(scope) {
    const patterns = scope === "favorites"
      ? [/favorite/i]
      : [/recommended/i, /for you/i, /discover/i, /explore/i];
    const heading = [...document.querySelectorAll("h1,h2,h3")].find(el => {
      const text = String(el.textContent || "").replace(/\s+/g, " ").trim();
      return patterns.some(pattern => pattern.test(text));
    });
    if (heading?.parentElement) return heading.parentElement;
    return document.querySelector("main") || document.body;
  }

  function removeRandomChatButton() {
    document.getElementById("ds-qol-random-chat")?.remove();
  }

  function applyRandomChatButton() {
    const settings = DS.state?.settings || {};
    const scope = randomChatScope();
    if (!settings.enabled || !settings.showRandomChatButton || !scope) {
      removeRandomChatButton();
      return;
    }

    let button = document.getElementById("ds-qol-random-chat");
    const host = findRandomChatButtonHost(scope);
    if (!host) return;

    if (!button) {
      button = document.createElement("button");
      button.id = "ds-qol-random-chat";
      button.type = "button";
      button.className = "ds-qol-random-chat-button";
      button.textContent = "Random Chat";
      button.addEventListener("click", async event => {
        event.preventDefault();
        event.stopPropagation();
        if (randomChatRunning) return;
        const currentScope = randomChatScope();
        if (!currentScope) return;
        randomChatRunning = true;
        button.disabled = true;
        const originalText = button.textContent;
        button.textContent = "Picking...";
        try {
          const choice = await chooseApiRandomBot(currentScope);
          if (!choice?.href) {
            DS.setQuickStatus?.(currentScope === "favorites"
              ? "Random Chat could not find an available bot in Favorites."
              : "Random Chat could not find an eligible Home / Recommended bot.");
            return;
          }
          DS.setQuickStatus?.(`Random Chat picked ${choice.name || "a bot"}. Opening chat...`, true);
          location.href = choice.href;
        } catch (error) {
          DS.setQuickStatus?.(`Random Chat failed: ${error?.message || "character API request failed"}`);
        } finally {
          randomChatRunning = false;
          if (button.isConnected) {
            button.disabled = false;
            button.textContent = originalText;
          }
        }
      });
    }

    if (!button.isConnected || button.parentElement !== host) host.appendChild(button);
    const exclusions = [];
    if (settings.randomChatIncludeOpened === false) exclusions.push("opened");
    if (settings.randomChatIncludeLater === false) exclusions.push("Later");
    if (scope !== "favorites" && settings.randomChatIncludeFavorites === false) exclusions.push("favorite-history");
    const pool = scope === "favorites" ? "your Favorites" : (settings.randomChatUseLastHomeFilters === false ? "the Home / Recommended API pool" : "your Home / Recommended API pool");
    button.title = exclusions.length
      ? `Pick a random eligible bot from ${pool} (${exclusions.join(", ")} bots excluded)`
      : `Pick a random eligible bot from ${pool}`;
  }

  DS.applyRandomChatButton = applyRandomChatButton;

  // Optional /chats shortcuts share the existing chat-list pass. No extra
  // observer, polling or API calls; only newly mounted rows get buttons.
  function removeChatListExtras() {
    document.querySelectorAll(".ds-qol-chat-card-extras").forEach(el => el.remove());
    document.querySelectorAll(".ds-qol-chat-row-with-extras").forEach(el => el.classList.remove("ds-qol-chat-row-with-extras"));
    document.querySelectorAll(".ds-qol-chat-grid-two").forEach(el => el.classList.remove("ds-qol-chat-grid-two"));
  }

  function canOpenConversation(href) {
    try {
      const url = new URL(href, location.origin);
      return url.origin === location.origin && /^\/chat\/[0-9a-f-]{36}\/[0-9a-f-]{36}\/?$/i.test(url.pathname) ? url.href : "";
    } catch { return ""; }
  }

  function isNativeActionVisible(button) {
    if (!button?.isConnected || button.disabled) return false;
    const rect = button.getBoundingClientRect();
    return !!(rect.width && rect.height) && getComputedStyle(button).visibility !== "hidden";
  }

  // React may recycle the row or replace its native anchor between passes.
  function currentExtraTarget(row, expected) {
    if (!expected || !row?.isConnected || !DS.isChatListPage?.() || !DS.state?.settings?.enabled || DS.isQolPausedForTab?.()) return false;
    const links = new Set(Array.from(row.querySelectorAll("a[href*='/chat/']"), a => canOpenConversation(a.href)).filter(Boolean));
    if (row.matches?.("a[href*='/chat/']")) links.add(canOpenConversation(row.href));
    return links.size === 1 && links.has(expected);
  }

  async function requestNativeRename(row, expected) {
    if (!currentExtraTarget(row, expected)) return;
    const nativeMenu = row.querySelector('button[aria-label="EllipsisVertical-button"]');
    if (!nativeMenu) { DS.setQuickStatus?.("Use SpicyChat's conversation menu to rename this chat."); return; }
    nativeMenu.click();
    // Only click a single, visibly mounted native action after opening this
    // row's menu. Ambiguous or missing actions are left for the user to pick.
    for (let attempt = 0; attempt < 12; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 70));
      if (!currentExtraTarget(row, expected) || !DS.state?.settings?.chatListRenameShortcut) return;
      const actions = [...document.querySelectorAll('button[aria-label="Change Title"]')].filter(isNativeActionVisible);
      if (actions.length === 1) { actions[0].click(); return; }
      if (actions.length > 1) break;
    }
    DS.setQuickStatus?.("Use the open SpicyChat menu to choose Change Title.");
  }

  function applyChatListExtras(sharedRows) {
    const settings = DS.state?.settings || {};
    const enabled = settings.enabled && DS.isChatListPage?.() && !DS.isQolPausedForTab?.();
    if (!enabled) { removeChatListExtras(); return; }
    const grid = settings.chatListTwoColumns === true;
    const popout = settings.chatListPopoutShortcut === true;
    const rename = settings.chatListRenameShortcut === true;
    if (!grid && !popout && !rename) { removeChatListExtras(); return; }
    const rows = sharedRows || DS.collectChatRows?.() || [];
    // Only grid actual direct-child conversation rows, never native search,
    // load-more controls, or multi-group wrappers.
    const host = rows.length >= 2 ? findChatListHost(rows) : null;
    const safeGridHost = !!host && rows.every(item => item.row.parentElement === host);
    for (const old of document.querySelectorAll(".ds-qol-chat-grid-two")) {
      if (!grid || old !== host || !safeGridHost) old.classList.remove("ds-qol-chat-grid-two");
    }
    if (grid && safeGridHost) host.classList.add("ds-qol-chat-grid-two");
    const present = new Set(rows.map(item => item.row));
    for (const old of document.querySelectorAll(".ds-qol-chat-row-with-extras")) {
      if (!present.has(old)) { old.querySelector(":scope > .ds-qol-chat-card-extras")?.remove(); old.classList.remove("ds-qol-chat-row-with-extras"); }
    }
    for (const item of rows) {
      const href = canOpenConversation(item.anchor?.href);
      const row = item.row;
      let bar = row.querySelector(":scope > .ds-qol-chat-card-extras");
      if (!href || (!popout && !rename)) {
        bar?.remove(); row.classList.remove("ds-qol-chat-row-with-extras"); continue;
      }
      row.classList.add("ds-qol-chat-row-with-extras");
      if (!bar) { bar = document.createElement("div"); bar.className = "ds-qol-chat-card-extras"; row.appendChild(bar); }
      // Existing click handlers read the current decorated target, not a
      // captured URL from the first rendering of this row.
      setRowDataset(bar, "dsChatExtraHref", href);
      const make = (name, label, symbol, action) => {
        let button = bar.querySelector(`[data-ds-chat-extra="${name}"]`);
        if (!button) {
          button = document.createElement("button"); button.type = "button";
          button.dataset.dsChatExtra = name; button.textContent = symbol;
          button.title = label; button.setAttribute("aria-label", label);
          button.addEventListener("click", event => {
            event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation();
            const target = bar.dataset.dsChatExtraHref;
            if (!bar.isConnected || bar.parentElement !== row || !currentExtraTarget(row, target)) return;
            if (name === "window" && !DS.state?.settings?.chatListPopoutShortcut) return;
            if (name === "rename" && !DS.state?.settings?.chatListRenameShortcut) return;
            action(target);
          }, true);
          bar.appendChild(button);
        }
      };
      if (popout) make("window", "Open this chat in a separate window", "↗", target => {
        window.open(target, "_blank", "noopener,noreferrer,width=1100,height=780");
      });
      else bar.querySelector('[data-ds-chat-extra="window"]')?.remove();
      if (rename) make("rename", "Rename this conversation with SpicyChat", "✎", target => void requestNativeRename(row, target));
      else bar.querySelector('[data-ds-chat-extra="rename"]')?.remove();
    }
  }

  DS.applyChatListExtras = applyChatListExtras;

  // Fill filtered native chat cards, not the separate API-backed Chat Index.
  // One native request at a time; no new work in hidden/retained tabs.
  const CHAT_FILL_TARGET = 25;
  const CHAT_FILL_PAGE_BUDGET = 20;
  const CHAT_FILL_TIMEOUT = 12000;
  let chatFillSession = null, chatFillPending = null, chatFillTimer = null;
  let chatFillTimerAt = 0, chatFillNextAt = 0;

  function chatFillAllowed() {
    const s = DS.state?.settings || {};
    return !!s.enabled && !!(s.showChatListTools || s.enableChatOrganizer) &&
      DS.isChatListPage?.() && !document.hidden && !DS.isQolPausedForTab?.() &&
      DS.canStartForegroundWork?.() !== false && !DS.isQolWorkerTab?.() &&
      !DS.state?.loadAllChats?.running;
  }

  function chatFillKey(item) {
    try {
      const url = new URL(item.anchor?.href || '', location.origin);
      const match = url.pathname.match(/^\/(?:[a-z]{2}\/)?chat\/([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})\/([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})\/?$/i);
      if (url.origin === location.origin && match) return `/chat/${match[1]}/${match[2]}`.toLowerCase();
    } catch {}
    return '';
  }

  function chatFillRows(rows) {
    const keys = new Set(), visible = new Set();
    const countAll = !!DS.isDiagnosticTraceActive?.("normal");
    for (const item of rows) {
      const row = item.row, key = chatFillKey(item);
      if (!key || !row?.isConnected || DS.isQolOwnedNode?.(row)) continue;
      keys.add(key);
      if (!row.hidden && !row.classList.contains('ds-chat-row-hidden-by-folder') &&
          !row.classList.contains('ds-chat-row-hidden-by-filter') && !row.classList.contains('ds-chat-row-hidden-by-search') &&
          (visible.size < CHAT_FILL_TARGET || countAll) && row.getClientRects().length) visible.add(key);
    }
    return {keys, visible: visible.size};
  }

  function chatFillPager(rows) {
    // Exact native Load More label, not card expansion or QoL's own controls.
    // If there is more than one candidate, do not guess which to click.
    const candidates = DS.qsa('button').filter(button => {
      if (!button.isConnected || button.hidden ||
          (DS.normalize(button.textContent).trim().toLowerCase() !== 'load more' &&
           !button.querySelector('[data-translate-key="common:loadMore"]'))) return false;
      return !DS.isQolOwnedNode?.(button) &&
          !button.closest('nav,[role="dialog"],dialog,[aria-modal="true"],#ds-chat-organizer-toolbar') &&
          !rows.some(item => item.row?.contains(button)) && !!button.getClientRects().length;
    });
    return candidates.length === 1 ? candidates[0] : null;
  }

  function clearChatFillTimer() {
    if (chatFillTimer !== null) clearTimeout(chatFillTimer);
    chatFillTimer = null; chatFillTimerAt = 0;
  }

  function scheduleChatFill(at) {
    if (chatFillTimer !== null && chatFillTimerAt <= at) return;
    clearChatFillTimer(); chatFillTimerAt = at;
    chatFillTimer = setTimeout(() => {
      chatFillTimer = null; chatFillTimerAt = 0;
      if (chatFillAllowed()) DS.applyChatListTools?.();
    }, Math.max(0, at - Date.now()));
  }

  function chatFillStatus(text, action = '') {
    const old = document.getElementById('ds-chat-autofill-status');
    const host = document.getElementById('ds-chat-organizer-toolbar') || document.getElementById('ds-qol-chat-filter-summary')?.parentElement;
    if (!text || !host) { old?.remove(); return; }
    const node = old || document.createElement('span');
    if (!old) {
      node.id = 'ds-chat-autofill-status'; node.dataset.dsOwned = '1';
      node.className = 'ds-chat-org-count'; node.style.whiteSpace = 'normal';
      node.style.flexBasis = '100%'; node.setAttribute('role', 'status');
    }
    if (node.parentElement !== host) host.append(node);
    if (node.dataset.dsText === text && node.dataset.dsAction === action) return;
    node.dataset.dsText = text; node.dataset.dsAction = action;
    node.textContent = text;
    if (action) {
      const button = document.createElement('button'); button.type = 'button';
      button.textContent = action; button.style.marginInlineStart = '8px';
      button.addEventListener('click', () => {
        if (!chatFillSession) return;
        if (action === 'Stop auto-loading') chatFillSession.stopped = true;
        else { chatFillSession.stopped = false; chatFillSession.pages = 0; chatFillSession.reason = ''; }
        clearChatFillTimer();
        if (chatFillAllowed()) DS.applyChatListTools?.();
      });
      node.append(button);
    }
  }

  let chatFillDiag = null;
  function fillDiagStart(trigger, counts, now) {
    if (!DS.isDiagnosticTraceActive?.('normal')) return;
    if (chatFillDiag && chatFillDiag.trigger !== trigger) fillDiagTerminal('trigger-changed');
    if (!chatFillDiag) chatFillDiag = {trigger, startedAt:now, before:counts, last:counts, attemptedPages:0, completedPages:0};
    chatFillDiag.attemptedPages++;
    chatFillDiag.page = {before:counts, startedAt:now};
  }
  function fillDiagPage(outcome, counts) {
    const d = chatFillDiag;
    if (!d?.page) return;
    if (outcome === 'completed') d.completedPages++;
    if (counts) d.last = counts;
    const p = d.page; d.page = null;
    try { DS.traceEvent?.('chat-list','chat-fill-page',{
      trigger:d.trigger, visibleBefore:p.before.visible, loadedBefore:p.before.loaded,
      visibleAfter:counts?.visible ?? null, loadedAfter:counts?.loaded ?? null,
      attemptedPages:d.attemptedPages, completedPages:d.completedPages,
      durationMs:Math.max(0,Date.now()-p.startedAt), outcome
    },{critical:true}); } catch {}
  }
  function fillDiagTerminal(outcome, counts) {
    const d = chatFillDiag;
    if (!d) return;
    if (d.page) fillDiagPage(outcome, counts);
    chatFillDiag = null;
    try { DS.traceEvent?.('chat-list','chat-fill-terminal',{
      trigger:d.trigger, visibleBefore:d.before.visible, loadedBefore:d.before.loaded,
      visibleAfter:counts?.visible ?? null, loadedAfter:counts?.loaded ?? null,
      attemptedPages:d.attemptedPages, completedPages:d.completedPages,
      durationMs:Math.max(0,Date.now()-d.startedAt), outcome
    },{critical:true}); } catch {}
  }

  function resetChatFill() {
    fillDiagTerminal('reset');
    clearChatFillTimer(); chatFillSession = null; chatFillPending = null; chatFillNextAt = 0;
    chatFillStatus('');
  }

  function updateChatFill(rows) {
    const s = DS.state?.settings || {};
    if (!DS.isChatListPage?.() || !s.enabled || !(s.showChatListTools || s.enableChatOrganizer)) { resetChatFill(); return; }
    if (!chatFillAllowed()) { clearChatFillTimer(); return; }
    const folder = s.enableChatOrganizer ? DS.chatFolderViewState?.() : null;
    const query = s.showChatListTools ? String(document.getElementById('ds-qol-chat-search')?.value || '').trim() : '';
    const filters = s.showChatListTools ? ['message','saved','blocked'].map(kind => document.getElementById(`ds-qol-chat-${kind}-filter`)?.value || s[`chatList${kind[0].toUpperCase()}${kind.slice(1)}Filter`] || 'all') : [];
    const active = (folder && folder.filter !== 'all') || !!query || filters.some(v => v !== 'all');
    const now = Date.now();
    // Drain our outstanding click even after the user changes a filter. Never
    // start the new filter's next page while the preceding click is in flight.
    if (!active && !chatFillPending) { resetChatFill(); return; }
    const {keys, visible} = chatFillRows(rows);
    const diagCounts = {visible:visible>=CHAT_FILL_TARGET&&!DS.isDiagnosticTraceActive?.("normal")?null:visible, loaded:keys.size};
    const nativeQuery = document.querySelector('input[placeholder="Search conversations, names"]')?.value || '';
    const nativeSort = DS.qsa('button').find(b => !DS.isQolOwnedNode?.(b) && /^(recent|most active|oldest|least active)$/i.test(String(b.textContent || '').trim()))?.textContent || '';
    const scope = JSON.stringify([location.href, folder?.filter || 'all', query, filters, nativeQuery, nativeSort]);
    if (chatFillSession?.scope !== scope) {
      fillDiagTerminal('filter-changed');
      chatFillSession = {scope, pages:0, stopped:false, reason:''};
      chatFillNextAt = now + 400; // debounce filter changes
    }
    const session = chatFillSession;
    if (chatFillPending) {
      const grew = keys.size > chatFillPending.keys.size && [...keys].some(key => !chatFillPending.keys.has(key));
      const pager = chatFillPager(rows);
      const busy = pager && (pager.disabled || pager.getAttribute('aria-disabled') === 'true' || pager.getAttribute('aria-busy') === 'true');
      if (grew && !busy) {
        fillDiagPage('completed', diagCounts);
        if (chatFillDiag?.trigger === 'manual') fillDiagTerminal('completed',diagCounts);
        chatFillPending = null; chatFillNextAt = now + 400;
      } else if (now >= chatFillPending.deadline) {
        fillDiagPage('no-progress',diagCounts); fillDiagTerminal('no-progress',diagCounts);
        session.reason = 'Load More did not return a new page. Use native Load More to retry.';
        chatFillPending = null; chatFillNextAt = now + 400;
      } else {
        if (active) chatFillStatus(session.stopped ? `Auto-loading stopped. ${visible} matching chats; waiting for current page.` : `Loading more chats… ${visible}/${CHAT_FILL_TARGET} matching`, session.stopped ? '' : 'Stop auto-loading');
        scheduleChatFill(chatFillPending.deadline); return;
      }
    }
    if (!active) { resetChatFill(); return; }
    if (visible >= CHAT_FILL_TARGET) { fillDiagTerminal('target-reached',diagCounts); clearChatFillTimer(); chatFillStatus(''); return; }
    if (folder?.bulk) { fillDiagTerminal('bulk-selection',diagCounts); clearChatFillTimer(); chatFillStatus('Auto-loading paused while selecting chats.'); return; }
    if (folder?.assignedKeys) {
      if (!folder.assignedKeys.length) { fillDiagTerminal('empty-folder',diagCounts); clearChatFillTimer(); chatFillStatus('No chats assigned to this folder yet. Select All chat folders to add chats.'); return; }
      if (folder.assignedKeys.every(key => keys.has(key))) { fillDiagTerminal('folder-loaded',diagCounts); clearChatFillTimer(); chatFillStatus(`${visible} matching chats. All locally assigned chats are loaded.`); return; }
    }
    if (session.stopped || session.reason || session.pages >= CHAT_FILL_PAGE_BUDGET) {
      fillDiagTerminal(session.stopped ? 'stopped' : session.reason ? 'interrupted' : 'page-budget',diagCounts);
      clearChatFillTimer();
      chatFillStatus(session.reason || (session.stopped ? `Auto-loading stopped. ${visible} matching chats.` : `${visible} matching chats after ${session.pages} more pages.`), 'Continue auto-loading');
      return;
    }
    if (now < chatFillNextAt) { scheduleChatFill(chatFillNextAt); return; }
    // Require a rendered native list, and avoid a click while a modal is open.
    if (!keys.size || document.querySelector('[role="dialog"][aria-modal="true"],dialog[open]')) { clearChatFillTimer(); return; }
    const pager = chatFillPager(rows);
    if (!pager) { fillDiagTerminal('pager-unavailable',diagCounts); clearChatFillTimer(); chatFillStatus(`${visible} matching chats. No available Load More button.`); return; }
    if (pager.disabled || pager.getAttribute('aria-disabled') === 'true' || pager.getAttribute('aria-busy') === 'true') { clearChatFillTimer(); return; }
    const ownership = DS.foregroundWorkToken?.();
    if (!chatFillAllowed() || DS.foregroundWorkCurrent?.(ownership) === false) return;
    // Record before dispatch so a synchronous DOM update cannot double-click.
    chatFillPending = {keys, scope, deadline:now + CHAT_FILL_TIMEOUT};
    session.pages++;
    fillDiagStart('automatic',diagCounts,now);
    try {
      if (DS.realClick(pager, {scroll:false}) === false) throw new Error('click declined');
    } catch {
      fillDiagPage('click-failed',null); fillDiagTerminal('click-failed');
      chatFillPending = null; session.reason = 'Load More could not be clicked.';
      chatFillStatus(session.reason, 'Continue auto-loading'); return;
    }
    chatFillStatus(`Loading more chats… ${visible}/${CHAT_FILL_TARGET} matching`, 'Stop auto-loading');
    if (chatFillPending) scheduleChatFill(chatFillPending.deadline);
  }

  // The user remains free to click the native pager. Observe that request so
  // the next automatic pass cannot race it; never intercept native clicks.
  document.addEventListener('click', event => {
    if (!event.isTrusted || !chatFillSession || !chatFillAllowed()) return;
    const button = event.target?.closest?.('button');
    if (!button || (DS.normalize(button.textContent).trim().toLowerCase() !== 'load more' &&
        !button.querySelector('[data-translate-key="common:loadMore"]'))) return;
    const rows = DS.collectChatRows();
    if (button !== chatFillPager(rows)) return;
    const observed = chatFillRows(rows);
    // Do not overwrite the diagnostic for an already outstanding request.
    if (!chatFillPending) fillDiagStart('manual',{visible:observed.visible,loaded:observed.keys.size},Date.now());
    chatFillPending = {keys:observed.keys, scope:chatFillSession.scope, deadline:Date.now()+CHAT_FILL_TIMEOUT};
    scheduleChatFill(chatFillPending.deadline);
  }, true);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearChatFillTimer();
    else if (chatFillSession && chatFillAllowed()) scheduleChatFill(Date.now()+400);
  });
  window.addEventListener('pagehide', () => { fillDiagTerminal('page-hidden'); clearChatFillTimer(); });
  window.addEventListener('popstate', () => { if (!DS.isChatListPage?.()) resetChatFill(); });
  DS.resetFilteredChatFill = resetChatFill;

  DS.applyChatListTools = function applyChatListTools() {
    const { settings } = DS.state;
    const onList = settings.enabled && DS.isChatListPage();
    const needsRows = onList && (settings.showChatListTools || settings.showChatListBlockedBadge || settings.enableChatOrganizer || settings.chatListTwoColumns || settings.chatListPopoutShortcut || settings.chatListRenameShortcut);
    const sharedRows = needsRows ? DS.collectChatRows() : undefined;
    DS.applyChatListBlockedBadges(sharedRows || [], onList && settings.showChatListBlockedBadge === true);
    DS.applyChatListExtras?.(sharedRows);
    if (!onList || !settings.showChatListTools) {
      DS.applyChatOrganizer?.(sharedRows);
      if (DS.state.chatListToolsWasActive) {
        DS.qsa(".ds-chat-row-hidden-by-search").forEach(row => row.classList.remove("ds-chat-row-hidden-by-search"));
        DS.qsa(".ds-chat-row-hidden-by-filter").forEach(row => row.classList.remove("ds-chat-row-hidden-by-filter"));
        unhideOldSortContainers();
      }
      DS.state.chatListToolsWasActive = false;
      updateChatFill(onList && settings.enableChatOrganizer ? sharedRows || [] : []);
      return;
    }

    DS.state.chatListToolsWasActive = true;
    const rows = sharedRows || DS.collectChatRows();
    DS.applyChatListSearch(rows);
    DS.applyChatListFilters(rows);
    DS.sortChatRows(rows);
    const mode = document.getElementById("ds-qol-chat-sort")?.value || settings.chatListSortMode || "default";
    DS.applyChatOrganizer?.(mode === "default" ? rows : undefined);
    if (mode === "default" && settings.enableChatOrganizer && DS.applyChatOrganizer) {
      const perf=DS.state.runtimePerformance||(DS.state.runtimePerformance={});
      perf.chatListSharedRowCollections=Number(perf.chatListSharedRowCollections||0)+1;
    }
    updateChatFill(rows);
    DS.updateQuickPanel?.();
  };
})();
}
