"use strict";

// Feature-owned background helpers: feedback-history. Full QoL and Custom use the same source.

function normalizeQuickDislikeHistory(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const bots = source.bots && typeof source.bots === "object" ? source.bots : {};
  const normalized = {};
  for (const [id, value] of Object.entries(bots)) {
    if (!/^[0-9a-f-]{20,}$/i.test(String(id || ""))) continue;
    const status = String(value?.status || "");
    if (!["disliked", "already-disliked", "already-rated-or-unavailable", "unavailable-private-or-deleted", "unavailable-creator-blocked", "dislike-event-pending"].includes(status)) continue;
    normalized[id] = {
      status,
      name: String(value?.name || "").slice(0, 160),
      handledAt: Number(value?.handledAt || value?.at || 0) || Date.now(),
      crossHandledBy: value?.crossHandledBy === "less-like" ? "less-like" : "",
      ratingSource: ["native-ui", "dislike", "less-like"].includes(value?.ratingSource) ? value.ratingSource : "",
      ratingAt: Number(value?.ratingAt || 0) || 0,
      requestSent: value?.requestSent === true,
      nativeEventConfirmed: value?.nativeEventConfirmed === true,
      nativeUiConfirmed: value?.nativeUiConfirmed === true
    };
  }
  return { version: 1, bots: normalized };
}

// Feedback histories must not be interpreted as empty when a read fails.
function readFeedbackLocalStrict(keys) {
  return new Promise((resolve, reject) => {
    try { chrome.storage.local.get(keys, value => {
      const error = chrome.runtime.lastError;
      if (error || !value || typeof value !== "object") reject(new Error(error?.message || "Feedback history unavailable"));
      else resolve(value);
    }); } catch (error) { reject(error); }
  });
}
async function getQuickDislikeHistory() {
  if (recommendationFeedbackQuickDislikeCache) return recommendationFeedbackQuickDislikeCache;
  const result = await readFeedbackLocalStrict([QUICK_DISLIKE_HISTORY_KEY]);
  recommendationFeedbackQuickDislikeCache = normalizeQuickDislikeHistory(result[QUICK_DISLIKE_HISTORY_KEY]);
  return recommendationFeedbackQuickDislikeCache;
}

async function rememberQuickDislike(botId, botName, status, origin = {}) {
  if (!["disliked", "already-disliked", "already-rated-or-unavailable", "unavailable-private-or-deleted", "unavailable-creator-blocked", "dislike-event-pending"].includes(status)) return null;
  const loaded = await getQuickDislikeHistory();
  const history = { ...loaded, bots: { ...loaded.bots } };
  history.bots[botId] = {
    status,
    name: String(botName || history.bots[botId]?.name || "").slice(0, 160),
    handledAt: Date.now(),
    crossHandledBy: origin.crossHandledBy === "less-like" ? "less-like" : "",
    ratingSource: origin.nativeUiConfirmed === true ? "native-ui" : (origin.ratingSource === "less-like" ? "less-like" : (status === "disliked" ? "dislike" : "")),
    ratingAt: Number(origin.ratingAt || 0) || (status === "disliked" ? Date.now() : 0),
    requestSent: (status === "disliked" || status === "dislike-event-pending") && origin.requestSent === true,
    nativeEventConfirmed: status === "disliked" && origin.nativeEventConfirmed === true,
    nativeUiConfirmed: ["disliked", "already-disliked"].includes(status) && origin.nativeUiConfirmed === true
  };

  if (!await storageSet({ [QUICK_DISLIKE_HISTORY_KEY]: history })) {
    recommendationFeedbackQuickDislikeCache = null;
    throw new Error("Native Dislike history write failed");
  }
  recommendationFeedbackQuickDislikeCache = history;
  return history.bots[botId];
}

function normalizeQuickLessLikeHistory(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const bots = source.bots && typeof source.bots === "object" ? source.bots : {};
  const normalized = {};
  for (const [id, value] of Object.entries(bots)) {
    if (!/^[0-9a-f-]{20,}$/i.test(String(id || ""))) continue;
    const status = String(value?.status || "");
    if (!["less-liked", "unavailable"].includes(status) || value?.stage === "cross-feedback-dedupe") continue;
    normalized[id] = {
      status,
      name: String(value?.name || "").slice(0, 160),
      handledAt: Number(value?.handledAt || value?.at || 0) || Date.now(),
      stage: String(value?.stage || "").slice(0, 80),
      reason: String(value?.reason || "").slice(0, 300),
      httpStatus: Number(value?.httpStatus || 0) || 0,
      ratingConfirmed: value?.ratingConfirmed === true,
      nativeEventConfirmed: false
    };
  }
  return { version: 1, bots: normalized };
}

