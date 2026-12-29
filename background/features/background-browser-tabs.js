"use strict";

// Feature-owned background helpers: browser-tabs. Full QoL and Custom use the same source.

const dsqIdleStatsProtectedTabs = new Set();
function dsqResearchTabProtected(tab) {
  return [tab?.url,tab?.pendingUrl].some(value=>{
    try {const u=new URL(value);return u.protocol==='https:'&&['spicychat.ai','www.spicychat.ai'].includes(u.hostname)&&u.pathname==='/chats'&&u.searchParams.get('ds-research-export')==='1';}catch{return false;}
  });
}
function dsqReadWorkProtected(tab) {
  return dsqResearchTabProtected(tab)||dsqIdleStatsProtectedTabs.has(Number(tab?.id));
}

function storageSessionGet(keys) {
  return new Promise(resolve => {
    try {
      if (!chrome.storage?.session?.get) return resolve({});
      chrome.storage.session.get(keys, result => resolve(result || {}));
    } catch { resolve({}); }
  });
}

function storageSessionSet(values) {
  return new Promise(resolve => {
    try {
      if (!chrome.storage?.session?.set) return resolve(false);
      chrome.storage.session.set(values, () => resolve(!chrome.runtime.lastError));
    } catch { resolve(false); }
  });
}

async function getHelperRuntimeSession() {
  if (helperRuntimeSessionPromise) return helperRuntimeSessionPromise;
  helperRuntimeSessionPromise = (async () => {
    if (!chrome.storage?.session?.get || !chrome.storage?.session?.set) return { id: "", created: false, supported: false };
    const stored = await storageSessionGet([HELPER_RUNTIME_SESSION_KEY]);
    let id = String(stored[HELPER_RUNTIME_SESSION_KEY] || "").trim();
    if (id) return { id, created: false, supported: true };
    id = `hs-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    await storageSessionSet({ [HELPER_RUNTIME_SESSION_KEY]: id });
    return { id, created: true, supported: true };
  })();
  return helperRuntimeSessionPromise;
}

function normalizeActiveQuickDislikeJobs(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const jobs = source.jobs && typeof source.jobs === "object" ? source.jobs : {};
  const normalized = {};
  for (const [jobId, value] of Object.entries(jobs)) {
    const botId = String(value?.botId || "").trim().toLowerCase();
    if (!jobId || !/^[0-9a-f-]{20,}$/i.test(botId)) continue;
    normalized[jobId] = {
      jobId,
      botId,
      botName: String(value?.botName || "").slice(0, 160),
      chatUrl: String(value?.chatUrl || `https://spicychat.ai/chat/${botId}`),
      bulkRunId: String(value?.bulkRunId || "").trim(),
      createdAt: Number(value?.createdAt || value?.startedAt || 0) || Date.now(),
      startedAt: Number(value?.startedAt || 0) || Date.now(),
      tabId: Number(value?.tabId || 0) || 0,
      recoveryCount: Math.max(0, Number(value?.recoveryCount || 0) || 0),
      status: String(value?.status || "active").slice(0, 80)
    };
  }
  return { version: 1, jobs: normalized };
}

async function getActiveQuickDislikeJobs() {
  const stored = await storageGet([QUICK_DISLIKE_ACTIVE_JOBS_KEY]);
  return normalizeActiveQuickDislikeJobs(stored[QUICK_DISLIKE_ACTIVE_JOBS_KEY]);
}

async function upsertActiveQuickDislikeJob(job) {
  const jobId = String(job?.jobId || "").trim();
  if (!jobId) return null;
  const active = await getActiveQuickDislikeJobs();
  active.jobs[jobId] = { ...(active.jobs[jobId] || {}), ...job, jobId };
  const rows = Object.values(active.jobs);
  if (rows.length > 40) {
    rows.sort((a, b) => Number(b.startedAt || 0) - Number(a.startedAt || 0));
    active.jobs = Object.fromEntries(rows.slice(0, 40).map(row => [row.jobId, row]));
  }
  await storageSet({ [QUICK_DISLIKE_ACTIVE_JOBS_KEY]: active });
  return active.jobs[jobId] || null;
}

async function removeActiveQuickDislikeJob(jobId) {
  const id = String(jobId || "").trim();
  if (!id) return false;
  const active = await getActiveQuickDislikeJobs();
  if (!active.jobs[id]) return false;
  delete active.jobs[id];
  await storageSet({ [QUICK_DISLIKE_ACTIVE_JOBS_KEY]: active });
  return true;
}

// Existing quick-dislike job IDs may contain a bot UUID prefix. Emit only
// the per-job timestamp/random suffix of known formats, never that prefix.
function quickDislikeDiagnosticCorrelation(jobId) {
  const id=String(jobId||'');
  const q=/^qd-[0-9a-f-]{12}-([a-z0-9]{6,16})-([a-z0-9]{1,12})$/i.exec(id);
  const n=/^native-(\d{10,16})-([a-z0-9]{1,12})$/i.exec(id);
  return q?'qd-'+q[1]+'-'+q[2]:n?'native-'+n[1]+'-'+n[2]:'';
}
async function recordHelperLifecycle(event, detail = {}) {
  const name = String(event || "unknown").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80) || "unknown";
  const stored = await storageGet([HELPER_LIFECYCLE_DIAG_KEY]);
  const diag = stored[HELPER_LIFECYCLE_DIAG_KEY] && typeof stored[HELPER_LIFECYCLE_DIAG_KEY] === "object"
    ? stored[HELPER_LIFECYCLE_DIAG_KEY]
    : { version: 1, counts: {} };
  diag.version = 1;
  diag.counts = diag.counts && typeof diag.counts === "object" ? diag.counts : {};
  diag.counts[name] = Number(diag.counts[name] || 0) + 1;
  diag.lastEvent = name;
  diag.lastAt = Date.now();
  const isDislike=/dislike/i.test(name);
  const safeDetail={...detail};
  if(isDislike){
    const correlation=quickDislikeDiagnosticCorrelation(detail?.jobId);
    delete safeDetail.botId;delete safeDetail.botName;delete safeDetail.jobId;delete safeDetail.runId;
    if(correlation)safeDetail.helperJobCorrelation=correlation;
  }
  diag.lastDetail = Object.fromEntries(Object.entries(safeDetail).slice(0, isDislike ? 16 : 12).map(([key, value]) => [String(key).slice(0, 60), typeof value === "number" || typeof value === "boolean" ? value : String(value ?? "").slice(0, 180)]));
  await storageSet({ [HELPER_LIFECYCLE_DIAG_KEY]: diag });
  const workerFeature = /bot-status/i.test(name) ? "bot-status" : /less-like|recommendation/i.test(name) ? "less-like" : /dislike/i.test(name) ? "quick-dislike" : /listing/i.test(name) ? "listing-refill" : /persona/i.test(name) ? "persona-refresh" : "helper";
  // Content protocol retains terminal markers without changing emission cadence.
  qolBackgroundTrace("worker", workerFeature, { action: name, ...diag.lastDetail }, { critical: /lost|timeout|restart|error|closed-unexpected/i.test(name) });
  return diag;
}

