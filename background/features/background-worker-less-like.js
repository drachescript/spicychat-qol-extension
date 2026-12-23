"use strict";

// Feature-owned background helpers: worker-less-like. Full QoL and Custom use the same source.

// A bulk run that hits a rejected or ambiguous rating request must not
// continue issuing POSTs through the same worker. The user can explicitly
// start a new run after checking auth; this map is intentionally ephemeral.
const quickLessLikePausedBulkRuns = new Map();

// React does not always respond to synthetic popstate navigation on chat pages.
// Once SPA navigation fails in a bulk run, use a normal tab navigation for the
// remaining bots rather than spending the same wait on each one.
const quickDislikeSpaFallbackBulkRuns = new Set();
const quickDislikeRequireReloadTabs = new Set();
// One duplicate-helper sweep per active run is enough during steady-state
// reuse. Recovery still forces a fresh sweep, and release always scans tabs.
const quickDislikeBulkDuplicateCheckedRuns = new Set();

// Individual Less Like/More Like actions can share an already initialized
// authenticated helper. Close it with a one-shot idle alarm rather than
// reloading SpicyChat on every action or keeping an interval alive.
const QUICK_LESS_LIKE_STANDALONE_GC = "ds-quick-less-like-standalone-idle";
const QUICK_LESS_LIKE_STANDALONE_IDLE_MS = 90 * 1000;
let quickLessLikeStandaloneLastUsedAt = 0;
let quickLessLikeStandaloneInFlight = 0;

function scheduleQuickLessLikeStandaloneIdleGc() {
  quickLessLikeStandaloneLastUsedAt = Date.now();
  try { chrome.alarms.create(QUICK_LESS_LIKE_STANDALONE_GC, { when: Date.now() + QUICK_LESS_LIKE_STANDALONE_IDLE_MS }); } catch {}
}

async function cleanupQuickLessLikeStandaloneIdle() {
  if (quickLessLikeStandaloneInFlight > 0) {
    scheduleQuickLessLikeStandaloneIdleGc();
    return;
  }
  if (quickLessLikeStandaloneLastUsedAt && Date.now() - quickLessLikeStandaloneLastUsedAt < QUICK_LESS_LIKE_STANDALONE_IDLE_MS - 1000) {
    try { chrome.alarms.create(QUICK_LESS_LIKE_STANDALONE_GC, { when: quickLessLikeStandaloneLastUsedAt + QUICK_LESS_LIKE_STANDALONE_IDLE_MS }); } catch {}
    return;
  }
  await releaseQuickLessLikeStandaloneWorker();
}
(globalThis.__DSQ_BACKGROUND_ALARM_HANDLERS__ ||= Object.create(null))[QUICK_LESS_LIKE_STANDALONE_GC] = {
  owner: "bot-blocking",
  run: () => { cleanupQuickLessLikeStandaloneIdle().catch(() => {}); }
};

function quickLessLikeWorkerUrlInfo(url) {
  try {
    const parsed = new URL(String(url || ""));
    if (!isSpicyChatUrl(parsed.href)) return null;
    const recommendationWorker = parsed.searchParams.get("dsQolRecommendationWorker") === "1";
    const legacyWorker = parsed.searchParams.get("dsQuickLessLike") === "1";
    if (!recommendationWorker && !legacyWorker) return null;
    return {
      jobId: String(parsed.searchParams.get("dsLessLikeJobId") || "").trim(),
      botId: String(parsed.searchParams.get("dsLessLikeBotId") || "").trim().toLowerCase(),
      botName: String(parsed.searchParams.get("dsLessLikeBotName") || "").trim(),
      bulkRunId: String(parsed.searchParams.get("dsLessLikeBulkRunId") || "").trim(),
      startedAt: Number(parsed.searchParams.get("dsLessLikeStartedAt") || 0) || 0,
      sessionId: String(parsed.searchParams.get("dsHelperSession") || "").trim(),
      persistent: recommendationWorker || parsed.searchParams.get("dsLessLikePersistent") === "1",
      recommendationWorker
    };
  } catch {
    return null;
  }
}

function isQuickLessLikeWorkerUrl(url) {
  return !!quickLessLikeWorkerUrlInfo(url);
}

function isSpicyChatHomeUrl(url) {
  try {
    const parsed = new URL(String(url || ""));
    if (!isSpicyChatUrl(parsed.href)) return false;
    const path = String(parsed.pathname || "/").replace(/\/+$/, "") || "/";
    return path === "/";
  } catch {
    return false;
  }
}

function isKnownQuickLessLikeRecommendationWorkerTab(tabId, url = "") {
  const id = Number(tabId || 0);
  if (!Number.isFinite(id) || !id || !isSpicyChatHomeUrl(url)) return false;
  const info = quickLessLikeWorkerUrlInfo(url);
  if (info?.recommendationWorker) return true;
  if (quickLessLikeWorkerTabIds.has(id)) return true;
  if (Number(quickLessLikePersistentWorkerTabId) === id) return true;
  for (const workerTabId of quickLessLikeBulkWorkerTabs.values()) {
    if (Number(workerTabId) === id) return true;
  }
  return false;
}

function stampQuickLessLikeWorkerUrl(url, { jobId = "", botId = "", botName = "", bulkRunId = "", startedAt = Date.now(), sessionId = "" } = {}) {
  const next = new URL(String(url));
  next.searchParams.set("dsQuickLessLike", "1");
  next.searchParams.set("dsLessLikePersistent", "1");
  const values = {
    dsLessLikeJobId: String(jobId || "").trim(),
    dsLessLikeBotId: String(botId || "").trim().toLowerCase(),
    dsLessLikeBotName: String(botName || "").trim(),
    dsLessLikeBulkRunId: String(bulkRunId || "").trim(),
    dsHelperSession: String(sessionId || "").trim()
  };
  for (const [key, value] of Object.entries(values)) {
    if (value) next.searchParams.set(key, value);
    else next.searchParams.delete(key);
  }
  next.searchParams.set("dsLessLikeStartedAt", String(Number(startedAt) || Date.now()));
  return next;
}

function stampQuickDislikeWorkerUrl(url, { jobId = "", botId = "", bulkRunId = "", startedAt = Date.now(), sessionId = "" } = {}) {
  const next = new URL(String(url));
  next.searchParams.set("dsQuickDislike", "1");
  next.searchParams.set("dsQuickPersistent", "1");
  const values = {
    dsQuickJobId: String(jobId || "").trim(),
    dsQuickBotId: String(botId || "").trim().toLowerCase(),
    dsQuickBulkRunId: String(bulkRunId || "").trim(),
    dsHelperSession: String(sessionId || "").trim()
  };
  for (const [key, value] of Object.entries(values)) {
    if (value) next.searchParams.set(key, value);
    else next.searchParams.delete(key);
  }
  next.searchParams.set("dsQuickStartedAt", String(Number(startedAt) || Date.now()));
  return next;
}