function normalizeQuickLessLikePending(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const bots = source.bots && typeof source.bots === "object" ? source.bots : {};
  return { version: 1, bots: { ...bots } };
}

function trimQuickLessLikeHistory(history) {
  return history;
}

async function readQuickLessLikeHistoryFromStorage() {
  const result = await readFeedbackLocalStrict([QUICK_LESS_LIKE_HISTORY_KEY, QUICK_LESS_LIKE_PENDING_KEY]);
  const history = normalizeQuickLessLikeHistory(result[QUICK_LESS_LIKE_HISTORY_KEY]);
  const pending = normalizeQuickLessLikePending(result[QUICK_LESS_LIKE_PENDING_KEY]);
  for (const [id, value] of Object.entries(pending.bots || {})) {
    if (!/^[0-9a-f-]{20,}$/i.test(String(id || ""))) continue;
    const status = String(value?.status || "");
    if (!["less-liked", "unavailable"].includes(status) || value?.stage === "cross-feedback-dedupe") continue;
    if (history.bots[id] && Number(history.bots[id].handledAt || 0) > Number(value?.handledAt || 0)) continue;
    history.bots[id] = {
      status,
      name: String(value?.name || history.bots[id]?.name || "").slice(0, 160),
      handledAt: Number(value?.handledAt || 0) || Date.now(),
      stage: String(value?.stage || "").slice(0, 80),
      reason: String(value?.reason || "").slice(0, 300),
      httpStatus: Number(value?.httpStatus || 0) || 0,
      ratingConfirmed: value?.ratingConfirmed === true,
      nativeEventConfirmed: false
    };
  }
  return { history: trimQuickLessLikeHistory(history), pending };
}

async function getQuickLessLikeHistory(runId = "") {
  const id = String(runId || "").trim();
  if (id && quickLessLikeHistoryCacheRunId === id && quickLessLikeHistoryCache) {
    return quickLessLikeHistoryCache;
  }
  const loaded = await readQuickLessLikeHistoryFromStorage();
  if (id) {
    quickLessLikeHistoryCacheRunId = id;
    quickLessLikeHistoryCache = loaded.history;
    quickLessLikePendingCache = loaded.pending;
    quickLessLikeHistoryLastFlushAt = Date.now();
  }
  return loaded.history;
}

async function flushQuickLessLikeHistory(force = false, runId = "") {
  const id = String(runId || quickLessLikeHistoryCacheRunId || "").trim();
  if (!id || quickLessLikeHistoryCacheRunId !== id || !quickLessLikeHistoryCache) return true;
  const pending = quickLessLikePendingCache || { version: 1, bots: {} };
  const pendingCount = Object.keys(pending.bots || {}).length;
  if (!pendingCount) return true;
  const ageMs = quickLessLikeHistoryLastFlushAt ? Date.now() - quickLessLikeHistoryLastFlushAt : Infinity;
  if (!force && pendingCount < QUICK_LESS_LIKE_HISTORY_FLUSH_EVERY && ageMs < QUICK_LESS_LIKE_HISTORY_FLUSH_MAX_AGE_MS) return false;
  trimQuickLessLikeHistory(quickLessLikeHistoryCache);
  if (!await storageSet({
    [QUICK_LESS_LIKE_HISTORY_KEY]: quickLessLikeHistoryCache,
    [QUICK_LESS_LIKE_PENDING_KEY]: { version: 1, bots: {} }
  })) return false; // Journal is already durable; retain it for the next flush.
  quickLessLikePendingCache = { version: 1, bots: {} };
  quickLessLikeHistoryLastFlushAt = Date.now();
  return true;
}

