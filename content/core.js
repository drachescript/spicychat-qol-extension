// Keep a paused tab free of extension DOM work and runtime initialization.
if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";

  const DS = window.DragonScriptQoL = window.DragonScriptQoL || {};
  const lifecycle = window.DSQAndroidLifecycle;
  DS.androidLifecycle = lifecycle;
  DS.androidDirtyStorageKeys = new Set();
  DS.canStartForegroundWork = () => lifecycle?.canStart() !== false;
  DS.foregroundWorkToken = () => lifecycle?.capture();
  DS.foregroundWorkCurrent = token => !lifecycle || lifecycle.current(token);
  const foregroundError = () => new Error("foreground-tab-required");
  const requireForeground = () => { if (!DS.canStartForegroundWork()) throw foregroundError(); };
  const requireCurrent = token => { if (!DS.foregroundWorkCurrent(token)) throw foregroundError(); };

  // Per-tab runtime gate: only affects QoL's ISOLATED content-script world.
  // Native SpicyChat uses a separate JS world and keeps its own timers/observers.
  // Pausing leaves already-added HTML/CSS untouched; resume uses a page reload.
  const QOL_TAB_PAUSE_KEY = "ds-qol-tab-paused-v1";
  // Recognition only: the rating listener still validates the job and document IDs.
  DS.isQuickDislikeJobDocument = function () {
    try {
      const p = new URLSearchParams(location.search || ""), m = /^\/chat\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/?$/i.exec(location.pathname);
      return p.get("dsQuickDislike") === "1" && !!m && p.get("dsQuickBotId")?.toLowerCase() === m[1].toLowerCase() && !!p.get("dsQuickJobId");
    } catch { return false; }
  };
  DS.isQolWorkerTab = function () {
    if (DS.isQuickDislikeJobDocument()) return true;
    try {
      if (/^\/chatbot\/edit\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\/?$/i.test(location.pathname) && new URLSearchParams(location.search).get("dsQolBotBackupWorker") === "1") return true;
      if (/dsQol(?:BotStatusWorker|RecommendationWorker|LorebookBackupWorker|ListingRefillWorker|QuickDislikeWorker|QuickLessLikeWorker)=1/i.test(location.search)) return true;
      return /^(?:bot-status|lorebook-backup|recommendation|listing-refill|quick-dislike|less-like)$/.test(String(sessionStorage.getItem("dsQolBackgroundWorkerKind") || ""));
    } catch { return false; }
  };
  const nativeQolTimers = {
    timeout: window.setTimeout.bind(window),
    interval: window.setInterval.bind(window),
    clearTimeout: window.clearTimeout.bind(window),
    clearInterval: window.clearInterval.bind(window),
    raf: window.requestAnimationFrame?.bind(window),
    cancelRaf: window.cancelAnimationFrame?.bind(window),
    idle: window.requestIdleCallback?.bind(window),
    cancelIdle: window.cancelIdleCallback?.bind(window)
  };
  const qolTimeouts = new Set();
  const qolIntervals = new Set();
  const qolFrames = new Set();
  const qolIdleCalls = new Set();
  const qolObservers = new Set();
  const qolDocumentListeners = new Set();
  let qolRuntimeSuspended = false;
  const tabPausedForRuntime = () => qolRuntimeSuspended || (!DS.isQolWorkerTab() && (() => {
    try { return sessionStorage.getItem(QOL_TAB_PAUSE_KEY) === "1"; }
    catch { return false; }
  })());
  // Preserve native functions for the state-control message listener's reload.
  DS.reloadAfterTabResume = () => nativeQolTimers.timeout(() => { try { location.reload(); } catch {} }, 100);
  if (!DS.isQolWorkerTab()) {
    // Track document/window event handlers, too. These otherwise keep reacting
    // to native scroll, keyboard and visibility events after a live tab pause.
    for (const target of [window, document]) {
      const nativeAdd = target.addEventListener.bind(target);
      const nativeRemove = target.removeEventListener.bind(target);
      // Retain only active listeners. Once/removed/aborted listeners must not
      // hold callbacks and old route DOM for the lifetime of a WebView.
      const byType = new Map();
      const captureOf = options => typeof options === "boolean" ? options : !!options?.capture;
      function forget(record) {
        record.map.delete(record.callback);
        qolDocumentListeners.delete(record);
        record.signal?.removeEventListener?.("abort", record.abort);
      }
      target.addEventListener = function (type, callback, options) {
        if (tabPausedForRuntime() || !callback || options?.signal?.aborted) return;
        const key = `${type}|${captureOf(options)}`;
        if (!byType.has(key)) byType.set(key, new Map());
        const map = byType.get(key);
        if (map.has(callback)) return;
        const record = { nativeRemove, type, callback, options, map, signal: options?.signal };
        record.wrapped = options?.once ? function (event) {
          forget(record);
          if (typeof callback === "function") return callback.call(this, event);
          return callback.handleEvent?.(event);
        } : callback;
        record.abort = () => forget(record);
        const result = nativeAdd(type, record.wrapped, options);
        map.set(callback, record); qolDocumentListeners.add(record);
        record.signal?.addEventListener?.("abort", record.abort, { once: true });
        return result;
      };
      target.removeEventListener = function (type, callback, options) {
        const record = byType.get(`${type}|${captureOf(options)}`)?.get(callback);
        if (record) forget(record);
        return nativeRemove(type, record?.wrapped || callback, options);
      };
    }
    window.setTimeout = function (callback, delay, ...args) {
      if (tabPausedForRuntime()) return 0;
      if (typeof callback !== "function") return nativeQolTimers.timeout(callback, delay, ...args);
      let id = 0;
      id = nativeQolTimers.timeout((...params) => {
        qolTimeouts.delete(id);
        if (!tabPausedForRuntime()) callback(...params);
      }, delay, ...args);
      qolTimeouts.add(id);
      return id;
    };
    window.setInterval = function (callback, delay, ...args) {
      if (tabPausedForRuntime()) return 0;
      const id = nativeQolTimers.interval((...params) => {
        if (!tabPausedForRuntime()) {
          if (typeof callback === "function") callback(...params);
        }
      }, delay, ...args);
      qolIntervals.add(id);
      return id;
    };
    window.clearTimeout = function (id) { qolTimeouts.delete(id); return nativeQolTimers.clearTimeout(id); };
    window.clearInterval = function (id) { qolIntervals.delete(id); return nativeQolTimers.clearInterval(id); };
    if (nativeQolTimers.raf) {
      window.requestAnimationFrame = function (callback) {
        if (tabPausedForRuntime()) return 0;
        let id = 0;
        id = nativeQolTimers.raf(time => {
          qolFrames.delete(id);
          if (!tabPausedForRuntime()) callback(time);
        });
        qolFrames.add(id);
        return id;
      };
      window.cancelAnimationFrame = function (id) { qolFrames.delete(id); return nativeQolTimers.cancelRaf(id); };
    }
    if (nativeQolTimers.idle) {
      window.requestIdleCallback = function (callback, options) {
        if (tabPausedForRuntime()) return 0;
        let id = 0;
        id = nativeQolTimers.idle(deadline => {
          qolIdleCalls.delete(id);
          if (!tabPausedForRuntime()) callback(deadline);
        }, options);
        qolIdleCalls.add(id);
        return id;
      };
      window.cancelIdleCallback = function (id) { qolIdleCalls.delete(id); return nativeQolTimers.cancelIdle(id); };
    }
    if (typeof window.MutationObserver === "function") {
      const NativeObserver = window.MutationObserver;
      window.MutationObserver = class QoLTrackedMutationObserver extends NativeObserver {
        constructor(callback) {
          super((mutations, observer) => { if (!tabPausedForRuntime()) callback(mutations, observer); });
        }
        observe(...args) {
          if (tabPausedForRuntime()) return;
          const result = super.observe(...args);
          qolObservers.add(this);
          return result;
        }
        disconnect() { qolObservers.delete(this); return super.disconnect(); }
      };
    }
    if (typeof window.PerformanceObserver === "function") {
      const NativeObserver = window.PerformanceObserver;
      window.PerformanceObserver = class QoLTrackedPerformanceObserver extends NativeObserver {
        constructor(callback) {
          super((entries, observer) => { if (!tabPausedForRuntime()) callback(entries, observer); });
        }
        observe(...args) {
          if (tabPausedForRuntime()) return;
          const result = super.observe(...args);
          qolObservers.add(this);
          return result;
        }
        disconnect() { qolObservers.delete(this); return super.disconnect(); }
      };
    }
  }
  DS.pauseQolTabRuntime = function () {
    if (DS.isQolWorkerTab()) return;
    DS.removeContinueQueue?.();
    DS.removeAutoImage?.();
    qolRuntimeSuspended = true;
    for (const id of qolTimeouts) nativeQolTimers.clearTimeout(id);
    for (const id of qolIntervals) nativeQolTimers.clearInterval(id);
    for (const id of qolFrames) nativeQolTimers.cancelRaf?.(id);
    for (const id of qolIdleCalls) nativeQolTimers.cancelIdle?.(id);
    for (const observer of qolObservers) { try { observer.disconnect(); } catch {} }
    for (const record of qolDocumentListeners) {
      try { record.nativeRemove(record.type, record.wrapped, record.options); record.map.delete(record.callback); record.signal?.removeEventListener?.("abort", record.abort); } catch {}
    }
    qolTimeouts.clear(); qolIntervals.clear(); qolFrames.clear(); qolIdleCalls.clear(); qolObservers.clear();
    qolDocumentListeners.clear();
    try { window.DSCardTokenBridgeLoader?.disable?.(); } catch {}
    try { window.dispatchEvent(new CustomEvent("ds-qol-card-token-bridge-control-v1", { detail: { enabled: false } })); } catch {}
  };


  // Low-risk presentation/observation timers only. Do not use for generation,
  // import/export, heartbeats or other work that must survive hidden tabs.
  const foregroundChecks = new Map();
  let foregroundChecksStarted = false;
  let foregroundChecksPageHidden = false;
  let foregroundChecksNativeSuspended = false;
  // A broken optional check must not prevent the page runtime from starting.
  // Quarantine for this document only; never retry repeatedly on visibility changes.
  function guardForegroundCheck(task, action) {
    if (task.failed) return;
    try { return action(); }
    catch (error) {
      if (DS.androidLifecycle?.isRestriction?.(error)) throw error;
      task.failed = true;
      try { stopForegroundCheck(task); } catch {}
      DS.noteRuntimeStartupWarning?.(`foreground-${task.name}`, error);
    }
  }
  function foregroundCheckEligible(task) {
    return foregroundChecksStarted && !foregroundChecksPageHidden &&
      !foregroundChecksNativeSuspended && !document.hidden && !DS.isQolPausedForTab?.() &&
      DS.canStartForegroundWork() && DS.state?.persistedSettingsReady &&
      DS.state?.settings?.enabled && !DS.state?.qolBackgroundWorker && !DS.isQolWorkerTab() && task.wanted();
  }
  function stopForegroundCheck(task) {
    if (task.timer) clearTimeout(task.timer);
    task.timer = 0;
    task.dueAt = 0;
    if (task.active) { task.active = false; task.onStop?.(); }
  }
  function queueForegroundCheck(task, delay) {
    task.dueAt = Date.now() + delay;
    task.timer = setTimeout(() => {
      task.timer = 0;
      task.dueAt = 0;
      guardForegroundCheck(task, () => {
        if (!foregroundCheckEligible(task) || task.route !== location.href) {
          stopForegroundCheck(task);
          return;
        }
        task.lastRunAt = Date.now();
        task.run();
        if (task.active && foregroundCheckEligible(task) && task.route === location.href) queueForegroundCheck(task, typeof task.interval === "function" ? task.interval() : task.interval);
        else stopForegroundCheck(task);
      });
    }, delay);
  }
  DS.syncForegroundChecks = function () {
    for (const task of foregroundChecks.values()) {
      guardForegroundCheck(task, () => {
        if (!foregroundCheckEligible(task)) { stopForegroundCheck(task); task.onInactive?.(); return; }
        if (task.active && task.route === location.href) return;
        stopForegroundCheck(task);
        task.active = true;
        task.route = location.href;
        task.lastRunAt = 0;
        queueForegroundCheck(task, task.initialDelay);
      });
    }
  };
  DS.registerForegroundCheck = function (name, config) {
    if (foregroundChecks.has(name)) return;
    foregroundChecks.set(name, { ...config, name, timer: 0, dueAt: 0, lastRunAt: 0, active: false, route: "" });
    if (foregroundChecksStarted) DS.syncForegroundChecks();
  };
  // A mutation may bring a fallback check forward, never postpone it or
  // exceed its original minimum cadence. Reuse the one outstanding timer.
  DS.requestForegroundCheck = function (name, delay) {
    const task = foregroundChecks.get(name);
    if (!task) return;
    guardForegroundCheck(task, () => {
      if (!task.active || !foregroundCheckEligible(task) || task.route !== location.href) return;
      const now = Date.now();
      const due = Math.max(now + delay, task.lastRunAt + (task.minInterval || 0));
      if (task.timer && task.dueAt <= due) return;
      if (task.timer) clearTimeout(task.timer);
      queueForegroundCheck(task, due - now);
    });
  };
  DS.setForegroundChecksSuspended = function (suspended) {
    foregroundChecksNativeSuspended = !!suspended;
    DS.syncForegroundChecks();
  };
  DS.startForegroundChecks = function () {
    if (foregroundChecksStarted) return;
    foregroundChecksStarted = true;
    document.addEventListener("visibilitychange", DS.syncForegroundChecks);
    window.addEventListener("pagehide", () => { foregroundChecksPageHidden = true; DS.syncForegroundChecks(); });
    window.addEventListener("pageshow", () => { foregroundChecksPageHidden = false; DS.syncForegroundChecks(); });
    DS.syncForegroundChecks();
  };

  DS.EXT_NAME = "SpicyChat QoL";
  DS.OPENED_KEY = "openedChats";
  DS.OPENED_META_KEY = "openedChatMeta";
  DS.OOC_TEMPLATES_KEY = "oocTemplates";
  DS.BLOCKED_BOTS_KEY = "blockedBots";
  DS.NOT_INTERESTED_KEY = "notInterestedBots";
  DS.PERSONAS_KEY = "personas";
  DS.PERSONA_ORG_KEY = "personaOrganization";
  DS.LEGACY_PERSONAS_KEY = "savedPersonas";
  DS.FAVORITE_CREATORS_KEY = "favoriteCreators";
  DS.FOLLOWED_CREATORS_KEY = "followedCreators";
  DS.FAVORITE_BOTS_KEY = "favoriteBots";
  DS.LATER_BOTS_KEY = "laterBots";
  DS.BOT_ORGANIZER_KEY = "botOrganization";
  DS.CHAT_ORGANIZER_KEY = "chatOrganization";
  DS.CHARACTER_QOL_PROFILES_KEY = "characterQolProfiles";
  DS.SAVED_TEXT_SNIPPETS_KEY = "savedTextSnippets";
  DS.CONTEXT_KEEPER_DATA_KEY = "contextKeeperData";
  DS.BOT_ARCHIVE_KEY = "botArchive";
  DS.BOT_AVAILABILITY_KEY = "botAvailability";
  DS.LOREBOOK_STATUS_KEY = "lorebookStatus";
  DS.LOREBOOK_BACKUPS_KEY = "lorebookBackups";
  DS.LOCAL_CHANGE_HISTORY_KEY = "localActionHistory";
  DS.CHAT_BOOKMARKS_KEY = "chatBookmarks";
  DS.RECENTLY_SEEN_BOTS_KEY = "recentlySeenBots";
  DS.PENDING_OPTIONS_NAV_KEY = "pendingOptionsNavigation";
  DS.GRANULAR_SETTING_PREFIX = "dsSettingV1:";
  DS.GRANULAR_SETTINGS_INDEX_KEY = "dsSettingsIndexV1";
  DS.GRANULAR_SETTINGS_MIGRATION_KEY = "dsGranularSettingsV1";
  DS.GRANULAR_SETTINGS_REVISION_KEY = "dsSettingsRevisionV1";

  const RUNTIME_LOG_SESSION_KEY = "ds-qol-runtime-log-v1";
  const RUNTIME_LOG_LIMIT = 160;
  const LARGE_STORAGE_KEYS = new Set([DS.BOT_ARCHIVE_KEY, DS.BOT_AVAILABILITY_KEY]);

  function safeRuntimeLogValue(value, max = 280) {
    if (value == null) return "";
    if (value instanceof Error) return String(value.name || "Error") + (value.message ? `: ${value.message}` : "");
    if (typeof value === "string") return value.slice(0, max);
    if (typeof value === "number" || typeof value === "boolean") return String(value);
    try {
      const shallow = {};
      for (const [key, item] of Object.entries(value).slice(0, 12)) {
        if (/text|message|content|prompt|memory|persona|note/i.test(key)) continue;
        shallow[key] = typeof item === "object" ? "[object]" : String(item).slice(0, 80);
      }
      return JSON.stringify(shallow).slice(0, max);
    } catch {
      return String(value).slice(0, max);
    }
  }

  function readRuntimeLog() {
    try {
      const parsed = JSON.parse(sessionStorage.getItem(RUNTIME_LOG_SESSION_KEY) || "[]");
      return Array.isArray(parsed) ? parsed.slice(-RUNTIME_LOG_LIMIT) : [];
    } catch {
      return [];
    }
  }

  const initialRuntimeLog = readRuntimeLog();
  DS.runtimeLog = function runtimeLog(level = "info", area = "core", message = "", detail = "") {
    const entry = {
      at: Date.now(),
      level: String(level || "info").slice(0, 16),
      area: String(area || "core").slice(0, 80),
      message: safeRuntimeLogValue(message, 320),
      detail: safeRuntimeLogValue(detail, 320)
    };
    const log = DS.state.runtimeLog || (DS.state.runtimeLog = []);
    log.push(entry);
    if (log.length > RUNTIME_LOG_LIMIT) log.splice(0, log.length - RUNTIME_LOG_LIMIT);
    try { sessionStorage.setItem(RUNTIME_LOG_SESSION_KEY, JSON.stringify(log)); } catch {}
    return entry;
  };
  DS.getRuntimeLog = function getRuntimeLog(limit = 60) {
    const count = Math.max(1, Math.min(RUNTIME_LOG_LIMIT, Number(limit) || 60));
    return [...(DS.state.runtimeLog || [])].slice(-count);
  };
  DS.clearRuntimeLog = function clearRuntimeLog() {
    DS.state.runtimeLog = [];
    try { sessionStorage.removeItem(RUNTIME_LOG_SESSION_KEY); } catch {}
  };
  function sanitizeParsedMarkup(root) {
    root.querySelectorAll?.("script, iframe, object, embed, link[rel='import']").forEach(node => node.remove());
    root.querySelectorAll?.("*").forEach(node => {
      for (const attr of [...(node.attributes || [])]) {
        const name = String(attr.name || "").toLowerCase();
        const value = String(attr.value || "").trim();
        if (name.startsWith("on") || name === "srcdoc") node.removeAttribute(attr.name);
        if ((name === "href" || name === "src" || name === "xlink:href") && /^javascript:/i.test(value)) node.removeAttribute(attr.name);
      }
    });
    return root;
  }

  function parseSanitizedHtml(markup) {
    const doc = new DOMParser().parseFromString(String(markup || ""), "text/html");
    sanitizeParsedMarkup(doc.body);
    return doc;
  }

  DS.parseSafeMarkupFirstElement = function parseSafeMarkupFirstElement(markup) {
    const doc = parseSanitizedHtml(markup);
    const first = doc.body.firstElementChild;
    return first ? document.importNode(first, true) : null;
  };

  DS.setSafeMarkup = function setSafeMarkup(host, markup) {
    if (!host) return null;
    const doc = parseSanitizedHtml(markup);
    const fragment = document.createDocumentFragment();
    for (const child of [...doc.body.childNodes]) fragment.appendChild(document.importNode(child, true));
    host.replaceChildren(fragment);
    return host;
  };

  DS.setSafeSvgMarkup = function setSafeSvgMarkup(host, markup) {
    if (!host) return null;
    const doc = new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg">${String(markup || "")}</svg>`, "image/svg+xml");
    const svgRoot = doc.documentElement;
    sanitizeParsedMarkup(svgRoot);
    const fragment = document.createDocumentFragment();
    for (const child of [...svgRoot.childNodes]) fragment.appendChild(document.importNode(child, true));
    host.replaceChildren(fragment);
    return host;
  };

  // Settings defaults are provided by core-settings-defaults.js.

  const TAB_QOL_PAUSED_KEY = QOL_TAB_PAUSE_KEY;

  function readTabQolPaused() {
    try { return !DS.isQolWorkerTab?.() && sessionStorage.getItem(TAB_QOL_PAUSED_KEY) === "1"; }
    catch { return false; }
  }

  DS.isQolPausedForTab = function isQolPausedForTab() {
    return readTabQolPaused();
  };

  DS.getQolTabState = function getQolTabState() {
    const globalEnabled = DS.state?.globalEnabledSetting !== false;
    const paused = globalEnabled && readTabQolPaused();
    return {
      globalEnabled,
      paused,
      enabled: globalEnabled && !paused
    };
  };

  DS.applyQolTabEnabledOverride = function applyQolTabEnabledOverride(settings) {
    const target = settings && typeof settings === "object" ? settings : {};
    const globalEnabled = target.enabled !== false;
    DS.state.globalEnabledSetting = globalEnabled;
    DS.state.tabQolPaused = globalEnabled && readTabQolPaused();
    target.enabled = globalEnabled && !DS.state.tabQolPaused;
    return target;
  };

  DS.setQolEnabledForTab = function setQolEnabledForTab(enabled) {
    try {
      if (enabled) sessionStorage.removeItem(TAB_QOL_PAUSED_KEY);
      else sessionStorage.setItem(TAB_QOL_PAUSED_KEY, "1");
    } catch {}

    const globalEnabled = DS.state?.globalEnabledSetting !== false;
    DS.state.tabQolPaused = globalEnabled && !enabled;
    if (DS.state?.settings) {
      DS.state.settings.enabled = globalEnabled && !!enabled;
      document.documentElement?.toggleAttribute?.("data-ds-full-card-descriptions", !!DS.state.settings.enabled && !!DS.state.settings.expandLongCardDescriptions);
      DS.syncForegroundChecks?.();
    }
    DS.state.disabledCleanupDone = false;
    DS.runtimeLog?.("info", "tab-control", enabled ? "QoL enabled for this tab" : "QoL paused for this tab");
    if (!enabled) DS.pauseQolTabRuntime?.();
    // A suspended runtime is not restarted in-place. A fresh load is required
    // to reinstall its detached observers and registered timeouts safely.
    else DS.reloadAfterTabResume?.();
    return DS.getQolTabState?.() || { globalEnabled, paused: !enabled, enabled: globalEnabled && !!enabled };
  };

  // Diagnostic-only startup state. This uses no DOM queries or polling and
  // deliberately includes no chat, character, or account data.
  const STARTUP_STAGES = new Set([
    "core-loaded", "waiting-for-modules", "main-registered", "loading-state",
    "state-loaded", "ready", "disabled", "worker", "missing-modules", "error"
  ]);
  const STARTUP_STEP_NAMES = new Set([
    "foreground-unsuspend", "foreground-start", "opened-tracker", "chat-menu-guards",
    "refresh-trackers", "adaptive-lifecycle", "typing-tracker", "performance-presentation",
    "chat-startup-quiet", "foreground-mobile-listing-layout", "foreground-bot-discovery",
    "foreground-message-toolbar-repair", "foreground-large-chat-auto-reload"
  ]);
  const startupWarnings = new Map();
  const safeStartupStep = value => STARTUP_STEP_NAMES.has(value) ? value : "";
  const safeStartupError = value => /^[A-Za-z][A-Za-z0-9]{0,63}$/.test(String(value || "")) ? String(value) : "Error";
  DS.noteRuntimeStartupWarning = function (step, error) {
    const name = safeStartupStep(step);
    if (!name || startupWarnings.has(name)) return;
    const errorType = safeStartupError(error?.name);
    startupWarnings.set(name, errorType);
    try { DS.runtimeLog?.("warn", "startup", `Optional runtime step failed: ${name}`, { errorType }); } catch {}
  };
  DS.runtimeStartup = {
    stage: "core-loaded", updatedAt: Date.now(), errorType: "", missingModules: []
  };
  DS.markRuntimeStartup = function markRuntimeStartup(stage, detail = {}) {
    if (!STARTUP_STAGES.has(stage)) return;
    DS.runtimeStartup = {
      stage,
      updatedAt: Date.now(),
      errorType: /^[A-Za-z][A-Za-z0-9]{0,63}$/.test(String(detail.errorType || "")) ? String(detail.errorType) : "",
      failedPhase: ["loading-state","state-loaded","foreground-checks","page-observer","critical-pass","update-toast"].includes(detail.failedPhase) ? detail.failedPhase : "",
      failedStep: safeStartupStep(detail.failedStep),
      failureKind: ["storage-busy", "storage-unavailable", "storage-timeout", "settings-projection-incomplete", "foreground-required", "other"].includes(detail.failureKind) ? detail.failureKind : "",
      missingModules: Array.isArray(detail.missingModules)
        ? detail.missingModules.slice(0, 6).map(name => String(name || "").slice(0, 100)) : []
    };
  };
  DS.getRuntimeStartup = () => ({ ...(DS.runtimeStartup || {}),
    missingModules: [...(DS.runtimeStartup?.missingModules || [])],
    warnings: [...startupWarnings].map(([step, errorType]) => ({step, errorType})) });
  // Positive native activity evidence at an existing action boundary. Absence
  // is not proof that another extension has no pending delayed action.
  DS.nativeGenerationActivityObserved = function() {
    return !!(window.__DSQ_DESKTOP_GENERATION_OBSERVED__?.() || document.querySelector(
      '[data-testid="ChatPage"] button[aria-label*="stop generating" i],[data-testid="ChatPage"] button[aria-label*="cancel generation" i],[data-testid="ChatV2MessageBox"] button[aria-label*="stop" i],[data-testid="ChatV2MessageBox"][aria-busy="true"]'));
  };
  DS.chatAutomationWorkObserved = function() {
    const retry=DS.state?.failedMessageAutoRetry;
    return !!((DS.hasActiveContinueWork?.() ?? DS.isContinueQueueRunning?.()) || DS.isAutoImageJobRunning?.() || retry?.timer || retry?.awaitingConfirmation);
  };
  // Register this early, before the large main runtime is assembled. If an
  // optional/required script fails later, Settings can still distinguish a
  // partial injection from a completely unreachable Android WebView.
  let lightDiagnosticsInstalled = false;
  DS.installLightDiagnostics = function installLightDiagnostics() {
    if (lightDiagnosticsInstalled) return true;
    // The native WebView shim normally exists before content injection, but a
    // temporarily missing transport must not silently disable the probe forever.
    // Later module registration can retry once without polling or duplicate listeners.
    try {
      const onMessage = (message, _sender, sendResponse) => {
        if(message?.type === "DSQ_CLEANUP_ACTIVITY_CHECK") {
          // Action-boundary probe only: no network, polling, content text or writes.
          // The native bridge is positive evidence, not a proof of inactivity.
          try{
            const state=DS.state||{};
            const composer=document.querySelector('[data-testid="ChatV2MessageBox"]');
            const draft=!!composer&&Array.from(composer.querySelectorAll('textarea,input[type="text"],[contenteditable="true"]')).some(el=>String(el.value??el.textContent??'').trim().length>0);
            const nativeStop=!!document.querySelector('[data-testid="ChatPage"] button[aria-label*="stop generating" i],[data-testid="ChatPage"] button[aria-label*="cancel generation" i],[data-testid="ChatV2MessageBox"] button[aria-label*="stop" i]');
            const protectedWork=!!(nativeStop||DS.nativeGenerationActivityObserved()||DS.chatAutomationWorkObserved()||state.activeMessageEditRoots?.size||state.bulkChatHistoryLoadActive||state.chatExportLock?.active||state.lorebookImportActive||state.lorebookNativeCaptureActive||state.manualImportRunning||DS.isQolWorkerTab?.()||DS.adaptiveConversationProtectionObserved?.());
            sendResponse({ok:true,url:location.href,protectedWork,draft,ready:DS.runtimeStartup?.stage==='ready'});
          }catch{sendResponse({ok:false});}
          return false;
        }
        if (message?.type !== "DS_GET_PAGE_DIAGNOSTICS_LIGHT") return false;
        try {
          const startup = DS.getRuntimeStartup();
          const perf = DS.state?.runtimePerformance || {};
          sendResponse({
            ok: true,
            runtimeReady: startup.stage === "ready",
            paused: !!DS.isQolPausedForTab?.(),
            startup,
            sampleAt: Date.now(),
            sampleKind: "lightweight-no-dom",
            messageCacheInvalidations: Number(perf.messageCacheInvalidations || 0),
            messageCacheInvalidationRequests: Number(perf.messageCacheInvalidationRequests || 0)
          });
        } catch (error) {
          sendResponse({ ok: false, errorType: String(error?.name || "Error").slice(0, 48), sampleKind: "lightweight-no-dom" });
        }
        return false; // Synchronous response; never holds an Android relay open.
      };
      const subscribe = globalThis.DSQBrowserApiCompat?.listenRuntime;
      if (typeof subscribe === "function") {
        if (!subscribe(onMessage)) return false;
      } else {
        // Older Android bundles may not include the early API helper yet.
        const event = globalThis.chrome?.runtime?.onMessage || globalThis.browser?.runtime?.onMessage;
        if (typeof event?.addListener !== "function") return false;
        event.addListener(onMessage);
      }
      lightDiagnosticsInstalled = true;
      return true;
    } catch { return false; }
  };
  DS.installLightDiagnostics();

  DS.state = {
    globalEnabledSetting: true,
    tabQolPaused: false,
    settings: { ...DS.DEFAULT_SETTINGS },
    openedChats: new Set(),
    openedChatMeta: {},
    blockedBots: {
      ids: [],
      names: [],
      meta: {}
    },
    rawBlockedBots: {
      ids: [],
      names: [],
      meta: {}
    },
    notInterestedBots: {
      ids: [],
      meta: {}
    },
    savedPersonas: [],
    favoriteCreators: { handles: [], meta: {} },
    followedCreators: { handles: [], meta: {} },
    favoriteBots: { ids: [], meta: {} },
    laterBots: { ids: [], meta: {} },
    botOrganization: { collections: [], meta: {} },
    chatOrganization: { meta: {} },
    recentlySeenBots: { entries: [] },
    characterQolProfiles: {},
    runTimer: null,
    lastUrl: location.href,
    manualImportRunning: false,
    quickPanelStatusTimer: null,
    chatListSorting: false,
    lastPersonaSaveHash: "",
    autoFillRunning: false,
    autoFillClicks: 0,
    autoFillUrl: location.href,
    domRevision: 0,
    messageTextRevision: 0,
    messageDirtyRoots: new Set(),
    messageRootRevisions: new WeakMap(),
    messageLaneRoots: null,
    messageResumeLazyUntil: 0,
    messageLazyScrollTimer: null,
    messageEnhancerSeen: new WeakSet(),
    messageEnhancerConfigSignature: "",
    loadedMessageRootsCache: { route: "", revision: -1, roots: [] },
    cardCache: null,
    cardCacheRevision: -1,
    cardCacheUrl: "",
    openedImportRevision: -1,
    lastMarkedChatId: "",
    blockedBotIdSet: new Set(),
    blockedBotNormalizedNameSet: new Set(),
    notInterestedBotIdSet: new Set(),
    favoriteBotIdSet: new Set(),
    laterBotIdSet: new Set(),
    preparedMatchers: {
      blockedNames: [],
      blockedTags: [],
      blockedWords: [],
      blockedCreators: []
    },
    performanceStats: {},
    runtimeLog: initialRuntimeLog,
    runtimePerformance: { sampleStartedAt: Date.now(), mutations: 0, qolOnlyMutations: 0, chatLocalMutations: 0, composerOnlyMutationSkips: 0, schedules: 0, criticalSchedules: 0, slowSchedules: 0, deferredWhileScrolling: 0, hiddenSkips: 0, messageCacheHits: 0, messageCacheMisses: 0, messageCacheInvalidations: 0, messageCacheInvalidationRequests: 0, messageCacheInvalidationDeduped: 0, messageCacheNonTextSkips: 0, messageCacheFingerprintSkips: 0, messageLaneScheduleCoalesced: 0, messageLaneChunkedPasses: 0, messageLaneChunkedRoots: 0, messageLaneDeferredRoots: 0, messageEnhancerIncrementalLanePasses: 0, messageEnhancerIncrementalLaneRoots: 0, criticalMessageEnhancerPassesDeferred: 0, quickPanelLayoutSkips: 0, quickPanelStateSkips: 0, quickPanelRenderQuietDeferrals: 0, routeFeatureStepSkips: 0, routeFeatureGroupSkips: 0, storageWriteRequests: 0, storageWriteBatches: 0, storageWriteKeys: 0, storageWriteMergedKeys: 0, storageWriteImmediateFlushes: 0 },
    messageTextCache: new WeakMap(),
    messageTextFingerprints: new WeakMap(),
    persistedSettings: { ...DS.DEFAULT_SETTINGS },
    platformEnvironment: null,
    platformDormantSettings: {}
  };

  DS.getPlatformEnvironment = function getPlatformEnvironment() {
    const platformApi = globalThis.SpicyChatQoLPlatform;
    const environment = platformApi?.detectEnvironment?.() || {
      platform: /Android/i.test(String(navigator.userAgent || "")) ? "android" : "desktop",
      android: /Android/i.test(String(navigator.userAgent || "")),
      desktop: !/Android/i.test(String(navigator.userAgent || "")),
      capabilities: {}
    };
    DS.state.platformEnvironment = environment;
    try {
      document.documentElement?.setAttribute?.("data-ds-platform", environment.platform || "desktop");
    } catch {}
    return environment;
  };

  DS.platformSupports = function platformSupports(capability) {
    const api = globalThis.SpicyChatQoLPlatform;
    const env = DS.state.platformEnvironment || DS.getPlatformEnvironment();
    if (typeof api?.supports === "function") return api.supports(capability, env);
    return true;
  };

  DS.settingCompatibility = function settingCompatibility(name) {
    const api = globalThis.SpicyChatQoLPlatform;
    const env = DS.state.platformEnvironment || DS.getPlatformEnvironment();
    return api?.settingCompatibility?.(name, env) || { supported: true, setting: String(name || ""), requires: [], missing: [], reason: "" };
  };

  DS.applyPlatformCompatibility = function applyPlatformCompatibility(desiredSettings) {
    const desired = desiredSettings && typeof desiredSettings === "object" ? { ...desiredSettings } : {};
    const api = globalThis.SpicyChatQoLPlatform;
    const env = DS.getPlatformEnvironment();
    if (typeof api?.applyEffectiveSettings !== "function") {
      DS.state.platformDormantSettings = {};
      return desired;
    }
    const result = api.applyEffectiveSettings(desired, DS.DEFAULT_SETTINGS, env);
    DS.state.platformDormantSettings = result?.dormant && typeof result.dormant === "object" ? result.dormant : {};
    return result?.settings && typeof result.settings === "object" ? result.settings : desired;
  };

  DS.getDesiredSetting = function getDesiredSetting(name) {
    const key = String(name || "");
    return Object.prototype.hasOwnProperty.call(DS.state.persistedSettings || {}, key)
      ? DS.state.persistedSettings[key]
      : DS.DEFAULT_SETTINGS[key];
  };

  // Keep small, content-free performance snapshots. Browser extensions use the
  // background IndexedDB writer; Android has no extension service worker and
  // persists an explicitly bounded timeline via the APK storage bridge.
  // No message text, account IDs, bot IDs, URLs, or runtime log details are stored.
  const androidSupportHistoryKey = "dsAndroidSupportHistoryV1";
  const androidSupportStore = window.__spicyChatQolAndroidApp === true ||
    chrome.runtime?.id === "spicychat-qol-android";
  const androidSupportMaxRows = 480; // 40 hours at a five-minute sample interval
  let androidSupportWrite = Promise.resolve();
  const appendAndroidSupportSnapshot = row => {
    androidSupportWrite = androidSupportWrite.catch(() => {}).then(async () => {
      if (typeof chrome.storage?.local?.get !== "function" ||
          typeof chrome.storage?.local?.set !== "function") return;
      if (!DS.canStartForegroundWork()) return;
      const ownership = DS.foregroundWorkToken();
      const reply = await chrome.storage.local.get(androidSupportHistoryKey);
      if (!DS.foregroundWorkCurrent(ownership) || lifecycle?.isRestriction(reply) || reply?.ok===false || !reply) return;
      const stored = reply[androidSupportHistoryKey];
      // Never overwrite a newer or unknown schema with a blank history.
      if (stored && (stored.schema !== 1 || !Array.isArray(stored.rows))) return;
      const state = stored || { schema: 1, next: 1, dropped: 0, rows: [] };
      const rows = state.rows;
      const last = rows[rows.length - 1];
      if (last && Date.now() - Number(last.at || 0) < 60000) return;
      const seq = Math.max(1, Number(state.next) || 1);
      rows.push({ ...row, at: Date.now(), seq });
      const excess = Math.max(0, rows.length - androidSupportMaxRows);
      if (excess) rows.splice(0, excess);
      if (!DS.foregroundWorkCurrent(ownership)) return;
      await chrome.storage.local.set({ [androidSupportHistoryKey]: {
        schema: 1, next: seq + 1,
        dropped: Math.max(0, Number(state.dropped) || 0) + excess,
        rows
      } });
    });
  };
  let supportLastSnapshot = 0;
  const sendSupportSnapshot = () => {
    if (!DS.canStartForegroundWork() || DS.isQolWorkerTab() || qolRuntimeSuspended || document.visibilityState === "hidden") return;
    if (Date.now() - supportLastSnapshot < (androidSupportStore ? 300000 : 45000)) return;
    const runtime = DS.state?.runtimePerformance || {};
    const wanted = ["mutations", "observerBatches", "qolOnlyMutations", "composerOnlyMutationSkips", "runtimeKernelRuns", "messageLaneRuns", "messageLaneScheduleRequests", "messageCacheHits", "messageCacheMisses", "messageCacheInvalidations", "quickPanelUpdateCoalesced", "typingDeferrals", "hiddenSkips", "longTasks", "maxLongTaskMs", "blockedBotMutationSkips", "routeFeatureStepSkips", "disabledFeatureStepSkips"];
    if(androidSupportStore)wanted.push("longTaskTotalMs","longTasksWithQolOverlap","longTasksWithoutQolOverlap","maxLongTaskWithQolOverlapMs","maxLongTaskWithoutQolOverlapMs","longTasksWithQolMeasuredSyncOverlap","longTasksWithQolWallOnlyOverlap");
    const metrics = {};
    for (const key of wanted) {
      if (Number.isFinite(Number(runtime[key]))) metrics[key] = Number(runtime[key]);
    }
    const path = location.pathname;
    const page = /^\/chat\//.test(path) ? "chat" : /^\/chats/.test(path) ? "chats" : /^\/lorebook/.test(path) ? "lorebook" : /^\/chatbot/.test(path) ? "editor" : /^(?:\/|\/recommended-bots|\/favorite-bots)$/.test(path) ? "listing" : "other";
    const recent = DS.getRuntimeLog?.(160) || [];
    const levels = { warn: 0, error: 0 };
    for (const event of recent) if (event.level === "warn" || event.level === "error") levels[event.level]++;
    supportLastSnapshot = Date.now();
    try {
      let version = String(document.documentElement?.getAttribute("data-ds-qol-version") || "0.2.92");
      try { version = String(chrome.runtime?.getManifest?.()?.version || version); } catch {}
      const row = { page, version, metrics, levels };
      if (androidSupportStore) void appendAndroidSupportSnapshot(row);
      else chrome.runtime.sendMessage({ type: "DS_SUPPORT_HISTORY_APPEND", row }, () => { void chrome.runtime.lastError; });
    } catch {}
  };
  if (!DS.isQolWorkerTab()) {
    setTimeout(sendSupportSnapshot, 30000);
    setInterval(sendSupportSnapshot, androidSupportStore ? 300000 : 120000);
  }

  DS.runtimeLog("info", "core", "Content runtime initialized", location.pathname || "/");

  DS.installCardSelectionGuard = function ({ active, resolve, select }) {
    let gesture = null;
    const listeners = [];
    const on = (type, fn, passive = true) => {
      window.addEventListener(type, fn, { capture: true, passive });
      listeners.push([type, fn]);
    };
    const candidate = event => active() && resolve(event.target);
    function begin(event, point, pointer) {
      gesture = null;
      const entry = candidate(event);
      if (!entry) return;
      gesture = { id: entry.id, pointer, x: point.clientX, y: point.clientY, moved: false, route: location.href, until: Date.now() + 1500 };
      event.stopImmediatePropagation();
    }
    function move(point) {
      if (gesture && Math.hypot(point.clientX - gesture.x, point.clientY - gesture.y) > 10) gesture.moved = true;
    }
    on("pointerdown", e => { if (e.button === 0 && e.isPrimary !== false) begin(e, e, e.pointerId); });
    on("pointermove", e => { if (gesture?.pointer === e.pointerId) move(e); });
    on("pointercancel", e => { if (gesture?.pointer === e.pointerId) gesture.moved = true; });
    on("pointerup", e => { if (gesture?.pointer === e.pointerId && active()) { move(e); gesture.until = Date.now() + 500; e.stopImmediatePropagation(); } });
    on("touchstart", e => {
      if (e.touches.length !== 1) { if (gesture) gesture.moved = true; return; }
      if (gesture && candidate(e)) e.stopImmediatePropagation();
      else begin(e, e.touches[0], "touch");
    });
    on("touchmove", e => { if (e.touches.length === 1) move(e.touches[0]); });
    on("touchcancel", () => { if (gesture) gesture.moved = true; });
    on("touchend", e => { if (gesture && active() && candidate(e)) { if (e.changedTouches[0]) move(e.changedTouches[0]); gesture.until = Date.now() + 500; e.stopImmediatePropagation(); } });
    on("click", e => {
      const entry = candidate(e);
      const prior = gesture && gesture.route === location.href && Date.now() <= gesture.until ? gesture : null;
      gesture = null;
      if (!entry) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (!prior || (!prior.moved && prior.id === entry.id)) select(entry);
    }, false);
    return () => { gesture = null; for (const [type, fn] of listeners) window.removeEventListener(type, fn, true); };
  };

  DS.makeRouteWorkGuard = function () {
    const route = location.href, epoch = Number(DS.state.routeWorkEpoch || 0), ownership = DS.foregroundWorkToken();
    let sliceAt = performance.now();
    const cancelled = new Error("Obsolete QoL route work");
    const active = () => DS.foregroundWorkCurrent(ownership) && location.href === route && Number(DS.state.routeWorkEpoch || 0) === epoch;
    const check = () => { if (!active()) throw cancelled; };
    const wrap = fn => async (...args) => {
      check();
      if (DS.isNativeAndroidStorage?.() && performance.now() - sliceAt >= 8) {
        await new Promise(resolve => nativeQolTimers.timeout(resolve, 0));
        check(); sliceAt = performance.now();
      }
      const result = await fn(...args); check(); return result;
    };
    return { active, check, wrap, cancelled };
  };

  DS.bumpDomRevision = function bumpDomRevision({ preserveListingCardCache = false } = {}) {
    DS.state.domRevision = Number(DS.state.domRevision || 0) + 1;
    if (DS.isDiscoveryListing?.() === false) DS.clearDiscoveryCardCache?.();
    if (DS.state.loadedMessageRootsCache) DS.state.loadedMessageRootsCache.revision = -1;
    // Native listing mutations are already recorded as changed card shells by
    // the shared page observer. Keep the old cache just long enough for
    // collectCards() to reconcile those cards instead of rescanning the grid.
    // Route changes, chat changes, and uncertain/large listing mutations still
    // invalidate the whole cache immediately.
    const dirty = DS.state.listingDirtyCards;
    const keep = preserveListingCardCache && Array.isArray(DS.state.cardCache) &&
      DS.state.cardCacheUrl === location.href && !DS.state.listingDirtyNeedsFullPass &&
      dirty instanceof Set && dirty.size > 0 && dirty.size < 96;
    if (!keep) {
      DS.state.cardCache = null;
      DS.state.cardCacheRevision = -1;
      DS.state.cardCacheUrl = "";
    }
  };

  DS.bumpCardFilterStateRevision = function bumpCardFilterStateRevision(reason = "other") {
    const perf = DS.state.runtimePerformance ||= {};
    const counts = perf.cardFilterRevisionSources ||= {};
    const source = ["storage", "language-cache-load", "language-profile", "language-card-batch", "language-card", "temporary-opened"].includes(reason) ? reason : "other";
    counts[source] = Math.min(1000000, Number(counts[source] || 0) + 1);
    DS.diagPerformance?.("card-filter-revision", { source });
    DS.state.cardFilterStateRevision = Number(DS.state.cardFilterStateRevision || 0) + 1;
    DS.state.cardHidingLastPassKey = "";
  };

  function prepareMatcherList(values) {
    const output = [];
    const seen = new Set();

    for (const rawValue of values || []) {
      const raw = String(rawValue || "").trim();
      if (!raw) continue;

      const needle = typeof DS.searchableTextForMatching === "function"
        ? DS.searchableTextForMatching(raw)
        : raw.toLowerCase().replace(/\s+/g, " ").trim();

      // Blocking/filter text often contains nicknames, punctuation and compact
      // fandom abbreviations (for example Simon 'Ghost', TF141 or TaskForce 141).
      // Keep the normal matcher, but also prepare a separator/camel-case tolerant
      // form so the card blocker can compare the same wording across display styles.
      const flexibleSource = raw
        .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
        .replace(/([A-Za-z])([0-9])/g, "$1 $2")
        .replace(/([0-9])([A-Za-z])/g, "$1 $2");
      const flexibleNeedle = typeof DS.searchableTextForMatching === "function"
        ? DS.searchableTextForMatching(flexibleSource)
        : flexibleSource.toLowerCase().replace(/\s+/g, " ").trim();
      const tokens = String(flexibleNeedle || needle || "").split(" ").filter(Boolean);
      const compact = tokens.join("");

      const dedupeKey = `${needle}|${flexibleNeedle}`;
      if (!needle || seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      output.push({ raw, needle, flexibleNeedle, tokens, compact });
    }

    return output;
  }

  // Favorite/Later toggles refresh the membership sets, but shouldn't recompile
  // the unrelated blocked-word/tag/name rules each time. Compare the actual
  // arrays, not their identity: imports can replace arrays and editors can mutate
  // an existing array in place.
  const matcherLookupCache = new Map();
  function preparedMatcherCache(name, values, signature) {
    const safeValues = Array.isArray(values) ? values : [];
    const fingerprint = `${signature}|${JSON.stringify(safeValues)}`;
    const cached = matcherLookupCache.get(name);
    if (cached?.fingerprint === fingerprint) {
      const metrics = DS.state?.runtimePerformance;
      if (metrics) metrics.preparedMatcherReuse = Number(metrics.preparedMatcherReuse || 0) + 1;
      return cached.matchers;
    }
    const matchers = prepareMatcherList(safeValues);
    matcherLookupCache.set(name, { fingerprint, matchers });
    return matchers;
  }

  DS.refreshFastLookupCaches = function refreshFastLookupCaches() {
    const settings = DS.state?.settings || {};
    const blocked = DS.state?.blockedBots || { ids: [], names: [] };
    const notInterested = DS.state?.notInterestedBots || { ids: [] };
    const favorites = DS.state?.favoriteBots || { ids: [] };
    const later = DS.state?.laterBots || { ids: [] };

    // These sets are also updated optimistically during user actions. Rebuild
    // them as before to reconcile storage rather than caching a stale Set.
    DS.state.blockedBotIdSet = new Set(blocked.ids || []);
    DS.state.blockedBotNormalizedNameSet = new Set((blocked.names || []).map(value => DS.normalize?.(value) || "").filter(Boolean));
    DS.state.notInterestedBotIdSet = new Set(notInterested.ids || []);
    DS.state.favoriteBotIdSet = new Set(favorites.ids || []);
    DS.state.laterBotIdSet = new Set(later.ids || []);
    const normalizeSignature = [settings.textNormalizationEnabled,
      settings.normalizeFancyUnicode, settings.normalizePunctuation,
      settings.normalizeInvisibleCharacters, settings.normalizeDecorativeSymbols,
      settings.normalizeEmojis].map(Boolean).join(":");
    DS.state.preparedMatchers = {
      blockedNames: preparedMatcherCache("names", blocked.names, normalizeSignature),
      blockedTags: preparedMatcherCache("tags", settings.blockedTags, normalizeSignature),
      blockedWords: preparedMatcherCache("words", settings.blockedWords, normalizeSignature),
      blockedCreators: preparedMatcherCache("creators", settings.blockedCreators, normalizeSignature)
    };
  };

  DS.isBlockedForOpenedHistory = function isBlockedForOpenedHistory(idValue, meta = {}) {
    const id = String(idValue || "").trim();
    const blocked = DS.state?.rawBlockedBots || { ids: [], names: [] };
    const legacy = DS.state?.settings || {};
    // Pending additions are not authority to remove opened-history entries.
    if (id && ((blocked.ids || []).includes(id) || (legacy.blockedBotIds || []).includes(id))) {
      return true;
    }

    const name = DS.normalize?.(meta?.name || meta?.title || "") || "";
    if (!name) return false;

    return [...(blocked.names || []), ...(legacy.blockedBotNames || [])].some(value => DS.normalize?.(value) === name);
  };

  DS.enforceBlockedPriorityOverOpened = async function enforceBlockedPriorityOverOpened(options = {}) {
    const opened = DS.state?.openedChats;
    if (!(opened instanceof Set) || !opened.size) return 0;

    DS.state.openedChatMeta = DS.state.openedChatMeta || {};
    let removed = 0;
    const raw = DS.state.rawBlockedBots || {}, legacy = DS.state.settings || {};
    const ids = new Set([...(raw.ids || []), ...(legacy.blockedBotIds || [])]);
    const names = new Set([...(raw.names || []), ...(legacy.blockedBotNames || [])].map(value => DS.normalize?.(value)).filter(Boolean));

    for (const id of [...opened]) {
      const meta = DS.state.openedChatMeta[id] || {};
      if (!ids.has(id) && !names.has(DS.normalize?.(meta.name || meta.title || ""))) continue;
      opened.delete(id);
      delete DS.state.openedChatMeta[id];
      removed++;
    }

    if (removed && options.persist !== false) {
      await DS.storageSet({
        [DS.OPENED_KEY]: [...opened],
        [DS.OPENED_META_KEY]: DS.state.openedChatMeta
      });
      DS.updateQuickPanel?.();
    }

    return removed;
  };

  const EXTENSION_CONTEXT_ORIGINAL_RUNTIME_ID = (() => {
    try { return String(globalThis.chrome?.runtime?.id || globalThis.browser?.runtime?.id || ""); }
    catch { return ""; }
  })();

  DS.isExtensionContextValid = function isExtensionContextValid() {
    try {
      const runtime = globalThis.chrome?.runtime || globalThis.browser?.runtime;
      const storage = globalThis.chrome?.storage?.local || globalThis.browser?.storage?.local;
      if (typeof storage?.get !== "function") return false;
      // Orion/iOS may omit runtime.id even when extension messages work.
      // Require a callable runtime transport or extension URL resolver, rather
      // than accepting arbitrary page shims just because storage exists.
      if (!runtime || (typeof runtime.sendMessage !== "function" && typeof runtime.getURL !== "function")) return false;
      // Chromium normally exposes an ID. If it was present at startup and
      // disappears after a reload, keep the existing stale-context recovery.
      if (EXTENSION_CONTEXT_ORIGINAL_RUNTIME_ID && !runtime.id) return false;
      // Orion may have no ID from the outset. Calling getURL("") as a liveness
      // probe is not portable there; trust available transport until a real
      // message/storage failure provides evidence of invalidation.
      if (EXTENSION_CONTEXT_ORIGINAL_RUNTIME_ID && typeof runtime.getURL === "function") runtime.getURL("");
      return true;
    } catch {
      return false;
    }
  };

  // Browser extension updates/reloads can invalidate an already-injected
  // content-script context while leaving its old DOM decorations behind.
  // Only self-reload when this page STARTED with a real extension context and
  // later lost it; Android/WebView shims that never had chrome.runtime are not
  // affected. This fixes stale pages where controls such as Keep/blocking stop
  // being maintained even though their previously-created DOM is still visible.
  const EXTENSION_CONTEXT_WAS_VALID_AT_START = DS.isExtensionContextValid();
  const EXTENSION_CONTEXT_RECOVERY_KEY = "dsQolInvalidatedContextReloadV1";
  const EXTENSION_CONTEXT_RECOVERY_GUARD_MS = 5 * 60 * 1000;
  let extensionContextRecoveryPending = false;
  let extensionContextInvalidSince = 0;

  function extensionContextRecoveryRoute() {
    return `${String(location.pathname || "")}${String(location.search || "")}`.slice(0, 600);
  }

  function recoverInvalidatedExtensionContext(trigger = "watchdog") {
    if (!EXTENSION_CONTEXT_WAS_VALID_AT_START || extensionContextRecoveryPending) return false;
    // The native wrapper owns reinjection and renderer recovery. A transient
    // bridge/context outage is not permission to reload a healthy native page.
    if (window.__spicyChatQolAndroidApp || window.__spicyChatQolAndroidWebView || DS.isNativeAndroidStorage?.()) return false;
    if (DS.isExtensionContextValid()) { extensionContextInvalidSince = 0; return false; }
    if (document.visibilityState !== "visible") return false;
    const nowProbe = Date.now();
    if (!extensionContextInvalidSince) {
      extensionContextInvalidSince = nowProbe;
      setTimeout(() => recoverInvalidatedExtensionContext("recheck"), 3000);
      return false;
    }
    if (nowProbe - extensionContextInvalidSince < 2500 || performance.now() < 30000 ||
        DS.state?.chatExportLock?.active || DS.state?.bulkChatHistoryLoadActive ||
        DS.nativeGenerationActivityObserved?.() || DS.hasActiveMessageEditor?.() ||
        document.activeElement?.matches?.('textarea,input,[contenteditable="true"]')) return false;

    const route = extensionContextRecoveryRoute();
    const now = Date.now();
    try {
      const previous = JSON.parse(sessionStorage.getItem(EXTENSION_CONTEXT_RECOVERY_KEY) || "null");
      if (previous && previous.route === route && Number(previous.at || 0) > now - EXTENSION_CONTEXT_RECOVERY_GUARD_MS) {
        return false;
      }
      sessionStorage.setItem(EXTENSION_CONTEXT_RECOVERY_KEY, JSON.stringify({ route, at: now, trigger: String(trigger || "watchdog") }));
    } catch {}

    extensionContextRecoveryPending = true;
    try {
      DS.runtimeLog?.("warn", "core", "Extension context invalidated; reloading page once", { trigger: String(trigger || "watchdog") });
    } catch {}
    setTimeout(() => {
      if (DS.isExtensionContextValid() || document.hidden || DS.state?.chatExportLock?.active ||
          DS.state?.bulkChatHistoryLoadActive || DS.nativeGenerationActivityObserved?.()) {
        extensionContextRecoveryPending = false; return;
      }
      try { location.reload(); } catch {}
    }, 120);
    return true;
  }

  if (EXTENSION_CONTEXT_WAS_VALID_AT_START) {
    // Mobile WebKit may suspend tabs for long periods; use existing focus/
    // visibility signals rather than waking it on a 15-second interval.
    if (!DS.getPlatformEnvironment?.()?.ios && !DS.getPlatformEnvironment?.()?.webview && !window.__spicyChatQolAndroidApp && !window.__spicyChatQolAndroidWebView && chrome.runtime?.id !== "spicychat-qol-android") {
      window.setInterval(() => recoverInvalidatedExtensionContext("interval"), 15000);
    }
    window.addEventListener("focus", () => recoverInvalidatedExtensionContext("focus"), true);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) recoverInvalidatedExtensionContext("visible");
    }, true);
  }

  const storageWriteQueue = {
    payload: {},
    waiters: [],
    timer: null,
    flushing: null,
    flushingKeys: new Set()
  };

  DS.state.settingsIndex = DS.state.settingsIndex instanceof Set ? DS.state.settingsIndex : new Set();
  DS.settingStorageKey = name => `${DS.GRANULAR_SETTING_PREFIX}${String(name || "").trim()}`;
  DS.settingNameFromStorageKey = key => {
    const value = String(key || "");
    return value.startsWith(DS.GRANULAR_SETTING_PREFIX) ? value.slice(DS.GRANULAR_SETTING_PREFIX.length) : "";
  };
  DS.hasSettingStorageChanges = changes => !!changes?.settings || Object.keys(changes || {}).some(key => key.startsWith(DS.GRANULAR_SETTING_PREFIX));

  function settingStorageValueMatches(left, right) {
    if (Object.is(left, right)) return true;
    if (left == null || right == null || typeof left !== "object" || typeof right !== "object") return false;
    try { return JSON.stringify(left) === JSON.stringify(right); }
    catch { return false; }
  }

  function appendGranularSettingsPatch(payload, patch, { comparePersisted = false, protectEnabled = false } = {}) {
    const source = patch && typeof patch === "object" && !Array.isArray(patch) ? patch : {};
    const persisted = DS.state?.persistedSettings || {};
    let indexChanged = false;
    let added = 0;
    for (const [name, rawValue] of Object.entries(source)) {
      if (!String(name || "").trim()) continue;
      const value = protectEnabled && name === "enabled"
        ? DS.state?.globalEnabledSetting !== false
        : rawValue;
      if (comparePersisted && settingStorageValueMatches(persisted[name], value)) continue;
      payload[DS.settingStorageKey(name)] = value;
      added += 1;
      if (!DS.state.settingsIndex.has(name)) { DS.state.settingsIndex.add(name); indexChanged = true; }
    }
    if (added) {
      if (indexChanged) payload[DS.GRANULAR_SETTINGS_INDEX_KEY] = [...DS.state.settingsIndex].sort();
      payload[DS.GRANULAR_SETTINGS_MIGRATION_KEY] = true;
      payload[DS.GRANULAR_SETTINGS_REVISION_KEY] = Date.now();
    }
    return added;
  }

  function normalizeStoragePayload(obj) {
    const payload = obj && typeof obj === "object" ? { ...obj } : {};

    // New v0.2.24 callers can provide just the setting(s) they changed. This is
    // the preferred path: it avoids walking or serializing the full settings
    // object for a one-checkbox update.
    if (payload.settingsPatch && typeof payload.settingsPatch === "object") {
      const patch = payload.settingsPatch;
      delete payload.settingsPatch;
      appendGranularSettingsPatch(payload, patch);
    }

    // Compatibility path for older modules that still hand over a cloned full
    // settings object. Compare it with the last persisted snapshot and emit
    // only actual differences instead of hundreds of granular storage writes.
    if (payload.settings && typeof payload.settings === "object") {
      const settings = payload.settings;
      delete payload.settings;
      appendGranularSettingsPatch(payload, settings, { comparePersisted: true, protectEnabled: true });
    }
    if (Array.isArray(payload[DS.OOC_TEMPLATES_KEY])) {
      appendGranularSettingsPatch(payload, {oocTemplates:payload[DS.OOC_TEMPLATES_KEY]});
    }
    return payload;
  }

  // Bounded size estimate for diagnostics only. It samples containers rather
  // than serializing large saved-bot/chat datasets, so tracing cannot create a
  // second copy of a multi-megabyte value just to report storage cost.
  function diagnosticApproxBytes(value, depth = 0, budget = { nodes: 0 }) {
    if (value == null) return 4;
    if (++budget.nodes > 160 || depth > 4) return 0;
    if (typeof value === "boolean") return 4;
    if (typeof value === "number") return 8;
    if (typeof value === "string") return Math.min(2_000_000, value.length * 2);
    if (Array.isArray(value)) {
      const count = value.length;
      const sampleCount = Math.min(count, 16);
      let sampled = 8;
      for (let i = 0; i < sampleCount; i++) sampled += diagnosticApproxBytes(value[i], depth + 1, budget);
      return sampleCount && count > sampleCount ? Math.round(sampled * (count / sampleCount)) : sampled;
    }
    if (typeof value === "object") {
      const entries = Object.entries(value);
      const sample = entries.slice(0, 24);
      let sampled = 16;
      for (const [key, item] of sample) sampled += key.length * 2 + diagnosticApproxBytes(item, depth + 1, budget);
      return sample.length && entries.length > sample.length ? Math.round(sampled * (entries.length / sample.length)) : sampled;
    }
    return 0;
  }

  DS.saveSettingsPatch = function saveSettingsPatch(patch, options = {}) {
    const clean = patch && typeof patch === "object" && !Array.isArray(patch) ? { ...patch } : {};
    const names = Object.keys(clean).filter(name => String(name || "").trim());
    if (!names.length) return Promise.resolve(true);
    if (DS.state?.settings) Object.assign(DS.state.settings, clean);
    // Only skip a genuinely unchanged setting after the first storage read.
    // Never suppress a newer value if an older write for the same key is
    // queued or in-flight; that would allow a delayed write to undo it.
    if (DS.state?.persistedSettingsReady) {
      let skipped = 0;
      for (const name of names) {
        if (pendingWriteTouches(DS.settingStorageKey(name))) continue;
        if (settingStorageValueMatches(DS.state.persistedSettings?.[name], clean[name])) {
          delete clean[name];
          skipped++;
        }
      }
      if (skipped) {
        const perf = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
        perf.unchangedSettingsWritesAvoided = Number(perf.unchangedSettingsWritesAvoided || 0) + skipped;
      }
    }
    if (!Object.keys(clean).length) return Promise.resolve(true);
    return DS.storageSet({ settingsPatch: clean }, options);
  };

  function requestedStorageKeys(keys) {
    if (keys == null) return null;
    if (typeof keys === "string") return new Set([keys]);
    if (Array.isArray(keys)) return new Set(keys.map(String));
    if (typeof keys === "object") return new Set(Object.keys(keys));
    return new Set();
  }

  function pendingWriteTouches(keys) {
    const pending = Object.keys(storageWriteQueue.payload || {});
    const flushing = [...(storageWriteQueue.flushingKeys || [])];
    if (!pending.length && !flushing.length) return false;
    const requested = requestedStorageKeys(keys);
    if (requested === null) return true;
    return pending.some(key => requested.has(key)) || flushing.some(key => requested.has(key));
  }


  function largeStorageRequestedKeys(keys) {
    if (keys == null) return [...LARGE_STORAGE_KEYS];
    const list = typeof keys === "string" ? [keys] : (Array.isArray(keys) ? keys : Object.keys(keys || {}));
    return [...new Set(list.filter(key => LARGE_STORAGE_KEYS.has(String(key || ""))))];
  }

  function localStorageKeysWithoutLarge(keys) {
    if (keys == null) return null;
    if (typeof keys === "string") return LARGE_STORAGE_KEYS.has(keys) ? [] : [keys];
    if (Array.isArray(keys)) return keys.filter(key => !LARGE_STORAGE_KEYS.has(String(key || "")));
    if (keys && typeof keys === "object") {
      return Object.fromEntries(Object.entries(keys).filter(([key]) => !LARGE_STORAGE_KEYS.has(String(key || ""))));
    }
    return keys;
  }

  function sendRuntimeMessage(message) {
    return new Promise(resolve => {
      try {
        const runtime = chrome?.runtime;
        if (!runtime?.sendMessage) return resolve(null);
        let settled = false;
        const finish = value => {
          if (settled) return;
          settled = true;
          resolve(value || null);
        };
        const maybe = runtime.sendMessage(message, response => {
          try { void chrome.runtime?.lastError; } catch {}
          finish(response);
        });
        if (maybe && typeof maybe.then === "function") {
          maybe.then(finish).catch(() => finish(null));
        }
      } catch {
        resolve(null);
      }
    });
  }

  // The APK has its own native storage service, not the desktop IDB worker.
  DS.isNativeAndroidStorage = () => !!(lifecycle?.managed || window.__spicyChatQolAndroidApp || window.__spicyChatQolAndroidWebView || chrome.runtime?.id === "spicychat-qol-android" || (DS.getPlatformEnvironment?.()?.webview && /Android/i.test(navigator.userAgent || "")));
  // Host-advertised operation contract, independent of device label. This is
  // readiness information, not authority to perform a native write. The
  // actual request must still return verified success. Legacy desktop uses
  // the established handlers; older native hosts fail closed for new ops.
  const sharedOperations = Object.freeze({
    favoritesScanJournal: "favorite-bots", favoritesRecoverySearch: "favorites-recovery",
    historicalModelLookup: "generation-metadata", durableModelEvidence: "generation-metadata",
    savedMemoryCount: "native-memory-probe", savedMemoryQuality: "native-memory-probe",
    personaAvatarFetch: "personas", renderedPersonaEditor: "personas",
    nativeCollectionRead: "favorites-recovery", nativeCollectionWrite: "favorites-recovery"
  });
  DS.sharedRuntimeCapability = function (operation) {
    if (!Object.hasOwn(sharedOperations, operation)) return false;
    const host = globalThis.DSQNativeCapabilities;
    if (DS.isNativeAndroidStorage()) {
      // A versioned host declaration is required for new adapter paths.
      return host?.schemaVersion === 1 && host.operations?.[operation] === true;
    }
    // Normal browser builds use the existing feature-owned message handlers.
    const installed = DS.featureBuildProfile?.isInstalled;
    if (typeof installed !== "function") return true;
    if (operation === "historicalModelLookup") return installed.call(DS.featureBuildProfile, "generation-metadata") !== false || installed.call(DS.featureBuildProfile, "chat-export") !== false;
    if (operation === "personaAvatarFetch" || operation === "renderedPersonaEditor") return installed.call(DS.featureBuildProfile, "personas") !== false || installed.call(DS.featureBuildProfile, "persona-full-backup") !== false || installed.call(DS.featureBuildProfile, "persona-organizer") !== false;
    return installed.call(DS.featureBuildProfile, sharedOperations[operation]) !== false;
  };
  DS.largeStorageBackend = () => DS.isNativeAndroidStorage() ? "android-native" : "indexeddb";
  const recordReadJobs = new Map();
  const recordBackoff = new Map();
  DS.largeStorageRecordReady = operation => DS.canStartForegroundWork() && (!DS.isNativeAndroidStorage() || Date.now() >= (recordBackoff.get(operation) || 0));
  function recordFailure(operation) {
    if (!DS.isNativeAndroidStorage()) return;
    const ready = DS.largeStorageRecordReady(operation);
    recordBackoff.set(operation, Date.now() + 30000);
    const perf = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
    perf.androidLargeStorageRecordFailures = (perf.androidLargeStorageRecordFailures || 0) + 1;
    if (ready) DS.runtimeLog?.("warn", "storage", `Android record ${operation} unavailable; whole-store fallback suppressed`);
  }
  async function nativeRecordMessage(message) {
    if (!DS.isNativeAndroidStorage()) return sendRuntimeMessage(message);
    if (!DS.canStartForegroundWork()) return {ok:false,error:"foreground-tab-required"};
    const token = DS.foregroundWorkToken();
    let timer;
    const result = await Promise.race([sendRuntimeMessage(message), new Promise(resolve => { timer = nativeQolTimers.timeout(() => resolve(null), 8000); })]).finally(() => nativeQolTimers.clearTimeout(timer));
    return DS.foregroundWorkCurrent(token) ? result : {ok:false,error:"foreground-tab-required"};
  }
  async function readLargeStorage(keys) {
    const requested = largeStorageRequestedKeys(keys);
    if (!requested.length) return {};
    const response = await nativeRecordMessage({ type: "DS_LARGE_STORAGE_GET", keys: requested });
    if (lifecycle?.isRestriction(response)) throw foregroundError();
    if (!response?.ok) return null; // Android/older-background compatibility
    if (DS.isNativeAndroidStorage() && (!response.data || requested.some(key => !Object.hasOwn(response.data, key) || !response.data[key] || typeof response.data[key] !== "object"))) return null;
    return response.data && typeof response.data === "object" ? response.data : {};
  }

  function rawStorageGet(keys, strict = false) {
    const token = DS.foregroundWorkToken();
    return new Promise((resolve, reject) => {
      const fail = error => (strict || lifecycle?.managed) ? reject(error instanceof Error ? error : new Error(String(error || "Native storage unavailable"))) : resolve({});
      let settled = false, deadline = null;
      const done = result => {
        if (settled) return;
        settled = true;
        if (deadline !== null) nativeQolTimers.clearTimeout(deadline);
        if (!DS.foregroundWorkCurrent(token) || lifecycle?.isRestriction(result)) return fail(foregroundError());
        if (strict || lifecycle?.managed) {
          const kind = String(result?.error?.code || result?.error?.message || result?.error || result?.code || "");
          if (/projection[- ]busy/i.test(kind)) return fail("projection-busy");
          if (!result || typeof result !== "object" || Array.isArray(result) || result.ok === false) return fail("Native storage unavailable");
        }
        resolve(result || {});
      };
      const failed = error => { if (!settled) { settled = true; if (deadline !== null) nativeQolTimers.clearTimeout(deadline); fail(error); } };
      if (strict || lifecycle?.managed) deadline = nativeQolTimers.timeout(() => failed("Native storage read timed out"), 12000);
      try {
        if (!DS.canStartForegroundWork()) return failed(foregroundError());
        if (!DS.isExtensionContextValid()) return failed("Storage context unavailable");
        // Firefox has both callback and promise providers. Use the existing
        // bounded compatibility reader on Gecko, without changing the native
        // Android foreground ownership or the Chromium fast path.
        if (!lifecycle?.managed && /Firefox\//i.test(navigator.userAgent || "") && typeof globalThis.DSQBrowserApiCompat?.readLocal === "function") {
          globalThis.DSQBrowserApiCompat.readLocal(keys).then(value => value ? done(value) : failed("Native storage unavailable"), failed);
          return;
        }
        // Chrome and the Android compatibility shim may return a callback,
        // a Promise, or both. Only the first reply is applied.
        const pending = chrome.storage.local.get(keys, result => {
          try { if (chrome.runtime?.lastError) return failed(chrome.runtime.lastError.message); } catch {}
          done(result);
        });
        if (pending && typeof pending.then === "function") pending.then(done, failed);
      } catch (error) {
        console.warn(`[${DS.EXT_NAME}] storage get skipped`, error);
        failed(error);
      }
    });
  }

  function diagnosticStorageOwner(keys = []) {
    const items = (Array.isArray(keys) ? keys : [keys]).map(key => String(key || ''));
    const groups = new Set(items.map(key => {
      if (key === 'dsSpicyChatBetaCapabilitiesV1') return 'beta-capabilities';
      if (key === 'dsSaiToolkitPresence') return 'toolkit-presence';
      if (key === 'lastSeenQolVersion') return 'update-notification';
      if (key === 'messageGenerationMetadata') return 'generation-metadata';
      if (key === 'recentlySeenBots') return 'recently-seen';
      if (/^(?:quickDislike|quickLessLike|bulkDislike|bulkLessLike)/i.test(key)) return 'rating-queue';
      if (/^botStatus/i.test(key)) return 'bot-status';
      if (/^(?:favoriteBots|fav|favoriteCreators)/i.test(key)) return 'favorites';
      if (/^(?:opened|chatIndex|savedChat)/i.test(key)) return 'chat-list';
      if (/^(?:botArchive|botAvailability|botUnavailable)/i.test(key)) return 'saved-bot-archive';
      if (/^(?:settings|dsSettingV1:)/i.test(key)) return 'settings';
      return 'general-storage';
    }));
    return groups.size === 1 ? [...groups][0] : 'mixed-storage';
  }

  async function flushStorageWriteQueue() {
    clearTimeout(storageWriteQueue.timer);
    storageWriteQueue.timer = null;

    if (storageWriteQueue.flushing) {
      await storageWriteQueue.flushing;
      if (Object.keys(storageWriteQueue.payload || {}).length) return flushStorageWriteQueue();
      return true;
    }

    const payload = storageWriteQueue.payload;
    const ownership = storageWriteQueue.ownership;
    const waiters = storageWriteQueue.waiters;
    storageWriteQueue.payload = {};
    storageWriteQueue.waiters = [];
    const keys = Object.keys(payload || {});
    const diagWriteStarted = keys.length && DS.isDiagnosticTraceActive?.("normal") && typeof performance !== "undefined" ? performance.now() : 0;
    if (!keys.length) {
      waiters.forEach(resolve => resolve(true));
      return true;
    }

    const counters = DS.state?.runtimePerformance || (DS.state.runtimePerformance = {});
    counters.storageWriteBatches = Number(counters.storageWriteBatches || 0) + 1;
    counters.storageWriteKeys = Number(counters.storageWriteKeys || 0) + keys.length;

    storageWriteQueue.flushingKeys = new Set(keys);
    storageWriteQueue.flushing = (async () => {
      try {
        if (!DS.isExtensionContextValid() || !DS.canStartForegroundWork() || (lifecycle?.managed && !DS.foregroundWorkCurrent(ownership))) return false;

        const largeValues = {};
        const localPayload = { ...payload };
        for (const key of LARGE_STORAGE_KEYS) {
          if (!Object.prototype.hasOwnProperty.call(localPayload, key)) continue;
          largeValues[key] = localPayload[key];
          delete localPayload[key];
        }

        let largeOk = true;
        if (Object.keys(largeValues).length) {
          const response = await nativeRecordMessage({ type: "DS_LARGE_STORAGE_SET", values: largeValues });
          largeOk = !!response?.ok;
          if (!largeOk && !DS.isNativeAndroidStorage()) {
            // Compatibility path for Android/WebView or an older background.
            Object.assign(localPayload, largeValues);
            largeOk = true;
          }
        }

        let localOk = true;
        if (!lifecycle?.managed && Object.keys(localPayload).some(key => DS.settingNameFromStorageKey(key))) {
          const fresh = await rawStorageGet([DS.GRANULAR_SETTINGS_INDEX_KEY], true);
          let names = fresh[DS.GRANULAR_SETTINGS_INDEX_KEY];
          if (names !== undefined && !Array.isArray(names)) {
            const all=await rawStorageGet(null,true);
            names=Object.keys(all).map(DS.settingNameFromStorageKey).filter(Boolean);
          }
          const index = new Set((names || []).filter(name => typeof name === "string" && name && !["__proto__","constructor","prototype"].includes(name)));
          for (const key of Object.keys(localPayload)) { const name = DS.settingNameFromStorageKey(key); if (name) index.add(name); }
          const next = [...index].sort();
          if (!Array.isArray(fresh[DS.GRANULAR_SETTINGS_INDEX_KEY]) || !settingStorageValueMatches([...names].sort(), next)) localPayload[DS.GRANULAR_SETTINGS_INDEX_KEY] = next;
          else delete localPayload[DS.GRANULAR_SETTINGS_INDEX_KEY];
        }
        if (Object.keys(localPayload).length) {
          if (!DS.canStartForegroundWork() || (lifecycle?.managed && !DS.foregroundWorkCurrent(ownership))) return false;
          localOk = await new Promise(resolve => {
            let settled = false;
            const done = ok => { if (settled) return; settled = true; resolve(ok); };
            try {
              const pending = chrome.storage.local.set(localPayload, result => {
                try { if (chrome.runtime?.lastError) return done(false); } catch {}
                done(!lifecycle?.isRestriction(result) && result?.ok !== false && (!lifecycle?.managed || DS.foregroundWorkCurrent(ownership)));
              });
              if (pending && typeof pending.then === "function") pending.then(result => done(!lifecycle?.isRestriction(result) && result?.ok !== false && (!lifecycle?.managed || DS.foregroundWorkCurrent(ownership))), () => done(false));
            } catch { done(false); }
          });
        }
        return !!(largeOk && localOk && (!lifecycle?.managed || DS.foregroundWorkCurrent(ownership)));
      } catch (error) {
        console.warn(`[${DS.EXT_NAME}] storage save skipped`, error);
        return false;
      }
    })();

    const ok = await storageWriteQueue.flushing;
    storageWriteQueue.flushing = null;
    storageWriteQueue.flushingKeys.clear();
    if (diagWriteStarted) {
      DS.diagStorage?.("write", {
        backend: keys.some(key => LARGE_STORAGE_KEYS.has(key)) ? (keys.some(key => !LARGE_STORAGE_KEYS.has(key)) ? "mixed" : DS.largeStorageBackend()) : "chrome.storage.local",
        keyCount: keys.length,
        largeKeyCount: keys.filter(key => LARGE_STORAGE_KEYS.has(key)).length,
        feature: diagnosticStorageOwner(keys), ownerAttribution: 'storage-key-category-inferred', trigger: 'queued-storage-flush',
        reason: 'persist-batched-saved-state', phase: 'browser-callback-wait',
        approxBytes: diagnosticApproxBytes(payload),
        durationMs: Math.round((performance.now() - diagWriteStarted) * 10) / 10,
        ok: !!ok,
        batched: true
      });
    }
    if (ok && (!lifecycle?.managed || DS.foregroundWorkCurrent(ownership))) {
      const persisted = { ...(DS.state?.persistedSettings || {}) };
      for (const [storageKey, value] of Object.entries(payload || {})) {
        const settingName = DS.settingNameFromStorageKey(storageKey);
        if (settingName) persisted[settingName] = value;
      }
      DS.state.persistedSettings = persisted;
    }
    if (!ok && lifecycle?.managed) for (const key of keys) DS.androidDirtyStorageKeys.add(key);
    waiters.forEach(resolve => resolve(ok));

    if (Object.keys(storageWriteQueue.payload || {}).length && !storageWriteQueue.timer) {
      storageWriteQueue.timer = setTimeout(() => flushStorageWriteQueue(), 24);
    }
    return ok;
  }

  DS.flushStorageWrites = flushStorageWriteQueue;

  let localConfirmation = null;
  DS.cancelLocalConfirmation = () => localConfirmation?.();
  DS.confirmLocalAction = function confirmLocalAction(message, current = () => true) {
    if (localConfirmation || document.hidden || !DS.state?.settings?.enabled || DS.isQolPausedForTab?.()) return Promise.resolve(false);
    const route = location.href, previous = document.activeElement, dialog = document.createElement("dialog");
    if (typeof dialog.showModal !== "function" || !document.body) return Promise.resolve(false);
    dialog.dataset.dsOwned = "1"; dialog.id = "ds-local-action-confirmation";
    dialog.setAttribute("aria-labelledby", "ds-local-confirm-title");
    dialog.setAttribute("aria-describedby", "ds-local-confirm-body");
    dialog.style.cssText = "position:fixed;inset:0;margin:auto;width:min(480px,calc(100vw - 32px));max-height:85vh;box-sizing:border-box;overflow:auto;padding:18px;background:#181a22;color:#f5f5f5;border:1px solid #778;border-radius:12px;font:14px/1.5 sans-serif;";
    const title = document.createElement("h3"), body = document.createElement("p"), row = document.createElement("div");
    title.id="ds-local-confirm-title"; title.textContent="Confirm QoL action";
    body.id="ds-local-confirm-body"; body.textContent=String(message); body.style.cssText="white-space:pre-wrap;overflow-wrap:anywhere";
    row.style.cssText="display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap";
    const no=document.createElement("button"), yes=document.createElement("button");
    for(const button of [no,yes]){button.type="button";button.style.cssText="padding:8px 14px;border:1px solid #697590;border-radius:7px;background:#343e5e;color:white;font:14px sans-serif;cursor:pointer";}
    no.textContent="Cancel";no.autofocus=true;yes.textContent="Continue";row.append(no,yes);dialog.append(title,body,row);
    const started=performance.now();
    return new Promise(resolve=>{
      let done=false;
      const finish=accepted=>{
        if(done)return;done=true;let valid=false;
        try{valid=accepted===true&&dialog.isConnected&&location.href===route&&!document.hidden&&DS.state?.settings?.enabled&&!DS.isQolPausedForTab?.()&&current()===true;}catch{}
        localConfirmation=null;
        window.removeEventListener("pagehide",cancel);window.removeEventListener("popstate",cancel);document.removeEventListener("visibilitychange",hidden);
        try{if(dialog.open)dialog.close();}catch{}dialog.remove();
        try{if(previous?.isConnected&&!document.hidden)previous.focus({preventScroll:true});}catch{}
        const perf=DS.state.runtimePerformance||(DS.state.runtimePerformance={});
        perf.localAsyncConfirmations=Number(perf.localAsyncConfirmations||0)+1;perf.localAsyncConfirmationWaitMs=Number(perf.localAsyncConfirmationWaitMs||0)+Math.round(performance.now()-started);
        resolve(valid);
      };
      const cancel=()=>finish(false), hidden=()=>{if(document.hidden)cancel();};localConfirmation=cancel;
      no.addEventListener("click",cancel);yes.addEventListener("click",()=>finish(true));dialog.addEventListener("cancel",e=>{e.preventDefault();cancel();});dialog.addEventListener("close",cancel);
      window.addEventListener("pagehide",cancel,{once:true});window.addEventListener("popstate",cancel,{once:true});document.addEventListener("visibilitychange",hidden);
      try{document.body.append(dialog);dialog.showModal();no.focus({preventScroll:true});}catch{finish(false);}
    });
  };

  DS.storageGet = async function storageGet(keys, {strict=false}={}) {
    requireForeground(); const ownership = DS.foregroundWorkToken();
    const diagReadStarted = DS.isDiagnosticTraceActive?.("normal") && typeof performance !== "undefined" ? performance.now() : 0;
    if (pendingWriteTouches(keys)) await flushStorageWriteQueue();

    const wantsLarge = largeStorageRequestedKeys(keys).length > 0;
    const largeData = wantsLarge ? await readLargeStorage(keys) : {};
    const largeSupported = largeData !== null;
    if (!largeSupported && DS.isNativeAndroidStorage()) throw new Error("Android large storage read unavailable; legacy full-store fallback suppressed");

    // Android/WebView and old background builds can keep using the legacy local
    // object until they gain the extension-owned IDB service.
    const localKeys = largeSupported ? localStorageKeysWithoutLarge(keys) : keys;
    const requested = typeof localKeys === "string" ? [localKeys] : (Array.isArray(localKeys) ? localKeys : null);
    const wantsSettings = keys == null || requested?.includes("settings");
    // Prefetch previously discovered granular settings in the same first
    // storage request. Re-read the authoritative index, then request only new
    // keys absent from that first reply (e.g. another tab added a feature).
    const prefetchedSettingsKeys = wantsSettings && keys != null
      ? [...new Set([...(DS.state.settingsIndex || []), ...(!lifecycle?.managed && !DS.state.settingsIndex?.size ? Object.keys(DS.DEFAULT_SETTINGS || {}) : [])])].map(DS.settingStorageKey)
      : [];
    const firstKeys = keys == null
      ? null
      : [...new Set([...(requested || []), ...(wantsSettings ? [DS.GRANULAR_SETTINGS_INDEX_KEY, DS.GRANULAR_SETTINGS_MIGRATION_KEY] : []), ...prefetchedSettingsKeys])];
    const result = await rawStorageGet(firstKeys,strict);
    requireCurrent(ownership);
    if (wantsSettings) {
      if (strict || lifecycle?.managed) {
        if (Object.hasOwn(result,"settings") && (!result.settings || typeof result.settings !== "object" || Array.isArray(result.settings))) throw new Error("Invalid shared settings");
        if (lifecycle?.managed && Object.hasOwn(result,DS.GRANULAR_SETTINGS_INDEX_KEY) && !Array.isArray(result[DS.GRANULAR_SETTINGS_INDEX_KEY])) throw new Error("Invalid shared settings index");
      }
      let index = [...new Set((Array.isArray(result[DS.GRANULAR_SETTINGS_INDEX_KEY]) ? result[DS.GRANULAR_SETTINGS_INDEX_KEY] : []).map(name => String(name || "").trim()).filter(Boolean))];
      const requestedKeySet=firstKeys?new Set(firstKeys):null;
      const missingKeys = keys == null ? [] : index.map(DS.settingStorageKey).filter(key => !requestedKeySet.has(key));
      let granular = missingKeys.length ? { ...result, ...(await rawStorageGet(missingKeys,strict)) } : result;
      requireCurrent(ownership);
      if (strict && (((result[DS.GRANULAR_SETTINGS_MIGRATION_KEY] === true || Object.hasOwn(result,DS.GRANULAR_SETTINGS_INDEX_KEY)) && !Array.isArray(result[DS.GRANULAR_SETTINGS_INDEX_KEY])) || index.some(name => !Object.hasOwn(granular, DS.settingStorageKey(name))))) {
        if (lifecycle?.managed) throw Error("Incomplete settings projection");
        // A concurrently replaced index or legacy orphan index entry must not
        // strand desktop startup. Only use a successful authoritative read;
        // never treat an API error as an empty store or overwrite it.
        const fresh = await rawStorageGet(null, true);
        requireCurrent(ownership);
        // On desktop an index is only a projection: actual saved granular keys are authoritative.
        if (Object.hasOwn(fresh,"settings") && (!fresh.settings || typeof fresh.settings !== "object" || Array.isArray(fresh.settings))) throw Error("Invalid shared settings");
        const observed = Object.keys(fresh).map(DS.settingNameFromStorageKey).filter(name => name && !["__proto__","constructor","prototype"].includes(name));
        index = [...new Set(observed)];
        granular = fresh;
        if (Object.hasOwn(fresh,"settings")) result.settings = fresh.settings; else delete result.settings;
        DS.runtimeLog?.("warn","storage","Recovered inconsistent desktop settings index from saved records");
      }
      if(!lifecycle?.managed){index=[...new Set([...index,...Object.keys(granular).map(DS.settingNameFromStorageKey).filter(name=>name&&!['__proto__','constructor','prototype'].includes(name))])];}
      DS.state.settingsIndex = new Set(index);
      const hadLegacy = result.settings && typeof result.settings === "object";
      const merged = hadLegacy ? { ...result.settings } : {};
      let found = false;
      for (const name of index) {
        const storageKey = DS.settingStorageKey(name);
        if (!Object.prototype.hasOwnProperty.call(granular, storageKey)) continue;
        merged[name] = granular[storageKey];
        found = true;
      }
      if (hadLegacy || found) result.settings = merged;
      else delete result.settings;
    }
    requireCurrent(ownership);
    const finalResult = largeSupported ? { ...result, ...(largeData || {}) } : result;
    if (diagReadStarted) {
      const requestedKeys = keys == null ? ["*"] : (typeof keys === "string" ? [keys] : (Array.isArray(keys) ? keys.map(String) : Object.keys(keys || {})));
      let largeRecords = 0;
      for (const key of largeStorageRequestedKeys(keys)) {
        const value = finalResult?.[key];
        const meta = value?.meta && typeof value.meta === "object" ? value.meta : value;
        if (meta && typeof meta === "object") largeRecords += Object.keys(meta).length;
      }
      DS.diagStorage?.("read", {
        backend: wantsLarge ? (requestedKeys.some(key => key !== "*" && !LARGE_STORAGE_KEYS.has(key)) ? "mixed" : DS.largeStorageBackend()) : "chrome.storage.local",
        keyCount: requestedKeys.length,
        feature: diagnosticStorageOwner(requestedKeys), ownerAttribution: 'storage-key-category-inferred', trigger: 'feature-state-read',
        reason: 'load-required-saved-state', phase: wantsLarge ? 'large-store-paging-and-callback' : 'browser-callback-wait',
        largeRecords,
        approxBytes: diagnosticApproxBytes(finalResult),
        durationMs: Math.round((performance.now() - diagReadStarted) * 10) / 10
      });
    }
    return finalResult;
  };

  DS.storageSet = function storageSet(obj, options = {}) {
    if (!DS.canStartForegroundWork()) { for (const key of Object.keys(obj || {})) DS.androidDirtyStorageKeys.add(key); return Promise.resolve(false); }
    const ownership = DS.foregroundWorkToken();
    if (lifecycle?.managed && storageWriteQueue.ownership !== ownership) {
      // Never replay a stale whole-store mutation over another owner's changes.
      storageWriteQueue.waiters.splice(0).forEach(resolve => resolve(false));
      for (const key of Object.keys(storageWriteQueue.payload)) DS.androidDirtyStorageKeys.add(key);
      storageWriteQueue.payload = {};
      storageWriteQueue.ownership = ownership;
    }
    const payload = normalizeStoragePayload(obj);
    const keys = Object.keys(payload);
    if (!keys.length) return Promise.resolve(true);

    const counters = DS.state?.runtimePerformance || (DS.state.runtimePerformance = {});
    counters.storageWriteRequests = Number(counters.storageWriteRequests || 0) + 1;
    if (DS.isDiagnosticTraceActive?.("normal")) {
      DS.diagStorage?.("write-queued", {
        keyCount: keys.length,
        feature: diagnosticStorageOwner(keys), ownerAttribution: 'storage-key-category-inferred', trigger: 'feature-save-request',
        reason: 'coalescible-storage-checkpoint', phase: 'write-queued',
        largeKeyCount: keys.filter(key => LARGE_STORAGE_KEYS.has(key)).length,
        immediate: !!options?.immediate
      });
    }
    let merged = 0;
    for (const key of keys) {
      if (Object.prototype.hasOwnProperty.call(storageWriteQueue.payload, key)) merged += 1;
      storageWriteQueue.payload[key] = payload[key];
    }
    counters.storageWriteMergedKeys = Number(counters.storageWriteMergedKeys || 0) + merged;

    const promise = new Promise(resolve => storageWriteQueue.waiters.push(resolve));
    if (options?.immediate) {
      counters.storageWriteImmediateFlushes = Number(counters.storageWriteImmediateFlushes || 0) + 1;
      flushStorageWriteQueue();
    } else if (!storageWriteQueue.timer) {
      storageWriteQueue.timer = setTimeout(() => flushStorageWriteQueue(), 24);
    }
    return promise;
  };

  DS.largeStorageGetRecords = async function largeStorageGetRecords(key, ids = []) {
    const diagStarted = DS.isDiagnosticTraceActive?.("deep") && typeof performance !== "undefined" ? performance.now() : 0;
    key = String(key || "");
    if (!LARGE_STORAGE_KEYS.has(key)) return {};
    const cleanIds = [...new Set((Array.isArray(ids) ? ids : [ids]).map(id => String(id || "").trim()).filter(Boolean))];
    if (!cleanIds.length) return {};
    if (DS.isNativeAndroidStorage()) {
      requireForeground(); const ownership = DS.foregroundWorkToken();
      if (!DS.largeStorageRecordReady("read")) throw new Error("Android record reads temporarily unavailable");
      const jobKey = `${ownership}:${key}:${[...cleanIds].sort().join(",")}`;
      if (!recordReadJobs.has(jobKey)) {
        const job = (async () => {
          const records = {};
          for (let offset = 0; offset < cleanIds.length; offset += 64) {
            const batch = cleanIds.slice(offset, offset + 64);
            const response = await nativeRecordMessage({ type: "DS_LARGE_STORAGE_GET_RECORDS", key, ids: batch });
            requireCurrent(ownership);
            if (lifecycle?.isRestriction(response)) throw foregroundError();
            if (!response?.ok || !response.records || typeof response.records !== "object" || Array.isArray(response.records)) {
              recordFailure("read"); throw new Error("Android record read unavailable");
            }
            for (const id of batch) if (Object.hasOwn(response.records, id)) records[id] = response.records[id];
          }
          if (diagStarted) DS.diagStorage?.("read-records", { backend: DS.largeStorageBackend(), key, requested: cleanIds.length, records: Object.keys(records).length, durationMs: Math.round((performance.now() - diagStarted) * 10) / 10 });
          return records;
        })();
        recordReadJobs.set(jobKey, job);
        job.finally(() => recordReadJobs.delete(jobKey)).catch(() => {});
      }
      return recordReadJobs.get(jobKey);
    }
    const response = await sendRuntimeMessage({ type: "DS_LARGE_STORAGE_GET_RECORDS", key, ids: cleanIds });
    if (response?.ok && response.records && typeof response.records === "object") {
      if (diagStarted) DS.diagStorage?.("read-records", { backend: DS.largeStorageBackend(), key, requested: cleanIds.length, records: Object.keys(response.records).length, durationMs: Math.round((performance.now() - diagStarted) * 10) / 10 });
      return response.records;
    }

    // Android/WebView can inject a newer content bundle before the native
    // wrapper/background learns the IDB message protocol. Fall back to the
    // legacy local object rather than making archive/status data appear empty.
    const result = await DS.storageGet([key]);
    const source = result?.[key] && typeof result[key] === "object" ? result[key] : {};
    const meta = source.meta && typeof source.meta === "object" ? source.meta : source;
    return Object.fromEntries(cleanIds.map(id => [id, meta?.[id]]).filter(([, value]) => value && typeof value === "object"));
  };

  DS.largeStorageGetRecord = async function largeStorageGetRecord(key, id) {
    const cleanId = String(id || "").trim();
    if (!cleanId) return null;
    const records = await DS.largeStorageGetRecords(key, [cleanId]);
    return records[cleanId] || null;
  };

  DS.largeStorageMerge = async function largeStorageMerge(key, entries = {}) {
    const diagStarted = DS.isDiagnosticTraceActive?.("normal") && typeof performance !== "undefined" ? performance.now() : 0;
    key = String(key || "");
    if (!LARGE_STORAGE_KEYS.has(key)) return false;
    const clean = entries && typeof entries === "object" && !Array.isArray(entries) ? entries : {};
    if (!Object.keys(clean).length) return true;
    if (!DS.canStartForegroundWork() || !DS.largeStorageRecordReady("merge")) return false;
    const response = await nativeRecordMessage({ type: "DS_LARGE_STORAGE_MERGE", key, entries: clean });
    if (response?.ok) {
      if (diagStarted) DS.diagStorage?.("merge", { backend: DS.largeStorageBackend(), key, records: Object.keys(clean).length, durationMs: Math.round((performance.now() - diagStarted) * 10) / 10, ok: true });
      return true;
    }

    if (DS.isNativeAndroidStorage()) { if (!lifecycle?.isRestriction(response)) recordFailure("merge"); return false; }

    // Same compatibility fallback as reads: merge into the legacy local object
    // when the companion background does not expose the v0.2.29 IDB service.
    const result = await DS.storageGet([key]);
    const current = result?.[key] && typeof result[key] === "object" ? result[key] : {};
    const rawMeta = current.meta && typeof current.meta === "object" ? current.meta : current;
    const next = { ...(current.meta ? current : {}), meta: { ...(rawMeta || {}), ...clean } };
    return !!(await DS.storageSet({ [key]: next }, { immediate: true }));
  };


  DS.openOptionsTarget = async function openOptionsTarget(target = "general", params = {}) {
    const safeTarget = String(target || "general").replace(/[^a-z0-9_-]/gi, "") || "general";
    const detail = params && typeof params === "object" ? params : {};
    const pending = {
      target: safeTarget,
      search: String(detail.search || "").slice(0, 300),
      backup: String(detail.backup || "").slice(0, 160),
      lorebookBackup: String(detail.lorebookBackup || "").slice(0, 160),
      at: Date.now()
    };

    // Persist the requested destination before asking the browser/app to open
    // Settings. The Android WebView shim intentionally returns relative values
    // from runtime.getURL(), so navigating to an extension URL from page JS can
    // otherwise become a spicychat.ai 404/edit route. A shared storage handoff
    // works in Chrome, Firefox, and the Android wrapper.
    // Persist the target as a best-effort Android/fallback handoff, but never
    // make opening Settings wait for storage. A wedged write previously made
    // every in-page Settings button appear completely dead.
    try {
      Promise.resolve(DS.storageSet?.({ [DS.PENDING_OPTIONS_NAV_KEY]: pending }, { immediate: true }))
        .then(saved => {
          if (saved === false) DS.runtimeLog?.("warn", "options", "Pending Settings destination was not saved");
        })
        .catch(error => DS.runtimeLog?.("warn", "options", "Could not save pending Settings destination", error));
    } catch (error) {
      DS.runtimeLog?.("warn", "options", "Could not queue pending Settings destination", error);
    }

    return new Promise(resolve => {
      let settled = false;
      const finish = value => { if (!settled) { settled = true; resolve(!!value); } };
      const fallback = () => {
        try {
          chrome.runtime?.openOptionsPage?.(() => finish(true));
          window.setTimeout(() => finish(true), 400);
        } catch (error) {
          DS.runtimeLog?.("warn", "options", "Could not open Settings", error);
          finish(false);
        }
      };
      try {
        chrome.runtime?.sendMessage?.({
          type: "DS_OPEN_OPTIONS_TARGET",
          target: safeTarget,
          query: pending.search || ""
        }, response => {
          let failed = false;
          try { failed = !!chrome.runtime?.lastError; } catch {}
          if (!failed && response?.ok) finish(true);
          else fallback();
        });
        window.setTimeout(() => { if (!settled) fallback(); }, 1000);
      } catch {
        fallback();
      }
    });
  };

  // Do not leave a small queued write behind when the user backgrounds/closes a
  // tab. The callback may finish after pagehide, but chrome.storage owns the IO.
  window.addEventListener("pagehide", () => {
    try { DS.flushStorageWrites?.(); } catch {}
  }, true);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      try { DS.flushStorageWrites?.(); } catch {}
    }
  }, true);

  function cloneLocalHistoryValue(value) {
    try {
      return JSON.parse(JSON.stringify(value));
    } catch {
      return null;
    }
  }

  DS.getLocalChangeHistory = async function getLocalChangeHistory() {
    const result = await DS.storageGet([DS.LOCAL_CHANGE_HISTORY_KEY]);
    return Array.isArray(result[DS.LOCAL_CHANGE_HISTORY_KEY]) ? result[DS.LOCAL_CHANGE_HISTORY_KEY] : [];
  };

  DS.recordLocalChange = async function recordLocalChange(label, beforePayload, afterPayload = {}) {
    if (!DS.state?.settings?.enableLocalChangeHistory) return false;
    const before = cloneLocalHistoryValue(beforePayload);
    const after = cloneLocalHistoryValue(afterPayload);
    if (!before || typeof before !== "object") return false;

    const entry = {
      id: `change-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      label: String(label || "QoL change").replace(/\s+/g, " ").trim().slice(0, 140),
      at: Date.now(),
      before,
      after: after && typeof after === "object" ? after : {},
      undoable: true
    };

    // Keep history intentionally small. Very large snapshots are logged without
    // rollback data rather than silently filling extension storage.
    try {
      if (JSON.stringify(entry).length > 220000) {
        entry.before = {};
        entry.after = {};
        entry.undoable = false;
      }
    } catch {
      entry.before = {};
      entry.after = {};
      entry.undoable = false;
    }

    const history = await DS.getLocalChangeHistory();
    history.unshift(entry);
    await DS.storageSet({ [DS.LOCAL_CHANGE_HISTORY_KEY]: history.slice(0, 12) });
    return true;
  };

  DS.undoLocalChange = async function undoLocalChange(changeId = "") {
    const history = await DS.getLocalChangeHistory();
    const index = changeId ? history.findIndex(item => item?.id === changeId) : history.findIndex(item => item?.undoable);
    if (index < 0) return { ok: false, reason: "Nothing undoable" };
    const entry = history[index];
    if (!entry?.undoable || !entry.before || typeof entry.before !== "object") return { ok: false, reason: "That entry cannot be undone" };
    const payload = {};
    for (const [key, value] of Object.entries(entry.before)) payload[key] = cloneLocalHistoryValue(value);
    if (!Object.keys(payload).length) return { ok: false, reason: "No rollback snapshot" };
    const current = await DS.storageGet(Object.keys(payload));
    for (const [key, expected] of Object.entries(entry.after || {})) {
      if (JSON.stringify(current[key]) !== JSON.stringify(expected)) {
        return { ok: false, reason: "That data changed again after this history entry" };
      }
    }
    const ok = await DS.storageSet(payload);
    if (!ok) return { ok: false, reason: "Storage write failed" };
    history.splice(index, 1);
    await DS.storageSet({ [DS.LOCAL_CHANGE_HISTORY_KEY]: history });
    return { ok: true, entry };
  };

  DS.clearLocalChangeHistory = async function clearLocalChangeHistory() {
    await DS.storageSet({ [DS.LOCAL_CHANGE_HISTORY_KEY]: [] });
  };

  DS.uniqueClean = values => [
    ...new Set(
      (values || [])
        .map(x => String(x).trim())
        .filter(Boolean)
    )
  ];


  // Converts common Unicode "fancy text" letters and digits to ASCII even on
  // older Android WebViews where String.normalize("NFKC") can be incomplete.
  function normalizeMathematicalLatinFallback(value) {
    const ranges = [
      [0x2102, 0x2102, 0x43], [0x210A, 0x210A, 0x67],
      [0x210B, 0x210B, 0x48], [0x210C, 0x210C, 0x48],
      [0x210D, 0x210D, 0x48], [0x210E, 0x210E, 0x68],
      [0x2110, 0x2110, 0x49], [0x2111, 0x2111, 0x49],
      [0x2112, 0x2112, 0x4C], [0x2113, 0x2113, 0x6C],
      [0x2115, 0x2115, 0x4E], [0x2119, 0x211B, 0x50],
      [0x211C, 0x211C, 0x52], [0x211D, 0x211D, 0x52],
      [0x2124, 0x2124, 0x5A], [0x2128, 0x2128, 0x5A],
      [0x212A, 0x212A, 0x4B], [0x212C, 0x212D, 0x42],
      [0x212F, 0x212F, 0x65], [0x2130, 0x2131, 0x45],
      [0x2133, 0x2133, 0x4D], [0x2134, 0x2134, 0x6F],
      [0x2139, 0x2139, 0x69], [0x2145, 0x2145, 0x44],
      [0x2146, 0x2147, 0x64], [0x2148, 0x2149, 0x69],
      [0x1D400, 0x1D419, 0x41], [0x1D41A, 0x1D433, 0x61],
      [0x1D434, 0x1D44D, 0x41], [0x1D44E, 0x1D454, 0x61],
      [0x1D456, 0x1D467, 0x69], [0x1D468, 0x1D481, 0x41],
      [0x1D482, 0x1D49B, 0x61], [0x1D49C, 0x1D49C, 0x41],
      [0x1D49E, 0x1D49F, 0x43], [0x1D4A2, 0x1D4A2, 0x47],
      [0x1D4A5, 0x1D4A6, 0x4A], [0x1D4A9, 0x1D4AC, 0x4E],
      [0x1D4AE, 0x1D4B5, 0x53], [0x1D4B6, 0x1D4B9, 0x61],
      [0x1D4BB, 0x1D4BB, 0x66], [0x1D4BD, 0x1D4C3, 0x68],
      [0x1D4C5, 0x1D4CF, 0x70], [0x1D4D0, 0x1D4E9, 0x41],
      [0x1D4EA, 0x1D503, 0x61], [0x1D504, 0x1D505, 0x41],
      [0x1D507, 0x1D50A, 0x44], [0x1D50D, 0x1D514, 0x4A],
      [0x1D516, 0x1D51C, 0x53], [0x1D51E, 0x1D537, 0x61],
      [0x1D538, 0x1D539, 0x41], [0x1D53B, 0x1D53E, 0x44],
      [0x1D540, 0x1D544, 0x49], [0x1D546, 0x1D546, 0x4F],
      [0x1D54A, 0x1D550, 0x53], [0x1D552, 0x1D56B, 0x61],
      [0x1D56C, 0x1D585, 0x41], [0x1D586, 0x1D59F, 0x61],
      [0x1D5A0, 0x1D5B9, 0x41], [0x1D5BA, 0x1D5D3, 0x61],
      [0x1D5D4, 0x1D5ED, 0x41], [0x1D5EE, 0x1D607, 0x61],
      [0x1D608, 0x1D621, 0x41], [0x1D622, 0x1D63B, 0x61],
      [0x1D63C, 0x1D655, 0x41], [0x1D656, 0x1D66F, 0x61],
      [0x1D670, 0x1D689, 0x41], [0x1D68A, 0x1D6A3, 0x61],
      [0x1D7CE, 0x1D7D7, 0x30], [0x1D7D8, 0x1D7E1, 0x30],
      [0x1D7E2, 0x1D7EB, 0x30], [0x1D7EC, 0x1D7F5, 0x30],
      [0x1D7F6, 0x1D7FF, 0x30]
    ];

    let output = "";

    for (const character of String(value || "")) {
      const codePoint = character.codePointAt(0);
      let replacement = character;

      for (const [start, end, asciiStart] of ranges) {
        if (codePoint < start || codePoint > end) continue;
        replacement = String.fromCharCode(asciiStart + (codePoint - start));
        break;
      }

      output += replacement;
    }

    return output;
  }

  const SMALL_CAP_LATIN_MAP = new Map(Object.entries({
    "ᴀ":"a", "ʙ":"b", "ᴄ":"c", "ᴅ":"d", "ᴇ":"e", "ꜰ":"f", "ɢ":"g", "ʜ":"h",
    "ɪ":"i", "ᴊ":"j", "ᴋ":"k", "ʟ":"l", "ᴍ":"m", "ɴ":"n", "ᴏ":"o", "ᴘ":"p",
    "ʀ":"r", "ꜱ":"s", "ᴛ":"t", "ᴜ":"u", "ᴠ":"v", "ᴡ":"w", "ʏ":"y", "ᴢ":"z"
  }));

  function normalizeSmallCapLatin(value) {
    let output = "";
    for (const character of String(value || "")) output += SMALL_CAP_LATIN_MAP.get(character) || character;
    return output;
  }

  function stripOrphanCombiningMarks(value, { preserveEmojiSelectors = false } = {}) {
    let output = "";
    let previousBase = false;
    let previousEmoji = false;
    for (const character of String(value || "")) {
      if (/\p{M}/u.test(character)) {
        if (previousBase || (preserveEmojiSelectors && previousEmoji && /[\uFE0E\uFE0F]/u.test(character))) output += character;
        continue;
      }
      output += character;
      previousEmoji = /[\p{Extended_Pictographic}\p{Emoji_Presentation}]/u.test(character);
      previousBase = /[\p{L}\p{N}]/u.test(character);
      if (/\s|[\p{P}\p{S}]/u.test(character)) previousBase = false;
    }
    return output;
  }

  const STYLED_LATIN_LOOKALIKES = Object.freeze({
    // Cyrillic letters commonly used as Latin lookalikes in stylized titles.
    "ѕ":"s", "т":"t", "у":"y", "н":"h", "я":"r", "є":"e", "м":"m",
    "а":"a", "е":"e", "о":"o", "р":"p", "с":"c", "і":"i", "к":"k",
    "х":"x", "в":"b", "ԁ":"d",
    // Greek/math confusables used alongside Cyrillic in faux-English titles.
    "ι":"i", "ω":"w", "α":"a", "η":"n", "σ":"o", "ο":"o", "ν":"v",
    "є":"e", "ε":"e", "ρ":"p", "υ":"u", "τ":"t", "κ":"k",
    "∂":"d", "ℓ":"l"
  });

  function normalizeMixedScriptLatin(value) {
    const raw = String(value || "");
    const greek = (raw.match(/[\u0370-\u03ff]/g) || []).length;
    const cyrillic = (raw.match(/[\u0400-\u052f]/g) || []).length;
    const latin = (raw.match(/[A-Za-z]/g) || []).length;
    const mathStyled = /[∂ℓ]/u.test(raw);
    // Resist changing actual non-English descriptions: require strong mixed-
    // script decoration instead of transliterating single-script text.
    if ((greek < 2 || cyrillic < 2) && !(mathStyled && (greek + cyrillic) >= 3 && latin >= 3)) return raw;
    let out = "";
    for (const char of raw) out += STYLED_LATIN_LOOKALIKES[char] || char;
    return out;
  }

  function removeEmojiSequences(value) {
    // Include ZWJ families, skin tones, flags and keycaps without removing plain
    // digits or punctuation. Run only when the separate emoji option is enabled.
    return String(value || "")
      .replace(/([★☆✦✧✩✪✫✬✭✮✯✰♡♥])(?!\uFE0F)|(?:\p{Regional_Indicator}{2}|[0-9#*]\uFE0F?\u20E3|[\p{Extended_Pictographic}\p{Emoji_Presentation}](?:[\uFE0E\uFE0F]|\p{Emoji_Modifier})?(?:\u200D[\p{Extended_Pictographic}\p{Emoji_Presentation}](?:[\uFE0E\uFE0F]|\p{Emoji_Modifier})?)*)/gu,
        (match, ornament) => ornament || " ")
      .replace(/[\uFE0E\uFE0F\u20E3\u200D]/g, "");
  }

  DS.normalizeTextForMatching = function normalizeTextForMatching(value, options = {}) {
    const settings = DS.state?.settings || DS.DEFAULT_SETTINGS || {};
    const enabled = settings.textNormalizationEnabled !== false;

    let text = String(value || "");

    if (!enabled) {
      return text;
    }

    if (settings.normalizeInvisibleCharacters !== false) {
      text = text
        .replace(/[\u200B-\u200C\u200E-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, "")
        // Keep ZWJ sequences for visible emojis unless emoji removal was asked for.
        .replace(/\u200D/g, (joiner, index, source) => {
          if (settings.normalizeEmojis) return "";
          const before = Array.from(source.slice(0, index)).slice(-2).join("");
          const after = Array.from(source.slice(index + 1))[0] || "";
          return /[\p{Extended_Pictographic}\p{Emoji_Presentation}](?:\uFE0F|\p{Emoji_Modifier})?$/u.test(before) &&
            /^[\p{Extended_Pictographic}\p{Emoji_Presentation}]/u.test(after) ? joiner : "";
        })
        .replace(/[\u00AD]/g, "");
    }

    if (settings.normalizeFancyUnicode !== false) {
      if (typeof text.normalize === "function") {
        try {
          text = text.normalize("NFKC");
        } catch {}
      }

      text = normalizeMathematicalLatinFallback(text);
      text = normalizeSmallCapLatin(text);
      text = normalizeMixedScriptLatin(text);
    }

    if (settings.normalizePunctuation !== false) {
      text = text
        .replace(/[‘’‚‛`´]/g, "'")
        .replace(/[“”„‟]/g, '"')
        .replace(/[‐‑‒–—―]/g, "-")
        .replace(/[⁄∕]/g, "/")
        .replace(/[…]/g, "...")
        .replace(/[•·∙]/g, " ");
    }

    if (settings.normalizeDecorativeSymbols || options.stripDecorativeSymbols) {
      text = text
        .replace(/[★☆✦✧✩✪✫✬✭✮✯✰♡♥](?!\uFE0F)/gu, " ")
        .replace(/[꧁꧂◦°⋆]+/gu, " ")
        .replace(/[ᩚ]/gu, " ")
        // Decorative title suffixes often mix historic glyph blocks, combining
        // marks and sub/superscript operators (for example 𓏲࣪₊). Only strip
        // these when the user explicitly enables decorative-symbol cleanup.
        .replace(/[\u{13000}-\u{1342F}]/gu, " ")
        .replace(/[\u08E3-\u0902₊₋₌⁺⁻⁼]+/gu, " ")
        .replace(/[|｜¦]+/g, " | ");
      // Do not strip VS16 from an emoji that the user elected to keep.
      text = stripOrphanCombiningMarks(text, { preserveEmojiSelectors: !settings.normalizeEmojis });
    }

    if (settings.normalizeEmojis || options.stripEmojis) text = removeEmojiSequences(text);
    return text;
  };

  // Profile prose needs a narrower display conversion than discovery matching:
  // preserve whitespace, emoji sequences, punctuation, Greek/Cyrillic and other
  // real writing systems. Use the existing Android fallback for styled Latin.
  DS.normalizeProfileFancyText = function normalizeProfileFancyText(value) {
    return String(value ?? "").replace(/[\u2102\u210a-\u210e\u2110-\u2113\u2115\u2119-\u211d\u2124\u2128\u212c-\u212d\u212f-\u2131\u2133-\u2134\u2145-\u2149\uff10-\uff19\uff21-\uff3a\uff41-\uff5a\u{1d400}-\u{1d7ff}](?![\ufe0e\ufe0f])/gu, char => {
      let plain = char;
      try { plain = char.normalize("NFKC"); } catch {}
      if (plain === char) plain = normalizeMathematicalLatinFallback(char);
      return /^[A-Za-z0-9]$/.test(plain) ? plain : char;
    });
  };

  DS.normalizeTextForDisplay = function normalizeTextForDisplay(value) {
    return DS.normalizeTextForMatching(value)
      .replace(/\s+/g, " ")
      .trim();
  };

  DS.normalizeTextPreview = function normalizeTextPreview(value) {
    return DS.normalizeTextForMatching(value, { stripDecorativeSymbols: true })
      .replace(/\s+/g, " ")
      .trim();
  };

  DS.oocLabelFromText = function oocLabelFromText(text, index = 0) {
  const clean = String(text || "")
    .replace(/^\s*\[?OOC\s*:?\s*/i, "")
    .replace(/\]?\s*$/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!clean || clean === ":") {
    return `OOC ${index + 1}`;
  }

  return clean.length > 28 ? `${clean.slice(0, 28)}...` : clean;
};

