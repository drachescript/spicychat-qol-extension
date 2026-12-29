"use strict";

(() => {
  const API_BASE = "https://syncqol.drache.uk";
  const STATE_KEY = "qolSyncStateV1";
  const AUTH_KEY = "qolSyncAuthV1";
  const DEVICE_PREFS_KEY = "qolSyncDevicePrefsV1";
  const GRANULAR_PREFIX = "dsSettingV1:";
  const INDEX_KEY = "dsSettingsIndexV1";
  const MIGRATION_KEY = "dsGranularSettingsV1";
  const REVISION_KEY = "dsSettingsRevisionV1";
  const ALARM_NAME = "ds-qol-account-sync-v1";
  const LIST_SETTLED_ALARM = "ds-qol-list-sync-settled-v1";
  const LIST_QUIET_UNTIL_KEY = "qolSyncListQuietUntilV1";
  // Per-device scheduled reconciliation. Local changes still sync after they settle.
  const DEFAULT_SYNC_INTERVAL_MINUTES = 720;
  const VALID_SYNC_INTERVAL_MINUTES = new Set([0, 30, 60, 180, 360, 720, 1440]);
  const PATCH_ALARM = "ds-qol-settings-pending-v1";
  const PATCH_KEY = "qolSyncPendingSettingsV1";
  const BACKOFF_KEY = "qolSyncBackoffV1";
  const DELAYS = new Set([2, 5, 15, 30, 60, 180, 720]);
  const delay = (value, fallback) => DELAYS.has(Number(value)) ? Number(value) : fallback;
  const nextUtcDay = t => (Math.floor(t / 86400000) + 1) * 86400000;
  const REQUEST_TIMEOUT_MS = 30000;
  const MAX_PUSH_KEYS = 20;
  const SCANNER_SYNC_CONFIG = "dsqScannerSyncConfigV1";
  const SCANNER_SYNC_STATUS = "dsqScannerSyncStatusV1";
  const SCANNER_SYNC_CACHE = "dsqScannerCloudCacheV1";
  const SCANNER_SYNC_ALARM = "dsq-private-scanner-sync-v1";
  const SCANNER_UPLOAD_ALARM = "dsq-private-scanner-upload-v1";
  const SCANNER_SCAN_CONFIG = "dsqIdleReadConfigV1";
  const SCANNER_JOB = "dsqSharedScannerJobV2";
  const SCANNER_RECEIPT = "dsqScannerVerifiedSessionV1";
  const SCANNER_ROLES = ["local","off","producer","receiver","both"];
  const scannerUpload = c => c?.role === "producer" || c?.role === "both";
  const scannerDownload = c => c?.role === "receiver" || c?.role === "both";
  const scannerSharing = c => scannerUpload(c) || scannerDownload(c);
  const scannerScope = k => typeof k === "string" && /^[a-f0-9]{64}$/.test(k);
  const scannerConfigMatches = (c,state) => scannerSharing(c) && scannerScope(c.scope) && c.cloudAccount===state.accountId && c.deviceId===state.deviceId;

  const LIST_LEDGER_KEY = "qolSyncListLedgerV1";
  const BLOCK_PROOF_KEY = "qolSyncBlockedRemovalProofsV1";
  const BLOCK_STATUS_KEY = "qolSyncBlockProtectionV1";
  const LIST_DATA_PREFIX = "qolDataV1_";
  const LIST_SHARDS = 32;
  const LIST_SOURCES = Object.freeze({
    blockedBots: { storage: "blockedBots", kind: "object" },
    favoriteBots: { storage: "favoriteBots", kind: "object" },
    laterBots: { storage: "laterBots", kind: "object" },
    notInterestedBots: { storage: "notInterestedBots", kind: "object" },
    openedChats: { storage: "openedChats", kind: "array" }
  });
  const LIST_NAMES = Object.keys(LIST_SOURCES);
  const VALID_LIST_MODES = new Set(["off", "two-way", "upload-only", "download-only"]);
  const expectedListWrites = new Map();


  let backoffCache = null;
  let syncChain = Promise.resolve();
  let activeSyncReceipt = null;
  const remoteExpectedWrites = new Map();

  function now() {
    return Date.now();
  }

  function randomUuid() {
    try {
      return crypto.randomUUID();
    } catch {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      const hex = [...bytes].map(v => v.toString(16).padStart(2, "0")).join("");
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    }
  }

  function normalizeState(value) {
    const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
    return {
      schemaVersion: 1,
      deviceId: String(source.deviceId || "").trim(),
      deviceCreatedAt: Math.max(0, Number(source.deviceCreatedAt || 0)),
      accountId: String(source.accountId || "").trim(),
      linkedAt: Math.max(0, Number(source.linkedAt || 0)),
      automatic: source.automatic !== false,
      paused: source.paused === true,
      lastRevision: Math.max(0, Number(source.lastRevision || 0)),
      lastListRevision: Math.max(0, Number(source.lastListRevision || 0)),
      lastSyncAt: Math.max(0, Number(source.lastSyncAt || 0)),
      lastSyncAttemptAt: Math.max(0, Number(source.lastSyncAttemptAt || 0)),
      lastLocalStorageRevision: Math.max(0, Number(source.lastLocalStorageRevision || 0)),
      lastError: String(source.lastError || "").slice(0, 500),
      lastErrorAt: Math.max(0, Number(source.lastErrorAt || 0)),
      lastStatus: String(source.lastStatus || "").slice(0, 80),
      lastReceipt: source.lastReceipt && typeof source.lastReceipt === "object"
        ? source.lastReceipt : null
    };
  }

  function normalizeAuth(value) {
    const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
    return {
      token: String(source.token || "").trim()
    };
  }

  const VALID_SYNC_MODES = new Set(["off", "two-way", "upload-only", "download-only", "manual"]);
  const MERGEABLE_SET_KEYS = new Set([
    "blockedWords", "blockedTags", "blockedCreators", "blockedBotIds", "blockedBotNames",
    "includeTags", "excludeTags", "notInterestedBotIds", "notInterestedBotNames"
  ]);

  function normalizeDevicePrefs(value, fallbackMode = "two-way") {
    const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
    const requestedMode = String(source.mode || fallbackMode || "two-way");
    const allowedKeys = Array.isArray(source.allowedKeys)
      ? [...new Set(source.allowedKeys.map(key => String(key || "").trim()).filter(Boolean))].sort()
      : null;
    const listModes = {};
    for (const name of LIST_NAMES) {
      const mode = String(source.listModes?.[name] || "off");
      listModes[name] = VALID_LIST_MODES.has(mode) ? mode : "off";
    }
    return {
      schemaVersion: 2,
      mode: VALID_SYNC_MODES.has(requestedMode) ? requestedMode : "two-way",
      syncIntervalMinutes: source.syncIntervalMinutes != null && VALID_SYNC_INTERVAL_MINUTES.has(Number(source.syncIntervalMinutes))
        ? Number(source.syncIntervalMinutes) : DEFAULT_SYNC_INTERVAL_MINUTES,
      allowedKeys,
      listModes,
      settingsUploadDelayMinutes: delay(source.settingsUploadDelayMinutes, 30),
      listUploadDelayMinutes: Object.fromEntries(LIST_NAMES.map(name => [name, delay(source.listUploadDelayMinutes?.[name], name === "blockedBots" ? 2 : 60)])),
      scopes: Array.isArray(source.scopes) ? [...new Set(source.scopes.map(scope => String(scope || "").trim()).filter(Boolean))] : [],
      fullDownloadNeeded: source.fullDownloadNeeded === true,
      fullUploadNeeded: source.fullUploadNeeded === true
    };
  }

  function allowedKeySet(prefs) {
    return Array.isArray(prefs?.allowedKeys) ? new Set(prefs.allowedKeys) : null;
  }

  function keyAllowed(prefs, key) {
    // RP Intelligence evidence, permissions and unfinished samples are local only.
    if (/^(?:dsSettingV1:)?dsqRp(?:Config|Evidence|Stage)V1:/.test(String(key))) return false;
    if (/^(?:dsqPersona(?:Library|Inbox|Consent|AutoDevices|Image)\w*|qolPrivatePersonaLibraryV1_)/.test(String(key))) return false;
    if (String(key).startsWith("qolPrivateForYouV1_") || String(key).startsWith("qolPrivateScannerV1_") || String(key).startsWith("qolPrivatePersonaCorrectionsV1_")) return false; // Explicit encrypted transport only.
    if (parseListDataKey(key)) return true; // The list direction is checked separately.
    if (["blockedBotIds","blockedBotNames"].includes(String(key)) && prefs?.listModes?.blockedBots !== "off") return false; // Managed by the list journal, not a whole settings snapshot.
    const allowed = allowedKeySet(prefs);
    return !allowed || allowed.has(String(key || ""));
  }

  function filterChangesForDevice(changes, deletedKeys, prefs) {
    const filteredChanges = {};
    for (const [key, value] of Object.entries(changes || {})) {
      if (keyAllowed(prefs, key)) filteredChanges[key] = value;
    }
    const filteredDeleted = [...new Set((deletedKeys || []).map(key => String(key || "").trim()).filter(Boolean))]
      .filter(key => keyAllowed(prefs, key) && !Object.prototype.hasOwnProperty.call(filteredChanges, key));
    return { changes: filteredChanges, deletedKeys: filteredDeleted };
  }

  function canAutoUpload(prefs) {
    return prefs?.mode === "two-way" || prefs?.mode === "upload-only";
  }
  function listMayUpload(prefs, name) {
    return ["two-way", "upload-only"].includes(prefs?.listModes?.[name]);
  }
  function listMayDownload(prefs, name) {
    return ["two-way", "download-only"].includes(prefs?.listModes?.[name]);
  }
  function anyListsActive(prefs) {
    return LIST_NAMES.some(name => prefs?.listModes?.[name] !== "off");
  }
  function parseListDataKey(key) {
    const m = /^qolDataV1_(blockedBots|favoriteBots|laterBots|notInterestedBots|openedChats)_([a-f0-9]{32})_(\d{2})$/.exec(String(key || ""));
    return m && Number(m[3]) < LIST_SHARDS ? { scope: m[1], device: m[2], shard: Number(m[3]) } : null;
  }
  function listShard(id) {
    // UUIDv7s share long leading timestamp prefixes. Hash the entire ID,
    // otherwise thousands of bots could land in one oversized cloud record.
    let h = 2166136261;
    for (const c of String(id || "").toLowerCase()) {
      h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    }
    return (h >>> 0) % LIST_SHARDS;
  }
  function listDataKey(scope, deviceId, shard) {
    return `${LIST_DATA_PREFIX}${scope}_${deviceId.replace(/-/g, "").toLowerCase()}_${String(shard).padStart(2, "0")}`;
  }
  function listIds(value, scope) {
    const source = scope === "openedChats" ? value : value?.ids;
    const ids = (Array.isArray(source) ? source : [])
      .map(id => String(id || "").trim().toLowerCase())
      .filter(id => /^[0-9a-f-]{20,80}$/.test(id));
    // The blocked list supports manual name patterns as well as bot IDs.
    // Keep them as separate, recognizable members of the compact ID journal.
    if (scope === "blockedBots" && Array.isArray(value?.names)) {
      ids.push(...value.names.map(name => `name:${String(name || "").trim().toLowerCase()}`)
        .filter(name => /^name:.{1,120}$/.test(name) && !/[\x00-\x1f]/.test(name)));
    }
    return [...new Set(ids)].sort();
  }
  function validListMember(value) {
    return typeof value === "string" && (/^[0-9a-f-]{20,80}$/.test(value) || /^name:[^\x00-\x1f]{1,120}$/.test(value));
  }
  function normalizeListLedger(value) {
    const src = value && typeof value === "object" ? value : {};
    return { version: 1, local: src.local || {}, cloud: src.cloud || {}, lastIds: src.lastIds || {}, dirty: src.dirty || {}, due: src.due || {}, blockSeen: src.blockSeen || {}, blockProtection: src.blockProtection || {} };
  }
  function chooseListOp(a, b) {
    if (!a) return b;
    if (!b) return a;
    const ta = Number(a[0] || 0), tb = Number(b[0] || 0);
    if (ta !== tb) return tb > ta ? b : a;
    // If clocks tie, prefer a block over removing one (safer than dropping it).
    return Number(b[1] || 0) > Number(a[1] || 0) ? b : a;
  }
  async function readListLedger() {
    const r = await strictStorageGet([LIST_LEDGER_KEY]);
    const raw=r[LIST_LEDGER_KEY];
    if(raw!==undefined&&(!raw||typeof raw!=='object'||Array.isArray(raw)||raw.version!==1||['local','cloud','lastIds','dirty'].some(key=>!raw[key]||typeof raw[key]!=='object'||Array.isArray(raw[key]))))throw Error('Invalid Cloud Sync ledger; local data retained');
    return normalizeListLedger(raw);
  }
  async function writeListLedger(ledger) {
    if (!await storageSet({ [LIST_LEDGER_KEY]: ledger,[BLOCK_STATUS_KEY]:ledger.blockProtection||{} })) throw new Error("Could not save the local sync ledger");
  }


  function canAutoDownload(prefs) {
    return prefs?.mode === "two-way" || prefs?.mode === "download-only";
  }

  function sameAllowedKeys(a, b) {
    const left = Array.isArray(a) ? [...a].sort() : null;
    const right = Array.isArray(b) ? [...b].sort() : null;
    return JSON.stringify(left) === JSON.stringify(right);
  }

  // Chrome callbacks and Promise-based compatibility bridges may both be
  // present. Accept the first real result; never turn an invalid read into
  // an empty authoritative store or retry an ambiguous write.
  function storageCall(method, argument) {
    return new Promise((resolve, reject) => {
      let done = false;
      const finish = (error, value) => {
        if (done) return;
        done = true; clearTimeout(timer);
        if (error) reject(error); else resolve(value);
      };
      const timer = setTimeout(() => finish(new Error("Cloud sync local storage timed out")), 30000);
      const callback = value => {
        const error = chrome.runtime?.lastError;
        finish(error ? new Error("Cloud sync local storage failed") : null, value);
      };
      try {
        const result = chrome.storage.local[method](argument, callback);
        if (result && typeof result.then === "function") result.then(value => finish(null, value), error => finish(error));
      } catch (error) { finish(error); }
    });
  }
  async function storageGet(keys) {
    try { return await strictStorageGet(keys); } catch { return {}; }
  }
  async function strictStorageGet(keys) {
    const result = await storageCall("get", keys);
    if (!result || typeof result !== "object" || Array.isArray(result) || result.ok === false) throw new Error("Cloud sync received invalid local storage");
    return result;
  }
  async function storageSet(value) {
    try { const result = await storageCall("set", value); return result !== false && result?.ok !== false; }
    catch { return false; }
  }
  async function storageRemove(keys) {
    try { const result = await storageCall("remove", keys); return result !== false && result?.ok !== false; }
    catch { return false; }
  }

  async function getStateAndAuth() {
    const data = await strictStorageGet([STATE_KEY, AUTH_KEY]);
    const state = normalizeState(data[STATE_KEY]);
    const auth = normalizeAuth(data[AUTH_KEY]);
    if (!state.deviceId) {
      state.deviceId = randomUuid();
      state.deviceCreatedAt = now();
      await storageSet({ [STATE_KEY]: state });
    }
    return { state, auth };
  }

  async function getSyncContext() {
    const data = await strictStorageGet([STATE_KEY, AUTH_KEY, DEVICE_PREFS_KEY]);
    const state = normalizeState(data[STATE_KEY]);
    const auth = normalizeAuth(data[AUTH_KEY]);
    const prefs = normalizeDevicePrefs(data[DEVICE_PREFS_KEY]);
    if (!state.deviceId) {
      state.deviceId = randomUuid();
      state.deviceCreatedAt = now();
      await storageSet({ [STATE_KEY]: state });
    }
    return { state, auth, prefs };
  }

  async function saveDevicePrefs(value) {
    const next = normalizeDevicePrefs(value);
    if (!await storageSet({ [DEVICE_PREFS_KEY]: next })) throw new Error("Could not save cloud sync device choices");
    return next;
  }

  async function saveStatePatch(patch) {
    const current = await strictStorageGet([STATE_KEY]);
    const next = { ...normalizeState(current[STATE_KEY]), ...(patch || {}) };
    if (!await storageSet({ [STATE_KEY]: next })) throw new Error("Could not save cloud sync state");
    if (Object.hasOwn(patch || {}, "lastReceipt")) {
      const verified = (await strictStorageGet([STATE_KEY]))[STATE_KEY];
      if (verified?.accountId !== next.accountId || verified?.deviceId !== next.deviceId ||
          !equalValue(verified?.lastReceipt, next.lastReceipt)) throw new Error("Cloud sync receipt storage could not be verified");
    }
    return next;
  }

  function safeErrorMessage(error) {
    if (!error) return "Unknown sync error";
    if (typeof error === "string") return error.slice(0, 500);
    return String(error.message || error.error || error.statusText || error).slice(0, 500);
  }

  async function getBackoff() {
    if (!backoffCache) backoffCache = (await strictStorageGet([BACKOFF_KEY]))[BACKOFF_KEY] || {};
    return backoffCache;
  }
  async function setBackoff(response, payload) {
    const previous = await getBackoff();
    const detail = `${payload?.error || ""} ${payload?.message || ""}`;
    const quota = /(?:D1|rows? read|rows? writ)[\s\S]{0,120}(?:daily|per day)|(?:daily|per day)[\s\S]{0,120}(?:D1|rows? read|rows? writ)/i.test(detail) && /(?:limit|quota|exceed)/i.test(detail);
    if (!quota && response.status !== 429 && response.status < 500) return;
    const failures = Math.min(8, Number(previous.failures || 0) + 1);
    const raw = response.headers?.get?.("Retry-After");
    const retryAt = raw && /^\d+$/.test(raw) ? now() + Number(raw)*1000 : Date.parse(raw || "") || 0;
    const until = Math.max(Number(previous.until || 0), retryAt, quota ? nextUtcDay(now()) + 60000 + Math.floor(Math.random()*240000) : now() + Math.min(3600000, 60000 * 2 ** failures));
    backoffCache = { until, failures, reason: quota ? "daily-quota" : "service-backoff" };
    await storageSet({ [BACKOFF_KEY]: backoffCache });
  }
  async function api(path, { method = "GET", token = "", body = null, timeoutMs = REQUEST_TIMEOUT_MS, byteMetrics = null } = {}) {
    const backoff = await getBackoff();
    if (Number(backoff.until || 0) > now()) {
      const error = new Error(`Cloud sync is temporarily waiting until ${new Date(backoff.until).toISOString()}. Local changes are retained.`);
      error.code = "cloud_backoff"; throw error;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(1000, Number(timeoutMs) || REQUEST_TIMEOUT_MS));
    try {
      const headers = { Accept: "application/json" };
      if (body !== null) headers["Content-Type"] = "application/json";
      if (token) headers.Authorization = `Bearer ${token}`;
      const bodyText=body===null?undefined:JSON.stringify(body);
      if(byteMetrics&&bodyText!==undefined)byteMetrics.requestBodyBytes+=new TextEncoder().encode(bodyText).length;
      const response = await fetch(`${API_BASE}${path}`, {
        method,
        headers,
        body: bodyText,
        cache: "no-store",
        signal: controller.signal
      });
      let payload = null;
      try { if(byteMetrics){const bytes=await response.arrayBuffer();byteMetrics.responseBodyBytes+=bytes.byteLength;payload=JSON.parse(new TextDecoder().decode(bytes));}else payload=await response.json(); }
      catch { payload = null; }
      if (!response.ok) {
        await setBackoff(response, payload);
        const err = new Error(payload?.message || `Sync API returned HTTP ${response.status}`);
        err.code = payload?.error || `http_${response.status}`;
        err.status = response.status;
        err.payload = payload;
        throw err;
      }
      if (/^\/v1\/sync(?:\?|$)/.test(path)) {
        if (!payload || payload.ok === false || !Number.isSafeInteger(Number(payload.revision)) || Number(payload.revision)<0 || payload.revision == null) throw new Error("Sync service returned an unverified revision");
        if (method === "GET" && (!payload.changes || typeof payload.changes !== "object" || Array.isArray(payload.changes) || !Array.isArray(payload.deletedKeys))) throw new Error("Sync service returned incomplete change evidence");
      }
      if (activeSyncReceipt && /^\/v1\/sync(?:\?|$)/.test(path)) activeSyncReceipt.networkConfirmed = true;
      if (backoff.failures && backoffCache === backoff) { backoffCache = {}; await storageRemove([BACKOFF_KEY]); }
      return payload || { ok: true };
    } finally {
      clearTimeout(timer);
    }
  }

  function equalValue(a, b) {
    if (Object.is(a, b)) return true;
    if (a == null || b == null || typeof a !== "object" || typeof b !== "object") return false;
    try { return JSON.stringify(a) === JSON.stringify(b); }
    catch { return false; }
  }

  async function currentLocalSettings(prefs = null) {
    const includeOoc = !prefs || keyAllowed(prefs, "oocTemplates");
    const first = await strictStorageGet([INDEX_KEY, REVISION_KEY, ...(includeOoc ? ["oocTemplates"] : [])]);
    if ((Object.hasOwn(first, INDEX_KEY) && !Array.isArray(first[INDEX_KEY])) || (!Object.hasOwn(first, INDEX_KEY) && Number(first[REVISION_KEY] || 0)>0)) throw new Error("Cloud settings index unavailable");
    const index = [...new Set((Array.isArray(first[INDEX_KEY]) ? first[INDEX_KEY] : [])
      .map(name => String(name || "").trim())
      .filter(Boolean))].sort();
    if (includeOoc && Array.isArray(first.oocTemplates) && !index.includes("oocTemplates")) index.push("oocTemplates");
    if (!index.length) return { settings: {}, index: [], localRevision: Number(first[REVISION_KEY] || 0) || 0 };
    const keys = index.filter(name => !prefs || keyAllowed(prefs, name)).map(name => `${GRANULAR_PREFIX}${name}`);
    const values = keys.length ? await strictStorageGet(keys) : {};
    if (keys.some(key => !Object.hasOwn(values,key) && !(key === `${GRANULAR_PREFIX}oocTemplates` && Array.isArray(first.oocTemplates)))) throw new Error("Cloud settings projection incomplete");
    const settings = {};
    for (const name of index) {
      const key = `${GRANULAR_PREFIX}${name}`;
      if (Object.prototype.hasOwnProperty.call(values, key) && (!prefs || keyAllowed(prefs, name))) settings[name] = values[key];
    }
    if (includeOoc && !Array.isArray(settings.oocTemplates) && Array.isArray(first.oocTemplates)) settings.oocTemplates = first.oocTemplates;
    return { settings, index, localRevision: Number(first[REVISION_KEY] || 0) || 0 };
  }

  // GitHub-only is a separate provider. Cloud remains configured and its
  // existing backups are untouched, but automatic Cloud writes pause here.
  async function cloudProviderSelected() {
    const selection = await strictStorageGet(['dsGithubBackupPrefsV1']);
    return selection.dsGithubBackupPrefsV1?.provider !== 'github';
  }
  function readAlarm(name) {
    return new Promise(resolve => {
      const finish = value => resolve(chrome.runtime.lastError ? undefined : value);
      try {
        const result = chrome.alarms.get(name, finish);
        if (result?.then) result.then(finish, () => resolve(undefined));
      } catch {
        try { Promise.resolve(chrome.alarms.get(name)).then(finish, () => resolve(undefined)); }
        catch { resolve(undefined); }
      }
    });
  }
  async function ensureSyncAlarm() {
    if (!await cloudProviderSelected()) {
      try { await chrome.alarms.clear(ALARM_NAME); } catch {}
      return;
    }
    const { state, auth, prefs } = await getSyncContext();
    if (!state.accountId || !auth.token || state.paused || state.automatic === false || prefs.syncIntervalMinutes === 0 ||
      (prefs.mode === "manual" && !anyListsActive(prefs)) ||
      (prefs.mode === "off" && !anyListsActive(prefs))) {
      try { await chrome.alarms.clear(ALARM_NAME); } catch {}
      return;
    }
    try {
      // Recreate the alarm when device preferences change. Chrome/Firefox
      // alarms survive background worker suspension, unlike setInterval.
      const existing = await readAlarm(ALARM_NAME);
      if (!existing || Number(existing.periodInMinutes) !== prefs.syncIntervalMinutes)
        chrome.alarms.create(ALARM_NAME, { periodInMinutes: prefs.syncIntervalMinutes });
    } catch {}
  }

  function queued(task) {
    const run = syncChain.then(task, task);
    syncChain = run.catch(() => {});
    return run;
  }

  async function recordFailure(error, status = "Error") {
    const message = safeErrorMessage(error);
    let errorRecorded = true;
    try { await saveStatePatch({
      lastSyncAttemptAt: now(),
      lastError: message,
      lastErrorAt: now(),
      lastStatus: status
    }); } catch { errorRecorded = false; }
    return { ok: false, error: error?.code || "sync_error", message: errorRecorded ? message : message + " (could not persist error status)" };
  }

  async function pushPatch(changes, deletedKeys = [], options = {}) {
    const { state, auth, prefs } = await getSyncContext();
    if (!state.accountId || !auth.token) return { ok: false, skipped: true, reason: "not-linked" };
    if (!options.force && (state.paused || state.automatic === false || !canAutoUpload(prefs))) {
      return { ok: false, skipped: true, reason: "upload-disabled-on-this-device" };
    }

    const filtered = filterChangesForDevice(changes, deletedKeys, prefs);
    const changeEntries = Object.entries(filtered.changes);
    const cleanDeleted = filtered.deletedKeys;
    if (!changeEntries.length && !cleanDeleted.length) return { ok: true, applied: 0, filtered: true };

    const payloadChanges = Object.fromEntries(changeEntries);
    try {
      const result = await api("/v1/sync", {
        method: "POST",
        token: auth.token,
        body: {
          changes: payloadChanges,
          deletedKeys: cleanDeleted,
          baseRevision: options.baseRevision == null ? state.lastRevision : Number(options.baseRevision || 0)
        }
      });
      const appliedCount = Number(result.applied || changeEntries.length + cleanDeleted.length);
      const patch = {
        lastSyncAt: now(),
        lastSyncAttemptAt: now(),
        lastError: "",
        lastErrorAt: 0,
        lastStatus: `Uploaded ${appliedCount} setting${appliedCount === 1 ? "" : "s"}`
      };
      if (options.localRevision) patch.lastLocalStorageRevision = Math.max(state.lastLocalStorageRevision, Number(options.localRevision || 0));
      await saveStatePatch(patch);
      return { ok: true, ...result };
    } catch (error) {
      if (error?.status === 409 && error?.code === "sync_conflict") {
        await saveStatePatch({
          lastSyncAttemptAt: now(),
          lastError: "Settings changed on another device. Resolving the cloud revision before retrying.",
          lastErrorAt: now(),
          lastStatus: "Conflict"
        });
        return { ok: false, conflict: true, revision: Number(error?.payload?.revision || 0), conflictKeys: error?.payload?.conflictKeys || [] };
      }
      return recordFailure(error, "Upload failed");
    }
  }

  function logicalPatchBatches(changes, deletedKeys = []) {
    const changeMap = new Map(Object.entries(changes || {}).filter(([key]) => !!String(key || "").trim()));
    const deleted = [...new Set((deletedKeys || []).map(key => String(key || "").trim()).filter(Boolean))]
      .filter(key => !changeMap.has(key));
    const ordered = [
      ...[...changeMap.keys()].map(key => ({ key, deleted: false })),
      ...deleted.map(key => ({ key, deleted: true }))
    ];
    const batches = [];
    for (let start = 0; start < ordered.length; start += MAX_PUSH_KEYS) {
      const slice = ordered.slice(start, start + MAX_PUSH_KEYS);
      const batchChanges = {};
      const batchDeleted = [];
      for (const item of slice) {
        if (item.deleted) batchDeleted.push(item.key);
        else batchChanges[item.key] = changeMap.get(item.key);
      }
      batches.push({ changes: batchChanges, deletedKeys: batchDeleted });
    }
    return batches;
  }

  async function pushPatchBatches(changes, deletedKeys = [], options = {}) {
    const batches = logicalPatchBatches(changes, deletedKeys);
    if (!batches.length) return { ok: true, applied: 0, revision: options.baseRevision ?? null };
    let revision = options.baseRevision == null ? null : Number(options.baseRevision || 0);
    let applied = 0;
    for (let index = 0; index < batches.length; index += 1) {
      const batch = batches[index];
      const isLast = index === batches.length - 1;
      const result = await pushPatch(batch.changes, batch.deletedKeys, {
        baseRevision: revision,
        // Only mark the local storage revision as synced after every logical
        // batch made it to the server.
        localRevision: isLast ? Number(options.localRevision || 0) : 0,
        force: !!options.force
      });
      if (!result?.ok) return result;
      applied += Number(result.applied || Object.keys(batch.changes).length + batch.deletedKeys.length);
      revision = Number(result.revision || revision || 0);
    }
    return { ok: true, applied, revision };
  }

  async function pushFullLocalSettings({ baseRevision = null, force = false } = {}) {
    const { prefs } = await getSyncContext();
    const local = await currentLocalSettings(prefs);
    const entries = Object.entries(local.settings);
    if (!entries.length) {
      await saveStatePatch({ lastLocalStorageRevision: local.localRevision, lastSyncAt: now(), lastStatus: "Nothing selected to upload", lastError: "", lastErrorAt: 0 });
      const currentPrefs = (await getSyncContext()).prefs;
      await saveDevicePrefs({ ...currentPrefs, fullUploadNeeded: false });
      return { ok: true, applied: 0 };
    }

    const result = await pushPatchBatches(local.settings, [], {
      baseRevision,
      localRevision: local.localRevision,
      force
    });
    if (!result?.ok) return result;
    const applied = Number(result.applied || entries.length);
    await saveStatePatch({ lastLocalStorageRevision: local.localRevision, lastStatus: `Uploaded ${applied} settings`, lastError: "", lastErrorAt: 0 });
    const currentPrefs = (await getSyncContext()).prefs;
    await saveDevicePrefs({ ...currentPrefs, fullUploadNeeded: false });
    return { ok: true, applied, revision: result.revision };
  }

  async function applyRemotePayload(changes, deletedKeys, prefs, { dataOnly = false, manual = false } = {}) {
    // QoL lists are NOT settings: never insert transport keys into the granular
    // settings index, and never overwrite whole lists from a single device.
    const incomingData = Object.entries(changes || {}).filter(([key]) => parseListDataKey(key));
    const deletedData = (deletedKeys || []).filter(key => parseListDataKey(key));
    if (incomingData.length || deletedData.length) {
      const ledger = await readListLedger();
      const rememberAdds=()=>{for(const [id,ops] of Object.entries(listOperationSets(ledger,"blockedBots"))){const parents=observedBlockParents(ledger,id,ops);if(parents.length)ledger.blockSeen[id]=parents;}};
      rememberAdds();
      for (const [key, value] of incomingData) {
        const parsed = parseListDataKey(key);
        if (parsed && listMayDownload(prefs, parsed.scope)) ledger.cloud[key] = value;
      }
      for (const key of deletedData) delete ledger.cloud[key];
      rememberAdds();
      await writeListLedger(ledger);
    }
    const ordinaryChanges = dataOnly || !(canAutoDownload(prefs) || (manual && prefs.mode === "manual")) ? {} :
      Object.fromEntries(Object.entries(changes || {}).filter(([key]) => !parseListDataKey(key)));
    const ordinaryDeletes = dataOnly || !(canAutoDownload(prefs) || (manual && prefs.mode === "manual")) ? [] :
      (deletedKeys || []).filter(key => !parseListDataKey(key));
    const filtered = filterChangesForDevice(ordinaryChanges, ordinaryDeletes, prefs);
    const changeEntries = Object.entries(filtered.changes);
    const deletes = filtered.deletedKeys;
    if (!changeEntries.length && !deletes.length) return { changed: 0 };

    const first = await strictStorageGet([INDEX_KEY]);
    if (Object.hasOwn(first,INDEX_KEY)&&!Array.isArray(first[INDEX_KEY])) throw new Error("Invalid local settings index");
    const index = new Set((Array.isArray(first[INDEX_KEY]) ? first[INDEX_KEY] : []).map(String).filter(Boolean));
    const setPayload = { [MIGRATION_KEY]: true };
    const removeKeys = [];

    for (const [name, value] of changeEntries) {
      const key = `${GRANULAR_PREFIX}${name}`;
      remoteExpectedWrites.set(key, { deleted: false, value });
      setPayload[key] = value;
      if (name === "oocTemplates" && Array.isArray(value)) setPayload.oocTemplates = value;
      index.add(name);
    }
    for (const name of deletes) {
      const key = `${GRANULAR_PREFIX}${name}`;
      remoteExpectedWrites.set(key, { deleted: true });
      removeKeys.push(key);
      if (name === "oocTemplates") removeKeys.push("oocTemplates");
      index.delete(name);
    }
    setPayload[INDEX_KEY] = [...index].sort();

    if (removeKeys.length && !await storageRemove(removeKeys)) throw new Error("Could not apply cloud setting removals");
    if (!await storageSet(setPayload)) throw new Error("Could not apply cloud settings");
    return { changed: changeEntries.length + deletes.length };
  }

  async function observeRemoteRevision({ since = null, persist = true } = {}) {
    const { state, auth } = await getSyncContext();
    if (!state.accountId || !auth.token) return { ok: false, error: "not_linked" };
    let cursor = since == null ? state.lastRevision : Math.max(0, Number(since || 0));
    let finalRevision = cursor;
    try {
      let completed = false;
      for (let page = 0; page < 40; page += 1) {
        const result = await api(`/v1/sync?since=${encodeURIComponent(cursor)}`, { token: auth.token });
        finalRevision = Math.max(finalRevision, Number(result.revision || 0));
        if (!result.hasMore) { completed = true; break; }
        const nextCursor = Math.max(cursor, Number(result.maxReturnedRevision || cursor));
        if (nextCursor <= cursor) throw new Error("Cloud revision pagination did not advance");
        cursor = nextCursor;
      }
      if (!completed) throw new Error("Cloud revision pagination exceeded 40 pages");
      if (persist) await saveStatePatch({ lastRevision: finalRevision, lastSyncAttemptAt: now(), lastError: "", lastErrorAt: 0 });
      return { ok: true, revision: finalRevision };
    } catch (error) {
      return recordFailure(error, "Could not read cloud revision");
    }
  }

  async function pullRemote({ since = null, force = false, full = false, dataOnly = false, manual = false } = {}) {
    const { state, auth, prefs } = await getSyncContext();
    if (!state.accountId || !auth.token) return { ok: false, skipped: true, reason: "not-linked" };
    if (!force && (state.paused || state.automatic === false || (!canAutoDownload(prefs) && !anyListsActive(prefs)))) {
      return { ok: false, skipped: true, reason: "download-disabled-on-this-device" };
    }

    if (anyListsActive(prefs)) await initializeSelectedLists(prefs);
    let cursor = full ? 0 : (since == null ? state.lastRevision : Math.max(0, Number(since || 0)));
    const startCursor = cursor;
    let finalRevision = cursor;
    let changed = 0;
    try {
      let completed = false;
      for (let page = 0; page < 40; page += 1) {
        const result = await api(`/v1/sync?since=${encodeURIComponent(cursor)}`, { token: auth.token });
        const applied = await applyRemotePayload(result.changes || {}, result.deletedKeys || [], prefs, { dataOnly, manual });
        changed += Number(applied.changed || 0);
        finalRevision = Math.max(finalRevision, Number(result.revision || 0));
        if (!result.hasMore) { completed = true; break; }
        const nextCursor = Math.max(cursor, Number(result.maxReturnedRevision || cursor));
        if (nextCursor <= cursor) throw new Error("Sync pagination stopped before all cloud data was read");
        cursor = nextCursor;
      }
      if (!completed) throw new Error("Sync has more than 40 cloud pages; no list merge was applied");
      // Only merge after the entire response was received. Never partially
      // remove local IDs if the cloud read has failed halfway through.
      if (dataOnly || startCursor <= state.lastListRevision) await mergeRemoteLists(prefs);
      if (activeSyncReceipt && !dataOnly) activeSyncReceipt.settingsDownloaded += changed;
      await saveStatePatch({
        ...(dataOnly ? { lastListRevision: finalRevision } : { lastRevision: finalRevision,
          ...(startCursor <= state.lastListRevision ? { lastListRevision: finalRevision } : {}) }),
        lastSyncAt: now(),
        lastSyncAttemptAt: now(),
        lastError: "",
        lastErrorAt: 0,
        lastStatus: changed ? `Downloaded ${changed} setting${changed === 1 ? "" : "s"}` : "Up to date"
      });
      if (!dataOnly && (full || prefs.fullDownloadNeeded)) {
        const currentPrefs = (await getSyncContext()).prefs;
        await saveDevicePrefs({ ...currentPrefs, fullDownloadNeeded: false });
      }
      return { ok: true, changed, revision: finalRevision, listsCovered: dataOnly || startCursor <= state.lastListRevision };
    } catch (error) {
      return recordFailure(error, "Download failed");
    }
  }

  // ID-only list sync avoids copying private chat content, archived bot copies,
  // images, or entire bot records to the settings server. The per-device journal
  // has one latest operation per ID, so repeated refreshes don't add duplicates.
  function requireLocalListShape(scope,value,allowMissing=false) {
    if(value===undefined&&allowMissing)return;
    if(scope==='openedChats'?!Array.isArray(value):!value||typeof value!=='object'||!Array.isArray(value.ids)||(scope==='blockedBots'&&value.names!==undefined&&!Array.isArray(value.names)))throw Error(`Invalid ${scope} list projection; local data retained`);
    const raw=scope==='openedChats'?value:value.ids;
    if(raw.some(id=>typeof id!=='string'||!(/^[0-9a-f-]{20,80}$/i.test(id.trim()))))throw Error(`Invalid ${scope} list member; local data retained`);
    if(scope==='blockedBots'&&(value.names||[]).some(name=>typeof name!=='string'||!name.trim()||name.trim().length>120||/[\x00-\x1f]/.test(name)))throw Error('Invalid blocked name; local data retained');
  }
  // Recover missed additions without manufacturing a recent unblock/reblock.
  // Missing members or a known newer tombstone require explicit reconciliation.
  function reconcileListJournal(ledger, scope, ids) {
    const prior=ledger.lastIds[scope];
    const known=Array.isArray(prior);
    const current=new Set(ids), before=new Set(known?prior:[]);
    const ops=ledger.local[scope]||{}, best=new Map(Object.entries(ops));
    const valid=op=>Array.isArray(op)&&Number.isFinite(Number(op[0]))&&Number(op[0])>0&&(op[1]===0||op[1]===1);
    for (const [key,snapshot] of Object.entries(ledger.cloud||{})) {
      if (parseListDataKey(key)?.scope!==scope||!Array.isArray(snapshot?.entries)) continue;
      for(const [id,stamp,enabled] of snapshot.entries) {
        if(validListMember(id)&&valid([stamp,enabled])) best.set(id,chooseListOp(best.get(id),[stamp,enabled]));
      }
    }
    // A recorded tombstone may have been applied just before the process
    // stopped. Accept that known removal, never create a new one from absence.
    if(known&&prior.some(id=>!current.has(id)&&(!valid(best.get(id))||best.get(id)[1]!==0))) {
      throw Error(`Cloud sync retained ${scope}: local removals are not journaled. Review the local list before retrying.`);
    }
    const recovered=[];
    for (const id of ids) {
      const op=best.get(id);
      if(op!==undefined&&!valid(op)) throw Error(`Invalid ${scope} journal operation; local data retained`);
      if(known&&!before.has(id)&&op?.[1]===0) throw Error(`Cloud sync retained ${scope}: a new local member conflicts with a recorded removal. Re-block explicitly to reconcile.`);
      if(op===undefined) recovered.push(id);
    }
    if(known&&!recovered.length&&ids.length===prior.length&&ids.every(id=>before.has(id))) return false;
    ledger.local[scope]=ops;
    const dirty=new Set(ledger.dirty[scope]||[]);
    for(const id of recovered){ops[id]=[1,1];dirty.add(listShard(id));}
    ledger.dirty[scope]=[...dirty];
    ledger.lastIds[scope]=ids;
    return true;
  }
  async function initializeSelectedLists(prefs) {
    const ledger=await readListLedger();
    const {state}=await getSyncContext();
    let modified=false;
    for(const [scope,info] of Object.entries(LIST_SOURCES)){
      if(prefs.listModes[scope]==='off')continue;
      const row=await strictStorageGet(scope==="blockedBots"?[info.storage,BLOCK_PROOF_KEY]:[info.storage]);
      requireLocalListShape(scope,row[info.storage],!ledger.lastIds[scope]?.length);
      if(scope==="blockedBots"?reconcileProtectedJournal(ledger,listIds(row[info.storage],scope),row[BLOCK_PROOF_KEY],prefs,state):reconcileListJournal(ledger,scope,listIds(row[info.storage],scope))){
        if(listMayUpload(prefs,scope)&&ledger.dirty[scope].length&&!ledger.due[scope])ledger.due[scope]=now()+prefs.listUploadDelayMinutes[scope]*60000;
        modified=true;
      }
    }
    if(modified)await writeListLedger(ledger);
    return {ok:true};
  }

  async function recordLocalListChange(scope, value) {
    const { prefs,state } = await getSyncContext();
    if (!state.accountId || prefs.listModes[scope] === "off") return;
    requireLocalListShape(scope,value);
    const next = listIds(value, scope);
    const storageKey=LIST_SOURCES[scope].storage;
    const actual=await strictStorageGet(scope==="blockedBots"?[storageKey,BLOCK_PROOF_KEY]:[storageKey]);
    requireLocalListShape(scope,actual[storageKey]);
    if(JSON.stringify(next)!==JSON.stringify(listIds(actual[storageKey],scope)))return; // A later queued notification owns this transition.
    const expected = expectedListWrites.get(scope);
    if (expected && JSON.stringify(next) === expected) {
      expectedListWrites.delete(scope);
      return;
    }
    expectedListWrites.delete(scope);
    const ledger = await readListLedger();
    if(scope==="blockedBots"){if(reconcileProtectedJournal(ledger,next,actual[BLOCK_PROOF_KEY],prefs,state))await writeListLedger(ledger);await schedulePendingAlarms();return;}
    if (!Array.isArray(ledger.lastIds[scope])) {
      // Never guess which old entries were removed before syncing was enabled.
      await initializeSelectedLists(prefs);
      await schedulePendingAlarms();
      return;
    }
    const before = new Set(ledger.lastIds[scope]);
    const after = new Set(next);
    const additions = next.filter(id => !before.has(id));
    const removals = [...before].filter(id => !after.has(id));
    if (!additions.length && !removals.length) return;
    ledger.lastIds[scope] = next;
    ledger.local[scope] = ledger.local[scope] || {};
    ledger.dirty[scope] = ledger.dirty[scope] || [];
    // If a download-only device changes locally, keep the change local. It
    // becomes publishable only when upload is explicitly selected later.
    const observed = bestListOperations(ledger, scope);
    for (const [ids, enabled] of [[additions, 1], [removals, 0]]) {
      for (const id of ids) {
        const stamp = Math.max(now(), Number(observed[id]?.[0] || 0) + 1);
        if (!Number.isSafeInteger(stamp) || stamp > now()+86400000) throw Error("Implausible saved-list operation revision; local data retained");
        ledger.local[scope][id] = [stamp, enabled];
        const shard = listShard(id);
        if (!ledger.dirty[scope].includes(shard)) ledger.dirty[scope].push(shard);
      }
    }
    if (listMayUpload(prefs, scope)) ledger.due[scope] = now() + prefs.listUploadDelayMinutes[scope] * 60000;
    await writeListLedger(ledger);
    await schedulePendingAlarms();
  }

  function exceptionRuleHash(values) {
    const normalized = [...new Set((Array.isArray(values) ? values : []).map(v => String(v || "").normalize("NFKC").trim().toLocaleLowerCase()).filter(Boolean))].sort();
    let hash = 2166136261;
    for (const c of normalized.join("\u001f")) { hash ^= c.charCodeAt(0); hash = Math.imul(hash, 16777619); }
    return `${normalized.length}:${(hash >>> 0).toString(16)}`;
  }
  async function rememberRemoteUnblocks(ids) {
    const r = await strictStorageGet(["dsSettingV1:blockedWords", "dsSettingV1:blockedTags", "autoBlockWordExceptionsV1", "autoBlockTagExceptionsV1"]);
    const out = {};
    for (const [rulesSetting, storageKey] of [["blockedWords", "autoBlockWordExceptionsV1"], ["blockedTags", "autoBlockTagExceptionsV1"]]) {
      const rulesKey = exceptionRuleHash(r[`dsSettingV1:${rulesSetting}`]);
      if (rulesKey.startsWith("0:")) continue;
      const previous = r[storageKey];
      const value = previous?.rulesKey === rulesKey && previous.ids && typeof previous.ids === "object" ? { ...previous.ids } : {};
      for (const id of ids) value[id] = now();
      const trimmed = Object.entries(value).sort((a,b) => Number(b[1] || 0) - Number(a[1] || 0)).slice(0,1000);
      out[storageKey] = { version: 1, rulesKey, ids: Object.fromEntries(trimmed) };
    }
    if (Object.keys(out).length) await storageSet(out);
  }

  // Causal block operations ride alongside legacy triples. Older clients can
  // still read the entries; they cannot enforce the new protection policy.
  const blockToken = op => op?.[2]?.kind === "block" && /^[a-f0-9-]{36}$/i.test(op[2].rev || "") ? op[2].rev : "legacy:" + op[0];
  const removalProof = op => op?.[1] === 0 && op[2]?.kind === "user-unblock" &&
    Array.isArray(op[2].parents) && op[2].parents.length > 0 && op[2].parents.length <= 512 &&
    op[2].parents.every(v => typeof v === "string" && /^(?:legacy:[0-9]+|[a-f0-9-]{36})$/i.test(v));
  function listOperationSets(ledger,scope) {
    const sets=Object.create(null);
    const add=(id,op)=>{
      if(!validListMember(id)||(id.startsWith("name:")&&scope!=="blockedBots"))return;
      if(!Number.isSafeInteger(Number(op?.[0]))||Number(op[0])<=0||![0,1].includes(op[1]))throw Error("Invalid cloud list operation; local data retained");
      (sets[id] ||= []).push(op);
    };
    for(const [id,op] of Object.entries(ledger.local[scope]||{}))add(id,op);
    for(const [key,snapshot] of Object.entries(ledger.cloud||{})){
      if(parseListDataKey(key)?.scope!==scope)continue;
      if(!Array.isArray(snapshot?.entries))throw Error("Invalid cloud list shard; local data retained");
      for(const [id,stamp,enabled] of snapshot.entries)add(id,[Number(stamp),enabled,snapshot.causal?.[id]]);
    }
    return sets;
  }
  function observedBlockParents(ledger,id,ops) {
    return [...new Set([...(Array.isArray(ledger.blockSeen?.[id])?ledger.blockSeen[id]:[]),...ops.filter(op=>op[1]===1).map(blockToken)])].sort();
  }
  function bestListOperations(ledger, scope) {
    const best=Object.create(null),sets=listOperationSets(ledger,scope);
    for(const [id,ops] of Object.entries(sets)){
      if(scope!=="blockedBots"){best[id]=ops.reduce(chooseListOp);continue;}
      const parents=observedBlockParents(ledger,id,ops);
      const adds=ops.filter(op=>op[1]===1);
      const removal=ops.filter(op=>removalProof(op)&&parents.length>0&&parents.every(t=>op[2].parents.includes(t))).reduce(chooseListOp,null);
      // Remove only if a verified user operation observed EVERY known block.
      // A concurrent or older-client add remains protected regardless of clock.
      best[id]=removal || adds.reduce(chooseListOp,null) || ops.reduce(chooseListOp);
    }
    return best;
  }
  // Called by the authoritative explicit-unblock writer before it persists
  // membership. Proof is bound to the linked account and actual observed adds.
  globalThis.DSQBuildBlockedRemovalProofs = async (ids,names) => {
    const {state}=await getSyncContext();
    if(!state.accountId)return {};
    const ledger=await readListLedger(),sets=listOperationSets(ledger,"blockedBots"),out=Object.create(null);
    for(const id of [...ids.map(v=>String(v).toLowerCase()),...names.map(v=>"name:"+String(v).trim().toLowerCase())]){
      const parents=observedBlockParents(ledger,id,sets[id]||[]);
      if(parents.length&&parents.length<=512)out[id]={account:state.accountId,kind:"user-unblock",parents,at:now()};
    }
    return out;
  };

  function reconcileProtectedJournal(ledger,ids,value,prefs,state) {
    const scope="blockedBots", before=new Set(ledger.lastIds[scope]||[]),current=new Set(ids);
    const known=Array.isArray(ledger.lastIds[scope]),ops=ledger.local[scope]||=Object.create(null);
    const dirty=new Set(ledger.dirty[scope]||[]),sets=listOperationSets(ledger,scope),best=bestListOperations(ledger,scope);
    const seen=ledger.blockSeen||={},stats={retainedUnverified:0,verifiedUnblocks:0,retainedConcurrent:0,unaccounted:0};
    let changed=!known;
    const write=(id,enabled,meta)=>{
      const stamp=Math.max(now(),Number(best[id]?.[0]||0)+1);
      if(!Number.isSafeInteger(stamp)||stamp>now()+86400000)throw Error("Implausible blocked-list revision; local data retained");
      ops[id]=[stamp,enabled,meta];dirty.add(listShard(id));changed=true;
    };
    for(const id of new Set([...Object.keys(sets),...before,...current])){
      const parents=observedBlockParents(ledger,id,sets[id]||[]);
      if(parents.length&&!equalValue(seen[id],parents)){seen[id]=parents;changed=true;}
      if(current.has(id)){
        const intent=value?.[id];
        const explicitAdd=intent?.account===state.accountId&&intent.kind==="block-intent"&&/^[a-f0-9-]{36}$/i.test(intent.rev||"")&&ops[id]?.[2]?.rev!==intent.rev;
        if(explicitAdd||!best[id]||(!before.has(id)&&known)||(best[id][1]===0&&(!removalProof(best[id])||!known))){
          // Unknown removals or recovered local members never become unblocks.
          write(id,1,{kind:"block",rev:explicitAdd?intent.rev:randomUuid()});
          if(best[id]?.[1]===0)stats.retainedUnverified++;
        }
      }else if(before.has(id)){
        const proof=value?.[id];
        if(proof?.account===state.accountId&&removalProof([1,0,proof])&&parents.length&&parents.every(t=>proof.parents.includes(t))){
          if(!removalProof(ops[id])||!equalValue(ops[id][2].parents,proof.parents)){
            write(id,0,{kind:"user-unblock",parents:proof.parents});stats.verifiedUnblocks++;
          }
        }else if(best[id]?.[1]===0&&removalProof(best[id])&&parents.length&&parents.every(t=>best[id][2].parents.includes(t))){
          // An already applied verified remote tombstone is not a local edit.
        }else{
          // Preserve the prior membership until sync can restore it. Do not
          // turn an omitted/imported/cleaned-up record into a cloud removal.
          current.add(id);stats.retainedUnverified++;
          if(!best[id]||best[id][1]===0)write(id,1,{kind:"block",rev:randomUuid()});
        }
      }
    }
    const next=[...current].sort();
    if(!equalValue(ledger.lastIds[scope],next)){ledger.lastIds[scope]=next;changed=true;}
    ledger.dirty[scope]=[...dirty];
    if(changed&&listMayUpload(prefs,scope)&&dirty.size&&!ledger.due[scope])ledger.due[scope]=now()+prefs.listUploadDelayMinutes[scope]*60000;
    if(stats.retainedUnverified||stats.verifiedUnblocks) {ledger.blockProtection={...stats,at:now()};changed=true;}
    return changed;
  }

  async function blockedQuarantineReview(confirmation = "") {
    const {state, auth, prefs} = await getSyncContext();
    const scope = "blockedBots", key = LIST_SOURCES[scope].storage;
    if (!state.accountId || !auth.token || !listMayDownload(prefs, scope)) throw Error("Enable blocked-list downloads on a linked device before reviewing.");
    if (!await cloudProviderSelected()) throw Error("QoL Cloud is not selected.");
    const original = await readListLedger();
    const local = (await strictStorageGet([key]))[key];
    requireLocalListShape(scope, local);
    const ids = listIds(local, scope);
    // Fetch from the last confirmed list revision, not a settings cursor.
    // Keep this candidate ledger in memory until the complete read succeeds.
    const ledger = normalizeListLedger(JSON.parse(JSON.stringify(original)));
    for(const [id,ops] of Object.entries(listOperationSets(ledger,scope))){const parents=observedBlockParents(ledger,id,ops);if(parents.length)ledger.blockSeen[id]=parents;}
    let cursor = state.lastListRevision, complete = false;
    for (let page = 0; page < 40; page++) {
      const result = await api(`/v1/sync?since=${encodeURIComponent(cursor)}`, {token:auth.token});
      for (const [name, value] of Object.entries(result.changes || {})) {
        if (parseListDataKey(name)?.scope === scope) ledger.cloud[name] = value;
      }
      for (const name of result.deletedKeys || []) if (parseListDataKey(name)?.scope === scope) delete ledger.cloud[name];
      if (!result.hasMore) { complete = true; break; }
      const next = Number(result.maxReturnedRevision || 0);
      if (next <= cursor) throw Error("Cloud list review did not advance");
      cursor = next;
    }
    if (!complete) throw Error("Cloud list review incomplete; local data retained");
    const best = bestListOperations(ledger, scope);
    const sets=listOperationSets(ledger,scope);
    const affected = ids.filter(id => (sets[id]||[]).some(op=>op[1]===0) && (!removalProof(best[id]) || !observedBlockParents(ledger,id,sets[id]||[]).every(t=>best[id][2].parents.includes(t))));
    // Bind an explicit decision to exact membership and the observed removal
    // revisions. The digest is local; no additional private values are uploaded.
    const review = await privateFyDigest([state.accountId,state.deviceId,ids,affected.map(id=>[id,best[id]])]);
    const latest = await getSyncContext();
    const check = await strictStorageGet([key, LIST_LEDGER_KEY]);
    if (latest.state.accountId !== state.accountId || latest.state.deviceId !== state.deviceId ||
        latest.auth.token !== auth.token || !equalValue(latest.prefs,prefs) ||
        !equalValue(check[key],local) || !equalValue(normalizeListLedger(check[LIST_LEDGER_KEY]),original)) {
      throw Error("Local list or sync ownership changed during review; retry.");
    }
    if (!confirmation) return {ok:true,count:affected.length,canKeep:listMayUpload(prefs,scope),review};
    if (!listMayUpload(prefs,scope)) throw Error("Receive-only devices cannot publish retained blocks. Review on a sharing device.");
    if (confirmation !== review || affected.length < 1) throw Error("Quarantine changed or no longer applies. Review again before continuing.");
    const ops = ledger.local[scope] ||= {};
    const dirty = new Set(ledger.dirty[scope] || []);
    for (const id of affected) {
      const stamp = Math.max(now(), Number(best[id][0]) + 1);
      if (!Number.isSafeInteger(stamp) || stamp > now() + 86400000) throw Error("Cloud operation has an implausible future revision; local data retained.");
      ops[id] = [stamp, 1, {kind:"block",rev:randomUuid()}];
      dirty.add(listShard(id));
    }
    ledger.dirty[scope] = [...dirty];
    ledger.due[scope] = now();
    // Never remove local entries or acknowledge a cloud upload here.
    await writeListLedger(ledger);
    if (!equalValue(await readListLedger(),ledger)) throw Error("Retained block journal could not be verified");
    await schedulePendingAlarms();
    return {ok:true,count:affected.length,message:"Retained blocks journaled. Use Sync now to publish and verify them."};
  }

  async function mergeRemoteLists(prefs) {
    if (globalThis.navigator?.locks?.request) return navigator.locks.request("dsq-android-block-additions", () => mergeRemoteListsLocked(prefs));
    return mergeRemoteListsLocked(prefs);
  }
  async function mergeRemoteListsLocked(prefs) {
    const ledger = await readListLedger();
    let originalLedger=JSON.parse(JSON.stringify(ledger));
    const changes = {};
    for (const [scope, info] of Object.entries(LIST_SOURCES)) {
      if (!listMayDownload(prefs, scope)) continue;
      const best = bestListOperations(ledger, scope);
      const data = await strictStorageGet([info.storage]);
      const oldValue = data[info.storage];
      requireLocalListShape(scope, oldValue, !ledger.lastIds[scope]?.length);
      const oldIds = listIds(oldValue, scope);
      // Absence from the merged journal is not an explicit removal. A lost
      // shard, incomplete ledger or storage recovery must not silently shrink
      // an existing list. Stop before changing this list or its mirrors.
      const unaccounted = oldIds.filter(id => {
        const op = Object.prototype.hasOwnProperty.call(best, id) ? best[id] : null;
        return !Array.isArray(op) || !Number.isFinite(Number(op[0])) || Number(op[0]) <= 0 ||
          (op[1] !== 0 && op[1] !== 1);
      });
      if (unaccounted.length && scope!=="blockedBots") throw new Error(`Cloud sync retained ${scope}: ${unaccounted.length} local members have no valid journal operation. Reconcile the saved list before retrying.`);
      let nextIds = Object.keys(best).filter(id => Number(best[id]?.[1]) === 1).sort();
      if(scope==="blockedBots"){
        const sets=listOperationSets(ledger,scope),safe=new Set(nextIds);
        const protectedIds=new Set([...oldIds,...(ledger.lastIds[scope]||[])]);
        let retained=0,concurrent=0,verified=0;
        for(const id of protectedIds){
          const op=best[id],all=sets[id]||[],parents=observedBlockParents(ledger,id,all);
          const confirmed=removalProof(op)&&parents.length>0&&parents.every(t=>op[2].parents.includes(t));
          if(confirmed){if(oldIds.includes(id))verified++;continue;}
          safe.add(id);
          if(all.some(v=>v[1]===0)){retained++;if(all.some(v=>removalProof(v)))concurrent++;}
        }
        nextIds=[...safe].sort();
        const protection={retainedUnverified:retained,retainedConcurrent:concurrent,verifiedUnblocks:verified,unaccounted:unaccounted.length};
        if(Object.entries(protection).some(([k,v])=>ledger.blockProtection?.[k]!==v))ledger.blockProtection={...protection,at:now()};
        if(activeSyncReceipt)activeSyncReceipt.blockProtection={...protection,at:now()};
        // Persist only after the storage compare-and-write, or after a no-op.
      }
      const nextIdSet = new Set(nextIds);
      const removedIds = oldIds.filter(id => !nextIdSet.has(id));
      const listUnchanged = JSON.stringify(oldIds) === JSON.stringify(nextIds);
      let mirror = null;
      if (listUnchanged && scope === "blockedBots") {
        // Repair a stale legacy blocked-ID fallback after a previous merge.
        // Only read these small keys when the primary list is already current.
        mirror = await strictStorageGet([`${GRANULAR_PREFIX}blockedBotIds`, `${GRANULAR_PREFIX}blockedBotNames`, INDEX_KEY]);
        if(Object.hasOwn(mirror,INDEX_KEY)&&!Array.isArray(mirror[INDEX_KEY]))throw new Error("Invalid blocked-list settings index");
        const index = Array.isArray(mirror[INDEX_KEY]) ? mirror[INDEX_KEY] : [];
        const mirrorIds = listIds({ ids: mirror[`${GRANULAR_PREFIX}blockedBotIds`], names: mirror[`${GRANULAR_PREFIX}blockedBotNames`] }, scope);
        if (index.includes("blockedBotIds") && index.includes("blockedBotNames") &&
            JSON.stringify(mirrorIds) === JSON.stringify(nextIds)) {if(!equalValue(ledger,originalLedger)){await writeListLedger(ledger);originalLedger=JSON.parse(JSON.stringify(ledger));}continue;}
      } else if (listUnchanged) continue;
      const value = info.kind === "array" ? nextIds : {
        ...(oldValue && typeof oldValue === "object" ? oldValue : {}),
        ids: nextIds.filter(id => !id.startsWith("name:")),
        ...(scope === "blockedBots" ? { names: nextIds.filter(id => id.startsWith("name:")).map(id => id.slice(5)) } : {})
      };
      expectedListWrites.set(scope, JSON.stringify(nextIds));
      const payload = { [info.storage]: value };
      if (scope === "blockedBots") {
        // Old QoL versions also kept blocked IDs in the settings fallback.
        // If we only change blockedBots, a remotely unblocked ID can reappear
        // when the page reloads and unions settings.blockedBotIds with the list.
        // Keep both granular fallbacks aligned with the verified merged list.
        const prior = mirror || await strictStorageGet([INDEX_KEY]);
        if(Object.hasOwn(prior,INDEX_KEY)&&!Array.isArray(prior[INDEX_KEY]))throw new Error("Invalid blocked-list settings index");
        const index = new Set(Array.isArray(prior[INDEX_KEY]) ? prior[INDEX_KEY] : []);
        const idsKey = `${GRANULAR_PREFIX}blockedBotIds`;
        const namesKey = `${GRANULAR_PREFIX}blockedBotNames`;
        remoteExpectedWrites.set(idsKey, { deleted: false, value: value.ids });
        remoteExpectedWrites.set(namesKey, { deleted: false, value: value.names });
        payload[idsKey] = value.ids;
        payload[namesKey] = value.names;
        if (!index.has("blockedBotIds") || !index.has("blockedBotNames")) {
          index.add("blockedBotIds"); index.add("blockedBotNames");
          payload[INDEX_KEY] = [...index].sort();
        }
      }
      const latest = await strictStorageGet([info.storage, LIST_LEDGER_KEY]);
      if (!equalValue(latest[info.storage], oldValue) || !equalValue(normalizeListLedger(latest[LIST_LEDGER_KEY]), originalLedger)) {
        expectedListWrites.delete(scope);
        if (scope === "blockedBots") { remoteExpectedWrites.delete(`${GRANULAR_PREFIX}blockedBotIds`); remoteExpectedWrites.delete(`${GRANULAR_PREFIX}blockedBotNames`); }
        throw new Error("Cloud list or ledger changed; retry from authoritative storage");
      }
      const saved = await storageSet(payload);
      if (!saved) {
        if (scope === "blockedBots") { remoteExpectedWrites.delete(`${GRANULAR_PREFIX}blockedBotIds`); remoteExpectedWrites.delete(`${GRANULAR_PREFIX}blockedBotNames`); }
        expectedListWrites.delete(scope);
        throw new Error(`Could not merge ${scope} into local storage`);
      }
      // A completed storage callback is not proof that the resulting list is
      // the intended one. Re-read this exact scope before reporting a merge.
      const verified = await strictStorageGet(Object.keys(payload));
      if (!Object.hasOwn(verified, info.storage) || JSON.stringify(listIds(verified[info.storage], scope)) !== JSON.stringify(nextIds) ||
          Object.keys(payload).filter(key => key !== info.storage).some(key => !equalValue(verified[key], payload[key]))) {
        expectedListWrites.delete(scope);
        if (scope === "blockedBots") {
          remoteExpectedWrites.delete(`${GRANULAR_PREFIX}blockedBotIds`);
          remoteExpectedWrites.delete(`${GRANULAR_PREFIX}blockedBotNames`);
        }
        throw new Error(`Could not verify merged ${scope} list and mirrors`);
      }
      const before = new Set(oldIds), after = new Set(nextIds);
      changes[scope] = {
        added: nextIds.filter(id => !before.has(id)).length,
        removed: oldIds.filter(id => !after.has(id)).length
      };
      if (activeSyncReceipt) {
        const count = activeSyncReceipt.downloaded[scope] || { added: 0, removed: 0 };
        count.added += changes[scope].added;
        count.removed += changes[scope].removed;
        activeSyncReceipt.downloaded[scope] = count;
      }
      ledger.lastIds[scope] = nextIds;
      await writeListLedger(ledger);
      originalLedger=JSON.parse(JSON.stringify(ledger));
      if (scope === "blockedBots") {
        const removed = removedIds.filter(id => !id.startsWith("name:"));
        if (removed.length) await rememberRemoteUnblocks(removed);
      }
    }
    return changes;
  }

  async function syncListData({ explicit = false, changesOnly = false, listsCovered = false } = {}) {
    const { state, auth, prefs } = await getSyncContext();
    if (!state.accountId || !auth.token) return { ok: false, error: "not_linked" };
    if ((state.paused || !state.automatic) && !explicit) return { ok: true, skipped: true, reason: "paused" };
    if (!anyListsActive(prefs)) return { ok: true, lists: 0, skipped: true };
    await initializeSelectedLists(prefs);
    let ledger = await readListLedger();
    const eligible = scope => listMayUpload(prefs, scope) && (ledger.dirty[scope] || []).length && (explicit || Number(ledger.due[scope] || 0) <= now());
    if (changesOnly && !LIST_NAMES.some(eligible)) return { ok: true, skipped: true, reason: "no_due_list_changes" };
    let revision = Math.max(state.lastRevision, state.lastListRevision);
    if (!listsCovered && LIST_NAMES.some(scope => listMayDownload(prefs, scope))) {
      // Use a dedicated list cursor. Settings-only uploads may have advanced
      // the settings cursor without actually downloading the saved lists.
      const listState = (await getSyncContext()).state;
      const pulled = await pullRemote({ since: listState.lastListRevision, force: true, dataOnly: true });
      if (!pulled?.ok) return pulled;
      revision = pulled.revision;
    } else if (!listsCovered && LIST_NAMES.some(eligible)) {
      const observed = await observeRemoteRevision({ since: revision, persist: false });
      if (!observed?.ok) return observed;
      revision = observed.revision;
    }
    let applied = 0;
    const deferred = [];
    ledger = await readListLedger();
    for (const scope of LIST_NAMES) {
      if (!eligible(scope)) continue;
      const dirty = [...new Set(ledger.dirty[scope] || [])].sort((a,b) => a-b);
      for (const shard of dirty) {
        const entries = Object.entries(ledger.local[scope] || {})
          .filter(([id]) => listShard(id) === shard)
          .map(([id, op]) => [id, Number(op[0]) || 1, Number(op[1]) === 1 ? 1 : 0]);
        const key = listDataKey(scope, state.deviceId, shard);
        const causal=scope==="blockedBots"?Object.fromEntries(Object.entries(ledger.local[scope]||{}).filter(([id,op])=>listShard(id)===shard&&op[2]&&(op[1]===1||removalProof(op))).map(([id,op])=>[id,op[2]])):null;
        // Never publish old/unproven blocked removals to legacy clients.
        const safeEntries=scope==="blockedBots"?entries.filter(([id,,enabled])=>enabled===1||removalProof(ledger.local[scope][id])):entries;
        const patch = { [key]: { version: 1, scope, entries:safeEntries, ...(causal?{causal}:{}) } };
        let result = await pushPatch(patch, [], { force: true, baseRevision: revision });
        if (result?.conflict) {
          if (!Array.isArray(result.conflictKeys) || !result.conflictKeys.length || result.conflictKeys.includes(key)) {
            deferred.push({scope, shard});
            continue; // Never overwrite a conflicting shard or clear its dirty marker.
          }
          const latest = await observeRemoteRevision({ since: revision, persist: false });
          if (!latest?.ok) return latest;
          revision = latest.revision;
          result = await pushPatch(patch, [], { force: true, baseRevision: revision });
          if (result?.conflict) { deferred.push({scope, shard}); continue; }
        }
        if (!result?.ok) return result;
        if (result.filtered) throw Error("Saved-list upload was filtered; pending shard retained");
        revision = Number(result.revision || revision);
        applied++;
        if (activeSyncReceipt) {
          const count = activeSyncReceipt.uploaded[scope] || { parts: 0, records: 0 };
          count.parts += 1;
          count.records += safeEntries.length;
          activeSyncReceipt.uploaded[scope] = count;
        }
        ledger.dirty[scope] = (ledger.dirty[scope] || []).filter(value => value !== shard);
        if (!ledger.dirty[scope].length) delete ledger.due[scope];
        await writeListLedger(ledger); // checkpoint each successful shard
      }
    }
    if (deferred.length) {
      const latest = await readListLedger();
      for (const {scope} of deferred) latest.due[scope] = Math.max(Number(latest.due[scope] || 0), now() + 30*60000);
      await writeListLedger(latest);
      const error = new Error(`${applied} saved-list parts acknowledged; ${deferred.length} conflicting parts retained for retry (${[...new Set(deferred.map(v=>v.scope))].join(", ")}). No conflicting shard was overwritten.`);
      error.code = "list_shard_conflict";
      return {...await recordFailure(error, "Partial saved-list sync"), partial: applied > 0, lists: applied, deferred: deferred.length};
    }
    await saveStatePatch({ lastStatus: applied ? `Synced ${applied} saved-list part${applied === 1 ? "" : "s"}` : "Saved lists up to date" });
    await storageRemove([LIST_QUIET_UNTIL_KEY]);
    return { ok: true, lists: applied, revision };
  }

  async function mergeConflictArrays(changes, conflictKeys = []) {
    const keys = new Set((conflictKeys || []).map(String));
    if (!keys.size) return { ...(changes || {}) };
    const storageKeys = [...keys].filter(key => MERGEABLE_SET_KEYS.has(key)).map(key => `${GRANULAR_PREFIX}${key}`);
    const current = storageKeys.length ? await strictStorageGet(storageKeys) : {};
    const merged = { ...(changes || {}) };
    for (const key of keys) {
      if (!MERGEABLE_SET_KEYS.has(key) || !Array.isArray(merged[key])) continue;
      const remoteValue = current[`${GRANULAR_PREFIX}${key}`];
      if (!Array.isArray(remoteValue)) continue;
      const seen = new Set();
      merged[key] = [...remoteValue, ...merged[key]].filter(value => {
        const marker = typeof value === "string" ? value.trim().toLocaleLowerCase() : JSON.stringify(value);
        if (!marker || seen.has(marker)) return false;
        seen.add(marker);
        return true;
      });
    }
    return merged;
  }

  async function manualUpload() {
    const context = await getSyncContext();
    if (!context.state.accountId || !context.auth.token) return { ok: false, error: "not_linked", message: "This device is not linked to a QoL account." };
    const observed = await observeRemoteRevision();
    if (!observed?.ok) return observed;
    let result = await pushFullLocalSettings({ baseRevision: observed.revision, force: true });
    if (result?.conflict) {
      const latest = await observeRemoteRevision();
      if (!latest?.ok) return latest;
      result = await pushFullLocalSettings({ baseRevision: latest.revision, force: true });
    }
    if (result?.ok) await observeRemoteRevision();
    return result;
  }

  async function manualDownload() {
    return pullRemote({ since: 0, force: true, full: true, manual: true });
  }

  async function syncNowCore({ forceFullRecovery = false, explicit = false, listChangesOnly = false } = {}) {
    if (!await cloudProviderSelected()) return { ok: true, skipped: true, reason: 'GitHub-only provider selected' };
    // A bulk update can write lists repeatedly for minutes. Wait for its
    // quiet period rather than merging partially updated lists mid-operation.
    if (!explicit) {
      const snapshot = await storageGet([LIST_QUIET_UNTIL_KEY]);
      const quietUntil = Number(snapshot[LIST_QUIET_UNTIL_KEY] || 0);
      if (quietUntil > now()) {
        chrome.alarms.create(LIST_SETTLED_ALARM, { when: quietUntil });
        return { ok: true, skipped: true, reason: "list_update_in_progress" };
      }
    }
    const { state, auth, prefs } = await getSyncContext();
    if (!state.accountId || !auth.token) return { ok: false, error: "not_linked", message: "This device is not linked to a QoL account." };
    if ((state.paused || !state.automatic) && !explicit) return { ok: false, error: "paused", message: "Automatic sync is paused on this device." };
    if (listChangesOnly) return syncListData({ changesOnly: true });
    const pending = await readPendingPatch(state);
    if (!explicit && pending && canAutoUpload(prefs) && pending.due > now()) return syncListData({ explicit: false });

    const localBefore = await strictStorageGet([REVISION_KEY]);
    const localRevision = Number(localBefore[REVISION_KEY] || 0) || 0;
    const hadUnsyncedLocalRevision = localRevision > Number(state.lastLocalStorageRevision || 0);

    if (prefs.mode === "manual" || prefs.mode === "off") {
      if (prefs.mode === "manual" && explicit) {
        if (hadUnsyncedLocalRevision) return {ok:false,error:"manual_settings_recovery_needed",message:"Local changes were not fully journaled; no cloud download or full overwrite performed."};
        const downloaded = await manualDownload();
        if (!downloaded?.ok) return downloaded;
        // Explicit Sync Now must never upload a stale full local snapshot.
        await saveStatePatch({ lastLocalStorageRevision: localRevision });
      }
      return syncListData({ explicit });
    }

    if (prefs.mode === "upload-only") {
      if (!explicit && !forceFullRecovery && !hadUnsyncedLocalRevision && !prefs.fullUploadNeeded) {
        return syncListData({ explicit });
      }
      const uploaded = await manualUpload();
      if (!uploaded?.ok) return uploaded;
      return syncListData({ explicit });
    }

    const pulled = await pullRemote({ full: prefs.fullDownloadNeeded, force: explicit });
    if (!pulled?.ok) return pulled;

    if (prefs.mode === "download-only") {
      // Local edits are intentionally not cloud-authoritative on this device.
      await saveStatePatch({ lastLocalStorageRevision: localRevision });
      return syncListData({ explicit, listsCovered: pulled.listsCovered });
    }

    if (forceFullRecovery || hadUnsyncedLocalRevision || prefs.fullUploadNeeded) {
      const afterPullState = (await getSyncContext()).state;
      const pushed = await pushFullLocalSettings({ baseRevision: afterPullState.lastRevision, force: explicit });
      if (!pushed?.ok) return pushed;
      const repulled = await pullRemote();
      if (!repulled?.ok) return repulled;
    }

    return syncListData({ explicit, listsCovered: pulled.listsCovered && !(forceFullRecovery || hadUnsyncedLocalRevision || prefs.fullUploadNeeded) });
  }

  async function syncNowInternal(options = {}) {
    // GitHub-only pauses automatic Cloud activity; explicit Cloud controls still work.
    if (!options.explicit && !(await cloudProviderSelected())) return { ok:true, skipped:true, reason:"github_only" };
    // Sync calls are serialized through queued(). A receipt is published only
    // after the entire settings + list synchronization succeeds.
    const receipt = { at: 0, downloaded: {}, uploaded: {}, localTotals: {},
      settingsDownloaded: 0, verified: true };
    activeSyncReceipt = receipt;
    try {
      if (options.explicit) {
        const pending = await flushPendingPatch({ explicit: true });
        if (!pending?.ok) return pending;
      }
      const result = await syncNowCore(options);
      if (!result?.ok || (result.skipped && result.reason)) return result;
      if (!receipt.networkConfirmed) return { ...result, skipped: true, reason: "no_cloud_operation" };
      delete receipt.networkConfirmed;
      const value = await strictStorageGet(LIST_NAMES.map(scope => LIST_SOURCES[scope].storage));
      for (const scope of LIST_NAMES) {
        const key=LIST_SOURCES[scope].storage, raw=value[key];
        if (Object.hasOwn(value,key) && (LIST_SOURCES[scope].kind === "array" ? !Array.isArray(raw) : !raw || !Array.isArray(raw.ids))) throw new Error("Invalid saved-list receipt projection");
        receipt.localTotals[scope] = listIds(raw, scope).length;
      }
      receipt.at = now();
      // The receipt verifies local application and successful cloud responses.
      // It never says a *different* device has received its changes.
      await saveStatePatch({ lastReceipt: receipt, lastSyncAt: receipt.at,
        lastSyncAttemptAt: receipt.at, lastError: "", lastErrorAt: 0 });
      return { ...result, receipt };
    } catch(error) {
      return recordFailure(error,"Saved-list or settings sync failed");
    } finally {
      activeSyncReceipt = null;
    }
  }

  async function createAccount(meta = {}) {
    const current = await getStateAndAuth();
    if (current.state.accountId && current.auth.token) return { ok: false, error: "already_linked", message: "This device is already linked." };

    try {
      const result = await api("/v1/account", {
        method: "POST",
        body: {
          deviceName: String(meta.deviceName || "QoL desktop").slice(0, 80),
          platform: String(meta.platform || "desktop").slice(0, 40),
          clientVersion: String(meta.clientVersion || "0.2.26").slice(0, 40)
        }
      });
      const state = {
        ...normalizeState(current.state),
        deviceId: String(result.deviceId || current.state.deviceId || randomUuid()),
        accountId: String(result.accountId || ""),
        linkedAt: now(),
        automatic: true,
        paused: false,
        lastRevision: Math.max(0, Number(result.revision || 0)),
        lastListRevision: 0,
        lastSyncAt: 0,
        lastSyncAttemptAt: now(),
        lastError: "",
        lastErrorAt: 0,
        lastStatus: "Account created", lastReceipt: null
      };
      await storageSet({
        [STATE_KEY]: state,
        [AUTH_KEY]: { token: String(result.deviceToken || "") },
        [LIST_LEDGER_KEY]: normalizeListLedger(null),
        [BLOCK_PROOF_KEY]: {},
        [BLOCK_STATUS_KEY]: {},
        [DEVICE_PREFS_KEY]: normalizeDevicePrefs({ mode: "upload-only", allowedKeys: null, scopes: [], fullUploadNeeded: true, fullDownloadNeeded: false })
      });
      await ensureSyncAlarm();
      const pushed = await pushFullLocalSettings({ baseRevision: state.lastRevision, force: true });
      if (!pushed?.ok) {
        return {
          ok: true,
          accountId: state.accountId,
          deviceId: state.deviceId,
          initialSyncOk: false,
          sync: pushed
        };
      }
      await observeRemoteRevision();
      return {
        ok: true,
        accountId: state.accountId,
        deviceId: state.deviceId,
        initialSyncOk: true,
        sync: pushed
      };
    } catch (error) {
      return recordFailure(error, "Account creation failed");
    }
  }

  async function linkAccount(code, meta = {}, initialOptions = {}) {
    const normalizedCode = String(code || "").trim();
    if (!normalizedCode) return { ok: false, error: "missing_code", message: "Enter a link code first." };
    const current = await getStateAndAuth();
    if (current.state.accountId && current.auth.token) return { ok: false, error: "already_linked", message: "This device is already linked." };

    try {
      const result = await api("/v1/link", {
        method: "POST",
        body: {
          code: normalizedCode,
          deviceName: String(meta.deviceName || "QoL desktop").slice(0, 80),
          platform: String(meta.platform || "desktop").slice(0, 40),
          clientVersion: String(meta.clientVersion || "0.2.26").slice(0, 40)
        }
      });
      const state = {
        ...normalizeState(current.state),
        deviceId: String(result.deviceId || current.state.deviceId || randomUuid()),
        accountId: String(result.accountId || ""),
        linkedAt: now(),
        automatic: true,
        paused: false,
        lastRevision: 0,
        lastListRevision: 0,
        lastSyncAt: 0,
        lastSyncAttemptAt: now(),
        lastError: "",
        lastErrorAt: 0,
        lastStatus: "Linked — waiting for this device's sync choices", lastReceipt: null
      };
      await storageSet({
        [STATE_KEY]: state,
        [AUTH_KEY]: { token: String(result.deviceToken || "") },
        [LIST_LEDGER_KEY]: normalizeListLedger(null),
        [BLOCK_PROOF_KEY]: {},
        [BLOCK_STATUS_KEY]: {},
        [DEVICE_PREFS_KEY]: normalizeDevicePrefs({
          mode: initialOptions?.mode === "download-only" ? "download-only" : "off",
          allowedKeys: initialOptions?.blockedOnly ? [] : null,
          listModes: initialOptions?.blockedOnly ? { blockedBots: initialOptions?.blockedListMode === "download-only" ? "download-only" : "two-way" } : {},
          fullDownloadNeeded: initialOptions?.mode === "download-only", fullUploadNeeded: false
        })
      });
      const context = await getSyncContext();
      await ensureSyncAlarm();
      let firstSync = { ok: true, changed: 0, skipped: true };
      if (context.prefs.mode === "download-only") firstSync = await pullRemote({ since: 0, force: true, full: true });
      if (context.prefs.listModes.blockedBots === "two-way" && firstSync?.ok) {
        firstSync = await syncListData({ explicit: true });
      }
      const local = await storageGet([REVISION_KEY]);
      await saveStatePatch({ lastLocalStorageRevision: Number(local[REVISION_KEY] || 0) || 0 });
      return {
        ok: true,
        accountId: state.accountId,
        deviceId: state.deviceId,
        initialSyncOk: !!firstSync?.ok,
        sync: firstSync
      };
    } catch (error) {
      return recordFailure(error, "Link failed");
    }
  }

  async function createLinkCode() {
    const { state, auth } = await getStateAndAuth();
    if (!state.accountId || !auth.token) return { ok: false, error: "not_linked", message: "Create or link a QoL account first." };
    try {
      return await api("/v1/link-code", { method: "POST", token: auth.token, body: {} });
    } catch (error) {
      return recordFailure(error, "Could not create link code");
    }
  }

  async function listDevices() {
    const { state, auth } = await getStateAndAuth();
    if (!state.accountId || !auth.token) return { ok: false, error: "not_linked", message: "This device is not linked." };
    try {
      const result = await api("/v1/devices", { token: auth.token });
      const current = await getStateAndAuth();
      if (current.state.accountId !== state.accountId || current.state.deviceId !== state.deviceId || current.auth.token !== auth.token) {
        return { ok: false, error: "session_changed", message: "The linked account changed. Refresh the device list." };
      }
      if (!Array.isArray(result.devices)) return { ok: false, error: "invalid_device_list", message: "The sync service did not return a device list." };
      return result;
    } catch (error) {
      // A read-only list failure must not overwrite a concurrent sync receipt/status.
      return { ok: false, error: error?.code || "sync_error", httpStatus: Number(error?.status || 0), message: safeErrorMessage(error) };
    }
  }

  async function revokeDevice(deviceId) {
    const { state, auth } = await getStateAndAuth();
    if (!state.accountId || !auth.token) return { ok: false, error: "not_linked", message: "This device is not linked." };
    const target = String(deviceId || "").trim();
    if (!target) return { ok: false, error: "missing_device", message: "Choose a device first." };
    try {
      const result = await api(`/v1/devices/${encodeURIComponent(target)}`, { method: "DELETE", token: auth.token });
      if (target === state.deviceId) {
        await disconnectLocal();
      }
      return result;
    } catch (error) {
      return recordFailure(error, "Could not unlink device");
    }
  }

  async function disconnectLocal() {
    const data = await storageGet([STATE_KEY]);
    const current = normalizeState(data[STATE_KEY]);
    const next = {
      ...current,
      deviceId: randomUuid(),
      deviceCreatedAt: now(),
      accountId: "",
      linkedAt: 0,
      automatic: true,
      paused: false,
      lastRevision: 0,
      lastListRevision: 0,
      lastSyncAt: 0,
      lastSyncAttemptAt: 0,
      lastLocalStorageRevision: 0,
      lastError: "",
      lastErrorAt: 0,
      lastStatus: "Not linked", lastReceipt: null
    };
    await storageRemove([AUTH_KEY, DEVICE_PREFS_KEY,BLOCK_PROOF_KEY,BLOCK_STATUS_KEY,LIST_LEDGER_KEY]);
    await storageSet({ [STATE_KEY]: next });
    try { await chrome.alarms.clear(ALARM_NAME); } catch {}
    await storageRemove([PATCH_KEY, LIST_QUIET_UNTIL_KEY]);
    try { await chrome.alarms.clear(PATCH_ALARM); await chrome.alarms.clear(LIST_SETTLED_ALARM); } catch {}
    return { ok: true };
  }

  async function setPaused(paused) {
    const { state, auth } = await getStateAndAuth();
    if (!state.accountId || !auth.token) return { ok: false, error: "not_linked", message: "This device is not linked." };
    await saveStatePatch({ paused: !!paused, lastStatus: paused ? "Paused" : "Resumed" });
    await ensureSyncAlarm();
    if (!paused) { await schedulePendingAlarms(); return { ok: true, paused: false }; }
    try { await chrome.alarms.clear(PATCH_ALARM); await chrome.alarms.clear(LIST_SETTLED_ALARM); } catch {}
    return { ok: true, paused: true };
  }

  async function setDevicePrefs(input = {}) {
    const context = await getSyncContext();
    const previous = context.prefs;
    const requested = normalizeDevicePrefs({ ...previous, ...(input || {}) });
    const allowedChanged = !sameAllowedKeys(previous.allowedKeys, requested.allowedKeys);
    const uploadBecameActive = !canAutoUpload(previous) && canAutoUpload(requested);
    const downloadBecameActive = !canAutoDownload(previous) && canAutoDownload(requested);
    const next = {
      ...requested,
      fullUploadNeeded: previous.fullUploadNeeded || allowedChanged || uploadBecameActive,
      fullDownloadNeeded: previous.fullDownloadNeeded || allowedChanged || downloadBecameActive
    };
    await saveDevicePrefs(next);
    if (LIST_NAMES.some(name => listMayDownload(requested, name) && !listMayDownload(previous, name))) {
      // A newly enabled download scope must fetch old cloud data too, not just
      // changes since the previous (unrelated) scope's last revision.
      await saveStatePatch({ lastListRevision: 0 });
    }
    await ensureSyncAlarm();
    await schedulePendingAlarms();
    if (LIST_NAMES.some(name => requested.listModes[name] !== "off" && previous.listModes[name] === "off")) {
      const initialized = await initializeSelectedLists(next);
      if (!initialized?.ok) return initialized;
    }
    await schedulePendingAlarms();
    return { ok: true, prefs: next };
  }

  // Manual, read-only audit. It returns counts/sizes ONLY; never exposes
  // saved settings, list members, credentials, or raw cloud payloads to Settings.
  // The byte count is the current serialized value payload, not billed D1/KV
  // storage usage or any historical sync log maintained by the server.
  async function inspectCloudStorage() {
    const { state, auth, prefs } = await getSyncContext();
    if (!state.accountId || !auth.token) return { ok: false, error: "not_linked", message: "Link this device before checking cloud storage." };
    const values = new Map();
    let cursor = 0;
    let revision = 0;
    let pages = 0;
    let complete = false;
    try {
      for (; pages < 40; pages++) {
        const result = await api(`/v1/sync?since=${encodeURIComponent(cursor)}`, { token: auth.token });
        for (const [key, value] of Object.entries(result.changes || {})) values.set(key, value);
        for (const key of result.deletedKeys || []) values.delete(key);
        revision = Math.max(revision, Number(result.revision || 0));
        if (!result.hasMore) { complete = true; pages++; break; }
        const next = Number(result.maxReturnedRevision || 0);
        if (!Number.isFinite(next) || next <= cursor) throw new Error("Cloud audit pagination did not advance. No storage estimate was produced.");
        cursor = next;
      }
      if (!complete) throw new Error("Cloud audit exceeded the safe 40-page limit. No partial estimate was reported.");
      const encoder = new TextEncoder();
      const byteSize = text => encoder.encode(text).byteLength;
      const lists = {};
      for (const scope of LIST_NAMES) lists[scope] = { cloudParts: 0, recordedOperations: 0, active: 0, removals: 0, devices: 0, payloadBytes: 0 };
      const best = Object.fromEntries(LIST_NAMES.map(name => [name, new Map()]));
      const devices = Object.fromEntries(LIST_NAMES.map(name => [name, new Set()]));
      let payloadBytes = 0;
      let settingCount = 0;
      let settingBytes = 0;
      let otherKeys = 0;
      for (const [key, value] of values) {
        const bytes = byteSize(JSON.stringify(key) + ":" + JSON.stringify(value));
        payloadBytes += bytes;
        const parsed = parseListDataKey(key);
        if (!parsed) {
          if (key.startsWith(LIST_DATA_PREFIX)) otherKeys++;
          else { settingCount++; settingBytes += bytes; }
          continue;
        }
        const summary = lists[parsed.scope];
        summary.cloudParts++;
        summary.payloadBytes += bytes;
        devices[parsed.scope].add(parsed.device);
        if (!Array.isArray(value?.entries)) continue;
        for (const entry of value.entries) {
          if (!Array.isArray(entry) || !validListMember(entry[0])) continue;
          const id = String(entry[0]);
          if (id.startsWith("name:") && parsed.scope !== "blockedBots") continue;
          const op = [Number(entry[1]) || 0, Number(entry[2]) === 1 ? 1 : 0];
          summary.recordedOperations++;
          best[parsed.scope].set(id, chooseListOp(best[parsed.scope].get(id), op));
        }
      }
      const localLedger = await readListLedger();
      const localInfo = await storageGet(LIST_NAMES.map(name => LIST_SOURCES[name].storage));
      let pendingParts = 0;
      for (const scope of LIST_NAMES) {
        const summary = lists[scope];
        summary.devices = devices[scope].size;
        const cloudLedger=scope==="blockedBots"?normalizeListLedger({cloud:Object.fromEntries([...values].filter(([key])=>parseListDataKey(key)?.scope===scope))}):null;
        const operations = cloudLedger?Object.values(bestListOperations(cloudLedger,scope)):[...best[scope].values()];
        if(cloudLedger)summary.unverifiedRemovals=operations.filter(op=>op[1]===0&&!removalProof(op)).length;
        summary.active = operations.filter(op => Number(op[1]) === 1).length;
        summary.removals = operations.length - summary.active;
        summary.local = listIds(localInfo[LIST_SOURCES[scope].storage], scope).length;
        summary.direction = prefs.listModes[scope] || "off";
        summary.pendingParts = new Set(localLedger.dirty[scope] || []).size;
        pendingParts += summary.pendingParts;
      }
      return {
        ok: true, revision, pages, keyCount: values.size,
        settingCount, settingBytes, listPayloadBytes: payloadBytes - settingBytes,
        estimatedPayloadBytes: payloadBytes, otherKeys,
        localLedgerBytes: byteSize(JSON.stringify(localLedger)),
        pendingParts, lists,
        at: now(),
        estimateOnly: true
      };
    } catch (error) {
      // A failed diagnostic must NOT alter sync state, sync cursors, lists, or alarms.
      return { ok: false, error: "cloud_audit_failed", message: safeErrorMessage(error) };
    }
  }

  async function status() {
    const { state, auth, prefs } = await getSyncContext();
    return {
      ok: true,
      apiBase: API_BASE,
      linked: !!(state.accountId && auth.token),
      hasCredential: !!auth.token,
      state,
      prefs,
      pendingCount: Object.keys((await readPendingPatch(state))?.ops || {}).length,
      backoff: await getBackoff(),
      supportedLists: LIST_NAMES,
      blockProtection: (await storageGet([BLOCK_STATUS_KEY]))[BLOCK_STATUS_KEY] || {}
    };
  }

  async function readPendingPatch(state) {
    const saved = (await strictStorageGet([PATCH_KEY]))[PATCH_KEY];
    return saved?.accountId === state.accountId && saved?.deviceId === state.deviceId && saved?.ops && Object.keys(saved.ops).length ? saved : null;
  }
  async function recordPendingPatch(ops, localRevision, previousRevision = null) {
    const { state, prefs } = await getSyncContext();
    if (!state.accountId || !(canAutoUpload(prefs) || prefs.mode === "manual")) return;
    const allowed = Object.fromEntries(Object.entries(ops).filter(([key]) => keyAllowed(prefs, key)));
    const existing = await readPendingPatch(state);
    const covered = Math.max(state.lastLocalStorageRevision || 0, Number(existing?.revision || 0));
    const contiguous = previousRevision != null && Number(previousRevision) <= covered && localRevision >= covered;
    if (!Object.keys(allowed).length) {
      if (!contiguous || !localRevision) return;
      if (existing) {
        existing.revision = Math.max(existing.revision, localRevision);
        if (!await storageSet({ [PATCH_KEY]: existing })) throw new Error("Could not save pending settings revision");
      } else if (localRevision > state.lastLocalStorageRevision) await saveStatePatch({ lastLocalStorageRevision: localRevision });
      return;
    }
    const pending = existing || { accountId: state.accountId, deviceId: state.deviceId, ops: {}, revision: covered };
    pending.ops = { ...pending.ops, ...allowed };
    if (localRevision && !contiguous) pending.recoveryNeeded = true;
    pending.revision = Math.max(pending.revision, localRevision);
    pending.due = now() + prefs.settingsUploadDelayMinutes * 60000;
    if (!await storageSet({ [PATCH_KEY]: pending })) throw new Error("Could not save pending settings changes");
    await schedulePendingAlarms();
  }
  async function schedulePendingAlarms() {
    const { state, auth, prefs } = await getSyncContext();
    if (!state.accountId || !auth.token || state.paused || !state.automatic || !await cloudProviderSelected()) return;
    const backoff = await getBackoff();
    const pending = await readPendingPatch(state);
    const ledger = await readListLedger();
    const legacyUntil = Number((await storageGet([LIST_QUIET_UNTIL_KEY]))[LIST_QUIET_UNTIL_KEY] || 0);
    const listDeadlines = LIST_NAMES.filter(scope => listMayUpload(prefs, scope) && (ledger.dirty[scope] || []).length).map(scope => Number(ledger.due[scope] || 0) || Math.max(1, legacyUntil));
    const schedule = async (name, due) => {
      if (!due) { await chrome.alarms.clear(name); return; }
      const when = Math.max(now()+60000, due, Number(backoff.until || 0));
      const existing = await readAlarm(name);
      if (existing && due <= now() && existing.scheduledTime >= Number(backoff.until || 0) && existing.scheduledTime <= when) return;
      if (!existing || Math.abs(existing.scheduledTime - when) > 1000) chrome.alarms.create(name, { when });
    };
    await schedule(PATCH_ALARM, canAutoUpload(prefs) && pending ? pending.due : 0);
    await schedule(LIST_SETTLED_ALARM, listDeadlines.length ? Math.min(...listDeadlines) : 0);
  }
  async function manualPatchRebase(state,auth,changes,deleted) {
    const targets=new Set([...Object.keys(changes),...deleted]);
    const remote=new Map();let cursor=Number(state.lastRevision||0),revision=cursor,complete=false;
    for(let page=0;page<40;page++){
      const result=await api(`/v1/sync?since=${encodeURIComponent(cursor)}`,{token:auth.token});
      if(!result||!Number.isSafeInteger(result.revision)||result.revision<cursor||!result.changes||typeof result.changes!=="object"||Array.isArray(result.changes)||!Array.isArray(result.deletedKeys))throw Error("Cloud change evidence incomplete; pending settings retained.");
      for(const [key,value] of Object.entries(result.changes))if(targets.has(key))remote.set(key,{value});
      for(const key of result.deletedKeys)if(targets.has(key))remote.set(key,{deleted:true});
      revision=Math.max(revision,result.revision);
      if(!result.hasMore){complete=true;break;}
      const next=Number(result.maxReturnedRevision);
      if(!Number.isSafeInteger(next)||next<=cursor||next>revision)throw Error("Cloud change cursor invalid; pending settings retained.");
      cursor=next;
    }
    if(!complete)throw Error("Cloud change history incomplete; pending settings retained.");
    const conflict=[...remote].some(([key,op])=>op.deleted?!deleted.includes(key):!Object.hasOwn(changes,key)||!equalValue(changes[key],op.value));
    if(conflict)return null;
    const latest=await getSyncContext();
    if(latest.state.accountId!==state.accountId||latest.state.deviceId!==state.deviceId||latest.auth.token!==auth.token||latest.prefs.mode!=="manual")throw Error("Sync account or mode changed; pending settings retained.");
    return revision;
  }
  async function flushPendingPatch({ explicit = false } = {}) {
    const { state, prefs, auth } = await getSyncContext();
    const pending = await readPendingPatch(state);
    if (!pending || !(canAutoUpload(prefs) || (explicit && prefs.mode === "manual")) || (!explicit && (state.paused || !state.automatic || pending.due > now()))) return { ok: true, skipped: true };
    const changes = {}, deleted = [];
    for (const [key, op] of Object.entries(pending.ops)) {
      if (!keyAllowed(prefs, key)) continue;
      if (op.deleted) deleted.push(key); else changes[key] = op.value;
    }
    if(prefs.mode==="manual"&&pending.recoveryNeeded)return {ok:false,error:"manual_settings_recovery_needed",message:"Some local changes were not journaled; no automatic overwrite was performed."};
    const ackRevision = pending.recoveryNeeded ? 0 : pending.revision;
    let first = await pushPatchBatches(changes, deleted, { localRevision: ackRevision, force: explicit });
    if (first?.conflict && prefs.mode === "manual") {
      let revision;
      try{revision=await manualPatchRebase(state,auth,changes,deleted);}catch{return {...first,message:"Could not verify cloud changes; pending local changes retained."};}
      if(revision===null)return {...first,message:"Cloud and local settings changed the same field; pending local changes retained. Review before retrying."};
      first=await pushPatchBatches(changes,deleted,{baseRevision:revision,localRevision:ackRevision,force:true});
      if(!first?.ok)return {...first,message:"Cloud changed during reconciliation; pending local changes retained."};
    }
    if (first?.conflict) {
      let retryChanges = changes;
      if (prefs.mode === "two-way") {
        const pulled = await pullRemote({ force: explicit });
        if (!pulled?.ok) return pulled;
        retryChanges = await mergeConflictArrays(changes, first.conflictKeys);
      } else {
        const observed = await observeRemoteRevision();
        if (!observed?.ok) return observed;
      }
      const latest = (await getSyncContext()).state;
      first = await pushPatchBatches(retryChanges, deleted, { baseRevision: latest.lastRevision, localRevision: ackRevision, force: explicit });
    }
    if (first?.ok) {
      if (!await storageRemove([PATCH_KEY])) throw new Error("Could not clear acknowledged local settings queue");
      if (prefs.mode === "two-way") await pullRemote({ force: explicit });
    } else {
      pending.due = Math.max(now()+30*60000, Number((await getBackoff()).until || 0));
      await storageSet({ [PATCH_KEY]: pending });
    }
    return first;
  }
  async function postponePendingPatch(state) {
    const pending = await readPendingPatch(state);
    if (!pending) return;
    pending.due = Math.max(pending.due || 0, now()+30*60000, Number((await getBackoff()).until || 0));
    await storageSet({ [PATCH_KEY]: pending });
  }
  async function automaticRun(kind) {
    try {
      const { state } = await getSyncContext();
      if (!state.accountId || state.paused || !state.automatic || !await cloudProviderSelected()) return;
      if (Number((await getBackoff()).until || 0) > now()) return;
      if (kind === PATCH_ALARM) {
        const result = await flushPendingPatch();
        if (!result?.ok) await postponePendingPatch(state);
      }
      else if (kind === LIST_SETTLED_ALARM) {
        const result = await syncNowInternal({ listChangesOnly: true });
        if (!result?.ok) {
          const ledger = await readListLedger();
          for (const scope of LIST_NAMES) if ((ledger.dirty[scope] || []).length && Number(ledger.due[scope] || 0) <= now()) ledger.due[scope] = now()+30*60000;
          await writeListLedger(ledger);
        }
      } else {
        const pushed = await flushPendingPatch();
        if (pushed?.ok) await syncNowInternal();
        else await postponePendingPatch(state);
      }
    } finally { await schedulePendingAlarms(); }
  }

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    if(changes[SCANNER_RECEIPT]||changes[STATE_KEY]||changes.dsGithubBackupPrefsV1||Object.keys(changes).some(k=>k.startsWith("dsqPrivateForYouAutoV1:")||k.startsWith("dsqPrivateForYouSyncConsentV1:")))void schedulePrivateFy().catch(()=>{});
    if (changes.dsGithubBackupPrefsV1) queued(async () => { await ensureSyncAlarm(); await schedulePendingAlarms(); await ensureScannerAlarm({soon:true}); await schedulePrivateFy(); }).catch(() => {});
    const stateChange=changes[STATE_KEY],a=stateChange?.oldValue,b=stateChange?.newValue;
    if(stateChange&&(a?.accountId!==b?.accountId||a?.deviceId!==b?.deviceId||a?.paused!==b?.paused||a?.automatic!==b?.automatic)||changes[SCANNER_SYNC_CONFIG]){
      queued(async()=>{if(stateChange&&(a?.accountId!==b?.accountId||a?.deviceId!==b?.deviceId)){const cfg=(await strictStorageGet([SCANNER_SYNC_CONFIG]))[SCANNER_SYNC_CONFIG];if(scannerSharing(cfg)&&!scannerConfigMatches(cfg,normalizeState(b))){try{await scannerVault("delete",scannerVaultId(cfg));}catch{}await storageRemove([SCANNER_SYNC_CACHE,"dsqPersonaCorrectionsCloudCacheV1"]);}}await ensureScannerAlarm({soon:true});}).catch(()=>{});
    }
    if(Object.keys(changes).some(k=>k.startsWith("dsqPersonaHistoryCorrectionsV1:")))queued(async()=>{const c=(await strictStorageGet([SCANNER_SYNC_CONFIG]))[SCANNER_SYNC_CONFIG];if(c?.personaCorrections===true&&scannerUpload(c)&&changes[correctionKey(c.scope)])await ensureScannerAlarm({soon:true});}).catch(()=>{});
    if(Object.keys(changes).some(k=>/^(dsqForYouUsageV1|dsqIdleFavoritesV1|dsqScannerCollectionsV2|dsqScannerMetadataV2):/.test(k)))queued(async()=>{
      const c=(await strictStorageGet([SCANNER_SYNC_CONFIG]))[SCANNER_SYNC_CONFIG];
      if(scannerUpload(c)&&scannerDataKeys(c.scope).some(k=>changes[k]))await ensureScannerAlarm({soon:true});
    }).catch(()=>{});
    const jobChange=changes[SCANNER_JOB];
    const lightDone=j=>j&&Object.entries(j.tasks||{}).filter(([k])=>k!=="history").every(([,v])=>["complete","partial","error"].includes(v.state));
    if(jobChange&&lightDone(jobChange.newValue)&&!lightDone(jobChange.oldValue))queued(()=>ensureScannerAlarm({soon:true})).catch(()=>{});
    if(jobChange&&["finished","paused","cancelled"].includes(jobChange.newValue?.phase)&&jobChange.oldValue?.phase!==jobChange.newValue.phase)queued(()=>ensureScannerAlarm({soon:true})).catch(()=>{});

    const localRevision = Number(changes?.[REVISION_KEY]?.newValue || 0) || 0;
    const previousRevision = changes?.[REVISION_KEY] ? Number(changes[REVISION_KEY].oldValue || 0) : null;
    const ops = {};

    for (const [storageKey, change] of Object.entries(changes || {})) {
      if (!storageKey.startsWith(GRANULAR_PREFIX)) continue;
      const settingKey = storageKey.slice(GRANULAR_PREFIX.length);
      if (!settingKey) continue;

      const expected = remoteExpectedWrites.get(storageKey);
      if (expected) {
        const matches = expected.deleted
          ? change?.newValue === undefined
          : equalValue(change?.newValue, expected.value);
        if (matches) {
          remoteExpectedWrites.delete(storageKey);
          continue;
        }
        remoteExpectedWrites.delete(storageKey);
      }

      if (equalValue(change?.oldValue, change?.newValue)) continue;
      ops[settingKey] = change?.newValue === undefined ? { deleted: true } : { value: change.newValue };
    }

    if (Object.keys(ops).length || localRevision) queued(() => recordPendingPatch(ops, localRevision, previousRevision)).catch(() => {});
    for (const [scope, info] of Object.entries(LIST_SOURCES)) {
      if (changes?.[info.storage]) queued(async()=>{try{await recordLocalListChange(scope,changes[info.storage].newValue);}catch(error){await recordFailure(error,"Saved-list change not journaled");}}).catch(()=>{});
    }
  });

  chrome.alarms.onAlarm.addListener(alarm => {
    if(alarm?.name===PRIVATE_FY_ALARM){void dispatchPrivateFy().catch(()=>{});return;}
    if([SCANNER_SYNC_ALARM,SCANNER_UPLOAD_ALARM].includes(alarm?.name)){queued(()=>autoScannerRun()).catch(()=>{});return;}
    if (![ALARM_NAME, LIST_SETTLED_ALARM, PATCH_ALARM].includes(alarm?.name)) return;
    queued(() => automaticRun(alarm.name)).catch(() => {});
  });

  chrome.runtime.onStartup.addListener(() => {
    queued(async () => {
      await ensureSyncAlarm();
      await ensureScannerAlarm({soon:true});
      await schedulePrivateFy();
      const {state,auth,prefs}=await getSyncContext();
      if(state.accountId&&auth.token&&state.automatic&&!state.paused&&await cloudProviderSelected()){
        try{await initializeSelectedLists(prefs);}catch(error){await recordFailure(error,"Saved-list startup reconciliation failed");}
      }
      await schedulePendingAlarms();
    }).catch(()=>{});
  });

  chrome.runtime.onInstalled.addListener(() => {
    queued(async () => { await ensureSyncAlarm(); await schedulePendingAlarms(); await ensureScannerAlarm({soon:true}); await schedulePrivateFy(); }).catch(() => {});
  });

  // Separate encrypted scanner projection. One atomic patch: manifest + up to 19 encrypted chunks.
  // Ordinary sync must never project these ciphertext records into settings.
  async function privateScannerTransport(message,sender,internal=false){
    if(!internal&&(sender.id!==chrome.runtime.id||!/^https:\/\/(?:www\.)?spicychat\.ai\//.test(sender.url||'')||sender.frameId!==0))throw Error('Private scanner sync requires the top-level SpicyChat page.');
    const scope=String(message.scope||'');
    if(!internal){const preset=(await strictStorageGet([SCANNER_SYNC_CONFIG]))[SCANNER_SYNC_CONFIG];if(preset?.role==="off"||preset?.role==="receiver"&&["write","write-shards","convert-format"].includes(message.action))throw Error("This device's scanner preset does not allow that transfer. Change it in Account & Sync.");}
    if(!/^[a-f0-9]{64}$/.test(scope))throw Error('Invalid private account scope.');
    const {state,auth}=await getSyncContext();
    if(!state.accountId||!auth.token||state.paused||!await cloudProviderSelected())throw Error('Link and unpause QoL Cloud Sync first.');
    let shardMetrics=null;const manualShardAction=!internal&&["read-decoded","write-shards","convert-format"].includes(message.action);
    const corrections=internal&&message.kind==='personaCorrections';
    const library=internal&&message.kind==='personaLibrary';
    const cacheKey=library?'dsqPersonaLibraryCloudCacheV1':corrections?'dsqPersonaCorrectionsCloudCacheV1':SCANNER_SYNC_CACHE;
    const key=(library?'qolPrivatePersonaLibraryV1_':corrections?'qolPrivatePersonaCorrectionsV1_':'qolPrivateScannerV1_')+scope,chunkKey=i=>key+'_'+i;
    const validManifest=v=>v&&(!library&&(corrections?v.version===2:v.version===2||v.version===3)?shardShape(v):v.version===1&&/^[a-f0-9-]{36}$/.test(v.id||'')&&Number.isInteger(v.count)&&v.count>=1&&v.count<=19&&/^[A-Za-z0-9+/=]{24}$/.test(v.salt||''));
    const validChunk=v=>v&&/^[A-Za-z0-9+/=]{16}$/.test(v.iv||'')&&typeof v.cipher==='string'&&v.cipher.length<=48000&&/^[A-Za-z0-9+/=]+$/.test(v.cipher);
    // A scope/device/account-bound ciphertext cache makes a receiver's periodic
    // checks incremental, never a repeated download of the full cloud account.
    const cache=(await strictStorageGet([cacheKey]))[cacheKey];
    const bound=cache?.scope===scope&&cache.cloudAccount===state.accountId&&cache.deviceId===state.deviceId&&Number.isSafeInteger(cache.revision)&&cache.revision>=0;
    const byteMetrics={requestBodyBytes:0,responseBodyBytes:0};
    let cursor=bound?cache.revision:0,revision=0,complete=false,values=bound?{...cache.values}:{},fullRead=!bound,transferBytes=0,changedRecords=0;
    for(let page=0;page<40;page++){
      const r=await api('/v1/sync?since='+cursor,{token:auth.token,byteMetrics});revision=Number(r.revision);
      if(revision<cursor){cursor=0;values={};fullRead=true;continue;}
      for(const [k,v] of Object.entries(r.changes||{}))if(k===key||k.startsWith(key+'_')){values[k]=v;changedRecords++;transferBytes+=new TextEncoder().encode(JSON.stringify(v)).length;}
      for(const k of r.deletedKeys||[]){if(Object.hasOwn(values,k)){changedRecords++;delete values[k];}}
      if(!r.hasMore){complete=true;break;}
      const next=Number(r.maxReturnedRevision);if(!Number.isFinite(next)||next<=cursor)throw Error('Incomplete scanner cloud read.');cursor=next;
    }
    if(!complete)throw Error('Scanner cloud read exceeded page limit.');
    const manifest=values[key]??null;
    if(manifest&&!validManifest(manifest))throw Error('Unknown encrypted scanner snapshot.');
    const currentChunks=manifest?Array.from({length:manifest.count},(_,i)=>values[chunkKey(i)]):[];
    if(currentChunks.some(c=>!validChunk(c)))throw Error('Incomplete encrypted scanner snapshot. Nothing imported.');
    if((!bound||fullRead||revision!==cache.revision||changedRecords)&&!await storageSet({[cacheKey]:{scope,cloudAccount:state.accountId,deviceId:state.deviceId,revision,values}}))throw Error('Could not retain encrypted scanner cache.');
    if(message.action==='read')return {ok:true,manifest,chunks:currentChunks,fullRead,transferBytes,changedRecords,revision,...byteMetrics};
    if(manualShardAction){const d=await strictStorageGet([SCANNER_RECEIPT,privateFyConsentKey(scope)]);if(d[SCANNER_RECEIPT]?.key!==scope||d[privateFyConsentKey(scope)]!==true)throw Error("Verify the current SpicyChat account and enable private transfer before incremental transfer.");}
    if(!internal&&message.action==="read-decoded"){
      if(!manifest||![2,3].includes(manifest.version)||!equalValue(manifest,message.expected))throw Error("Incremental scanner snapshot changed; retry.");
      const base=await privatePassKey(message.passphrase);
      const decoded=await scannerDecrypt(scope,{manifest,chunks:currentChunks},base);
      const latest=await getSyncContext(),d=await strictStorageGet([SCANNER_RECEIPT,SCANNER_SYNC_CONFIG,privateFyConsentKey(scope)]);if(latest.state.accountId!==state.accountId||latest.state.deviceId!==state.deviceId||latest.auth.token!==auth.token||latest.state.paused||d[SCANNER_RECEIPT]?.key!==scope||d[SCANNER_SYNC_CONFIG]?.role==="off"||d[privateFyConsentKey(scope)]!==true)throw Error("Account or scanner permission changed.");
      return {ok:true,decoded:scannerCausalPayload(decoded)};
    }
    if(!internal&&message.action==="convert-format"){
      if(manifest?.version===3)throw Error("Causal scanner history cannot be downgraded or replaced. Use automatic scanner sync to reconcile verified records.");
      if(!manifest||!equalValue(manifest,message.expected)||!["legacy","incremental"].includes(message.format))throw Error("Scanner snapshot changed or conversion format is invalid.");
      const base=await privatePassKey(message.passphrase),remote={manifest,chunks:currentChunks},decoded=await scannerDecrypt(scope,remote,base);
      if((message.format==="incremental")===(manifest.version===2))return {ok:true,unchanged:true};
      const encrypted=message.format==="incremental"?await shardEncrypt(scope,decoded,base,"scanner",remote):await scannerEncrypt(scope,decoded,base);
      if((await strictStorageGet([SCANNER_RECEIPT]))[SCANNER_RECEIPT]?.key!==scope)throw Error("Verified account changed.");
      if(message.format==="incremental")shardMetrics=encrypted;
      message={...message,action:"write",manifest:encrypted.manifest,chunks:encrypted.chunks,allowLegacyRecovery:message.format==="legacy"};
    }
    if(!internal&&message.action==="write-shards"){
      if(manifest?.version===3)throw Error("Use automatic scanner sync for causal records; manual replacement is disabled.");
      if(!equalValue(manifest,message.expected))throw Error("Scanner snapshot changed; retry.");
      const base=await privatePassKey(message.passphrase),remote={manifest,chunks:currentChunks};
      if(manifest)await scannerDecrypt(scope,remote,base);
      const encrypted=await shardEncrypt(scope,scannerValidate(scope,message.snapshot),base,"scanner",remote);
      if((await strictStorageGet([SCANNER_RECEIPT]))[SCANNER_RECEIPT]?.key!==scope)throw Error("Verified account changed.");
      shardMetrics=encrypted;message={...message,action:"write",manifest:encrypted.manifest,chunks:encrypted.chunks};
    }
    const next=message.manifest,chunks=message.chunks;
    if(message.action!=='write'||!validManifest(next)||!Array.isArray(chunks)||chunks.length!==next.count||chunks.some(c=>!validChunk(c))||!equalValue(manifest,message.expected))throw Error('Scanner snapshot changed or is invalid; retry.');
    if((!library&&!corrections&&manifest?.version===3&&next.version!==3||corrections&&manifest?.version===2&&next.version!==2))throw Error("Causal snapshot downgrade is disabled.");
    if(!internal&&next.version===3)throw Error("Enable causal scanner sync in Account & Sync to migrate.");
    if(manifest?.version===2&&next.version===1&&(internal||message.allowLegacyRecovery!==true))throw Error("Explicit legacy recovery is required.");
    if(!internal){const d=await strictStorageGet([SCANNER_SYNC_CONFIG,SCANNER_RECEIPT,privateFyConsentKey(scope)]),preset=d[SCANNER_SYNC_CONFIG];if(preset?.role==="off"||preset?.role==="receiver"||manualShardAction&&(d[SCANNER_RECEIPT]?.key!==scope||d[privateFyConsentKey(scope)]!==true))throw Error("Scanner upload device permission changed.");}
    const latest=await getSyncContext();
    if(latest.state.accountId!==state.accountId||latest.state.deviceId!==state.deviceId||latest.auth.token!==auth.token||latest.state.paused||!await cloudProviderSelected())throw Error('Sync account changed.');
    const changes={[key]:next};chunks.forEach((v,i)=>{if(!equalValue(v,currentChunks[i]))changes[chunkKey(i)]=v;});
    const deletedKeys=Array.from({length:Math.max(0,(manifest?.count||0)-next.count)},(_,i)=>chunkKey(next.count+i));
    // Combined changed/deleted keys remain at most 20. Revision protects against concurrent writes.
    if(internal){const current=(await strictStorageGet([SCANNER_SYNC_CONFIG]))[SCANNER_SYNC_CONFIG];if(!scannerConfigMatches(current,latest.state)||!scannerUpload(current)||current.scope!==scope||corrections&&current.personaCorrections!==true||(!corrections&&!library&&next.version===3&&manifest?.version!==3||corrections&&next.version===2&&manifest?.version!==2)&&current.causalScanner!==true)throw Error('Scanner upload consent or device role changed.');}
    if(library){const k='dsqPersonaConsentV1:'+scope,opt=(await strictStorageGet([k]))[k];if(!opt||opt.deviceId!==state.deviceId||opt.cloudAccount!==state.accountId||message.addingAvatars&&opt.avatars!==true)throw Error('Private Persona sync consent changed.');}
    const body={changes,deletedKeys,baseRevision:revision};
    const commit=await api('/v1/sync',{method:'POST',token:auth.token,body,byteMetrics});
    // Leave the old cache revision intact; the next incremental read observes the acknowledged patch.
    const uploadBytes=new TextEncoder().encode(JSON.stringify(body)).length;
    if(!internal&&shardMetrics){const m=shardMetrics;try{qolBackgroundTrace("scanner-sync-end","shared-scanner",{scannerSchema:1,outcome:"ok",payloadMeasured:true,bytes:transferBytes+uploadBytes,downloadBytes:transferBytes,uploadBytes,changedCloudKeys:changedRecords,reusedShards:m.reusedShards,changedPrivateRecords:m.changedRecords,reusedPrivateRecords:m.reusedRecords,deletedPrivateRecords:m.deletedRecords,serializationMs:m.serializationMs,encryptionMs:m.encryptionMs});}catch{}}
    return {ok:true,transferBytes,changedRecords,fullRead,uploadBytes,revision:Number(commit.revision),atomicCommitAcknowledged:true,...byteMetrics};
  }

  // Automated private scanner sharing is independent of ordinary settings/list directions.
  // Store only a non-extractable PBKDF2 CryptoKey in this extension origin's IndexedDB.
  // A manually entered passphrase is never retained or uploaded; each device enrolls itself.
  const scannerVaultId=(c)=>JSON.stringify([c.cloudAccount,c.deviceId,c.scope]);
  async function scannerVault(action,id,value){
    const db=await new Promise((resolve,reject)=>{
      const req=indexedDB.open("dsq-private-scanner-keys-v1",1);
      req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains("keys"))req.result.createObjectStore("keys");};
      req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(Error("Private key storage unavailable"));req.onblocked=()=>reject(Error("Private key storage blocked"));
    });
    try{return await new Promise((resolve,reject)=>{
      const tx=db.transaction("keys",action==="get"?"readonly":"readwrite"),store=tx.objectStore("keys");
      const req=action==="get"?store.get(id):action==="put"?store.put(value,id):store.delete(id);let result;
      req.onsuccess=()=>{result=req.result;};tx.oncomplete=()=>resolve(result);tx.onerror=tx.onabort=()=>reject(Error("Private key storage could not be confirmed"));
    });}finally{db.close();}
  }
  const scannerB64=v=>btoa(Array.from(v,b=>String.fromCharCode(b)).join(""));
  const scannerUn64=v=>Uint8Array.from(atob(v),c=>c.charCodeAt(0));
  const scannerDerive=(base,salt)=>crypto.subtle.deriveKey({name:"PBKDF2",salt,iterations:600000,hash:"SHA-256"},base,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
  const scannerAAD=(scope,id,i,n,kind="scanner")=>new TextEncoder().encode((kind==="personaLibrary"?"qol-private-persona-library-v1:":kind==="personaCorrections"?"qol-private-persona-corrections-v1:":kind==="forYou"?"qol-private-for-you-chunks-v2:":"qol-private-scanner-v1:")+scope+":"+id+":"+i+":"+n);
  const scannerUuid=id=>typeof id==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id);
  const scannerCount=v=>Number.isSafeInteger(v)&&v>=0?v:0;
  const scannerText=(v,n)=>typeof v==="string"?v.slice(0,n):"";
  function scannerBot(r){return {id:r.id.toLowerCase(),name:scannerText(r.name,200),title:scannerText(r.title,200),description:scannerText(r.description,600),definitionSizeCategory:scannerText(r.definitionSizeCategory,32),creator:scannerText(r.creator,120),tags:Array.isArray(r.tags)?r.tags.filter(t=>typeof t==="string").slice(0,40).map(t=>t.slice(0,100)):[]};}
  function scannerIds(ids){if(!Array.isArray(ids)||ids.length>150000||ids.some(id=>!scannerUuid(id)))throw Error("Invalid scanner IDs");const out=ids.map(id=>id.toLowerCase());if(new Set(out).size!==out.length)throw Error("Duplicate scanner IDs");return out.sort();}
  function scannerPersonaUse(a,b){const out={};for(const source of [a,b])for(const [id,n] of Object.entries(source||{}))if(scannerUuid(id)&&Number.isSafeInteger(n)&&n>0&&(Object.hasOwn(out,id)||Object.keys(out).length<100)){const key=id.toLowerCase();out[key]=Math.max(out[key]||0,n);}return out;}
  const scannerDataKeys=scope=>["dsqForYouUsageV1:","dsqIdleFavoritesV1:","dsqScannerCollectionsV2:","dsqScannerMetadataV2:","dsqScannerInventoryV2:"].map(k=>k+scope);
  function scannerProjection(scope,d){
    const keys=scannerDataKeys(scope),[u,f,c,m,inv]=keys.map(k=>d[k]);
    const bots=Array.isArray(u?.bots)?u.bots:[],meta=Object.values(m?.rows||{}),collections=Array.isArray(c?.rows)?c.rows.filter(r=>r?.verified===true):[];
    if(bots.length>50000||meta.length>150000||collections.length>10000||[...bots,...meta].some(r=>!scannerUuid(r?.id)))throw Error("Invalid or oversized scanner projection");
    return {version:1,account:scope,exportedAt:now(),
      usage:u?{version:1,checkedAt:scannerCount(u.checkedAt),complete:u.complete===true,rows:scannerCount(u.rows),bots:bots.map(r=>({...scannerBot(r),userMessageCount:scannerCount(r.userMessageCount),conversationCount:scannerCount(r.conversationCount),confirmedUse:scannerCount(r.confirmedUse),personaUse:scannerPersonaUse(r.personaUse)})).sort((a,b)=>a.id.localeCompare(b.id))}:null,
      favorites:f?{version:1,checkedAt:scannerCount(f.checkedAt),ids:scannerIds(f.ids)}:null,
      collections:c?{version:2,checkedAt:scannerCount(c.checkedAt),complete:c.complete===true,rows:collections.map(r=>{if(!scannerUuid(r.id)||r.itemCount!==r.ids?.length)throw Error("Invalid scanner collection membership");return {id:r.id.toLowerCase(),name:scannerText(r.name,200),itemCount:r.itemCount,ids:scannerIds(r.ids),verified:true};}).sort((a,b)=>a.id.localeCompare(b.id))}:null,
      metadata:m?{version:2,checkedAt:scannerCount(m.checkedAt),rows:Object.fromEntries(meta.filter(r=>scannerCount(r.nativeVerifiedAt)).sort((a,b)=>a.id.localeCompare(b.id)).map(r=>[r.id.toLowerCase(),{...scannerBot(r),nativeVerifiedAt:scannerCount(r.nativeVerifiedAt)}]))}:null,
      inventory:inv?{checkedAt:scannerCount(inv.checkedAt),visited:Math.min(50000,scannerCount(inv.visited)),bots:Object.keys(inv.bots||{}).length,finished:inv.finished===true}:null};
  }
  function scannerValidate(scope,v){
    if(v?.version!==1||v.account!==scope||!scannerCount(v.exportedAt))throw Error("Scanner snapshot account mismatch");
    if(v.usage&&(!Array.isArray(v.usage.bots)||v.usage.version!==1)||v.metadata&&(!v.metadata.rows||v.metadata.version!==2)||v.collections&&(!Array.isArray(v.collections.rows)||v.collections.version!==2)||v.favorites&&v.favorites.version!==1)throw Error("Invalid scanner snapshot");
    const keys=scannerDataKeys(scope),clean=scannerProjection(scope,{[keys[0]]:v.usage,[keys[1]]:v.favorites,[keys[2]]:v.collections,[keys[3]]:v.metadata});
    clean.exportedAt=v.exportedAt;
    if(v.inventory)clean.inventory={checkedAt:scannerCount(v.inventory.checkedAt),visited:Math.min(50000,scannerCount(v.inventory.visited)),bots:Math.min(50000,scannerCount(v.inventory.bots)),finished:v.inventory.finished===true};
    return clean;
  }
  // Newest verified membership snapshots win; partial scans must never replace complete ones.
  // Usage counts are lower bounds: merge by maximum, never sum two devices' observations.
  function scannerMerge(local,remote){
    if(!remote)return local;if(!local)return remote;
    const newer=(a,b,flag)=>!a?b:!b?a:flag&&a[flag]!==b[flag]?(a[flag]?a:b):a.checkedAt>=b.checkedAt?a:b;
    const bestUsage=newer(local.usage,remote.usage,"complete"),bestMeta=newer(local.metadata,remote.metadata),bots=new Map((remote.usage?.bots||[]).map(r=>[r.id,r]));
    for(const r of local.usage?.bots||[]){const prev=bots.get(r.id);bots.set(r.id,prev?{...prev,...r,name:r.name||prev.name,title:r.title||prev.title,creator:r.creator||prev.creator,tags:r.tags.length?r.tags:prev.tags,userMessageCount:Math.max(r.userMessageCount,prev.userMessageCount),conversationCount:Math.max(r.conversationCount,prev.conversationCount),confirmedUse:Math.max(r.confirmedUse,prev.confirmedUse),personaUse:scannerPersonaUse(prev.personaUse,r.personaUse)}:r);}
    const rows={...(remote.metadata?.rows||{})};for(const [id,r] of Object.entries(local.metadata?.rows||{}))if(!rows[id]||r.nativeVerifiedAt>=rows[id].nativeVerifiedAt)rows[id]=r;
    return {version:1,account:local.account,exportedAt:Math.max(local.exportedAt,remote.exportedAt),
      usage:bestUsage?{...bestUsage,bots:[...bots.values()].sort((a,b)=>a.id.localeCompare(b.id))}:null,
      favorites:newer(local.favorites,remote.favorites),collections:newer(local.collections,remote.collections,"complete"),
      metadata:bestMeta?{...bestMeta,rows:Object.fromEntries(Object.entries(rows).sort(([a],[b])=>a.localeCompare(b)))}:null,
      inventory:newer(local.inventory,remote.inventory,"finished")};
  }
  // Membership is native observation, not explicit user deletion intent. Only
  // a second complete, newer local observation can generate a removal. The
  // per-device acknowledgement records what that device actually observed.
  const scannerCausalPayload=v=>{if(!v)return null;const {causal,...payload}=v;return payload;};
  async function scannerMembership(v){
    const m=new Map();
    for(const id of v?.favorites?.ids||[])m.set("f:"+id,{row:id,hash:"present"});
    for(const row of v?.collections?.rows||[])m.set("c:"+row.id,{row,hash:await privateFyDigest(row)});
    return m;
  }
  async function scannerCausalValidate(scope,v){
    const payload=scannerValidate(scope,scannerCausalPayload(v)),ops=v?.causal?.records;
    if(v?.causal?.version!==1||!ops||typeof ops!=="object"||Array.isArray(ops)||Object.keys(ops).length>170000)throw Error("Invalid scanner causal history.");
    const records=await scannerMembership(payload);
    for(const [id,op] of Object.entries(ops)){
      if(!/^[fc]:/.test(id)||!scannerUuid(id.slice(2))||!scannerUuid(op?.rev)||typeof op.deleted!=="boolean"||op.deleted===records.has(id)||op.hash!==(records.get(id)?.hash||""))throw Error("Invalid scanner causal membership operation.");
    }
    for(const id of records.keys())if(!Object.hasOwn(ops,id))throw Error("Missing causal membership operation.");
    return {...payload,causal:{version:1,records:ops}};
  }
  async function scannerCausalSeed(scope,payload){
    payload=scannerValidate(scope,payload);
    const revision=randomUuid(),records=Object.fromEntries([...await scannerMembership(payload)].map(([id,v])=>[id,{rev:revision,deleted:false,hash:v.hash}]));
    return scannerCausalValidate(scope,{...payload,causal:{version:1,records}});
  }
  async function scannerCausalReconcile(scope,local,remote,base){
    const rm=await scannerMembership(remote),lm=await scannerMembership(local),ops={...remote.causal.records},output=new Map(rm),nextBase=Object.create(null),rev=randomUuid();
    const keys=new Set([...Object.keys(ops),...lm.keys(),...Object.keys(base?.records||{})]);
    if(keys.size>170000)throw Error("Causal scanner membership history exceeds the safety limit; existing snapshots retained.");
    let conflicts=0,changed=0;
    const checks={f:local?.favorites?.checkedAt||0,c:local?.collections?.complete===true?local.collections.checkedAt||0:0};
    for(const id of keys){
      if(!/^[fc]:/.test(id)||!scannerUuid(id.slice(2)))throw Error("Invalid scanner acknowledgement identity.");
      const lane=id[0],a=lm.get(id),b=rm.get(id),localHash=a?.hash||"",cloudHash=b?.hash||"",prior=base?.records?.[id],op=ops[id];
      if(prior?.rev&&(!op||prior.rev===op.rev&&typeof prior.remoteHash==="string"&&prior.remoteHash!==op.hash))throw Error("Causal scanner history missing or inconsistent; existing records retained.");
      // Partial or absent sections cannot assert membership removals or alter a
      // completed collection. Keep the previous acknowledgement unchanged.
      if(!checks[lane]){if(prior)nextBase[id]=prior;continue;}
      if(prior&&checks[lane]<(base?.checks?.[lane]||0)){nextBase[id]=prior;continue;}
      if(localHash===cloudHash){nextBase[id]={hash:localHash,rev:op?.rev||null,remoteHash:cloudHash};continue;}
      const localChanged=prior?localHash!==prior.hash:!!a;
      const cloudChanged=prior?(op?.rev||null)!==prior.rev:!!op;
      const fresh=checks[lane]>(base?.checks?.[lane]||0);
      if(!localChanged){nextBase[id]={hash:localHash,rev:op?.rev||null,remoteHash:cloudHash};continue;}
      // With no baseline, unknown absences are not deletions and old cloud
      // tombstones cannot be resurrected. New non-conflicting records can join.
      if(!fresh||cloudChanged||!a&&!prior?.hash||!prior&&!!op){
        conflicts++;if(prior)nextBase[id]=prior;continue;
      }
      if(a)output.set(id,a);else output.delete(id);
      ops[id]={rev,deleted:!a,hash:localHash};nextBase[id]={hash:localHash,rev,remoteHash:localHash};changed++;
    }
    const merged=scannerMerge(local,scannerCausalPayload(remote));
    // Preserve snapshot coverage while composing only verified record changes.
    const favorites=[...output].filter(([k])=>k.startsWith("f:")).map(([,v])=>v.row).sort();
    const collections=[...output].filter(([k])=>k.startsWith("c:")).map(([,v])=>v.row).sort((a,b)=>a.id.localeCompare(b.id));
    if(remote.favorites||local.favorites)merged.favorites={version:1,checkedAt:Math.max(remote.favorites?.checkedAt||0,checks.f),ids:favorites};
    if(remote.collections||local.collections)merged.collections={version:2,checkedAt:Math.max(remote.collections?.checkedAt||0,checks.c),complete:remote.collections?.complete===true||local.collections?.complete===true,rows:collections};
    const value=await scannerCausalValidate(scope,{...merged,causal:{version:1,records:ops}});
    return {value,base:{version:1,checks:{f:Math.max(base?.checks?.f||0,checks.f),c:Math.max(base?.checks?.c||0,checks.c)},records:nextBase},conflicts,changed};
  }

  async function scannerDigest(v){if(!v)return "";const {exportedAt,...body}=v;return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(body,(_key,value)=>value&&typeof value==="object"&&!Array.isArray(value)?Object.fromEntries(Object.keys(value).sort().map(k=>[k,value[k]])):value)))),b=>b.toString(16).padStart(2,"0")).join("");}
  // Timestamp-only inventory refreshes should not re-encrypt the same
  // records on every tick. Confirm freshness at least every six hours.
  // Native per-bot verification timestamps are deliberately retained.
  async function scannerContentDigest(value){
    if(!value)return "";
    const body={...value};for(const k of ["usage","favorites","collections","metadata","inventory"]){if(body[k]){const {checkedAt,...rest}=body[k];body[k]=rest;}}
    return scannerDigest(body);
  }
  async function scannerTransform(bytes,compress,max){
    const stream=new Blob([bytes]).stream().pipeThrough(compress?new CompressionStream("gzip"):new DecompressionStream("gzip")),reader=stream.getReader(),parts=[];let size=0;
    try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max){await reader.cancel();throw Error("Encrypted scanner snapshot exceeds current size limit; existing cloud snapshot retained");}parts.push(value);}}finally{reader.releaseLock();}
    const out=new Uint8Array(size);let offset=0;for(const p of parts){out.set(p,offset);offset+=p.length;}return out;
  }
  // Versioned authenticated record shards. Legacy format is still the default
  // until a user explicitly migrates a snapshot. A sealed manifest binds the
  // ciphertext of every shard to the current snapshot; individual shards use
  // stable, account/kind/index-bound AAD and fresh random IVs on modification.
  async function privatePassKey(passphrase){
    if(typeof passphrase!=="string"||passphrase.length<12||passphrase.length>1024)throw Error("Use your shared passphrase (12–1024 characters).");
    return crypto.subtle.importKey("raw",new TextEncoder().encode(passphrase),"PBKDF2",false,["deriveKey"]);
  }
  const SHARD_COUNT=19, shardReadCache=new WeakMap();
  const shardVersion=kind=>kind==="forYouCausal"?4:["forYou","scannerCausal"].includes(kind)?3:2;
  const shardPaths=kind=>kind==="personaCorrectionsCausal"?[["corrections","rows","object"]]:kind==="scannerCausal"?[["usage","bots","array"],["favorites","ids","ids"],["collections","rows","array"],["metadata","rows","object"],["causal","records","object"]]:kind==="forYouCausal"?[["profiles","profiles","object"],["reviews","records","object"],["causal","records","object"]]:kind==="forYou"?[["profiles","profiles","object"],["reviews","records","object"]]:[["usage","bots","array"],["favorites","ids","ids"],["collections","rows","array"],["metadata","rows","object"]];
  const shardCanonical=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==="object"&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
  const shardBucket=(path,id)=>{let n=2166136261;for(const c of path+":"+id)n=Math.imul(n^c.charCodeAt(0),16777619);return 1+(n>>>0)%(SHARD_COUNT-1);};
  const shardAAD=(scope,kind,part)=>new TextEncoder().encode("qol-private-record-shards-v1:"+kind+":"+scope+":"+part);
  const shardHash=async v=>scannerB64(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(shardCanonical(v)))));
  const shardShape=m=>m&&m.count===SHARD_COUNT&&scannerUuid(m.id)&&/^[A-Za-z0-9+/=]{24}$/.test(m.salt||"")&&/^[A-Za-z0-9+/=]{16}$/.test(m.seal?.iv||"")&&typeof m.seal?.cipher==="string"&&m.seal.cipher.length<=4096&&/^[A-Za-z0-9+/=]+$/.test(m.seal.cipher);
  function shardSplit(value,kind){
    const header={...value},buckets=Array.from({length:SHARD_COUNT},()=>[]);
    for(const [section,field,type] of shardPaths(kind)){
      if(header[section]==null)continue;
      const source=header[section][field];
      header[section]={...header[section]};delete header[section][field];
      const entries=type==="object"?Object.entries(source):source.map(r=>type==="ids"?[r,r]:[r.id,r]);
      const seen=new Set();
      for(const [id,row] of entries){
        if(typeof id!=="string"||seen.has(id))throw Error("Duplicate private sync record identity.");
        seen.add(id);buckets[shardBucket(section,id)].push([section,id,row]);
      }
    }
    for(let i=1;i<SHARD_COUNT;i++)buckets[i].sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:a[1]<b[1]?-1:a[1]>b[1]?1:0);
    buckets[0]=header;return buckets;
  }
  function shardJoin(buckets,kind){
    const root=buckets[0],paths=shardPaths(kind),records=new Map(paths.map(([s])=>[s,new Map()]));
    if(!root||typeof root!=="object"||Array.isArray(root))throw Error("Invalid private shard header.");
    for(let i=1;i<SHARD_COUNT;i++){
      if(!Array.isArray(buckets[i]))throw Error("Invalid private record shard.");
      for(const entry of buckets[i]){
        if(!Array.isArray(entry)||entry.length!==3)throw Error("Invalid private record.");
        const [s,id,row]=entry,map=records.get(s);
        if(!map||!root[s]||typeof id!=="string"||map.has(id)||shardBucket(s,id)!==i)throw Error("Duplicate or misplaced private record.");
        map.set(id,row);
      }
    }
    for(const [s,f,t] of paths)if(root[s]!=null){
      if(typeof root[s]!=="object"||Array.isArray(root[s])||Object.hasOwn(root[s],f))throw Error("Invalid private record section.");
      const entries=[...records.get(s)].sort(([a],[b])=>a<b?-1:a>b?1:0);
      if(t!=="object"&&entries.some(([id,r])=>t==="ids"?r!==id:r?.id!==id))throw Error("Private record identity mismatch.");
      root[s]={...root[s],[f]:t==="object"?Object.fromEntries(entries):entries.map(([,r])=>r)};
    }
    return root;
  }
  async function shardOpen(scope,remote,base,kind){
    const cached=shardReadCache.get(remote);if(cached?.scope===scope&&cached.kind===kind&&cached.base===base)return cached;
    const m=remote.manifest;
    if(!shardShape(m)||m.version!==shardVersion(kind)||remote.chunks?.length!==SHARD_COUNT)throw Error("Incomplete encrypted record snapshot.");
    const key=await scannerDerive(base,scannerUn64(m.salt));
    const open=async(c,part)=>new Uint8Array(await crypto.subtle.decrypt({name:"AES-GCM",iv:scannerUn64(c.iv),additionalData:shardAAD(scope,kind,part)},key,scannerUn64(c.cipher)));
    const manifest=JSON.parse(new TextDecoder().decode(await open(m.seal,"manifest:"+m.id)));
    if(!Array.isArray(manifest)||manifest.length!==SHARD_COUNT)throw Error("Invalid encrypted record manifest.");
    const plains=[],buckets=[];let total=0;
    for(let i=0;i<SHARD_COUNT;i++){
      const c=remote.chunks[i];if(await shardHash(c)!==manifest[i])throw Error("Encrypted record shard does not match its manifest.");
      const bytes=await scannerTransform(await open(c,"shard:"+i),false,32*1024*1024-total);total+=bytes.length;
      const plain=new TextDecoder().decode(bytes);plains.push(plain);buckets.push(JSON.parse(plain));
    }
    const value=shardJoin(buckets,kind),decoded=kind==="scannerCausal"?await scannerCausalValidate(scope,value):kind==="personaCorrectionsCausal"?correctionCausalValidate(scope,value):kind==="forYouCausal"?await privateFyCausalValidate(scope,value):kind==="forYou"?privateFyValidate(scope,value):scannerValidate(scope,value);
    const result={decoded,plains,key,scope,kind,base};shardReadCache.set(remote,result);return result;
  }
  async function shardEncrypt(scope,value,base,kind,remote){
    const clock=()=>globalThis.performance?.now?.()??Date.now(),start=clock();
    const old=remote?.manifest?.version===shardVersion(kind)?await shardOpen(scope,remote,base,kind):null;
    const buckets=shardSplit(value,kind),plains=buckets.map(shardCanonical),encoder=new TextEncoder(),plainBytes=plains.map(v=>encoder.encode(v));
    if(plainBytes.reduce((n,b)=>n+b.length,0)>32*1024*1024)throw Error("Private record snapshot exceeds the supported size; existing snapshot retained.");
    const serializationMs=clock()-start;
    const salt=old?scannerUn64(remote.manifest.salt):crypto.getRandomValues(new Uint8Array(16)),key=old?old.key:await scannerDerive(base,salt),id=crypto.randomUUID(),chunks=[];
    const seal=async(bytes,part)=>{const iv=crypto.getRandomValues(new Uint8Array(12));return {iv:scannerB64(iv),cipher:scannerB64(new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:shardAAD(scope,kind,part)},key,bytes)))};};
    let reusedShards=0,changedRecords=0,reusedRecords=0,deletedRecords=0;
    for(let i=0;i<SHARD_COUNT;i++){
      if(old&&old.plains[i]===plains[i]){chunks.push(remote.chunks[i]);reusedShards++;if(i)reusedRecords+=buckets[i].length;continue;}
      if(i){const prior=new Map((old?JSON.parse(old.plains[i]):[]).map(r=>[r[0]+":"+r[1],shardCanonical(r[2])]));for(const r of buckets[i]){const k=r[0]+":"+r[1];if(prior.get(k)===shardCanonical(r[2]))reusedRecords++;else changedRecords++;prior.delete(k);}deletedRecords+=prior.size;}
      const bytes=await scannerTransform(plainBytes[i],true,34000);
      chunks.push(await seal(bytes,"shard:"+i));
    }
    const hashes=await Promise.all(chunks.map(shardHash));
    const manifest={version:shardVersion(kind),id,count:SHARD_COUNT,salt:scannerB64(salt),seal:await seal(new TextEncoder().encode(JSON.stringify(hashes)),"manifest:"+id)};
    return {manifest,chunks,serializationMs:Math.round(serializationMs),encryptionMs:Math.round(clock()-start-serializationMs),reusedShards,changedRecords,reusedRecords,deletedRecords};
  }
  async function scannerDecrypt(scope,remote,base,kind="scanner"){
    const m=remote.manifest;if(!m)return null;
    if(kind==="scanner"&&m.version===3)return (await shardOpen(scope,remote,base,"scannerCausal")).decoded;
    if(kind==="personaCorrections"&&m.version===2)return (await shardOpen(scope,remote,base,"personaCorrectionsCausal")).decoded;
    if(kind==="forYou"&&m.version===4)return (await shardOpen(scope,remote,base,"forYouCausal")).decoded;
    if((kind==="scanner"||kind==="forYou")&&m.version===shardVersion(kind))return (await shardOpen(scope,remote,base,kind)).decoded;
    const k=await scannerDerive(base,scannerUn64(m.salt)),parts=[];
    if(!Array.isArray(remote.chunks)||remote.chunks.length!==m.count)throw Error("Incomplete encrypted scanner data");
    try{for(let i=0;i<m.count;i++){const c=remote.chunks[i];parts.push(new Uint8Array(await crypto.subtle.decrypt({name:"AES-GCM",iv:scannerUn64(c.iv),additionalData:scannerAAD(scope,m.id,i,m.count,kind)},k,scannerUn64(c.cipher))));}}catch{throw Error("The private scanner key does not match the cloud snapshot. Re-enter the same passphrase on this device.");}
    const packed=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let offset=0;for(const p of parts){packed.set(p,offset);offset+=p.length;}
    const value=JSON.parse(new TextDecoder().decode(await scannerTransform(packed,false,32*1024*1024)));return kind==="personaLibrary"?libraryProjection(scope,value):kind==="personaCorrections"?correctionValidate(scope,value):kind==="forYou"?privateFyValidate(scope,value):scannerValidate(scope,value);
  }
  async function scannerEncrypt(scope,v,base,kind="scanner"){
    const clock=()=>globalThis.performance?.now?.()??Date.now(),start=clock(),serialized=new TextEncoder().encode(JSON.stringify(v)),serializationMs=clock()-start;
    const packed=await scannerTransform(serialized,true,19*34000);
    const salt=crypto.getRandomValues(new Uint8Array(16)),id=crypto.randomUUID(),k=await scannerDerive(base,salt),n=Math.ceil(packed.length/34000),chunks=[];
    for(let i=0;i<n;i++){const iv=crypto.getRandomValues(new Uint8Array(12));const cipher=scannerB64(new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:scannerAAD(scope,id,i,n,kind)},k,packed.slice(i*34000,(i+1)*34000))));chunks.push({iv:scannerB64(iv),cipher});}
    return {manifest:{version:1,id,count:n,salt:scannerB64(salt)},chunks,serializationMs:Math.round(serializationMs),encryptionMs:Math.round(clock()-start-serializationMs)};
  }
  async function scannerStatus(){
    const {state,auth}=await getSyncContext(),d=await strictStorageGet([SCANNER_SYNC_CONFIG,SCANNER_SYNC_STATUS,SCANNER_RECEIPT,SCANNER_SCAN_CONFIG]);
    const c=d[SCANNER_SYNC_CONFIG]||{role:"local",interval:15};let unlocked=false;
    if(scannerConfigMatches(c,state)&&auth.token)try{unlocked=!!await scannerVault("get",scannerVaultId(c));}catch{}
    const receipt=d[SCANNER_RECEIPT];
    return {ok:true,role:c.role,causalScanner:c.causalScanner===true,personaCorrections:c.personaCorrections===true,interval:c.interval||15,scope:c.scope||null,label:c.label||"",unlocked,linked:!!(state.accountId&&auth.token),paused:state.paused,receipt:scannerScope(receipt?.key)?{key:receipt.key,label:receipt.label,checkedAt:receipt.checkedAt}:null,scanMode:d[SCANNER_SCAN_CONFIG]?.mode||"disabled",status:d[SCANNER_SYNC_STATUS]?.scope===c.scope&&d[SCANNER_SYNC_STATUS]?.cloudAccount===state.accountId&&d[SCANNER_SYNC_STATUS]?.deviceId===state.deviceId?d[SCANNER_SYNC_STATUS]:null};
  }
  async function scannerSetStatus(c,patch){
    const previous=(await strictStorageGet([SCANNER_SYNC_STATUS]))[SCANNER_SYNC_STATUS];
    const old=previous?.scope===c.scope&&previous?.cloudAccount===c.cloudAccount&&previous?.deviceId===c.deviceId?previous:{};
    if (!await storageSet({[SCANNER_SYNC_STATUS]:{...old,...patch,scope:c.scope,cloudAccount:c.cloudAccount,deviceId:c.deviceId,at:now()}})) throw Error("Could not save scanner sync status.");
  }
  async function ensureScannerAlarm({soon=false}={}){
    const {state,auth}=await getSyncContext(),c=(await strictStorageGet([SCANNER_SYNC_CONFIG]))[SCANNER_SYNC_CONFIG];
    const allowed=scannerConfigMatches(c,state)&&auth.token&&!state.paused&&state.automatic&&await cloudProviderSelected();
    if(!allowed){await chrome.alarms.clear(SCANNER_SYNC_ALARM);await chrome.alarms.clear(SCANNER_UPLOAD_ALARM);return;}
    const interval=[5,15,30,60,180,720].includes(c.interval)?c.interval:15;
    const alarm=await readAlarm(SCANNER_SYNC_ALARM);
    if(!alarm||alarm.periodInMinutes!==interval)chrome.alarms.create(SCANNER_SYNC_ALARM,{periodInMinutes:interval,delayInMinutes:1});
    if(soon){const pending=await readAlarm(SCANNER_UPLOAD_ALARM);if(!pending)chrome.alarms.create(SCANNER_UPLOAD_ALARM,{delayInMinutes:1});}
  }
  async function scannerConfigure(message){
    const role=String(message.role||"");if(!SCANNER_ROLES.includes(role))throw Error("Choose a scanner device preset.");
    const {state,auth}=await getSyncContext(),d=await strictStorageGet([SCANNER_SYNC_CONFIG,SCANNER_RECEIPT,SCANNER_SCAN_CONFIG,SCANNER_JOB]);
    const old=d[SCANNER_SYNC_CONFIG],receipt=d[SCANNER_RECEIPT],scan=d[SCANNER_SCAN_CONFIG]||{},scope=message.scope||old?.scope||receipt?.key||scan.key;
    const c={version:1,role,causalScanner:message.causalScanner===true||(message.causalScanner===undefined&&old?.scope===scope&&old?.causalScanner===true),personaCorrections:message.personaCorrections===true||(message.personaCorrections===undefined&&old?.scope===scope&&old?.personaCorrections===true),scope:scannerScope(scope)?scope:null,label:receipt?.key===scope?String(receipt.label||"").slice(0,80):old?.scope===scope?old.label:"",cloudAccount:state.accountId,deviceId:state.deviceId,interval:[5,15,30,60,180,720].includes(Number(message.interval))?Number(message.interval):15,enabledAt:scannerSharing(old||{})&&old?.scope===scope&&old?.cloudAccount===state.accountId&&old?.deviceId===state.deviceId?old.enabledAt||now():now()};
    if(scannerSharing(c)){
      if(!state.accountId||!auth.token||!await cloudProviderSelected())throw Error("Link this device to QoL Cloud Sync first.");
      if(!scannerScope(scope)||receipt?.key!==scope&&!(scannerConfigMatches(old,state)&&old.scope===scope))throw Error("Verify your SpicyChat account in QoL For You or Your Stats first.");
      let base=scannerConfigMatches(old,state)&&old.scope===scope?await scannerVault("get",scannerVaultId(old)):null;
      const password=typeof message.passphrase==="string"?message.passphrase:"";
      if(password){
        if(password.length<12||password.length>1024)throw Error("Use the same passphrase of at least 12 characters on each device.");
        base=await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveKey"]);
        if(!state.paused){const remote=await privateScannerTransport({action:"read",scope},null,true);await scannerDecrypt(scope,remote,base);}
      }
      if(!base)throw Error("Enter your private scanner passphrase once on this device.");
      await scannerVault("put",scannerVaultId(c),base);
      // Confirm that an extension restart can retrieve a non-extractable derivation key.
      const saved=await scannerVault("get",scannerVaultId(c));if(!saved||saved.extractable)throw Error("This browser could not persist a private encryption key.");
    }
    const scanEnabled=role==="producer"||role==="both"||role==="local";
    let nextScan={...scan};
    if(!scanEnabled){c.previousScanMode=old?.previousScanMode||scan.mode||"background";nextScan={...scan,mode:"disabled",enabled:false};}
    else {
      let m=scan.mode;if(!m||m==="disabled")m=old?.previousScanMode||"background";
      if(!["background","idle","custom","manual"].includes(m))m="background";
      if(m!=="manual"&&!await chrome.permissions.contains({permissions:["idle"]}).catch(()=>false))m="manual";
      nextScan={inventory:true,favorites:true,collections:true,local:true,metadata:true,history:false,...scan,key:c.scope||scan.key||null,mode:m,enabled:m!=="manual"};
    }
    const writes={[SCANNER_SYNC_CONFIG]:c,[SCANNER_SCAN_CONFIG]:nextScan};
    const j=d[SCANNER_JOB];
    if(j&&(!scanEnabled||nextScan.key!==j.key)&&["running","queued","waiting"].includes(j.phase)){writes[SCANNER_JOB]={...j,phase:"paused",rolePaused:true};}
    else if(j?.rolePaused&&scanEnabled&&nextScan.key===j.key){writes[SCANNER_JOB]={...j,phase:"queued",rolePaused:false,retryAt:0,nextSliceAt:0};}
    const latest=(await getSyncContext()).state;
    if(latest.accountId!==state.accountId||latest.deviceId!==state.deviceId)throw Error("Linked QoL account changed. Retry this scanner setup.");
    if(!await storageSet(writes))throw Error("Could not save this device's scanner preset.");
    if(old&&scannerSharing(old)&&(!scannerSharing(c)||scannerVaultId(old)!==scannerVaultId(c)))try{await scannerVault("delete",scannerVaultId(old));}catch{}
    if(!scannerSharing(c))await storageRemove([SCANNER_SYNC_CACHE,"dsqPersonaCorrectionsCloudCacheV1"]);
    await scannerSetStatus(c,{message:scannerSharing(c)?"Automatic private scanner sync enabled.":role==="off"?"Scanning and scanner sharing disabled.":"Local scanning only; automatic sharing disabled.",lastDigest:null,lastRemoteId:null});
    await ensureScannerAlarm({soon:true});return scannerStatus();
  }
  const correctionKey=scope=>"dsqPersonaHistoryCorrectionsV1:"+scope;
  const correctionImportedKey=scope=>"dsqPersonaHistoryCorrectionsImportedV1:"+scope;
  function correctionValidate(scope,v){
    if(v?.version!==1||v.account!==scope||!v.rows||typeof v.rows!=="object"||Array.isArray(v.rows)||Object.keys(v.rows).length>50000)throw Error("Invalid private Persona corrections.");
    const rows={};
    for(const [id,r] of Object.entries(v.rows).sort(([a],[b])=>a.localeCompare(b))){
      if(!scannerUuid(id)||id!==id.toLowerCase()||!scannerUuid(r?.botId)||r.botId!==r.botId.toLowerCase()||!Number.isSafeInteger(r.at)||r.at<=0||!(r.reset===true||r.personaId===null||scannerUuid(r.personaId)))throw Error("Invalid Persona correction identity.");
      rows[id]={botId:r.botId,at:r.at,...(r.reset===true?{reset:true}:{personaId:r.personaId===null?null:r.personaId.toLowerCase()})};
    }
    return {version:1,account:scope,rows};
  }
  function correctionMerge(scope,a,b){
    const rows={...a?.rows};
    for(const [id,r] of Object.entries(b?.rows||{})){
      const old=rows[id];if(old&&old.botId!==r.botId)throw Error("Conflicting conversation identity in Persona corrections; existing data retained.");
      // Latest explicit edit wins. Reset wins an exact tie; UUID order resolves other ties.
      const order=v=>v.reset===true?"~":v.personaId||"";
      if(!old||r.at>old.at||r.at===old.at&&order(r)>order(old))rows[id]=r;
    }
    return correctionValidate(scope,{version:1,account:scope,rows});
  }
  const correctionIdentity=r=>scannerUuid(r?.rev)&&Array.isArray(r.parents)&&r.parents.length<=256&&r.parents.every(scannerUuid)&&new Set(r.parents).size===r.parents.length&&!r.parents.includes(r.rev);
  function correctionCausalValidate(scope,v){
    if(v?.version!==1||v.account!==scope||!v.corrections?.rows)throw Error("Invalid causal Persona correction snapshot.");
    const plain=correctionValidate(scope,{version:1,account:scope,rows:v.corrections.rows}),rows={};
    for(const [id,row] of Object.entries(plain.rows)){
      const raw=v.corrections.rows[id];if(!correctionIdentity(raw))throw Error("Invalid causal Persona revision.");
      rows[id]={...row,rev:raw.rev,parents:[...raw.parents].sort()};
    }
    return {version:1,account:scope,corrections:{rows}};
  }
  function correctionCausalMerge(scope,local,remote){
    const rows={...(remote?.corrections?.rows||{})},legacy=correctionValidate(scope,{version:1,account:scope,rows:local?.rows||{}});let conflicts=0;
    for(const [id,row] of Object.entries(legacy.rows)){
      const source=local.rows[id],old=rows[id];
      const candidate={...row,rev:correctionIdentity(source)?source.rev:randomUuid(),parents:correctionIdentity(source)?[...source.parents].sort():[]};
      if(!old){rows[id]=candidate;continue;}
      if(old.botId!==row.botId){conflicts++;continue;}
      const same=old.at===row.at&&old.reset===row.reset&&old.personaId===row.personaId;
      if(old.rev===candidate.rev){if(!same||!equalValue(old.parents,candidate.parents))throw Error("Conflicting Persona correction revision; existing copies retained.");continue;}
      if(candidate.parents.includes(old.rev)&&old.parents.every(p=>candidate.parents.includes(p))){rows[id]=candidate;continue;}
      if(old.parents.includes(candidate.rev)&&candidate.parents.every(p=>old.parents.includes(p)))continue;
      if(same){
        if(!correctionIdentity(source))continue;
        const parents=[...new Set([old.rev,candidate.rev,...old.parents,...candidate.parents])].sort();
        if(parents.length<=256){rows[id]={...row,rev:randomUuid(),parents};continue;}
      }
      conflicts++;
    }
    return {value:correctionCausalValidate(scope,{version:1,account:scope,corrections:{rows}}),conflicts};
  }
  function correctionCausalSeed(scope,legacy){
    return correctionCausalMerge(scope,legacy,null).value;
  }
  // Encrypted, append-only Persona exchange. Neither assignments nor identity
  // mappings become active on the receiving device without local review.
  function libraryFolderOrder(value){
    if(value==null)return null;
    if(value.version!==1||!Number.isSafeInteger(value.at)||value.at<=0||value.at>now()+86400000||!Array.isArray(value.folders)||value.folders.length>200||value.folders.some(f=>typeof f!=='string'||!f.trim()||f.length>120)||new Set(value.folders).size!==value.folders.length)throw Error('Invalid private folder order.');
    return {version:1,at:value.at,folders:value.folders.slice()};
  }
  function libraryProjection(scope,source){
    if(!source)return null;
    if(source.format!=='dsq-persona-library'||source.version!==1||source.scope!==scope||!Array.isArray(source.rows))throw Error('Invalid private Persona library.');
    const rows=source.rows.map(r=>{
      if(!scannerUuid(r.local)||!Array.isArray(r.ids)||!r.ids.every(scannerUuid)||!Array.isArray(r.versions)||!r.versions.some(v=>v.id===r.head))throw Error('Invalid Persona identity.');
      const versions=r.versions.map(v=>{
        if(!scannerUuid(v.id)||!Number.isSafeInteger(v.at)||typeof v.data?.name!=='string'||typeof v.data?.highlights!=='string'||!/^[a-f0-9]{64}$/.test(v.hash)||v.data.image&&!/^[a-f0-9]{64}$/.test(v.data.image))throw Error('Invalid Persona revision.');
        return {id:v.id,hash:v.hash,at:v.at,data:v.data,keep:!!v.keep};
      });
      return {local:r.local,ids:r.ids,archived:!!r.archived,head:r.head,versions};
    });
    const images={},refs=new Set(rows.flatMap(r=>r.versions.map(v=>v.data.image)).filter(Boolean));
    for(const [id,src] of Object.entries(source.images||{})){
      if(!refs.has(id)||typeof src!=='string'||src.length>7100000||!/^data:image\/(jpeg|png|webp);base64,[a-z0-9+/]+=*$/i.test(src))throw Error('Invalid private avatar reference.');
      images[id]=src;
    }
    const folderOrder=libraryFolderOrder(source.folderOrder);
    return {format:'dsq-persona-library',version:1,scope,rows,...(folderOrder?{folderOrder}:{}),...(Object.keys(images).length?{images}:{})};
  }
  function combineLibrary(scope,remote,local){
    const map=new Map();
    for(const r of [...(remote?.rows||[]),...(local?.rows||[])]){
      const existing=map.get(r.local);
      if(!existing){map.set(r.local,structuredClone(r));continue;}
      existing.ids=[...new Set([...existing.ids,...r.ids])].sort();
      const versions=new Map(existing.versions.map(v=>[v.id,v]));
      for(const v of r.versions){
        const prior=versions.get(v.id);
        if(prior&&prior.hash!==v.hash)throw Error('Private Persona conflict. Both copies retained.');
        if(!prior){versions.set(v.id,v);if(v.id===r.head)existing.head=v.id;}
        else if(v.keep)prior.keep=true;
      }
      existing.versions=[...versions.values()].sort((a,b)=>b.at-a.at||a.id.localeCompare(b.id));
    }
    const rows=[...map.values()].sort((a,b)=>a.local.localeCompare(b.local));
    for(const r of rows)r.ids.sort();
    const images={...remote?.images,...local?.images};
    const orders=[remote?.folderOrder,local?.folderOrder].filter(Boolean).map(libraryFolderOrder).sort((a,b)=>b.at-a.at||JSON.stringify(a.folders).localeCompare(JSON.stringify(b.folders)));
    return {format:'dsq-persona-library',version:1,scope,rows,...(orders.length?{folderOrder:orders[0]}:{}),...(Object.keys(images).length?{images}:{})};
  }
  // Folder ordering is an explicit snapshot, not a timestamp-based authority.
  // A local acknowledgement of both observed snapshots can distinguish a new
  // local edit from a stale copy without changing the encrypted V1 wire format.
  function libraryOrderDecision(local,remote,ack,localHash,remoteHash){
    if(!local)return {order:remote,conflict:false};
    if(!remote)return {order:local,conflict:false};
    if(equalValue(local.folders,remote.folders))return {order:remote,conflict:false};
    if(ack&&ack.local===localHash)return {order:remote,conflict:ack.conflict===true};
    if(ack&&ack.remote===remoteHash)return {order:local,conflict:false};
    return {order:remote,conflict:true};
  }
  async function syncLibrary(c,base,verify){
    const scope=c.scope,kind='personaLibrary',key='dsqPersonaLibraryV1:'+scope,inbox='dsqPersonaInboxV1:'+scope;
    const consent=async()=>{const k='dsqPersonaConsentV1:'+scope,d=(await strictStorageGet([k]))[k];return d?.deviceId===c.deviceId&&d?.cloudAccount===c.cloudAccount&&!!c.deviceId&&!!c.cloudAccount;};
    if(!await consent())return '';
    const imageConsent=async()=>{const k='dsqPersonaConsentV1:'+scope;return (await strictStorageGet([k]))[k]?.avatars===true;};
    const avatars=await imageConsent();
    const check=async()=>{await verify();if(!await consent()||avatars!==await imageConsent())throw Error('Persona sharing changed.');};
    const local=scannerUpload(c)?libraryProjection(scope,(await strictStorageGet([key]))[key]):null;
    const result=await privateScannerTransport({action:'read',scope,kind},null,true);
    let remote=await scannerDecrypt(scope,result,base,kind),note='';
    const orderKey='dsqPersonaOrderAckV1:'+scope,storedOrder=(await strictStorageGet([orderKey]))[orderKey];
    const ack=storedOrder?.version===1&&storedOrder.cloudAccount===c.cloudAccount&&storedOrder.deviceId===c.deviceId?storedOrder:null;
    const digestOrder=order=>order?privateFyDigest(order):Promise.resolve('');
    const localHash=await digestOrder(local?.folderOrder),remoteHash=await digestOrder(remote?.folderOrder);
    // A missing cloud snapshot after a previously observed order is not
    // permission to resurrect it automatically.
    const missingRemote=!!(!remote?.folderOrder&&local?.folderOrder&&(ack?.remote||ack?.conflict&&ack.local===localHash));
    const decision=missingRemote?{order:null,conflict:true}:libraryOrderDecision(local?.folderOrder,remote?.folderOrder,ack,localHash,remoteHash);
    if(local?.rows.length||local?.folderOrder){
      const merged=combineLibrary(scope,remote,local);
      if(decision.order)merged.folderOrder=decision.order;else delete merged.folderOrder;
      // Preserve remote images even on text-only producers. New uploads need
      // additional consent. Try the most recent heads first, then revisions.
      const original=merged.images,images={...original};
      let deferred=0,added=0;
      if(avatars){
        const versions=local.rows.flatMap(r=>r.versions.map(v=>({v,head:v.id===r.head}))).sort((a,b)=>Number(b.head)-Number(a.head)||b.v.at-a.v.at);
        let remaining=760000-Object.values(images).reduce((n,x)=>n+x.length,0);
        const seen=new Set();
        for(const {v} of versions){
          const id=v.data.image;
          if(!id||images[id]||seen.has(id))continue;
          seen.add(id);
          if(remaining<64){deferred++;continue;}
          const k='dsqPersonaImageV1:'+scope+':'+id,src=(await strictStorageGet([k]))[k];
          if(typeof src!=='string'||src.length>remaining||!/^data:image\/(jpeg|png|webp);base64,[a-z0-9+/]+=*$/i.test(src)){deferred++;continue;}
          const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',scannerUn64(src.split(',')[1]))),b=>b.toString(16).padStart(2,'0')).join('');
          if(digest!==id){deferred++;continue;}
          images[id]=src;remaining-=src.length;added++;
        }
        if(added)merged.images=images;
      }
      if(!equalValue(merged,remote)){
        let encrypted;
        try{encrypted=await scannerEncrypt(scope,merged,base,kind);}
        catch(e){
          if(!added||!/size limit/.test(e.message))throw e;
          if(original)merged.images=original;else delete merged.images;
          deferred+=added;added=0;
          if(!equalValue(merged,remote))encrypted=await scannerEncrypt(scope,merged,base,kind);
        }
        await check();
        if(encrypted){
        await privateScannerTransport({action:'write',scope,kind,expected:result.manifest,addingAvatars:added>0,...encrypted},null,true);
        const confirmed=await privateScannerTransport({action:'read',scope,kind},null,true);
        if(!equalValue(confirmed.manifest,encrypted.manifest))throw Error('Private Persona upload not confirmed; local copies retained.');
        remote=await scannerDecrypt(scope,confirmed,base,kind);
        }
      }
      if(deferred)note=' '+deferred+' avatars unavailable or over the sync limit. Use a portable backup.';
    }
    if(scannerDownload(c)&&remote){
      const prior=libraryProjection(scope,(await strictStorageGet([inbox]))[inbox]);
      const next=combineLibrary(scope,prior,remote);
      // The inbox is a review surface: display the latest authenticated cloud
      // order, even when its timestamp is earlier due to a device clock.
      if(remote.folderOrder)next.folderOrder=remote.folderOrder;
      if(!avatars)delete next.images;
      await check();
      if(!equalValue(next,prior)&&(!await storageSet({[inbox]:next})||!equalValue((await strictStorageGet([inbox]))[inbox],next)))throw Error('Persona inbox save unconfirmed.');
    }
    if(scannerUpload(c)&&(local?.folderOrder||ack?.remote)){
      await check();
      const latest=libraryProjection(scope,(await strictStorageGet([key]))[key]);
      if(await digestOrder(latest?.folderOrder)!==localHash)throw Error('Local Persona folder order changed during sync; retry from saved copies.');
      const nextAck={version:1,cloudAccount:c.cloudAccount,deviceId:c.deviceId,local:localHash,remote:await digestOrder(remote?.folderOrder),conflict:decision.conflict};
      if(!equalValue(nextAck,storedOrder)&&(!await storageSet({[orderKey]:nextAck})||!equalValue((await strictStorageGet([orderKey]))[orderKey],nextAck)))throw Error('Persona folder-order acknowledgement not confirmed.');
    }
    try{qolBackgroundTrace('persona-library-sync','shared-scanner',{scannerSchema:1,folderOrderConflict:decision.conflict===true,receivedOrder:!!remote?.folderOrder,localOrderMatchesCloud:!!local?.folderOrder&&!decision.conflict&&equalValue(local.folderOrder,remote?.folderOrder),receiveOnly:!scannerUpload(c)});}catch{}
    return 'Private Persona sync checked.'+note+(decision.conflict?' Folder-order conflict: local order retained. Review the received order, then explicitly share your current order again if it should replace the cloud order.':'');
  }
  async function syncPersonaCorrections(c,base,verify){
    if(c.personaCorrections!==true)return "";
    const scope=c.scope,key=correctionKey(scope),imported=correctionImportedKey(scope);
    const d=await strictStorageGet([key,imported]),local=d[key]===undefined?null:correctionValidate(scope,{...d[key],account:scope});
    const r=await privateScannerTransport({action:"read",scope,kind:"personaCorrections"},null,true);
    let remote=await scannerDecrypt(scope,r,base,"personaCorrections"),uploaded=false,downloaded=false,conflicts=0;
    const formatKey="dsqPersonaCorrectionFormatV1:"+scope,format=(await strictStorageGet([formatKey]))[formatKey];
    if(format?.cloudAccount===c.cloudAccount&&format?.deviceId===c.deviceId&&format.version===2&&r.manifest?.version!==2)throw Error("Causal Persona history is missing or downgraded; existing copies retained.");
    const causal=r.manifest?.version===2||c.causalScanner===true;
    if(scannerUpload(c)&&(local||remote&&causal&&r.manifest?.version!==2)){
      let merged;
      if(causal){
        const seed=r.manifest?.version===2?remote:remote?correctionCausalSeed(scope,remote):null;
        const result=correctionCausalMerge(scope,d[key]||{rows:{}},seed);merged=result.value;conflicts=result.conflicts;
      }else merged=correctionMerge(scope,local,remote);
      if(!equalValue(merged,remote)){
        const encrypted=causal?await shardEncrypt(scope,merged,base,"personaCorrectionsCausal",r):await scannerEncrypt(scope,merged,base,"personaCorrections");
        await verify();await privateScannerTransport({action:"write",scope,kind:"personaCorrections",expected:r.manifest,...encrypted},null,true);
        if(causal){const confirmed=await privateScannerTransport({action:"read",scope,kind:"personaCorrections"},null,true);if(!equalValue(confirmed.manifest,encrypted.manifest))throw Error("Persona correction upload not confirmed.");await scannerDecrypt(scope,confirmed,base,"personaCorrections");}
        remote=merged;uploaded=true;
      }
    }
    if(scannerDownload(c)&&remote){
      const prior=d[imported]===undefined?null:correctionValidate(scope,d[imported]);
      const merged=causal&&remote.corrections?{version:1,account:scope,rows:remote.corrections.rows}:correctionMerge(scope,prior,remote);
      await verify();if(!equalValue(merged,d[imported])){if(!await storageSet({[imported]:merged})||!equalValue((await strictStorageGet([imported]))[imported],merged))throw Error("Could not verify received Persona corrections.");downloaded=true;}
    }
    if(causal&&remote?.corrections){await verify();const pin={cloudAccount:c.cloudAccount,deviceId:c.deviceId,version:2};if(!equalValue(pin,format)&&(!await storageSet({[formatKey]:pin})||!equalValue((await strictStorageGet([formatKey]))[formatKey],pin)))throw Error("Persona causal format acknowledgement not saved.");}
    return (uploaded||downloaded?"Persona corrections synced.":"Persona corrections up to date.")+(conflicts?" "+conflicts+" concurrent corrections retained; make a new explicit correction to resolve.":"");
  }
  async function autoScannerRun({explicit=false}={}){
    const syncStarted=now();
    const {state,auth}=await getSyncContext(),d=await strictStorageGet([SCANNER_SYNC_CONFIG,SCANNER_SYNC_STATUS,SCANNER_JOB]),c=d[SCANNER_SYNC_CONFIG];
    if(!scannerConfigMatches(c,state)||!auth.token||state.paused||!state.automatic||!await cloudProviderSelected()){
      try{qolBackgroundTrace("scanner-sync-end","shared-scanner",{scannerSchema:1,runOrdinal:0,outcome:"skipped",reason:"disabled-or-not-enrolled",payloadMeasured:false,bytes:null,syncMs:now()-syncStarted});}catch{}
      return {ok:true,skipped:true,message:"Private scanner sync is disabled, paused or not enrolled."};
    }
    const status=d[SCANNER_SYNC_STATUS]?.scope===c.scope&&d[SCANNER_SYNC_STATUS]?.deviceId===c.deviceId&&d[SCANNER_SYNC_STATUS]?.cloudAccount===c.cloudAccount?d[SCANNER_SYNC_STATUS]:{};
    const firstStartedAt=status.firstAttemptAt||syncStarted;
    let payloadMeasured=false,encryptedBytes=0,requestBodyBytes=0,responseBodyBytes=0,cloudRevision=null,atomicCommitAcknowledged=false,authenticatedCommitConfirmed=false,fullRead=false,changedRecords=0,serializationMs=0,encryptionMs=0,uploadBytes=0,downloadBytes=0,phase="backoff",shardMetrics={};
    try{
      if(Number((await getBackoff()).until||0)>now()){try{qolBackgroundTrace("scanner-sync-end","shared-scanner",{scannerSchema:1,runOrdinal:0,outcome:"skipped",reason:"backoff",payloadMeasured:false,bytes:null,syncMs:now()-syncStarted});}catch{}return {ok:true,skipped:true,message:"Cloud service temporarily in backoff."};}
      phase="vault";const base=await scannerVault("get",scannerVaultId(c));if(!base)throw Error("Unlock scanner sync with your passphrase on this device.");
      const verify=async()=>{const latest=await getSyncContext(),v=(await strictStorageGet([SCANNER_SYNC_CONFIG]))[SCANNER_SYNC_CONFIG];if(!scannerConfigMatches(v,latest.state)||v.scope!==c.scope||v.role!==c.role||v.personaCorrections!==c.personaCorrections||v.causalScanner!==c.causalScanner||latest.state.paused||latest.auth.token!==auth.token||!await cloudProviderSelected())throw Error("Scanner sync account or device role changed.");};
      let correctionStatus="",correctionError=false;try{correctionStatus=await syncPersonaCorrections(c,base,verify);}catch(e){correctionError=true;correctionStatus="Persona corrections: "+safeErrorMessage(e);}
      try{const result=await syncLibrary(c,base,verify);if(result)correctionStatus=[correctionStatus,result].filter(Boolean).join(' · ');}catch(e){correctionError=true;correctionStatus+=' Persona Library: '+safeErrorMessage(e);}
      // Sync only persisted evidence; running jobs and raw checkpoints never enter the projection.
      phase="projection";const local=scannerUpload(c)?scannerProjection(c.scope,await strictStorageGet(scannerDataKeys(c.scope))):null;
      const actualLocal=local&&[local.usage,local.favorites,local.collections,local.metadata,local.inventory].some(Boolean)?local:null;
      const digest=await scannerDigest(actualLocal),contentDigest=digest===status.lastDigest&&status.lastContentDigest?status.lastContentDigest:await scannerContentDigest(actualLocal);
      const freshnessDue=now()-(status.lastContentConfirmedAt||0)>=21600000;
      const upload=!!actualLocal&&(explicit||c.causalScanner===true&&status.causalFormat!==3||digest!==status.lastDigest&&(contentDigest!==status.lastContentDigest||freshnessDue));
      if(!upload&&!scannerDownload(c)){const message=correctionStatus||"No new scanner results.";await scannerSetStatus(c,{message,lastCheckAt:now(),firstAttemptAt:firstStartedAt});try{qolBackgroundTrace("scanner-sync-end","shared-scanner",{scannerSchema:1,runOrdinal:0,outcome:"skipped",reason:"no-upload-or-download",payloadMeasured:false,bytes:null,syncMs:now()-syncStarted});}catch{}return {ok:!correctionError,skipped:true,message};}
      phase="cloud-read";const remote=await privateScannerTransport({action:"read",scope:c.scope},null,true);
      let decoded=null;requestBodyBytes+=remote.requestBodyBytes||0;responseBodyBytes+=remote.responseBodyBytes||0;cloudRevision=remote.revision??null;fullRead=remote.fullRead;changedRecords=remote.changedRecords||0;payloadMeasured=Number.isFinite(remote.transferBytes);downloadBytes=remote.transferBytes||0;encryptedBytes+=downloadBytes;
      phase="decrypt";if(remote.manifest&&(upload||explicit||remote.manifest.id!==status.lastRemoteId))decoded=await scannerDecrypt(c.scope,remote,base);

      let uploaded=false,downloaded=false,remoteId=remote.manifest?.id||null,causalConflicts=0,causalAck=null;
      if(status.causalFormat===3&&remote.manifest?.version!==3)throw Error("Causal scanner history is missing or downgraded; existing records retained.");
      const causal=remote.manifest?.version===3||c.causalScanner===true;
      const ackKey="dsqScannerCausalAckV1:"+c.scope;
      if(upload){
        let merged;
        if(causal){
          const seed=remote.manifest?.version===3?decoded:decoded?await scannerCausalSeed(c.scope,decoded):await scannerCausalSeed(c.scope,{...actualLocal,favorites:null,collections:null});
          const prev=(await strictStorageGet([ackKey]))[ackKey];
          const bound=remote.manifest?.version===3&&prev?.cloudAccount===c.cloudAccount&&prev?.deviceId===c.deviceId&&prev?.value?.version===1&&prev.value.records&&typeof prev.value.records==="object"&&!Array.isArray(prev.value.records)&&Object.keys(prev.value.records).length<=170000&&Object.values(prev.value.records).every(r=>r&&typeof r.hash==="string"&&(r.rev===null||scannerUuid(r.rev)));
          const resolved=await scannerCausalReconcile(c.scope,actualLocal,seed,bound?prev.value:null);
          merged=resolved.value;causalConflicts=resolved.conflicts;causalAck={cloudAccount:c.cloudAccount,deviceId:c.deviceId,value:resolved.base};
        }else merged=scannerMerge(actualLocal,decoded);
        if(causal&&remote.manifest?.version!==3||await scannerDigest(merged)!==await scannerDigest(decoded)&&(freshnessDue||!decoded||await scannerContentDigest(merged)!==await scannerContentDigest(decoded))){
          phase="encrypt";const encrypted=causal?await shardEncrypt(c.scope,{...merged,exportedAt:now()},base,"scannerCausal",remote):remote.manifest?.version===2?await shardEncrypt(c.scope,{...merged,exportedAt:now()},base,"scanner",remote):await scannerEncrypt(c.scope,{...merged,exportedAt:now()},base);phase="account-verification";await verify();
          phase="cloud-write";const receipt=await privateScannerTransport({action:"write",scope:c.scope,expected:remote.manifest,...encrypted},null,true);remoteId=encrypted.manifest.id;uploaded=true;requestBodyBytes+=receipt.requestBodyBytes||0;responseBodyBytes+=receipt.responseBodyBytes||0;cloudRevision=receipt.revision??cloudRevision;atomicCommitAcknowledged=receipt.atomicCommitAcknowledged===true;serializationMs=encrypted.serializationMs;encryptionMs=encrypted.encryptionMs;shardMetrics={reusedShards:encrypted.reusedShards??0,changedPrivateRecords:encrypted.changedRecords??null,reusedPrivateRecords:encrypted.reusedRecords??null,deletedPrivateRecords:encrypted.deletedRecords??null};payloadMeasured=payloadMeasured&&Number.isFinite(receipt.uploadBytes)&&Number.isFinite(receipt.transferBytes);uploadBytes=receipt.uploadBytes||0;downloadBytes+=receipt.transferBytes||0;changedRecords+=receipt.changedRecords||0;fullRead=fullRead||receipt.fullRead===true;encryptedBytes=downloadBytes+uploadBytes;decoded=merged;
          if(causal){const confirmed=await privateScannerTransport({action:"read",scope:c.scope},null,true);requestBodyBytes+=confirmed.requestBodyBytes||0;responseBodyBytes+=confirmed.responseBodyBytes||0;cloudRevision=confirmed.revision??cloudRevision;downloadBytes+=confirmed.transferBytes||0;changedRecords+=confirmed.changedRecords||0;fullRead=fullRead||confirmed.fullRead===true;payloadMeasured=payloadMeasured&&Number.isFinite(confirmed.transferBytes);encryptedBytes=downloadBytes+uploadBytes;if(!equalValue(confirmed.manifest,encrypted.manifest))throw Error("Causal scanner write not yet confirmed; local acknowledgement retained.");await scannerDecrypt(c.scope,confirmed,base);authenticatedCommitConfirmed=true;}

        }
      }
      phase="local-import";if(scannerDownload(c)&&decoded){
        const key="dsqScannerImportedV1:"+c.scope,previous=(await strictStorageGet([key]))[key];
        // Keep locally downloaded evidence separate; never overwrite a native scan or Job.
        const payload=scannerCausalPayload(decoded),merged=scannerMerge(previous?.account===c.scope?scannerValidate(c.scope,previous):null,payload);
        if(decoded.causal){if(payload.favorites)merged.favorites=payload.favorites;if(payload.collections?.complete)merged.collections=payload.collections;}
        await verify();if(await scannerDigest(merged)!==await scannerDigest(previous)){if(!await storageSet({[key]:merged})||!equalValue((await strictStorageGet([key]))[key],merged))throw Error("Could not verify received scanner results.");downloaded=true;}
      }
      if(causalAck){await verify();if(!await storageSet({[ackKey]:causalAck})||!equalValue((await strictStorageGet([ackKey]))[ackKey],causalAck))throw Error("Causal scanner acknowledgement not confirmed.");}
      const patch={causalConflicts,...(remote.manifest?.version===3||causal&&uploaded?{causalFormat:3}:{}),message:uploaded&&downloaded?"Scanner data uploaded and received.":uploaded?"Scanner results uploaded automatically.":downloaded?"Scanner results received automatically.":remote.manifest?"Scanner sync up to date.":"Waiting for a scanning device to upload results.",lastCheckAt:now(),lastRemoteId:remoteId,firstAttemptAt:firstStartedAt,bytes:encryptedBytes,fullRead,changedCloudKeys:changedRecords,uploadBytes,downloadBytes,serializationMs,encryptionMs};
      if(causalConflicts)patch.message+=" · "+causalConflicts+" membership conflicts retained. Existing cloud data preserved; review native membership.";if(correctionStatus)patch.message+=" · "+correctionStatus;if(upload){patch.lastDigest=digest;patch.lastContentDigest=contentDigest;if(uploaded||freshnessDue)patch.lastContentConfirmedAt=now();}if(uploaded)patch.lastUploadAt=now();if(downloaded)patch.lastDownloadAt=now();
      const firstSuccess=(uploaded||downloaded)&&!status.firstSuccessAt&&!status.lastUploadAt&&!status.lastDownloadAt;
      if(firstSuccess)patch.firstSuccessAt=now();
      phase="status-save";await scannerSetStatus(c,patch);
      try{qolBackgroundTrace("scanner-sync-end","shared-scanner",{scannerSchema:1,runOrdinal:0,outcome:correctionError?"partial":uploaded||downloaded?"ok":"no-change",syncMs:now()-syncStarted,payloadMeasured,bytes:payloadMeasured?encryptedBytes:null,measurementKind:"encrypted-values-and-upload-json",bodyMeasurementKind:"decoded-http-json-body-not-wire",requestBodyBytes,responseBodyBytes,cloudRevision,atomicCommitAcknowledged,authenticatedCommitConfirmed,fullRead,changedRecords,changedCloudKeys:changedRecords,serializationMs,encryptionMs,uploadBytes,downloadBytes,...shardMetrics,...(firstSuccess?{firstSyncMs:Math.max(0,patch.firstSuccessAt-(c.enabledAt||firstStartedAt))}:{})});}catch{}return {ok:!correctionError,uploaded,downloaded,message:patch.message};
    }catch(e){
      const httpStatus=Number(e?.status);
      const failureClass=Number.isInteger(httpStatus)&&httpStatus>=400&&httpStatus<=599?"http":e?.name==="AbortError"?"timeout-or-interrupted":phase==="vault"?"locked-or-unavailable":"operation-failed";
      try{qolBackgroundTrace("scanner-sync-end","shared-scanner",{scannerSchema:1,runOrdinal:0,outcome:"failed",phase,failureClass,httpStatus:failureClass==="http"?httpStatus:null,syncMs:now()-syncStarted,payloadMeasured:false,bytes:null,measuredCompletedBytes:payloadMeasured?encryptedBytes:null,requestBodyBytes,responseBodyBytes,cloudRevision,atomicCommitAcknowledged,authenticatedCommitConfirmed,fullRead,changedRecords,serializationMs,encryptionMs,uploadBytes,downloadBytes},{critical:true});}catch{}
      try{await scannerSetStatus(c,{message:safeErrorMessage(e),lastCheckAt:now(),firstAttemptAt:firstStartedAt});}catch{}
      return {ok:false,message:safeErrorMessage(e)};
    }
  }
  function scannerOptionsSender(sender){return sender?.id===chrome.runtime.id&&typeof sender.url==="string"&&sender.url.split(/[?#]/)[0]===chrome.runtime.getURL("options.html");}

  // Separate, explicitly invoked encrypted snapshot transport. Never project into settings.
  async function privateForYouTransport(message, sender, causalInternal=false) {
    if (sender.id !== chrome.runtime.id || !/^https:\/\/(?:www\.)?spicychat\.ai\//.test(sender.url || '') || sender.frameId !== 0) throw Error('Private sync requires the top-level SpicyChat page.');
    const scope = String(message.scope || '');
    if (!scannerScope(scope)) throw Error('Invalid private account scope.');
    const {state, auth} = await getSyncContext();
    const consentKey=privateFyConsentKey(scope);
    if (!state.accountId || !auth.token || state.paused || !await cloudProviderSelected() || (await strictStorageGet([consentKey]))[consentKey]!==true) throw Error('Link/unpause Cloud Sync and enable private For You sync first.');
    let shardMetrics=null;const manualShardAction=["read-decoded","write-shards","convert-format"].includes(message.action);
    const key = 'qolPrivateForYouV1_' + scope,chunkKey=i=>key+'_'+i,cacheKey='dsqPrivateFyCipherCacheV2';
    const cache=(await strictStorageGet([cacheKey]))[cacheKey],bound=cache?.scope===scope&&cache.cloudAccount===state.accountId&&cache.deviceId===state.deviceId&&Number.isSafeInteger(cache.revision)&&cache.revision>=0;
    let cursor=bound?cache.revision:0,revision=0,complete=false,values=bound?{...cache.values}:{},fullRead=!bound,transferBytes=0,changedRecords=0;
    for(let page=0;page<40;page++){
      const r=await api('/v1/sync?since='+cursor,{token:auth.token});revision=Number(r.revision);
      if(revision<cursor){cursor=0;values={};fullRead=true;continue;}
      for(const [k,v] of Object.entries(r.changes||{}))if(k===key||k.startsWith(key+'_')){values[k]=v;changedRecords++;transferBytes+=new TextEncoder().encode(JSON.stringify(v)).length;}
      for(const k of r.deletedKeys||[])if(Object.hasOwn(values,k)){delete values[k];changedRecords++;}
      if(!r.hasMore){complete=true;break;}
      const next=Number(r.maxReturnedRevision);if(!Number.isFinite(next)||next<=cursor)throw Error('Incomplete private cloud read.');cursor=next;
    }
    if(!complete)throw Error('Private cloud read exceeded page limit.');
    const value=values[key]??null;
    const saltOk=v=>/^[A-Za-z0-9+/=]{24}$/.test(v?.salt||'');
    const validChunk=v=>v&&/^[A-Za-z0-9+/=]{16}$/.test(v.iv||'')&&typeof v.cipher==='string'&&v.cipher.length<=48000&&/^[A-Za-z0-9+/=]+$/.test(v.cipher);
    const valid=(v,chunks)=>v&&saltOk(v)&&(v.version===1&&validChunk(v)||(v.version===2||[3,4].includes(v.version)&&shardShape(v))&&scannerUuid(v.id)&&Number.isInteger(v.count)&&v.count>=1&&v.count<=19&&Array.isArray(chunks)&&chunks.length===v.count&&chunks.every(validChunk));
    const chunks=[2,3,4].includes(value?.version)&&Number.isInteger(value.count)&&value.count>=1&&value.count<=19?Array.from({length:value.count},(_,i)=>values[chunkKey(i)]):[];
    if(value!==null&&!valid(value,chunks))throw Error('Unrecognized or incomplete private cloud snapshot; nothing overwritten.');
    if((!bound||fullRead||revision!==cache.revision||changedRecords)&&!await storageSet({[cacheKey]:{scope,cloudAccount:state.accountId,deviceId:state.deviceId,revision,values}}))throw Error('Could not retain private ciphertext cache.');
    if(message.action==='read')return {ok:true,value,chunks,revision,transferBytes,changedRecords,fullRead};
    if(["read-decoded","write-shards","convert-format"].includes(message.action)&&(await strictStorageGet([SCANNER_RECEIPT]))[SCANNER_RECEIPT]?.key!==scope)throw Error("Verify the current SpicyChat account before incremental transfer.");
    if(message.action==="read-decoded"){
      if(![3,4].includes(value?.version)||!equalValue(value,message.expected))throw Error("Incremental For You snapshot changed; retry.");
      const decoded=await scannerDecrypt(scope,{manifest:value,chunks},await privatePassKey(message.passphrase),"forYou");
      const latest=await getSyncContext(),d=await strictStorageGet([SCANNER_RECEIPT,consentKey]);if(latest.state.accountId!==state.accountId||latest.state.deviceId!==state.deviceId||latest.auth.token!==auth.token||latest.state.paused||d[SCANNER_RECEIPT]?.key!==scope||d[consentKey]!==true)throw Error("Account or private sync consent changed.");
      return {ok:true,decoded:privateFyCausalPayload(decoded)};
    }
    if(message.action==="convert-format"){
      if(!value||!equalValue(value,message.expected)||!["legacy","incremental","causal"].includes(message.format))throw Error("Private snapshot changed or conversion format is invalid.");
      const base=await privatePassKey(message.passphrase),remote={manifest:value,chunks};
      const decoded=value.version===1?privateFyValidate(scope,JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:scannerUn64(value.iv),additionalData:new TextEncoder().encode("qol-private-for-you-v1:"+scope)},await scannerDerive(base,scannerUn64(value.salt)),scannerUn64(value.cipher))))):await scannerDecrypt(scope,remote,base,"forYou");
      const target=message.format==="causal"?4:message.format==="incremental"?3:2;
      if(target===value.version||target===2&&value.version===1)return {ok:true,unchanged:true};
      if(value.version===4&&target!==4&&message.confirmCausalDowngrade!==true)throw Error("Explicit causal history removal confirmation required.");
      const payload=privateFyCausalPayload(decoded);
      const encrypted=target===4?await shardEncrypt(scope,await privateFyCausalBuild(scope,payload,null),base,"forYouCausal",remote):target===3?await shardEncrypt(scope,payload,base,"forYou",remote):await scannerEncrypt(scope,payload,base,"forYou");
      causalInternal=true;
      if((await strictStorageGet([SCANNER_RECEIPT]))[SCANNER_RECEIPT]?.key!==scope)throw Error("Verified account changed.");
      if(target>=3)shardMetrics=encrypted;
      message={...message,action:"write",value:{...encrypted.manifest,version:target},chunks:encrypted.chunks,allowLegacyRecovery:target===2};
    }
    if(message.action==="write-shards"){
      if(!equalValue(value,message.expected))throw Error("Private snapshot changed; retry.");
      const base=await privatePassKey(message.passphrase),remote={manifest:value,chunks};
      let prior=null;
      if(value?.version===1)prior=privateFyValidate(scope,JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:scannerUn64(value.iv),additionalData:new TextEncoder().encode("qol-private-for-you-v1:"+scope)},await scannerDerive(base,scannerUn64(value.salt)),scannerUn64(value.cipher)))));
      else if(value)prior=await scannerDecrypt(scope,remote,base,"forYou");
      const snapshot=privateFyValidate(scope,message.snapshot);if(!snapshot)throw Error("No private profile snapshot.");
      if(Object.hasOwn(snapshot,"causal"))throw Error("Unexpected causal metadata in local snapshot.");
      const causal=value?.version===4||message.format==="causal";
      if(causal&&value?.version!==4&&message.format!=="causal")throw Error("Explicit migration required.");
      const encrypted=await shardEncrypt(scope,causal?await privateFyCausalBuild(scope,snapshot,value?.version===4?prior:prior?await privateFyCausalBuild(scope,prior,null):null):snapshot,base,causal?"forYouCausal":"forYou",remote);
      causalInternal=causal;
      if((await strictStorageGet([SCANNER_RECEIPT]))[SCANNER_RECEIPT]?.key!==scope)throw Error("Verified account changed.");
      shardMetrics=encrypted;message={...message,action:"write",value:encrypted.manifest,chunks:encrypted.chunks};
    }
    if(message.action!=='write'||!valid(message.value,message.chunks)||!equalValue(value,message.expected))throw Error('Cloud snapshot changed or is invalid; reopen and retry.');
    const latest=await getSyncContext();
    if(latest.state.accountId!==state.accountId||latest.state.deviceId!==state.deviceId||latest.auth.token!==auth.token||latest.state.paused||!await cloudProviderSelected()||(await strictStorageGet([consentKey]))[consentKey]!==true)throw Error('Sync account or consent changed.');
    if(manualShardAction&&(await strictStorageGet([SCANNER_RECEIPT]))[SCANNER_RECEIPT]?.key!==scope)throw Error("Verified account changed.");
    if((value?.version===4||message.value.version===4)&&!causalInternal)throw Error("Causal writes require authenticated reconciliation or explicit conversion.");
    if(value?.version===3&&message.value.version<3&&message.allowLegacyRecovery!==true)throw Error("Explicit legacy recovery is required.");
    const next=message.value,count=next.version>=2?next.count:0,changes={[key]:next};
    for(let i=0;i<count;i++)if(!equalValue(chunks[i],message.chunks[i]))changes[chunkKey(i)]=message.chunks[i];
    const deletedKeys=Array.from({length:Math.max(0,(value?.version>=2?value.count:0)-count)},(_,i)=>chunkKey(count+i));
    const body={changes,deletedKeys,baseRevision:revision};
    await api('/v1/sync',{method:'POST',token:auth.token,body});
    if(causalInternal){
      const confirmed=await privateForYouTransport({scope,action:"read"},sender);
      const current=await getSyncContext();if(current.state.accountId!==state.accountId||current.state.deviceId!==state.deviceId||current.auth.token!==auth.token||current.state.paused||!equalValue(confirmed.value,next)||!equalValue(confirmed.chunks,message.chunks))throw Error("Causal cloud write could not be confirmed; retry from the current snapshot.");
      transferBytes+=confirmed.transferBytes;
    }
    const uploadBytes=new TextEncoder().encode(JSON.stringify(body)).length;
    if(shardMetrics){const m=shardMetrics;try{qolBackgroundTrace("private-for-you-sync","for-you",{outcome:"ok",payloadMeasured:true,bytes:transferBytes+uploadBytes,downloadBytes:transferBytes,uploadBytes,changedCloudKeys:changedRecords,reusedShards:m.reusedShards,changedPrivateRecords:m.changedRecords,reusedPrivateRecords:m.reusedRecords,deletedPrivateRecords:m.deletedRecords,serializationMs:m.serializationMs,encryptionMs:m.encryptionMs});}catch{}}
    return {ok:true,transferBytes,changedRecords,fullRead,uploadBytes};
  }


  // Private For You automatic reconciliation uses the existing encrypted snapshot
  // transport. Only an authenticated native tab can request it, and that tab
  // applies downloads under its existing profile/review locks.
  const privateFyConfigKey=scope=>"dsqPrivateForYouAutoV1:"+scope;
  const privateFyConsentKey=scope=>"dsqPrivateForYouSyncConsentV1:"+scope;
  const privateFyVaultId=c=>"for-you:"+scannerVaultId(c);
  const privateFyStable=v=>Array.isArray(v)?v.map(privateFyStable):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,privateFyStable(v[k])])):v;
  async function privateFyDigest(v){return v===null?"":Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(privateFyStable(v))))),b=>b.toString(16).padStart(2,"0")).join("");}
  function privateFyValidate(scope,v){
    if(v===null)return null;
    if(v?.version!==1||v.account!==scope||v.profiles?.version!==1||!v.profiles.profiles||Array.isArray(v.profiles.profiles)||typeof v.profiles.profiles!=="object"||!Object.hasOwn(v.profiles.profiles,v.profiles.selected)||Object.keys(v.profiles.profiles).length>30||Object.values(v.profiles.profiles).some(p=>!p||typeof p!=="object"||Array.isArray(p)||typeof p.name!=="string")||v.reviews?.version!==1||!v.reviews.records||Array.isArray(v.reviews.records)||typeof v.reviews.records!=="object"||Object.keys(v.reviews.records).length>5000||Object.entries(v.reviews.records).some(([id,r])=>r?.kind!=="chatbot"||!scannerUuid(r.id)||id!=="chatbot:"+r.id))throw Error("Invalid private For You snapshot; existing data retained.");
    if(JSON.stringify(v).length>2000000)throw Error("Private For You snapshot exceeds the local safety limit.");
    return v;
  }
  function privateFyRecordMap(v){
    if(!v)return null;
    const records=new Map([["selected",v.profiles.selected]]);
    for(const [id,p] of Object.entries(v.profiles.profiles))records.set("p:"+id,p);
    for(const [id,r] of Object.entries(v.reviews.records))records.set("r:"+id,r);
    return records;
  }
  // Version 4 adds an authenticated, durable operation identity for every
  // live record and deletion. No wall-clock ordering or tombstone expiry.
  const privateFyCausalPayload=v=>v?{version:v.version,account:v.account,profiles:v.profiles,reviews:v.reviews}:null;
  const privateFyCausalKey=k=>k==="selected"||/^p:.{1,200}$/u.test(k)||k.startsWith("r:chatbot:")&&scannerUuid(k.slice(10));
  async function privateFyCausalValidate(scope,v){
    const payload=privateFyValidate(scope,privateFyCausalPayload(v)),ops=v?.causal?.records;
    if(!payload||v?.causal?.version!==1||!ops||typeof ops!=="object"||Array.isArray(ops)||Object.keys(ops).length>15031)throw Error("Invalid causal record history.");
    const rows=privateFyRecordMap(payload);
    for(const [k,op] of Object.entries(ops)){
      if(!privateFyCausalKey(k)||!scannerUuid(op?.rev)||typeof op.deleted!=="boolean"||op.deleted===rows.has(k)||op.deleted&&k==="selected"||op.deleted&&op.hash!==""||!op.deleted&&!/^[a-f0-9]{64}$/.test(op.hash))throw Error("Invalid causal record operation.");
    }
    for(const [k,row] of rows)if(!Object.hasOwn(ops,k)||ops[k].hash!==await privateFyDigest(row))throw Error("Causal record hash mismatch.");
    return {...payload,causal:{version:1,records:ops}};
  }
  async function privateFyCausalBuild(scope,payload,prior){
    const rows=privateFyRecordMap(payload),old=prior?.causal?.records||{},ops=Object.create(null);
    for(const k of new Set([...Object.keys(old),...rows.keys()])){
      const hash=rows.has(k)?await privateFyDigest(rows.get(k)):"",before=Object.hasOwn(old,k)?old[k]:null;
      ops[k]=before&&before.hash===hash?before:{rev:crypto.randomUUID(),deleted:!rows.has(k),hash};
    }
    return privateFyCausalValidate(scope,{...payload,causal:{version:1,records:ops}});
  }
  async function privateFyCausalReconcile(scope,local,remote,base,mode){
    const payload=privateFyCausalPayload(remote),rd=await privateFyDigest(payload),ld=await privateFyDigest(local);
    if(!base?.causal){
      // A newly enrolled or legacy device must not resurrect unknown history.
      if(ld===rd||mode!=="upload"&&(!local||base?.digest===ld&&!privateFyUnverifiedResurrection(local,payload,base)))return {snapshot:remote,payload,changed:false};
      return null;
    }
    if(!local)return null;
    const ops=remote.causal.records,prior=base.causal,l=privateFyRecordMap(local),r=privateFyRecordMap(payload),merged=new Map();
    if(base.version!==1||typeof prior!=="object"||Array.isArray(prior)||!base.records||Object.entries(prior).some(([k,op])=>!privateFyCausalKey(k)||!scannerUuid(op?.rev)||typeof op.deleted!=="boolean"||(op.deleted?(!op||op.hash!==""||Object.hasOwn(base.records,k)):op.hash!==base.records[k]))||Object.keys(base.records).some(k=>!Object.hasOwn(prior,k)))return null;
    const keys=new Set([...Object.keys(prior),...Object.keys(ops),...l.keys()]);
    if(keys.size>15031)return null;
    for(const k of keys){
      const before=Object.hasOwn(prior,k)?prior[k]:null,after=Object.hasOwn(ops,k)?ops[k]:null;
      if(before&&(!after||before.rev===after.rev&&before.hash!==after.hash))return null;
      const bh=before?.hash||"",lh=l.has(k)?await privateFyDigest(l.get(k)):"",rh=after?.hash||"";
      const lc=lh!==bh,rc=(before?.rev||"")!==(after?.rev||"");
      // Re-adds after an acknowledged tombstone require manual review.
      if(before?.deleted&&lc&&lh||lc&&rc&&lh!==rh)return null;
      const selected=lc?l:r;
      if(selected.has(k))merged.set(k,selected.get(k));
    }
    const next={version:1,account:scope,profiles:{version:1,selected:merged.get("selected"),profiles:Object.fromEntries([...merged].filter(([k])=>k.startsWith("p:")).map(([k,v])=>[k.slice(2),v]))},reviews:{version:1,records:Object.fromEntries([...merged].filter(([k])=>k.startsWith("r:")).map(([k,v])=>[k.slice(2),v]))}};
    try{privateFyValidate(scope,next);}catch{return null;}
    const digest=await privateFyDigest(next);
    if(mode==="receive"&&digest!==rd||mode==="upload"&&digest!==ld)return null;
    return {snapshot:digest===rd?remote:await privateFyCausalBuild(scope,next,remote),payload:next,changed:digest!==rd};
  }
  async function privateFyRecordLedger(v,digest,previous=null){
    const records=privateFyRecordMap(v);
    if(!records||!digest)return null;
    const pairs=await Promise.all([...records].map(async ([k,value])=>[k,await privateFyDigest(value)]));
    const present=Object.fromEntries(pairs),deleted=new Set(Array.isArray(previous?.deleted)?previous.deleted:[]);
    for(const key of Object.keys(previous?.records||{}))if(!Object.hasOwn(present,key)&&key!=="selected")deleted.add(key);
    for(const key of Object.keys(present))deleted.delete(key);
    if(deleted.size>10000)throw Error("Private deletion history limit reached; explicit reconciliation required.");
    return {version:1,digest,records:present,deleted:[...deleted].sort()};
  }
  async function privateFyThreeWay(scope,local,remote,base){
    if(!local||!remote||base?.version!==1||!base.records||Object.keys(base.records).length>5031)return null;
    const l=privateFyRecordMap(local),r=privateFyRecordMap(remote),keys=new Set([...Object.keys(base.records),...l.keys(),...r.keys()]);
    if(keys.size>10061)return null;
    const hashes=await Promise.all([...keys].map(async k=>[k,l.has(k)?await privateFyDigest(l.get(k)):"",r.has(k)?await privateFyDigest(r.get(k)):""]));
    const merged=new Map();
    for(const [k,lh,rh] of hashes){
      const prior=Object.hasOwn(base.records,k)?base.records[k]:"";
      if(prior!==""&&!/^[a-f0-9]{64}$/.test(prior))return null;
      let side;
      if(lh===rh||rh===prior)side=l;
      else if(lh===prior)side=r;
      else return null;
      if(side.has(k))merged.set(k,side.get(k));
    }
    const value={version:1,account:scope,profiles:{version:1,selected:merged.get("selected"),profiles:Object.fromEntries([...merged].filter(([k])=>k.startsWith("p:")).map(([k,v])=>[k.slice(2),v]))},reviews:{version:1,records:Object.fromEntries([...merged].filter(([k])=>k.startsWith("r:")).map(([k,v])=>[k.slice(2),v]))}};
    try{return privateFyValidate(scope,value);}catch{return null;}
  }
  function privateFyUnverifiedResurrection(local,remote,base){
    if(!local||!remote||!Array.isArray(base?.deleted))return false;
    const l=privateFyRecordMap(local),r=privateFyRecordMap(remote);
    // A legacy or stale device can resend a record after its deletion was
    // acknowledged here. Absence of causal metadata cannot prove a re-add.
    return base.deleted.some(key=>key!=="selected"&&!l.has(key)&&r.has(key));
  }
  function privateFyDecision(local,remote,last,mode){
    if(local===remote)return "equal";
    if(!last){if(!local&&remote)return mode==="upload"?"conflict":"download";if(local&&!remote)return mode==="receive"?"conflict":"upload";return "conflict";}
    if(local===last&&remote!==last&&remote&&mode!=="upload")return "download";
    if(remote===last&&local!==last&&local&&mode!=="receive")return "upload";
    return "conflict";
  }
  const PRIVATE_FY_ALARM="dsq-private-for-you-reconcile-v2";
  async function schedulePrivateFy(){
    const {state,auth}=await getSyncContext(),receipt=(await strictStorageGet([SCANNER_RECEIPT]))[SCANNER_RECEIPT],scope=receipt?.key;
    if(!scannerScope(scope)||!state.automatic||state.paused||!auth.token||!await cloudProviderSelected()){await chrome.alarms.clear(PRIVATE_FY_ALARM);return;}
    const key=privateFyConfigKey(scope),consent=privateFyConsentKey(scope),d=await strictStorageGet([key,consent]),cfg=d[key];
    if(d[consent]!==true||cfg?.cloudAccount!==state.accountId||cfg.deviceId!==state.deviceId||cfg.scope!==scope){await chrome.alarms.clear(PRIVATE_FY_ALARM);return;}
    const a=await readAlarm(PRIVATE_FY_ALARM);if(!a||a.periodInMinutes!==cfg.interval)await chrome.alarms.create(PRIVATE_FY_ALARM,{periodInMinutes:cfg.interval,delayInMinutes:1});
  }
  let privateFyDispatching=false;
  async function dispatchPrivateFy(){
    if(privateFyDispatching)return;privateFyDispatching=true;
    try{
      await schedulePrivateFy();if(!await readAlarm(PRIVATE_FY_ALARM))return;
      const receipt=(await strictStorageGet([SCANNER_RECEIPT]))[SCANNER_RECEIPT],scope=receipt?.key;
      if(!scannerScope(scope))return;
      const tabs=(await chrome.tabs.query({url:["https://spicychat.ai/*","https://www.spicychat.ai/*"]})).filter(t=>!t.discarded&&t.status!=="loading"&&!/dsQol|ds-research-export|dsQuick/i.test(t.url||"")).sort((a,b)=>Number(b.id===receipt.tab)-Number(a.id===receipt.tab)||Number(b.active)-Number(a.active));
      for(const tab of tabs.slice(0,4)){let timer;const r=await Promise.race([chrome.tabs.sendMessage(tab.id,{type:"DSQ_PRIVATE_FY_SCHEDULED",scope},{frameId:0}).catch(()=>null),new Promise(resolve=>{timer=setTimeout(()=>resolve(null),2500);})]);clearTimeout(timer);if(r?.accepted)break;}
    }finally{privateFyDispatching=false;}
  }
    async function privateFyAuto(message,sender){
    if(sender.id!==chrome.runtime.id||!/^https:\/\/(?:www\.)?spicychat\.ai\//.test(sender.url||"")||sender.frameId!==0)throw Error("Private sync requires the top-level SpicyChat page.");
    const scope=String(message.scope||"");if(!scannerScope(scope))throw Error("Invalid account scope.");
    const {state,auth}=await getSyncContext(),key=privateFyConfigKey(scope),consent=privateFyConsentKey(scope),data=await strictStorageGet([key,consent,SCANNER_RECEIPT]),old=data[key];
    const matches=c=>c?.scope===scope&&c.cloudAccount===state.accountId&&c.deviceId===state.deviceId;
    if(message.action==="disable"){if(matches(old))await scannerVault("delete",privateFyVaultId(old));await storageRemove([key]);return {ok:true,enabled:false};}
    if(message.action==="status")return {ok:true,enabled:data[consent]===true&&matches(old),mode:old?.mode||"both",interval:old?.interval||30,lastCheckAt:matches(old)?old.lastCheckAt||0:0,lastSuccessAt:matches(old)?old.lastSuccessAt||0:0,message:matches(old)?old.message||"":""};
    if(data[consent]!==true||!state.accountId||!auth.token||state.paused||!state.automatic||!await cloudProviderSelected())throw Error("Enable separate private sync and link/unpause automatic QoL Cloud Sync.");
    if(message.action==="configure"){
      if(data[SCANNER_RECEIPT]?.key!==scope)throw Error("Verify this SpicyChat account first.");
      const pass=String(message.passphrase||"");if(pass.length<12||pass.length>512)throw Error("Enter the shared passphrase (12–512 characters).");
      const mode=["both","receive","upload"].includes(message.mode)?message.mode:"both",interval=[5,15,30,60,180,720].includes(Number(message.interval))?Number(message.interval):30;
      const c={version:1,scope,cloudAccount:state.accountId,deviceId:state.deviceId,mode,interval,lastDigest:matches(old)?old.lastDigest||"":"",baseLedger:matches(old)?old.baseLedger||null:null};
      const base=await crypto.subtle.importKey("raw",new TextEncoder().encode(pass),"PBKDF2",false,["deriveKey"]);
      await scannerVault("put",privateFyVaultId(c),base);
      if(!await storageSet({[key]:c}))throw Error("Private sync enrollment could not be saved.");
      return {ok:true,enabled:true,mode,interval};
    }
    if(!matches(old)||data[SCANNER_RECEIPT]?.key!==scope)return {ok:true,enabled:false};
    if(message.action==="ack"){
      if(!/^[a-f0-9]{64}$/.test(message.digest||"")||old.pendingDigest!==message.digest||old.pendingLedger?.digest!==message.digest)throw Error("Private sync receipt changed.");
      const prefsKey="dsqRecommendationPrefsV1:"+scope,reviewsKey="dsqPrivateReviewsV1:"+scope;
      const saved=await strictStorageGet([prefsKey,reviewsKey,key,consent,SCANNER_RECEIPT]);
      if(saved[reviewsKey]?.version!==1||!saved[reviewsKey].records||typeof saved[reviewsKey].records!=="object"||Array.isArray(saved[reviewsKey].records))throw Error("Private review store could not be verified.");
      const records=Object.fromEntries(Object.entries(saved[reviewsKey].records).filter(([,row])=>row?.kind==="chatbot"));
      const snapshot=privateFyValidate(scope,{version:1,account:scope,profiles:saved[prefsKey],reviews:{version:1,records}});
      const current=await getSyncContext();
      if(saved[consent]!==true||saved[SCANNER_RECEIPT]?.key!==scope||!equalValue(saved[key],old)||current.state.accountId!==state.accountId||current.state.deviceId!==state.deviceId||current.auth.token!==auth.token||current.state.paused||!current.state.automatic||old.mode==="upload"||!await cloudProviderSelected()||await privateFyDigest(snapshot)!==message.digest)throw Error("Private snapshot acknowledgement could not be verified from authoritative storage.");
      const confirmed={...old,lastDigest:message.digest,baseLedger:old.pendingLedger,pendingLedger:null,pendingDigest:null,lastSuccessAt:now(),message:"Private snapshot received."};
      if(!await storageSet({[key]:confirmed})||!equalValue((await strictStorageGet([key]))[key],confirmed))throw Error("Private receipt could not be verified.");
      return {ok:true};
    }
    if(message.action!=="reconcile")throw Error("Unknown private For You sync action.");
    if(!message.force&&now()-(old.lastCheckAt||0)<old.interval*60000)return {ok:true,skipped:true,message:old.message||"Private sync waiting for next interval."};
    const base=await scannerVault("get",privateFyVaultId(old));if(!base)throw Error("Private key unavailable; re-enter your passphrase.");
    const checkpoint=async patch=>{if(!await storageSet({[key]:{...old,...patch,lastCheckAt:now()}}))throw Error("Private sync state could not be saved.");};
    const verify=async()=>{const latest=await getSyncContext(),d=await strictStorageGet([key,consent,SCANNER_RECEIPT]);if(d[SCANNER_RECEIPT]?.key!==scope||latest.state.accountId!==state.accountId||latest.state.deviceId!==state.deviceId||latest.auth.token!==auth.token||latest.state.paused||!latest.state.automatic||d[consent]!==true||!matches(d[key])||d[key].mode!==old.mode||!await cloudProviderSelected())throw Error("Private sync account or consent changed.");};
    try{
      const local=privateFyValidate(scope,message.snapshot??null);if(local&&Object.hasOwn(local,"causal"))throw Error("Unexpected local causal metadata.");const ld=await privateFyDigest(local),r=await privateForYouTransport({scope,action:"read"},sender),aad=new TextEncoder().encode("qol-private-for-you-v1:"+scope);
      let remote=null;const envelope={manifest:r.value,chunks:r.chunks};
      if([2,3,4].includes(r.value?.version)){remote=await scannerDecrypt(scope,envelope,base,"forYou");}else if(r.value){const v=r.value;remote=privateFyValidate(scope,JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:scannerUn64(v.iv),additionalData:aad},await scannerDerive(base,scannerUn64(v.salt)),scannerUn64(v.cipher)))));}
      if(r.value?.version===4){
        const source=await strictStorageGet(["dsqRecommendationPrefsV1:"+scope,"dsqPrivateReviewsV1:"+scope]);
        if(old.baseLedger?.causal&&(!source["dsqRecommendationPrefsV1:"+scope]||!source["dsqPrivateReviewsV1:"+scope]&&Object.keys(old.baseLedger.records||{}).some(k=>k.startsWith("r:")))){
          const message="A previously present local private store is missing. Restore or review it before reconciling deletions.";await verify();await checkpoint({message});return {ok:true,conflict:true,message};
        }
        const result=await privateFyCausalReconcile(scope,local,remote,old.baseLedger,old.mode);
        await verify();
        if(!result){const message="Causal private changes conflict or require explicit re-add/recovery. Local and cloud records retained.";await checkpoint({message});return {ok:true,conflict:true,message};}
        if(result.changed){
          const encrypted=await shardEncrypt(scope,result.snapshot,base,"forYouCausal",envelope);
          await verify();const receipt=await privateForYouTransport({scope,action:"write",expected:r.value,value:encrypted.manifest,chunks:encrypted.chunks},sender,true);try{qolBackgroundTrace("private-for-you-sync","for-you",{outcome:"ok",payloadMeasured:true,bytes:receipt.uploadBytes+receipt.transferBytes+r.transferBytes,uploadBytes:receipt.uploadBytes,downloadBytes:receipt.transferBytes+r.transferBytes,reusedShards:encrypted.reusedShards,changedPrivateRecords:encrypted.changedRecords,reusedPrivateRecords:encrypted.reusedRecords,deletedPrivateRecords:encrypted.deletedRecords,serializationMs:encrypted.serializationMs,encryptionMs:encrypted.encryptionMs});}catch{}
        }
        const digest=await privateFyDigest(result.payload),ledger={...await privateFyRecordLedger(result.payload,digest,old.baseLedger),causal:result.snapshot.causal.records};
        await verify();
        if(digest!==ld){await checkpoint({pendingDigest:digest,pendingLedger:ledger,message:"Causal snapshot received; awaiting local save."});return {ok:true,download:result.payload,digest};}
        await checkpoint({lastDigest:digest,baseLedger:ledger,pendingLedger:null,pendingDigest:null,lastSuccessAt:now(),message:"Causal private records verified."});return {ok:true,message:"Causal private records verified."};
      }
      if(old.baseLedger?.causal){const message="Cloud causal history was removed or downgraded. Review the format and re-enroll this device explicitly.";await verify();await checkpoint({message});return {ok:true,conflict:true,message};}
      const rd=await privateFyDigest(remote);let decision=privateFyDecision(ld,rd,old.lastDigest||"",old.mode);
      if(privateFyUnverifiedResurrection(local,remote,old.baseLedger)){
        await verify();await checkpoint({message:"A previously removed private record reappeared; review the remote snapshot manually. Nothing overwritten."});
        return {ok:true,conflict:true,message:"Previously removed private record reappeared. Review before accepting or uploading."};
      }
      if(decision==="conflict"&&old.mode==="both"&&r.value?.version===3&&old.baseLedger?.digest===old.lastDigest){
        const merged=await privateFyThreeWay(scope,local,remote,old.baseLedger);
        if(merged){
          const digest=await privateFyDigest(merged),ledger=await privateFyRecordLedger(merged,digest,old.baseLedger);
          if(digest!==rd){
            const encrypted=await shardEncrypt(scope,merged,base,"forYou",envelope);
            await verify();await privateForYouTransport({scope,action:"write",expected:r.value,value:encrypted.manifest,chunks:encrypted.chunks},sender);
          }
          await verify();
          await checkpoint({pendingDigest:digest,pendingLedger:ledger,message:"Disjoint private records reconciled; awaiting local save."});
          return {ok:true,download:merged,digest,message:"Disjoint private changes reconciled."};
        }
      }
      await verify();
      if(decision==="conflict"){await checkpoint({message:"Different local and cloud snapshots. Resolve using manual upload/download; nothing overwritten."});return {ok:true,conflict:true,message:"Private sync conflict; local and cloud data retained."};}
      if(decision==="download"){await checkpoint({pendingDigest:rd,pendingLedger:await privateFyRecordLedger(remote,rd,old.baseLedger),message:"Encrypted snapshot received; awaiting local save."});return {ok:true,download:remote,digest:rd};}
      const nextLedger=await privateFyRecordLedger(local,ld,old.baseLedger);
      if(decision==="upload"&&r.value?.version===3){const encrypted=await shardEncrypt(scope,local,base,"forYou",envelope);await verify();const receipt=await privateForYouTransport({scope,action:"write",expected:r.value,value:encrypted.manifest,chunks:encrypted.chunks},sender);try{qolBackgroundTrace("private-for-you-sync","for-you",{outcome:"ok",payloadMeasured:true,bytes:receipt.uploadBytes+receipt.transferBytes+r.transferBytes,uploadBytes:receipt.uploadBytes,downloadBytes:receipt.transferBytes+r.transferBytes,reusedShards:encrypted.reusedShards,changedPrivateRecords:encrypted.changedRecords,reusedPrivateRecords:encrypted.reusedRecords,deletedPrivateRecords:encrypted.deletedRecords,serializationMs:encrypted.serializationMs,encryptionMs:encrypted.encryptionMs});}catch{}}else if(decision==="upload"){const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),cipher=scannerB64(new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad},await scannerDerive(base,salt),new TextEncoder().encode(JSON.stringify(local)))));let payload={value:{version:1,salt:scannerB64(salt),iv:scannerB64(iv),cipher}};if(cipher.length>48000){const packed=await scannerEncrypt(scope,local,base,"forYou");payload={value:{...packed.manifest,version:2},chunks:packed.chunks};}await verify();await privateForYouTransport({scope,action:"write",expected:r.value,...payload},sender);}
      await checkpoint({lastDigest:ld,baseLedger:nextLedger,pendingLedger:null,pendingDigest:null,lastSuccessAt:now(),message:decision==="upload"?"Private snapshot uploaded.":"Private data up to date."});return {ok:true,message:decision==="upload"?"Private snapshot uploaded.":"Private data up to date."};
    }catch(e){await verify().then(()=>checkpoint({message:"Private sync failed; saved snapshots retained."})).catch(()=>{});throw e;}
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    const type = String(message?.type || "");
    if (!type.startsWith("DS_QOL_SYNC_")) return false;

    const run = async () => {
      switch (type) {
        case "DS_QOL_SYNC_SCANNER_STATUS": if(!scannerOptionsSender(_sender))throw Error("Scanner setup is available in QoL Settings.");return scannerStatus();
        case "DS_QOL_SYNC_SCANNER_CONFIGURE": if(!scannerOptionsSender(_sender))throw Error("Scanner setup is available in QoL Settings.");return queued(()=>scannerConfigure(message));
        case "DS_QOL_SYNC_SCANNER_NOW": if(!scannerOptionsSender(_sender))throw Error("Scanner setup is available in QoL Settings.");return queued(()=>autoScannerRun({explicit:true}));
        case "DS_QOL_SYNC_PRIVATE_SCANNER": return queued(() => privateScannerTransport(message, _sender));
        case "DS_QOL_SYNC_PRIVATE_FOR_YOU_AUTO": return queued(()=>privateFyAuto(message,_sender));
        case "DS_QOL_SYNC_PRIVATE_FOR_YOU": return queued(() => privateForYouTransport(message, _sender));
        case "DS_QOL_SYNC_STATUS": return status();
        case "DS_QOL_SYNC_REVIEW_BLOCKED_QUARANTINE":
        case "DS_QOL_SYNC_KEEP_QUARANTINED_BLOCKS":
          if (!scannerOptionsSender(_sender)) throw Error("Review quarantined blocks in QoL Settings.");
          return queued(() => blockedQuarantineReview(type === "DS_QOL_SYNC_KEEP_QUARANTINED_BLOCKS" ? String(message.review || "invalid") : ""));
        case "DS_QOL_SYNC_INSPECT_CLOUD": return queued(() => inspectCloudStorage());
        case "DS_QOL_SYNC_CREATE_ACCOUNT": return queued(() => createAccount(message.meta || {}));
        case "DS_QOL_SYNC_LINK_ACCOUNT": return queued(() => linkAccount(message.code, message.meta || {}, message.initialOptions || {}));
        case "DS_QOL_SYNC_CREATE_LINK_CODE": return queued(() => createLinkCode());
        case "DS_QOL_SYNC_NOW": return queued(async () => {
          if (!await cloudProviderSelected()) return {ok:true,skipped:true,reason:"github_only"};
          const result = await syncNowInternal({forceFullRecovery:!!message.forceFullRecovery,explicit:true});
          // Private scanner sync has its own explicit button and durable alarms.
          // Do not delay an ordinary receipt behind encryption or a large download.
          await schedulePendingAlarms().catch(()=>{});
          await ensureScannerAlarm({soon:true}).catch(()=>{});
          return result;
        });
        case "DS_QOL_SYNC_UPLOAD": return queued(async () => { const pushed = await flushPendingPatch({ explicit: true }); if (!pushed?.ok) return pushed; return manualUpload(); });
        case "DS_QOL_SYNC_DOWNLOAD": return queued(async () => { const { state, prefs } = await getSyncContext(); if ((canAutoUpload(prefs) || prefs.mode === "manual") && await readPendingPatch(state)) return { ok: false, error: "pending_local_settings", message: "Local settings changes are waiting to upload. Use Sync now first so they are not overwritten by a download." }; return manualDownload(); });
        case "DS_QOL_SYNC_SET_DEVICE_PREFS": return queued(() => setDevicePrefs(message.prefs || {}));
        case "DS_QOL_SYNC_LIST_DEVICES": return queued(() => listDevices());
        case "DS_QOL_SYNC_REVOKE_DEVICE": return queued(() => revokeDevice(message.deviceId));
        case "DS_QOL_SYNC_SET_PAUSED": return queued(() => setPaused(!!message.paused));
        case "DS_QOL_SYNC_DISCONNECT_LOCAL": return queued(() => disconnectLocal());
        default: return { ok: false, error: "unknown_sync_action", message: "Unknown QoL sync action." };
      }
    };

    run().then(sendResponse).catch(error => sendResponse({ ok: false, error: "sync_error", message: safeErrorMessage(error) }));
    return true;
  });

  queued(async () => { await ensureSyncAlarm(); await schedulePendingAlarms(); await ensureScannerAlarm({soon:true}); await schedulePrivateFy(); }).catch(() => {});
})();