function isPersonaRefreshWorkerUrl(url) {
  try {
    const parsed = new URL(String(url || ""));
    return isSpicyChatUrl(parsed.href) && parsed.searchParams.get("dsPersonaRefresh") === "1";
  } catch {
    return false;
  }
}

function isListingRefillWorkerUrl(url) {
  try {
    const parsed = new URL(String(url || ""));
    return isSpicyChatUrl(parsed.href) && parsed.searchParams.get("dsListingRefill") === "1";
  } catch {
    return false;
  }
}

function listingRefillWorkerUrlInfo(url) {
  try {
    const parsed = new URL(String(url || ""));
    if (!isSpicyChatUrl(parsed.href) || parsed.searchParams.get("dsListingRefill") !== "1") return null;
    return {
      runId: String(parsed.searchParams.get("dsRefillRunId") || "").trim(),
      startedAt: Number(parsed.searchParams.get("dsRefillStartedAt") || 0) || 0,
      sessionId: String(parsed.searchParams.get("dsHelperSession") || "").trim()
    };
  } catch { return null; }
}

function stampListingRefillWorkerUrl(url, runId = "", startedAt = Date.now(), sessionId = "") {
  const next = new URL(String(url));
  next.searchParams.set("dsListingRefill", "1");
  const id = String(runId || "").trim();
  if (id) next.searchParams.set("dsRefillRunId", id);
  else next.searchParams.delete("dsRefillRunId");
  const session = String(sessionId || "").trim();
  if (session) next.searchParams.set("dsHelperSession", session);
  else next.searchParams.delete("dsHelperSession");
  next.searchParams.set("dsRefillStartedAt", String(Number(startedAt) || Date.now()));
  return next;
}

async function cleanupStaleListingRefillWorkers({ preserveRunId = "", closeLegacy = true } = {}) {
  const keep = String(preserveRunId || "").trim();
  const now = Date.now();
  let closed = 0;
  const tabs = await tabsQuery({});
  for (const tab of tabs) {
    const info = listingRefillWorkerUrlInfo(tab?.url || tab?.pendingUrl || "");
    if (!info || !tab?.id) continue;
    const legacyOrOrphan = !info.runId || !info.startedAt;
    const stale = info.startedAt > 0 && now - info.startedAt >= LISTING_REFILL_WORKER_MAX_AGE_MS;
    if (keep && info.runId === keep && !stale) continue;
    if (!(stale || (closeLegacy && legacyOrOrphan))) continue;
    await tabsRemove(Number(tab.id));
    listingRefillWorkerTabIds.delete(Number(tab.id));
    for (const [runId, workerTabId] of listingRefillPageWorkerTabs.entries()) {
      if (Number(workerTabId) === Number(tab.id)) listingRefillPageWorkerTabs.delete(runId);
    }
    closed += 1;
  }
  return closed;
}

async function findListingRefillWorkersForRun(runId) {
  const id = String(runId || "").trim();
  if (!id) return [];
  const tabs = await tabsQuery({});
  return tabs.filter(tab => listingRefillWorkerUrlInfo(tab?.url || tab?.pendingUrl || "")?.runId === id);
}

async function findListingRefillWorkerForRun(runId) {
  const tabs = await findListingRefillWorkersForRun(runId);
  if (!tabs.length) return null;
  tabs.sort((a, b) => Number(b.lastAccessed || 0) - Number(a.lastAccessed || 0));
  return tabs[0] || null;
}

async function closeDuplicateListingRefillWorkers(runId, keepTabId) {
  const tabs = await findListingRefillWorkersForRun(runId);
  let closed = 0;
  for (const tab of tabs) {
    if (!tab?.id || Number(tab.id) === Number(keepTabId)) continue;
    await tabsRemove(Number(tab.id));
    listingRefillWorkerTabIds.delete(Number(tab.id));
    closed += 1;
  }
  return closed;
}

function markQuickDislikeBulkRunCanceled(runId) {
  const id = String(runId || "").trim();
  if (!id) return false;
  const now = Date.now();
  canceledQuickDislikeBulkRuns.set(id, now);
  for (const [key, at] of canceledQuickDislikeBulkRuns.entries()) {
    if (now - Number(at || 0) > 30 * 60 * 1000) canceledQuickDislikeBulkRuns.delete(key);
  }
  return true;
}

function isQuickDislikeBulkRunCanceled(runId) {
  const id = String(runId || "").trim();
  if (!id) return false;
  const at = Number(canceledQuickDislikeBulkRuns.get(id) || 0);
  if (!at) return false;
  if (Date.now() - at > 30 * 60 * 1000) {
    canceledQuickDislikeBulkRuns.delete(id);
    return false;
  }
  return true;
}

async function releaseQuickDislikeBulkWorker(runId) {
  const id = String(runId || "").trim();
  if (!id) return false;
  const tabIds = new Set();
  const mapped = Number(quickDislikeBulkWorkerTabs.get(id));
  if (Number.isFinite(mapped)) tabIds.add(mapped);
  quickDislikeBulkWorkerTabs.delete(id);
  quickDislikeSpaFallbackBulkRuns.delete(id);
  quickDislikeBulkDuplicateCheckedRuns.delete(id);
  for (const tab of await tabsQuery({})) {
    const info = quickDislikeWorkerUrlInfo(tab?.url || tab?.pendingUrl || "");
    if (info?.bulkRunId === id && tab?.id) tabIds.add(Number(tab.id));
  }
  let released = false;
  for (const tabId of tabIds) {
    // Keep a shared tab only if another live bulk run still owns it.
    // A completed run must not leave its last helper open indefinitely.
    const inOtherRun = [...quickDislikeBulkWorkerTabs.values()].some(value => Number(value) === tabId);
    if (inOtherRun) { released = true; continue; }
    const tab = await tabsGet(tabId);
    const owner=retainedQuickDislikeOwner(tab);
    if (owner?.bulkRunId===id&&await proveQuickDislikeOwner(tab,owner)) {
      await closeQuickDislikeTab(tabId, "quickDislikeBulkReleased", { runId: id });
      released = true;
    }
  }
  return released;
}

async function findQuickDislikeWorkersForBulkRun(runId) {
  const id = String(runId || "").trim();
  if (!id) return [];
  const tabs = await tabsQuery({});
  return tabs.filter(tab => quickDislikeWorkerUrlInfo(tab?.url || tab?.pendingUrl || "")?.bulkRunId === id);
}