async function rememberQuickLessLikeEntry(botId, entry, { immediate = false, runId = "" } = {}) {
  const id = String(runId || "").trim();
  if (!id) {
    const loaded = await readQuickLessLikeHistoryFromStorage();
    loaded.history.bots[botId] = entry;
    trimQuickLessLikeHistory(loaded.history);
    if (!await storageSet({
      [QUICK_LESS_LIKE_HISTORY_KEY]: loaded.history,
      [QUICK_LESS_LIKE_PENDING_KEY]: { version: 1, bots: {} }
    })) throw new Error("Less Like history write failed");
    recommendationFeedbackQuickLessLikeCache = loaded.history;
    return loaded.history.bots[botId];
  }

  const history = await getQuickLessLikeHistory(id);
  const pending = quickLessLikePendingCache || (quickLessLikePendingCache = { version: 1, bots: {} });
  const nextPending = { version: 1, bots: { ...pending.bots, [botId]: entry } };
  // Persist the compact success journal before returning so an interrupted run
  // cannot repeat a known-successful rating. Full multi-thousand-entry history
  // compaction is deferred to a large/time-based checkpoint and run end.
  if (!await storageSet({ [QUICK_LESS_LIKE_PENDING_KEY]: nextPending })) {
    quickLessLikeHistoryCacheRunId = "";
    quickLessLikeHistoryCache = null;
    quickLessLikePendingCache = null;
    throw new Error("Less Like success journal write failed");
  }
  history.bots[botId] = entry;
  quickLessLikePendingCache = nextPending;
  recommendationFeedbackQuickLessLikeCache = history;
  await flushQuickLessLikeHistory(immediate, id);
  return history.bots[botId];
}

async function rememberQuickLessLike(botId, botName, options = {}) {
  const history = await getQuickLessLikeHistory(options?.runId || "");
  return rememberQuickLessLikeEntry(botId, {
    status: "less-liked",
    name: String(botName || history.bots[botId]?.name || "").slice(0, 160),
    handledAt: Date.now(),
    httpStatus: Number(options?.ratingHttpStatus || 0) || 0,
    ratingConfirmed: options?.ratingConfirmed === true,
    nativeEventConfirmed: false
  }, options);
}

async function rememberQuickLessLikeUnavailable(botId, botName, result = {}, options = {}) {
  const history = await getQuickLessLikeHistory(options?.runId || "");
  return rememberQuickLessLikeEntry(botId, {
    status: "unavailable",
    name: String(botName || history.bots[botId]?.name || "").slice(0, 160),
    handledAt: Date.now(),
    stage: String(result?.stage || "response").slice(0, 80),
    reason: String(result?.reason || "Character was not found while sending Less Like feedback.").slice(0, 300),
    httpStatus: Number(result?.httpStatus || 0) || 0
  }, options);
}

// A previously unavailable bot can recover. A later *confirmed available*
// Bot Status result is the only reason to retry a previously skipped 404.
async function feedbackUnavailableSuperseded(botId, handledAt) {
  const previousAt = Number(handledAt || 0);
  if (!previousAt) return false;
  try {
    const result = typeof readLargeStorageRecords === "function"
      ? (await readLargeStorageRecords("botAvailability",[botId],{strict:true}))[botId]
      : (await storageGet(["botAvailability"]))?.botAvailability?.meta?.[botId];
    return result?.status === "available" && Number(result.checkedAt || 0) > previousAt;
  } catch { return false; } // Preserve previous dedupe when storage is unavailable.
}

function queueRecommendationFeedbackForBot(botId, task) {
  const id = String(botId || "").trim().toLowerCase();
  if (!id || typeof task !== "function") return Promise.resolve().then(task);
  const prior = recommendationFeedbackBotChains.get(id) || Promise.resolve();
  const current = prior.catch(() => {}).then(task);
  recommendationFeedbackBotChains.set(id, current);
  current.finally(() => {
    if (recommendationFeedbackBotChains.get(id) === current) recommendationFeedbackBotChains.delete(id);
  }).catch(() => {});
  return current;
}