function tabsGet(tabId) {
  return new Promise(resolve => {
    chrome.tabs.get(tabId, tab => {
      if (chrome.runtime.lastError) resolve(null);
      else resolve(tab || null);
    });
  });
}

function tabsQuery(queryInfo, observeAvailability) {
  return new Promise(resolve => chrome.tabs.query(queryInfo, tabs => {
    if (observeAvailability) observeAvailability(!chrome.runtime.lastError && Array.isArray(tabs));
    resolve(tabs || []);
  }));
}

async function querySpicyChatTabsRobust(observeAvailability) {
  const filtered = await tabsQuery({ url: ["https://spicychat.ai/*", "https://www.spicychat.ai/*"] });
  if (filtered.length) { observeAvailability?.(true); return filtered; }

  // Some Chromium/Firefox extension-update states have returned an empty
  // URL-filtered query even while an allowed SpicyChat tab is visibly open.
  // Fall back to the ordinary tab list and filter locally before diagnostics
  // claims the browser has zero SpicyChat tabs. Host permission still limits
  // which URLs the extension can inspect.
  const all = await tabsQuery({}, observeAvailability);
  return all.filter(tab => isSpicyChatUrl(tab?.url || tab?.pendingUrl || ""));
}

async function getSpicyChatTabSummary() {
  const tabs = await querySpicyChatTabsRobust();
  const workers = tabs.filter(isDedicatedWorkerTab);
  const normal = tabs.filter(tab => !isDedicatedWorkerTab(tab));
  return {
    at: Date.now(),
    totalSpicyTabs: tabs.length,
    loadedNormal: normal.filter(tab => !tab.discarded).length,
    discardedNormal: normal.filter(tab => !!tab.discarded).length,
    workerTabs: workers.length,
    loadedWorkers: workers.filter(tab => !tab.discarded).length
  };
}

function tabsSendMessage(tabId, message) {
  return new Promise(resolve => {
    try {
      chrome.tabs.sendMessage(tabId, message, response => {
        if (chrome.runtime.lastError) resolve(null);
        else resolve(response || null);
      });
    } catch {
      resolve(null);
    }
  });
}

function tabsSendMessageWithTimeout(tabId, message, timeoutMs = 10000) {
  return new Promise(resolve => {
    let settled = false;
    const finish = value => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => finish({ __dsTimeout: true }), Math.max(500, Number(timeoutMs) || 10000));
    tabsSendMessage(tabId, message).then(finish).catch(() => finish(null));
  });
}

// Re-read durable preferences and current URL at the mutation boundary.
// No page signal or temporary tab ID can grant or remove protection.
async function dsqCheckDestructiveTabOperation(tabId) {
  const ids = await dsqReadProtectedConversations();
  if (ids === null) return { ok: false, protected: true, protectionReason: "preferences-unavailable", error: "Protected conversation preferences unavailable" };
  if (!ids.size) return { ok: true };
  const tab = await tabsGet(tabId);
  if (!tab || (!tab.url && !tab.pendingUrl)) return { ok: false, protected: true, error: "Tab identity unavailable" };
  if (dsqProtectedConversationMatches(tab, ids)) return { ok: false, protected: true, protectionReason: "conversation", error: "Protected conversation" };
  return { ok: true };
}