const quickDislikePreparedOwners=new Map();
function retainedQuickDislikeOwner(tab){
  if(!tab||tab.active===true)return null;
  const marked=quickDislikeWorkerUrlInfo(tab.url||tab.pendingUrl||"");
  if(marked)return marked;
  const owner=quickDislikePreparedOwners.get(Number(tab.id));
  if(!owner)return null;
  try{const url=new URL(tab.url);return isSpicyChatUrl(url.href)&&url.pathname.match(/^\/chat\/([^/]+)(?:\/|$)/i)?.[1]?.toLowerCase()===owner.botId?owner:null;}catch{return null;}
}
async function proveQuickDislikeOwner(tab,owner){
  if(!tab||tab.active===true||!owner)return false;
  if(quickDislikeWorkerUrlInfo(tab.url||tab.pendingUrl||""))return true;
  const proof=await tabsSendMessageWithTimeout(tab.id,{type:"DS_QUICK_DISLIKE_READY",botId:owner.botId,jobId:owner.jobId},1200);
  return proof?.ok===true&&proof.botId===owner.botId&&proof.jobId===owner.jobId&&!!proof.documentId;
}
async function findPersistentQuickDislikeWorker(sessionId = "", runId = "") {
  const owned = info => !!info?.persistent && !!sessionId && info.sessionId === sessionId && (!info.bulkRunId || info.bulkRunId === runId);
  const mapped = Number(quickDislikePersistentWorkerTabId);
  if (Number.isFinite(mapped)) {
    const tab = await tabsGet(mapped);
    const info = retainedQuickDislikeOwner(tab);
    if (tab && owned(info)&&await proveQuickDislikeOwner(tab,info)) return tab;
    quickDislikePersistentWorkerTabId = null;
  }

  const tabs = await quickDislikeWorkerTabs();
  const candidates = tabs.filter(tab => {
    const info = quickDislikeWorkerUrlInfo(tab.url || tab.pendingUrl || "");
    return tab.active!==true&&owned(info);
  });
  candidates.sort((a, b) => Number(b.lastAccessed || 0) - Number(a.lastAccessed || 0));
  const tab = candidates[0] || null;
  if (tab?.id) quickDislikePersistentWorkerTabId = Number(tab.id);
  return tab;
}

async function navigateQuickDislikeWorkerTab(tabId, targetUrl, botId, jobId) {
  // This is read-only preparation. If the SPA route cannot settle promptly,
  // let the caller fall back to a normal tab navigation. Never repeat RUN.
  const response = await tabsSendMessageWithTimeout(tabId, {
    type: "DS_QUICK_DISLIKE_NAVIGATE",
    targetUrl: targetUrl.href,
    botId,
    jobId
  }, 3600);
  return response?.ok === true;
}

async function closeDuplicateQuickDislikeWorkers(runId, keepTabId) {
  const tabs = await findQuickDislikeWorkersForBulkRun(runId);
  let closed = 0;
  for (const tab of tabs) {
    if (!tab?.id || Number(tab.id) === Number(keepTabId)) continue;
    await tabsRemove(Number(tab.id));
    quickDislikeWorkerTabIds.delete(Number(tab.id));
    closed += 1;
  }
  if (closed) await recordHelperLifecycle("quickDislikeDuplicateClosed", { bulkRunId: String(runId || ""), closed });
  return closed;
}

async function prepareQuickDislikeWorkerTab(url, bulkRunId = "", job = {}) {
  const runId = String(bulkRunId || "").trim();
  const runtimeSession = await getHelperRuntimeSession();
  const jobId = String(job?.jobId || "").trim();
  const botId = String(job?.botId || "").trim().toLowerCase();
  const startedAt = Number(job?.startedAt || 0) || Date.now();
  const stampedFor = source => stampQuickDislikeWorkerUrl(source, {
    jobId,
    botId,
    bulkRunId: runId,
    startedAt,
    sessionId: runtimeSession.id
  });

  let existing = null;
  let recovered = false;

  if (runId) {
    const mappedId = Number(quickDislikeBulkWorkerTabs.get(runId));
    if (Number.isFinite(mappedId) && mappedId > 0) {
      const candidate = await tabsGet(mappedId);
      const owner = retainedQuickDislikeOwner(candidate);
      if (owner?.bulkRunId === runId && owner.persistent && owner.sessionId === runtimeSession.id&&await proveQuickDislikeOwner(candidate,owner)) existing = candidate;
      else quickDislikeBulkWorkerTabs.delete(runId);
    }
    if (!existing) {
      const runTabs = (await findQuickDislikeWorkersForBulkRun(runId)).filter(tab => {
        const owner = quickDislikeWorkerUrlInfo(tab.url || tab.pendingUrl || "");
        return tab.active!==true&&owner?.persistent && owner.sessionId === runtimeSession.id;
      });
      runTabs.sort((a, b) => Number(b.lastAccessed || 0) - Number(a.lastAccessed || 0));
      existing = runTabs[0] || null;
      recovered = !!existing;
    }
  }

  if (!existing) existing = await findPersistentQuickDislikeWorker(runtimeSession.id, runId);

  if (existing?.id) {
    const existingId = Number(existing.id);
    const target = stampedFor(url);
    // Reuse the tab, not the old document. A synthetic popstate may expose
    // the target URL before React replaces the previous rating state, and
    // an eventual native navigation can destroy the RUN response channel.
    const reusedWithoutReload = false;
    const updated = await tabsUpdate(existingId, { url: target.href, active: false });
    if (updated?.protected) return {ok:false,tabId:null,reusable:true,error:updated.error||"Worker tab protected"};
    if (!updated?.ok) {
      quickDislikeWorkerTabIds.delete(existingId);
      quickDislikePreparedOwners.delete(existingId);
      if (Number(quickDislikePersistentWorkerTabId) === existingId) quickDislikePersistentWorkerTabId = null;
      if (runId) quickDislikeBulkWorkerTabs.delete(runId);
      existing = null;
    }

    if (existing) {
      quickDislikeRequireReloadTabs.delete(existingId);
      quickDislikeWorkerTabIds.add(existingId);
      quickDislikePreparedOwners.set(existingId,{botId,jobId,bulkRunId:runId,sessionId:runtimeSession.id,persistent:true});
      quickDislikePersistentWorkerTabId = existingId;
      if (runId) quickDislikeBulkWorkerTabs.set(runId, existingId);
      let duplicateClosed = 0;
      if (runId && (recovered || !quickDislikeBulkDuplicateCheckedRuns.has(runId))) {
        duplicateClosed = await closeDuplicateQuickDislikeWorkers(runId, existingId);
        quickDislikeBulkDuplicateCheckedRuns.add(runId);
      }
      if (recovered) await recordHelperLifecycle("quickDislikeHelperRecovered", { bulkRunId: runId, jobId, tabId: existingId });
      if (reusedWithoutReload) await recordHelperLifecycle("quickDislikeSpaReused", { bulkRunId: runId, jobId, botId, tabId: existingId });
      return {
        ok: true,
        tabId: existingId,
        reusable: true,
        reused: true,
        reusedWithoutReload,
        recovered,
        duplicateClosed
      };
    }
  }

  const created = await tabsCreate({ url: stampedFor(url).href, active: false });
  const tabId = Number(created?.tab?.id);
  if (!created.ok || !Number.isFinite(tabId)) {
    return { ok: false, tabId: null, reusable: true, error: created.error || "" };
  }
  quickDislikeWorkerTabIds.add(tabId);
  quickDislikePreparedOwners.set(tabId,{botId,jobId,bulkRunId:runId,sessionId:runtimeSession.id,persistent:true});
  quickDislikePersistentWorkerTabId = tabId;
  if (runId) quickDislikeBulkWorkerTabs.set(runId, tabId);
  return { ok: true, tabId, reusable: true, reused: false, reusedWithoutReload: false, recovered: false, duplicateClosed: 0 };
}