function makeQuickDislikeJobId(botId) {
  return `qd-${String(botId || "").slice(0, 12)}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

async function quickDislikeWorkerTabs() {
  const tabs = await tabsQuery({});
  return tabs.filter(tab => tab?.id && isQuickDislikeWorkerUrl(tab.url || tab.pendingUrl || ""));
}

async function closeQuickDislikeTab(tabId, event = "quickDislikeOrphanClosed", detail = {}) {
  const id = Number(tabId);
  if (!Number.isFinite(id)) return false;
  const result = await tabsRemove(id);
  qolBackgroundTrace("worker","quick-dislike",{action:"closure-result",confirmed:result?.ok===true,reason:result?.ok?"browser-remove-acknowledged":"browser-remove-unconfirmed"},{critical:true});
  if(!result?.ok)return false;
  quickDislikeWorkerTabIds.delete(id);
  quickDislikePreparedOwners.delete(id);
  quickDislikeRequireReloadTabs.delete(id);
  if (Number(quickDislikePersistentWorkerTabId) === id) quickDislikePersistentWorkerTabId = null;
  for (const [runId, workerTabId] of quickDislikeBulkWorkerTabs.entries()) {
    if (Number(workerTabId) === id) quickDislikeBulkWorkerTabs.delete(runId);
  }
  if (result?.ok) await recordHelperLifecycle(event, { tabId: id, ...detail });
  return !!result?.ok;
}

// Only close a tab that is still marked as QoL's own Dislike helper.
// A user may navigate a reused tab away while an operation is finishing.
async function closeFinishedQuickDislikeAttempt(tabId, botId, status = "") {
  const id = Number(tabId || 0);
  if (!Number.isFinite(id) || id <= 0) return false;
  const tab = await tabsGet(id);
  const info = retainedQuickDislikeOwner(tab);
  if (!info || (info.botId && info.botId !== String(botId || "").toLowerCase())||!await proveQuickDislikeOwner(tab,info)) return false;
  return closeQuickDislikeTab(id, "quickDislikeAttemptClosed", {
    botId: String(botId || "").toLowerCase(), status: String(status || "")
  });
}

async function cleanupStaleQuickDislikeWorkers() {
  const runtimeSession = await getHelperRuntimeSession();
  const active = await getActiveQuickDislikeJobs();
  const history = await getQuickDislikeHistory();
  const now = Date.now();
  let closed = 0;
  const idleOwners = new Set();
  const workerTabs = await quickDislikeWorkerTabs();
  workerTabs.sort((a,b) => Number(b.lastAccessed||0)-Number(a.lastAccessed||0));
  for (const tab of workerTabs) {
    const tabId = Number(tab.id);
    const info = quickDislikeWorkerUrlInfo(tab.url || tab.pendingUrl || "");
    if (!info || !Number.isFinite(tabId)) continue;
    quickDislikeWorkerTabIds.add(tabId);
    const activeJob = info.jobId ? active.jobs[info.jobId] : null;
    const age = info.startedAt ? now - info.startedAt : Number.POSITIVE_INFINITY;
    const priorSession = !!(runtimeSession.id && info.sessionId && info.sessionId !== runtimeSession.id);
    const confirmed = !!(info.botId && history.bots[info.botId]);
    const legacy = !info.jobId || !info.botId || !info.startedAt;
    const persistentIdle = !!info.persistent && !priorSession && !activeJob;
    const idleMaxAge = info.bulkRunId ? QUICK_DISLIKE_PERSISTENT_IDLE_MAX_AGE_MS : 120000;
    if (persistentIdle && age < idleMaxAge) {
      // Only duplicates with a confirmed current owner and no active job.
      const owner = info.sessionId && info.sessionId === runtimeSession.id ? String(info.bulkRunId || "standalone") : "";
      if (owner && idleOwners.has(owner)) {
        if (await closeFinishedQuickDislikeAttempt(tabId, info.botId, "duplicate-idle-helper")) closed++;
        continue;
      }
      if (owner) idleOwners.add(owner);
      quickDislikePersistentWorkerTabId = tabId;
      continue;
    }
    const stale = age >= (info.persistent ? idleMaxAge : QUICK_DISLIKE_ABSOLUTE_MAX_AGE_MS) ||
      (priorSession && age >= QUICK_DISLIKE_INTERRUPTED_GRACE_MS);
    if ((confirmed && !info.persistent) || (legacy && !info.persistent) || (!activeJob && stale) || (activeJob && age >= QUICK_DISLIKE_ABSOLUTE_MAX_AGE_MS)) {
      const event = confirmed ? "quickDislikeConfirmedHelperClosed" : (priorSession ? "quickDislikeInterruptedGcClosed" : "quickDislikeGcClosed");
      if (await closeQuickDislikeTab(tabId, event, { jobId: info.jobId, botId: info.botId, ageMs: Number.isFinite(age) ? age : -1 })) closed += 1;
    }
  }
  return closed;
}

async function cleanupPriorHelperSessionTabs() {
  const runtimeSession = await getHelperRuntimeSession();
  if (!runtimeSession.id) return { quickDislike: 0, listingRefill: 0 };
  let quickClosed = 0;
  let refillClosed = 0;
  for (const tab of await tabsQuery({})) {
    const rawUrl = tab?.url || tab?.pendingUrl || "";
    const quick = quickDislikeWorkerUrlInfo(rawUrl);
    if (quick && tab?.id && (!quick.sessionId || quick.sessionId !== runtimeSession.id)) {
      if (await closeQuickDislikeTab(Number(tab.id), "quickDislikePriorSessionClosed", { jobId: quick.jobId, botId: quick.botId })) quickClosed += 1;
      continue;
    }
    const refill = listingRefillWorkerUrlInfo(rawUrl);
    if (refill && tab?.id && (!refill.sessionId || refill.sessionId !== runtimeSession.id)) {
      const result = await tabsRemove(Number(tab.id));
      if (result?.ok) {
        listingRefillWorkerTabIds.delete(Number(tab.id));
        for (const [runId, workerTabId] of listingRefillPageWorkerTabs.entries()) {
          if (Number(workerTabId) === Number(tab.id)) listingRefillPageWorkerTabs.delete(runId);
        }
        refillClosed += 1;
        await recordHelperLifecycle("listingRefillPriorSessionClosed", { tabId: Number(tab.id), runId: refill.runId });
      }
    }
  }
  return { quickDislike: quickClosed, listingRefill: refillClosed };
}

async function recoverInterruptedQuickDislikeJobs() {
  const runtimeSession = await getHelperRuntimeSession();
  const active = await getActiveQuickDislikeJobs();
  const jobRows = Object.values(active.jobs);
  const helpers = await quickDislikeWorkerTabs();
  const history = await getQuickDislikeHistory();
  const now = Date.now();

  const byJob = new Map();
  for (const tab of helpers) {
    const info = quickDislikeWorkerUrlInfo(tab.url || tab.pendingUrl || "");
    if (!info) continue;
    quickDislikeWorkerTabIds.add(Number(tab.id));
    if (!info.jobId) continue;
    const list = byJob.get(info.jobId) || [];
    list.push({ tab, info });
    byJob.set(info.jobId, list);
  }

  for (const [jobId, rows] of byJob.entries()) {
    if (rows.length <= 1) continue;
    rows.sort((a, b) => Number(b.tab.lastAccessed || 0) - Number(a.tab.lastAccessed || 0));
    for (const duplicate of rows.slice(1)) {
      await closeQuickDislikeTab(Number(duplicate.tab.id), "quickDislikeDuplicateClosed", { jobId, botId: duplicate.info.botId });
    }
  }

  for (const job of jobRows) {
    const jobId = String(job.jobId || "");
    const botId = String(job.botId || "").toLowerCase();
    const rows = byJob.get(jobId) || [];
    const entry = history.bots[botId];
    const terminal = entry && ((entry.nativeUiConfirmed === true && ["disliked", "already-disliked"].includes(entry.status)) ||
      ["unavailable-private-or-deleted", "unavailable-creator-blocked"].includes(entry.status));
    if (terminal) {
      for (const row of rows) await closeQuickDislikeTab(Number(row.tab.id), "quickDislikeRecoveredConfirmed", { jobId, botId });
      await removeActiveQuickDislikeJob(jobId);
      continue;
    }

    const age = now - Number(job.createdAt || job.startedAt || now);
    const recoveryCount = Number(job.recoveryCount || 0);
    if (age > QUICK_DISLIKE_RECOVERY_MAX_AGE_MS || recoveryCount >= 2) {
      for (const row of rows) await closeQuickDislikeTab(Number(row.tab.id), "quickDislikeRecoveryAbandoned", { jobId, botId, ageMs: age, recoveryCount });
      await removeActiveQuickDislikeJob(jobId);
      await recordHelperLifecycle("quickDislikeRecoveryAbandoned", { jobId, botId, ageMs: age, recoveryCount });
      continue;
    }

    for (const row of rows) await closeQuickDislikeTab(Number(row.tab.id), "quickDislikeReloadInterrupted", { jobId, botId });
    await recordHelperLifecycle("quickDislikeReloadInterrupted", { jobId, botId, recoveryCount });
    await upsertActiveQuickDislikeJob({ ...job, recoveryCount: recoveryCount + 1, status: "recovering", tabId: 0, startedAt: Date.now() });
    queueQuickDislikeBot({
      type: "DS_QUICK_DISLIKE_BOT",
      botId,
      botName: job.botName || botId,
      chatUrl: job.chatUrl || `https://spicychat.ai/chat/${botId}`,
      quickDislikeJobId: jobId,
      recoveryCount: recoveryCount + 1,
      recoveredAfterReload: true,
      force: false
    }).then(result => recordHelperLifecycle(result?.ok ? "quickDislikeRecoveryCompleted" : "quickDislikeRecoveryFailed", {
      jobId,
      botId,
      status: result?.status || "no-response"
    })).catch(() => recordHelperLifecycle("quickDislikeRecoveryFailed", { jobId, botId, status: "exception" }));
  }

  // Legacy/orphan helpers that have no persisted active job are not allowed to
  // live forever. Same-session helpers get a short grace; prior-session helpers
  // are handled by the one-minute session cleanup alarm.
  await cleanupStaleQuickDislikeWorkers();
  return { activeJobs: jobRows.length, helperTabs: helpers.length, sessionId: runtimeSession.id || "" };
}