// Automatic cleanup revalidates the current tab and durable protection together.
// Explicit helper shutdown still uses the original mutation guard.
async function dsqCheckAutomaticTabOperation(tabId,{discard=false,allowActive=false,expectedTab=null,keeperTab=null,activityChecked=false}={}) {
  const [ids,current,keeper]=await Promise.all([dsqReadProtectedConversations(),tabsGet(tabId),keeperTab ? tabsGet(keeperTab.id) : null]);
  if(ids===null)return {ok:false,protected:true,protectionReason:"preferences-unavailable",error:"Protected conversation preferences unavailable"};
  if(!current||(!current.url&&!current.pendingUrl))return {ok:false,protected:true,error:"Tab identity unavailable"};
  // Reject changed URLs, pending navigations and recent browser activity.
  // A scan's tab ID alone is not sufficient authorization to clean up a tab.
  const sameSnapshot = (actual, expected) => !!actual && Number(actual.id) === Number(expected.id) &&
    (actual.url || "") === (expected.url || "") && (actual.pendingUrl || "") === (expected.pendingUrl || "") &&
    (actual.active === expected.active) && (actual.discarded === expected.discarded) &&
    (!Number.isFinite(expected.lastAccessed) || (Number.isFinite(actual.lastAccessed) && actual.lastAccessed <= expected.lastAccessed));
  if ((expectedTab && !sameSnapshot(current, expectedTab)) || (keeperTab && !sameSnapshot(keeper, keeperTab)) ||
      (current.pendingUrl && current.pendingUrl !== current.url) || (keeper?.pendingUrl && keeper.pendingUrl !== keeper.url)) return {ok:false,protected:true,protectionReason:"tab-changed",error:"Tab changed since cleanup scan"};
  if(dsqProtectedConversationMatches(current,ids))return {ok:false,protected:true,protectionReason:"conversation",error:"Protected conversation"};
  if(current.active&&(discard||!allowActive))return {ok:false,protected:true,protectionReason:"active",error:"Active tabs cannot be discarded automatically"};
  if(current.pinned)return {ok:false,protected:true,protectionReason:"pinned",error:"Pinned tab protected"};
  if(current.audible)return {ok:false,protected:true,protectionReason:"audible",error:"Audible tab protected"};
  if(discard&&current.autoDiscardable===false)return {ok:false,protected:true,protectionReason:"browser-nondiscardable",error:"Browser marked tab non-discardable"};
  if(
    (typeof isDedicatedWorkerTab==="function"&&isDedicatedWorkerTab(current))||dsqReadWorkProtected(current)||
    (typeof dsqChatExportTabProtected==="function"&&dsqChatExportTabProtected(current))||
    (typeof dsqLorebookImportTabProtected==="function"&&dsqLorebookImportTabProtected(current)))return {ok:false,protected:true,protectionReason:"work-or-tab-state",error:"Current tab state prevents automatic cleanup"};
  // Native creator forms can contain unsaved edits even without a QoL job.
  // Do not automatically unload, close or reload these routes.
  let path = "";
  try { path = new URL(current.url).pathname.replace(/^\/[a-z]{2}(?:-[a-z0-9]{2,8})?\//i,"/"); } catch {}
  if (!current.discarded && /^(?:\/(?:chatbot|lorebook|rulebook|persona|group)\/(?:create|edit)(?:\/|$)|\/(?:chatbot|lorebook|rulebook|persona|group)\/[^/]+\/edit(?:\/|$))/i.test(path)) {
    return {ok:false,protected:true,protectionReason:"creation-editor",error:"Native creation or editor page may contain unsaved changes"};
  }
  // Probe all loaded chat routes (including a new, unsaved conversation), immediately before cleanup.
  // A missing runtime response is not permission to discard or close a live chat.
  if(!activityChecked&&!current.discarded&&/^\/chat\/[^/]+/i.test(path)){
    const evidence=await tabsSendMessageWithTimeout(tabId,{type:"DSQ_CLEANUP_ACTIVITY_CHECK"},1200);
    if(!evidence?.ok||evidence.url!==current.url||!evidence.ready||evidence.protectedWork!==false||evidence.draft!==false){
      const reason=evidence?.ok&&evidence.url===current.url&&evidence.protectedWork===true?"observed-chat-work":evidence?.ok&&evidence.url===current.url&&evidence.draft===true?"unsent-draft":"activity-unconfirmed";
      return {ok:false,protected:true,protectionReason:reason,error:"Live chat activity or draft safety unconfirmed"};
    }
    // Re-read durable protection and tab identity after the asynchronous probe.
    return dsqCheckAutomaticTabOperation(tabId,{discard,allowActive,expectedTab:expectedTab||current,keeperTab,activityChecked:true});
  }
  return {ok:true};
}
let dsqDiscardOrdinal=0;
async function tabsDiscard(tabId,{allowActive=false,expectedTab=null,source="unknown"}={}) {
  const ordinal=++dsqDiscardOrdinal;
  const meta={source:["manual","idle","low-memory"].includes(source)?source:"unknown",operationOrdinal:ordinal};
  const trace=(action,extra={})=>qolBackgroundTrace("tab-lifecycle","pc-protection",{action,...meta,...extra},{critical:true});
  const permission = await dsqCheckAutomaticTabOperation(tabId,{discard:true,allowActive,expectedTab});
  trace("discard-eligibility",{eligible:!!permission.ok,reason:permission.protectionReason||(permission.ok?"eligible":"unavailable")});
  if(!permission.ok)return permission;
  return new Promise(resolve=>{
    let settled=false,processing=false;
    const finish=(result,reason)=>{
      if(settled)return;settled=true;clearTimeout(timer);
      trace("discard-result",{confirmed:result.ok,reason,apiError:!result.ok,durationMs:Math.max(0,Date.now()-started)});
      resolve(result);
    };
    const started=Date.now();
    const timer=setTimeout(()=>finish({ok:false,error:"Browser discard acknowledgement timed out"},"api-timeout"),15000);
    if(typeof chrome.tabs.discard!=="function"){finish({ok:false,error:"tabs.discard unavailable"},"api-unavailable");return;}
    trace("discard-attempt");
    const returned=async(tab,error="")=>{
      if(processing||settled)return;processing=true;
      const confirmedTab=!error&&(tab?.discarded===true?tab:await tabsGet(tabId).catch(()=>null));
      const confirmed=!!confirmedTab&&confirmedTab.id===tabId&&confirmedTab.discarded===true;
      finish({ok:confirmed,tab:confirmedTab||null,error:error||(!confirmed?"Browser did not confirm discard":"")},confirmed?"browser-discarded":error?"api-rejected":"state-not-confirmed");
    };
    try{
      const pending=chrome.tabs.discard(tabId,tab=>{const error=chrome.runtime.lastError?.message||"";void returned(tab,error);});
      if(pending?.then)pending.then(tab=>returned(tab),()=>returned(null,"Browser discard rejected"));
    }catch{finish({ok:false,error:"Browser discard call failed"},"api-exception");}
  });
}

async function tabsReload(tabId, reloadProperties = {}) {
  const permission = await dsqCheckDestructiveTabOperation(tabId);
  if (!permission.ok) return permission;
  return new Promise(resolve => {
    if (typeof chrome.tabs?.reload !== "function") {
      resolve({ ok: false, error: "tabs.reload is not available in this browser" });
      return;
    }
    try {
      chrome.tabs.reload(tabId, reloadProperties, () => {
        const error = chrome.runtime.lastError?.message || "";
        resolve({ ok: !error, error });
      });
    } catch (error) {
      resolve({ ok: false, error: error?.message || String(error) });
    }
  });
}

async function tabsRemove(tabId,{automatic=false,allowActive=false,expectedTab=null,keeperTab=null,protectPinned=false}={}) {
  const permission = automatic ? await dsqCheckAutomaticTabOperation(tabId,{allowActive,expectedTab,keeperTab}) : await dsqCheckDestructiveTabOperation(tabId);
  if (!permission.ok) return permission;
  if (!automatic && expectedTab) {
    const current = await tabsGet(tabId);
    if (!current || current.url !== expectedTab.url || current.windowId !== expectedTab.windowId ||
        (current.pendingUrl && current.pendingUrl !== current.url) || (protectPinned && current.pinned))
      return {ok:false,error:"Tab changed since cleanup confirmation."};
  }
  return new Promise(resolve => {
    chrome.tabs.remove(tabId, () => {
      const error = chrome.runtime.lastError?.message || "";
      resolve({ ok: !error, error });
    });
  });
}

async function tabsUpdate(tabId, updateProperties) {
  if (Object.hasOwn(updateProperties || {}, "url")) {
    const permission = await dsqCheckDestructiveTabOperation(tabId);
    if (!permission.ok) return permission;
  }
  return new Promise(resolve => {
    chrome.tabs.update(tabId, updateProperties, tab => {
      const error = chrome.runtime.lastError?.message || "";
      resolve({ ok: !!tab && !error, tab: tab || null, error });
    });
  });
}

function tabsCreate(createProperties) {
  return new Promise(resolve => {
    if (typeof chrome.tabs?.create !== "function") {
      resolve({ ok: false, error: "tabs.create is not available" });
      return;
    }
    chrome.tabs.create(createProperties, tab => {
      const error = chrome.runtime.lastError?.message || "";
      resolve({ ok: !!tab && !error, tab: tab || null, error });
    });
  });
}

function windowsCreate(createData) {
  return new Promise(resolve => {
    if (typeof chrome.windows?.create !== "function") {
      resolve({ ok: false, error: "windows.create is not available" });
      return;
    }
    chrome.windows.create(createData, window => {
      const error = chrome.runtime.lastError?.message || "";
      resolve({ ok: !!window && !error, window: window || null, error });
    });
  });
}

function windowsUpdate(windowId, updateInfo) {
  return new Promise(resolve => {
    if (!Number.isFinite(Number(windowId)) || typeof chrome.windows?.update !== "function") {
      resolve({ ok: false, error: "windows.update is not available" });
      return;
    }

    chrome.windows.update(Number(windowId), updateInfo, window => {
      const error = chrome.runtime.lastError?.message || "";
      resolve({ ok: !!window && !error, window: window || null, error });
    });
  });
}

function scheduleCardTokenDiagWrite() {
  if (cardTokenDiagWriteTimer) return;
  cardTokenDiagWriteTimer = setTimeout(() => {
    cardTokenDiagWriteTimer = null;
    try { chrome.storage.local.set({ [CARD_TOKEN_DIAG_KEY]: { ...cardTokenDiag } }, () => void chrome.runtime.lastError); } catch {}
  }, 1200);
}

function recordCardTokenFetch(status, extra = {}) {
  cardTokenDiag.requests += status === "start" ? 1 : 0;
  if (status === "success") cardTokenDiag.successes += 1;
  if (status === "timeout") cardTokenDiag.timeouts += 1;
  if (status === "parse-failure") cardTokenDiag.parseFailures += 1;
  if (status === "network-failure") cardTokenDiag.networkFailures += 1;
  const http = Number(extra.httpStatus || 0);
  if (status === "http") {
    if (http === 401) cardTokenDiag.http401 += 1;
    else if (http === 403) cardTokenDiag.http403 += 1;
    else if (http === 404) cardTokenDiag.http404 += 1;
    else if (http === 429) cardTokenDiag.http429 += 1;
    else cardTokenDiag.httpOther += 1;
  }
  if (status === "start") {
    if (extra.authProvided) cardTokenDiag.authProvided += 1;
    else cardTokenDiag.authMissing += 1;
    if (extra.authSource === "indexeddb") cardTokenDiag.indexedDbAuth += 1;
    else if (extra.authSource && extra.authSource !== "none") cardTokenDiag.storageAuth += 1;
  }
  if (status !== "start") {
    cardTokenDiag.lastStatus = String(status || "unknown");
    cardTokenDiag.lastHttpStatus = http;
    cardTokenDiag.lastElapsedMs = Math.max(0, Math.round(Number(extra.elapsedMs || 0)));
    cardTokenDiag.lastAt = Date.now();
  }
  scheduleCardTokenDiagWrite();
}

async function fetchCardTokenCharacter(message) {
  const botId = String(message?.botId || "").trim().toLowerCase();
  if (!/^[0-9a-f]{8}-[0-9a-f-]{20,}$/i.test(botId)) return { ok: false, status: "invalid-id" };
  const authToken = String(message?.authToken || "").trim();
  const guestUserId = String(message?.guestUserId || "").trim();
  const authSource = String(message?.authSource || (authToken ? "storage" : "none"));
  recordCardTokenFetch("start", { authProvided: !!authToken, authSource });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CARD_TOKEN_TIMEOUT_MS);
  const started = Date.now();
  const network = qolBackgroundNetworkStart("card-token-info", "GET", `${CARD_TOKEN_API_BASE}${encodeURIComponent(botId)}`, { transport: "background" });
  const headers = { Accept: "application/json", "x-app-id": "spicychat" };
  if (authToken && authToken.length < 12000) headers.Authorization = `Bearer ${authToken}`;
  if (/^[0-9a-f-]{20,}$/i.test(guestUserId)) headers["x-guest-userid"] = guestUserId;
  try {
    const response = await fetch(`${CARD_TOKEN_API_BASE}${encodeURIComponent(botId)}`, {
      method: "GET",
      cache: "no-store",
      credentials: "include",
      headers,
      signal: controller.signal
    });
    const elapsedMs = Date.now() - started;
    if (!response.ok) {
      qolBackgroundNetworkEnd(network, { status: response.status, ok: false, outcome: "http" });
      recordCardTokenFetch("http", { httpStatus: response.status, elapsedMs });
      return { ok: false, status: "http", httpStatus: response.status, elapsedMs };
    }
    let data;
    try { data = await response.json(); }
    catch (error) {
      qolBackgroundNetworkEnd(network, { status: response.status, ok: false, outcome: "parse-failure" });
      recordCardTokenFetch("parse-failure", { elapsedMs });
      return { ok: false, status: "parse-failure", elapsedMs, error: error?.message || String(error) };
    }
    qolBackgroundNetworkEnd(network, { status: response.status, ok: true, outcome: "success" });
    recordCardTokenFetch("success", { httpStatus: response.status, elapsedMs });
    return { ok: true, status: "success", httpStatus: response.status, elapsedMs, data };
  } catch (error) {
    qolBackgroundNetworkEnd(network, { status: 0, ok: false, outcome: error?.name === "AbortError" ? "timeout" : "network-failure" });
    const elapsedMs = Date.now() - started;
    if (error?.name === "AbortError") {
      recordCardTokenFetch("timeout", { elapsedMs });
      return { ok: false, status: "timeout", elapsedMs };
    }
    recordCardTokenFetch("network-failure", { elapsedMs });
    return { ok: false, status: "network-failure", elapsedMs, error: error?.message || String(error) };
  } finally {
    clearTimeout(timer);
  }
}

function recordCardTokenBridge(message) {
  cardTokenDiag.mainWorldRequests += 1;
  const raw = String(message?.status || "failed");
  const status = /^(success|http|timeout|bridge-timeout|bridge-unavailable|bridge-dispatch-failure|network-failure|parse-failure|auth-unavailable|invalid-response|failed)$/.test(raw) ? raw : "other-failure";
  if (status === "success") cardTokenDiag.mainWorldSuccesses += 1;
  else {
    cardTokenDiag.mainWorldFailures += 1;
    const http = Number(message?.httpStatus || 0);
    const category = http >= 400 && http <= 599 ? "HTTP " + http : status;
    const counts = cardTokenDiag.mainWorldFailureReasons || (cardTokenDiag.mainWorldFailureReasons = {});
    counts[category] = (counts[category] || 0) + 1;
    cardTokenDiag.mainWorldLastFailure = category;
  }
  if (String(message?.authSource || "") === "captured-main-world") cardTokenDiag.mainWorldCapturedAuth += 1;
  cardTokenDiag.lastStatus = `main-${status}`;
  cardTokenDiag.lastHttpStatus = Number(message?.httpStatus || 0);
  cardTokenDiag.lastElapsedMs = Math.max(0, Math.round(Number(message?.elapsedMs || 0)));
  cardTokenDiag.lastAt = Date.now();
  scheduleCardTokenDiagWrite();
  return { ok: true };
}

function isSpicyChatUrl(url) {
  try {
    const parsed = new URL(url || "");
    return parsed.protocol === "https:" && (
      parsed.hostname === "spicychat.ai" ||
      parsed.hostname === "www.spicychat.ai"
    );
  } catch {
    return false;
  }
}

function autoAfkScopeForUrl(url) {
  if (!isSpicyChatUrl(url)) return null;

  try {
    const pathname = new URL(url).pathname.replace(/\/+$/, "") || "/";

    if (/^\/chat\/[^/]+/i.test(pathname)) return "chat";
    if (pathname === "/") return "home";

    if (
      /^\/profile(?:\/|$)/i.test(pathname) ||
      /^\/users?(?:\/|$)/i.test(pathname) ||
      /^\/creator(?:\/|$)/i.test(pathname) ||
      /^\/chatbot\/(?!create(?:\/|$))[^/]+/i.test(pathname) ||
      /^\/character(?:s)?(?:\/|$)/i.test(pathname)
    ) {
      return "profile";
    }
  } catch {}

  return null;
}

function autoAfkApplies(url, settings) {
  const scope = autoAfkScopeForUrl(url);
  const noExplicitScope = settings?.autoAfkEnabled === true &&
    settings.autoAfkChats === false && !settings.autoAfkHome && !settings.autoAfkProfiles;
  // Auto-AFK should never be silently "on but monitoring nothing". Older
  // installs can carry all-false scope values from the pre-granular defaults;
  // in that legacy state, chat pages remain the safe/default target.
  if (scope === "chat") return settings.autoAfkChats !== false || noExplicitScope;
  if (scope === "home") return !!settings.autoAfkHome;
  if (scope === "profile") return !!settings.autoAfkProfiles;
  return false;
}

function duplicateTabApplies(url, settings) {
  const scope = autoAfkScopeForUrl(url);
  if (scope === "chat") return settings.duplicateTabChats !== false;
  if (scope === "home") return !!settings.duplicateTabHome;
  if (scope === "profile") return !!settings.duplicateTabProfiles;
  return false;
}

function duplicateTabKey(url, settings) {
  if (!duplicateTabApplies(url, settings)) return "";

  try {
    const parsed = new URL(url);
    const scope = autoAfkScopeForUrl(url);
    const pathname = parsed.pathname.replace(/\/+$/, "") || "/";

    // Hash fragments are client-side position/state, not a different SpicyChat page.
    // Keep query parameters because SpicyChat can use them for meaningful page state.
    return `${scope}:${pathname}${parsed.search}`;
  } catch {
    return "";
  }
}

async function getDuplicateTabSettings() {
  const result = await storageGet(["settings"]);
  return {
    ...DUPLICATE_TAB_DEFAULTS,
    ...(result.settings || {})
  };
}

function duplicateKeeperForGroup(group, initiatorTabId = null, keepMode = "new") {
  const tabs = Array.isArray(group) ? group.filter(tab => tab?.id) : [];
  if (!tabs.length) return null;

  // Pinned tabs are deliberately never auto-closed, so prefer one as the keeper
  // before applying the normal duplicate strategy.
  const pinned = tabs.filter(tab => tab.pinned);
  if (pinned.length) {
    const activePinned = pinned.find(tab => tab.active);
    return activePinned || pinned.sort((a, b) => Number(b.lastAccessed || 0) - Number(a.lastAccessed || 0))[0];
  }

  const initiator = initiatorTabId
    ? tabs.find(tab => Number(tab.id) === Number(initiatorTabId))
    : null;

  if (initiator && keepMode === "new") return initiator;

  if (initiator && keepMode === "existing") {
    const alternatives = tabs.filter(tab => Number(tab.id) !== Number(initiatorTabId));
    if (alternatives.length) {
      const activeExisting = alternatives.find(tab => tab.active);
      return activeExisting || alternatives.sort((a, b) => Number(b.lastAccessed || 0) - Number(a.lastAccessed || 0))[0];
    }
  }

  const active = tabs.find(tab => tab.active);
  if (active) return active;
  return tabs.sort((a, b) => Number(b.lastAccessed || 0) - Number(a.lastAccessed || 0))[0];
}

async function focusDuplicateKeeper(tab) {
  if (!tab?.id) return;
  if (Number.isFinite(Number(tab.windowId))) await windowsUpdate(tab.windowId, { focused: true });
  await tabsUpdate(tab.id, { active: true });
}

async function writeDuplicateTabStatus(status) {
  try {
    await storageSet({ [DUPLICATE_TAB_STATUS_KEY]: status });
  } catch {}
}

// Counts only; never send URLs, tab IDs, preference contents or errors.
function dsqCleanupDiagnostics(feature) {
  const started = Date.now(), checked = new Set(), eligible = new Set(), cleaned = new Set(), discarded = new Set(), closed = new Set(), failed = new Set(), skips = new Map();
  let preferencesAvailable = null, inventoryAvailable = null;
  const observeInventory = available => {inventoryAvailable=available;};
  const observePreferences = ids => { if (preferencesAvailable !== false) preferencesAvailable = ids instanceof Set; };
  function skip(tab, ids, result, forcedReason) {
    const key = tab?.id;
    if (!key) return;
    let reason = 'other';
    if (forcedReason) reason = forcedReason;
    else if (result?.protectionReason === 'preferences-unavailable' || ids === null) { reason = 'preferencesUnavailableSkipped'; preferencesAvailable = false; }
    else if (result?.protectionReason === 'tab-changed') reason = 'tabChangedSkipped';
    else if (result?.protectionReason === 'creation-editor') reason = 'creationEditorSkipped';
    else if (result?.protectionReason === 'activity-unconfirmed') reason = 'activityUnconfirmedSkipped';
    else if (result?.protectionReason === 'unsent-draft') reason = 'unsentDraftSkipped';
    else if (result?.protectionReason === 'observed-chat-work') reason = 'observedChatWorkSkipped';
    else if (tab.pinned) reason = 'pinnedSkipped';
    else if (tab.active) reason = 'activeSkipped';
    else if (tab.audible) reason = 'audibleSkipped';
    else if (tab.autoDiscardable === false) reason = 'browserNonDiscardableSkipped';
    else if (result?.protectionReason === 'conversation' || (ids instanceof Set && dsqProtectedConversationMatches(tab,ids))) reason = 'conversationProtectedSkipped';
    else if ((typeof isDedicatedWorkerTab === "function" && isDedicatedWorkerTab(tab)) || dsqReadWorkProtected(tab) || (typeof dsqChatExportTabProtected === "function" && dsqChatExportTabProtected(tab)) || (typeof dsqLorebookImportTabProtected === "function" && dsqLorebookImportTabProtected(tab))) reason = 'workProtectedSkipped';
    skips.set(key,reason);
  }
  function finish(outcome) {
    if (outcome === "disabled") return; // No scan took place.
    const unknownInventory = inventoryAvailable===false || (outcome==='failed' && inventoryAvailable===null && !checked.size);
    const count = reason => unknownInventory?null:[...skips.values()].filter(v=>v===reason).length;
    const size = set => unknownInventory?null:set.size;
    try { qolBackgroundTrace('feature-event',feature,{
      event:'scan-summary', checked:size(checked), eligible:size(eligible), cleaned:size(cleaned),
      discarded:size(discarded), closed:size(closed), protected:size(skips), failed:size(failed),
      creationEditorSkipped:count('creationEditorSkipped'), activeSkipped:count('activeSkipped'), audibleSkipped:count('audibleSkipped'), browserNonDiscardableSkipped:count('browserNonDiscardableSkipped'), otherSkipped:count('other'), pinnedSkipped:count('pinnedSkipped'), conversationProtectedSkipped:count('conversationProtectedSkipped'),
      workProtectedSkipped:count('workProtectedSkipped'), preferencesUnavailableSkipped:count('preferencesUnavailableSkipped'), tabChangedSkipped:count('tabChangedSkipped'),
      activityUnconfirmedSkipped:count('activityUnconfirmedSkipped'), unsentDraftSkipped:count('unsentDraftSkipped'), observedChatWorkSkipped:count('observedChatWorkSkipped'),
      preferencesAvailable, durationMs:Math.max(0,Date.now()-started), outcome:inventoryAvailable===false?"inventory-unavailable":outcome
    },{critical:true}); } catch {}
  }
  return {checked,eligible,cleaned,discarded,closed,failed,skip,observePreferences,observeInventory,finish,reasonCounts:()=>Object.fromEntries([...new Set(skips.values())].map(reason=>[reason,[...skips.values()].filter(v=>v===reason).length]))};
}

async function runDuplicateTabScan(options = {}) {
  const diag = dsqCleanupDiagnostics("duplicate-tabs");
  let outcome = "failed";
  try {
  const settings = await getDuplicateTabSettings();
  const summary = {
    at: Date.now(),
    enabled: settings.enabled !== false && !!settings.duplicateTabGuardEnabled,
    checked: 0,
    groups: 0,
    duplicates: 0,
    closed: 0,
    protected: 0,
    failed: 0,
    focusedExisting: 0,
    keepMode: settings.duplicateTabKeepMode === "existing" ? "existing" : "new",
    errors: []
  };

  if (!summary.enabled) {
    await writeDuplicateTabStatus(summary);
    outcome = "disabled"; return summary;
  }

  const tabs = await tabsQuery({
    url: ["https://spicychat.ai/*", "https://www.spicychat.ai/*"]
  },diag.observeInventory);
  const protectedIds = await dsqReadProtectedConversations();
  diag.observePreferences(protectedIds);
  const groups = new Map();

  for (const tab of tabs) {
    if (!tab?.id) continue;
    if (isDedicatedWorkerTab(tab) || tabCleanupWorkerTabIds.has(Number(tab.id)) || quickDislikeWorkerTabIds.has(Number(tab.id)) || quickLessLikeWorkerTabIds.has(Number(tab.id)) || botStatusWorkerTabIds.has(Number(tab.id)) || listingRefillWorkerTabIds.has(Number(tab.id)) || isQuickDislikeWorkerUrl(tab.url || tab.pendingUrl) || isQuickLessLikeWorkerUrl(tab.url || tab.pendingUrl) || isBotStatusWorkerUrl(tab.url || tab.pendingUrl) || isListingRefillWorkerUrl(tab.url || tab.pendingUrl)) {diag.checked.add(tab.id);diag.skip(tab,protectedIds,null,"workProtectedSkipped");continue;}
    const key = duplicateTabKey(tab.url || tab.pendingUrl, settings);
    if (!key) continue;
    summary.checked += 1; diag.checked.add(tab.id);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(tab);
  }

  const initiatorTabId = Number(options.initiatorTabId) || null;
  let keeperToFocus = null;
  let initiatorWasClosed = false;

  for (const group of groups.values()) {
    if (group.length < 2) continue;
    summary.groups += 1;
    summary.duplicates += group.length - 1;

    // Automatic catches use the configured keep-new / keep-existing strategy.
    // Pinned tabs still win regardless of that preference.
    const keeper = duplicateKeeperForGroup(group, initiatorTabId && group.some(tab => Number(tab.id) === initiatorTabId) ? initiatorTabId : null, settings.duplicateTabKeepMode === "existing" ? "existing" : "new");
    if (!keeper?.id) continue;

    for (const tab of group) {
      if (!tab?.id || Number(tab.id) === Number(keeper.id)) continue;

      // Never auto-close pinned tabs. If multiple pinned copies exist, report them
      // as protected and leave the user's deliberate browser state alone.
      if (tab.pinned || dsqProtectedConversationMatches(tab, protectedIds)) {
        summary.protected += 1; diag.skip(tab,protectedIds);
        continue;
      }

      const current=await tabsGet(tab.id);
      if(!current || current.pinned || isDedicatedWorkerTab(current) || dsqReadWorkProtected(current) || dsqProtectedConversationMatches(current, protectedIds)) {summary.protected += 1;diag.skip(current || tab,protectedIds);continue;}
      diag.eligible.add(tab.id);
      const result = await tabsRemove(tab.id,{automatic:true,allowActive:true,expectedTab:tab,keeperTab:keeper});
      if (result.ok) {
        summary.closed += 1; diag.cleaned.add(tab.id); diag.closed.add(tab.id);
        await removeAutoAfkActivity(tab.id);
        if (initiatorTabId && Number(tab.id) === initiatorTabId) {
          initiatorWasClosed = true;
          keeperToFocus = keeper;
        }
      } else if (result.protected) {
        summary.protected += 1; diag.skip(current,protectedIds,result);
      } else {
        summary.failed += 1; diag.failed.add(tab.id);
        if (result.error && summary.errors.length < 3) summary.errors.push(result.error);
      }
    }
  }

  if (initiatorWasClosed && keeperToFocus && options.focusExisting !== false && settings.duplicateTabFocusExisting !== false) {
    await focusDuplicateKeeper(keeperToFocus);
    summary.focusedExisting = 1;
  }

  await writeDuplicateTabStatus(summary);
  outcome = summary.failed ? "partial" : "completed"; return summary;
  } finally { diag.finish(outcome); }
}

// Persona Manager's existing read-only helper protocol. One bounded editor
// reader at a time, in the caller's browser/container, with no native writes.
let personaSnapshotInFlight = false;
function personaSnapshotSender(sender, allowCreate = false) {
  try {
    const u = new URL(sender?.url || sender?.tab?.url || "");
    if (!sender?.tab?.id || sender.frameId > 0 || !isSpicyChatUrl(u.href) || u.port || u.username || u.password || !(/^\/personas(?:\/edit\/[0-9a-f-]{36})?\/?$/i.test(u.pathname) || (allowCreate && /^\/personas\/create\/?$/i.test(u.pathname))) || u.searchParams.has("dsPersonaRefresh")) return null;
    return u;
  } catch { return null; }
}
// Observe attachment hydration in the existing helper only. A list badge
// may extend the settling window; it never supplies an editor association.
function personaAttachmentSettle(previous, observed, expected, now) {
  const value = observed || {status: "unavailable"};
  const signature = JSON.stringify([value.status, value.name || "", value.id || "", value.reason || ""]);
  const same = previous?.signature === signature;
  const first = same ? previous.first : now;
  const samples = same ? previous.samples + 1 : 1;
  const conflict = expected?.status === "attached" && (value.status !== "attached" || !!(expected.name && value.name && expected.name !== value.name));
  const stable = samples >= 3 && now - first >= 1800;
  const resolved = stable && !conflict && (value.status === "attached" || value.status === "none");
  return { signature, first, samples, resolved, conflict, value };
}
async function runPersonaRenderedSnapshotWorker(message, sender) {
  const caller = personaSnapshotSender(sender);
  const id = String(message?.personaId || "");
  if (!caller || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return {ok:false,status:"invalid-source"};
  if (personaSnapshotInFlight) return {ok:false,status:"busy"};
  if (!chrome.tabs?.create || !chrome.tabs?.sendMessage) return {ok:false,status:"unavailable"};
  personaSnapshotInFlight = true;
  let helperId = 0;
  const target = new URL(`/personas/edit/${id}?dsPersonaRefresh=1`,caller.origin);
  const matches = tab => {
    try { const u = new URL(tab?.url || tab?.pendingUrl || ""); return u.origin === target.origin && u.pathname.replace(/\/$/, "") === target.pathname && u.searchParams.get("dsPersonaRefresh") === "1"; } catch { return false; }
  };
  const sourceCurrent = async () => {
    const tab = await tabsGet(sender.tab.id);
    try { const u = new URL(tab?.url || ""); return u.origin === caller.origin && u.pathname === caller.pathname && tab.cookieStoreId === sender.tab.cookieStoreId && !!tab.incognito === !!sender.tab.incognito; } catch { return false; }
  };
  try {
    if (!await sourceCurrent()) return {ok:false,status:"source-changed"};
    const props = {url:target.href,active:false,windowId:sender.tab.windowId};
    if (sender.tab.cookieStoreId) props.cookieStoreId = sender.tab.cookieStoreId;
    const created = await tabsCreate(props);
    if (!created.ok || !created.tab?.id) return {ok:false,status:"unavailable"};
    helperId = created.tab.id;
    personaRefreshWorkerTabIds.add(helperId);
    const deadline = Date.now() + 18000;
    let firstFormAt = null, states = {}, formSignature = null, formSince = 0;
    while (Date.now() < deadline) {
      if (!await sourceCurrent()) return {ok:false,status:"source-changed"};
      const tab = await tabsGet(helperId);
      if (!tab || tab.active || tab.cookieStoreId !== sender.tab.cookieStoreId || !!tab.incognito !== !!sender.tab.incognito) return {ok:false,status:"helper-changed"};
      if (matches(tab)) {
        const response = await tabsSendMessageWithTimeout(helperId,{type:"DS_PERSONA_RENDERED_SNAPSHOT_READ",personaId:id},1200);
        if (response?.ok && response.persona?.id === id && typeof response.persona.highlights === "string" && String(response.persona.name || "").trim()) {
          const now = Date.now();
          const persona = response.persona;
          if (firstFormAt === null) firstFormAt = now;
          const signature = JSON.stringify([persona.name, persona.highlights, persona.avatar || ""]);
          if (signature !== formSignature) { formSignature = signature; formSince = now; }
          for (const kind of ["lorebook", "rulebook"]) {
            states[kind] = personaAttachmentSettle(states[kind], persona[`${kind}Attachment`], message.listEvidence?.[kind], now);
          }
          const formStable = now - formSince >= 1800;
          const ready = formStable && Object.values(states).every(state => state.resolved);
          const boundedEnd = now - firstFormAt >= 6500 || now + 700 >= deadline;
          if (ready || boundedEnd) {
            const finalTab = await tabsGet(helperId);
            if (!await sourceCurrent() || !matches(finalTab) || finalTab.active || finalTab.cookieStoreId !== sender.tab.cookieStoreId || !!finalTab.incognito !== !!sender.tab.incognito) return {ok:false,status:"source-changed"};
            // Keep observed editor state even when it disagrees with the list.
            // Mark unresolved/unstable evidence incomplete, rather than guessing.
            persona.editorObservation = {schemaVersion:1, kind:"rendered-editor", personaId:id, hydrated:formStable, stableForMs:now-formSince};
            for (const kind of ["lorebook", "rulebook"]) {
              const state = states[kind];
              persona[`${kind}Attachment`] = {...state.value,
                readiness: state.resolved && formStable ? "settled-observation" : state.conflict ? "list-conflict-unresolved" : "settling-timeout",
                samples: state.samples, stableForMs: now - state.first};
            }
            for (const kind of ["lorebook", "rulebook"]) {
              const a = persona[`${kind}Attachment`];
              try { qolBackgroundTrace('feature-event','persona-backup',{
                event:'attachment-readiness', attachmentKind:kind,
                attachmentStatus:['attached','none','unavailable','unknown'].includes(a.status)?a.status:'unknown',
                readiness:a.readiness, samples:a.samples, stableForMs:a.stableForMs
              },{critical:true}); } catch {}
            }
            return response;
          }
        } else {
          // A missing response breaks continuity of the observation window.
          states = {}; formSignature = null;
        }
      } else if (tab.status === "complete") return {ok:false,status:"editor-unavailable"};
      await new Promise(resolve=>setTimeout(resolve,Math.max(0,Math.min(deadline - Date.now(), firstFormAt === null ? 350 : 700))));
    }
    for (const kind of ["lorebook", "rulebook"]) {
      try { qolBackgroundTrace('feature-event','persona-backup',{
        event:'attachment-readiness',attachmentKind:kind,attachmentStatus:'unknown',readiness:'settling-timeout',
        samples:states[kind]?.samples??null,stableForMs:null
      },{critical:true}); } catch {}
    }
    return {ok:false,status:"editor-timeout"};
  } finally {
    try {
      if (helperId) {
        const tab = await tabsGet(helperId);
        // Do not close a helper the user took over or navigated elsewhere.
        if (tab && !tab.active && matches(tab)) await tabsRemove(helperId);
        personaRefreshWorkerTabIds.delete(helperId);
      }
    } finally { personaSnapshotInFlight = false; }
  }
}

// Fallback for the existing avatar reader: fixed image hosts and avatar paths,
// anonymous GET, no redirects, finite response size and time.
async function fetchPersonaImageDataUrl(raw, sender) {
  if (!personaSnapshotSender(sender, true)) return {ok:false,error:"Invalid source"};
  let url;
  try { url = new URL(String(raw || "")); } catch { return {ok:false,error:"Invalid image URL"}; }
  if (url.protocol !== "https:" || !["cdn.nd-api.com","spicychat.ai","www.spicychat.ai"].includes(url.hostname) || url.port || url.username || url.password || url.hash || !/^\/avatars\/[A-Za-z0-9._/-]{1,250}\.(png|jpe?g|webp)$/i.test(url.pathname) || url.pathname.includes("..") || (url.search && !/^\?class=avatar\d{2,4}x\d{2,4}$/.test(url.search))) return {ok:false,error:"Unsupported image URL"};
  const ctrl = new AbortController(), timer = setTimeout(()=>ctrl.abort(),9000), max = 4*1024*1024;
  try {
    const response = await fetch(url.href,{credentials:"omit",redirect:"error",referrerPolicy:"no-referrer",cache:"no-store",signal:ctrl.signal});
    const type = String(response.headers.get("content-type")||"").split(";")[0].trim().toLowerCase();
    if (!response.ok || !["image/png","image/jpeg","image/webp"].includes(type) || Number(response.headers.get("content-length")||0)>max || !response.body?.getReader) return {ok:false,error:"Image unavailable"};
    const reader=response.body.getReader(), chunks=[];let length=0;
    while(true){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>max){await reader.cancel();return {ok:false,error:"Image too large"};}chunks.push(value);}
    const bytes=new Uint8Array(length);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
    const valid=type==="image/png"?length>=8&&[137,80,78,71,13,10,26,10].every((n,i)=>bytes[i]===n):type==="image/jpeg"?length>=4&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255:length>=12&&String.fromCharCode(...bytes.subarray(0,4))==="RIFF"&&String.fromCharCode(...bytes.subarray(8,12))==="WEBP";
    if(!valid)return {ok:false,error:"Invalid image"};let binary="";for(let i=0;i<bytes.length;i+=0x6000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x6000));
    return {ok:true,dataUrl:`data:${type};base64,${btoa(binary)}`};
  } catch { return {ok:false,error:"Image unavailable"}; } finally { clearTimeout(timer); }
}