function markQuickLessLikeBulkRunCanceled(runId) {
  const id = String(runId || "").trim();
  if (!id) return false;
  const now = Date.now();
  canceledQuickLessLikeBulkRuns.set(id, now);
  for (const [key, at] of canceledQuickLessLikeBulkRuns.entries()) {
    if (now - Number(at || 0) > 30 * 60 * 1000) canceledQuickLessLikeBulkRuns.delete(key);
  }
  return true;
}

function isQuickLessLikeBulkRunCanceled(runId) {
  const id = String(runId || "").trim();
  if (!id) return false;
  const at = Number(canceledQuickLessLikeBulkRuns.get(id) || 0);
  if (!at) return false;
  if (Date.now() - at > 30 * 60 * 1000) {
    canceledQuickLessLikeBulkRuns.delete(id);
    return false;
  }
  return true;
}

async function quickLessLikeWorkerTabs() {
  const tabs = await tabsQuery({});
  return tabs.filter(tab => isQuickLessLikeWorkerUrl(tab?.url || tab?.pendingUrl || ""));
}

async function releaseQuickLessLikeBulkWorker(runId) {
  const id = String(runId || "").trim();
  if (!id) return false;
  try { await flushQuickLessLikeHistory(true, id); } catch {}
  if (quickLessLikeHistoryCacheRunId === id) {
    quickLessLikeHistoryCacheRunId = "";
    quickLessLikeHistoryCache = null;
    quickLessLikePendingCache = null;
    quickLessLikeHistoryLastFlushAt = 0;
  }
  quickLessLikeDirectBulkTabs.delete(id);
  quickLessLikeClosedBulkRuns.delete(id);
  quickLessLikePausedBulkRuns.delete(id);
  const tabIds = new Set();
  const mapped = Number(quickLessLikeBulkWorkerTabs.get(id));
  if (Number.isFinite(mapped)) tabIds.add(mapped);
  quickLessLikeBulkWorkerTabs.delete(id);
  for (const tab of await quickLessLikeWorkerTabs()) {
    const info = quickLessLikeWorkerUrlInfo(tab?.url || tab?.pendingUrl || "");
    if (info?.bulkRunId === id && tab?.id) tabIds.add(Number(tab.id));
  }
  let released = false;
  for (const tabId of tabIds) {
    quickLessLikeWorkerTabIds.delete(tabId);
    quickLessLikeReadyWorkerTabs.delete(tabId);
    await tabsRemove(tabId);
    if (Number(tabId) === Number(quickLessLikePersistentWorkerTabId)) {
      quickLessLikePersistentWorkerTabId = null;
      await storageSessionSet({ [QUICK_LESS_LIKE_WORKER_SESSION_TAB_KEY]: 0 });
    }
    released = true;
    await recordHelperLifecycle("quickLessLikeRecommendationWorkerReleased", { tabId, runId: id });
  }
  return released;
}

// Stop retaining a failed/uncertain bulk feedback worker. This never
// sends another rating, nor closes a normal user tab that lost its marker.
async function closeFailedQuickLessLikeBulkWorker(runId, tabId = 0, status = "") {
  const id = String(runId || "").trim();
  if (!id) return false;
  const workerId = Number(tabId || quickLessLikeBulkWorkerTabs.get(id) || 0);
  quickLessLikeBulkWorkerTabs.delete(id);
  if (!workerId) return false;
  const shared = [...quickLessLikeBulkWorkerTabs.values()].some(value => Number(value) === workerId);
  if (shared) return false;
  quickLessLikeReadyWorkerTabs.delete(workerId);
  const tab = await tabsGet(workerId);
  const url = tab?.url || tab?.pendingUrl || "";
  if (!tab || !isKnownQuickLessLikeRecommendationWorkerTab(workerId, url)) return false;
  const result = await tabsRemove(workerId);
  quickLessLikeWorkerTabIds.delete(workerId);
  if (Number(quickLessLikePersistentWorkerTabId) === workerId) {
    quickLessLikePersistentWorkerTabId = null;
    await storageSessionSet({ [QUICK_LESS_LIKE_WORKER_SESSION_TAB_KEY]: 0 });
  }
  if (result?.ok) await recordHelperLifecycle("quickLessLikeFailedWorkerClosed", { runId: id, tabId: workerId, status: String(status || "") });
  return !!result?.ok;
}

async function findPersistentQuickLessLikeWorker(sessionId = "") {
  let mapped = Number(quickLessLikePersistentWorkerTabId);
  if (!Number.isFinite(mapped) || !mapped) {
    const stored = await storageSessionGet([QUICK_LESS_LIKE_WORKER_SESSION_TAB_KEY]);
    mapped = Number(stored[QUICK_LESS_LIKE_WORKER_SESSION_TAB_KEY] || 0);
  }
  if (Number.isFinite(mapped) && mapped > 0) {
    const tab = await tabsGet(mapped);
    const url = tab?.url || tab?.pendingUrl || "";
    if (tab && isSpicyChatHomeUrl(url)) {
      // Home replaces the helper query with listing-filter query params after boot.
      // Keep using the known tab instead of mistaking that SPA rewrite for navigation.
      quickLessLikeWorkerTabIds.add(mapped);
      quickLessLikePersistentWorkerTabId = mapped;
      await storageSessionSet({ [QUICK_LESS_LIKE_WORKER_SESSION_TAB_KEY]: mapped });
      return tab;
    }
    quickLessLikePersistentWorkerTabId = null;
    await storageSessionSet({ [QUICK_LESS_LIKE_WORKER_SESSION_TAB_KEY]: 0 });
  }

  const tabs = await quickLessLikeWorkerTabs();
  const candidates = [];
  for (const tab of tabs) {
    const info = quickLessLikeWorkerUrlInfo(tab.url || tab.pendingUrl || "");
    if (!info?.persistent) continue;
    if (sessionId && info.sessionId && info.sessionId !== sessionId) {
      if (tab?.id) {
        quickLessLikeWorkerTabIds.delete(Number(tab.id));
        await tabsRemove(Number(tab.id));
      }
      continue;
    }
    candidates.push(tab);
  }
  candidates.sort((a, b) => Number(b.lastAccessed || 0) - Number(a.lastAccessed || 0));
  const tab = candidates[0] || null;
  if (tab?.id) {
    const tabId = Number(tab.id);
    quickLessLikeWorkerTabIds.add(tabId);
    quickLessLikePersistentWorkerTabId = tabId;
    await storageSessionSet({ [QUICK_LESS_LIKE_WORKER_SESSION_TAB_KEY]: tabId });
  }
  return tab;
}

