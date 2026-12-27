"use strict";

// Feature-owned background helpers: update-recovery. Full QoL and Custom use the same source.

async function readStaleRuntimeTabs() {
  const result = await storageGet([STALE_RUNTIME_TABS_KEY]);
  const value = result?.[STALE_RUNTIME_TABS_KEY];
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

async function writeStaleRuntimeTabs(value = {}) {
  const clean = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  if (!await storageSet({ [STALE_RUNTIME_TABS_KEY]: clean })) throw Error("Could not save runtime recovery state.");
  return clean;
}

function markRuntimeReloadBadge(tabId, stale = true) {
  const id = Number(tabId || 0);
  if (!id || !chrome.action) return;
  try { chrome.action.setBadgeText({ tabId: id, text: stale ? "↻" : "" }, () => void chrome.runtime.lastError); } catch {}
  if (stale) {
    try { chrome.action.setBadgeBackgroundColor({ tabId: id, color: "#9a5a00" }, () => void chrome.runtime.lastError); } catch {}
    try { chrome.action.setTitle({ tabId: id, title: "SpicyChat QoL updated — open a fresh tab or refresh manually when safe" }, () => void chrome.runtime.lastError); } catch {}
  } else {
    try { chrome.action.setTitle({ tabId: id, title: "SpicyChat QoL" }, () => void chrome.runtime.lastError); } catch {}
  }
}

async function markOpenSpicyTabsStaleAfterUpdate(version = "", previousVersion = "") {
  const tabs = await tabsQuery({ url: ["https://spicychat.ai/*", "https://www.spicychat.ai/*"] });
  const stale = {};
  const now = Date.now();
  for (const tab of tabs) {
    if (!tab?.id || isDedicatedWorkerTab(tab)) continue;
    stale[String(tab.id)] = {
      at: now,
      version: String(version || ""),
      previousVersion: String(previousVersion || ""),
      url: String(tab.url || tab.pendingUrl || "").slice(0, 500),
      reason: "extension-update"
    };
    markRuntimeReloadBadge(tab.id, true);
  }
  await writeStaleRuntimeTabs(stale);
  scheduleRuntimeRecovery();
  return stale;
}

async function readStaleRuntimeAutoReloads() {
  const stored = await storageSessionGet([STALE_RUNTIME_AUTO_RELOAD_SESSION_KEY]);
  const value = stored?.[STALE_RUNTIME_AUTO_RELOAD_SESSION_KEY];
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

async function writeStaleRuntimeAutoReloads(value = {}) {
  const clean = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  await storageSessionSet({ [STALE_RUNTIME_AUTO_RELOAD_SESSION_KEY]: clean });
  return clean;
}

const DSQ_RUNTIME_RECOVERY_ALARM = "dsq-runtime-recovery";
const DSQ_RUNTIME_RECOVERY_GRACE = 15000;
const dsqRuntimeRecoveryInFlight = new Set();
function scheduleRuntimeRecovery(delay = DSQ_RUNTIME_RECOVERY_GRACE) {
  try { chrome.alarms.create(DSQ_RUNTIME_RECOVERY_ALARM, {when: Date.now() + Math.max(1000, delay)}); } catch {}
}
async function maybeAutoReloadStaleActiveTab(tab, reason = "activation") {
  const id = Number(tab?.id || 0), key = String(id);
  if (!id || !tab.active || tab.discarded || isDedicatedWorkerTab(tab) || dsqRuntimeRecoveryInFlight.has(id)) return false;
  dsqRuntimeRecoveryInFlight.add(id);
  try {
    const stale = await readStaleRuntimeTabs(), row = stale[key];
    if (!row || row.reloadAttemptedAt || Number(row.reloadAttempts || 0) >= 3) return false;
    const age = Date.now() - Number(row.firstSeenAt || row.at || Date.now());
    if (age < DSQ_RUNTIME_RECOVERY_GRACE) { scheduleRuntimeRecovery(DSQ_RUNTIME_RECOVERY_GRACE - age); return false; }
    if ((await getAutoAfkSettings()).enabled === false) return false;
    const current = await tabsGet(id);
    if (!current?.active || current.discarded || current.status !== "complete" || current.pendingUrl || current.audible || !isSpicyChatUrl(current.url) || current.url !== tab.url || isDedicatedWorkerTab(current)) { scheduleRuntimeRecovery(30000); return false; }
    const expected = String(chrome.runtime.getManifest?.().version || "");
    const ping = await sendTabMessage(id, {type:"DS_TAB_DIAGNOSTIC_PING"}, 2500, true);
    if (currentRuntimePing(ping.response, expected)) { await clearStaleRuntimeTab(id); return false; }
    // A slow or ambiguous response is not proof that the runtime is gone.
    if (ping.outcome !== "no-receiver" && !ping.response?.ok) { scheduleRuntimeRecovery(30000); return false; }
    const permission = await dsqCheckAutomaticTabOperation(id, {allowActive:true, expectedTab:current, activityChecked:ping.outcome === "no-receiver" && row.reason === "extension-update"});
    if (!permission.ok) { scheduleRuntimeRecovery(60000); return false; }
    const latest = await tabsGet(id);
    if (!latest?.active || latest.url !== current.url || latest.status !== "complete" || latest.pendingUrl || latest.discarded) { scheduleRuntimeRecovery(30000); return false; }
    const records = await readStaleRuntimeTabs();
    if (!records[key] || records[key].reloadAttemptedAt) return false;
    const attemptedAt = Date.now();
    const attempts = Number(records[key].reloadAttempts || 0) + 1;
    records[key] = {...records[key], reloadAttemptedAt:attemptedAt, reloadAttempts:attempts};
    await writeStaleRuntimeTabs(records);
    const result = await tabsReload(id);
    qolBackgroundTrace("runtime-recovery", "extension-update", {action:"reload", confirmed:!!result.ok, attempts});
    if (!result.ok && attempts < 3) {
      const retry = await readStaleRuntimeTabs();
      if (retry[key]?.reloadAttemptedAt === attemptedAt) {
        delete retry[key].reloadAttemptedAt;
        await writeStaleRuntimeTabs(retry);
        scheduleRuntimeRecovery(30000 * attempts);
      }
    }
    return !!result.ok;
  } finally { dsqRuntimeRecoveryInFlight.delete(id); }
}
async function autoReloadFocusedStaleTab() {
  const tabs = await tabsQuery({active:true,lastFocusedWindow:true});
  const tab = tabs[0];
  if (tab?.id && isSpicyChatUrl(tab.url)) return maybeAutoReloadStaleActiveTab(tab, "focused");
  return false;
}
const DSQ_RUNTIME_PROTOCOL = '0.3.7-runtime-2';
function currentRuntimePing(response, expected) {
  return !!(response?.ok && String(response.version || '') === expected && response.protocol === DSQ_RUNTIME_PROTOCOL);
}

async function clearStaleRuntimeTab(tabId) {
  const id = Number(tabId || 0);
  if (!id) return false;
  const stale = await readStaleRuntimeTabs();
  const key = String(id);
  if (Object.prototype.hasOwnProperty.call(stale, key)) {
    delete stale[key];
    await writeStaleRuntimeTabs(stale);
  }
  markRuntimeReloadBadge(id, false);
  return true;
}

async function verifyOneSpicyTabRuntime(tabId) {
  const id = Number(tabId || 0);
  if (!id) return false;
  const tab = await tabsGet(id);
  if (!tab || tab.discarded || !isSpicyChatUrl(tab.url || tab.pendingUrl) || isDedicatedWorkerTab(tab)) {
    await clearStaleRuntimeTab(id);
    return true;
  }
  const expected = String(chrome.runtime.getManifest?.().version || "");
  const response = await tabsSendMessageWithTimeout(id, { type: "DS_TAB_DIAGNOSTIC_PING" }, 1800);
  const fresh = currentRuntimePing(response, expected);
  if (fresh) {
    await clearStaleRuntimeTab(id);
    return true;
  }
  const staleReason = response?.__dsTimeout
    ? "runtime-ping-timeout"
    : (response?.ok ? "runtime-version-mismatch" : "runtime-not-responding");
  const stale = await readStaleRuntimeTabs();
  stale[String(id)] = {
    ...stale[String(id)],
    at: Date.now(),
    firstSeenAt: stale[String(id)]?.firstSeenAt || stale[String(id)]?.at || Date.now(),
    version: expected,
    url: String(tab.url || tab.pendingUrl || "").slice(0, 500),
    reason: stale[String(id)]?.reason === "extension-update" ? "extension-update" : staleReason
  };
  await writeStaleRuntimeTabs(stale);
  markRuntimeReloadBadge(id, true);

  return false;
}

async function verifyOpenSpicyTabRuntimes() {
  const tabs = await tabsQuery({ url: ["https://spicychat.ai/*", "https://www.spicychat.ai/*"] });
  for (const tab of tabs) {
    if (!tab?.id || tab.discarded || isDedicatedWorkerTab(tab)) continue;
    await verifyOneSpicyTabRuntime(tab.id);
  }
}

async function rememberReleaseNotice(details = {}) {
  const version = chrome.runtime.getManifest?.().version || "";
  const reason = String(details.reason || "");
  const previousVersion = String(details.previousVersion || "");
  if (!version || !["install", "update"].includes(reason)) return;

  const existing = await storageGet([LAST_SEEN_VERSION_KEY, INSTALLED_VERSION_KEY]);
  if (reason === "update" && existing[INSTALLED_VERSION_KEY] === version) return;

  const payload = {
    [INSTALLED_VERSION_KEY]: version,
    [RELEASE_NOTICE_KEY]: {
      reason,
      version,
      previousVersion,
      at: Date.now()
    }
  };

  // Fresh installs do not need every historical setting marked as new.
  // On the first update after this system is introduced, start badges from
  // the version the user actually came from.
  if (!existing[LAST_SEEN_VERSION_KEY]) {
    payload[LAST_SEEN_VERSION_KEY] = reason === "update" && previousVersion
      ? previousVersion
      : version;
  }

  await storageSet(payload);
}

async function rememberOptionsSourceTab(tabId) {
  if (!tabId) return false;
  const tab = await tabsGet(tabId);
  if (!tab || !isSpicyChatUrl(tab.url)) return false;
  await storageSet({ [OPTIONS_SOURCE_TAB_KEY]: tabId });
  return true;
}

async function getOptionsSourceTab() {
  const stored = await storageGet([OPTIONS_SOURCE_TAB_KEY]);
  const storedId = Number(stored[OPTIONS_SOURCE_TAB_KEY]);

  if (Number.isFinite(storedId)) {
    const tab = await tabsGet(storedId);
    if (tab && isSpicyChatUrl(tab.url)) return tab;
  }

  const tabs = await querySpicyChatTabsRobust();

  const candidates = tabs
    .filter(tab => tab?.id)
    .sort((a, b) => {
      if (!!a.active !== !!b.active) return a.active ? -1 : 1;
      return Number(b.lastAccessed || 0) - Number(a.lastAccessed || 0);
    });

  const tab = candidates[0] || null;
  if (tab?.id) await storageSet({ [OPTIONS_SOURCE_TAB_KEY]: tab.id });
  return tab;
}

function sendTabMessage(tabId, message, timeoutMs = 900, captureOutcome = false) {
  return new Promise(resolve => {
    let settled = false;
    const finish = (value, outcome) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(captureOutcome ? { response: value || null, outcome } : value || null);
    };
    const timer = setTimeout(() => finish(null, "timeout"), Math.max(250, Number(timeoutMs || 900)));
    try {
      chrome.tabs.sendMessage(tabId, message, response => {
        try {
          const error=chrome.runtime.lastError;
          if(error){
            const noReceiver=/receiving end does not exist|no matching message handler|no receiver/i.test(String(error.message||""));
            return finish(null,noReceiver?"no-receiver":"messaging-error");
          }
        } catch { return finish(null,"messaging-error"); }
        finish(response || null,response?.ok?"answered":response?"rejected":"empty-response");
      });
    } catch {
      finish(null,"messaging-error");
    }
  });
}

async function getReachableDiagnosticContext() {
  const stored = await storageGet([OPTIONS_SOURCE_TAB_KEY, HELPER_LIFECYCLE_DIAG_KEY, STALE_RUNTIME_TABS_KEY]);
  const storedId = Number(stored[OPTIONS_SOURCE_TAB_KEY]);
  const helperLifecycleDiagnostics = stored[HELPER_LIFECYCLE_DIAG_KEY] || null;
  const staleTabs = stored[STALE_RUNTIME_TABS_KEY] || {};
  const tabs = await querySpicyChatTabsRobust();
  const allCandidates = tabs.filter(tab => tab?.id && !isDedicatedWorkerTab(tab));
  const loaded = allCandidates.filter(tab => !tab.discarded);
  const candidates = (loaded.length ? loaded : allCandidates).sort((a, b) => {
    if (!!a.active !== !!b.active) return a.active ? -1 : 1;
    if (Number(a.id) === storedId && Number(b.id) !== storedId) return -1;
    if (Number(b.id) === storedId && Number(a.id) !== storedId) return 1;
    return Number(b.lastAccessed || 0) - Number(a.lastAccessed || 0);
  });
  const expectedVersion = String(chrome.runtime?.getManifest?.().version || "");
  const androidWebView = /Android/i.test(String(navigator.userAgent || ""));
  // An update can leave dozens of OLD page content-script contexts. Pinging is
  // read-only and cheap, but only a confirmed current-version handler may be
  // asked for expensive page statistics. A stale badge is not a runtime test.
  const pinged = await Promise.all(candidates.map(async tab => {
    const result=await sendTabMessage(tab.id,{type:"DS_TAB_DIAGNOSTIC_PING"},androidWebView?900:650,true);
    return {tab,ping:result.response,pingOutcome:result.outcome};
  }));
  const responsive = pinged.filter(row => row.ping?.ok);
  const current = responsive.filter(row => currentRuntimePing(row.ping, expectedVersion));
  for (const row of current) if (staleTabs[String(row.tab.id)]) { await clearStaleRuntimeTab(row.tab.id); delete staleTabs[String(row.tab.id)]; }
  const mismatched = responsive.filter(row => !currentRuntimePing(row.ping, expectedVersion));
  // The second lightweight handler belongs to main-diagnostics.js, not the
  // small tab ping listener. Verify it BEFORE launching a full DOM snapshot.
  // At most two current-version tabs are examined. Do not probe old/unresponsive
  // tabs with a full snapshot, and never reload anything from diagnostics.
  const lightCandidates = current.slice(0, 2);
  const lights = await Promise.all(lightCandidates.map(async row => ({
    ...row,
    light: await sendTabMessage(row.tab.id, { type: "DS_GET_PAGE_DIAGNOSTICS_LIGHT" }, androidWebView ? 1600 : 800)
  })));
  const ready = lights.filter(row => row.light?.ok && row.light?.runtimeReady && !row.light?.paused);
  // Only two on-demand snapshots at most. The old 1.1s desktop deadline was
  // routinely shorter than a large chat's snapshot preparation. The Settings
  // support-report deadline separately allows this bounded foreground request.
  const selected = ready.slice(0, 2);
  const snapshots = [];
  for (const [index, row] of selected.entries()) {
    const pageDiagnostics = await sendTabMessage(row.tab.id, { type: "DS_GET_PAGE_DIAGNOSTICS" },
      androidWebView ? (index ? 2600 : 3500) : (index ? 2200 : 2800));
    snapshots.push({ tab: row.tab, pageDiagnostics });
    if (pageDiagnostics?.ok) break;
  }
  const probe = {
    tabsFound: allCandidates.length,
    tabsDiscarded: allCandidates.filter(tab => tab.discarded).length,
    tabsLoading: allCandidates.filter(tab => !tab.discarded && tab.status !== 'complete').length,
    tabsPinged: pinged.length,
    pingsAnswered: responsive.length,
    tabsNoPingReply: pinged.length - responsive.length,
    pingNoReceiver: pinged.filter(row=>row.pingOutcome==='no-receiver').length,
    staleNoReceiver: pinged.filter(row=>row.pingOutcome==='no-receiver'&&!!staleTabs[String(row.tab.id)]).length,
    unmarkedNoReceiver: pinged.filter(row=>row.pingOutcome==='no-receiver'&&!staleTabs[String(row.tab.id)]).length,
    pingTimeouts: pinged.filter(row=>row.pingOutcome==='timeout').length,
    pingMessagingErrors: pinged.filter(row=>row.pingOutcome==='messaging-error').length,
    pingEmptyReplies: pinged.filter(row=>row.pingOutcome==='empty-response').length,
    pingRejectedReplies: pinged.filter(row=>row.pingOutcome==='rejected').length,
    excludedDedicatedWorkerTabs: tabs.filter(tab=>tab?.id&&isDedicatedWorkerTab(tab)).length,
    currentVersionPings: current.length,
    mismatchedVersionPings: mismatched.length,
    lightProbesAttempted: lights.length,
    lightProbesAnswered: lights.filter(row => row.light?.ok).length,
    readyCurrentVersionTabs: ready.length,
    snapshotsAttempted: snapshots.length,
    snapshotsAnswered: snapshots.filter(row => row.pageDiagnostics?.ok).length,
    snapshotHandlerErrors: snapshots.filter(row => row.pageDiagnostics && row.pageDiagnostics.ok === false).length,
    tabsFlaggedStale: candidates.filter(tab => !!staleTabs[String(tab.id)]).length,
    sampledPausedTabs: lights.filter(row => row.light?.ok && row.light.paused).length,
    sampledStateReplies: lights.filter(row => row.light?.ok).length,
    lightRuntimeAnswered: lights.some(row => row.light?.ok),
    lightRuntimeReady: ready.length > 0,
    // Status only; no page text, account data or full diagnostic payload.
    lightStartupStage: String(lights.find(row => row.light?.ok)?.light?.startup?.stage || "unknown").slice(0, 32),
    lightStartupFailedPhase: String(lights.find(row => row.light?.ok)?.light?.startup?.failedPhase || "").replace(/[^a-z-]/g, "").slice(0, 32),
    lightStartupErrorType: String(lights.find(row => row.light?.ok)?.light?.startup?.errorType || "").replace(/[^A-Za-z0-9]/g, "").slice(0, 64),
    lightStartupFailedStep: String(lights.find(row => row.light?.ok)?.light?.startup?.failedStep || "").replace(/[^a-z-]/g, "").slice(0, 48),
    lightStartupWarnings: (Array.isArray(lights.find(row => row.light?.ok)?.light?.startup?.warnings) ? lights.find(row => row.light?.ok).light.startup.warnings : []).slice(0, 16).map(row => ({step: String(row?.step || "").replace(/[^a-z-]/g, "").slice(0, 48), errorType: String(row?.errorType || "").replace(/[^A-Za-z0-9]/g, "").slice(0, 64)})),
    probeScope: "read-only; two current-version snapshots maximum"
  };
  const winner = snapshots.find(row => row.pageDiagnostics?.ok);
  if (winner) {
    await storageSet({ [OPTIONS_SOURCE_TAB_KEY]: winner.tab.id });
    return { ok: true, runtimeAvailable: true, url: winner.tab.url || "", title: winner.tab.title || "",
      pageDiagnostics: winner.pageDiagnostics, helperLifecycleDiagnostics, tabId: winner.tab.id, probe };
  }
  const fallback = ready[0]?.tab || current[0]?.tab || candidates[0] || allCandidates[0] || null;
  const runtimeStatus = !fallback ? "no-spicychat-tab"
    : probe.snapshotHandlerErrors ? "runtime-full-snapshot-error"
    : probe.lightRuntimeReady ? "runtime-lightweight-ok-full-snapshot-timeout"
    : probe.lightRuntimeAnswered && probe.sampledPausedTabs ? "runtime-paused"
    : probe.lightRuntimeAnswered && ["core-loaded", "waiting-for-modules", "main-registered", "loading-state", "state-loaded"].includes(probe.lightStartupStage) ? "runtime-initializing"
    : probe.lightRuntimeAnswered && ["error", "missing-modules"].includes(probe.lightStartupStage) ? "runtime-startup-incomplete"
    : probe.lightRuntimeAnswered ? "runtime-lightweight-ok-not-ready"
    : current.length ? "current-runtime-ping-ok-lightweight-unavailable"
    : mismatched.length ? "runtime-version-mismatch"
    : probe.tabsFlaggedStale ? "runtime-marked-stale-after-update"
    : "page-found-runtime-unreachable";
  const runtimeError = !fallback ? "No open SpicyChat tab was found."
    : probe.snapshotHandlerErrors ? "A current-version diagnostic handler returned an error; the full snapshot was not available."
    : probe.lightRuntimeReady ? "A verified current-version runtime answered lightweight diagnostics, but its full snapshot did not finish. Live page counters are unavailable."
    : probe.lightRuntimeAnswered && probe.sampledPausedTabs ? "The lightweight handler answered: QoL is paused for this tab."
    : probe.lightRuntimeAnswered && ["core-loaded", "waiting-for-modules", "main-registered", "loading-state", "state-loaded"].includes(probe.lightStartupStage) ? "The lightweight handler answered while QoL is initializing. Try again when startup completes."
    : probe.lightRuntimeAnswered && ["error", "missing-modules"].includes(probe.lightStartupStage) ? "The lightweight handler answered, but QoL startup did not complete. Inspect the startup stage and missing modules."
    : probe.lightRuntimeAnswered ? "The current-version lightweight handler responded but reported an unready runtime."
    : current.length ? "A current-version tab answered the basic ping, but its main diagnostic handler did not respond."
    : mismatched.length ? "Responding tabs reported a different extension version. Refresh an affected tab manually to attach the current content scripts."
    : probe.tabsFlaggedStale ? "Tabs are marked as stale after an extension update. This is not proof of a broken runtime; refresh an affected tab to attach current content scripts."
    : "SpicyChat tabs were found, but no current-version runtime replied. This alone does not show that QoL is disabled.";
  return {
    ok: !!fallback, runtimeAvailable: false, runtimeStatus, runtimeError,
    url: fallback?.url || "", title: fallback?.title || "", pageDiagnostics: null,
    helperLifecycleDiagnostics, tabId: fallback?.id || 0, probe
  };
}

async function relayQuickPanelStateToOptions(message) {
  const tab = await getOptionsSourceTab();
  if (!tab?.id) return { ok: false };

  return new Promise(resolve => {
    chrome.tabs.sendMessage(tab.id, message, response => {
      if (chrome.runtime.lastError || !response?.ok) {
        resolve({ ok: false });
        return;
      }

      resolve({
        ...response,
        ok: true,
        tabId: tab.id,
        tabLabel: tab.title || "the current SpicyChat tab"
      });
    });
  });
}

function storageLocalGet(keys) {
  return new Promise(resolve => {
    try {
      chrome.storage.local.get(keys, result => resolve(result || {}));
    } catch {
      resolve({});
    }
  });
}

async function reopenTabSessionItems(items, mode = "current") {
  const cleaned = (Array.isArray(items) ? items : []).map(item => ({
    url: String(item?.url || "").trim(),
    windowId: Number(item?.windowId) || 0,
    index: Number(item?.index) || 0
  })).filter(item => /^https:\/\/(?:www\.)?spicychat\.ai\//i.test(item.url));
  if (!cleaned.length) return { opened: 0, failed: 0, windows: 0, skippedExisting: 0, openedUrls: [], skippedExistingUrls: [], failedUrls: [], errors: [] };

  const normalize = url => {
    try {
      const parsed = new URL(String(url || ""));
      parsed.hostname = "spicychat.ai";
      parsed.hash = "";
      const pathname = parsed.pathname.replace(/\/+$/, "") || "/";
      return `${parsed.protocol}//${parsed.hostname}${pathname}${parsed.search}`;
    } catch { return String(url || "").replace(/#.*$/, ""); }
  };

  const existingTabs = await tabsQuery({ url: ["https://spicychat.ai/*", "https://www.spicychat.ai/*"] });
  const existingUrls = new Set(existingTabs.map(tab => normalize(tab.url || tab.pendingUrl || "")).filter(Boolean));
  const skippedExistingItems = cleaned.filter(item => existingUrls.has(normalize(item.url)));
  const pending = cleaned.filter(item => !existingUrls.has(normalize(item.url)));
  const skippedExisting = skippedExistingItems.length;
  if (!pending.length) return { opened: 0, failed: 0, windows: 0, skippedExisting, openedUrls: [], skippedExistingUrls: skippedExistingItems.map(item => item.url), failedUrls: [], errors: [] };

  const errors = [];
  const openedUrls = [];
  const failedUrls = [];
  let opened = 0;
  let windows = 0;
  const createIntoWindow = async (windowId, list) => {
    for (const item of list) {
      const createProperties = { url: item.url, active: false };
      if (Number.isFinite(Number(windowId)) && Number(windowId) > 0) createProperties.windowId = Number(windowId);
      const result = await tabsCreate(createProperties);
      if (result.ok) {
        opened += 1;
        openedUrls.push(item.url);
      } else {
        failedUrls.push(item.url);
        errors.push(result.error || `Could not reopen ${item.url}`);
      }
      await new Promise(resolve => setTimeout(resolve, 650));
    }
  };

  if (mode === "new-window") {
    const first = pending[0];
    const created = await windowsCreate({ url: first.url, focused: true });
    if (!created.ok) return { opened: 0, failed: pending.length, windows: 0, skippedExisting, openedUrls: [], skippedExistingUrls: skippedExistingItems.map(item => item.url), failedUrls: pending.map(item => item.url), errors: [created.error || "Could not create a new window"] };
    opened = 1;
    openedUrls.push(first.url);
    windows = 1;
    await createIntoWindow(created.window?.id, pending.slice(1));
  } else if (mode === "saved-windows") {
    const groups = new Map();
    for (const item of pending) {
      const key = item.windowId || -1;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    }
    for (const list of groups.values()) {
      list.sort((a, b) => a.index - b.index);
      const first = list[0];
      const created = await windowsCreate({ url: first.url, focused: windows === 0 });
      if (!created.ok) {
        for (const item of list) failedUrls.push(item.url);
        errors.push(created.error || "Could not create a restored window");
        continue;
      }
      opened += 1;
      openedUrls.push(first.url);
      windows += 1;
      await createIntoWindow(created.window?.id, list.slice(1));
    }
  } else {
    await createIntoWindow(undefined, pending);
  }

  return { opened, failed: failedUrls.length, windows, skippedExisting, openedUrls, skippedExistingUrls: skippedExistingItems.map(item => item.url), failedUrls, errors: errors.slice(0, 20) };
}

function tabSessionExactUrlKey(url) {
  try {
    const parsed = new URL(String(url || ""));
    if (!/(^|\.)spicychat\.ai$/i.test(parsed.hostname)) return "";
    parsed.hostname = "spicychat.ai";
    parsed.hash = "";
    const pathname = parsed.pathname.replace(/\/+$/, "") || "/";
    return `${parsed.protocol}//${parsed.hostname}${pathname}${parsed.search}`;
  } catch {
    return "";
  }
}

async function matchOpenTabSessionItems(items, protectPinned = true) {
  const requested = (Array.isArray(items) ? items : [])
    .map(item => ({ ...item, key: tabSessionExactUrlKey(item?.url) }))
    .filter(item => item.key);
  const wanted = new Set(requested.map(item => item.key));
  const openTabs = await tabsQuery({ url: ["https://spicychat.ai/*", "https://www.spicychat.ai/*"] });
  const matches = [];
  let pinnedSkipped = 0;
  let protectedSkipped = 0;
  const protectedIds = await dsqReadProtectedConversations();
  const matchedKeys = new Set();
  for (const tab of openTabs) {
    if (!tab?.id) continue;
    const url = String(tab.url || tab.pendingUrl || "");
    const key = tabSessionExactUrlKey(url);
    if (!key || !wanted.has(key)) continue;
    matchedKeys.add(key);
    if (dsqProtectedConversationMatches(tab, protectedIds)) { protectedSkipped += 1; continue; }
    if (protectPinned && tab.pinned) {
      pinnedSkipped += 1;
      continue;
    }
    matches.push({
      tabId: tab.id,
      url,
      title: String(tab.title || ""),
      windowId: Number(tab.windowId) || 0,
      index: Number(tab.index) || 0,
      active: !!tab.active,
      pinned: !!tab.pinned,
      discarded: !!tab.discarded,
      lastAccessed: Number(tab.lastAccessed) || 0
    });
  }
  const missing = requested.filter(item => !matchedKeys.has(item.key)).length;
  return { matches, pinnedSkipped, protectedSkipped, missing };
}

async function closeMatchedTabSessionItems(matches, protectPinned = true) {
  const diag = dsqCleanupDiagnostics('tab-cleanup');
  let outcome='failed';
  try {
  const expected = new Map((Array.isArray(matches) ? matches : []).filter(x => Number.isInteger(x?.tabId) && typeof x.url === "string" && Number.isInteger(x.windowId)).map(x => [x.tabId, x]));
  const ids = [...expected.keys()];
  let closed = 0;
  let protectedSkipped = 0;
  let pinnedSkipped = 0;
  let failed = 0;
  const errors = [];
  for (const tabId of ids) {
    diag.checked.add(tabId);
    const tab = await tabsGet(tabId);
    if (!tab || tab.url !== expected.get(tabId).url || tab.windowId !== expected.get(tabId).windowId || (tab.pendingUrl && tab.pendingUrl !== tab.url)) {
      failed += 1; diag.failed.add(tabId);
      continue;
    }
    if (protectPinned && tab.pinned) {
      pinnedSkipped += 1; diag.skip(tab,undefined);
      continue;
    }
    diag.eligible.add(tabId);
    const result = await tabsRemove(tabId, {expectedTab: expected.get(tabId), protectPinned});
    if(result.protectionReason==='preferences-unavailable')diag.observePreferences(null);
    else diag.observePreferences(new Set());
    if (result.ok) {closed += 1;diag.cleaned.add(tabId);diag.closed.add(tabId);}
    else if (result.protected) {protectedSkipped += 1;diag.skip(tab,undefined,result);}
    else {
      failed += 1;diag.failed.add(tabId);
      if (result.error) errors.push(result.error);
    }
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  outcome=failed?'partial':'completed';return { closed, pinnedSkipped, protectedSkipped, failed, errors: errors.slice(0, 20) };
  } finally {diag.finish(outcome);}
}