async function initializeHelperLifecycleRecovery() {
  // The background bootstrap plus onInstalled/onStartup can fire very close
  // together. Reuse one initialization promise per service-worker lifetime so
  // the same persisted interrupted job cannot be recovered twice in parallel.
  if (helperLifecycleInitPromise) return helperLifecycleInitPromise;
  helperLifecycleInitPromise = (async () => {
    const runtimeSession = await getHelperRuntimeSession();
    await recoverInterruptedQuickDislikeJobs();
    await cleanupStaleListingRefillWorkers({ closeLegacy: true });
    chrome.alarms.create(QUICK_DISLIKE_GC_ALARM, { periodInMinutes: 1 });
    chrome.alarms.create(LISTING_REFILL_GC_ALARM, { periodInMinutes: 30 });
    if (runtimeSession.created) {
      chrome.alarms.create(HELPER_SESSION_GRACE_ALARM, { delayInMinutes: 1 });
      await recordHelperLifecycle("helperRuntimeSessionStarted", { sessionId: runtimeSession.id });
    }
  })();
  return helperLifecycleInitPromise;
}

// Dislike must use SpicyChat's actual chat-rating UI. Recombee's -1 rating is
// only the separate "Less Like This" recommendation preference. A successful
// Recombee POST and /event POST do not establish a saved native chat rating.
async function submitQuickDislikeUsingNativeUi(message, botId) {
  let url;
  try { url = new URL(String(message?.chatUrl || `https://spicychat.ai/chat/${botId}`)); }
  catch { return { ok: false, status: "invalid-chat-url" }; }
  if (!isSpicyChatUrl(url.href) || !/^\/chat\/[^/]+(?:\/|$)/i.test(url.pathname) ||
      String(url.pathname.split("/")[2] || "").toLowerCase() !== botId) {
    return { ok: false, status: "invalid-chat-url" };
  }
  // The helper is a separate SpicyChat tab and receives the native event
  // handlers, rather than trying to recreate rating API traffic.
  const runId = String(message?.bulkRunId || "").trim();
  const jobId = String(message?.quickDislikeJobId || `native-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`);
  const stageMs = { prepareMs: 0, readyMs: 0, nativeMs: 0 };
  let stageStartedAt = Date.now();
  const prepared = await prepareQuickDislikeWorkerTab(url, runId, {
    jobId, botId, botName: String(message?.botName || ""), startedAt: Date.now()
  });
  stageMs.prepareMs = Date.now() - stageStartedAt;
  stageMs.navigationMode = prepared?.reusedWithoutReload === true ? "spa-reuse" :
    prepared?.reused === true ? "full-navigation" : "new-helper";
  if (!prepared?.ok || !prepared.tabId) {
    return { ok: false, status: "native-rating-worker-unavailable", requestSent: false, stageMs };
  }
  const tabId = Number(prepared.tabId);
  let result = { ok: false, status: "native-rating-incomplete" };
  try {
    let ready = false;
    let documentId = "";
    stageStartedAt = Date.now();
    // Read-only readiness checks may be repeated. The mutating RUN is sent
    // only once: a lost response must never trigger another rating.
    for (let attempt = 0; attempt < 60 && Date.now()-stageStartedAt<45000; attempt++) {
      if (runId && isQuickDislikeBulkRunCanceled(runId)) {
        return (result = { ok: false, status: "bulk-canceled", requestSent: false });
      }
      const tab = await tabsGet(tabId);
      if (!tab) return (result = { ok: false, status: "native-rating-worker-closed", requestSent: false });
      const owner = retainedQuickDislikeOwner(tab);
      if ((!tab.pendingUrl || tab.pendingUrl === tab.url) &&
          owner?.jobId === jobId && owner?.botId === botId) {
        const info = await tabsSendMessageWithTimeout(tabId, { type: "DS_QUICK_DISLIKE_READY", botId, jobId }, 1200);
        if (info?.ok && info.ready && info.botId === botId && info.jobId === jobId && info.documentId) {
          documentId = info.documentId;
          ready = true;
          break;
        }
      }
      await new Promise(resolve => setTimeout(resolve, 450));
    }
    stageMs.readyMs = Date.now() - stageStartedAt;
    if (!ready) return (result = { ok: false, status: "native-rating-page-not-ready", requestSent: false, stageMs });
    stageStartedAt = Date.now();
    if (runId && isQuickDislikeBulkRunCanceled(runId)) return (result = {ok:false,status:"bulk-canceled",requestSent:false,stageMs});
    // Journal the potentially mutating operation BEFORE dispatch, so losing
    // the tab, callback or service worker cannot lead to a blind repeat.
    const journalStartedAt = Date.now();
    if (!message.verifyOnly) {
      try {
        await rememberQuickDislike(botId, message.botName, "dislike-event-pending", {requestSent:true});
      } catch {
        return (result = {ok:false,status:"native-rating-journal-write-failed",requestSent:false,bulkPaused:true,stageMs});
      }
    }
    if (runId && isQuickDislikeBulkRunCanceled(runId)) {
      return (result = {ok:false,status:"bulk-canceled",requestSent:false,journaled:!message.verifyOnly,stageMs});
    }
    stageMs.journalMs = Date.now() - journalStartedAt;
    stageStartedAt = Date.now();
    const command = { botId, jobId, documentId, verifyOnly: message.verifyOnly === true };
    let response = await tabsSendMessageWithTimeout(tabId, { type: "DS_QUICK_DISLIKE_RUN", ...command }, 50000);
    const matches = value => value && value.botId === botId && value.jobId === jobId && value.documentId === documentId;
    if (!matches(response)) {
      // Read the existing result only. Never send another mutating RUN.
      response = await tabsSendMessageWithTimeout(tabId, {type:"DS_QUICK_DISLIKE_RESULT",...command}, 1800);
    }
    stageMs.nativeMs = Date.now() - stageStartedAt;
    if (!matches(response)) {
      return (result = { ok: false, status: "native-rating-result-unknown", requestSent: true,
        networkAmbiguous: true, retryable: false, pendingRecorded: true, stageMs });
    }
    // Nested UI timings are measurements only; do not alter rating outcomes.
    for (const key of ["controlsMs", "submitMs", "verifyMs"]) {
      const ms = Number(response.nativeStages?.[key]);
      if (Number.isFinite(ms) && ms >= 0) stageMs[key] = Math.round(ms);
    }
    return (result = { ...response, stageMs, journaled: true, nativeUiConfirmed: response.nativeUiConfirmed === true });
  } finally {
    // Keep one dedicated helper for successful ratings and confirmed unavailable
    // bots; the idle GC or bulk release closes it. Failed or ambiguous writes
    // still release the helper and are never blindly repeated.
    const verified = result?.ok && (result.nativeUiConfirmed === true ||
      ["unavailable-private-or-deleted", "unavailable-creator-blocked"].includes(result.status));
    const safePrewriteFailure = !result?.ok && result?.requestSent === false &&
      !result.networkAmbiguous && !["bulk-canceled","native-rating-worker-closed","not-worker","worker-identity-mismatch"].includes(result.status);
    // A failed read can reuse the same tab after a full navigation, never a stale dialog.
    if (safePrewriteFailure) quickDislikeRequireReloadTabs.add(tabId);
    if (!verified && !safePrewriteFailure) {
      try { await closeFinishedQuickDislikeAttempt(tabId, botId, result?.status || "worker-error"); } catch {}
    }
  }
}