async function navigateQuickLessLikeWorkerTab(tabId, targetUrl, botId, botName, jobId) {
  const response = await tabsSendMessage(tabId, {
    type: "DS_QUICK_LESS_LIKE_NAVIGATE",
    targetUrl: targetUrl.href,
    botId,
    botName,
    jobId
  });
  return response?.ok === true;
}

async function prepareQuickLessLikeWorkerTab(url, bulkRunId = "", job = {}) {
  const runId = String(bulkRunId || "").trim();
  const runtimeSession = await getHelperRuntimeSession();
  const jobId = String(job?.jobId || "").trim();
  const botId = String(job?.botId || "").trim().toLowerCase();
  const botName = String(job?.botName || "").trim();
  const startedAt = Number(job?.startedAt || 0) || Date.now();
  const stampedFor = source => stampQuickLessLikeWorkerUrl(source, {
    jobId, botId, botName, bulkRunId: runId, startedAt, sessionId: runtimeSession.id
  });

  let existing = null;
  if (runId) {
    const mappedId = Number(quickLessLikeBulkWorkerTabs.get(runId));
    if (Number.isFinite(mappedId)) existing = await tabsGet(mappedId);
  }
  if (!existing) existing = await findPersistentQuickLessLikeWorker(runtimeSession.id);

  if (existing?.id) {
    const existingId = Number(existing.id);
    const target = stampedFor(url);
    let reusedWithoutReload = false;
    try { reusedWithoutReload = await navigateQuickLessLikeWorkerTab(existingId, target, botId, botName, jobId); } catch {}
    if (!reusedWithoutReload) {
      const updated = await tabsUpdate(existingId, { url: target.href, active: false });
      if (!updated?.ok) {
        quickLessLikeWorkerTabIds.delete(existingId);
        if (Number(quickLessLikePersistentWorkerTabId) === existingId) quickLessLikePersistentWorkerTabId = null;
        if (runId) quickLessLikeBulkWorkerTabs.delete(runId);
        existing = null;
      }
    }
    if (existing) {
      quickLessLikeWorkerTabIds.add(existingId);
      quickLessLikePersistentWorkerTabId = existingId;
      if (runId) quickLessLikeBulkWorkerTabs.set(runId, existingId);
      return { ok: true, tabId: existingId, reusable: true, reused: true, reusedWithoutReload };
    }
  }

  const created = await tabsCreate({ url: stampedFor(url).href, active: false });
  const tabId = Number(created?.tab?.id);
  if (!created.ok || !Number.isFinite(tabId)) return { ok: false, tabId: null, reusable: true, error: created.error || "" };
  quickLessLikeWorkerTabIds.add(tabId);
  quickLessLikePersistentWorkerTabId = tabId;
  if (runId) quickLessLikeBulkWorkerTabs.set(runId, tabId);
  return { ok: true, tabId, reusable: true, reused: false, reusedWithoutReload: false };
}

function quickLessLikeSearchUrl(botName, botId) {
  const url = new URL("https://spicychat.ai/");
  const key = "public_characters_alias/sort/_text_match(buckets: 3):desc,num_messages_24h:desc[query]";
  url.searchParams.set(key, String(botName || botId || "").trim());
  return url;
}

function quickLessLikeRecommendationWorkerUrl() {
  return new URL(QUICK_LESS_LIKE_RECOMMENDATION_WORKER_URL);
}

async function preferredQuickLessLikeRecommendationWorkerUrl() {
  try {
    const stored = await storageLocalGet([QUICK_LESS_LIKE_TOKEN_CACHE_KEY]);
    const cached = stored?.[QUICK_LESS_LIKE_TOKEN_CACHE_KEY] || {};
    const token = String(cached?.token || "").trim();
    const at = Number(cached?.at || 0);
    if (token.length >= 16 && token.length <= 180 && at > 0 && Date.now() - at < 24 * 60 * 60 * 1000) {
      return new URL(QUICK_LESS_LIKE_LIGHT_WORKER_URL);
    }
  } catch {}
  return quickLessLikeRecommendationWorkerUrl();
}

async function createOrReuseQuickLessLikeRecommendationWorker(runId = "") {
  const id = String(runId || "").trim();
  if (id && quickLessLikeClosedBulkRuns.has(id)) {
    return { ok: false, status: "recommendation-worker-closed", tabId: 0 };
  }
  let tab = null;
  const mapped = id ? Number(quickLessLikeBulkWorkerTabs.get(id) || 0) : 0;
  if (Number.isFinite(mapped) && mapped > 0) tab = await tabsGet(mapped);
  if (!tab) tab = await findPersistentQuickLessLikeWorker();
  if (tab?.id) {
    const tabId = Number(tab.id);
    quickLessLikeWorkerTabIds.add(tabId);
    quickLessLikePersistentWorkerTabId = tabId;
    if (id) quickLessLikeBulkWorkerTabs.set(id, tabId);
    const currentUrl = tab.url || tab.pendingUrl || "";
    const info = quickLessLikeWorkerUrlInfo(currentUrl);
    const knownWorkerHome = isKnownQuickLessLikeRecommendationWorkerTab(tabId, currentUrl);
    if (!info?.recommendationWorker && !knownWorkerHome) {
      const preferredUrl = await preferredQuickLessLikeRecommendationWorkerUrl();
      const updated = await tabsUpdate(tabId, { url: preferredUrl.href, active: false });
      if (!updated?.ok) return { ok: false, status: "recommendation-worker-navigation-failed", tabId };
      quickLessLikeReadyWorkerTabs.delete(tabId);
      await recordHelperLifecycle("quickLessLikeRecommendationWorkerResetHome", { tabId, runId: id });
    } else {
      await recordHelperLifecycle("quickLessLikeRecommendationWorkerReused", { tabId, runId: id });
    }
    await storageSessionSet({ [QUICK_LESS_LIKE_WORKER_SESSION_TAB_KEY]: tabId });
    return { ok: true, status: "recommendation-worker-available", tabId };
  }
  const preferredUrl = await preferredQuickLessLikeRecommendationWorkerUrl();
  const created = await tabsCreate({ url: preferredUrl.href, active: false });
  const tabId = Number(created?.tab?.id || 0);
  if (!created?.ok || !Number.isFinite(tabId) || !tabId) {
    return { ok: false, status: "recommendation-worker-create-failed", tabId: 0, error: created?.error || "" };
  }
  quickLessLikeWorkerTabIds.add(tabId);
  quickLessLikePersistentWorkerTabId = tabId;
  if (id) quickLessLikeBulkWorkerTabs.set(id, tabId);
  await storageSessionSet({ [QUICK_LESS_LIKE_WORKER_SESSION_TAB_KEY]: tabId });
  await recordHelperLifecycle("quickLessLikeRecommendationWorkerCreated", { tabId, runId: id });
  return { ok: true, status: "recommendation-worker-created", tabId };
}

