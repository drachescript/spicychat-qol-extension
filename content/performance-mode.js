if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";

  const DS = window.DragonScriptQoL;
  if (!DS) return;

  const LONG_CHAT_THRESHOLD = 80;
  const DESKTOP_APP_LONG_CHAT_THRESHOLD = 50;
  // Android's renderer can stall before a new chat reaches 50 messages. The
  // lightweight treatment is visual-only; the separate folding gate is unchanged.
  const ANDROID_EARLY_LIGHT_THRESHOLD = 18;
  const KEEP_FULLY_RENDERED = 10;
  const DESKTOP_APP_KEEP_FULLY_RENDERED = 6;
  const PERFORMANCE_RELOAD_STATE_KEY = "dsQolPerformanceReloadV1";
  const AUTO_RELOAD_GUARD_KEY = "dsQolAutoLongChatReloadV1";
  const CHAT_WINDOW_CONFIG = Object.freeze({
    normal: Object.freeze({ threshold: 140, keep: 70, reveal: 50 }),
    adaptive: Object.freeze({ threshold: 120, keep: 60, reveal: 50 }),
    aggressive: Object.freeze({ threshold: 100, keep: 50, reveal: 50 }),
    maximum: Object.freeze({ threshold: 80, keep: 40, reveal: 40 })
  });
  const PRESSURE_MAXIMUM_WINDOW = Object.freeze({ threshold: 38, keep: 24, reveal: 30 });
  let listingPaintRevision = -1;
  let listingPaintKey = "";
  let listingPaintCards = new Set();
  let menuCard = null;
  let menuCleanupTimer = 0;
  let menuHooksInstalled = false;
  let chatWindowRouteKey = "";
  let chatWindowVisibleCount = 0;
  let chatWindowApplied = false;
  let chatWindowControl = null;
  let performanceReloadRestoreTimer = 0;
  let autoReloadTimer = 0;
  const chunkedDomJobs = new Map();
  let deferredPerformanceTimer = 0, deferredPerformanceDeadline = 0;

  function settings() {
    return DS.state?.settings || {};
  }

  function isActiveChatPerformance() {
    const s = settings();
    return !!(s.enabled && s.chatPerformanceMode && DS.isSingleChatPage?.());
  }

  function messageRoots() {
    return Array.from(document.querySelectorAll("[id^='message-']"))
      .filter(root => root.id && !root.closest?.("#ds-qol-panel, #ds-chat-export-modal"));
  }

  function chatRouteKey() {
    return `${location.pathname || ""}${location.search || ""}`;
  }

  function performanceProfile() {
    const configured = String(DS.resolvePerformanceProfile?.(settings())?.mode || settings().runtimePerformanceMode || "adaptive");
    if (["normal", "adaptive", "aggressive", "maximum"].includes(configured)) return configured;
    return "adaptive";
  }

  function pressureMaximumActive() {
    return document.documentElement?.dataset?.dsQolAutoPerformanceTier === "maximum";
  }

  function chatWindowConfig() {
    // Pressure-triggered Maximum still applies the lightweight/content-visibility
    // treatment early, but it should not automatically fold ordinary ~40-50
    // message chats. Folding only becomes useful once the chat is genuinely
    // large because React still owns/reconciles every mounted message either way.
    let profile = performanceProfile();
    if (desktopAppGuardActive() && (profile === "normal" || profile === "adaptive")) profile = "aggressive";
    return CHAT_WINDOW_CONFIG[profile] || CHAT_WINDOW_CONFIG.adaptive;
  }

  function removeChatWindowControl() {
    if (chatWindowControl) document.getElementById("ds-long-chat-window-menu")?.remove();
    chatWindowControl?.remove?.();
    chatWindowControl = null;
  }

  function clearChatWindowState({ keepRoute = false } = {}) {
    cancelChunkedDomWork("message-window");
    document.querySelectorAll(".ds-chat-message-windowed, .ds-chat-message-far").forEach(root => {
      root.classList.remove("ds-chat-message-windowed", "ds-chat-message-far");
    });
    removeChatWindowControl();
    chatWindowApplied = false;
    chatWindowVisibleCount = 0;
    if (!keepRoute) chatWindowRouteKey = "";
    DS.state.performanceWindowHiddenCount = 0;
    DS.state.performanceWindowVisibleCount = 0;
  }

  function clearMessageClasses() {
    cancelChunkedDomWork("message-lite");
    cancelChunkedDomWork("message-window");
    document.querySelectorAll(
      ".ds-chat-message-lite, .ds-chat-message-far, .ds-chat-message-windowed, [data-ds-performance-observed='1'], [data-ds-performance-newest='1']"
    ).forEach(el => {
      el.classList.remove("ds-chat-message-lite", "ds-chat-message-far", "ds-chat-message-windowed");
      delete el.dataset.dsPerformanceObserved;
      delete el.dataset.dsPerformanceNewest;
    });
    removeChatWindowControl();
    chatWindowApplied = false;
    chatWindowVisibleCount = 0;
    chatWindowRouteKey = "";
    DS.state.performanceWindowHiddenCount = 0;
    DS.state.performanceWindowVisibleCount = 0;
  }

  function desktopAppGuardActive() {
    const s = settings();
    const env = DS.getRuntimeEnvironment?.() || DS.getAndroidEnvironment?.() || {};
    return s.desktopAppPerformanceGuard !== false && !!env.installedApp && !env.android;
  }

  function cancelChunkedDomWork(key) {
    const job = chunkedDomJobs.get(key);
    if (!job) return;
    chunkedDomJobs.delete(key);
    if (job.handle != null) {
      if (job.idle) globalThis.cancelIdleCallback?.(job.handle);
      else cancelAnimationFrame(job.handle);
    }
    // Release references even on browsers that deliver a cancelled callback.
    job.items.length = 0;
  }

  function scheduleChunkedDomWork(key, items, callback, { chunkSize = 12, timeout = 900, needsUpdate = () => true } = {}) {
    cancelChunkedDomWork(key);
    const pending = [];
    for (let i = 0; i < items.length; i++) if (items[i]?.isConnected && needsUpdate(items[i], i)) pending.push([items[i], i]);
    if (!pending.length) return;
    const job = { items: pending, handle: null, idle: typeof requestIdleCallback === "function" };
    chunkedDomJobs.set(key, job);
    let index = 0;
    const route = chatRouteKey();
    const enqueue = () => {
      job.handle = job.idle ? requestIdleCallback(run, { timeout }) : requestAnimationFrame(() => run(null));
    };
    const run = deadline => {
      job.handle = null;
      if (chunkedDomJobs.get(key) !== job) return;
      if (chatRouteKey() !== route || !isActiveChatPerformance()) { cancelChunkedDomWork(key); return; }
      const started = performance.now();
      let count = 0;
      while (index < job.items.length && count < chunkSize) {
        const [item, originalIndex] = job.items[index];
        job.items[index++] = null;
        if (item?.isConnected && needsUpdate(item, originalIndex)) callback(item, originalIndex);
        count++;
        if (deadline?.timeRemaining && deadline.timeRemaining() < 2) break;
        if (!deadline && performance.now() - started > 6) break;
      }
      if (index >= job.items.length) { cancelChunkedDomWork(key); return; }
      enqueue();
    };
    enqueue();
  }

  function applyStaticLightweightClasses(roots) {
    const keepRendered = pressureMaximumActive()
      ? PRESSURE_MAXIMUM_WINDOW.keep
      : (desktopAppGuardActive() ? DESKTOP_APP_KEEP_FULLY_RENDERED : KEEP_FULLY_RENDERED);
    const liteUntil = Math.max(0, roots.length - keepRendered);

    scheduleChunkedDomWork("message-lite", roots, (root, index) => {
      // Keep classification static, but apply it in small idle/frame chunks so
      // crossing a performance threshold cannot compete with a freshly-rendered reply.
      const shouldLite = index < liteUntil;
      const hasLite = root.classList.contains("ds-chat-message-lite");
      if (shouldLite && !hasLite) root.classList.add("ds-chat-message-lite");
      else if (!shouldLite && hasLite) root.classList.remove("ds-chat-message-lite");

      if ("dsPerformanceObserved" in root.dataset) delete root.dataset.dsPerformanceObserved;
      if ("dsPerformanceNewest" in root.dataset) delete root.dataset.dsPerformanceNewest;
    }, { needsUpdate: (root, index) => root.classList.contains("ds-chat-message-lite") !== (index < liteUntil) ||
      "dsPerformanceObserved" in root.dataset || "dsPerformanceNewest" in root.dataset });
  }

  function scrollContainerFor(roots = messageRoots()) {
    let node = roots.at(-1)?.parentElement || null;
    for (let depth = 0; node && depth < 10 && node !== document.body; depth++, node = node.parentElement) {
      try {
        const style = getComputedStyle(node);
        if (/(auto|scroll)/.test(style.overflowY || "") && node.scrollHeight > node.clientHeight + 120) return node;
      } catch {}
    }
    return document.scrollingElement || document.documentElement;
  }

  function isDocumentScroller(scroller) {
    return scroller === document.scrollingElement || scroller === document.documentElement || scroller === document.body;
  }

  function nearBottom(scroller) {
    if (!scroller) return true;
    if (isDocumentScroller(scroller)) {
      const root = document.scrollingElement || document.documentElement;
      return root.scrollHeight - (root.scrollTop + window.innerHeight) < 900;
    }
    return scroller.scrollHeight - (scroller.scrollTop + scroller.clientHeight) < 900;
  }

  function scrollToBottom(scroller) {
    if (!scroller) return;
    if (isDocumentScroller(scroller)) {
      const root = document.scrollingElement || document.documentElement;
      window.scrollTo({ top: root.scrollHeight, behavior: "auto" });
    } else {
      scroller.scrollTop = scroller.scrollHeight;
    }
  }

  function firstVisibleMessage(roots) {
    const height = Math.max(1, window.innerHeight || document.documentElement.clientHeight || 800);
    return roots.find(root => {
      if (root.classList.contains("ds-chat-message-windowed")) return false;
      try {
        const rect = root.getBoundingClientRect();
        return rect.bottom >= 0 && rect.top <= height;
      } catch {
        return false;
      }
    }) || null;
  }

  function generationLikelyActive() {
    const candidates = Array.from(document.querySelectorAll("button"));
    return candidates.some(button => {
      if (!button.getClientRects?.().length) return false;
      const label = `${button.getAttribute("aria-label") || ""} ${button.title || ""} ${button.textContent || ""}`.trim();
      return /stop\s+(generating|generation|reply)|cancel\s+generation/i.test(label);
    });
  }

  function findComposerField() {
    const fields = Array.from(document.querySelectorAll("textarea, [contenteditable='true']"));
    return fields.find(field => {
      if (!(field instanceof HTMLElement)) return false;
      if (field.closest("[id^='message-'], #ds-qol-panel, #ds-chat-export-modal")) return false;
      const placeholder = String(field.getAttribute("placeholder") || "");
      if (/search|filter/i.test(placeholder)) return false;
      return field.getClientRects?.().length > 0;
    }) || fields.find(field => !field.closest?.("[id^='message-'], #ds-qol-panel, #ds-chat-export-modal")) || null;
  }

  function composerText(field) {
    if (!field) return "";
    if (field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement) return String(field.value || "");
    return String(field.textContent || "");
  }

  function setComposerText(field, text) {
    if (!field) return false;
    const value = String(text || "");
    try {
      if (field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement) {
        const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
        if (setter) setter.call(field, value);
        else field.value = value;
      } else {
        field.textContent = value;
      }
      field.dispatchEvent(new Event("input", { bubbles: true }));
      return true;
    } catch {
      return false;
    }
  }

  function queueScrollBottom() {
    [80, 350, 900].forEach(delay => setTimeout(() => {
      if (!DS.isSingleChatPage?.()) return;
      scrollToBottom(scrollContainerFor(messageRoots()));
    }, delay));
  }

  function refreshChatForPerformance({ automatic = false } = {}) {
    if (generationLikelyActive()) {
      if (!automatic) window.alert("Wait for the current reply to finish before refreshing the chat for performance.");
      return false;
    }

    const field = findComposerField();
    const payload = {
      routeKey: chatRouteKey(),
      draft: composerText(field),
      at: Date.now(),
      scrollBottom: true
    };
    try {
      sessionStorage.setItem(PERFORMANCE_RELOAD_STATE_KEY, JSON.stringify(payload));
    } catch {}
    location.reload();
    return true;
  }

  function readAutoReloadGuard() {
    try {
      const parsed = JSON.parse(sessionStorage.getItem(AUTO_RELOAD_GUARD_KEY) || "null");
      if (!parsed || !parsed.routeKey) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  function clearAutoReloadGuard() {
    try { sessionStorage.removeItem(AUTO_RELOAD_GUARD_KEY); } catch {}
  }

  function rememberAutoReloadGuard(routeKey, mounted, threshold) {
    try {
      sessionStorage.setItem(AUTO_RELOAD_GUARD_KEY, JSON.stringify({
        routeKey,
        mounted: Math.max(0, Number(mounted) || 0),
        threshold: Math.max(0, Number(threshold) || 0),
        at: Date.now()
      }));
    } catch {}
  }

  function autoReloadComposerBusy() {
    const field = findComposerField();
    if (!field || document.activeElement !== field) return false;
    return !!composerText(field).trim();
  }

  function autoLongChatReloadWanted() {
    const s = settings();
    return !!(s.enabled && s.autoReloadLargeChats && DS.isSingleChatPage?.() && !DS.isNativeAndroidStorage?.());
  }

  function scheduleAutoReloadRetry(delay) {
    const route = location.href;
    autoReloadTimer = setTimeout(() => {
      autoReloadTimer = 0;
      if (route === location.href && !document.hidden && DS.canStartForegroundWork?.() !== false &&
          !DS.isQolPausedForTab?.() && autoLongChatReloadWanted()) evaluateAutoLongChatReload();
    }, delay);
  }

  let autoReloadThresholdRoute = "", autoReloadThresholdSince = 0;
  function evaluateAutoLongChatReload() {
    clearTimeout(autoReloadTimer);
    autoReloadTimer = 0;

    // Never initiate an automatic page reload while the chat is hidden. Its
    // editor/generation state may be in flux, and the user cannot see it.
    // The next periodic check after becoming visible still honors the user's
    // existing auto-reload preference without changing that preference.
    if (document.hidden || DS.canStartForegroundWork?.() === false || DS.isQolPausedForTab?.() || !autoLongChatReloadWanted()) return;
    const s = settings();
    if (!s.enabled || !s.autoReloadLargeChats || !DS.isSingleChatPage?.()) return;
    if (performance.now() < 60000 || DS.isChatStartupWarmup?.() || DS.state?.bulkChatHistoryLoadActive || DS.state?.chatExportLock?.active) {
      scheduleAutoReloadRetry(1800);
      return;
    }

    const threshold = Math.max(150, Math.min(2000, Number(s.autoReloadLargeChatsThreshold) || 250));
    const routeKey = chatRouteKey();
    const mounted = messageRoots().length;
    const guard = readAutoReloadGuard();

    if (guard && guard.routeKey !== routeKey) clearAutoReloadGuard();

    if (mounted < threshold) {
      autoReloadThresholdSince = 0;
      if (guard?.routeKey === routeKey) clearAutoReloadGuard();
      return;
    }

    // If SpicyChat reloads the same chat and immediately mounts at/above the
    // threshold again, stay disarmed instead of entering a refresh loop. The
    // guard is re-armed once this route is observed below the threshold.
    if (guard?.routeKey === routeKey) return;
    if (autoReloadThresholdRoute !== routeKey || !autoReloadThresholdSince) {
      autoReloadThresholdRoute = routeKey; autoReloadThresholdSince = Date.now();
    }
    if (Date.now() - autoReloadThresholdSince < 15000) {
      scheduleAutoReloadRetry(3000); return;
    }

    if (generationLikelyActive() || DS.hasActiveMessageEditor?.() || autoReloadComposerBusy()) {
      scheduleAutoReloadRetry(1200);
      return;
    }

    rememberAutoReloadGuard(routeKey, mounted, threshold);
    DS.diagPerformance?.("auto-chat-reload", { mountedMessages: mounted, threshold, routeKey });
    if (!refreshChatForPerformance({ automatic: true })) {
      clearAutoReloadGuard();
      scheduleAutoReloadRetry(1200);
    }
  }

  function readPendingReloadState() {
    try {
      const raw = sessionStorage.getItem(PERFORMANCE_RELOAD_STATE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.routeKey !== chatRouteKey() || Date.now() - Number(parsed.at || 0) > 120000) {
        sessionStorage.removeItem(PERFORMANCE_RELOAD_STATE_KEY);
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  function schedulePerformanceReloadRestore() {
    clearTimeout(performanceReloadRestoreTimer);
    const pending = readPendingReloadState();
    if (!pending) return;

    let attempts = 0;
    const attempt = () => {
      attempts += 1;
      const state = readPendingReloadState();
      if (!state) return;
      const field = findComposerField();
      if (!field && attempts < 40) {
        performanceReloadRestoreTimer = setTimeout(attempt, 200);
        return;
      }

      if (field) {
        const current = composerText(field);
        // Never overwrite a non-empty native draft. QoL's snapshot is only a
        // safety net around the explicit performance refresh button.
        if (!current && state.draft) setComposerText(field, state.draft);
      }
      try { sessionStorage.removeItem(PERFORMANCE_RELOAD_STATE_KEY); } catch {}
      if (state.scrollBottom) queueScrollBottom();
    };

    performanceReloadRestoreTimer = setTimeout(attempt, 120);
  }

  function forceChatWindowRefresh(source) {
    DS.state.performanceModeRevision = -1;
    DS.applyPerformanceMode?.();
    DS.scheduleMessageLane?.(source || "performance-window-change");
  }

  function changeVisibleWindow(nextVisible, source, inlineAnchor) {
    const roots = messageRoots();
    if (!roots.length) return;
    const scroller = scrollContainerFor(roots);
    const wasNearBottom = nearBottom(scroller);
    // At the history boundary, keep the controls in view as rows appear below.
    // Actions from the compact menu retain the existing message anchor.
    const anchor = inlineAnchor || firstVisibleMessage(roots);
    const route = chatWindowRouteKey;
    const beforeTop = anchor?.getBoundingClientRect?.().top;

    chatWindowVisibleCount = Math.max(1, Math.min(roots.length, Number(nextVisible) || 1));
    forceChatWindowRefresh(source);

    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (route !== chatRouteKey() || !isActiveChatPerformance()) return;
      if (anchor?.isConnected && !anchor.classList.contains("ds-chat-message-windowed") && Number.isFinite(beforeTop)) {
        const afterTop = anchor.getBoundingClientRect().top;
        const delta = afterTop - beforeTop;
        if (Math.abs(delta) > 1) {
          if (isDocumentScroller(scroller)) window.scrollBy(0, delta);
          else scroller.scrollTop += delta;
        }
      } else if (wasNearBottom) {
        scrollToBottom(scroller);
      }
    }));
  }

  // Only expose actions for the current, mounted window. A SPA route change or
  // a settings change can precede the next message-lane reconciliation.
  function windowControlsAvailable() {
    return chatWindowApplied && chatWindowRouteKey === chatRouteKey() &&
      isActiveChatPerformance() && settings().showChatWindowControls !== false &&
      chatWindowControl?.isConnected;
  }

  function makeChatWindowControl(closeMenu) {
    const compact = !!closeMenu;
    const control = document.createElement(compact ? "details" : "aside");
    control.id = compact ? "ds-long-chat-window-menu" : "ds-long-chat-window-control";
    control.dataset.dsOwned = "1";
    control.setAttribute("aria-label", "Long chat controls");

    const status = document.createElement(compact ? "summary" : "span");
    status.className = "ds-long-chat-window-status";
    const actions = document.createElement("div");
    actions.className = "ds-long-chat-window-actions";
    control.append(status, actions);
    for (const [action, label] of [
      ["older", "Show older"], ["all", "Show all"], ["fold", "Fold old"], ["refresh", "Refresh chat"]
    ]) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.action = action;
      button.textContent = label;
      if (action === "refresh") button.title = "Reload this chat, preserve the current draft and return to the bottom.";
      actions.append(button);
    }

    // The inline control stays in the conversation. The optional compact menu
    // uses the same actions without jumping away from the reader's position.
    actions.addEventListener("click", event => {
      const button = event.target instanceof Element ? event.target.closest("button[data-action]") : null;
      if (!button || button.hidden || !control.isConnected || !windowControlsAvailable()) return;
      event.preventDefault();
      event.stopPropagation();
      const action = button.dataset.action;
      closeMenu?.();
      if (action === "refresh") {
        refreshChatForPerformance();
        return;
      }
      const config = chatWindowConfig();
      const next = action === "older" ? chatWindowVisibleCount + config.reveal :
        action === "all" ? Infinity : config.keep;
      const source = action === "fold" ? "performance-window-refold" : "performance-window-show-" + action;
      changeVisibleWindow(next, source, compact ? null : control);
    });
    return control;
  }

  function updateChatWindowControl(control, hiddenCount, total, config) {
    const status = control.firstElementChild;
    const [older, all, fold] = control.lastElementChild.children;
    const compact = control.tagName === "DETAILS";
    const statusText = compact
      ? (hiddenCount ? `Long chat · ${hiddenCount} folded` : `Long chat · ${total} shown`)
      : (hiddenCount
        ? `${hiddenCount} older message${hiddenCount === 1 ? "" : "s"} folded · ${total - hiddenCount} shown`
        : `All ${total} messages shown`);
    if (status.textContent !== statusText) status.textContent = statusText;
    const label = hiddenCount ? `Show ${Math.min(config.reveal, hiddenCount)} older` : "Show older";
    if (older.textContent !== label) older.textContent = label;
    const focused = document.activeElement;
    if (older.hidden !== !hiddenCount) older.hidden = !hiddenCount;
    if (all.hidden !== !hiddenCount) all.hidden = !hiddenCount;
    if (fold.hidden !== !!hiddenCount) fold.hidden = !!hiddenCount;
    if (focused?.hidden && focused.parentElement === control.lastElementChild) {
      (hiddenCount ? older : fold).focus({ preventScroll: true });
    }
  }

  DS.createChatWindowMenu = function createChatWindowMenu(closeMenu) {
    if (!windowControlsAvailable()) return null;
    const control = makeChatWindowControl(closeMenu);
    const hidden = DS.state.performanceWindowHiddenCount;
    updateChatWindowControl(control, hidden, hidden + DS.state.performanceWindowVisibleCount, chatWindowConfig());
    return control;
  };

  function ensureChatWindowControl(first, hiddenCount, total, config) {
    if (settings().showChatWindowControls === false || !first?.parentElement) {
      removeChatWindowControl();
      return;
    }
    // Folded rows have display:none. The first mounted row is a stable anchor
    // even when the visible boundary changes with every new reply. Keep the
    // native history loader above us and keep QoL out of message text/exports.
    chatWindowControl ||= makeChatWindowControl();
    if (chatWindowControl.nextElementSibling !== first) first.before(chatWindowControl);
    updateChatWindowControl(chatWindowControl, hiddenCount, total, config);
    const menu = document.getElementById("ds-long-chat-window-menu");
    if (menu) updateChatWindowControl(menu, hiddenCount, total, config);
  }

  function applyChatWindowing(roots) {
    // The toolbar is optional. Message folding remains enabled with Performance
    // Mode, and restoring the toolbar lets the user reveal folded history.
    const config = chatWindowConfig();
    const routeKey = chatRouteKey();
    if (chatWindowRouteKey !== routeKey) {
      clearChatWindowState({ keepRoute: true });
      chatWindowRouteKey = routeKey;
      chatWindowVisibleCount = config.keep;
    }

    if (roots.length < config.threshold) {
      clearChatWindowState({ keepRoute: true });
      chatWindowRouteKey = routeKey;
      return false;
    }

    const scroller = scrollContainerFor(roots);
    const wasNearBottom = nearBottom(scroller);
    if (!chatWindowApplied && !wasNearBottom) {
      // Do not suddenly hide the section somebody is actively reading. The
      // guard activates once they return to the normal bottom-of-chat position.
      return false;
    }

    const firstApply = !chatWindowApplied;
    chatWindowApplied = true;
    if (!chatWindowVisibleCount) chatWindowVisibleCount = config.keep;
    chatWindowVisibleCount = Math.max(config.keep, Math.min(roots.length, chatWindowVisibleCount));
    const hiddenCount = Math.max(0, roots.length - chatWindowVisibleCount);

    scheduleChunkedDomWork("message-window", roots, (root, index) => {
      const hidden = index < hiddenCount;
      root.classList.toggle("ds-chat-message-windowed", hidden);
      root.classList.toggle("ds-chat-message-far", hidden);
    }, { needsUpdate: (root, index) => root.classList.contains("ds-chat-message-windowed") !== (index < hiddenCount) ||
      root.classList.contains("ds-chat-message-far") !== (index < hiddenCount) });

    DS.state.performanceWindowHiddenCount = hiddenCount;
    DS.state.performanceWindowVisibleCount = roots.length - hiddenCount;
    ensureChatWindowControl(roots[0], hiddenCount, roots.length, config);

    if (firstApply && wasNearBottom) {
      requestAnimationFrame(() => scrollToBottom(scroller));
    }
    return true;
  }

  function clearNativeCardMenuState() {
    clearTimeout(menuCleanupTimer);
    menuCleanupTimer = 0;
    if (menuCard?.classList) menuCard.classList.remove("ds-listing-card-menu-open");
    menuCard = null;
    document.querySelectorAll(".ds-native-card-actions-menu").forEach(menu => menu.classList.remove("ds-native-card-actions-menu"));
  }

  function markNativeCardActionsMenu(card) {
    if (!card?.isConnected) return;
    menuCard = card;
    card.classList.add("ds-listing-card-menu-open");
    const findMenu = () => {
      // A full-document scan of every DIV/LI (and its descendant text) could
      // occupy the mobile main thread for hundreds of milliseconds, repeated
      // three times per menu opening. Search interactive menu items first.
      const isLessLike = el => String(el?.textContent || "").trim().toLowerCase() === "less like this" && !!el.getClientRects?.().length;
      let item = null;
      for (const candidate of document.querySelectorAll(
        '[role="menuitem"], [role="option"], button[aria-label*="less like" i], button[title*="less like" i]'
      )) {
        if (isLessLike(candidate)) { item = candidate; break; }
      }
      // Some native menu layouts use plain divs. Only traverse mounted menu
      // surfaces, never all divs across a listing containing hundreds of bots.
      if (!item) {
        for (const surface of document.querySelectorAll(
          '[role="menu"], [data-radix-menu-content], [data-menu-content]'
        )) {
          for (const candidate of surface.querySelectorAll('button, div, li')) {
            if (isLessLike(candidate)) { item = candidate; break; }
          }
          if (item) break;
        }
      }
      if (!item) return;
      let menu = item.closest?.('[role="menu"], [data-radix-menu-content], [data-menu-content]') || null;
      if (!menu) {
        let node = item.parentElement;
        for (let depth = 0; node && depth < 5; depth++, node = node.parentElement) {
          const rect = node.getBoundingClientRect?.();
          const text = String(node.textContent || "");
          if (rect && rect.width > 80 && rect.width < 520 && rect.height < 900 && /Less Like This/i.test(text) && /(Report|Share|Block Creator|Less Like This)/i.test(text)) {
            menu = node;
            break;
          }
        }
      }
      menu?.classList?.add("ds-native-card-actions-menu");
    };
    [0, 50, 150].forEach(delay => setTimeout(findMenu, delay));
    clearTimeout(menuCleanupTimer);
    menuCleanupTimer = setTimeout(() => {
      if (!document.querySelector(".ds-native-card-actions-menu")) clearNativeCardMenuState();
    }, 5000);
  }

  function installNativeCardMenuHooks() {
    if (menuHooksInstalled) return;
    menuHooksInstalled = true;
    document.addEventListener("click", event => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target || target.closest?.("#ds-qol-panel")) return;
      const button = target.closest?.("button");
      const ellipsis = target.closest?.("svg.lucide-ellipsis, svg.lucide-ellipsis-vertical") ||
        button?.querySelector?.("svg.lucide-ellipsis, svg.lucide-ellipsis-vertical");
      const label = String(button?.getAttribute?.("aria-label") || button?.title || button?.dataset?.testid || "");
      const isMore = !!ellipsis || /more|action|ellipsis|menu/i.test(label);
      // Most clicks are not menu opens. Avoid enumerating every card for
      // ordinary taps or controls outside a bot card.
      let card = target.closest?.(".ds-listing-card-lite, [data-testid='CharacterCard'], [data-testid='ChatbotCard']") || null;
      if (!card && isMore) {
        card = (DS.collectCards?.() || []).find(item => item?.card?.contains?.(target))?.card || null;
      }
      if (!card) {
        if (menuCard) setTimeout(() => {
          if (!document.querySelector(".ds-native-card-actions-menu")) clearNativeCardMenuState();
        }, 100);
        return;
      }
      if (!isMore) {
        if (menuCard) setTimeout(() => {
          if (!document.querySelector(".ds-native-card-actions-menu")) clearNativeCardMenuState();
        }, 100);
        return;
      }
      clearNativeCardMenuState();
      markNativeCardActionsMenu(card);
    }, true);
    document.addEventListener("keydown", event => {
      if (event.key === "Escape") clearNativeCardMenuState();
    }, true);
  }

  function clearListingClasses() {
    // Chat/message passes call this helper frequently. When no listing guard
    // was ever active, do not scan the whole document looking for stale menus.
    if (!DS.state.listingPerformanceWasActive && !listingPaintCards.size && !menuCard &&
        listingPaintRevision < 0 &&
        !document.documentElement.classList.contains("ds-listing-performance")) return;
    clearNativeCardMenuState();
    DS.setClassState?.(document.documentElement, "ds-listing-performance", false);
    // Only touch cards this helper marked. A document-wide cleanup scan on a
    // large My Creations page defeats the point of the paint guard.
    for (const card of listingPaintCards) {
      if (card?.classList) card.classList.remove("ds-listing-card-lite");
    }
    listingPaintCards = new Set();
    listingPaintRevision = -1;
    listingPaintKey = "";
    DS.state.listingPerformanceWasActive = false;
  }

  function applyListingPaintGuard() {
    const s = settings();
    const page = DS.getPageState?.() || {};
    const listing = page.routeType === "listing" || page.routeType === "creator-listing";
    if (!s.enabled || !listing) {
      clearListingClasses();
      return;
    }

    const configured = String(s.runtimePerformanceMode || "adaptive");
    const revision = Number(DS.state?.domRevision || 0);
    const routeKey = `${page.routeType || ""}|${location.pathname || ""}|${location.search || ""}|${configured}`;
    if (listingPaintRevision === revision && listingPaintKey === routeKey) return;
    listingPaintRevision = revision;
    listingPaintKey = routeKey;

    const cards = DS.collectCards?.() || [];
    const strongMode = configured === "aggressive" || configured === "maximum";
    const active = cards.length >= 60 && (strongMode || (configured === "adaptive" && cards.length >= 120));
    DS.setClassState?.(document.documentElement, "ds-listing-performance", active);
    if (!active) {
      for (const card of listingPaintCards) {
        if (card?.classList) card.classList.remove("ds-listing-card-lite");
      }
      listingPaintCards = new Set();
      DS.state.listingPerformanceWasActive = false;
      return;
    }

    const activeCards = new Set();
    for (const item of cards) {
      const card = item?.card;
      if (!card) continue;
      if (!card.classList.contains("ds-listing-card-lite")) card.classList.add("ds-listing-card-lite");
      activeCards.add(card);
    }
    for (const card of listingPaintCards) {
      if (!activeCards.has(card) && card?.classList) card.classList.remove("ds-listing-card-lite");
    }
    listingPaintCards = activeCards;
    installNativeCardMenuHooks();
    DS.state.listingPerformanceWasActive = true;
  }

  // Listing pages have their own scheduler lane. Expose the paint guard so it
  // actually runs there; older builds only called applyPerformanceMode from
  // the single-chat lane, leaving the listing optimization dormant.
  DS.applyListingPerformanceMode = applyListingPaintGuard;
  DS.removeListingPerformanceMode = clearListingClasses;

  DS.applyPerformanceMode = function applyPerformanceMode() {
    const s = settings();
    // Listing paint protection has its own route-specific lane. Do not run
    // listing cleanup (or a document-wide menu query) for every chat reply.
    if (DS.state?.listingPerformanceWasActive) clearListingClasses();
    const active = isActiveChatPerformance();

    // A newly mounted reply gets the main thread first. Performance folding and
    // reclassification are maintenance work and can safely wait until the native
    // render quiet window has ended.
    const replyQuietUntil = Number(DS.state?.chatReplyRenderQuietUntil || 0);
    if (active && replyQuietUntil > Date.now()) {
      if(deferredPerformanceTimer&&deferredPerformanceDeadline===replyQuietUntil)return;
      clearTimeout(deferredPerformanceTimer);deferredPerformanceDeadline=replyQuietUntil;
      deferredPerformanceTimer = setTimeout(() => {
        deferredPerformanceTimer = 0;deferredPerformanceDeadline=0;
        try { DS.applyPerformanceMode?.(); } catch {}
      }, Math.max(40, replyQuietUntil - Date.now() + 40));
      return;
    }
    const dedicatedWorker = !!(
      DS.state?.qolBackgroundWorker ||
      document.documentElement?.getAttribute?.("data-ds-qol-background-worker")
    );
    const hiddenPaused = !!(s.enabled && s.pauseQolInHiddenTabs && document.hidden && !dedicatedWorker);

    DS.setClassState?.(document.documentElement, "ds-qol-hidden-tab-paused", hiddenPaused);

    if (!active) {
      DS.setClassState?.(document.documentElement, "ds-chat-performance", false);
      if (chunkedDomJobs.size || DS.state.performanceModeApplied || document.querySelector(".ds-chat-message-lite, .ds-chat-message-far, .ds-chat-message-windowed")) {
        clearMessageClasses();
      }
      DS.state.performanceModeApplied = false;
      DS.state.performanceModeRevision = -1;
      DS.state.performanceModeMessageCount = 0;
      return;
    }

    const revision = Number(DS.state.domRevision || 0);
    const planKey = `${chatRouteKey()}|${performanceProfile()}|${pressureMaximumActive()}|${desktopAppGuardActive()}`;
    if (
      DS.state.performanceModeApplied && DS.state.performanceModePlanKey === planKey &&
      DS.state.performanceModeRevision === revision &&
      DS.state.performanceModeWindowControlsVisible === (s.showChatWindowControls !== false) &&
      (!chatWindowApplied || s.showChatWindowControls === false || chatWindowControl?.isConnected)
    ) {
      return;
    }

    const roots = messageRoots();
    const threshold = pressureMaximumActive()
      ? PRESSURE_MAXIMUM_WINDOW.threshold
      : (desktopAppGuardActive() ? DESKTOP_APP_LONG_CHAT_THRESHOLD : LONG_CHAT_THRESHOLD);
    const longChat = roots.length >= threshold;
    const env = DS.getRuntimeEnvironment?.() || DS.getAndroidEnvironment?.() || {};
    const earlyAndroidLight = !!env.android && roots.length >= ANDROID_EARLY_LIGHT_THRESHOLD;
    const lightweight = longChat || earlyAndroidLight;
    DS.setClassState?.(document.documentElement, "ds-chat-performance", lightweight);

    if (lightweight) {
      applyStaticLightweightClasses(roots);
      if (longChat) applyChatWindowing(roots);
      else if (chatWindowApplied || chatWindowControl?.isConnected || Number(DS.state.performanceWindowHiddenCount || 0)) {
        // A younger chat must never inherit an older chat's folded messages.
        clearChatWindowState();
      }
    } else if (chunkedDomJobs.size || DS.state.performanceModeApplied || document.querySelector(".ds-chat-message-lite, .ds-chat-message-far, .ds-chat-message-windowed")) {
      clearMessageClasses();
    }

    DS.state.performanceModeApplied = lightweight;
    DS.state.performanceModePlanKey = planKey;
    DS.state.performanceModeRevision = revision;
    DS.state.performanceModeWindowControlsVisible = s.showChatWindowControls !== false;
    DS.state.performanceModeMessageCount = roots.length;
  };

  schedulePerformanceReloadRestore();
  DS.registerForegroundCheck?.("large-chat-auto-reload", {
    wanted: autoLongChatReloadWanted, initialDelay: 1400, interval: 2500,
    run: evaluateAutoLongChatReload,
    onStop: () => { clearTimeout(autoReloadTimer); autoReloadTimer = 0; }
  });
})();

}
