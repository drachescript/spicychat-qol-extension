if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";
  const DS = window.DragonScriptQoL;
  if (!DS || window.__dsQolRuntimeImprovements) return;
  window.__dsQolRuntimeImprovements = true;

  const GENERIC_NAMES = new Set([
    "unknown", "unknown bot", "unknown character", "chatbot", "character", "bot", "for you", "recommended for you",
    "chatbot under review", "character under review", "under review", "view chatbot", "open chatbot",
    "private chatbot", "deleted chatbot", "not available", "unavailable"
  ]);
  const clean = value => String(value || "").replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, "").replace(/\s+/g, " ").trim();
  const isGenericName = (value, id = "") => {
    const text = clean(value).toLowerCase();
    return !text || text === String(id || "").toLowerCase() || GENERIC_NAMES.has(text) || /^(?:for you|recommended for you|chatbot under review|character under review|unknown (?:bot|character))(?:\b|[.!…])/i.test(text);
  };
  const cleanDisplayName = (value, id = "") => {
    let text = typeof DS.normalizeTextForDisplay === "function" ? DS.normalizeTextForDisplay(value) : clean(value);
    text = clean(text);
    if (isGenericName(text, id)) return "";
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
      .replace(/\s+/g, " ")
      .trim();
    return isGenericName(text, id) ? "" : text.slice(0, 180);
  };

  DS.cleanBotDisplayName = cleanDisplayName;

  // Keep stored raw metadata intact, but stop generic UI badges / decorative wrappers
  // from winning over an actual character title when new card metadata is captured.
  const originalGetCardTitle = DS.getCardTitle?.bind(DS);
  if (originalGetCardTitle) {
    DS.getCardTitle = function improvedGetCardTitle(card) {
      const title = cleanDisplayName(originalGetCardTitle(card));
      if (title) return title;
      const candidates = [...(card?.querySelectorAll?.("h1,h2,h3,[data-testid*='name'],[data-testid*='title'],p,span") || [])];
      for (const el of candidates) {
        const value = cleanDisplayName(el.textContent || "");
        if (value) return value;
      }
      return "";
    };
  }
  const originalMakeBotMeta = DS.makeBotMeta?.bind(DS);
  if (originalMakeBotMeta) {
    DS.makeBotMeta = function improvedMakeBotMeta(input = {}) {
      const meta = originalMakeBotMeta(input) || {};
      const id = clean(input.id || meta.id);
      return {
        ...meta,
        id,
        name: cleanDisplayName(input.name || meta.name, id) || cleanDisplayName(meta.name, id) || "",
        profileUrl: id ? `${location.origin}/chatbot/${id}` : clean(meta.profileUrl)
      };
    };
  }

  function lessLikeAfterBlock(meta = {}) {
    const settings = DS.state?.settings || {};
    if (!settings.quickLessLikeOnBlock || (settings.quickDislikeIdleEnabled && typeof DS.queueQuickDislikeAfterBlock === "function")) return;
    const env = DS.getRuntimeEnvironment?.() || DS.getAndroidEnvironment?.() || {};
    if (env.android || window.innerWidth <= 760) return;
    const id = clean(meta.id || meta.botId).toLowerCase();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return;
    chrome.runtime.sendMessage({
      type: "DS_QUICK_LESS_LIKE_BOT",
      botId: id,
      botName: cleanDisplayName(meta.name || meta.botName, id) || "",
      source: "block-opt-in"
    }).catch?.(() => null);
  }

  const originalBlockCurrent = DS.blockCurrentBot?.bind(DS);
  if (originalBlockCurrent) {
    DS.blockCurrentBot = async function blockCurrentBotWithLessLike(...args) {
      const result = await originalBlockCurrent(...args);
      if (result?.ok && result?.id) lessLikeAfterBlock(result);
      return result;
    };
  }
  const originalBlockCard = DS.blockBotFromCard?.bind(DS);
  if (originalBlockCard) {
    DS.blockBotFromCard = async function blockBotFromCardWithLessLike(card, anchor, ...args) {
      const id = DS.botIdFromHref?.(anchor?.href || "") || DS.chatIdFromHref?.(anchor?.href || "") || "";
      const meta = DS.makeBotMeta?.({ id, card, anchor }) || { id };
      const result = await originalBlockCard(card, anchor, ...args);
      if (id && DS.state?.blockedBotIdSet?.has?.(id)) lessLikeAfterBlock(meta);
      return result;
    };
  }

  // Feed Bot Status Center from ordinary browsing too. This is a compact metadata
  // index, not chat history: only id/name/creator/image/profile URL + last seen time.
  const BROWSE_STATUS_KEY = "botDiscoveryIndexV1";
  const browseEnabled = () => DS.state?.settings?.enabled === true && DS.state.settings.trackBrowsedBotMetadata === true;
  const browseSeenThisSession = new Map();
  let browseSaveTimer = 0;
  let pendingBrowse = new Map();

  function storageGetLocal(keys) {
    return new Promise(resolve => {
      try { chrome.storage.local.get(keys, result => resolve(chrome.runtime.lastError ? {} : (result || {}))); }
      catch { resolve({}); }
    });
  }
  function storageSetLocal(value) {
    return new Promise(resolve => {
      try { chrome.storage.local.set(value, () => resolve(!chrome.runtime.lastError)); }
      catch { resolve(false); }
    });
  }
  function cardCreator(card) {
    const link = card?.querySelector?.("a[href*='/creator/']");
    const visible = clean(link?.textContent || "");
    if (visible) return visible.startsWith("@") ? visible : `@${visible}`;
    try {
      const handle = new URL(link?.href || "", location.origin).pathname.match(/^\/creator\/([^/?#]+)/i)?.[1] || "";
      return handle ? `@${decodeURIComponent(handle)}` : "";
    } catch { return ""; }
  }
  function browseCardSnapshot(card, anchor) {
    const href = String(anchor?.href || "");
    const id = clean(DS.botIdFromHref?.(href) || DS.chatIdFromHref?.(href) || "").toLowerCase();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
    const name = cleanDisplayName(DS.getCardTitle?.(card) || "", id);
    const image = clean(DS.getCardImageUrl?.(card) || card?.querySelector?.("img")?.currentSrc || card?.querySelector?.("img")?.src || "");
    return { id, name, creator: cardCreator(card), image, profileUrl: `${location.origin}/chatbot/${id}`, lastSeenAt: Date.now() };
  }
  function queueBrowseSave(snapshot) {
    if (!browseEnabled() || !snapshot?.id) return;
    const fingerprint = `${snapshot.name}|${snapshot.creator}|${snapshot.image}`;
    const previous = browseSeenThisSession.get(snapshot.id);
    if (previous === fingerprint) return;
    browseSeenThisSession.set(snapshot.id, fingerprint);
    pendingBrowse.set(snapshot.id, snapshot);
    clearTimeout(browseSaveTimer);
    browseSaveTimer = setTimeout(flushBrowseDiscoveries, 900);
  }
  async function flushBrowseDiscoveries() {
    browseSaveTimer = 0;
    const updates = [...pendingBrowse.values()];
    pendingBrowse.clear();
    if (!browseEnabled() || !updates.length) return;
    const stored = await storageGetLocal([BROWSE_STATUS_KEY]);
    if (!browseEnabled()) return;
    const source = stored[BROWSE_STATUS_KEY] && typeof stored[BROWSE_STATUS_KEY] === "object" ? stored[BROWSE_STATUS_KEY] : {};
    const meta = source.meta && typeof source.meta === "object" ? { ...source.meta } : { ...source };
    let changed = false;
    for (const item of updates) {
      const existing = meta[item.id] && typeof meta[item.id] === "object" ? meta[item.id] : {};
      const oldName = cleanDisplayName(existing.name || "", item.id);
      const nextName = item.name || oldName || "";
      const next = {
        ...existing,
        id: item.id,
        name: nextName,
        creator: clean(existing.creator || item.creator || "") || item.creator || "",
        image: clean(existing.image || item.image || "") || item.image || "",
        profileUrl: `${location.origin}/chatbot/${item.id}`,
        chatUrl: clean(existing.chatUrl || "") || `${location.origin}/chat/${item.id}`,
        lastSeenAt: item.lastSeenAt
      };
      const oldFingerprint = `${oldName}|${clean(existing.creator)}|${clean(existing.image)}|${clean(existing.profileUrl)}`;
      const newFingerprint = `${nextName}|${next.creator}|${next.image}|${next.profileUrl}`;
      if (oldFingerprint !== newFingerprint || Date.now() - Number(existing.lastSeenAt || 0) > 30 * 60 * 1000) {
        meta[item.id] = next;
        changed = true;
      }
    }
    if (!browseEnabled() || !changed) return;

    // The discovery index is intentionally bounded and derived. Full status
    // history lives in Bot Status Center's separate availability store.
    const rows = Object.values(meta).sort((a, b) => Number(b.lastSeenAt || 0) - Number(a.lastSeenAt || 0));
    for (const row of rows.slice(2500)) delete meta[row.id];
    await storageSetLocal({ [BROWSE_STATUS_KEY]: { meta } });
  }
  let lastBrowseScan = { route: "", revision: -1, at: 0 };
  function discoverVisibleCards() {
    if (!browseEnabled() || DS.isQolPausedForTab?.()) return;
    // Chat message headers are not listings. Never crawl their DOM every 5s.
    if (DS.isSingleChatPage?.() || /^\/(?:[a-z]{2}\/)?chat\/[0-9a-f-]{20,}/i.test(location.pathname)) return;
    const params = new URLSearchParams(location.search || "");
    const isWorker = document.documentElement.hasAttribute("data-ds-qol-background-worker") ||
      [...params.keys()].some(key => /^ds(?:Qol)?(?:ListingRefill|Quick|BotStatus|Recommendation|LessLike)/i.test(key));
    if (document.hidden || isWorker || DS.state?.quickLessLikeWorker || DS.state?.quickDislikeWorker || DS.state?.botStatusWorker) return;
    const route = `${location.pathname}${location.search}`;
    const revision = Number(DS.state?.domRevision || 0);
    const now = Date.now();
    if (lastBrowseScan.route === route && lastBrowseScan.revision === revision &&
        now - lastBrowseScan.at < 30000) {
      const perf = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
      perf.unchangedListingScanSkips = Number(perf.unchangedListingScanSkips || 0) + 1;
      return;
    }
    lastBrowseScan = { route, revision, at: now };
    const cards = DS.collectCards?.() || [];
    for (const item of cards.slice(0, 160)) {
      const snapshot = browseCardSnapshot(item.card, item.anchor);
      if (snapshot) queueBrowseSave(snapshot);
    }
  }
  DS.registerForegroundCheck?.("bot-discovery", {
    wanted: () => {
      if (!browseEnabled()) return false;
      if (DS.isSingleChatPage?.() || /^\/(?:[a-z]{2}\/)?chat\/[0-9a-f-]{20,}/i.test(location.pathname)) return false;
      const params = new URLSearchParams(location.search || "");
      return !document.documentElement.hasAttribute("data-ds-qol-background-worker") &&
        ![...params.keys()].some(key => /^ds(?:Qol)?(?:ListingRefill|Quick|BotStatus|Recommendation|LessLike)/i.test(key)) &&
        !DS.state?.quickLessLikeWorker && !DS.state?.quickDislikeWorker && !DS.state?.botStatusWorker;
    },
    initialDelay: 1800, minInterval: 5000,
    // Known listings already report card mutations through the shared observer.
    // Retain the old 30s unchanged-listing full refresh for lazy image/text data.
    interval: () => ["listing", "creator-listing", "lorebook-listing"].includes(DS.getPageState?.()?.routeType) ? 30000 : 5000,
    run: discoverVisibleCards,
    onInactive: () => { if (!browseEnabled()) { clearTimeout(browseSaveTimer); pendingBrowse.clear(); browseSeenThisSession.clear(); lastBrowseScan = {route:"",revision:-1,at:0}; } }
  });

  // Adaptive long-chat escalation. The existing performance-mode file does the
  // rendering/window work; this watcher decides when to force its strongest tier.
  // v0.2.28 deliberately never reloads the page on its own. A disruptive recovery
  // action must stay user initiated (the long-chat control already exposes Refresh chat).
  const AUTO_TIER_DATASET = "dsQolAutoPerformanceTier";
  const HEAP_SOFT = 650 * 1024 * 1024;
  const HEAP_HARD = 850 * 1024 * 1024;
  const STARTUP_QUIET_MS = 20000;
  const STARTUP_WARMUP_MS = 25000;
  const PRESSURE_SESSION_KEY = "dsQolChatPressureV1";
  const PRESSURE_SESSION_TTL_MS = 60 * 60 * 1000;
  let baselineTier = "";
  let escalated = false;
  let clearPasses = 0;
  let performanceRouteKey = "";
  let escalatedRouteKey = "";
  const longTasks = [];
  const longTaskSubscribers = new Set();
  DS.subscribeRuntimeLongTasks = function subscribeRuntimeLongTasks(listener) {
    if (typeof listener !== "function") return () => {};
    longTaskSubscribers.add(listener);
    return () => longTaskSubscribers.delete(listener);
  };
  let lastPressureDomSample = { at: 0, route: "", nodes: 0 };

  function routeKey() {
    return `${location.pathname || ""}${location.search || ""}`;
  }

  function conversationRouteKey() {
    const match = String(location.pathname || "").match(/^\/(?:[a-z]{2}\/)?chat\/([0-9a-f-]{20,})(?:[/?#]|$)/i);
    return match?.[1] ? `/chat/${String(match[1]).toLowerCase()}` : "";
  }

  function readPersistedPressure() {
    try {
      const parsed = JSON.parse(sessionStorage.getItem(PRESSURE_SESSION_KEY) || "null");
      if (!parsed || parsed.tier !== "maximum" || !parsed.route || !Number(parsed.at)) return null;
      if (Date.now() - Number(parsed.at) > PRESSURE_SESSION_TTL_MS) {
        sessionStorage.removeItem(PRESSURE_SESSION_KEY);
        return null;
      }
      return parsed;
    } catch { return null; }
  }

  function clearPersistedPressure(reason = "clear") {
    try { sessionStorage.removeItem(PRESSURE_SESSION_KEY); } catch {}
    DS.diagPerformance?.("pressure-memory-clear", { reason: String(reason || "clear").slice(0, 80) });
  }

  function rememberPressureMaximum(reason = "pressure") {
    const route = conversationRouteKey();
    if (!route) return;
    try {
      sessionStorage.setItem(PRESSURE_SESSION_KEY, JSON.stringify({
        route, tier: "maximum", at: Date.now(), baselineTier: baselineTier || String(DS.state?.settings?.runtimePerformanceMode || "adaptive"), reason: String(reason || "pressure").slice(0, 80)
      }));
    } catch {}
  }

  function restorePersistedPressure() {
    const settings = DS.state?.settings;
    const route = conversationRouteKey();
    if (!route || !settings?.enabled || !settings.chatPerformanceMode) return false;
    const saved = readPersistedPressure();
    if (!saved || saved.route !== route) return false;
    if (escalated && escalatedRouteKey === routeKey()) return true;
    baselineTier = String(saved.baselineTier || settings.runtimePerformanceMode || "adaptive");
    if (baselineTier === "maximum") baselineTier = "adaptive";
    settings.runtimePerformanceMode = "maximum";
    escalated = true;
    escalatedRouteKey = routeKey();
    document.documentElement.dataset.dsQolAutoPerformanceTier = "maximum";
    DS.state.performanceModeRevision = -1;
    DS.diagPerformance?.("mode-change", { from: baselineTier, to: "maximum", reason: "same-chat-reload-memory", pressureTriggered: true, restoredFromSession: true });
    DS.applyPerformanceMode?.();
    return true;
  }

  function restorePersistedPressureWhenReady(attempt = 0) {
    if (restorePersistedPressure()) return;
    if (attempt >= 20 || !conversationRouteKey()) return;
    setTimeout(() => restorePersistedPressureWhenReady(attempt + 1), 100);
  }

  function startChatStartupQuiet(reason = "route") {
    if (!DS.isSingleChatPage?.()) return;
    const now = Date.now();
    DS.state = DS.state || {};
    DS.state.chatStartupQuietRoute = routeKey();
    DS.state.chatStartupQuietStartedAt = now;
    DS.state.chatStartupQuietUntil = now + STARTUP_QUIET_MS;
    DS.state.chatStartupWarmupUntil = now + STARTUP_WARMUP_MS;
    DS.state.chatStartupLastMessageMutationAt = now;
    DS.state.chatStartupLastLongTaskAt = 0;
    DS.runtimeLog?.("info", "performance", `Chat startup quiet window started (${reason})`, {
      route: DS.state.chatStartupQuietRoute,
      quietMs: STARTUP_QUIET_MS
    });
  }

  function resetPerformancePressure(reason = "route") {
    const nextRoute = routeKey();
    const savedPressure = readPersistedPressure();
    const nextConversation = conversationRouteKey();
    if (savedPressure && (!nextConversation || savedPressure.route !== nextConversation)) clearPersistedPressure("left-conversation");
    if (escalated && escalatedRouteKey && escalatedRouteKey !== nextRoute) {
      const fromTier = String(DS.state.settings.runtimePerformanceMode || "maximum");
      const restoreTier = baselineTier || DS.state.settings.runtimePerformanceMode || "adaptive";
      DS.state.settings.runtimePerformanceMode = restoreTier;
      DS.diagPerformance?.("mode-change", { from: fromTier, to: restoreTier, reason: "route-change", stickyRouteEnded: true });
      escalated = false;
      escalatedRouteKey = "";
      document.documentElement.removeAttribute("data-ds-qol-auto-performance-tier");
      DS.state.performanceModeRevision = -1;
    }
    longTasks.length = 0;
    lastPressureDomSample = { at: 0, route: "", nodes: 0 };
    clearPasses = 0;
    performanceRouteKey = nextRoute;
    document.documentElement.removeAttribute("data-ds-qol-severe-chat-lag");
    if (DS.isSingleChatPage?.()) startChatStartupQuiet(reason);
  }

  try {
    if (typeof PerformanceObserver === "function" &&
        PerformanceObserver.supportedEntryTypes?.includes?.("longtask")) {
      const observer = new PerformanceObserver(list => {
        const entries = list.getEntries();
        if (!entries.length) return;
        const settings = DS.state?.settings || {};
        const pressureEnabled = !!(settings.enabled && settings.chatPerformanceMode && DS.isSingleChatPage?.());
        const detailEnabled = !!settings.performanceDiagnostics || !!DS.isDiagnosticTraceActive?.("normal");
        const androidChat = !!(settings.enabled && DS.isSingleChatPage?.() &&
          (DS.getRuntimeEnvironment?.()?.android || /Android/i.test(String(navigator.userAgent || ""))));
        if (!pressureEnabled && !detailEnabled && !androidChat) return;
        const now = performance.now();
        if (pressureEnabled) {
          for (const entry of entries) {
            longTasks.push({ at: now, duration: Number(entry.duration || 0) });
          }
          if (longTasks.length > 160) longTasks.splice(0, longTasks.length - 160);
          while (longTasks.length && now - longTasks[0].at > 30000) longTasks.shift();
        }
        if (DS.isSingleChatPage?.()) DS.state.chatStartupLastLongTaskAt = Date.now();
        if (androidChat) {
          // A renderer stall can release a burst of queued QoL cosmetic work
          // onto the same UI thread. Reuse the existing native/decoration quiet
          // deadlines after large tasks; no additional observer or polling.
          const worstMs = entries.reduce((max, entry) => Math.max(max, Number(entry.duration || 0)), 0);
          if (worstMs >= 750) {
            const quietMs = worstMs >= 2500 ? 2700 : 1500;
            const until = Date.now() + quietMs;
            DS.state.nativeActionQuietUntil = Math.max(Number(DS.state.nativeActionQuietUntil || 0), until);
            DS.state.chatEnhancerQuietUntil = Math.max(Number(DS.state.chatEnhancerQuietUntil || 0), until);
            const perf = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
            perf.androidPostStallQuietWindows = Number(perf.androidPostStallQuietWindows || 0) + 1;
            perf.androidPostStallLastMs = Math.round(worstMs);
          }
        }
        // Other consumers receive the same browser measurements; no second observer.
        if (detailEnabled) for (const listener of longTaskSubscribers) {
          try { listener(entries); } catch {}
        }
      });
      observer.observe({ type: "longtask" });
      DS.state.sharedLongTaskObserver = observer;
    }
  } catch {}

  function metricSnapshot() {
    // Reuse the scheduler's incremental mounted-message count, not a fresh
    // document-wide selector query every time adaptive pressure is evaluated.
    const mounted = typeof DS.getLoadedChatMessageCount === "function"
      ? DS.getLoadedChatMessageCount() : (DS.getLoadedMessageRoots?.() || []).length;
    const now = performance.now();
    const route = routeKey();
    const sampleInterval = DS.getRuntimeEnvironment?.()?.android ? 36000 : 25000;
    if (lastPressureDomSample.route !== route || !lastPressureDomSample.at ||
        now - lastPressureDomSample.at >= sampleInterval) {
      lastPressureDomSample = {
        at: now, route, nodes: document.getElementsByTagName("*").length
      };
      const counters = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
      counters.pressureDomSamples = Number(counters.pressureDomSamples || 0) + 1;
    } else {
      const counters = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
      counters.pressureDomSampleReuses = Number(counters.pressureDomSampleReuses || 0) + 1;
    }
    const dom = lastPressureDomSample.nodes;
    const heap = Number(performance?.memory?.usedJSHeapSize || 0);
    const recent30 = longTasks.filter(item => now - item.at <= 30000);
    const recent10 = recent30.filter(item => now - item.at <= 10000);
    const longTaskMs30 = recent30.reduce((sum, item) => sum + item.duration, 0);
    const longTaskMs10 = recent10.reduce((sum, item) => sum + item.duration, 0);
    const severeTasks30 = recent30.filter(item => item.duration >= 500).length;
    const severeTasks10 = recent10.filter(item => item.duration >= 500).length;
    const visibilityState = String(document.visibilityState || "unknown");
    const focused = typeof document.hasFocus === "function" ? !!document.hasFocus() : null;
    return { mounted, dom, heap, longTaskMs10, longTaskMs30, severeTasks10, severeTasks30, visibilityState, focused };
  }

  function softReasons(m) {
    const out = [];
    if (m.mounted >= 280) out.push("mounted");
    if (m.dom >= 12000) out.push("dom");
    if (m.heap >= HEAP_SOFT) out.push("heap");
    if (m.longTaskMs10 >= 2000 || m.severeTasks10 >= 2) out.push("longtasks");
    return out;
  }

  function hardReasons(m) {
    const out = [];
    if (m.mounted >= 450) out.push("mounted");
    if (m.dom >= 18000) out.push("dom");
    if (m.heap >= HEAP_HARD) out.push("heap");
    if (m.longTaskMs10 >= 4000 || m.longTaskMs30 >= 7000 || m.severeTasks10 >= 4) out.push("longtasks");
    return out;
  }

  function hasRealScalePressure(m) {
    return m.mounted >= 280 || m.dom >= 10000 || m.heap >= HEAP_SOFT;
  }

  function hasSustainedLag(m) {
    return m.longTaskMs10 >= 4000 || m.longTaskMs30 >= 7000 || m.severeTasks10 >= 4;
  }

  function formatMetrics(m) {
    return `mounted=${m.mounted}, DOM=${m.dom}, heap=${m.heap ? `${Math.round(m.heap / 1048576)}MB` : "n/a"}, longTask10s=${Math.round(m.longTaskMs10)}ms, longTask30s=${Math.round(m.longTaskMs30)}ms, visibility=${m.visibilityState}, focused=${m.focused == null ? "unknown" : (m.focused ? "yes" : "no")}`;
  }

  function startupQuietActive() {
    if (!DS.isSingleChatPage?.()) return false;
    const now = Date.now();
    const until = Number(DS.state?.chatStartupQuietUntil || 0);
    if (!until || now >= until) return false;
    return true;
  }

  function evaluatePerformance() {
    // Automatic performance escalation changes presentation, not chat data.
    // Wait for visibility before taking DOM/heap/long-task snapshots. This
    // avoids one heavy metrics pass per 5s across dozens of inactive tabs.
    if (document.hidden && !DS.state?.qolBackgroundWorker) {
      const perf = DS.state?.runtimePerformance;
      if (perf) perf.hiddenPressureCheckSkips = Number(perf.hiddenPressureCheckSkips || 0) + 1;
      return;
    }
    // Never do page-wide pressure sampling when the feature is disabled or
    // the phone's keyboard / an active native interaction owns the main thread.
    const now = Date.now();
    const interactiveUntil = Math.max(Number(DS.state?.userTypingUntil || 0),
      Number(DS.state?.nativeActionQuietUntil || 0), Number(DS.state?.userScrollingUntil || 0));
    if (DS.isSingleChatPage?.() && now < interactiveUntil) {
      const perf = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
      perf.interactivePressureCheckSkips = Number(perf.interactivePressureCheckSkips || 0) + 1;
      return;
    }
    const currentRoute = routeKey();
    restorePersistedPressure();
    if (currentRoute !== performanceRouteKey) {
      resetPerformancePressure("route-change");
      return;
    }

    // Initial history mounting is expected to be bursty. Do not feed those
    // Long Tasks into automatic escalation; main.js also defers nonessential
    // QoL work during the same quiet window.
    if (startupQuietActive()) {
      longTasks.length = 0;
      return;
    }

    if (!DS.isSingleChatPage?.() || !DS.state?.settings?.enabled || !DS.state?.settings?.chatPerformanceMode) {
      document.documentElement.removeAttribute("data-ds-qol-severe-chat-lag");
      if (escalated) {
        const fromTier = String(DS.state.settings.runtimePerformanceMode || "maximum");
        const restoreTier = baselineTier || DS.state.settings.runtimePerformanceMode;
        DS.state.settings.runtimePerformanceMode = restoreTier;
        DS.diagPerformance?.("mode-change", { from: fromTier, to: restoreTier, reason: "performance-mode-disabled" });
        escalated = false;
        escalatedRouteKey = "";
        document.documentElement.removeAttribute(`data-${AUTO_TIER_DATASET.replace(/[A-Z]/g, m => `-${m.toLowerCase()}`)}`);
        DS.state.performanceModeRevision = -1;
        DS.applyPerformanceMode?.();
      }
      return;
    }

    const m = metricSnapshot();
    const perfCounters = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
    perfCounters.autoPressureMountedMessages = m.mounted;
    perfCounters.autoPressureDomNodes = m.dom;
    perfCounters.autoPressureHeapBytes = m.heap;
    perfCounters.autoPressureLongTask10s = Math.round(m.longTaskMs10);
    perfCounters.autoPressureLongTask30s = Math.round(m.longTaskMs30);
    perfCounters.autoPressureVisibilityState = m.visibilityState;
    perfCounters.autoPressureFocused = m.focused == null ? -1 : (m.focused ? 1 : 0);
    perfCounters.autoPressureEvaluatedAt = Date.now();
    const reasons = softReasons(m);
    const hard = hardReasons(m);
    const severeScaledLag = hasSustainedLag(m);

    if (reasons.length) {
      clearPasses = 0;
      if (!escalated) {
        baselineTier = String(DS.state.settings.runtimePerformanceMode || "adaptive");
        DS.state.settings.runtimePerformanceMode = "maximum";
        escalated = true;
        escalatedRouteKey = currentRoute;
        document.documentElement.dataset.dsQolAutoPerformanceTier = "maximum";
        DS.diagPerformance?.("mode-change", {
          from: baselineTier,
          to: "maximum",
          reason: reasons.join("+") || "pressure",
          pressureTriggered: true,
          mountedMessages: m.mounted,
          domNodes: m.dom,
          heapBytes: m.heap,
          recentLongTaskMs10s: Math.round(m.longTaskMs10),
          recentLongTaskMs30s: Math.round(m.longTaskMs30),
          focused: m.focused,
          visibilityState: m.visibilityState
        });
        DS.state.performanceModeRevision = -1;
        rememberPressureMaximum(reasons.join("+") || "pressure");
        DS.applyPerformanceMode?.();
        console.info(`[SpicyChat QoL] chat performance escalated: ${formatMetrics(m)}, reason=${reasons.join("+")}`);
      }
    } else if (escalated) {
      // Do not flap Maximum -> lower tier -> Maximum in the same chat. The old
      // behavior repeatedly rewrote message classes during exactly the periods
      // where SpicyChat was already struggling. Maximum now remains sticky for
      // this route and is restored to the user's baseline only after changing chats.
      clearPasses += 1;
    }

    // Never call location.reload() here. Only flag genuinely large + sustained
    // lag so diagnostics can explain why Maximum mode was chosen. Once Maximum
    // mode is active, its long-chat strip exposes the existing user-controlled
    // Refresh chat action (with draft preservation).
    if (severeScaledLag) {
      document.documentElement.setAttribute("data-ds-qol-severe-chat-lag", "1");
      if (!DS.state?.lastSevereChatLagLogAt || Date.now() - Number(DS.state.lastSevereChatLagLogAt) > 30000) {
        DS.state.lastSevereChatLagLogAt = Date.now();
        const detail = `Maximum mode is active and reload remains user-controlled: ${formatMetrics(m)}, reason=${hard.join("+") || reasons.join("+")}`;
        DS.runtimeLog?.("info", "performance", "Severe chat lag detected", { detail });
        console.info(`[SpicyChat QoL] severe chat lag detected; ${detail}`);
      }
    } else {
      document.documentElement.removeAttribute("data-ds-qol-severe-chat-lag");
    }
  }

  resetPerformancePressure("startup");
  restorePersistedPressureWhenReady();
  try {
    chrome.storage?.onChanged?.addListener((changes, area) => {
      if (area !== "local") return;
      if (changes["dsSettingV1:runtimePerformanceMode"] || changes["dsSettingV1:chatPerformanceMode"]) {
        clearPersistedPressure("manual-performance-setting-change");
      }
    });
  } catch {}
  // Android WebView has a smaller main-thread budget. A PerformanceObserver
  // still records long tasks as they happen; sample DOM size less often while
  // native chat is busy rather than walking the entire document every 5s.
  const pressureSampleInterval = (DS.getRuntimeEnvironment?.()?.android || /Android/i.test(navigator.userAgent || "")) ? 12000 : 5000;
  setInterval(evaluatePerformance, pressureSampleInterval);
  setTimeout(evaluatePerformance, 2500);
})();

/* BEGIN BOT METADATA RECOVERY CAPTURE */
(() => {
  "use strict";
  const DS = window.DragonScriptQoL;
  if (!DS || DS.__botMetadataRecoveryCaptureLoaded) return;
  DS.__botMetadataRecoveryCaptureLoaded = true;

  const KEY = "botDiscoveryIndexV1";
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const GENERIC = new Set([
    "unknown", "unknown bot", "unknown character", "chatbot", "character", "bot",
    "for you", "recommended for you", "chatbot under review", "character under review",
    "under review", "private chatbot", "deleted chatbot", "unavailable", "not available",
    "404", "404 not found", "not found", "page not found", "error", "error loading chatbot"
  ]);
  const clean = value => String(value || "")
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, "")
    .replace(/\s+/g, " ").trim();

  function goodName(value, id = "") {
    let text = clean(value);
    if (!text) return "";
    const lower = text.toLowerCase();
    if (lower === String(id || "").toLowerCase() || GENERIC.has(lower)) return "";
    if (/^(?:for you|recommended for you|chatbot under review|character under review|404(?: not found)?|not found|page not found)(?:\b|[.!…])/i.test(text)) return "";
    text = text
      .replace(/^chat with\s+/i, "")
      .replace(/\s+(?:on|[-–—]\s*)spicychat(?:\.ai)?\s*$/i, "")
      .trim();
    return text && !GENERIC.has(text.toLowerCase()) ? text.slice(0, 180) : "";
  }

  function currentBotId() {
    const match = String(location.pathname || "").match(/^\/(?:chatbot|chat)\/([0-9a-f-]{36})(?:\/|$)/i);
    const id = String(match?.[1] || "").toLowerCase();
    return UUID_RE.test(id) ? id : "";
  }

  function metaContent(selector) {
    return clean(document.querySelector(selector)?.getAttribute?.("content") || "");
  }

  function parseJsonLdName(id) {
    for (const node of document.querySelectorAll('script[type="application/ld+json"]')) {
      try {
        const value = JSON.parse(node.textContent || "{}");
        const rows = Array.isArray(value) ? value : [value];
        for (const row of rows) {
          const name = goodName(row?.name, id);
          if (name) return name;
        }
      } catch {}
    }
    return "";
  }

  function visibleName(id) {
    const candidates = [
      document.querySelector("main h1"),
      document.querySelector("main h2"),
      document.querySelector("header h1"),
      document.querySelector("header h2"),
      document.querySelector("[data-testid*='character-name' i]"),
      document.querySelector("[data-testid*='chatbot-name' i]")
    ].filter(Boolean);
    for (const node of candidates) {
      const name = goodName(node.textContent, id);
      if (name) return name;
    }

    const og = goodName(metaContent('meta[property="og:title"]'), id);
    if (og) return og;
    const title = goodName(document.title, id);
    if (title) return title;
    return parseJsonLdName(id);
  }

  function currentCreator() {
    const anchor = document.querySelector("a[href*='/creator/']");
    const visible = clean(anchor?.textContent || "").replace(/^@/, "");
    if (visible) return visible;
    try {
      const slug = new URL(anchor?.href || "", location.origin).pathname.match(/^\/creator\/([^/?#]+)/i)?.[1] || "";
      return slug ? decodeURIComponent(slug) : "";
    } catch { return ""; }
  }

  function currentImage() {
    const og = metaContent('meta[property="og:image"]');
    if (og) return og;
    const image = document.querySelector("main img[src*='cdn.nd-api.com'], header img[src*='cdn.nd-api.com']");
    return clean(image?.currentSrc || image?.src || "");
  }

  function currentDescription() {
    const og = metaContent('meta[property="og:description"]');
    if (og && !/spicychat/i.test(og.replace(/AI chatbot/ig, ""))) return og.slice(0, 1200);
    return clean(metaContent('meta[name="description"]')).slice(0, 1200);
  }

  function getLocal(keys) {
    return new Promise(resolve => {
      try { chrome.storage.local.get(keys, value => resolve(chrome.runtime.lastError ? {} : (value || {}))); }
      catch { resolve({}); }
    });
  }

  function setLocal(value) {
    return new Promise(resolve => {
      try { chrome.storage.local.set(value, () => resolve(!chrome.runtime.lastError)); }
      catch { resolve(false); }
    });
  }

  const captureEnabled = () => DS.state?.settings?.enabled === true && DS.state.settings.trackBrowsedBotMetadata === true;
  async function captureCurrentPage() {
    if (!captureEnabled()) return;
    const id = currentBotId();
    if (!id) return;

    // Bot/profile metadata recovery is useful but never startup-critical. On a
    // discarded chat wake, or during the normal chat warm-up, let SpicyChat
    // finish mounting first instead of reading/writing the metadata index while
    // the browser is already busy restoring the tab.
    if (DS.isSingleChatPage?.() && (DS.isDiscardedWakeProtected?.() || DS.isChatStartupWarmup?.())) {
      const remaining = Math.max(500, Number(DS.chatStartupWarmupRemainingMs?.() || 0) + 250);
      schedule(Math.min(30000, remaining));
      return;
    }

    const name = visibleName(id);
    const creator = currentCreator();
    const image = currentImage();
    const description = currentDescription();
    if (!name && !creator && !image && !description) return;

    const stored = await getLocal([KEY]);
    if (!captureEnabled() || currentBotId() !== id) return;
    const source = stored[KEY] && typeof stored[KEY] === "object" ? stored[KEY] : {};
    const meta = source.meta && typeof source.meta === "object" ? { ...source.meta } : { ...source };
    const previous = meta[id] && typeof meta[id] === "object" ? meta[id] : {};

    // Quality-aware merge: a blank/error/placeholder value never replaces good
    // historical metadata. A real value from a rendered chat/profile may repair
    // a bad old record.
    const previousName = goodName(previous.name, id);
    const next = {
      ...previous,
      id,
      name: name || previousName || "",
      creator: creator || clean(previous.creator),
      image: image || clean(previous.image),
      description: description || clean(previous.description),
      profileUrl: `${location.origin}/chatbot/${id}`,
      chatUrl: /^\/chat\//i.test(location.pathname || "")
        ? `${location.origin}${location.pathname}`
        : clean(previous.chatUrl),
      lastSeenAt: Date.now(),
      source: /^\/chatbot\//i.test(location.pathname || "") ? "profile" : "chat"
    };

    const before = JSON.stringify({
      name: previousName,
      creator: clean(previous.creator),
      image: clean(previous.image),
      description: clean(previous.description),
      profileUrl: clean(previous.profileUrl),
      chatUrl: clean(previous.chatUrl)
    });
    const after = JSON.stringify({
      name: next.name,
      creator: next.creator,
      image: next.image,
      description: next.description,
      profileUrl: next.profileUrl,
      chatUrl: next.chatUrl
    });
    if (before === after && Date.now() - Number(previous.lastSeenAt || 0) < 30 * 60 * 1000) return;

    meta[id] = next;
    const rows = Object.values(meta).sort((a, b) => Number(b?.lastSeenAt || 0) - Number(a?.lastSeenAt || 0));
    for (const row of rows.slice(2500)) {
      const rowId = clean(row?.id).toLowerCase();
      if (rowId && rowId !== id) delete meta[rowId];
    }
    if (captureEnabled()) await setLocal({ [KEY]: { meta } });
  }

  let routeTimer = 0;
  const schedule = (delay = 300) => {
    clearTimeout(routeTimer);
    if (!captureEnabled()) return;
    routeTimer = setTimeout(() => captureCurrentPage().catch(() => {}), delay);
  };

  DS.registerForegroundCheck?.("bot-profile-metadata", { wanted: () => captureEnabled() && !!currentBotId(), initialDelay: 700, interval: 30 * 60 * 1000, run: () => { void captureCurrentPage().catch(() => {}); } });
  schedule(700);
  setTimeout(() => schedule(0), 2400);
  window.addEventListener("popstate", () => schedule(350), true);
  window.addEventListener("pageshow", () => schedule(300), true);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) schedule(250);
  }, true);
  document.addEventListener("click", event => {
    if (event.target instanceof Element && event.target.closest("a[href]")) schedule(650);
  }, true);
})();
/* END BOT METADATA RECOVERY CAPTURE */

}