async function probeQuickLessLikeRecommendationWorker(tabId, force = false, timeoutMs = 12000) {
  const id = Number(tabId || 0);
  if (!Number.isFinite(id) || !id) return { ok: false, ready: false, status: "recommendation-worker-missing" };
  const cachedAt = Number(quickLessLikeReadyWorkerTabs.get(id) || 0);
  if (!force && cachedAt && Date.now() - cachedAt < QUICK_LESS_LIKE_READY_TTL_MS) {
    return { ok: true, ready: true, status: "recommendation-worker-ready", cached: true, tabId: id };
  }
  const deadline = Date.now() + Math.max(2000, Number(timeoutMs || 12000));
  let last = null;
  while (Date.now() < deadline) {
    const tab = await tabsGet(id);
    if (!tab) return { ok: false, ready: false, status: "recommendation-worker-closed", tabId: id };
    const currentUrl = tab.url || tab.pendingUrl || "";
    if (!isKnownQuickLessLikeRecommendationWorkerTab(id, currentUrl)) {
      return { ok: false, ready: false, status: "recommendation-worker-wrong-page", tabId: id };
    }
    const response = await tabsSendMessage(id, { type: "DS_QUICK_LESS_LIKE_WORKER_READY" });
    if (response) last = response;
    if (response?.ready) {
      quickLessLikeReadyWorkerTabs.set(id, Date.now());
      await recordHelperLifecycle("quickLessLikeRecommendationWorkerReady", {
        tabId: id,
        nativeSignedSamples: Number(response?.nativeSignedSamples || 0),
        candidateTokenCount: Number(response?.candidateTokenCount || 0),
        recombeeValidated: !!response?.recombeeValidated,
        tokenSource: String(response?.tokenSource || "")
      });
      return { ...response, tabId: id };
    }
    if (["not-recommendation-worker", "not-worker"].includes(String(response?.status || ""))) {
      return { ...response, ok: false, ready: false, tabId: id };
    }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  return {
    ...(last || {}), ok: false, ready: false, status: "recommendation-worker-not-ready", tabId: id,
    reason: String(last?.reason || "SpicyChat Home did not expose a ready recommendation/auth context in time.")
  };
}

function cachedReadyQuickLessLikeBulkWorker(runId = "") {
  const id = String(runId || "").trim();
  if (!id || quickLessLikeClosedBulkRuns.has(id)) return null;
  const tabId = Number(quickLessLikeBulkWorkerTabs.get(id) || 0);
  const readyAt = Number(quickLessLikeReadyWorkerTabs.get(tabId) || 0);
  if (!tabId || !readyAt || Date.now() - readyAt >= QUICK_LESS_LIKE_READY_TTL_MS) return null;
  return {
    ok: true,
    ready: true,
    status: "recommendation-worker-ready-cached",
    cached: true,
    tabId
  };
}

async function ensureQuickLessLikeRecommendationWorker(runId = "", { allowReload = true } = {}) {
  const worker = await createOrReuseQuickLessLikeRecommendationWorker(runId);
  if (!worker?.ok) return worker;
  const tabId = Number(worker.tabId || 0);
  let ready = await probeQuickLessLikeRecommendationWorker(tabId, false);
  if (ready?.ready) return { ...ready, ok: true, tabId };
  if (!allowReload || ready?.status === "recommendation-worker-closed") return ready;

  // Do not throw away a healthy Home runtime just because token discovery is
  // still finishing. A native signed Recombee sample, usable auth/user state,
  // or discovered candidates all prove that the helper itself is alive. Give
  // that same page a short extra window instead of paying for another complete
  // SpicyChat startup (OAuth, settings, banners, queue, etc.).
  const hasRecommendationEvidence = !!(
    Number(ready?.nativeSignedSamples || 0) > 0 ||
    Number(ready?.candidateTokenCount || 0) > 0 ||
    ready?.recombeeValidated
  );
  if (hasRecommendationEvidence) {
    const extended = await probeQuickLessLikeRecommendationWorker(tabId, true, 5000);
    if (extended?.ready) return { ...extended, ok: true, tabId };
    // A reload would discard the native signed request we can use to verify the
    // real token offline. Preserve this worker and report not-ready instead of
    // rebooting SpicyChat and falling back to blind candidate POSTs.
    return { ...(extended || ready), ok: false, ready: false, tabId };
  }

  const tab = await tabsGet(tabId);
  if (!tab) return { ok: false, ready: false, status: "recommendation-worker-closed", tabId };
  const reset = await tabsUpdate(tabId, { url: quickLessLikeRecommendationWorkerUrl().href, active: false });
  if (!reset?.ok) return { ok: false, ready: false, status: "recommendation-worker-navigation-failed", tabId };
  quickLessLikeReadyWorkerTabs.delete(tabId);
  await recordHelperLifecycle("quickLessLikeRecommendationWorkerReloaded", { tabId, runId: String(runId || "") });
  ready = await probeQuickLessLikeRecommendationWorker(tabId, true);
  return { ...ready, tabId };
}

async function prepareQuickLessLikeBulkWorker(message) {
  const runId = String(message?.bulkRunId || "").trim();
  if (!runId) return { ok: false, status: "invalid-run" };
  quickLessLikeClosedBulkRuns.delete(runId);
  quickLessLikePausedBulkRuns.delete(runId);
  return ensureQuickLessLikeRecommendationWorker(runId, { allowReload: true });
}

async function releaseQuickLessLikeStandaloneWorker() {
  // A one-shot alarm can fire after Chromium restarts the service worker;
  // restore only the previously recorded helper identity, never search for
  // an arbitrary home tab to close.
  let tabId = Number(quickLessLikePersistentWorkerTabId || 0);
  if (!Number.isFinite(tabId) || !tabId) {
    const stored = await storageSessionGet([QUICK_LESS_LIKE_WORKER_SESSION_TAB_KEY]);
    tabId = Number(stored?.[QUICK_LESS_LIKE_WORKER_SESSION_TAB_KEY] || 0);
  }
  if (!Number.isFinite(tabId) || !tabId) return false;
  if ([...quickLessLikeBulkWorkerTabs.values()].some(value => Number(value) === tabId)) return false;
  const tab = await tabsGet(tabId);
  const safeToClose = !!tab && tab.active !== true &&
    isKnownQuickLessLikeRecommendationWorkerTab(tabId, tab.url || tab.pendingUrl || "") &&
    !quickLessLikeWorkerUrlInfo(tab.url || tab.pendingUrl || "")?.bulkRunId;
  quickLessLikeWorkerTabIds.delete(tabId);
  quickLessLikeReadyWorkerTabs.delete(tabId);
  quickLessLikePersistentWorkerTabId = null;
  await storageSessionSet({ [QUICK_LESS_LIKE_WORKER_SESSION_TAB_KEY]: 0 });
  if (!safeToClose) return false; // Never close a tab navigated by the user.
  const result = await tabsRemove(tabId);
  if (result?.ok) await recordHelperLifecycle("quickLessLikeRecommendationWorkerSingleClosed", { tabId });
  return !!result?.ok;
}

async function runDirectCharacterFeedback(message, mode) {
  const totalStartedAt = Date.now();
  const botId = String(message?.botId || "").trim().toLowerCase();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(botId) || !["less-like", "dislike", "more-like"].includes(mode)) return { ok: false, status: "invalid-bot" };
  const runId = String(message?.bulkRunId || "").trim();
  if (runId && quickLessLikeClosedBulkRuns.has(runId)) {
    return { ok: false, status: "recommendation-worker-closed", feedbackTabsTried: 0, requestSent: false, networkAttempts: 0 };
  }
  const paused = runId ? quickLessLikePausedBulkRuns.get(runId) : null;
  if (paused) {
    return { ok: false, status: "recommendation-feedback-paused", reason: paused.reason,
      originalStatus: paused.status, feedbackTabsTried: 0, requestSent: false,
      networkAttempts: 0, retryable: false, bulkPaused: true };
  }

  const workerStartedAt = Date.now();
  // Bulk runs already prepared and validated one dedicated helper. Reuse its
  // cached tab identity directly instead of tabs.get + lifecycle/session writes
  // for every bot. A real send failure still falls through to the existing
  // self-heal/closed-worker path below.
  const cachedWorker = cachedReadyQuickLessLikeBulkWorker(runId);
  const worker = cachedWorker || await ensureQuickLessLikeRecommendationWorker(runId, { allowReload: true });
  const workerReadyMs = Date.now() - workerStartedAt;
  const workerPreparationMode = cachedWorker ? "cached-ready" :
    worker?.cached === true ? "ready-cache-probe" : "readiness-probe";
  if (!worker?.ready) {
    return { ...worker, ok: false, feedbackTabsTried: worker?.tabId ? 1 : 0, requestSent: false, networkAttempts: 0, workerReadyMs, totalMs: Date.now() - totalStartedAt };
  }

  const tabId = Number(worker.tabId || 0);
  let coordinatorWaitMs = 0;
  let feedbackMs = 0;
  let response = null;
  let result = null;

  const sendFeedback = async () => {
    const feedbackStartedAt = Date.now();
    response = await tabsSendMessage(tabId, {
      type: "DS_DIRECT_CHARACTER_FEEDBACK", mode, botId, eventOnly: message?.eventOnly === true,
      botName: String(message?.botName || "").slice(0, 160)
    });
    feedbackMs += Date.now() - feedbackStartedAt;
    return response;
  };

  const lease = await acquireBackgroundJob("recommendation-feedback", {
    ownerTabId: tabId,
    detail: botId,
    maxHoldMs: 50000
  });
  coordinatorWaitMs += Number(lease?.waitMs || 0);
  try {
    await sendFeedback();
  } finally {
    releaseBackgroundJob(lease?.leaseId);
  }

  result = response?.status ? { ...response, feedbackTabId: tabId, feedbackTabsTried: 1 } : {
    // The helper may have submitted the POST before its response channel died.
    // Do not reboot and blindly resend a possible successful rating.
    ok: false, status: "direct-feedback-result-unknown", feedbackTabId: tabId, feedbackTabsTried: 1,
    requestSent: true, networkAttempts: 0, networkAmbiguous: true, retryable: false
  };
  const mayHaveSentRating = !!result?.requestSent || Number(result?.networkAttempts || 0) > 0;
  const recoverableBeforeSend = new Set([
    "recombee-token-not-found", "recombee-user-not-found",
    "character-auth-not-ready", "not-worker"
  ]);
  if (!result?.ok && !mayHaveSentRating && recoverableBeforeSend.has(String(result?.status || ""))) {
    quickLessLikeReadyWorkerTabs.delete(tabId);
    const reset = await tabsUpdate(tabId, { url: quickLessLikeRecommendationWorkerUrl().href, active: false });
    if (reset?.ok) {
      await recordHelperLifecycle("quickLessLikeRecommendationWorkerSelfHeal", { tabId, runId, status: String(result?.status || "") });
      const healed = await probeQuickLessLikeRecommendationWorker(tabId, true);
      if (healed?.ready) {
        const retryLease = await acquireBackgroundJob("recommendation-feedback", { ownerTabId: tabId, detail: `${botId}:retry`, maxHoldMs: 50000 });
        coordinatorWaitMs += Number(retryLease?.waitMs || 0);
        try {
          await sendFeedback();
        } finally {
          releaseBackgroundJob(retryLease?.leaseId);
        }
        if (response?.status) result = { ...response, feedbackTabId: tabId, feedbackTabsTried: 1, workerRecovered: true };
      } else {
        result = { ...healed, ok: false, feedbackTabId: tabId, feedbackTabsTried: 1, requestSent: false, networkAttempts: 0 };
      }
    } else if (!(await tabsGet(tabId)) || (runId && quickLessLikeClosedBulkRuns.has(runId))) {
      result = { ok: false, status: "recommendation-worker-closed", feedbackTabId: tabId, feedbackTabsTried: 1, requestSent: false, networkAttempts: 0 };
    }
  }
  // Never replay an ambiguous POST, nor let the remaining bots in this run
  // repeat requests using an auth context that just failed. Read-only status
  // and the original per-bot HTTP result stay available to diagnostics.
  if (runId && (result?.authRejected === true || String(result?.status || "") === "character-auth-rejected" ||
      Number(result?.httpStatus || 0) === 401 ||
      Number(result?.httpStatus || 0) === 403 || result?.networkAmbiguous === true)) {
    quickLessLikePausedBulkRuns.set(runId, {
      status: String(result?.status || "feedback-unverified"),
      reason: result?.networkAmbiguous === true
        ? "A rating request may have reached SpicyChat, but its result is unknown. Check before retrying."
        : "The recommendation worker's authentication was rejected. Start a fresh run after authentication is ready."
    });
    quickLessLikeReadyWorkerTabs.delete(tabId);
    result = { ...result, bulkPaused: true, retryable: false };
  }
  if (result?.ok && ["less-liked", "disliked", "more-liked"].includes(result?.status)) quickLessLikeReadyWorkerTabs.set(tabId, Date.now());
  return {
    ...result,
    workerReadyMs,
    workerPreparationMode,
    coordinatorWaitMs,
    feedbackMs,
    availabilityMs: Number(result?.availabilityMs || 0),
    ratingMs: Number(result?.ratingMs || 0),
    userLookupMs: Number(result?.userLookupMs || 0),
    totalMs: Date.now() - totalStartedAt
  };
}