DS.normalizeOocTemplates = function normalizeOocTemplates(value) {
  let items = [];

  if (Array.isArray(value)) {
    items = value;
  } else if (typeof value === "string" && value.trim()) {
    items = value
      .split(/\n\s*---\s*\n/g)
      .map(text => text.trim())
      .filter(Boolean);
  }

  if (!items.length) {
    items = [
      { id: DS.DEFAULT_OOC_TEMPLATE_ID, name: "Roleplay quality", text: DS.DEFAULT_OOC_TEMPLATE, builtIn: true },
      { id: DS.HARD_OOC_TEMPLATE_ID, name: "Hard no-control + formatting", text: DS.HARD_OOC_TEMPLATE, builtIn: true },
      ...DS.ISSUE_OOC_TEMPLATES.map(item => ({ ...item }))
    ];
  }

  return items
    .map((item, index) => {
      if (typeof item === "string") {
        const text = item.trim();
        if (!text) return null;

        return {
          id: `ooc-${Date.now()}-${index}`,
          name: DS.oocLabelFromText(text, index),
          text
        };
      }

      if (!item || typeof item !== "object") return null;

      const originalText = String(item.text || item.body || item.value || "").trim();
      if (!originalText) return null;

      // Upgrade only the unchanged built-in preset; never replace a user's edit.
      const upgradeBuiltIn = String(item.id || "") === DS.DEFAULT_OOC_TEMPLATE_ID &&
        originalText === DS.PREVIOUS_DEFAULT_OOC_TEMPLATE;
      const text = upgradeBuiltIn ? DS.DEFAULT_OOC_TEMPLATE : originalText;
      const name = upgradeBuiltIn
        ? "Roleplay quality"
        : (String(item.name || item.title || "").trim() || DS.oocLabelFromText(text, index));

      return {
        id: String(item.id || `ooc-${Date.now()}-${index}`),
        name,
        text,
        builtIn: item.builtIn === true
      };
    })
    .filter(Boolean);
};


  DS.cleanPersonaName = function cleanPersonaName(value) {
    let text = String(value || "")
      .replace(/\s+/g, " ")
      .trim();

    if (!text) return "";

    text = text
      .replace(/\s*\bDefault\b\s*$/i, "")
      .replace(/Default$/i, "")
      .replace(/\s{2,}/g, " ")
      .trim();

    return text;
  };

  DS.cleanPersonas = function cleanPersonas(personas) {
    const byKey = new Map();

    for (const persona of personas || []) {
      if (!persona || typeof persona !== "object") continue;

      const id = String(persona.id || "").trim();
      const name = DS.cleanPersonaName(persona.name || persona.label || "");
      if (!id && !name) continue;

      byKey.set(id || name.toLowerCase(), {
        ...persona,
        id,
        name
      });
    }

    return [...byKey.values()];
  };

  const ADAPTIVE_PROTECTED_KEY = "dsqProtectedConversationsV1";
  function observeAdaptiveProtectedIds(value) {
    const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
    DS.state.adaptiveProtectedIds=Array.isArray(value)&&value.length<=1000&&value.every(id=>typeof id==="string"&&uuid.test(id))
      ? new Set(value.map(id=>id.toLowerCase())) : null;
  }
  DS.adaptiveConversationProtectionObserved = function() {
    const match=String(location.pathname||"").match(/^\/(?:[a-z]{2}(?:-[a-z0-9]{2,8})?\/)?chat\/[^/]+\/([^/]+)\/?$/i);
    return !!(match&&DS.state?.adaptiveProtectedIds?.has(match[1].toLowerCase()));
  };
  // Retry only the initial read, never a migration or a native write. Busy
  // projection admission is normal on Android under memory pressure.
  async function readStartupState(keys, ownership) {
    const android = DS.isNativeAndroidStorage?.() === true && !DS.state.persistedSettingsReady;
    const retryable = error => /projection[- ]busy/i.test(String(error?.message || "")) || /^(?:Native storage unavailable|Native storage read timed out|Incomplete settings projection|Android large storage read unavailable; legacy full-store fallback suppressed)$/i.test(String(error?.message || ""));
    for (let attempt = 0; ; attempt++) {
      requireCurrent(ownership);
      try { return await DS.storageGet(keys, {strict:true}); }
      catch (error) {
        if (!android || !retryable(error)) throw error;
        if (attempt >= 3) { error.dsqStartupReadFailed = true; throw error; }
        requireCurrent(ownership);
        const perf = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
        perf.androidStartupStorageRetries = Number(perf.androidStartupStorageRetries || 0) + 1;
        await new Promise(resolve => nativeQolTimers.timeout(resolve, [350, 900, 1800][attempt]));
      }
    }
  }
  DS.loadState = async function loadState() {
    const ownership = DS.foregroundWorkToken();
    const result = await readStartupState([
      "settings",
      DS.OPENED_KEY,
      DS.OPENED_META_KEY,
      DS.OOC_TEMPLATES_KEY,
      DS.BLOCKED_BOTS_KEY,
      DS.NOT_INTERESTED_KEY,
      DS.PERSONAS_KEY,
      DS.LEGACY_PERSONAS_KEY,
      DS.FAVORITE_CREATORS_KEY,
      DS.FOLLOWED_CREATORS_KEY,
      DS.FAVORITE_BOTS_KEY,
      DS.LATER_BOTS_KEY,
      DS.BOT_ORGANIZER_KEY,
      DS.CHAT_ORGANIZER_KEY,
      DS.RECENTLY_SEEN_BOTS_KEY,
      DS.CHARACTER_QOL_PROFILES_KEY,
      "generationMetadataDefaultsMigrationV01841",
      "backupOptInMigrationV01990",
      "quickDislikeOptInMigrationV019119",
      "oocHardPresetMigrationV022",
      "chatExportPanelMigrationV0217",
      "performanceDefaultsMigrationV0230",
      "lorebookPublicOptInMigrationV031",
      ...(lifecycle?.managed ? [] : [ADAPTIVE_PROTECTED_KEY])
    ], ownership);

    requireCurrent(ownership);
    observeAdaptiveProtectedIds(result[ADAPTIVE_PROTECTED_KEY]);
    const rawSettings = result.settings || {};
    const settings = {
      ...DS.DEFAULT_SETTINGS,
      ...rawSettings
    };
    // Capture the persisted master switch before migrations perform any writes.
    DS.state.globalEnabledSetting = settings.enabled !== false;

    if (!("chatBubbleAiActionMode" in rawSettings)) {
      settings.chatBubbleAiActionMode = rawSettings.chatBubblePreserveActionColors === false ? "base" : "native";
    }
    if (!("chatBubbleUserActionMode" in rawSettings)) {
      settings.chatBubbleUserActionMode = rawSettings.chatBubblePreserveActionColors === false ? "base" : "native";
    }

    let shouldSaveMigratedSettings = false;
    const migrationPayload = {};

    if (result.chatExportPanelMigrationV0217 !== true) {
      if (!Object.hasOwn(rawSettings, "quickPanelShowExport") && settings.showChatExportButton && settings.quickPanelShowExport === false) {
        settings.quickPanelShowExport = true;
        shouldSaveMigratedSettings = true;
      }
      migrationPayload.chatExportPanelMigrationV0217 = true;
    }

    // v0.2.30: the old recommended performance defaults were 500 mounted
    // messages and 5 awake SpicyChat tabs. Only fill absent values: a persisted old default may be an explicit user choice.
    if (result.performanceDefaultsMigrationV0230 !== true) {
      if (!("largeChatPerformanceThreshold" in rawSettings)) {
        settings.largeChatPerformanceThreshold = 300;
        shouldSaveMigratedSettings = true;
      }
      if (!("maxAwakeSpicyTabs" in rawSettings)) {
        settings.maxAwakeSpicyTabs = 3;
        shouldSaveMigratedSettings = true;
      }
      migrationPayload.performanceDefaultsMigrationV0230 = true;
    }

    // v0.2.31: Public Lorebook blocking/history is opt-in from first release.
    // Reset the prerelease test controls once so development installs also
    // get the intended OFF defaults before the .31 feature ships.
    if (result.lorebookPublicOptInMigrationV031 !== true) {
      if (!Object.hasOwn(rawSettings, "lorebookBlockingEnabled")) settings.lorebookBlockingEnabled = false;
      if (!Object.hasOwn(rawSettings, "applyBotBlockingToLorebooks")) settings.applyBotBlockingToLorebooks = false;
      if (!Object.hasOwn(rawSettings, "showLorebookBlockButtons")) settings.showLorebookBlockButtons = false;
      if (!Object.hasOwn(rawSettings, "lorebookTrackHistory")) settings.lorebookTrackHistory = false;
      if (!Object.hasOwn(rawSettings, "lorebookPublicToolsEnabled")) settings.lorebookPublicToolsEnabled = false; // legacy prerelease master switch
      shouldSaveMigratedSettings = true;
      migrationPayload.lorebookPublicOptInMigrationV031 = true;
    }

    // v0.1.9.86: the old immediate Quick Dislike flag is migrated to the
    // idle-aware queue. Keeping the legacy key false prevents older blocking
    // code from starting helper tabs immediately after every block.
    if (!("quickDislikeIdleEnabled" in rawSettings)) {
      settings.quickDislikeIdleEnabled = false; // legacy immediate flag is not consent for queued native dislikes
      shouldSaveMigratedSettings = true;
    }
    if (settings.quickDislikeOnBlock) {
      settings.quickDislikeOnBlock = false;
      shouldSaveMigratedSettings = true;
    }

    // v0.1.9.119: automatic dislike-after-blocking is explicitly opt-in.
    // Turn any previously persisted automatic state off once on upgrade so it
    // cannot keep running just because an older build/preset enabled it.
    if (result.quickDislikeOptInMigrationV019119 !== true) {
      if (!Object.hasOwn(rawSettings, "quickDislikeIdleEnabled")) settings.quickDislikeIdleEnabled = false;
      settings.quickDislikeOnBlock = false;
      shouldSaveMigratedSettings = true;
      migrationPayload.quickDislikeOptInMigrationV019119 = true;
    }

    if (result.backupOptInMigrationV01990 !== true) {
      if (!Object.hasOwn(rawSettings, "botArchiveRememberSeenPublic")) settings.botArchiveRememberSeenPublic = false;
      if (!Object.hasOwn(rawSettings, "botBackupToolsEnabled")) settings.botBackupToolsEnabled = false;
      if (!Object.hasOwn(rawSettings, "botArchiveOwnEditorBackups")) settings.botArchiveOwnEditorBackups = false;
      if (!Object.hasOwn(rawSettings, "botArchiveOnProfileVisit")) settings.botArchiveOnProfileVisit = false;
      if (!Object.hasOwn(rawSettings, "botArchiveOnChatOpen")) settings.botArchiveOnChatOpen = false;
      if (!Object.hasOwn(rawSettings, "lorebookBackupToolsEnabled")) settings.lorebookBackupToolsEnabled = false;
      if (!Object.hasOwn(rawSettings, "lorebookBackupsEnabled")) settings.lorebookBackupsEnabled = false;
      shouldSaveMigratedSettings = true;
      migrationPayload.backupOptInMigrationV01990 = true;
    }

    // v0.1.9.104: split "show backup tools" from "automatic saves".
    // If an older install already opted into automatic backups, keep the
    // corresponding manual controls enabled after the split.
    if (!("botBackupToolsEnabled" in rawSettings) && rawSettings.botArchiveOwnEditorBackups === true) {
      settings.botBackupToolsEnabled = true;
      shouldSaveMigratedSettings = true;
    }
    if (!("lorebookBackupToolsEnabled" in rawSettings) && rawSettings.lorebookBackupsEnabled === true) {
      settings.lorebookBackupToolsEnabled = true;
      shouldSaveMigratedSettings = true;
    }

    if (result.generationMetadataDefaultsMigrationV01841 !== true) {
      const hasIndividualMetadataChoice = !!(
        settings.showMessageTimestamps ||
        settings.showGenerationModel ||
        settings.showGenerationElapsed ||
        settings.showGenerationSettings
      );
      if (!settings.showGenerationMetadata && !hasIndividualMetadataChoice) {
        if (!Object.hasOwn(rawSettings, "showMessageTimestamps")) settings.showMessageTimestamps = false;
        if (!Object.hasOwn(rawSettings, "messageTimestamp24Hour")) settings.messageTimestamp24Hour = false;
        if (!Object.hasOwn(rawSettings, "messageTimestampDateFirst")) settings.messageTimestampDateFirst = false;
        if (!Object.hasOwn(rawSettings, "messageTimestampShowSeconds")) settings.messageTimestampShowSeconds = false;
        if (!Object.hasOwn(rawSettings, "showGenerationModel")) settings.showGenerationModel = false;
        if (!Object.hasOwn(rawSettings, "showGenerationElapsed")) settings.showGenerationElapsed = false;
        if (!Object.hasOwn(rawSettings, "showGenerationSettings")) settings.showGenerationSettings = false;
        if (!Object.hasOwn(rawSettings, "compactGenerationMetadata")) settings.compactGenerationMetadata = false;
        shouldSaveMigratedSettings = true;
      }
      migrationPayload.generationMetadataDefaultsMigrationV01841 = true;
    }

    if (shouldSaveMigratedSettings || Object.keys(migrationPayload).length) {
      // Write only migration changes relative to the loaded projection. A
      // cold tab must not rewrite unrelated preferences with its stale defaults.
      const before = { ...DS.DEFAULT_SETTINGS, ...rawSettings };
      const patch = Object.fromEntries(Object.entries(settings).filter(([name,value]) => !settingStorageValueMatches(before[name],value)));
      await DS.storageSet({ ...(Object.keys(patch).length ? {settingsPatch:patch} : {}), ...migrationPayload });
    }

    settings.oocTemplates = DS.normalizeOocTemplates(
      DS.state.settingsIndex.has("oocTemplates") && Array.isArray(rawSettings.oocTemplates)
        ? rawSettings.oocTemplates
        : Array.isArray(result[DS.OOC_TEMPLATES_KEY]) ? result[DS.OOC_TEMPLATES_KEY] : settings.oocTemplates
    );

    // v0.2.2: add the second built-in hard OOC exactly once. Existing OOC
    // entries are left byte-for-byte alone; in particular an edited first
    // default is never replaced with a newer canonical copy.
    if (result.oocHardPresetMigrationV022 !== true) {
      const templates = DS.normalizeOocTemplates(settings.oocTemplates);
      const hasHard = templates.some(item =>
        String(item?.id || "") === DS.HARD_OOC_TEMPLATE_ID ||
        String(item?.text || "").trim() === DS.HARD_OOC_TEMPLATE
      );
      if (!hasHard) {
        templates.push({
          id: DS.HARD_OOC_TEMPLATE_ID,
          name: "Hard no-control + formatting",
          text: DS.HARD_OOC_TEMPLATE,
          builtIn: true
        });
      }
      settings.oocTemplates = templates;
      await DS.storageSet({
        [DS.OOC_TEMPLATES_KEY]: templates,
        oocHardPresetMigrationV022: true
      });
    }

    const savedBlocked = result[DS.BLOCKED_BOTS_KEY] || {};
    const savedNotInterested = result[DS.NOT_INTERESTED_KEY] || {};
    const savedFavoriteBots = result[DS.FAVORITE_BOTS_KEY] || {};
    const savedLaterBots = result[DS.LATER_BOTS_KEY] || {};
    const savedBotOrganization = result[DS.BOT_ORGANIZER_KEY] || {};
    const savedChatOrganization = result[DS.CHAT_ORGANIZER_KEY] || {};
    const savedRecentlySeenBots = result[DS.RECENTLY_SEEN_BOTS_KEY] || {};

    requireCurrent(ownership);
    // Keep the desired/persisted snapshot separate from the live settings.
    // v0.2.25 applies device compatibility only to the runtime copy: Android
    // keeps desktop-only preferences saved, but does not activate them.
    DS.state.persistedSettings = { ...settings };
    DS.state.persistedSettingsReady = true;
    const runtimeSettings = DS.applyPlatformCompatibility(settings);
    DS.applyQolTabEnabledOverride?.(runtimeSettings);
    DS.state.settings = runtimeSettings;
    // CSS handles normal card descriptions at first paint after settings load.
    // No card traversal, observer or extra timer is needed for this preference.
    document.documentElement?.toggleAttribute?.("data-ds-full-card-descriptions", !!runtimeSettings.enabled && !!runtimeSettings.expandLongCardDescriptions);
    DS.syncNativeTopBarVisibility?.();
    DS.syncNativeSidebarVisibility?.();
    DS.syncForegroundChecks?.();

    DS.state.openedChats = new Set(
      Array.isArray(result[DS.OPENED_KEY])
        ? result[DS.OPENED_KEY]
        : []
    );

    DS.state.openedChatMeta =
      result[DS.OPENED_META_KEY] && typeof result[DS.OPENED_META_KEY] === "object"
        ? result[DS.OPENED_META_KEY]
        : {};

    DS.state.rawBlockedBots = {
      ids: Array.isArray(savedBlocked.ids) ? [...savedBlocked.ids] : [],
      names: Array.isArray(savedBlocked.names) ? [...savedBlocked.names] : [],
      meta: savedBlocked.meta && typeof savedBlocked.meta === "object" ? savedBlocked.meta : {}
    };

    DS.state.blockedBots = {
      ids: DS.uniqueClean([
        ...(Array.isArray(settings.blockedBotIds)
          ? settings.blockedBotIds
          : []),

        ...(Array.isArray(savedBlocked.ids)
          ? savedBlocked.ids
          : [])
      ]),

      names: DS.uniqueClean([
        ...(Array.isArray(settings.blockedBotNames)
          ? settings.blockedBotNames
          : []),

        ...(Array.isArray(savedBlocked.names)
          ? savedBlocked.names
          : [])
      ]),
      meta: savedBlocked.meta && typeof savedBlocked.meta === "object"
        ? savedBlocked.meta
        : {}
    };

    DS.state.notInterestedBots = {
      ids: DS.uniqueClean(Array.isArray(savedNotInterested.ids) ? savedNotInterested.ids : []),
      meta: savedNotInterested.meta && typeof savedNotInterested.meta === "object"
        ? savedNotInterested.meta
        : {}
    };

    DS.state.favoriteCreators = typeof DS.normalizeCreatorStore === "function"
      ? DS.normalizeCreatorStore(result[DS.FAVORITE_CREATORS_KEY])
      : (result[DS.FAVORITE_CREATORS_KEY] || { handles: [], meta: {} });

    DS.state.followedCreators = typeof DS.normalizeFollowedCreatorStore === "function"
      ? DS.normalizeFollowedCreatorStore(result[DS.FOLLOWED_CREATORS_KEY])
      : (result[DS.FOLLOWED_CREATORS_KEY] || { handles: [], meta: {} });

    DS.state.favoriteBots = {
      ids: DS.uniqueClean(Array.isArray(savedFavoriteBots.ids) ? savedFavoriteBots.ids : []),
      meta: savedFavoriteBots.meta && typeof savedFavoriteBots.meta === "object"
        ? savedFavoriteBots.meta
        : {}
    };

    DS.state.laterBots = {
      ids: DS.uniqueClean(Array.isArray(savedLaterBots.ids) ? savedLaterBots.ids : []),
      meta: savedLaterBots.meta && typeof savedLaterBots.meta === "object"
        ? savedLaterBots.meta
        : {}
    };

    DS.state.botOrganization = {
      collections: DS.uniqueClean(Array.isArray(savedBotOrganization.collections) ? savedBotOrganization.collections : []),
      folderCovers: savedBotOrganization.folderCovers && typeof savedBotOrganization.folderCovers === "object" ? savedBotOrganization.folderCovers : {},
      folderScopes: savedBotOrganization.folderScopes && typeof savedBotOrganization.folderScopes === "object" ? savedBotOrganization.folderScopes : {},
      meta: savedBotOrganization.meta && typeof savedBotOrganization.meta === "object"
        ? savedBotOrganization.meta
        : {}
    };

    DS.state.chatOrganization = {
      meta: savedChatOrganization.meta && typeof savedChatOrganization.meta === "object"
        ? savedChatOrganization.meta
        : {}
    };

    DS.state.recentlySeenBots = {
      entries: Array.isArray(savedRecentlySeenBots.entries) ? savedRecentlySeenBots.entries : []
    };

    DS.state.characterQolProfiles = typeof DS.normalizeCharacterQolProfiles === "function"
      ? DS.normalizeCharacterQolProfiles(result[DS.CHARACTER_QOL_PROFILES_KEY])
      : (result[DS.CHARACTER_QOL_PROFILES_KEY] && typeof result[DS.CHARACTER_QOL_PROFILES_KEY] === "object"
        ? result[DS.CHARACTER_QOL_PROFILES_KEY]
        : {});

    const currentPersonas = Array.isArray(result[DS.PERSONAS_KEY])
      ? result[DS.PERSONAS_KEY]
      : [];

    const legacyPersonas = Array.isArray(result[DS.LEGACY_PERSONAS_KEY])
      ? result[DS.LEGACY_PERSONAS_KEY]
      : [];

    DS.state.savedPersonas = DS.cleanPersonas([
      ...currentPersonas,
      ...legacyPersonas
    ]);

    DS.refreshFastLookupCaches?.();
    await DS.enforceBlockedPriorityOverOpened?.();
  };

  DS.refreshAndroidSharedState = async function (dirtyKeys = []) {
    const ownership = DS.foregroundWorkToken();
    // Only the shared cache keys supplied by the caller are refreshed. Persona
    // sources are merged in memory, so read both if either was invalidated.
    const keys = new Set(dirtyKeys.filter(key => typeof key === "string" && key !== "settings" && !DS.settingNameFromStorageKey(key)));
    if (keys.has(DS.PERSONAS_KEY) || keys.has(DS.LEGACY_PERSONAS_KEY)) {
      keys.add(DS.PERSONAS_KEY); keys.add(DS.LEGACY_PERSONAS_KEY);
    }
    const result = await DS.storageGet(["settings", ...keys], {strict:true});
    requireCurrent(ownership);
    // storageGet rejects denied, failed and stale managed reads. Only a
    // successful authoritative result may confirm that a requested key is gone.
    if (!result || typeof result !== "object" || Array.isArray(result) || result.ok === false || lifecycle?.isRestriction(result)) throw new Error("Shared storage unavailable");
    if (Object.hasOwn(result,"settings") && (!result.settings || typeof result.settings !== "object" || Array.isArray(result.settings))) throw new Error("Invalid shared settings");
    // If settings are missing on a managed restore, do not replace cached
    // settings with defaults. A confirmed initial read is a separate path.
    if (!Object.hasOwn(result,"settings")) throw new Error("Shared settings missing; previous state retained");
    const changes = {};
    const nextSettings={...DS.DEFAULT_SETTINGS,...result.settings};
    const previousSettings=DS.state.persistedSettings||{};
    if(!Object.hasOwn(result.settings,"quickDislikeIdleEnabled"))nextSettings.quickDislikeIdleEnabled=!!result.settings.quickDislikeOnBlock;
    nextSettings.quickDislikeOnBlock=false;
    nextSettings.oocTemplates=DS.normalizeOocTemplates(result.settings.oocTemplates??previousSettings.oocTemplates??nextSettings.oocTemplates);
    const comparable=(value)=>JSON.stringify(value);
    if(Object.keys(nextSettings).some(key=>comparable(nextSettings[key])!==comparable(previousSettings[key])) || Object.keys(previousSettings).some(key=>!Object.hasOwn(nextSettings,key))) changes.settings={newValue:result.settings};
    // A missing projection is not proof of a list deletion. Intentional
    // clears use explicit empty arrays/objects; native onChanged still handles
    // confirmed key deletions. Keep all cached shared data if a read is partial.
    for (const key of keys) {
      if (!Object.hasOwn(result,key) || result[key]==null) {
        if(key===DS.BLOCKED_BOTS_KEY||key===DS.LATER_BOTS_KEY||key===DS.FAVORITE_BOTS_KEY||key===DS.OPENED_KEY) throw new Error("Shared list projection incomplete; previous state retained");
        // Optional legacy keys can legitimately be absent. Preserve the cache
        // rather than treating omission as a confirmed delete during resume.
        continue;
      }
      if (key===DS.BLOCKED_BOTS_KEY && (!Array.isArray(result[key].ids)||!Array.isArray(result[key].names))) throw new Error("Invalid blocked-list projection; previous state retained");
      if ((key===DS.FAVORITE_BOTS_KEY||key===DS.LATER_BOTS_KEY)&&!Array.isArray(result[key].ids))throw new Error("Invalid saved-list projection; previous state retained");
      if(key===DS.OPENED_KEY&&!Array.isArray(result[key]))throw new Error("Invalid opened-list projection; previous state retained");
      if(key===DS.CHAT_ORGANIZER_KEY&&(!result[key].meta||typeof result[key].meta!=="object"||Array.isArray(result[key].meta)))throw Error("Invalid folder projection; previous state retained");
      changes[key]={newValue:result[key]};
    }
    if(Object.keys(changes).length) DS.applyStorageChanges(changes, { authoritativeSettings: true });
    recordBackoff.clear();
    return {settingsChanged:!!changes.settings,sharedKeysChanged:keys.size>0};
  };
  function rebuildBlockedStateFromCache() {
    const raw = DS.state.rawBlockedBots || { ids: [], names: [], meta: {} };
    const settings = DS.state.settings || {};

    const pendingAdds = DS.pendingBlockedBotAdds instanceof Map ? DS.pendingBlockedBotAdds : new Map();
    const pendingMeta = {};
    for (const [id, pending] of pendingAdds) pendingMeta[id] = pending.meta || {};
    DS.state.blockedBots = {
      ids: DS.uniqueClean([
        ...(Array.isArray(settings.blockedBotIds) ? settings.blockedBotIds : []),
        ...(Array.isArray(raw.ids) ? raw.ids : []),
        ...pendingAdds.keys()
      ]),
      names: DS.uniqueClean([
        ...(Array.isArray(settings.blockedBotNames) ? settings.blockedBotNames : []),
        ...(Array.isArray(raw.names) ? raw.names : [])
      ]),
      meta: { ...(raw.meta && typeof raw.meta === "object" ? raw.meta : {}), ...pendingMeta }
    };
  }

  // chrome.storage.onChanged already gives us the new values. Applying those
  // directly avoids rereading every large saved list after a small setting
  // change, which is especially noticeable on Android/WebView installs.
  DS.sameFavoriteIdMembership = function sameFavoriteIdMembership(before,after) {
    if(!Array.isArray(before)||!Array.isArray(after))return false;
    if(before===after)return true;
    if(before.length!==after.length)return false;
    if(before.every((id,i)=>id===after[i]))return true;
    const set=new Set(before);return set.size===before.length&&new Set(after).size===after.length&&after.every(id=>set.has(id));
  };
  DS.applyStorageChanges = function applyStorageChanges(changes = {}, { authoritativeSettings = false } = {}) {
    let refreshLookups = false;
    let cardFilterStateChanged = false;
    const previousEffectiveSettings=DS.state.settings||{};
    const sameSettings=(a,b)=>{const keys=new Set([...Object.keys(a||{}),...Object.keys(b||{})]);return [...keys].every(k=>a[k]===b[k]||JSON.stringify(a[k])===JSON.stringify(b[k]));};
    if (changes[ADAPTIVE_PROTECTED_KEY]) {
      observeAdaptiveProtectedIds(changes[ADAPTIVE_PROTECTED_KEY].newValue);
      DS.syncAdaptiveTabLifecycle?.("protection-changed");
    }

    const granularSettings = Object.entries(changes || {})
      .map(([storageKey, change]) => [DS.settingNameFromStorageKey(storageKey), change])
      .filter(([name]) => !!name);
    // Only known presentation-only settings qualify. Unknown/mixed/legacy events
    // retain the original full reconciliation, including pending blocked writes.
    const cosmeticOnly = !changes.settings && DS.state.persistedSettingsReady === true &&
      granularSettings.length > 0 && !(DS.pendingBlockedBotAdds?.size) && granularSettings.every(([name]) => [
        "adaptiveTabLifecycle", "adaptiveTabLifecyclePace", "keepChatPositionWhileTyping",
        "hideChatReplyRatingButton", "hideChatReplyVoiceButton", "showFormattingToolbar"
      ].includes(name));

    if (changes.settings) {
      const previousOoc = DS.state.settings?.oocTemplates;
      const rawSettings = changes.settings.newValue || {};
      const normalizedSettings = { ...rawSettings };
      // Granular records are authoritative over the legacy settings blob,
      // including when both are delivered in the same storage-change event.
      // A verified full foreground read already includes the current granular values.
      // Do not overlay stale cached values on that authoritative snapshot.
      if (!authoritativeSettings) for (const name of DS.state.settingsIndex || []) {
        if (Object.hasOwn(DS.state.persistedSettings || {}, name)) normalizedSettings[name] = DS.state.persistedSettings[name];
      }
      for (const [name, change] of granularSettings) {
        normalizedSettings[name] = change?.newValue === undefined ? (rawSettings[name] ?? DS.DEFAULT_SETTINGS[name]) : change.newValue;
        if (change?.newValue === undefined) DS.state.settingsIndex.delete(name); else DS.state.settingsIndex.add(name);
      }
      if (!("quickDislikeIdleEnabled" in normalizedSettings)) {
        normalizedSettings.quickDislikeIdleEnabled = !!normalizedSettings.quickDislikeOnBlock;
      }
      normalizedSettings.quickDislikeOnBlock = false;
      const persisted = { ...DS.DEFAULT_SETTINGS, ...normalizedSettings };
      DS.state.persistedSettings = persisted;
      DS.state.globalEnabledSetting = persisted.enabled !== false;
      const next = DS.applyPlatformCompatibility(persisted);
      DS.applyQolTabEnabledOverride?.(next);
      DS.state.settings = next;
      document.documentElement?.toggleAttribute?.("data-ds-full-card-descriptions", !!next.enabled && !!next.expandLongCardDescriptions);
      DS.syncNativeTopBarVisibility?.();
      DS.syncNativeSidebarVisibility?.();
      DS.syncForegroundChecks?.();
      DS.state.settings.oocTemplates = DS.normalizeOocTemplates(
        changes[DS.OOC_TEMPLATES_KEY] ? changes[DS.OOC_TEMPLATES_KEY].newValue : (normalizedSettings.oocTemplates ?? previousOoc ?? DS.state.settings.oocTemplates)
      );
      DS.state.persistedSettings.oocTemplates = DS.state.settings.oocTemplates;
      rebuildBlockedStateFromCache();
      refreshLookups = true;
      cardFilterStateChanged = !sameSettings(previousEffectiveSettings,DS.state.settings)||Object.hasOwn(changes.settings,'oldValue')&&!sameSettings(changes.settings.oldValue||{},changes.settings.newValue||{});
    } else if (granularSettings.length) {
      const persisted = { ...(DS.state.persistedSettings || DS.DEFAULT_SETTINGS) };
      for (const [name, change] of granularSettings) {
        persisted[name] = change?.newValue === undefined ? DS.DEFAULT_SETTINGS[name] : change.newValue;
        if (change?.newValue === undefined) DS.state.settingsIndex.delete(name); else DS.state.settingsIndex.add(name);
      }
      if (!("quickDislikeIdleEnabled" in persisted)) persisted.quickDislikeIdleEnabled = !!persisted.quickDislikeOnBlock;
      persisted.quickDislikeOnBlock = false;
      DS.state.persistedSettings = persisted;
      DS.state.globalEnabledSetting = persisted.enabled !== false;
      const next = DS.applyPlatformCompatibility(persisted);
      DS.applyQolTabEnabledOverride?.(next);
      DS.state.settings = next;
      document.documentElement?.toggleAttribute?.("data-ds-full-card-descriptions", !!next.enabled && !!next.expandLongCardDescriptions);
      DS.syncNativeTopBarVisibility?.();
      DS.syncNativeSidebarVisibility?.();
      DS.syncForegroundChecks?.();
      if (!cosmeticOnly) {
        rebuildBlockedStateFromCache();
        refreshLookups = true;
      } else {
        const perf = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
        perf.cosmeticSettingLookupRebuildSkips = Number(perf.cosmeticSettingLookupRebuildSkips || 0) + 1;
      }
      cardFilterStateChanged = !cosmeticOnly&&(!sameSettings(previousEffectiveSettings,DS.state.settings)||granularSettings.some(([,change])=>Object.hasOwn(change,'oldValue')&&JSON.stringify(change.oldValue)!==JSON.stringify(change.newValue)));
    }

    const oocChange = changes[DS.settingStorageKey("oocTemplates")];
    if (oocChange || changes[DS.OOC_TEMPLATES_KEY]) {
      // A mirrored legacy write must not override a granular sync value.
      const value = oocChange ? oocChange.newValue : changes[DS.OOC_TEMPLATES_KEY].newValue;
      if (Array.isArray(value)) {
        const templates = DS.normalizeOocTemplates(value);
        DS.state.settings.oocTemplates = templates;
        if (DS.state.persistedSettings) DS.state.persistedSettings.oocTemplates = templates;
      }
    }
    // Unrelated granular updates must not reset an older legacy-only list.
    if (!oocChange && !changes[DS.OOC_TEMPLATES_KEY] && !changes.settings && granularSettings.length && DS.state.persistedSettings?.oocTemplates) {
      DS.state.settings.oocTemplates = DS.state.persistedSettings.oocTemplates;
    }

    if (changes[DS.OPENED_KEY]) {
      const prior=DS.state.openedChats;
      const next=new Set(Array.isArray(changes[DS.OPENED_KEY].newValue) ? changes[DS.OPENED_KEY].newValue : []);
      DS.state.openedChats=next;
      if(!DS.sameFavoriteIdMembership(changes[DS.OPENED_KEY].oldValue??(prior instanceof Set?[...prior]:null),[...next]))cardFilterStateChanged=true;
    }

    if (changes[DS.OPENED_META_KEY]) {
      const next = changes[DS.OPENED_META_KEY].newValue;
      DS.state.openedChatMeta = next && typeof next === "object" ? next : {};
    }

    if (changes[DS.BLOCKED_BOTS_KEY]) {
      const before=changes[DS.BLOCKED_BOTS_KEY].oldValue??DS.state.rawBlockedBots;
      const prior=DS.state.blockedBots;
      const next = changes[DS.BLOCKED_BOTS_KEY].newValue || {};
      DS.state.rawBlockedBots = {
        ids: Array.isArray(next.ids) ? [...next.ids] : [],
        names: Array.isArray(next.names) ? [...next.names] : [],
        meta: next.meta && typeof next.meta === "object" ? next.meta : {}
      };
      rebuildBlockedStateFromCache();
      refreshLookups = true;
      if(!DS.sameFavoriteIdMembership(before?.ids,DS.state.rawBlockedBots.ids)||!DS.sameFavoriteIdMembership(before?.names,DS.state.rawBlockedBots.names)||!DS.sameFavoriteIdMembership(prior?.ids,DS.state.blockedBots.ids)||!DS.sameFavoriteIdMembership(prior?.names,DS.state.blockedBots.names))cardFilterStateChanged=true;
    }

    if (changes[DS.NOT_INTERESTED_KEY]) {
      const before=changes[DS.NOT_INTERESTED_KEY].oldValue?.ids??DS.state.notInterestedBots?.ids;
      const next = changes[DS.NOT_INTERESTED_KEY].newValue || {};
      DS.state.notInterestedBots = {
        ids: DS.uniqueClean(Array.isArray(next.ids) ? next.ids : []),
        meta: next.meta && typeof next.meta === "object" ? next.meta : {}
      };
      refreshLookups = true;
      if(!DS.sameFavoriteIdMembership(before,DS.state.notInterestedBots.ids))cardFilterStateChanged=true;
    }

    if (changes[DS.FAVORITE_CREATORS_KEY]) {
      const prior = DS.state.favoriteCreators;
      const next = changes[DS.FAVORITE_CREATORS_KEY].newValue || {};
      DS.state.favoriteCreators = typeof DS.normalizeCreatorStore === "function"
        ? DS.normalizeCreatorStore(next)
        : {
            handles: DS.uniqueClean(Array.isArray(next.handles) ? next.handles : []),
            meta: next.meta && typeof next.meta === "object" ? next.meta : {}
          };
      const current = DS.state.favoriteCreators;
      const preferenceKeys = ["showOpenedBots", "showLaterBots", "ignoreLanguageFilter", "ignoreTagWordFilters", "showAllBots"];
      const changedFilter = before => !DS.sameFavoriteIdMembership(before?.handles, current.handles) || current.handles.some(handle =>
          preferenceKeys.some(key => !!before?.meta?.[handle]?.preferences?.[key] !== !!current.meta?.[handle]?.preferences?.[key]));
      const oldValue = changes[DS.FAVORITE_CREATORS_KEY].oldValue;
      const old = oldValue && (DS.normalizeCreatorStore?.(oldValue) || oldValue);
      // Keep real optimistic edits visible even if the local state was updated
      // before storage notification; only metadata-only updates are skipped.
      if (changedFilter(prior) || (old && changedFilter(old))) cardFilterStateChanged = true;
    }

    if (changes[DS.FOLLOWED_CREATORS_KEY]) {
      const next = changes[DS.FOLLOWED_CREATORS_KEY].newValue || {};
      DS.state.followedCreators = {
        handles: DS.uniqueClean(Array.isArray(next.handles) ? next.handles : []),
        meta: next.meta && typeof next.meta === "object" ? next.meta : {}
      };
    }

    if (changes[DS.FAVORITE_BOTS_KEY]) {
      const change=changes[DS.FAVORITE_BOTS_KEY],next=change.newValue||{};
      const ids=DS.uniqueClean(Array.isArray(next.ids)?next.ids:[]);
      const membershipChanged=!DS.sameFavoriteIdMembership(change.oldValue?.ids??DS.state.favoriteBots?.ids,ids);
      DS.state.favoriteBots={ids,meta:next.meta&&typeof next.meta==='object'?next.meta:{}};
      if(membershipChanged){DS.state.favoriteBotIdSet=new Set(ids);cardFilterStateChanged=true;}
      else if(!DS.sameFavoriteIdMembership([...DS.state.favoriteBotIdSet||[]],ids))DS.state.favoriteBotIdSet=new Set(ids);
    }

    if (changes[DS.LATER_BOTS_KEY]) {
      const before=changes[DS.LATER_BOTS_KEY].oldValue?.ids??DS.state.laterBots?.ids;
      const next = changes[DS.LATER_BOTS_KEY].newValue || {};
      DS.state.laterBots = {
        ids: DS.uniqueClean(Array.isArray(next.ids) ? next.ids : []),
        meta: next.meta && typeof next.meta === "object" ? next.meta : {}
      };
      refreshLookups = true;
      if(!DS.sameFavoriteIdMembership(before,DS.state.laterBots.ids))cardFilterStateChanged=true;
    }

    if (changes[DS.BOT_ORGANIZER_KEY]) {
      const next = changes[DS.BOT_ORGANIZER_KEY].newValue || {};
      DS.state.botOrganization = {
        collections: DS.uniqueClean(Array.isArray(next.collections) ? next.collections : []),
        folderCovers: next.folderCovers && typeof next.folderCovers === "object" ? next.folderCovers : {},
        folderScopes: next.folderScopes && typeof next.folderScopes === "object" ? next.folderScopes : {},
        meta: next.meta && typeof next.meta === "object" ? next.meta : {}
      };
    }

    if (changes[DS.CHAT_ORGANIZER_KEY]) {
      const next = changes[DS.CHAT_ORGANIZER_KEY].newValue;
      if(next && typeof next==='object' && !Array.isArray(next) && next.meta && typeof next.meta==='object' && !Array.isArray(next.meta)){
        DS.state.chatOrganization = {meta:next.meta};
        DS.updateQuickPanel?.();
      }else if(next===undefined && !Object.keys(DS.state.chatOrganization?.meta||{}).length){DS.state.chatOrganization={meta:{}};}
    }

    if (changes[DS.RECENTLY_SEEN_BOTS_KEY]) {
      const next = changes[DS.RECENTLY_SEEN_BOTS_KEY].newValue || {};
      DS.state.recentlySeenBots = {
        entries: Array.isArray(next.entries) ? next.entries : []
      };
      // Recently seen timestamps do not participate in hide decisions.
    }

    if (changes[DS.CHARACTER_QOL_PROFILES_KEY]) {
      const next = changes[DS.CHARACTER_QOL_PROFILES_KEY].newValue || {};
      DS.state.characterQolProfiles = typeof DS.normalizeCharacterQolProfiles === "function"
        ? DS.normalizeCharacterQolProfiles(next)
        : (next && typeof next === "object" ? next : {});
    }

    if (changes[DS.PERSONAS_KEY] || changes[DS.LEGACY_PERSONAS_KEY]) {
      const current = changes[DS.PERSONAS_KEY]
        ? (Array.isArray(changes[DS.PERSONAS_KEY].newValue) ? changes[DS.PERSONAS_KEY].newValue : [])
        : DS.state.savedPersonas;
      const legacy = changes[DS.LEGACY_PERSONAS_KEY]
        ? (Array.isArray(changes[DS.LEGACY_PERSONAS_KEY].newValue) ? changes[DS.LEGACY_PERSONAS_KEY].newValue : [])
        : [];
      DS.state.savedPersonas = DS.cleanPersonas([...(current || []), ...legacy]);
    }

    if (refreshLookups) DS.refreshFastLookupCaches?.();
    if (cardFilterStateChanged) DS.bumpCardFilterStateRevision?.("storage");

    // Opened-history writes are already filtered at capture time and during
    // state load. Re-running the full blocked-vs-opened sweep for every opened
    // metadata write becomes very expensive with thousands of records.
    if (changes[DS.BLOCKED_BOTS_KEY] || changes.settings || (granularSettings.length && !cosmeticOnly)) {
      DS.enforceBlockedPriorityOverOpened?.().catch?.(() => {});
    }
  };

  // Shared store writers live in core-storage-writers.js.
})();

}