async function runQuickDislikeBot(message) {
  const totalStartedAt = Date.now();
  const botId = String(message?.botId || "").trim().toLowerCase();
  const botName = String(message?.botName || "").trim().slice(0, 160);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(botId)) return { ok: false, status: "invalid-bot" };
  if (message?.bulkRunId && isQuickDislikeBulkRunCanceled(message.bulkRunId)) return { ok: false, status: "bulk-canceled" };

  const history = await getQuickDislikeHistory();
  const remembered = history.bots[botId];
  if (message?.force !== true && remembered) {
    // Earlier builds marked two successful API requests as "disliked" even
    // when SpicyChat's native rating was unchanged. Require native UI evidence.
    if ((["disliked", "already-disliked"].includes(remembered.status) && remembered.nativeUiConfirmed === true) ||
        (["unavailable-private-or-deleted", "unavailable-creator-blocked"].includes(remembered.status) &&
         !(await feedbackUnavailableSuperseded(botId, remembered.handledAt)))) {
      return { ok: true, status: "already-handled", rememberedStatus: remembered.status,
        handledAt: remembered.handledAt || 0, nativeUiConfirmed: remembered.nativeUiConfirmed === true,
        requestSent: false, networkAttempts: 0 };
    }
  }

  // Avoid a second recommendation API request; only the native UI path can
  // complete a Dislike. Inconclusive results are never remembered as success.
  const verifyOnly = remembered?.status === "dislike-event-pending" && remembered.requestSent === true;
  const diagnosticJobId=String(message?.quickDislikeJobId || `native-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`);
  let result = await submitQuickDislikeUsingNativeUi({...message,quickDislikeJobId:diagnosticJobId,verifyOnly}, botId);
  // Only positive native UI evidence resolves an uncertain earlier vote.
  if (verifyOnly && result?.status !== "bulk-canceled" && !(result?.ok && result.nativeUiConfirmed === true)) {
    result = {...result,ok:false,status:"native-rating-unconfirmed",requestSent:false,
      pendingRecorded:true,verificationOnly:true,retryable:false};
  } else if (!result?.ok && result?.requestSent === true && (result.journaled || result.pendingRecorded)) {
    result = {...result,pendingRecorded:true,retryable:false};
  } else if (!result?.ok && result?.journaled && result.requestSent === false) {
    // Proven pre-submit failure: restore the preceding history record rather
    // than permanently quarantining an operation that never reached a vote.
    const loaded = await getQuickDislikeHistory();
    const restored = {...loaded,bots:{...loaded.bots}};
    if (remembered) restored.bots[botId] = remembered;
    else delete restored.bots[botId];
    if (!await storageSet({[QUICK_DISLIKE_HISTORY_KEY]:restored})) {
      recommendationFeedbackQuickDislikeCache = null;
      return {...result,bulkPaused:true,status:"native-rating-journal-restore-failed"};
    }
    recommendationFeedbackQuickDislikeCache = restored;
  }
  if (result?.ok && result.nativeUiConfirmed === true && ["disliked", "already-disliked"].includes(result.status)) {
    const rememberedNew = await rememberQuickDislike(botId, botName, result.status, {
      requestSent: result.requestSent === true, nativeEventConfirmed: false, nativeUiConfirmed: true
    });
    if (rememberedNew) {
      result.handledAt = rememberedNew.handledAt || Date.now();
      result.ratingAt = rememberedNew.ratingAt || 0;
      result.ratingSource = "native-ui";
    }
  } else if (result?.ok && ["unavailable-private-or-deleted", "unavailable-creator-blocked"].includes(result.status)) {
    // An unavailable chat is a confirmed skip, not a failed rating. It has no
    // native thumbs-down to verify. This must precede the unverified-rating
    // fallback or every genuine private/deleted page becomes a bulk failure.
    const stored = await rememberQuickDislike(botId, botName, result.status);
    result = { ...result, handledAt: stored?.handledAt || Date.now(), requestSent: false };
  } else if (result?.ok && !result?.nativeUiConfirmed) {
    result = { ...result, ok: false, status: "native-rating-unverified",
      pendingRecorded: result.journaled === true, retryable:false,
      reason: "Native UI did not confirm that the dislike was saved." };
  }
  await recordHelperLifecycle(result?.skipped === true && result?.requestSent === false ? "quickDislikeSkipped" : result?.ok ? "quickDislikeCompleted" : result?.pendingRecorded ? "quickDislikeUnconfirmed" : "quickDislikeFailed", {
    botId, jobId:diagnosticJobId, status: result?.status || "unknown", executor: "native-chat-rating-worker",
    elapsedMs: Date.now() - totalStartedAt,
    navigationMode: result?.stageMs?.navigationMode || "",
    readyMs: result?.stageMs?.readyMs || 0,
    journalMs: result?.stageMs?.journalMs || 0,
    nativeMs: result?.stageMs?.nativeMs || 0,
    requestSent: result?.requestSent === true,
    nativeUiConfirmed: result?.nativeUiConfirmed === true,
    pendingRecorded: result?.pendingRecorded === true
  });
  return { ...result, totalMs: Date.now() - totalStartedAt,
    executor: "native-chat-rating-worker" };
}

// Optional alarm handler owned by bot-blocking. Omitted modules do not register a handler.
(globalThis.__DSQ_BACKGROUND_ALARM_HANDLERS__ ||= Object.create(null))["ds-quick-dislike-worker-gc"] = {
  owner: "bot-blocking",
  run: () => { cleanupStaleQuickDislikeWorkers(); }
};