async function runQuickLessLikeBot(message) {
  const totalStartedAt = Date.now();
  const botId = String(message?.botId || "").trim().toLowerCase();
  const botName = String(message?.botName || "").trim().slice(0, 160);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(botId)) return { ok: false, status: "invalid-bot" };
  if (message?.bulkRunId && isQuickLessLikeBulkRunCanceled(message.bulkRunId)) return { ok: false, status: "bulk-canceled" };
  if (message?.force !== true) {
    const history = await getQuickLessLikeHistory(message?.bulkRunId || "");
    const remembered = history.bots[botId];
    if (remembered && !(remembered.status === "unavailable" &&
        await feedbackUnavailableSuperseded(botId, remembered.handledAt))) return { ok: true, status: "already-handled", rememberedStatus: remembered.status || "less-liked", handledAt: remembered.handledAt || 0 };


  }

  const runId = String(message?.bulkRunId || "").trim();
  let result;
  if (!runId) quickLessLikeStandaloneInFlight++;
  try {
    result = await runDirectCharacterFeedback(message, "less-like");
  } finally {
    if (!runId) {
      quickLessLikeStandaloneInFlight--;
      if (result?.ok && result?.status === "less-liked") scheduleQuickLessLikeStandaloneIdleGc();
      else await releaseQuickLessLikeStandaloneWorker().catch(() => {});
    } else if (!result?.ok) {
      // Includes worker-not-ready and ambiguous network outcomes. Preserve
      // the original failure and never retry an uncertain request.
      await closeFailedQuickLessLikeBulkWorker(runId, result?.feedbackTabId || result?.tabId || 0,
        result?.status || "worker-error").catch(() => {});
    }
  }

  const historyStartedAt = Date.now();
  if (result?.ok && result.status === "less-liked") {
    const remembered = await rememberQuickLessLike(botId, botName, {
      immediate: !String(message?.bulkRunId || "").trim(),
      runId: String(message?.bulkRunId || "").trim(),
      ratingHttpStatus: Number(result?.ratingHttpStatus || result?.httpStatus || 0),
      ratingConfirmed: Number(result?.ratingHttpStatus || result?.httpStatus || 0) >= 200 &&
        Number(result?.ratingHttpStatus || result?.httpStatus || 0) < 300
    });
    if (remembered) result.handledAt = remembered.handledAt || Date.now();
  } else if (result?.status === "bot-not-found" && (result?.availabilityConfirmed || Number(message?.retryAttempt || 0) >= 1)) {
    const remembered = await rememberQuickLessLikeUnavailable(botId, botName, result, { immediate: !String(message?.bulkRunId || "").trim(), runId: String(message?.bulkRunId || "").trim() });
    result = {
      ...result,
      ok: true,
      status: "unavailable",
      rememberedStatus: "unavailable",
      handledAt: remembered?.handledAt || Date.now()
    };
  }
  const historyPersistMs = Date.now() - historyStartedAt;
  const timed = {
    ...result,
    historyPersistMs,
    totalMs: Date.now() - totalStartedAt
  };
  const feedbackTabId = Number(timed?.feedbackTabId || 0);
  if (feedbackTabId && !String(message?.bulkRunId || "").trim()) {
    tabsSendMessage(feedbackTabId, {
      type: "DS_QUICK_LESS_LIKE_TIMING",
      botId,
      timing: {
        workerReadyMs: Number(timed.workerReadyMs || 0),
        coordinatorWaitMs: Number(timed.coordinatorWaitMs || 0),
        feedbackMs: Number(timed.feedbackMs || timed.elapsedMs || 0),
        availabilityMs: Number(timed.availabilityMs || 0),
        ratingMs: Number(timed.ratingMs || 0),
        userLookupMs: Number(timed.userLookupMs || 0),
        historyPersistMs,
        totalMs: Number(timed.totalMs || 0),
        requestElapsedMs: Number(timed.elapsedMs || 0),
        networkAttempts: Number(timed.networkAttempts || 0),
        status: String(timed.status || "")
      }
    }).catch?.(() => null);
  }
  return timed;
}

// Optional alarm handler owned by list-fill. Omitted modules do not register a handler.
(globalThis.__DSQ_BACKGROUND_ALARM_HANDLERS__ ||= Object.create(null))["ds-listing-refill-worker-gc"] = {
  owner: "list-fill",
  run: () => { cleanupStaleListingRefillWorkers({ closeLegacy: true }); }
};

// A positive recommendation preference is separate from native bot-rating
// history and from Less Like/Dislike. Only a confirmed 2xx is remembered.
const MORE_LIKE_HISTORY_KEY = "dsQolMoreLikeHistoryV1";
const moreLikeRunning = new Map();
async function runQuickMoreLikeBot(message) {
  const botId = String(message?.botId || "").trim().toLowerCase();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(botId)) return { ok: false, status: "invalid-bot" };
  if (moreLikeRunning.has(botId)) return moreLikeRunning.get(botId);
  const job = (async () => {
    const existing = await storageGet([MORE_LIKE_HISTORY_KEY]);
    const history = existing[MORE_LIKE_HISTORY_KEY]?.bots || {};
    if (history[botId]?.confirmed === true) return { ok: true, status: "already-handled", handledAt: history[botId].at };
    let result;
    quickLessLikeStandaloneInFlight++;
    try {
      result = await runDirectCharacterFeedback(message, "more-like");
    } finally {
      quickLessLikeStandaloneInFlight--;
      // A failed/uncertain POST must never be retried merely for reuse.
      if (result?.ok && result?.status === "more-liked") scheduleQuickLessLikeStandaloneIdleGc();
      else await releaseQuickLessLikeStandaloneWorker().catch(() => {});
    }
    if (result?.ok && result.status === "more-liked" && Number(result.ratingHttpStatus || result.httpStatus || 0) >= 200 && Number(result.ratingHttpStatus || result.httpStatus || 0) < 300) {
      const current = await storageGet([MORE_LIKE_HISTORY_KEY]);
      const bots = { ...(current[MORE_LIKE_HISTORY_KEY]?.bots || {}) };
      bots[botId] = { confirmed: true, at: Date.now(), name: String(message?.botName || "").slice(0, 140), httpStatus: Number(result.ratingHttpStatus || result.httpStatus || 0) };
      const entries = Object.entries(bots).sort((a, b) => Number(b[1]?.at || 0) - Number(a[1]?.at || 0)).slice(0, 2500);
      try {
        const saved = await storageSet({ [MORE_LIKE_HISTORY_KEY]: { version: 1, bots: Object.fromEntries(entries) } });
        if (!saved) throw new Error("Local history write failed");
      } catch (error) {
        return { ...result, historySaved: false, reason: "Positive feedback was accepted, but the local history could not be saved. Do not retry blindly." };
      }
      return { ...result, historySaved: true, handledAt: bots[botId].at };
    }
    return result;
  })();
  moreLikeRunning.set(botId, job);
  try { return await job; } finally { if (moreLikeRunning.get(botId) === job) moreLikeRunning.delete(botId); }
}
