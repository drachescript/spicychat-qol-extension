// Bounded, local Settings timings; no private data, storage writes or polling.
function optionsPhaseSample(name, duration) {
  const samples = OPTIONS_PERFORMANCE.phases ||= {};
  const ms = Math.max(0, Number(duration) || 0);
  const prior = samples[name] || { count: 0, totalMs: 0, maxMs: 0, lastMs: 0 };
  samples[name] = { count: prior.count + 1, totalMs: prior.totalMs + ms, maxMs: Math.max(prior.maxMs, ms), lastMs: ms };
}
function optionsAfterPaint() {
  return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
}
function startOptionsLongTaskTiming() {
  if (OPTIONS_PERFORMANCE.longTaskObserverStarted) return;
  OPTIONS_PERFORMANCE.longTaskObserverStarted = true;
  try {
    if (!PerformanceObserver.supportedEntryTypes?.includes("longtask")) return;
    const observer = new PerformanceObserver(list => {
      for (const entry of list.getEntries()) optionsPhaseSample("settings:browser-long-task", entry.duration);
    });
    observer.observe({ type: "longtask", buffered: true });
    OPTIONS_PERFORMANCE.longTaskSupported = true;
    window.addEventListener("pagehide", event => { if (!event.persisted) observer.disconnect(); }, { once: true });
  } catch {}
}

function optionsDiagLevelRank(level) {
  return String(level || "normal") === "deep" ? 2 : 1;
}

async function refreshOptionsDiagnosticState(force = false) {
  if (!force && Date.now() - Number(optionsDiagnosticState.checkedAt || 0) < 5000) return optionsDiagnosticState;
  optionsDiagnosticState.checkedAt = Date.now();
  try {
    const response = await runtimeMessageWithTimeout({ type: "DS_QOL_DIAGNOSTIC_STATUS_QUERY" }, 1200);
    optionsDiagnosticState.active = !!response?.active;
    optionsDiagnosticState.traceLevel = response?.traceLevel === "deep" ? "deep" : (response?.active ? "normal" : "off");
  } catch {
    optionsDiagnosticState.active = false;
    optionsDiagnosticState.traceLevel = "off";
  }
  return optionsDiagnosticState;
}

const optionsTelemetryIdentity = (() => {
  let version = "unknown";
  try { version = chrome.runtime.getManifest().version || version; } catch {}
  const profile = window.__DSQ_BUILD_PROFILE__;
  return Object.freeze({ version, build: profile?.id || "full", revision: profile?.revision || "unknown" });
})();

function optionsDiag(feature, event, meta = {}, { level = "normal", critical = false } = {}) {
  if (!optionsDiagnosticState.active || optionsDiagLevelRank(optionsDiagnosticState.traceLevel) < optionsDiagLevelRank(level)) return false;
  try {
    chrome.runtime?.sendMessage?.({
      type: "DS_QOL_DIAGNOSTIC_BACKGROUND_EMIT",
      feature: String(feature || "options").slice(0, 80),
      event: String(event || "event").slice(0, 80),
      meta: { ...meta, qolVersion: optionsTelemetryIdentity.version, qolBuild: optionsTelemetryIdentity.build, qolRevision: optionsTelemetryIdentity.revision },
      level,
      critical: !!critical
    });
    return true;
  } catch { return false; }
}

function optionsPerfFinish(kind, started) {
  if (!started || typeof performance === "undefined") return 0;
  const elapsed = Math.max(0, performance.now() - started);
  if (kind === "read") {
    OPTIONS_PERFORMANCE.storageReads += 1;
    OPTIONS_PERFORMANCE.storageReadTotalMs += elapsed;
    OPTIONS_PERFORMANCE.storageReadMaxMs = Math.max(OPTIONS_PERFORMANCE.storageReadMaxMs, elapsed);
  } else if (kind === "write") {
    OPTIONS_PERFORMANCE.storageWrites += 1;
    OPTIONS_PERFORMANCE.storageWriteTotalMs += elapsed;
    OPTIONS_PERFORMANCE.storageWriteMaxMs = Math.max(OPTIONS_PERFORMANCE.storageWriteMaxMs, elapsed);
  }
  return elapsed;
}

function storageKeyLabel(keys) {
  if (keys == null) return "all storage";
  const list = Array.isArray(keys) ? keys : (typeof keys === "string" ? [keys] : Object.keys(keys || {}));
  if (!list.length) return "no keys";
  if (list.length <= 4) return list.join(", ");
  return `${list.slice(0, 4).join(", ")} +${list.length - 4} more`;
}

function recordSlowStorageRead(keys, elapsed, stages = {}) {
  if (elapsed < 100) return;
  const round = value => Math.round(Math.max(0, Number(value || 0)) * 10) / 10;
  // These are application-observed wall times, NOT browser-internal storage
  // execution times. A slow Chrome callback includes IPC, queueing and disk
  // work which a normal extension cannot separate. No new storage reads are
  // made to collect these timings.
  const largeMs = round(stages.largeMs);
  const localMs = round(stages.localMs);
  const record = {
    keys: storageKeyLabel(keys), ms: round(elapsed), bytes: 0, at: Date.now(),
    largeMs, localMs, otherMs: round(Math.max(0, elapsed - largeMs - localMs))
  };
  OPTIONS_PERFORMANCE.slowStorageReads.push(record);
  OPTIONS_PERFORMANCE.slowStorageReads.sort((a, b) => Number(b.ms || 0) - Number(a.ms || 0));
  OPTIONS_PERFORMANCE.slowStorageReads = OPTIONS_PERFORMANCE.slowStorageReads.slice(0, 5);
  // Additional getBytesInUse requests during heavy worker activity can add to
  // the very queue being investigated. Keep byte attribution opt-in with the
  // existing diagnostic trace, not on every ordinary slow read.
  if (!optionsDiagnosticState.active || (typeof isAndroidSupportWebView === "function" && isAndroidSupportWebView())) return;
  try {
    chrome.storage.local.getBytesInUse(keys, bytes => {
      if (!chrome.runtime?.lastError) record.bytes = Math.max(0, Number(bytes || 0));
    });
  } catch {}
}

function recordSlowStorageWrite(values, elapsed) {
  if (elapsed < 100) return;
  const record = {
    keys: storageKeyLabel(values),
    ms: Math.round(Math.max(0, elapsed) * 10) / 10,
    at: Date.now()
  };
  // Top five only; no payload copies, value serialization or extra browser
  // storage requests. This is callback elapsed time, including queue waits.
  OPTIONS_PERFORMANCE.slowStorageWrites.push(record);
  OPTIONS_PERFORMANCE.slowStorageWrites.sort((a, b) => Number(b.ms || 0) - Number(a.ms || 0));
  OPTIONS_PERFORMANCE.slowStorageWrites = OPTIONS_PERFORMANCE.slowStorageWrites.slice(0, 5);
}

function nextUiFrame() {
  return new Promise(resolve => requestAnimationFrame(() => resolve()));
}

function nextOptionsIdleSlice(timeout = 220) {
  OPTIONS_PERFORMANCE.heavyManagerIdleSlices += 1;
  const started = performance.now();
  const wait = typeof requestIdleCallback === "function"
    ? new Promise(resolve => requestIdleCallback(() => resolve(), { timeout })) : nextUiFrame();
  return wait.then(() => optionsPhaseSample("settings:intentional-idle-wait", performance.now() - started));
}

function debounceCallback(callback, delay = 140) {
  let timer = 0;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => callback(...args), delay);
  };
}

function activeOptionsTab() {
  return document.querySelector(".tab-button.active")?.dataset.tab || "general";
}

function invalidateHeavyTab(tabName) {
  if (tabName) renderedHeavyTabs.delete(tabName);
}

function invalidateDuplicateCache() {
  if (typeof recoveryPresentationCache !== "undefined") recoveryPresentationCache = null;
  botDuplicateMatchesCache = new Map();
  botDuplicateCacheScope = "";
  botDuplicateCacheReady = false;
}

function refreshStorageUsageIfVisible() {
  if (activeOptionsTab() === "data") refreshStorageUsage().catch(() => {});
}

function markSavedStoreDirty(kind) {
  if (!kind) return;
  dirtySavedStores.add(kind);
  if (["blocked", "notInterested"].includes(kind)) {
    invalidateHeavyTab("blocking");
    invalidateHeavyTab("saved");
  } else invalidateHeavyTab("saved");
}

function granularSettingStorageKey(name) {
  return `${GRANULAR_SETTING_PREFIX}${String(name || "").trim()}`;
}

function granularSettingName(storageKey) {
  const key = String(storageKey || "");
  return key.startsWith(GRANULAR_SETTING_PREFIX) ? key.slice(GRANULAR_SETTING_PREFIX.length) : "";
}

function normalizeGranularSettingsIndex(value) {
  return [...new Set((Array.isArray(value) ? value : []).map(name => String(name || "").trim()).filter(Boolean))].sort();
}

function storageRequestIncludes(keys, wanted) {
  if (keys == null) return true;
  if (typeof keys === "string") return keys === wanted;
  if (Array.isArray(keys)) return keys.includes(wanted);
  if (keys && typeof keys === "object") return Object.prototype.hasOwnProperty.call(keys, wanted);
  return false;
}

function storageRequestedKeyList(keys) {
  if (keys == null) return null;
  if (typeof keys === "string") return [keys];
  if (Array.isArray(keys)) return [...keys];
  if (keys && typeof keys === "object") return Object.keys(keys);
  return [];
}

function largeStorageKeysForRequest(keys) {
  if (keys == null) return [...LARGE_STORAGE_KEYS];
  const list = typeof keys === "string" ? [keys] : (Array.isArray(keys) ? keys : Object.keys(keys || {}));
  return [...new Set(list.filter(key => LARGE_STORAGE_KEYS.has(String(key || ""))))];
}

function localStorageKeysForRequest(keys) {
  if (keys == null) return null;
  if (typeof keys === "string") return LARGE_STORAGE_KEYS.has(keys) ? [] : [keys];
  if (Array.isArray(keys)) return keys.filter(key => !LARGE_STORAGE_KEYS.has(String(key || "")));
  if (keys && typeof keys === "object") {
    return Object.fromEntries(Object.entries(keys).filter(([key]) => !LARGE_STORAGE_KEYS.has(String(key || ""))));
  }
  return keys;
}

let androidLocalReadBatch = null;
function chromeLocalGet(keys) {
  if (!nativeAndroidOptionsStorage() || !Array.isArray(keys) || !keys.length || keys.some(key => typeof key !== "string")) return chromeLocalGetDirect(keys);
  return new Promise((resolve, reject) => {
    if (!androidLocalReadBatch) {
      const batch = androidLocalReadBatch = [];
      queueMicrotask(async () => {
        androidLocalReadBatch = null;
        try {
          const union = [...new Set(batch.flatMap(row => row.keys))];
          const data = await chromeLocalGetDirect(union);
          for (const row of batch) {
            const selected = Object.fromEntries(row.keys.filter(key => Object.prototype.hasOwnProperty.call(data, key)).map(key => [key, data[key]]));
            row.resolve(batch.length === 1 ? selected : structuredClone(selected));
          }
          if (batch.length > 1) optionsPhaseSample("storage:android-coalesced-read", 0);
        } catch (error) { for (const row of batch) row.reject(error); }
      });
    }
    androidLocalReadBatch.push({ keys: [...keys], resolve, reject });
  });
}
function chromeLocalGetDirect(keys) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const done = (data, error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error || !data || typeof data !== 'object' || Array.isArray(data) || data.ok === false) reject(error instanceof Error ? error : new Error(String(error || 'Storage read unavailable')));
      else resolve(data);
    };
    const timer = setTimeout(() => done(null, new Error('Storage read timed out')), 15000);
    try {
      // Native Android bridges vary: Chrome callbacks, WebExtension promises,
      // or both may be available. Whichever settles first owns the reply.
      const pending = chrome.storage.local.get(keys, result => {
        const error = chrome.runtime?.lastError?.message;
        done(result, error ? new Error(error) : null);
      });
      if (pending && typeof pending.then === "function") {
        pending.then(result => done(result), error => done(null, error));
      }
    } catch (error) { done(null, error); }
  });
}

const inFlightLargeStorageReads = new Map();

async function readLargeStorageKeyPaged(key) {
  const diagStarted = optionsDiagnosticState.active && typeof performance !== "undefined" ? performance.now() : 0;
  const pageStarted = performance.now();
  const meta = {};
  let afterId = "";
  let pageCount = 0;
  const timing = { responseWallMs: 0, idbReadWallMs: 0, decodeWallMs: 0, resultBuildMs: 0, preparationWallMs: 0, settingsAssemblyMs: 0, instrumentedPages: 0 };

  while (pageCount < 1000) {
    pageCount += 1;
    const requestStarted = performance.now();
    const response = await runtimeMessageWithTimeout({
      type: "DS_LARGE_STORAGE_GET_PAGE",
      key,
      afterId,
      // Availability rows are compact; larger pages reduce IPC round trips.
      // Keep rich archive snapshots on the conservative size to avoid hitting
      // extension-message payload limits on long saved bot definitions.
      limit: key === "botAvailability" ? 400 : 250
    }, 15000);
    if (!response?.ok || !Array.isArray(response.rows)) return null;
    timing.responseWallMs += performance.now() - requestStarted;
    if (response.timing) {
      timing.instrumentedPages++;
      for (const field of ["idbReadWallMs", "decodeWallMs", "resultBuildMs", "preparationWallMs"]) timing[field] += Math.max(0, Number(response.timing[field]) || 0);
    }
    const assemblyStarted = performance.now();
    let sliceStarted = assemblyStarted;
    for (let index = 0; index < response.rows.length; index++) {
      const row = response.rows[index];
      const id = String(row?.id || "").trim();
      if (!id || !row?.value || typeof row.value !== "object" || Array.isArray(row.value) || Object.hasOwn(meta,id)) return null;
      meta[id] = row.value;
      if (index % 64 === 63 && performance.now() - sliceStarted >= 8) {
        timing.settingsAssemblyMs += performance.now() - sliceStarted;
        const wait = performance.now();
        await (globalThis.scheduler?.yield ? globalThis.scheduler.yield() : new Promise(resolve=>setTimeout(resolve,0)));
        optionsPhaseSample("storage:page-assembly-yield-wait", performance.now()-wait);
        sliceStarted = performance.now();
      }
    }
    timing.settingsAssemblyMs += performance.now() - sliceStarted;
    if (!response.rows.length && response.done !== true) return null;
    if (response.done === true) {
      optionsPhaseSample(`storage:paging:${key}`, performance.now() - pageStarted);
      optionsPhaseSample(`storage:page-response-wall:${key}`, timing.responseWallMs);
      optionsPhaseSample(`storage:page-assembly:${key}`, timing.settingsAssemblyMs);
      if (timing.instrumentedPages === pageCount) {
        for (const field of ["idbReadWallMs", "decodeWallMs", "resultBuildMs", "preparationWallMs"]) optionsPhaseSample(`storage:worker-${field}:${key}`, timing[field]);
      }
      if (diagStarted) optionsDiag("options-storage", "read-large-paged", { key, pages: pageCount, records: Object.keys(meta).length, durationMs: Math.round((performance.now() - diagStarted) * 10) / 10, ...timing });
      return { meta };
    }
    const nextAfterId = String(response.nextAfterId || "").trim();
    if (!nextAfterId || nextAfterId === afterId) return null;
    afterId = nextAfterId;
  }

  return null;
}

async function readLargeStorageForRequest(keys) {
  const requested = largeStorageKeysForRequest(keys);
  if (!requested.length) return {};

  // Large Bot Status / recovery stores can exceed a reliable single extension
  // message once several thousand rich snapshots have accumulated. Read each
  // store in small IndexedDB pages so Settings never mistakes a message-size
  // failure for an empty archive. Older backgrounds fall back to one-key reads.
  // Two independent stores may load at once without sharing an IPC queue.
  // Coalesce identical requests, but never persist a potentially stale store
  // after a write or browser-worker restart. Other stores are not loaded here.
  async function readKey(key) {
    if (!inFlightLargeStorageReads.has(key)) {
      const read = (async () => {
        const paged = nativeAndroidOptionsStorage() ? null : await readLargeStorageKeyPaged(key);
        if (paged) return paged;
        const response = await runtimeMessageWithTimeout({ type: "DS_LARGE_STORAGE_GET", keys: [key] }, 16000);
        if (!response?.ok) return null;
        return response.data?.[key] && typeof response.data[key] === "object"
          ? response.data[key] : null;
      })();
      inFlightLargeStorageReads.set(key, read);
      read.finally(() => {
        if (inFlightLargeStorageReads.get(key) === read) inFlightLargeStorageReads.delete(key);
      }).catch(() => {});
    }
    return inFlightLargeStorageReads.get(key);
  }
  const values = [];
  // Keep concurrent large-store decoding bounded on memory-constrained WebViews.
  const width = nativeAndroidOptionsStorage() ? 1 : 2;
  for (let index = 0; index < requested.length; index += width) {
    const batch = await Promise.all(requested.slice(index, index + width).map(async key => [key, await readKey(key)]));
    if (batch.some(([, value]) => value === null)) return null;
    values.push(...batch);
  }
  return Object.fromEntries(values);
}

function nativeAndroidOptionsStorage() {
  return chrome.runtime?.id === "spicychat-qol-android" || !!(window.__spicyChatQolAndroidApp || window.__spicyChatQolAndroidWebView || window.flutter_inappwebview?.callHandler || window._dsRequestExport);
}
function largeStorageBackendLabel() { return nativeAndroidOptionsStorage() ? "Android native storage" : "IndexedDB"; }
function validStorageMeasurement(value) { return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null; }
function storageCountLabel(stats, key) { const n = validStorageMeasurement(stats?.[key]); return n === null ? "unavailable" : String(n); }
let supportStorageMeasurements = null;
async function readLargeStorageStats() {
  if (supportStorageMeasurements?.stats) return supportStorageMeasurements.stats;
  const read = runtimeMessageWithTimeout({ type: "DS_LARGE_STORAGE_STATS" }, 7000).then(response =>
    response?.ok && response.stats && typeof response.stats === "object" && !Array.isArray(response.stats) ? response.stats : null);
  if (supportStorageMeasurements) supportStorageMeasurements.stats = read;
  return read;
}

async function removeLargeStorageRecords(key, ids = [], expectedRecords = null) {
  const cleanIds = [...new Set((Array.isArray(ids) ? ids : [ids]).map(id => String(id || "").trim()).filter(Boolean))];
  if (!LARGE_STORAGE_KEYS.has(String(key || "")) || !cleanIds.length) return { ok: true, key: String(key || ""), removed: 0 };
  const response = await runtimeMessageWithTimeout({ type: "DS_LARGE_STORAGE_REMOVE_RECORDS", key: String(key), ids: cleanIds, expectedRecords }, 15000);
  return response?.ok ? response : { ok: false, key: String(key), removed: 0, error: response?.error || "Large-storage record removal failed." };
}

async function storageGetChecked(keys) {
  const clock = () => typeof performance !== "undefined" ? performance.now() : 0;
  const started = clock();
  const stages = { largeMs: 0, localMs: 0 };
  const finish = value => {
    const elapsed = optionsPerfFinish("read", started);
    optionsPhaseSample("storage:callback-wait", stages.localMs);
    if (stages.largeMs) optionsPhaseSample("storage:large-store-wall", stages.largeMs);
    recordSlowStorageRead(keys, elapsed, stages);
    if (optionsDiagnosticState.active) {
      const requestedKeys = keys == null ? ["*"] : (typeof keys === "string" ? [keys] : (Array.isArray(keys) ? keys.map(String) : Object.keys(keys || {})));
      optionsDiag("options-storage", "read", {
        keys: requestedKeys.slice(0, 24), keyCount: requestedKeys.length,
        durationMs: Math.round(Number(elapsed || 0) * 10) / 10,
        largeStoreWallMs: Math.round(stages.largeMs * 10) / 10,
        chromeCallbackWallMs: Math.round(stages.localMs * 10) / 10,
        largeKeyCount: largeStorageKeysForRequest(keys).length
      }, { critical: Number(elapsed || 0) >= 200 });
    }
    return value;
  };

  try {
    const wantsLarge = largeStorageKeysForRequest(keys).length > 0;
    const largeStarted = wantsLarge ? clock() : 0;
    const largeData = wantsLarge ? await readLargeStorageForRequest(keys) : {};
    if (wantsLarge) stages.largeMs += Math.max(0, clock() - largeStarted);
    const largeSupported = largeData !== null;
    if (!largeSupported) throw new Error("Large storage unavailable; legacy fallback suppressed to avoid data loss.");
    const wantsSettings = storageRequestIncludes(keys, "settings");
    const localRequest = largeSupported ? localStorageKeysForRequest(keys) : keys;
    const requested = localRequest == null
      ? null
      : (Array.isArray(localRequest) ? localRequest : storageRequestedKeyList(localRequest));
    // Android's Flutter storage bridge can take over a second per round-trip.
    // Reuse the previous granular index to fetch likely settings keys in the
    // FIRST request. The authoritative index is still read every time, and
    // newly added keys are fetched separately if the index has changed.
    const prefetchedGranularKeys = wantsSettings && requested !== null
      ? [...new Set([...granularSettingsIndexCache, ...(!nativeAndroidOptionsStorage() && !granularSettingsIndexCache.size ? Object.keys(DEFAULT_SETTINGS) : [])])].map(granularSettingStorageKey)
      : [];
    const firstKeys = requested === null
      ? null
      : [...new Set([...(requested || []), ...(wantsSettings ? [GRANULAR_SETTINGS_INDEX_KEY, GRANULAR_SETTINGS_MIGRATION_KEY] : []), ...prefetchedGranularKeys])];

    const localStarted = clock();
    const data = await chromeLocalGet(firstKeys);
    stages.localMs += Math.max(0, clock() - localStarted);
    const shouldSynthesize = wantsSettings || requested === null;
    if (shouldSynthesize) {
      if (Object.hasOwn(data, "settings") && (!data.settings || typeof data.settings !== "object" || Array.isArray(data.settings))) throw Error("Invalid saved settings");
      let index = normalizeGranularSettingsIndex(data[GRANULAR_SETTINGS_INDEX_KEY]);
      if(!nativeAndroidOptionsStorage()&&((data[GRANULAR_SETTINGS_MIGRATION_KEY]===true||Object.hasOwn(data,GRANULAR_SETTINGS_INDEX_KEY))&&!Array.isArray(data[GRANULAR_SETTINGS_INDEX_KEY]))){
        const all=await chromeLocalGetDirect(null);if(!all||typeof all!=='object'||Array.isArray(all))throw Error('Saved settings unavailable');
        index=normalizeGranularSettingsIndex(Object.keys(all).map(granularSettingName).filter(Boolean));
        for(const name of index)data[granularSettingStorageKey(name)]=all[granularSettingStorageKey(name)];
      }
      if(!nativeAndroidOptionsStorage())index=normalizeGranularSettingsIndex([...index,...Object.keys(data).map(granularSettingName).filter(Boolean)]);
      granularSettingsIndexCache = new Set(index);
      granularSettingsMigrationSeen = data[GRANULAR_SETTINGS_MIGRATION_KEY] === true;
      const granularKeys = index.map(granularSettingStorageKey);
      const prefetched = requested === null ? null : new Set(firstKeys);
      const missingGranularKeys = prefetched === null ? [] : granularKeys.filter(key => !prefetched.has(key));
      let granular = data;
      if (missingGranularKeys.length) {
        const missingStarted = clock();
        const extra = await chromeLocalGet(missingGranularKeys);
        stages.localMs += Math.max(0, clock() - missingStarted);
        granular = { ...data, ...extra };
      }

      if (granularKeys.some(key => !Object.hasOwn(granular, key)) || (nativeAndroidOptionsStorage() && (data[GRANULAR_SETTINGS_MIGRATION_KEY] === true || Object.hasOwn(data, GRANULAR_SETTINGS_INDEX_KEY)) && !Array.isArray(data[GRANULAR_SETTINGS_INDEX_KEY]))) throw new Error('Incomplete saved settings; previous values retained');
      const hadLegacy = Object.prototype.hasOwnProperty.call(data, "settings") && data.settings && typeof data.settings === "object" && !Array.isArray(data.settings);
      const merged = hadLegacy ? { ...(data.settings || {}) } : {};
      let granularFound = false;
      for (const name of index) {
        const key = granularSettingStorageKey(name);
        if (!Object.prototype.hasOwnProperty.call(granular || {}, key)) continue;
        merged[name] = granular[key];
        granularFound = true;
      }
      if (hadLegacy || granularFound) data.settings = merged;
      else delete data.settings;

      for (const key of new Set([...granularKeys, ...prefetchedGranularKeys])) delete data[key];
      if (!storageRequestIncludes(keys, GRANULAR_SETTINGS_INDEX_KEY)) delete data[GRANULAR_SETTINGS_INDEX_KEY];
      if (!storageRequestIncludes(keys, GRANULAR_SETTINGS_MIGRATION_KEY)) delete data[GRANULAR_SETTINGS_MIGRATION_KEY];
      if (!storageRequestIncludes(keys, GRANULAR_SETTINGS_REVISION_KEY)) delete data[GRANULAR_SETTINGS_REVISION_KEY];
      if (!storageRequestIncludes(keys, GRANULAR_SETTINGS_LAST_BATCH_KEY)) delete data[GRANULAR_SETTINGS_LAST_BATCH_KEY];
    }

    if (largeSupported) Object.assign(data, largeData || {});
    return finish({ ok: true, data, error: "" });
  } catch (error) {
    return finish({ ok: false, data: {}, error: error?.message || String(error || "Browser storage read failed") });
  }
}

const pendingSettingsOnlyRead = { promise: null };
async function storageGet(keys) {
  const narrowSettingsRead = (Array.isArray(keys) && keys.length === 1 && keys[0] === "settings") || keys === "settings";
  if (!narrowSettingsRead) {
    const result = await storageGetChecked(keys);
    if (!result.ok && nativeAndroidOptionsStorage() && largeStorageKeysForRequest(keys).length) throw new Error(result.error || "Large storage unavailable");
    return result.data;
  }
  if (!pendingSettingsOnlyRead.promise) {
    const request = storageGetChecked(keys).then(result => result.data);
    pendingSettingsOnlyRead.promise = request;
    request.finally(() => {
      if (pendingSettingsOnlyRead.promise === request) pendingSettingsOnlyRead.promise = null;
    }).catch(() => {});
  }
  const result = await pendingSettingsOnlyRead.promise;
  return { ...result, ...(result?.settings && typeof result.settings === "object"
    ? { settings: { ...result.settings } } : {}) };
}

async function rawStorageSet(obj) {
  const started = typeof performance !== "undefined" ? performance.now() : 0;
  const payload = { ...obj };
  if (!nativeAndroidOptionsStorage() && Object.keys(payload).some(key => key.startsWith(GRANULAR_SETTING_PREFIX))) {
    try {
      const fresh = await chromeLocalGetDirect([GRANULAR_SETTINGS_INDEX_KEY]);
      const raw = fresh[GRANULAR_SETTINGS_INDEX_KEY];
      let names=raw;
      if(raw!==undefined&&!Array.isArray(raw)){const all=await chromeLocalGetDirect(null);if(!all||typeof all!=='object'||Array.isArray(all))return false;names=Object.keys(all).map(granularSettingName).filter(Boolean);}
      const index = new Set(normalizeGranularSettingsIndex(names));
      for (const key of Object.keys(payload)) if (key.startsWith(GRANULAR_SETTING_PREFIX)) index.add(key.slice(GRANULAR_SETTING_PREFIX.length));
      const next = [...index].sort();
      if (!Array.isArray(raw) || !storageValueMatches([...raw].sort(), next)) payload[GRANULAR_SETTINGS_INDEX_KEY] = next;
      else delete payload[GRANULAR_SETTINGS_INDEX_KEY];
    } catch { return false; }
  }
  return new Promise(resolve => {
    let settled = false;
    const finish = value => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const elapsed = optionsPerfFinish("write", started);
      recordSlowStorageWrite(payload, elapsed);
      resolve(value);
    };
    const timer = setTimeout(() => finish(false), nativeAndroidOptionsStorage() ? 15000 : 12000);
    try {
      const pending = chrome.storage.local.set(payload, result => finish(!chrome.runtime.lastError && result?.ok !== false));
      if (pending && typeof pending.then === "function") pending.then(result => finish(result?.ok !== false), () => finish(false));
    } catch { finish(false); }
  });
}

function expandSettingsStoragePayload(obj) {
  const payload = obj && typeof obj === "object" && !Array.isArray(obj) ? { ...obj } : {};
  if (Array.isArray(payload[OOC_TEMPLATES_KEY])) {
    payload.settings = {...(payload.settings || {}), oocTemplates: payload[OOC_TEMPLATES_KEY]};
  }
  const settings = payload.settings;
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) return payload;
  delete payload.settings;

  let indexChanged = false;
  for (const [name, value] of Object.entries(settings)) {
    if (!String(name || "").trim()) continue;
    payload[granularSettingStorageKey(name)] = value;
    if (!granularSettingsIndexCache.has(name)) {
      granularSettingsIndexCache.add(name);
      indexChanged = true;
    }
  }
  if (indexChanged || !granularSettingsMigrationSeen) {
    payload[GRANULAR_SETTINGS_INDEX_KEY] = [...granularSettingsIndexCache].sort();
  }
  payload[GRANULAR_SETTINGS_MIGRATION_KEY] = true;
  payload[GRANULAR_SETTINGS_REVISION_KEY] = Date.now();
  granularSettingsMigrationSeen = true;
  return payload;
}

async function storageSet(obj) {
  const expanded = expandSettingsStoragePayload(obj);
  const largeValues = {};
  for (const key of LARGE_STORAGE_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(expanded, key)) continue;
    largeValues[key] = expanded[key];
    delete expanded[key];
  }

  let largeOk = true;
  if (Object.keys(largeValues).length) {
    const response = await runtimeMessage({ type: "DS_LARGE_STORAGE_SET", values: largeValues });
    largeOk = !!response?.ok;
    if (!largeOk && !nativeAndroidOptionsStorage()) {
      // Compatibility fallback for a mismatched/older background.
      Object.assign(expanded, largeValues);
      largeOk = true;
    }
  }
  const localOk = Object.keys(expanded).length ? await rawStorageSet(expanded) : true;
  return !!(largeOk && localOk);
}

function dsqFallbackBlockProofs(data,ids,names,remove,current) {
  const ledger=data.qolSyncListLedgerV1,account=data.qolSyncStateV1?.accountId;
  const out={...(data.qolSyncBlockedRemovalProofsV1||{})};
  const members=[...ids.map(v=>String(v).toLowerCase()),...names.map(v=>"name:"+String(v).trim().toLowerCase())];
  const existing=new Set([...(current?.ids||[]).map(v=>String(v).toLowerCase()),...(current?.names||[]).map(v=>"name:"+String(v).trim().toLowerCase())]);
  const token=op=>op?.[2]?.kind==="block"&&/^[a-f0-9-]{36}$/i.test(op[2].rev||"")?op[2].rev:"legacy:"+op[0];
  const parents=new Map(members.map(id=>[id,new Set(Array.isArray(ledger?.blockSeen?.[id])?ledger.blockSeen[id]:[])]));
  for(const id of members){if(!remove&&existing.has(id))continue;delete out[id];if(!remove&&account)out[id]={account,kind:"block-intent",rev:crypto.randomUUID()};const op=ledger?.local?.blockedBots?.[id];if(op?.[1]===1)parents.get(id).add(token(op));}
  if(remove&&account)for(const [key,snapshot] of Object.entries(ledger?.cloud||{})){
    if(!key.startsWith("qolDataV1_blockedBots_")||!Array.isArray(snapshot?.entries))continue;
    for(const [id,at,enabled] of snapshot.entries)if(enabled===1&&parents.has(id))parents.get(id).add(token([at,enabled,snapshot.causal?.[id]]));
  }
  if(remove&&account)for(const [id,set] of parents){
    if(existing.has(id)&&set.size&&set.size<=512&&[...set].every(v=>typeof v==="string"&&/^(?:legacy:[0-9]+|[a-f0-9-]{36})$/i.test(v)))out[id]={account,kind:"user-unblock",parents:[...set].sort(),at:Date.now()};
  }
  return out;
}

async function mutateManagedBlockedRecords({ids=[],names=[],meta={},remove=false}={}) {
  const message={type:remove?"DS_BLOCKED_BOT_REMOVE_RECORDS":"DS_BLOCKED_BOT_ADD_RECORDS",ids,names,meta};
  let result=await runtimeMessageWithTimeout(message,20000);
  if(!result?.ok&&nativeAndroidOptionsStorage()&&navigator.locks?.request&&/unknown|unsupported|not.implemented|no.handler|receiving end does not exist/i.test(String(result?.error||"")+" "+String(result?.message||""))){
    result=await navigator.locks.request("dsq-android-block-additions",async()=>{
      const read=await storageGetChecked([BLOCKED_BOTS_KEY,"settings","qolSyncListLedgerV1","qolSyncStateV1","qolSyncBlockedRemovalProofsV1"]);
      if(!read.ok)throw Error("Blocked list unavailable");
      const raw=read.data[BLOCKED_BOTS_KEY];
      if(raw!==undefined&&(!Array.isArray(raw?.ids)||!Array.isArray(raw?.names)))throw Error("Blocked list unavailable");
      const current=normalizeBotStore(raw),i=new Set(ids),n=new Set(names),settings=read.data.settings||{};
      const next=remove?{ids:current.ids.filter(v=>!i.has(v)),names:current.names.filter(v=>!n.has(v)),meta:{...current.meta}}:{ids:uniqueClean([...current.ids,...ids]),names:uniqueClean([...current.names,...names]),meta:{...current.meta,...meta}};
      if(remove)for(const k of [...ids,...names,...names.map(v=>"name:"+v)])delete next.meta[k];
      if(!await storageSet({[BLOCKED_BOTS_KEY]:next,qolSyncBlockedRemovalProofsV1:dsqFallbackBlockProofs(read.data,ids,names,remove,raw),...(remove?{settings:{blockedBotIds:(settings.blockedBotIds||[]).filter(v=>!i.has(v)),blockedBotNames:(settings.blockedBotNames||[]).filter(v=>!n.has(v))}}:{})}))throw Error("Block change failed");
      return {ok:true,store:next};
    });
  }
  if(!result?.ok||!result.store)throw Error("Block change could not be saved; existing list retained.");
  const verified=await storageGetChecked([BLOCKED_BOTS_KEY,"settings"]);
  const raw=verified.data?.[BLOCKED_BOTS_KEY];
  if(!verified.ok||!Array.isArray(raw?.ids)||!Array.isArray(raw?.names))throw Error("Blocked list could not be verified");
  const actual=normalizeBotStore(raw), actualIds=new Set(actual.ids.map(v=>String(v).toLowerCase())),actualNames=new Set(actual.names);
  if(ids.some(id=>actualIds.has(String(id).toLowerCase())===remove)||names.some(name=>actualNames.has(name)===remove))throw Error("Block change not confirmed");
  if(remove&&(ids.some(id=>(verified.data.settings?.blockedBotIds||[]).includes(id))||names.some(name=>(verified.data.settings?.blockedBotNames||[]).includes(name))))throw Error("Legacy blocked list removal not confirmed");
  blockedState=actual;return blockedState;
}
async function storageRemove(keys) {
  const list = storageRequestedKeyList(keys) ?? [];
  const largeKeys = list.filter(key => LARGE_STORAGE_KEYS.has(String(key || "")));
  let expanded = list.filter(key => !LARGE_STORAGE_KEYS.has(String(key || "")));
  if (list.includes("settings")) {
    if (!granularSettingsIndexCache.size) {
      try {
        const current = await chromeLocalGet([GRANULAR_SETTINGS_INDEX_KEY]);
        granularSettingsIndexCache = new Set(normalizeGranularSettingsIndex(current?.[GRANULAR_SETTINGS_INDEX_KEY]));
      } catch {}
    }
    expanded = [...new Set([
      ...expanded,
      ...[...granularSettingsIndexCache].map(granularSettingStorageKey),
      GRANULAR_SETTINGS_INDEX_KEY,
      GRANULAR_SETTINGS_MIGRATION_KEY,
      GRANULAR_SETTINGS_REVISION_KEY,
      GRANULAR_SETTINGS_LAST_BATCH_KEY
    ])];
  }

  let largeOk = true;
  if (largeKeys.length) {
    const response = await runtimeMessage({ type: "DS_LARGE_STORAGE_REMOVE", keys: largeKeys });
    largeOk = !!response?.ok;
    if (!largeOk) {
      expanded.push(...largeKeys);
      largeOk = true;
    }
  }

  let localOk = true;
  if (expanded.length) {
    localOk = await new Promise(resolve => {
      try { chrome.storage.local.remove(expanded, () => resolve(!chrome.runtime.lastError)); }
      catch { resolve(false); }
    });
  }
  if (localOk && list.includes("settings")) {
    granularSettingsIndexCache.clear();
    granularSettingsMigrationSeen = false;
  }
  return !!(largeOk && localOk);
}

async function ensureGranularSettingsMigration(rawSettings) {
  if (granularSettingsMigrationSeen) return true;
  const source = rawSettings && typeof rawSettings === "object" && !Array.isArray(rawSettings) ? rawSettings : {};
  const payload = {};
  // Recheck actual values just before migrating. The legacy object is not
  // authoritative for settings another context has already migrated.
  let current;
  try { current = await chromeLocalGetDirect([GRANULAR_SETTINGS_INDEX_KEY, GRANULAR_SETTINGS_MIGRATION_KEY, ...Object.keys(source).map(granularSettingStorageKey)]); }
  catch { return false; }
  if (current[GRANULAR_SETTINGS_MIGRATION_KEY] === true) { granularSettingsMigrationSeen = true; return true; }
  if (Object.hasOwn(current, GRANULAR_SETTINGS_INDEX_KEY) && !Array.isArray(current[GRANULAR_SETTINGS_INDEX_KEY])) return false;
  for (const name of normalizeGranularSettingsIndex(current[GRANULAR_SETTINGS_INDEX_KEY])) granularSettingsIndexCache.add(name);
  for (const [name, value] of Object.entries(source)) {
    if (!Object.hasOwn(current, granularSettingStorageKey(name))) payload[granularSettingStorageKey(name)] = value;
    granularSettingsIndexCache.add(name);
  }
  payload[GRANULAR_SETTINGS_INDEX_KEY] = [...granularSettingsIndexCache].sort();
  payload[GRANULAR_SETTINGS_MIGRATION_KEY] = true;
  payload[GRANULAR_SETTINGS_REVISION_KEY] = Date.now();
  const ok = await rawStorageSet(payload);
  if (ok) granularSettingsMigrationSeen = true;
  return ok;
}

function storageValueMatches(actual, expected) {
  if (Object.is(actual, expected)) return true;
  if (Array.isArray(actual) || Array.isArray(expected)) {
    if (!Array.isArray(actual) || !Array.isArray(expected) || actual.length !== expected.length) return false;
    return actual.every((value, index) => storageValueMatches(value, expected[index]));
  }
  if (actual && expected && typeof actual === "object" && typeof expected === "object") {
    const actualKeys = Object.keys(actual).filter(key => actual[key] !== undefined).sort();
    const expectedKeys = Object.keys(expected).filter(key => expected[key] !== undefined).sort();
    if (actualKeys.length !== expectedKeys.length) return false;
    return actualKeys.every((key, index) =>
      key === expectedKeys[index] && storageValueMatches(actual[key], expected[key])
    );
  }
  return false;
}

async function storageSetVerified(obj) {
  const payload = obj && typeof obj === "object" && !Array.isArray(obj) ? obj : {};
  const keys = Object.keys(payload);
  if (!keys.length) return true;
  if (!await storageSet(payload)) return false;
  const readback = await storageGetChecked(keys);
  if (!readback.ok) return false;
  return keys.every(key =>
    Object.prototype.hasOwnProperty.call(readback.data, key) &&
    storageValueMatches(readback.data[key], payload[key])
  );
}

async function storageRemoveVerified(keys) {
  const list = [...new Set((Array.isArray(keys) ? keys : [keys]).map(key => String(key || "").trim()).filter(Boolean))];
  if (!list.length) return true;
  if (!await storageRemove(list)) return false;
  const readback = await storageGetChecked(list);
  if (!readback.ok) return false;
  return list.every(key => !Object.prototype.hasOwnProperty.call(readback.data, key));
}

function runtimeMessage(message) {
  return new Promise(resolve => {
    let settled = false;
    const done = value => { if (settled) return; settled = true; resolve(value ?? null); };
    const errorReply = messageText => (/^(?:DS_QOL_SYNC_|DS_BLOCKED_BOT_(?:ADD|REMOVE)_RECORDS$)/.test(String(message?.type || "")))
      ? { ok: false, error: "background_unavailable", message: String(messageText || "") } : null;
    try {
      const pending = chrome.runtime.sendMessage(message, response => {
        const error = chrome.runtime?.lastError?.message;
        done(error ? errorReply(error) : response);
      });
      // Android's shim and Firefox may resolve a Promise instead of invoking
      // the Chrome-style callback. Never double-complete mixed transports.
      // Firefox may expose a cross-compartment return value even when the
      // callback was accepted. A denied property read is not a failed request.
      try {
        if (pending && typeof pending.then === "function") {
          pending.then(done, error => done(errorReply(error?.message || error)));
        }
      } catch { /* Keep waiting for the registered callback. */ }
    } catch (error) { done(errorReply(error?.message || error)); }
  });
}

// During one support export, all sections must describe the same content tab
// at the same instant. Otherwise a successful Diagnostics request can be
// followed by an unrelated Performance/Self-Check timeout.
let supportRuntimeSnapshotPromise = null;
let supportRuntimeSnapshotReaders = 0;
function supportDiagnosticRuntimeTimeoutMs() {
  // Android's WebView can be busy on the UI thread when a report is requested.
  // Only on-demand snapshots get a longer deadline; no permanent polling.
  const android = typeof isAndroidSupportWebView === "function"
    ? isAndroidSupportWebView()
    : /Android/i.test(String(navigator.userAgent || ""));
  return android ? 8500 : 7200;
}

async function withSharedSupportRuntimeSnapshot(build) {
  if (!supportStorageMeasurements) supportStorageMeasurements = {};
  supportRuntimeSnapshotReaders += 1;
  try {
    return await build();
  } finally {
    supportRuntimeSnapshotReaders -= 1;
    if (supportRuntimeSnapshotReaders === 0) { supportRuntimeSnapshotPromise = null; supportStorageMeasurements = null; }
  }
}

function runtimeMessageWithTimeout(message, timeoutMs = 15000) {
  if (message?.type === "DS_GET_DIAGNOSTIC_CONTEXT" && supportRuntimeSnapshotReaders) {
    if (!supportRuntimeSnapshotPromise) supportRuntimeSnapshotPromise = runtimeMessageWithTimeoutRaw(message, supportDiagnosticRuntimeTimeoutMs());
    return supportRuntimeSnapshotPromise;
  }
  return runtimeMessageWithTimeoutRaw(message, timeoutMs);
}
async function runSupportSources(factories) {
  if (!nativeAndroidOptionsStorage()) return Promise.all(factories.map(fn => fn()));
  const results = [];
  for (const fn of factories) results.push(await fn());
  return results;
}
function runtimeMessageWithTimeoutRaw(message, timeoutMs) {
  return new Promise(resolve => {
    let settled = false;
    const finish = value => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => finish({ __dsTimeout: true }), Math.max(500, Number(timeoutMs) || 15000));
    runtimeMessage(message).then(finish).catch(() => finish(null));
  });
}

function promiseWithSupportTimeout(promise, timeoutMs, fallbackText) {
  let timer;
  return Promise.race([
    Promise.resolve(promise),
    new Promise(resolve => { timer = setTimeout(() => resolve(String(fallbackText || `Timed out after ${Math.round(timeoutMs / 1000)} seconds.`)), Math.max(1000, Number(timeoutMs) || 15000)); })
  ]).finally(() => clearTimeout(timer));
}

function promiseWithValueTimeout(promise, timeoutMs, fallbackValue = null) {
  let timer;
  return Promise.race([
    Promise.resolve(promise).catch(() => fallbackValue),
    new Promise(resolve => { timer = setTimeout(() => resolve(fallbackValue), Math.max(250, Number(timeoutMs) || 15000)); })
  ]).finally(() => clearTimeout(timer));
}

function permissionRequest(permission) {
  return new Promise(resolve => {
    try { chrome.permissions.request(permission, result => resolve(!!result && !chrome.runtime.lastError)); }
    catch { resolve(false); }
  });
}

function ensureDeepLPermission() {
  // permissions.request must start directly from the button click. Calling it
  // immediately also succeeds without a prompt when permission is already granted.
  return permissionRequest({ origins: DEEPL_ORIGINS });
}

function storageBytesInUse(keys = null) {
  if (keys === null && supportStorageMeasurements?.bytes) return supportStorageMeasurements.bytes;
  const read = new Promise(resolve => {
    let settled = false;
    const finish = value => { if (settled) return; settled = true; clearTimeout(timer); resolve(validStorageMeasurement(value)); };
    const timer = setTimeout(() => finish(null), 7000);
    try {
      if (typeof chrome.storage.local.getBytesInUse !== "function") return finish(null);
      const pending = chrome.storage.local.getBytesInUse(keys, bytes => {
        if (chrome.runtime.lastError) finish(null); else finish(bytes);
      });
      if (pending && typeof pending.then === "function") pending.then(finish, () => finish(null));
    } catch { finish(null); }
  });
  if (keys === null && supportStorageMeasurements) supportStorageMeasurements.bytes = read;
  return read;
}

function compareVersions(a, b) {
  const left = String(a || "0").split(".").map(x => Number(x) || 0);
  const right = String(b || "0").split(".").map(x => Number(x) || 0);
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i += 1) {
    const diff = (left[i] || 0) - (right[i] || 0);
    if (diff) return diff > 0 ? 1 : -1;
  }
  return 0;
}

function displayReleaseVersion(value) {
  const raw = String(value || "").trim();
  if (!raw) return raw;

  // Chrome/Firefox update ordering must stay above the old 0.1.9.641 store
  // build, so technical manifests continue at 0.1.9.700+. Keep the UI on
  // the human release sequence: 0.1.9.700 -> 0.1.9.70, .701 -> .71, etc.
  const parts = raw.split(".");
  if (parts.length === 4 && parts[0] === "0" && parts[1] === "1" && parts[2] === "9") {
    const technical = Number(parts[3]);
    if (Number.isInteger(technical) && technical >= 700) {
      return `0.1.9.${technical - 630}`;
    }
  }

  return raw;
}

function showSettingsToast(message, undoAction = null) {
  const toast = $("settingsToast");
  const text = $("settingsToastText");
  const undo = $("settingsToastUndo");
  if (!toast || !text || !undo) return;

  clearTimeout(settingsToastTimer);
  settingsUndoAction = typeof undoAction === "function" ? undoAction : null;
  text.textContent = String(message || "Done.");
  undo.hidden = !settingsUndoAction;
  toast.hidden = false;

  settingsToastTimer = setTimeout(() => {
    toast.hidden = true;
    settingsUndoAction = null;
  }, settingsUndoAction ? 8000 : 3200);
}

function cloneJson(value) {
  try { return JSON.parse(JSON.stringify(value)); } catch { return value; }
}

function setupSettingsToast() {
  $("settingsToastUndo")?.addEventListener("click", async () => {
    const action = settingsUndoAction;
    settingsUndoAction = null;
    if (!action) return;
    try {
      await action();
      showSettingsToast("Undone.");
    } catch {
      showSettingsToast("Undo failed.");
    }
  });
}

function formatAutoAfkStatus(summary) {
  if (!summary || typeof summary !== "object") {
    return "No cleanup / memory-protection check recorded yet.";
  }

  const when = Number(summary.at)
    ? new Date(Number(summary.at)).toLocaleString()
    : "unknown time";

  if (!summary.enabled) {
    return `Last check ${when}: Auto-AFK and Low memory / PC protection were disabled.`;
  }

  const parts = [`Last check ${when}`];
  if (summary.lowMemoryEnabled) {
    parts.push(
      `PC protection ${Number(summary.loadedNormal || 0)} normal tabs awake / limit ${Number(summary.awakeLimit || 5)}`,
      `${Number(summary.discardedNormal || 0)} normal tabs unloaded`,
      `${Number(summary.workerTabs || 0)} worker tabs (${Number(summary.loadedWorkers || 0)} loaded)`,
      `${Number(summary.lruDiscarded || 0)} LRU-unloaded this check`
    );
  }
  if (summary.timerEnabled) {
    const actionWord = summary.action === "close" ? "closed" : "unloaded";
    const minutes = Number(summary.minutes || (Number(summary.hours || 12) * 60));
    const duration = minutes < 60 ? `${minutes} min` : (minutes % 60 ? `${(minutes / 60).toFixed(1)}h` : `${minutes / 60}h`);
    parts.push(
      summary.manual ? "Manual discard (idle threshold bypassed)" : `Auto-AFK ${duration}`,
      `${Number(summary.monitored || 0)} monitored`,
      `${Number(summary.protected || 0)} protected`,
      `${Number(summary.recent || 0)} still active`,
      `${Number(summary.eligible || 0)} eligible`,
      `${Number(summary.cleaned || 0)} ${actionWord}`
    );
    if (Number(summary.alreadyDiscarded || 0) > 0) parts.push(`${Number(summary.alreadyDiscarded)} already unloaded`);
    if (Number(summary.nextDueAt) > Date.now()) parts.push(`next eligible around ${new Date(Number(summary.nextDueAt)).toLocaleString()}`);
  }
  if (summary.skipReasons && typeof summary.skipReasons === "object") {
    const labels = {activeSkipped:"active",pinnedSkipped:"pinned",audibleSkipped:"audible",browserNonDiscardableSkipped:"browser-protected",conversationProtectedSkipped:"protected conversation",workProtectedSkipped:"background work",preferencesUnavailableSkipped:"preferences unavailable",tabChangedSkipped:"tab changed",activityUnconfirmedSkipped:"activity unconfirmed",unsentDraftSkipped:"draft",observedChatWorkSkipped:"chat work",creationEditorSkipped:"creator editor",other:"other"};
    const reasons = Object.entries(summary.skipReasons).filter(([key,count]) => labels[key] && count > 0).map(([key,count]) => `${count} ${labels[key]}`);
    if (reasons.length) parts.push("skipped: "+reasons.join(", "));
  }
  if (Number(summary.failed || 0) > 0) parts.push(`${Number(summary.failed)} failed`);
  if (Array.isArray(summary.errors) && summary.errors[0]) parts.push(`browser error: ${summary.errors[0]}`);

  return `${parts.join("; ")}.`;
}

function renderAutoAfkStatus(summary) {
  const el = $("autoAfkStatus");
  if (el) el.textContent = formatAutoAfkStatus(summary);
}

async function runAutoAfkCheckNow() {
  const button = $("autoAfkCheckNow");
  if (button) button.disabled = true;

  try {
    // Save the controls first so the check uses exactly what is visible here.
    await flushSettingsAutosave({ force: true });
    const response = await runtimeMessage({ type: "DS_AUTO_AFK_RUN_NOW" });

    if (response?.ok) {
      renderAutoAfkStatus(response.summary);
    } else {
      renderAutoAfkStatus({
        at: Date.now(),
        enabled: true,
        monitored: 0,
        protected: 0,
        recent: 0,
        eligible: 0,
        cleaned: 0,
        failed: 1,
        errors: [response?.error || "Could not contact the extension background worker"]
      });
    }
  } finally {
    if (button) button.disabled = false;
  }
}

function formatDuplicateTabStatus(summary) {
  if (!summary || typeof summary !== "object") return "No duplicate-tab check recorded yet.";

  const when = Number(summary.at)
    ? new Date(Number(summary.at)).toLocaleString()
    : "unknown time";

  if (!summary.enabled) return `Last check ${when}: duplicate tab guard was disabled.`;

  const parts = [
    `Last check ${when}: ${Number(summary.checked || 0)} matching SpicyChat tabs checked`,
    `${Number(summary.groups || 0)} duplicate groups`,
    `${Number(summary.duplicates || 0)} extra tabs found`,
    `${Number(summary.closed || 0)} closed`
  ];

  if (Number(summary.protected || 0) > 0) parts.push(`${Number(summary.protected)} pinned/protected`);
  if (Number(summary.focusedExisting || 0) > 0) parts.push("returned to the existing tab");
  if (Number(summary.failed || 0) > 0) parts.push(`${Number(summary.failed)} failed`);
  if (Array.isArray(summary.errors) && summary.errors[0]) parts.push(`browser error: ${summary.errors[0]}`);
  parts.push(summary.keepMode === "existing" ? "kept already-open tabs" : "kept newly opened tabs when known");

  return `${parts.join("; ")}.`;
}

function renderDuplicateTabStatus(summary) {
  const el = $("duplicateTabStatus");
  if (el) el.textContent = formatDuplicateTabStatus(summary);
}

async function runDuplicateTabCheckNow() {
  const button = $("duplicateTabCheckNow");
  if (button) button.disabled = true;

  try {
    await flushSettingsAutosave({ force: true });
    const response = await runtimeMessage({ type: "DS_DUPLICATE_TABS_RUN_NOW" });
    if (response?.ok) {
      renderDuplicateTabStatus(response.summary);
    } else {
      renderDuplicateTabStatus({
        at: Date.now(),
        enabled: true,
        checked: 0,
        groups: 0,
        duplicates: 0,
        closed: 0,
        failed: 1,
        errors: [response?.error || "Could not contact the extension background worker"]
      });
    }
  } finally {
    if (button) button.disabled = false;
  }
}

function $(id) {
  return document.getElementById(id);
}

function checked(id, fallback = false) {
  const el = $(id);
  return el ? !!el.checked : fallback;
}

function value(id, fallback = "") {
  const el = $(id);
  return el ? el.value : fallback;
}

function linesToArray(raw) {
  return String(raw || "")
    .split(/\r?\n/)
    .map(x => x.trim())
    .filter(Boolean);
}

function blockerSearchableText(value) {
  let text = String(value || "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Za-z])([0-9])/g, "$1 $2")
    .replace(/([0-9])([A-Za-z])/g, "$1 $2");
  try {
    text = normalizeTextPreviewValue(text);
  } catch {}
  return text
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function blockedWordRulesKeyFromValues(values) {
  const normalized = [...new Set((values || []).map(value => {
    let text = String(value || "").trim();
    try { text = text.normalize("NFKC"); } catch {}
    return text.toLocaleLowerCase();
  }).filter(Boolean))].sort();
  let hash = 2166136261;
  const payload = normalized.join("\u001f");
  for (let index = 0; index < payload.length; index += 1) {
    hash ^= payload.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `${normalized.length}:${(hash >>> 0).toString(16)}`;
}

async function rememberAutoBlockWordExceptions(ids) {
  const cleanIds = [...new Set((ids || []).map(id => String(id || "").trim().toLowerCase()).filter(Boolean))];
  if (!cleanIds.length) return;
  try {
    const specs = [
      [AUTO_BLOCK_WORD_EXCEPTIONS_KEY, linesToArray(value("blockedWords", ""))],
      [AUTO_BLOCK_TAG_EXCEPTIONS_KEY, linesToArray(value("blockedTags", ""))]
    ];
    const stored = await storageGet(specs.map(([key]) => key));
    const payload = {};
    for (const [key, rules] of specs) {
      const rulesKey = blockedWordRulesKeyFromValues(rules);
      if (rulesKey.startsWith("0:")) continue;
      const previous = stored?.[key];
      const entries = previous?.rulesKey === rulesKey && previous?.ids && typeof previous.ids === "object" && !Array.isArray(previous.ids)
        ? { ...previous.ids }
        : {};
      const now = Date.now();
      cleanIds.forEach(id => { entries[id] = now; });
      const trimmed = Object.fromEntries(Object.entries(entries)
        .sort((a, b) => Number(b[1] || 0) - Number(a[1] || 0))
        .slice(0, 1000));
      payload[key] = { version: 1, rulesKey, ids: trimmed };
    }
    if (Object.keys(payload).length) await storageSet(payload);
  } catch {}
}

function prepareBlockerTestRules(values) {
  return (values || []).map(rawValue => {
    const raw = String(rawValue || "").trim();
    if (!raw) return null;
    const needle = blockerSearchableText(raw);
    const tokens = needle.split(" ").filter(Boolean);
    return { raw, needle, tokens, compact: tokens.join("") };
  }).filter(rule => rule?.needle);
}

function compactBlockerWindowMatch(haystack, rule) {
  const target = String(rule?.compact || "");
  if (!target || target.length < 3) return false;
  const hayTokens = String(haystack || "").split(" ").filter(Boolean);
  const maxWindow = Math.min(hayTokens.length, Math.max(1, rule.tokens.length) + 3);
  for (let start = 0; start < hayTokens.length; start++) {
    let joined = "";
    for (let size = 1; size <= maxWindow && start + size <= hayTokens.length; size++) {
      joined += hayTokens[start + size - 1];
      if (joined === target) return true;
      if (joined.length > target.length + 2) break;
    }
  }
  return false;
}

function findBlockerTestMatch(sample, rules, allowUnordered = false) {
  const haystack = blockerSearchableText(sample);
  if (!haystack) return null;
  const padded = ` ${haystack} `;
  const haySet = new Set(haystack.split(" ").filter(Boolean));
  for (const rule of prepareBlockerTestRules(rules)) {
    if (padded.includes(` ${rule.needle} `) || compactBlockerWindowMatch(haystack, rule)) return rule;
    if (allowUnordered) {
      const meaningful = rule.tokens.filter(token => /^\p{L}{3,}$/u.test(token));
      if (meaningful.length >= 2 && rule.tokens.every(token => haySet.has(token))) return rule;
    }
  }
  return null;
}

function runBlockerRuleTest() {
  const result = $("blockerTestResult");
  if (!result) return;
  const sampleText = value("blockerTestText", "");
  const sampleCreator = value("blockerTestCreator", "").replace(/^@+/, "");
  const sampleTags = value("blockerTestTags", "");
  if (!sampleText.trim() && !sampleCreator.trim() && !sampleTags.trim()) {
    result.dataset.state = "warning";
    result.textContent = "Enter a name/description, creator, or tags sample first.";
    return;
  }

  const matches = [];
  const word = findBlockerTestMatch(sampleText, linesToArray(value("blockedWords", "")), true);
  if (word) matches.push(`blocked word: ${word.raw}`);
  const creator = findBlockerTestMatch(sampleCreator, linesToArray(value("blockedCreators", "")), false);
  if (creator) matches.push(`blocked creator: ${creator.raw}`);
  const tag = findBlockerTestMatch(sampleTags, linesToArray(value("blockedTags", "")), false);
  if (tag) matches.push(`blocked tag: ${tag.raw}`);

  if (matches.length) {
    result.dataset.state = checked("blockCards") ? "match" : "warning";
    result.textContent = checked("blockCards")
      ? `Would be blocked by ${matches.join("; ")}.`
      : `Rule match found (${matches.join("; ")}), but “Block character cards by text” is currently off.`;
    return;
  }

  const normalized = [sampleText, sampleCreator, sampleTags].filter(Boolean).map(blockerSearchableText).filter(Boolean).join(" | ");
  result.dataset.state = "clear";
  result.textContent = `No current text/creator/tag rule matched.${normalized ? ` Normalized sample: ${normalized}` : ""}`;
}

function setupBlockerTester() {
  $("testBlockerRules")?.addEventListener("click", runBlockerRuleTest);
  $("clearBlockerTest")?.addEventListener("click", () => {
    setControlValue("blockerTestText", "");
    setControlValue("blockerTestCreator", "");
    setControlValue("blockerTestTags", "");
    const result = $("blockerTestResult");
    if (result) {
      delete result.dataset.state;
      result.textContent = "Enter a sample and press Test current rules.";
    }
  });
  ["blockerTestText", "blockerTestCreator", "blockerTestTags"].forEach(id => {
    $(id)?.addEventListener("keydown", event => {
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) runBlockerRuleTest();
    });
  });
}

function arrayToLines(arr) {
  return (arr || []).join("\n");
}

function uniqueClean(values) {
  return [
    ...new Set(
      (values || [])
        .map(x => String(x).trim())
        .filter(Boolean)
    )
  ];
}

function setChecked(id, enabled) {
  const el = $(id);
  if (el) {
    el.checked = !!enabled;
    if (settingsAutosaveReady) queueSettingsAutosaveForControl(el, "change");
  }
}

function setValue(id, next) {
  const el = $(id);
  if (el) {
    el.value = next;
    if (settingsAutosaveReady) queueSettingsAutosaveForControl(el, "change");
  }
}

function setAllowedLanguages(values) {
  const allowed = new Set(Array.isArray(values) ? values : []);

  document.querySelectorAll(".allowed-language").forEach(input => {
    input.checked = allowed.has(input.value);
  });
}

function getAllowedLanguages() {
  return [...document.querySelectorAll(".allowed-language:checked")]
    .map(input => input.value)
    .filter(Boolean);
}

function escapeHtml(value) {
  return String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function makeElement(tag, { className = "", text = null, attrs = {}, dataset = {} } = {}, children = []) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== null && text !== undefined) el.textContent = String(text);
  for (const [name, value] of Object.entries(attrs || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (value === true) el.setAttribute(name, "");
    else el.setAttribute(name, String(value));
  }
  for (const [name, value] of Object.entries(dataset || {})) {
    if (value !== null && value !== undefined) el.dataset[name] = String(value);
  }
  for (const child of Array.isArray(children) ? children : [children]) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

function setEmptyState(host, text) {
  if (!host) return;
  host.replaceChildren(makeElement("div", { className: "bot-manager-empty", text }));
}

function managerImageSourceLooksAnimated(srcValue) {
  const src = String(srcValue || "").toLowerCase();
  if (/\.(?:gif|apng)(?:$|[?#])/.test(src)) return true;
  if (/(?:format|fm)=gif(?:$|[&#])/.test(src)) return true;
  // SpicyChat avatar WebPs may be animated; treating CDN avatar WebPs as
  // candidates is harmless for static files and keeps animated ones hover-only.
  return /cdn\.nd-api\.com\/avatars\/.*\.webp(?:$|[?#])/i.test(src);
}

function drawManagerImageFrame(image, canvas) {
  if (!image?.naturalWidth || !image?.naturalHeight || !canvas) return false;
  try {
    // Manager thumbnails are small; cap their freeze-frame bitmap rather
    // than retaining an additional full-resolution image for every card.
    const scale=Math.min(1,256/Math.max(image.naturalWidth,image.naturalHeight));
    const width=Math.max(1,Math.round(image.naturalWidth*scale)),height=Math.max(1,Math.round(image.naturalHeight*scale));
    if(canvas.width!==width)canvas.width=width;
    if(canvas.height!==height)canvas.height=height;
    canvas.getContext("2d")?.drawImage(image, 0, 0, width, height);
    return true;
  } catch {
    return false;
  }
}

function freezeManagerAnimatedImage(image) {
  const state = managerAnimatedImageState.get(image);
  if (!state) return;
  const alreadyFrozen=!state.hovering&&image.style.display==='none'&&!state.canvas.hidden;
  state.hovering = false;
  if(!alreadyFrozen)drawManagerImageFrame(image, state.canvas);
  image.style.display = "none";
  state.canvas.hidden = false;
}

function installManagerAnimationGuard() {
  if (managerAnimationGuardInstalled) return;
  managerAnimationGuardInstalled = true;
  const freezeAll = () => {
    releaseManagerImages(document);
  };
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") {
      freezeAll();
      if (typeof isAndroidSupportWebView==='function'&&isAndroidSupportWebView()&&typeof recoveryPresentationCache!=='undefined') recoveryPresentationCache=null;
    }
  }, true);
  window.addEventListener("blur", freezeAll, true);
}

function setupManagerHoverAnimation(image, host) {
  if (!image?.isConnected || !host?.isConnected) return;
  if (!managerImageSourceLooksAnimated(image.dataset.dsSrc || image.currentSrc || image.src)) return;
  if (managerAnimatedImageState.has(image)) return;
  if (!image.complete || !image.naturalWidth) {
    image.addEventListener("load", () => setupManagerHoverAnimation(image, host), { once: true });
    return;
  }

  const canvas = document.createElement("canvas");
  canvas.className = "bot-manager-image ds-manager-image-freeze-frame";
  canvas.setAttribute("aria-hidden", "true");
  if (!drawManagerImageFrame(image, canvas)) return;
  host.appendChild(canvas);

  const state = { host, canvas, hovering: false };
  managerAnimatedImageState.set(image, state);
  installManagerAnimationGuard();

  const enter = () => {
    state.hovering = true;
    if (document.visibilityState !== "visible" || document.hasFocus?.() === false) {
      state.hovering = false;
      return;
    }
    canvas.hidden = true;
    image.style.display = "";
  };
  const leave = () => freezeManagerAnimatedImage(image);
  state.enter = enter;
  state.leave = leave;
  host.addEventListener("mouseenter", enter);
  host.addEventListener("mouseleave", leave);
  freezeManagerAnimatedImage(image);
}

function makeDeferredManagerImage(src) {
  const value = String(src || "").trim();
  const host = makeElement("span", { className: "bot-manager-media" });
  const image = makeElement("img", {
    className: "bot-manager-image",
    attrs: { alt: "", loading: "lazy", decoding: "async", src: value || null },
    dataset: { dsSrc: value }
  });
  host.appendChild(image);
  if (value) {
    // Broken CDN URLs must not leave an empty image box. When a refreshed
    // card discovers a different URL, the rebuilt card retries naturally.
    image.addEventListener("error", () => {
      host.replaceChildren(makeElement("span", { className: "bot-manager-placeholder", text: "?" }));
    }, { once: true });
    image.addEventListener("load", () => setupManagerHoverAnimation(image, host), { once: true });
    if (image.complete && image.naturalWidth) window.setTimeout(() => setupManagerHoverAnimation(image, host), 0);
  }
  return host;
}

function releaseManagerImages(root = document) {
  // Never strip src from Settings images. Removing it made saved cards stop
  // pointing at their real CDN URL after tab/section changes. Just freeze any
  // animated manager image when its page is no longer active.
  for (const [image, state] of managerAnimatedImageState) {
    if (!image.isConnected || !state.host?.isConnected || !state.host?.contains(image)) {
      try {
        state.host?.removeEventListener("mouseenter", state.enter);
        state.host?.removeEventListener("mouseleave", state.leave);
        if(state.canvas){state.canvas.width=0;state.canvas.height=0;state.canvas.remove();}
      } catch {}
      managerAnimatedImageState.delete(image);
      continue;
    }
    if (root === document || root.contains?.(image)) freezeManagerAnimatedImage(image);
  }
}

function resumeManagerImages(root = document) {
  root?.querySelectorAll?.("img.bot-manager-image[data-ds-src]").forEach(image => {
    const src = String(image.dataset.dsSrc || "").trim();
    if (src && !image.getAttribute("src")) image.setAttribute("src", src);
    const host = image.closest?.(".bot-manager-media");
    if (host) setupManagerHoverAnimation(image, host);
  });
}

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

function removePreviewEmojiSequences(value) {
  return String(value || "")
    .replace(/([★☆✦✧✩✪✫✬✭✮✯✰♡♥])(?!\uFE0F)|(?:\p{Regional_Indicator}{2}|[0-9#*]\uFE0F?\u20E3|[\p{Extended_Pictographic}\p{Emoji_Presentation}](?:[\uFE0E\uFE0F]|\p{Emoji_Modifier})?(?:\u200D[\p{Extended_Pictographic}\p{Emoji_Presentation}](?:[\uFE0E\uFE0F]|\p{Emoji_Modifier})?)*)/gu,
        (match, ornament) => ornament || " ")
    .replace(/[\uFE0E\uFE0F\u20E3\u200D]/g, "");
}

function normalizeTextPreviewValue(value) {
  const settings = readTextNormalizationSettingsFromPage();
  let text = String(value || "");

  if (!settings.textNormalizationEnabled) return text.trim();

  if (settings.normalizeInvisibleCharacters) {
    text = text
      .replace(/[\u200B-\u200C\u200E-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, "")
      .replace(/\u200D/g, (joiner, index, source) => {
        if (settings.normalizeEmojis) return "";
        const before = Array.from(source.slice(0, index)).slice(-2).join("");
        const after = Array.from(source.slice(index + 1))[0] || "";
        return /[\p{Extended_Pictographic}\p{Emoji_Presentation}](?:\uFE0F|\p{Emoji_Modifier})?$/u.test(before) &&
          /^[\p{Extended_Pictographic}\p{Emoji_Presentation}]/u.test(after) ? joiner : "";
      })
      .replace(/[\u00AD]/g, "");
  }

  if (settings.normalizeFancyUnicode) {
    if (typeof text.normalize === "function") {
      try {
        text = text.normalize("NFKC");
      } catch {}
    }
    text = normalizeMathematicalLatinFallback(text);
    text = normalizeSmallCapLatin(text);
  }

  if (settings.normalizePunctuation) {
    text = text
      .replace(/[‘’‚‛`´]/g, "'")
      .replace(/[“”„‟]/g, '"')
      .replace(/[‐‑‒–—―]/g, "-")
      .replace(/[⁄∕]/g, "/")
      .replace(/[…]/g, "...")
      .replace(/[•·∙]/g, " ");
  }

  if (settings.normalizeDecorativeSymbols) {
    text = text
      .replace(/[★☆✦✧✩✪✫✬✭✮✯✰♡♥](?!\uFE0F)/gu, " ")
      .replace(/[꧁꧂◦°⋆]+/gu, " ")
      .replace(/[ᩚ]/gu, " ")
      .replace(/[\u{13000}-\u{1342F}]/gu, " ")
      .replace(/[\u08E3-\u0902₊₋₌⁺⁻⁼]+/gu, " ")
      .replace(/[|｜¦]+/g, " | ");
    text = stripOrphanCombiningMarks(text, { preserveEmojiSelectors: !settings.normalizeEmojis });
  }

  if (settings.normalizeEmojis) text = removePreviewEmojiSequences(text);
  return text.replace(/\s+/g, " ").trim();
}

function displayNormalizedSavedText(value) {
  return normalizeTextPreviewValue(value);
}

function splitManagerSearchTerms(value) {
  const raw = displayNormalizedSavedText(value || "").toLowerCase();
  return raw.split(",")
    .map(term => term.replace(/\s+/g, " " ).trim())
    .filter(Boolean)
    .slice(0, 20);
}

function managerHaystackMatchesTerms(haystack, terms) {
  if (!Array.isArray(terms) || !terms.length) return true;
  const text = displayNormalizedSavedText(haystack || "").toLowerCase();
  return terms.every(term => text.includes(term));
}

function readTextNormalizationSettingsFromPage() {
  return {
    textNormalizationEnabled: checked("textNormalizationEnabled"),
    normalizeFancyUnicode: checked("normalizeFancyUnicode"),
    normalizePunctuation: checked("normalizePunctuation"),
    normalizeInvisibleCharacters: checked("normalizeInvisibleCharacters"),
    normalizeDecorativeSymbols: checked("normalizeDecorativeSymbols"),
    normalizeEmojis: checked("normalizeEmojis")
  };
}

function updateTextNormalizationPreview() {
  const input = $("textNormalizationPreviewInput");
  const output = $("textNormalizationPreviewOutput");
  if (!input || !output) return;

  output.textContent = normalizeTextPreviewValue(input.value || "");
}

function setVersionText() {
  const versionEl = $("versionText");
  if (!versionEl) return;

  const manifest = chrome.runtime.getManifest();
  versionEl.textContent = `v${displayReleaseVersion(manifest.version)}`;
}

let savedRecoveryLazyOpenListeners = [];
function detachSavedRecoveryLazyActivation() {
  if (savedRecoveryLazyObserver) {
    try { savedRecoveryLazyObserver.disconnect(); } catch {}
    savedRecoveryLazyObserver = null;
  }
  for (const [card, handler] of savedRecoveryLazyOpenListeners) {
    card.removeEventListener("ds-settings-card-opened", handler);
  }
  savedRecoveryLazyOpenListeners = [];
  savedRecoveryLazySetup = false;
  savedRecoveryActivated.clear();
  savedRecoveryOverview = null;
  savedRecoveryOverviewRequest = null;
  savedRecoveryStatusAutoFailed = false;
  savedRecoveryDirty.clear();
  savedRecoveryPending.clear();
  savedRecoveryWork = Promise.resolve();
  savedLorebookLoaded = false;
  savedLorebookLoad = null;
  savedRecoveryGeneration++;
}

function resetHeavySavedDataState() {
  detachSavedRecoveryLazyActivation();
  blockingDataLoaded = false;
  savedListsDataLoaded = false;
  savedRecoveryDataLoaded = false;
  blockingDataLoadPromise = null;
  savedListsDataLoadPromise = null;
  savedRecoveryDataLoadPromise = null;
  blockedState = { ids: [], names: [], meta: {} };
  notInterestedState = { ids: [], meta: {} };
  quickDislikeHistoryState = { version: 1, bots: {} };
  quickDislikeBulkState = { version: 1, status: "idle", pendingIds: [], failedIds: [], startedAt: 0, updatedAt: 0, currentId: "", lastMode: "remaining" };
  quickLessLikeHistoryState = { version: 1, bots: {} };
  quickLessLikeBulkState = { version: 2, status: "idle", pendingIds: [], failedIds: [], failureMeta: {}, startedAt: 0, updatedAt: 0, currentId: "", lastMode: "remaining", totalBots: 0, nextQueuePosition: 0, attempted: 0, succeeded: 0, failedCount: 0, retried: 0, skipped: 0, pacing: {} };
  currentOpened = [];
  openedChatMetaState = {};
  favoriteCreatorState = { handles: [], meta: {} };
  followedCreatorState = { handles: [], meta: {} };
  creatorBotWatchState = { version: 1, creators: {}, recent: [], lastRunAt: 0, lastScanAt: 0, lastDurationMs: 0, lastCheckedCreators: 0, lastNewCount: 0, lastFailureCount: 0, lastReason: "", lastWebhookAt: 0, lastWebhookError: "" };
  creatorBotWebhookState = { enabled: false, url: "" };
  favoriteBotState = { ids: [], meta: {} };
  laterBotState = { ids: [], meta: {} };
  recentlySeenBotState = { entries: [] };
  botOrganizationState = { meta: {} };
  botAvailabilityState = { meta: {} };
  botArchiveState = { meta: {} };
  botUnavailableRecoveryState = { version: 1, meta: {} };
  setBotStatusIgnoredIds([]);
}

function validBotId(value) {
  return BOT_ID_RE.test(String(value || "").trim());
}

function setBotStatusIgnoredIds(value) {
  botStatusIgnoredIdsState = uniqueClean(Array.isArray(value) ? value : []).map(id => String(id || "").trim().toLowerCase()).filter(validBotId);
  botStatusIgnoredIdSetState = new Set(botStatusIgnoredIdsState);
  return botStatusIgnoredIdsState;
}

function botStatusIdIgnored(idValue) {
  return botStatusIgnoredIdSetState.has(String(idValue || "").trim().toLowerCase());
}

function filterMetaToValidBotIds(metaValue) {
  const source = metaValue && typeof metaValue === "object" ? metaValue : {};
  const out = {};
  for (const [id, value] of Object.entries(source)) {
    if (validBotId(id)) out[id] = value;
  }
  return out;
}

function filterBulkStateIds(stateValue, normalizeFn) {
  const state = normalizeFn(stateValue);
  state.pendingIds = state.pendingIds.filter(validBotId);
  state.failedIds = state.failedIds.filter(validBotId);
  if (state.failureMeta && typeof state.failureMeta === "object") {
    state.failureMeta = Object.fromEntries(Object.entries(state.failureMeta).filter(([id]) => validBotId(id)));
  }
  if (!validBotId(state.currentId)) state.currentId = "";
  return state;
}

async function cleanupMalformedBlockingRecords(settings = {}) {
  let changed = false;
  const cleanStore = storeValue => {
    const store = normalizeBotStore(storeValue);
    const ids = store.ids.filter(validBotId);
    const meta = filterMetaToValidBotIds(store.meta);
    if (ids.length !== store.ids.length || Object.keys(meta).length !== Object.keys(store.meta || {}).length || (store.names || []).length) changed = true;
    return { ids, names: [], meta };
  };
  blockedState = cleanStore(blockedState);
  notInterestedState = cleanStore(notInterestedState);

  const cleanHistory = (value, normalizeFn) => {
    const state = normalizeFn(value);
    const bots = filterMetaToValidBotIds(state.bots);
    // This is only a display cleanup. Never persist a stale history snapshot
    // from Settings initialization while the background may be saving ratings.
    return { ...state, bots };
  };
  quickDislikeHistoryState = cleanHistory(quickDislikeHistoryState, normalizeQuickDislikeHistory);
  quickLessLikeHistoryState = cleanHistory(quickLessLikeHistoryState, normalizeQuickLessLikeHistory);
  const dislikeBulk = filterBulkStateIds(quickDislikeBulkState, normalizeQuickDislikeBulkState);
  const lessLikeBulk = filterBulkStateIds(quickLessLikeBulkState, normalizeQuickLessLikeBulkState);
  quickDislikeBulkState = dislikeBulk;
  quickLessLikeBulkState = lessLikeBulk;

  const savedBlockedIds = uniqueClean(settings.blockedBotIds || []).filter(validBotId);
  if (savedBlockedIds.length !== uniqueClean(settings.blockedBotIds || []).length || uniqueClean(settings.blockedBotNames || []).length) changed = true;
  settings.blockedBotIds = savedBlockedIds;
  settings.blockedBotNames = [];
  if (!changed) return false;
  await storageSet({
    settings,
    [BLOCKED_BOTS_KEY]: blockedState,
    [NOT_INTERESTED_KEY]: notInterestedState
  });
  return true;
}

async function cleanupMalformedSavedBotRecords({ includeAvailability = true, availabilityAlreadyNormalized = false } = {}) {
  let changed = false;
  const cleanBotStore = storeValue => {
    const store = normalizeBotStore(storeValue);
    const ids = store.ids.filter(validBotId);
    const meta = filterMetaToValidBotIds(store.meta);
    if (ids.length !== store.ids.length || Object.keys(meta).length !== Object.keys(store.meta || {}).length || (store.names || []).length) changed = true;
    return { ids, names: [], meta };
  };

  const openedBefore = uniqueClean(currentOpened);
  currentOpened = openedBefore.filter(validBotId);
  if (currentOpened.length !== openedBefore.length) changed = true;
  const oldOpenedMetaCount = Object.keys(openedChatMetaState || {}).length;
  openedChatMetaState = filterMetaToValidBotIds(openedChatMetaState);
  if (oldOpenedMetaCount !== Object.keys(openedChatMetaState).length) changed = true;
  favoriteBotState = cleanBotStore(favoriteBotState);
  laterBotState = cleanBotStore(laterBotState);

  const recentBefore = normalizeRecentlySeenStore(recentlySeenBotState).entries;
  const recent = recentBefore.filter(item => validBotId(item.id));
  if (recent.length !== recentBefore.length) changed = true;
  recentlySeenBotState = { entries: recent };

  const org = normalizeBotOrganization(botOrganizationState);
  const orgMeta = filterMetaToValidBotIds(org.meta);
  if (Object.keys(orgMeta).length !== Object.keys(org.meta || {}).length) changed = true;
  botOrganizationState = { ...org, meta: orgMeta };

  if (includeAvailability) {
    const availability = availabilityAlreadyNormalized ? botAvailabilityState : normalizeBotAvailability(botAvailabilityState);
    const availabilityMeta = filterMetaToValidBotIds(availability.meta);
    if (Object.keys(availabilityMeta).length !== Object.keys(availability.meta || {}).length) changed = true;
    botAvailabilityState = { meta: availabilityMeta };
  }

  const watch = normalizeCreatorBotWatchState(creatorBotWatchState);
  const recentWatch = watch.recent.filter(item => validBotId(item.id));
  if (recentWatch.length !== watch.recent.length) changed = true;
  for (const creator of Object.values(watch.creators || {})) {
    const ids = uniqueClean(creator.seenIds || []).filter(validBotId);
    if (ids.length !== uniqueClean(creator.seenIds || []).length) changed = true;
    creator.seenIds = ids;
  }
  creatorBotWatchState = { ...watch, recent: recentWatch };

  // Intentionally never remove BOT_ARCHIVE_KEY entries here: recovery copies
  // are allowed to outlive the live bot and may be the only remaining copy.
  if (!changed) return false;
  await storageSet({
    [OPENED_KEY]: currentOpened,
    [OPENED_META_KEY]: openedChatMetaState,
    [FAVORITE_BOTS_KEY]: favoriteBotState,
    [LATER_BOTS_KEY]: laterBotState,
    [RECENTLY_SEEN_BOTS_KEY]: recentlySeenBotState,
    [BOT_ORGANIZER_KEY]: botOrganizationState,
    ...(includeAvailability ? { [BOT_AVAILABILITY_KEY]: botAvailabilityState } : {}),
    [CREATOR_BOT_WATCH_KEY]: creatorBotWatchState
  });
  return true;
}

async function ensureBlockingDataLoaded() {
  if (blockingDataLoaded) return true;
  if (blockingDataLoadPromise) return blockingDataLoadPromise;

  blockingDataLoadPromise = (async () => {
    const result = await storageGet(["settings", ...BLOCKING_DATA_KEYS]);
    const settings = { ...DEFAULT_SETTINGS, ...(result.settings || {}) };
    blockedState = normalizeBotStore(result[BLOCKED_BOTS_KEY]);
    renderAutoBlockMatchCounters();
    blockedState.ids = uniqueClean([...(settings.blockedBotIds || []), ...blockedState.ids]);
    blockedState.names = uniqueClean([...(settings.blockedBotNames || []), ...blockedState.names]);
    notInterestedState = normalizeBotStore(result[NOT_INTERESTED_KEY]);
    quickDislikeHistoryState = normalizeQuickDislikeHistory(result[QUICK_DISLIKE_HISTORY_KEY]);
    quickDislikeBulkState = normalizeQuickDislikeBulkState(result[QUICK_DISLIKE_BULK_STATE_KEY]);
    quickLessLikeHistoryState = mergeQuickLessLikeHistories(result[QUICK_LESS_LIKE_HISTORY_KEY], result["quickLessLikeHistoryPendingV1"]);
    quickLessLikeBulkState = normalizeQuickLessLikeBulkState(result[QUICK_LESS_LIKE_BULK_STATE_KEY]);
    await cleanupMalformedBlockingRecords(settings);
    blockingDataLoaded = true;
    return true;
  })().finally(() => {
    blockingDataLoadPromise = null;
  });
  return blockingDataLoadPromise;
}

function largeSavedStoreRecordCount(key, value) {
  if (key === BOT_ARCHIVE_KEY) return Object.keys(normalizeBotArchive(value).meta).length;
  if (key === BOT_AVAILABILITY_KEY) return Object.keys(normalizeBotAvailability(value).meta).length;
  if (key === LOREBOOK_STATUS_KEY) return Object.keys(normalizeLorebookStatusStore(value).meta).length;
  return 0;
}

async function retryMissingLargeSavedStores(resultValue, requestedKeys = [BOT_ARCHIVE_KEY, BOT_AVAILABILITY_KEY]) {
  const result = resultValue && typeof resultValue === "object" ? { ...resultValue } : {};
  const requested = [...new Set((requestedKeys || []).filter(key => LARGE_STORAGE_KEYS.has(key)))];
  if (!requested.length) return result;

  // Fast existence check only. Counting a nonempty store by normalizing
  // every rich snapshot was more expensive than a recovery render itself.
  const missing = requested.filter(key => {
    const data = result[key]?.meta || result[key];
    return !data || !Object.keys(data).length;
  });
  if (!missing.length) return result;
  let stats = {};
  try { stats = await readLargeStorageStats(); } catch {}
  const retryKeys = missing.filter(key => Number(stats?.[key] || 0) > 0);
  if (!retryKeys.length) return result;

  // A just-reloaded extension can briefly answer the first large-store request
  // before IndexedDB is ready. Retry the exact missing stores once instead of
  // locking recovery UI or a backup export into an empty result for the session.
  await new Promise(resolve => setTimeout(resolve, 80));
  try {
    const recovered = await readLargeStorageForRequest(retryKeys);
    if (recovered && typeof recovered === "object") Object.assign(result, recovered);
  } catch {}
  for (const key of retryKeys) {
    if (!Object.keys(result[key]?.meta || result[key] || {}).length) throw new Error(`Saved ${key} records are temporarily unavailable; retry loading.`);
  }
  return result;
}

async function ensureSavedListsDataLoaded() {
  if (savedListsDataLoaded) return true;
  if (savedListsDataLoadPromise) return savedListsDataLoadPromise;

  savedListsDataLoadPromise = (async () => {
    const started = performance.now();
    const result = await storageGet(SAVED_LIST_DATA_KEYS);
    // This list contains no large IndexedDB recovery keys. Checking archive
    // counts here did an unrelated storage round trip on every lazy load.
    currentOpened = Array.isArray(result[OPENED_KEY]) ? result[OPENED_KEY] : [];
    openedChatMetaState = normalizeMetaStore(result[OPENED_META_KEY]);
    favoriteCreatorState = normalizeCreatorStore(result[FAVORITE_CREATORS_KEY]);
    followedCreatorState = normalizeCreatorStore(result[FOLLOWED_CREATORS_KEY]);
    creatorBotWatchState = normalizeCreatorBotWatchState(result[CREATOR_BOT_WATCH_KEY]);
    favoriteBotState = normalizeBotStore(result[FAVORITE_BOTS_KEY]);
    laterBotState = normalizeBotStore(result[LATER_BOTS_KEY]);
    recentlySeenBotState = normalizeRecentlySeenStore(result[RECENTLY_SEEN_BOTS_KEY]);
    botOrganizationState = normalizeBotOrganization(result[BOT_ORGANIZER_KEY]);
    setBotStatusIgnoredIds(result[BOT_STATUS_IGNORED_KEY]);
    await ensureBlockingDataLoaded();
    await cleanupMalformedSavedBotRecords({ includeAvailability: false });
    const blockedPriorityCleanup = enforceBlockedPriorityOverOpenedState({ markDirty: false });
    if (blockedPriorityCleanup.removed) {
      await storageSet({
        [OPENED_KEY]: blockedPriorityCleanup.ids,
        [OPENED_META_KEY]: blockedPriorityCleanup.meta
      });
    }
    if ($("openedCount")) $("openedCount").textContent = `${currentOpened.length} stored`;
    savedListsDataLoaded = true;
    optionsPhaseSample("saved:lists-loaded-wall", performance.now() - started);
    invalidateDuplicateCache();
    return true;
  })().finally(() => {
    savedListsDataLoadPromise = null;
  });
  return savedListsDataLoadPromise;
}

// Normalize in bounded slices only when recovery data is requested. The
// authoritative record contents and normalizers are unchanged.
async function normalizeRecoveryInSlices(value, normalize, label) {
  const raw = value?.meta && typeof value.meta === "object" ? value.meta : value || {};
  const entries = Object.entries(raw);
  const meta = {};
  let start = performance.now();
  for (let i = 0; i < entries.length; i += 64) {
    Object.assign(meta, normalize({ meta: Object.fromEntries(entries.slice(i, i + 64)) }).meta);
    if (i + 64 < entries.length && performance.now() - start >= 12) {
      optionsPhaseSample(`${label}:cpu-slice`, performance.now() - start);
      const wait = performance.now();
      await (globalThis.scheduler?.yield ? globalThis.scheduler.yield() : new Promise(resolve => setTimeout(resolve, 0)));
      optionsPhaseSample("settings:normalization-yield-wait", performance.now() - wait);
      start = performance.now();
    }
  }
  optionsPhaseSample(`${label}:cpu-slice`, performance.now() - start);
  return { meta };
}
async function ensureSavedRecoveryDataLoaded() {
  if (savedRecoveryDataLoaded) return true;
  if (savedRecoveryDataLoadPromise) return savedRecoveryDataLoadPromise;
  const generation = savedRecoveryGeneration;
  const request = (async () => {
    const started = performance.now();
    await ensureSavedListsDataLoaded();
    const readRevision = savedRecoveryReadRevision;
    const read = await storageGetChecked(SAVED_RECOVERY_DATA_KEYS);
    if (!read.ok) throw new Error(read.error || "Recovery storage read failed");
    let result = await retryMissingLargeSavedStores(read.data, [BOT_ARCHIVE_KEY, BOT_AVAILABILITY_KEY]);
    const availability = await normalizeRecoveryInSlices(result[BOT_AVAILABILITY_KEY], normalizeBotAvailability, "recovery:availability-normalize");
    const archive = await normalizeRecoveryInSlices(result[BOT_ARCHIVE_KEY], normalizeBotArchive, "recovery:archive-normalize");
    const recovery = normalizeBotUnavailableRecovery(result[BOT_UNAVAILABLE_RECOVERY_KEY]);
    if (generation !== savedRecoveryGeneration || readRevision !== savedRecoveryReadRevision) throw new Error("Recovery data changed while loading; retry to read the latest records");
    botAvailabilityState = availability;
    botArchiveState = archive;
    botUnavailableRecoveryState = recovery;
    // Saved lists have already passed cleanup. Retain the existing valid-ID
    // filter for the status presentation without another whole-list cleanup or write.
    botAvailabilityState = { meta: filterMetaToValidBotIds(availability.meta) };
    if (generation !== savedRecoveryGeneration) throw new Error("Recovery load cancelled");
    savedRecoveryDataLoaded = true;
    const overview = $("dsSavedRecoveryOverview");
    if (overview) overview.textContent = "Recovery records loaded. Search, scan and recovery controls are available.";
    const loadButton = $("dsLoadSavedRecovery");
    if (loadButton) loadButton.hidden = true;
    invalidateDuplicateCache();
    optionsPhaseSample("saved:recovery-loaded-wall", performance.now() - started);
    return true;
  })();
  savedRecoveryDataLoadPromise = request;
  try { return await request; }
  finally { if (savedRecoveryDataLoadPromise === request) savedRecoveryDataLoadPromise = null; }
}

async function ensureHeavySavedDataLoaded(tabName = "all") {
  if (tabName === "blocking") return ensureBlockingDataLoaded();
  // Saved Bots Hub includes Blocked and Not Interested status, so the Saved
  // tab needs both stores even though the dedicated blocking managers remain
  // lazily rendered only on Discovery & Filters.
  if (tabName === "saved") {
    await Promise.all([ensureBlockingDataLoaded(), ensureSavedListsDataLoaded()]);
    return true;
  }
  await Promise.all([ensureBlockingDataLoaded(), ensureSavedListsDataLoaded(), ensureSavedRecoveryDataLoaded()]);
  return true;
}

let savedRecoveryOverview = null;
let savedRecoveryOverviewRequest = null;
let savedRecoveryStatusAutoFailed = false;
const savedRecoveryActivated = new Set();
const savedRecoveryDirty = new Set();
const savedRecoveryPending = new Map();
let savedRecoveryGeneration = 0;
let savedRecoveryReadRevision = 0;
let savedRecoveryWork = Promise.resolve();
const savedRecoveryHostIds = { status: "botAvailabilityManager", copies: "savedBotInfoManager", deleted: "deletedSavedBotManager" };
function savedRecoverySectionOpen() {
  const section = $("botAvailabilityCard");
  return ["saved", "content-status"].includes(activeOptionsTab()) && !!section && !section.classList.contains("ds-settings-card-collapsed");
}
function savedRecoveryManagerCanRender(kind) {
  if (!savedRecoveryDataLoaded || !savedRecoveryActivated.has(kind) || !savedRecoverySectionOpen() || (kind !== "status" && !savedRecoveryHostVisible(kind))) {
    if (savedRecoveryActivated.has(kind)) savedRecoveryDirty.add(kind);
    return false;
  }
  savedRecoveryDirty.delete(kind);
  return true;
}
function savedRecoveryHostVisible(kind) {
  const element = kind === "status" ? $("botAvailabilityScope")
    : kind === "archive-transfer" ? ($("botStatusArchiveContributionSettings") || $("botStatusArchiveUploadSettings")) : $(savedRecoveryHostIds[kind])?.closest("fieldset");
  if (!element || !savedRecoverySectionOpen()) return false;
  const isNear = el => {
    const rect = el?.getBoundingClientRect();
    return !!rect && rect.height > 0 && rect.top < window.innerHeight + 160 && rect.bottom > -160;
  };
  return isNear(element) || (kind === "status" && (isNear($("botAvailabilityResultsCard")) || isNear($("scanBotAvailability")))) || (kind === "archive-transfer" && isNear($("botStatusArchiveUploadSettings")));
}
// Count-only overview. Never put projected/partial records into the mutable
// recovery stores: scans, exports and Archive submission still load full data.
function loadSavedRecoveryOverview() {
  if (savedRecoveryDataLoaded || savedRecoveryOverview || savedRecoveryOverviewRequest) return;
  const generation = savedRecoveryGeneration;
  const started = performance.now();
  const overview = $("dsSavedRecoveryOverview");
  if (overview) overview.textContent = "Reading saved record counts…";
  const request = runtimeMessageWithTimeout({ type: "DS_LARGE_STORAGE_STATS", keys: [BOT_ARCHIVE_KEY, BOT_AVAILABILITY_KEY] }, 15000).then(result => {
    if (generation !== savedRecoveryGeneration || savedRecoveryDataLoaded || savedRecoveryDataLoadPromise) return;
    if (!result?.ok || !Number.isFinite(result.stats?.[BOT_ARCHIVE_KEY]) || !Number.isFinite(result.stats?.[BOT_AVAILABILITY_KEY])) throw new Error("Counts unavailable");
    savedRecoveryOverview = result.stats;
    if (overview) overview.textContent = `${result.stats[BOT_ARCHIVE_KEY].toLocaleString()} stored copies · ${result.stats[BOT_AVAILABILITY_KEY].toLocaleString()} stored status records (count snapshot, before filters). Scan counts load when you reach the scan controls.`;
    optionsPhaseSample("saved:recovery-counts-wall", performance.now() - started);
    optionsDiag("options-saved-manager", "recovery-counts", { durationMs: performance.now() - started, archiveCount: result.stats[BOT_ARCHIVE_KEY], availabilityCount: result.stats[BOT_AVAILABILITY_KEY] });
  }).catch(() => {
    if (generation === savedRecoveryGeneration && !savedRecoveryDataLoaded) {
      savedRecoveryOverview = {}; // failed count is not zero; do not repeat on scroll
      if (overview) overview.textContent = "Record counts unavailable. Load records to read the full saved data; nothing was removed.";
    }
  }).finally(() => { if (savedRecoveryOverviewRequest === request) savedRecoveryOverviewRequest = null; });
  savedRecoveryOverviewRequest = request;
}
function renderSavedRecoveryPlaceholders() {
  const overviewButton = $("dsLoadSavedRecovery");
  if (overviewButton && !overviewButton.dataset.dsBound) {
    overviewButton.dataset.dsBound = "1";
    overviewButton.addEventListener("click", () => loadAndRenderSavedRecoveryManagers("manual", "status"));
  }
  const scanRetry = $("dsBotStatusPrepareRetry");
  if (scanRetry && !scanRetry.dataset.dsBound) {
    scanRetry.dataset.dsBound = "1";
    scanRetry.addEventListener("click", () => loadAndRenderSavedRecoveryManagers("retry", "status"));
  }
  if (!savedRecoveryDataLoaded) {
    if (overviewButton) overviewButton.hidden = false;
    const overview = $("dsSavedRecoveryOverview");
    if (overview && !savedRecoveryOverview) overview.textContent = "Full saved profiles and history load only when requested.";
    const queue = $("botStatusPendingQueueSummary");
    if (queue) queue.textContent = "Pending and held checks will load when you reach the scan controls.";
    const feedback = $("botStatusLastRunSummary");
    if (feedback) feedback.textContent = "Last-run details will load with the scan controls.";
  }

  for (const [kind, id] of Object.entries(savedRecoveryHostIds)) {
    if (savedRecoveryActivated.has(kind)) continue;
    const host = $(id);
    if (!host) continue;
    setEmptyState(host, "Load this manager to review saved records. No data is removed.");
    const summary = $({ status: "botAvailabilitySummary", copies: "savedBotInfoSummary", deleted: "deletedSavedBotSummary" }[kind]);
    if (summary) summary.textContent = "Not loaded yet";
    const load = makeElement("button", { text: "Load records", attrs: { type: "button" } });
    load.addEventListener("click", () => loadAndRenderSavedRecoveryManagers("manual", kind).catch(() => {}));
    host.appendChild(load);
  }
}
function loadAndRenderSavedRecoveryManagers(source = "opened", kind = "status") {
  if (!savedRecoverySectionOpen()) return Promise.resolve(false);
  const explicit = source === "manual" || source === "retry";
  const statusDemand = kind === "status" && source === "scan-controls-visible";
  const transferOnly = kind === "archive-transfer";
  if (!savedRecoveryDataLoaded && !explicit && !statusDemand && !transferOnly) { loadSavedRecoveryOverview(); return Promise.resolve(false); }
  if (kind === "status" && !explicit && savedRecoveryStatusAutoFailed) return Promise.resolve(false);
  if (savedRecoveryPending.has(kind)) return savedRecoveryPending.get(kind);
  if (savedRecoveryActivated.has(kind) && !savedRecoveryDirty.has(kind)) return Promise.resolve(true);
  const generation = savedRecoveryGeneration;
  const request = savedRecoveryWork.catch(() => {}).then(async () => {
    if (generation !== savedRecoveryGeneration || !savedRecoverySectionOpen()) return false;
    // Let the tab/section paint before large storage/normalization work.
    await nextOptionsIdleSlice();
    if (generation !== savedRecoveryGeneration || !savedRecoverySectionOpen()) return false;
    // The lightweight overview alone must not hydrate the full stores.
    // Reaching the scan controls or requesting records explicitly does.
    if (!savedRecoveryDataLoaded && !explicit && !statusDemand && !transferOnly) {
      loadSavedRecoveryOverview();
      return false;
    }
    if(transferOnly){const started=performance.now();await refreshArchiveTransferUi();if(generation!==savedRecoveryGeneration||!savedRecoverySectionOpen())return false;savedRecoveryActivated.add(kind);savedRecoveryDirty.delete(kind);optionsPhaseSample("saved:archive-transfer:activation-wall",performance.now()-started);return true;}
    const overview = $("dsSavedRecoveryOverview");
    const scanPreparation = $("dsBotStatusPreparation");
    const scanRetry = $("dsBotStatusPrepareRetry");
    if (overview && !savedRecoveryDataLoaded) overview.textContent = "Loading full recovery records… Other Settings remain available.";
    if (kind === "status") {
      if (scanPreparation) scanPreparation.textContent = "Preparing scan counts and saved checks… This may take a few seconds for large collections.";
      if (scanRetry) scanRetry.hidden = true;
    }
    await ensureSavedRecoveryDataLoaded();
    if (generation !== savedRecoveryGeneration || !savedRecoverySectionOpen()) return false;
    if (overview) overview.textContent = "Recovery records loaded. Search, scan and recovery controls are available.";
    const overviewButton = $("dsLoadSavedRecovery");
    if (overviewButton) overviewButton.hidden = true;
    savedRecoveryActivated.add(kind);
    savedRecoveryDirty.delete(kind);
    const started = performance.now();
    if (kind === "status") {
      // Queue reconciliation must happen only when Bot Status is requested.
      renderBotAvailability({ skipRecoveryRerender: true });
      const pendingBefore = new Set(botStatusPendingReviewIds);
      const queueReady = await dsqRefreshHeavyToolsForTab("saved", { activateStatus: true });
      if (queueReady === false) throw new Error("Saved scan queues could not be loaded");
      if (generation !== savedRecoveryGeneration) return false;
      {
        const pendingChanged = pendingBefore.size !== botStatusPendingReviewIds.size || [...pendingBefore].some(id => !botStatusPendingReviewIds.has(id));
        if (pendingChanged || $("botAvailabilityStatusFilter")?.value === "pending") renderBotAvailability({ skipRecoveryRerender: true });
      }
      savedRecoveryStatusAutoFailed = false;
      if (scanPreparation) scanPreparation.textContent = "Scan counts prepared. Pending and held checks are shown below.";
    } else if (kind === "copies") renderSavedBotInfo();
    else if (kind === "deleted") renderDeletedSavedBots();
    optionsPhaseSample(`saved:${kind}:activation-wall`, performance.now() - started);
    optionsDiag("options-saved-manager", "activation", { manager: kind, durationMs: performance.now() - started, timingKind: "wall-including-async" });
    return true;
  }).catch(error => {
    if (generation !== savedRecoveryGeneration) return false;
    const overview = $("dsSavedRecoveryOverview");
    if (overview) overview.textContent = "Recovery load failed. Retry loading; saved records remain intact.";
    if (kind === "status") {
      savedRecoveryStatusAutoFailed = true;
      const scanPreparation = $("dsBotStatusPreparation");
      if (scanPreparation) scanPreparation.textContent = `Could not prepare scan counts: ${String(error?.message || error)}. Retry; saved records remain intact.`;
      const scanRetry = $("dsBotStatusPrepareRetry");
      if (scanRetry) scanRetry.hidden = false;
    }
    const overviewButton = $("dsLoadSavedRecovery");
    if (overviewButton) overviewButton.hidden = false;
    savedRecoveryActivated.delete(kind);
    savedRecoveryDirty.delete(kind);
    const host = $(savedRecoveryHostIds[kind]);
    if (host) {
      setEmptyState(host, `Could not load records: ${String(error?.message || error)}. Saved data was not removed.`);
      const retry = makeElement("button", { text: "Retry loading", attrs: { type: "button" } });
      retry.addEventListener("click", () => loadAndRenderSavedRecoveryManagers("retry", kind).catch(() => {}));
      host.appendChild(retry);
    }
    return false;
  });
  savedRecoveryPending.set(kind, request);
  savedRecoveryWork = request;
  request.finally(() => { if (savedRecoveryPending.get(kind) === request) savedRecoveryPending.delete(kind); }).catch(() => {});
  return request;
}
let savedLorebookLoad = null;
let savedLorebookLoaded = false;
function activateSavedLorebookIfVisible(force = false) {
  const lore = $("lorebookStatusHistoryCard");
  if (!lore || !["saved", "content-status"].includes(activeOptionsTab()) || lore.classList.contains("ds-settings-card-collapsed") || savedLorebookLoaded || savedLorebookLoad) return;
  const rect = lore.getBoundingClientRect();
  if (!force && !(rect.height > 0 && rect.top < window.innerHeight + 160 && rect.bottom > -160)) return;
  const generation = savedRecoveryGeneration;
  const request = nextOptionsIdleSlice().then(async () => {
    if (generation !== savedRecoveryGeneration || !["saved", "content-status"].includes(activeOptionsTab()) || lore.classList.contains("ds-settings-card-collapsed")) return;
    const started = performance.now();
    await refreshLorebookCenter();
    if (generation === savedRecoveryGeneration) savedLorebookLoaded = true;
    optionsPhaseSample("saved:lorebook-load-render-wall", performance.now() - started);
  }).catch(() => renderLorebookCenter());
  savedLorebookLoad = request;
  request.finally(() => { if (savedLorebookLoad === request) savedLorebookLoad = null; }).catch(() => {});
}
function activateVisibleSavedRecoveryManagers() {
  activateSavedLorebookIfVisible();
  if (!savedRecoverySectionOpen()) return;
  if (!savedRecoveryDataLoaded) {
    // Only reaching scan controls requests authoritative scan counts. The top
    // overview and unrelated saved-list managers retain their cheap count path.
    if (savedRecoveryHostVisible("status")) {
      loadAndRenderSavedRecoveryManagers("scan-controls-visible", "status").catch(() => {});
      return;
    }
    const overview = $("dsSavedRecoveryOverview")?.getBoundingClientRect();
    if ((overview?.height > 0 && overview.top < window.innerHeight + 160 && overview.bottom > -160) || Object.keys(savedRecoveryHostIds).some(savedRecoveryHostVisible)) loadSavedRecoveryOverview();
    return;
  }
  for (const kind of [...Object.keys(savedRecoveryHostIds), "archive-transfer"]) {
    if (savedRecoveryHostVisible(kind)) loadAndRenderSavedRecoveryManagers("section-visible", kind).catch(() => {});
  }
}
function setupSavedRecoveryLazyActivation() {
  if (savedRecoveryLazySetup) { activateVisibleSavedRecoveryManagers(); return; }
  const card = $("botAvailabilityCard");
  if (!card) return;
  savedRecoveryLazySetup = true;
  renderSavedRecoveryPlaceholders();
  const onOpen = () => {
    if (!["saved", "content-status"].includes(activeOptionsTab())) return;
    if (typeof IntersectionObserver !== "function") {
      if (savedRecoveryDataLoaded) loadAndRenderSavedRecoveryManagers("section-opened", "status").catch(() => {});
      else loadSavedRecoveryOverview();
    }
    activateVisibleSavedRecoveryManagers();
  };
  card.addEventListener("ds-settings-card-opened", onOpen);
  savedRecoveryLazyOpenListeners.push([card, onOpen]);
  const lore = $("lorebookStatusHistoryCard");
  if (lore) {
    const onLoreOpen = () => activateSavedLorebookIfVisible(typeof IntersectionObserver !== "function");
    lore.addEventListener("ds-settings-card-opened", onLoreOpen);
    savedRecoveryLazyOpenListeners.push([lore, onLoreOpen]);
  }
  const targets = [card, $("dsSavedRecoveryOverview"), $("botAvailabilityScope"), $("scanBotAvailability"), $("botAvailabilityResultsCard"), $("savedBotInfoCard"), $("deletedSavedBotsCard"), $("botStatusArchiveContributionSettings"), $("botStatusArchiveUploadSettings"), lore].filter(Boolean);
  if (typeof IntersectionObserver === "function") {
    savedRecoveryLazyObserver = new IntersectionObserver(() => activateVisibleSavedRecoveryManagers(), { root: null, rootMargin: "160px 0px", threshold: 0 });
    targets.forEach(target => savedRecoveryLazyObserver.observe(target));
  }
  activateVisibleSavedRecoveryManagers();
}

const heavyTabRenderPromises = new Map();
function renderHeavyManagersForTab(tabName) {
  if (heavyTabRenderPromises.has(tabName)) return heavyTabRenderPromises.get(tabName);
  if (!optionsDataLoaded || !["saved", "blocking"].includes(tabName)) return Promise.resolve();
  const request = renderHeavyManagersForTabNow(tabName);
  heavyTabRenderPromises.set(tabName, request);
  request.then(() => {
    if (heavyTabRenderPromises.get(tabName) === request) heavyTabRenderPromises.delete(tabName);
    if (activeOptionsTab() === tabName && tabName === "saved" && savedListsDataLoaded) setupSavedRecoveryLazyActivation();
    if (activeOptionsTab() === tabName && !renderedHeavyTabs.has(tabName) && optionsDataLoaded) renderHeavyManagersForTab(tabName).catch(() => {});
  }, () => { if (heavyTabRenderPromises.get(tabName) === request) heavyTabRenderPromises.delete(tabName); });
  return request;
}
async function renderHeavyManagersForTabNow(tabName) {
  if (!optionsDataLoaded || !["saved", "blocking"].includes(tabName)) return;
  if (renderedHeavyTabs.has(tabName)) return;

  const tabStarted = performance.now();
  const token = ++heavyRenderToken;
  const loadingHosts = tabName === "saved"
    ? ["savedBotInfoManager", "deletedSavedBotManager", "lorebookCenterRecent", "savedBotsHubManager", "favoriteCreatorManager", "followedCreatorManager", "creatorBotRecentList", "favoriteBotManager", "laterBotManager", "openedBotManager", "botAvailabilityManager"]
    : ["blockedBotManager", "notInterestedBotManager"];
  loadingHosts.forEach(id => {
    const host = $(id);
    if (host && !host.children.length) setEmptyState(host, "Loading saved data...");
  });

  await ensureHeavySavedDataLoaded(tabName);
  if (token !== heavyRenderToken || activeOptionsTab() !== tabName) return;
  if (tabName === "saved") setupSavedRecoveryLazyActivation();

  const renderers = tabName === "saved"
    ? [
        ["savedBotsHubManager", renderSavedBotsHub],
        ["favoriteCreatorManager", renderFavoriteCreators],
        ["followedCreatorManager", renderFollowedCreators],
        ["creatorBotRecentList", renderCreatorBotWatchStatus],
        ["favoriteBotManager", () => renderBotManager("favorite")],
        ["laterBotManager", () => renderBotManager("later")]
      ]
    : [["blockedBotManager", () => renderBotManager("blocked")], ["notInterestedBotManager", () => renderBotManager("notInterested")]];

  // Yield between managers so opening a tab never locks the entire options
  // page while several thousand saved entries are being normalized/sorted.
  // Prefer actual browser idle time when available; requestAnimationFrame alone
  // can still put a large manager render directly into a frame the user needs.
  for (let renderIndex = 0; renderIndex < renderers.length; renderIndex += 1) {
    const [hostId, render] = renderers[renderIndex];
    const card = $(hostId)?.closest("section.card");
    if (card?.classList.contains("ds-settings-card-collapsed")) {
      // One pending render per manager; refreshes may replace the pending hook.
      const host = $(hostId);
      if (host && host.dataset.dsManagerDeferred !== "1") {
        host.dataset.dsManagerDeferred = "1";
        card.addEventListener("ds-settings-card-opened", () => {
          delete host.dataset.dsManagerDeferred;
          if (activeOptionsTab() !== tabName) { invalidateHeavyTab(tabName); return; }
          const start = performance.now();
          render();
          optionsPhaseSample(`manager:${hostId}:render`, performance.now() - start);
        }, { once: true });
      }
      continue;
    }
    await nextOptionsIdleSlice();
    if (token !== heavyRenderToken || activeOptionsTab() !== tabName) return;
    if (card?.classList.contains("ds-settings-card-collapsed")) { renderIndex--; continue; }
    const renderStarted = performance.now?.() || Date.now();
    render();
    const elapsedMs = Math.max(0, (performance.now?.() || Date.now()) - renderStarted);
    optionsPhaseSample(`manager:${hostId}:render`, elapsedMs);
    const key = `${tabName}:${renderIndex}`;
    const samples = OPTIONS_PERFORMANCE.managerRenders ||= {};
    const previous = samples[key] || { count: 0, totalMs: 0, maxMs: 0 };
    samples[key] = { count: previous.count + 1, totalMs: previous.totalMs + elapsedMs, maxMs: Math.max(previous.maxMs, elapsedMs) };
    if (elapsedMs > 100) optionsDiag("options-saved-manager", "slow-render", { manager: key, durationMs: Math.round(elapsedMs) }, { critical: elapsedMs > 500 });
  }

  renderedHeavyTabs.add(tabName);
  optionsPhaseSample(`tab:${tabName}:managers-ready-wall`, performance.now() - tabStarted);
  if (tabName === "saved") {
    setupSavedRecoveryLazyActivation();
  }
}

let contentStatusLoading=null;
function renderContentStatusPage(){
  if(contentStatusLoading||renderedHeavyTabs.has('content-status'))return;
  contentStatusLoading=ensureHeavySavedDataLoaded('saved').then(async()=>{if(activeOptionsTab()!=='content-status')return;setupSavedRecoveryLazyActivation();await nextOptionsIdleSlice();if(activeOptionsTab()!=='content-status')return;renderBotManager('opened');renderedHeavyTabs.add('content-status');}).catch(()=>{}).finally(()=>contentStatusLoading=null);
}
function releaseTemporaryOptionsMemory() {
  heavyRenderToken += 1;
  renderedHeavyTabs.clear();
  invalidateDuplicateCache();
  releaseManagerImages(document);
  resetHeavySavedDataState();

  creatorBackupManagerLoaded = false;
  creatorBackupManagerLoading = false;
  creatorBackupManagerState = {
    bots: normalizeBotArchive(null),
    lorebooks: normalizeLorebookBackups(null),
    settings: { ...DEFAULT_SETTINGS }
  };

  const heavyHosts = [
    "savedBotInfoManager", "deletedSavedBotManager", "lorebookCenterRecent",
    "savedBotsHubManager", "favoriteCreatorManager", "followedCreatorManager",
    "creatorBotRecentList", "favoriteBotManager", "laterBotManager",
    "openedBotManager", "botAvailabilityManager", "blockedBotManager",
    "notInterestedBotManager", "creatorBackupManager"
  ];
  heavyHosts.forEach(id => {
    const host = $(id);
    if (host) setEmptyState(host, "Temporary Settings data released. Open this section again to reload it.");
  });

  lastPerformanceSelfCheckText = "";
  OPTIONS_PERFORMANCE.slowStorageReads = [];
  showSettingsToast("Released temporary Settings memory. Saved QoL data was not deleted.");
}

// Keep the current section reachable after search or keyboard navigation.
// Scroll only the navigation container, never the Settings page itself.
let optionsNavVisibilityFrame = 0;
function keepActiveOptionsTabVisible() {
  if (!document.body.classList.contains("ds-options-nav-ribbon") && !document.body.classList.contains("ds-options-nav-sidebar")) return;
  if (optionsNavVisibilityFrame) return;
  optionsNavVisibilityFrame = requestAnimationFrame(() => {
    optionsNavVisibilityFrame = 0;
    if (!window.matchMedia("(min-width: 721px)").matches) return;
    const nav = $("optionsTabsNav");
    const active = nav?.querySelector(".tab-button.active:not([hidden])");
    if (!active) return;
    const horizontal = document.body.classList.contains("ds-options-nav-ribbon");
    if (!horizontal && !document.body.classList.contains("ds-options-nav-sidebar")) return;
    const outer = nav.getBoundingClientRect(), inner = active.getBoundingClientRect();
    if (horizontal) {
      if (inner.left < outer.left + 4) nav.scrollLeft += inner.left - outer.left - 4;
      else if (inner.right > outer.right - 4) nav.scrollLeft += inner.right - outer.right + 4;
    } else {
      if (inner.top < outer.top + 4) nav.scrollTop += inner.top - outer.top - 4;
      else if (inner.bottom > outer.bottom - 4) nav.scrollTop += inner.bottom - outer.bottom + 4;
    }
  });
}

function setActiveTab(tabName) {
  tabName = window.dsqCanonicalOptionsTab?.(tabName) || tabName;
  window.dsqRevealOptionsPage?.(tabName);
  const tabStarted = performance.now();
  const previousTab = activeOptionsTab();
  if (previousTab && previousTab !== tabName) {
    const previousPage = document.querySelector(`.tab-page[data-page="${CSS.escape(previousTab)}"]`);
    if (previousPage) releaseManagerImages(previousPage);
  }

  document.querySelectorAll(".tab-button").forEach(button => {
    const active = button.dataset.tab === tabName;
    button.classList.toggle("active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  const mobileSectionsCurrent = $("mobileSectionsCurrent");
  if (mobileSectionsCurrent) {
    const currentButton = document.querySelector(`.tab-button[data-tab="${CSS.escape(tabName)}"]`);
    mobileSectionsCurrent.textContent = String(currentButton?.firstChild?.textContent || currentButton?.textContent || tabName)
      .trim().replace(/\s+/g, " ");
  }

  document.querySelectorAll(".tab-page").forEach(page => {
    page.classList.toggle("active", page.dataset.page === tabName);
  });

  const footer = $("settingsFooter");
  if (footer) footer.classList.toggle("hidden", tabName === "help" || tabName === "changelog");

  try { sessionStorage.setItem("spicychatQolOptionsTab", tabName); } catch {}
  try { localStorage.setItem("spicychatQolLastOptionsTabV1", tabName); } catch {}
  // The Settings launcher opens options.html#general. Keep the hash in step
  // with the selected section so refreshing does not force General again.
  try {
    if (location.hash !== `#${tabName}`) {
      history.replaceState(history.state, "", `${location.pathname}${location.search}#${tabName}`);
    }
  } catch {}

  // Lightweight pages can become usable before the large saved-data load is
  // finished. Heavy managers render only after their tab is actually opened.
  if (tabName === "changelog") loadChangelog();
  if (tabName === "features") {
    DS_FEATURE_INDEX_REFRESH?.();
  } else {
    window.dsqHydrateFeaturePanelsForTab?.(tabName).catch(error => console.warn("[QoL Settings] Feature panel unavailable:", error));
  }
  if (tabName === "bot-tools" && optionsDataLoaded) loadCreatorBackupManager().catch(() => {});
  if (tabName === "general" && optionsDataLoaded) setupControlCenterView().catch(() => {});
  if (tabName === "account" && optionsDataLoaded) refreshAccountSyncUi().catch(() => {});
  if (tabName === "data" && optionsDataLoaded) {
    refreshStorageUsage().catch(() => {});
    renderLocalChangeHistory().catch(() => {});
    refreshRecoverySnapshotStatus().catch(() => {});
    initializeExportScopeSelection().catch(() => {});
  }
  if (tabName === "browser" && optionsDataLoaded) {
    ensureTabCleanupPanelLoaded().catch(() => {});
  }
  // Route-specific scan engines remain absent from ordinary Settings startup.
  if (optionsDataLoaded) dsqRefreshHeavyToolsForTab(tabName);
  renderHeavyManagersForTab(tabName);
  const currentPage = document.querySelector(`.tab-page[data-page="${CSS.escape(tabName)}"]`);
  if (currentPage) window.setTimeout(() => resumeManagerImages(currentPage), 0);
  if (previousTab !== tabName) keepActiveOptionsTabVisible();
  if (previousTab !== tabName) optionsAfterPaint().then(() => {
    if (activeOptionsTab() === tabName) {
      const elapsed = performance.now() - tabStarted;
      optionsPhaseSample(`tab:${tabName}:visible-frame-proxy`, elapsed);
      optionsDiag("options-navigation", "visible-frame-proxy", { tab: tabName, durationMs: elapsed, timingKind: "two-animation-frames-not-input-latency" });
    }
  });
  if (tabName === "saved" && optionsDataLoaded && savedListsDataLoaded) setupSavedRecoveryLazyActivation();
  if (tabName === "content-status" && optionsDataLoaded) renderContentStatusPage();
}

function setupTabs() {
  const mobileToggle = $("mobileSectionsToggle");
  const mobileNavigation = $("optionsTabsNav");
  const closeMobileNavigation = () => {
    mobileNavigation?.classList.remove("is-mobile-open");
    mobileToggle?.setAttribute("aria-expanded", "false");
  };
  mobileToggle?.addEventListener("click", () => {
    if (!mobileNavigation) return;
    const open = mobileNavigation.classList.toggle("is-mobile-open");
    mobileToggle.setAttribute("aria-expanded", String(open));
  });
  document.addEventListener("keydown", event => {
    if (event.key !== "Escape" || !mobileNavigation?.classList.contains("is-mobile-open")) return;
    closeMobileNavigation();
    mobileToggle?.focus();
  });
  document.addEventListener("click", event => {
    if (!mobileNavigation?.classList.contains("is-mobile-open")) return;
    if (mobileToggle?.contains(event.target) || mobileNavigation.contains(event.target)) return;
    closeMobileNavigation();
  });
  window.matchMedia("(min-width: 721px)").addEventListener?.("change", closeMobileNavigation);
  document.querySelectorAll(".tab-button").forEach(button => {
    button.addEventListener("click", () => {
      const fromPicker = mobileNavigation?.classList.contains("is-mobile-open") && (document.body.classList.contains("ds-options-nav-picker") || !window.matchMedia("(min-width: 721px)").matches);
      // Re-selecting the visible tab should close the picker, not reload its
      // managers or rewrite the saved navigation state. Explicit refresh and
      // programmatic activation keep their existing behavior.
      if (activeOptionsTab() !== button.dataset.tab) setActiveTab(button.dataset.tab);
      closeMobileNavigation();
      if (fromPicker) mobileToggle?.focus({ preventScroll: true });
    });
  });

  let savedTab = "";
  let persistentTab = "";
  try { savedTab = sessionStorage.getItem("spicychatQolOptionsTab") || ""; } catch {}
  try { persistentTab = localStorage.getItem("spicychatQolLastOptionsTabV1") || ""; } catch {}
  const hashTab = String(location.hash || "").replace(/^#/, "");
  const validTabs = new Set([...document.querySelectorAll(".tab-button")].map(button => button.dataset.tab));
  const preferredTabs = hashTab && hashTab !== "general"
    ? [hashTab, savedTab, persistentTab, "general"]
    : [window.dsqOptionsLandingPage, savedTab, persistentTab, hashTab, "general"];
  const targetTab = preferredTabs.find(tab => validTabs.has(tab)) || "general";
  setActiveTab(targetTab);
}

function setupPageIntros() {
  document.querySelectorAll(".tab-page").forEach(page => {
    const tabName = page.dataset.page || "";
    const text = PAGE_INTROS[tabName];
    if (!text || page.querySelector(":scope > .page-intro")) return;
    const intro = document.createElement("p");
    intro.className = "page-intro";
    intro.textContent = text;
    page.prepend(intro);
  });
}

function cardSearchText(card) {
  // textContent does not force style/layout calculation for every hidden tab.
  // innerText did, which made Options startup increasingly expensive as more
  // settings cards were added.
  return String(card?.textContent || "")
    .replace(/\s+/g, " ")
    .trim();
}

function setSettingsSearchExpanded(expanded, { focus = false } = {}) {
  const card = $("settingsSearchCard");
  const toggle = $("settingsSearchToggle");
  const body = $("settingsSearchBody");
  if (!card || !toggle || !body) return;
  const open = !!expanded;
  card.classList.toggle("is-collapsed", !open);
  toggle.setAttribute("aria-expanded", open ? "true" : "false");
  body.hidden = !open;
  if (open && focus) window.setTimeout(() => $("settingsSearch")?.focus(), 0);
}

function setupSettingsSearch() {
  const SEARCH_ALIASES = {
    personalForYouPlacement: "qol for you recommendations personalization profiles preference manager",
    personalForYouArchiveEnabled: "qol for you archive public candidate discovery",
    autoFillListings: "refill fill page listing autofill hidden cards",
    favoriteGroupCollectionPicker: "group members group chat creation favorite favourites collection folder picker add chatbot",
    paginationBottomJumpBox: "jump go page number bottom favorites mobile pagination",
    paginationRememberBrowsing: "remember restore browsing favorites not chatted yet filter page back scroll",
    paginationTopJumpBox: "page number jump go top chatbot listing pagination 20000",
    paginationQuickJumpMenu: "pagination page jump dropdown random page quick menu ellipsis dots 20000",
    expandBotNamesOnHover: "bot name title expander full name hover tap cut off",
    showListingRefillButton: "refill fill now manual listing",
    showListingFilterStats: "bot blocking filters blocked filtered bots result count stats results found listing statistics",
    showListingFilterStatsDetails: "bot blocking filters blocked filtered breakdown details language tags words creators listing statistics",
    autoLoadMyCreations: "my creations automatic auto load more bots pages creator",
    myCreationsAutoLoadPages: "my creations auto load more pages batches count",
    enableChatBackgrounds: "background wallpaper image custom chat",
    chatBackgroundFit: "background cover contain tile repeat",
    chatBackgroundPosition: "background alignment position",
    enableCreationAudit: "creator creation qa audit tags placeholders definition",
    showMessageTimestamps: "timestamp time date messages",
    enableMessageBookmarks: "bookmark pin saved message jump",
    blockedBotSearch: "block blocked manager dislike",
    favoriteBotSearch: "favorites favourite liked bots manager",
    laterBotSearch: "later saved bots manager",
    settingsJson: "backup restore import export json",
    enableReplyInstructions: "reply response instruction instructions style shorter length emoji roleplay ooc persistent bot behavior",
    enableGlobalMemory: "global memory baseline notes all chats universal memory recurring facts behavior ooc",
    enableRpStateTracker: "roleplay state tracker inventory equipment worn clothing stats hp health gold currency current location quest objective party injury status",
    enableLorebookConsistency: "lorebook response consistency post response keyword outgoing ai self lookup continuity",
    enableRpFormatRepair: "roleplay rp formatting repair asterisk dialogue",
    showChatSearch: "find search current chat messages regex",
    enableBulkCardBlocking: "select bots bulk blocking multi select bot cards home recommendations creator pages",
    bulkCardBlockingSidebarLauncher: "select bots placement narrow by group size sidebar",
    rememberBotImagePrompt: "remember save restore chatbot character image generation prompt edit editor refresh",
    settingsNavigationStyle: "settings layout navigation tabs classic sidebar ribbon picker underline pills numbered preview categories options appearance outlined blue layout lab",
  settingsContentLayout: "settings layout cards single column adaptive columns two column options appearance",
  settingsPageWidth: "settings layout width comfortable wide full page options appearance",
  collapseSettingsSectionsByDefault: "settings sections collapsed collapse options dropdown dropdowns accordion accordions less scrolling compact settings",
    enableCommandPalette: "command palette ctrl k shortcut quick search navigation actions control center",
    commandPaletteShortcut: "keyboard shortcut hotkey ctrl k command palette",
    commandPaletteShowSavedItems: "command palette saved bots lorebooks personas favorites later",
    qolInterfaceScale: "accessibility text size font size larger bigger settings interface ui eye strain readability",
    enableChatWidthControls: "desktop chat width wide narrow stream bubbles composer input layout",
    chatStreamWidth: "message stream width desktop chat lane",
    chatBubbleMaxWidth: "maximum bubble width messages desktop",
    chatComposerWidth: "typing input box width desktop",
    chatTextScale: "accessibility chat message text font size larger bigger eye strain readability",
    chatLineSpacing: "accessibility chat line spacing comfortable spacious readability eye strain",
    settingsReadingFont: "settings accessibility dyslexia fonts open dyslexic verdana reading",
    settingsReadingSize: "settings text size zoom readability",
    settingsReadingLineSpacing: "settings accessibility line spacing readability",
    settingsReadingLetterSpacing: "settings accessibility letter spacing dyslexia",
    settingsReadingContrast: "settings accessibility stronger contrast",
    settingsReadingLargerControls: "settings accessibility bigger buttons touch controls",
    chatListBlockedFilter: "chat list blocked bots filter blocked state"
  };

  const GENERIC_SEARCH_TERMS = "setting settings option options preference preferences pref control controls configuration config";
  const GENERIC_QUERY_TERMS = new Set(GENERIC_SEARCH_TERMS.split(/\s+/));
  const featureRegistry = Array.isArray(window.SpicyChatQoLFeatureRegistry) ? window.SpicyChatQoLFeatureRegistry : [];
  const input = $("settingsSearch");
  const host = $("settingsSearchResults");
  const toggle = $("settingsSearchToggle");
  if (!input || !host) return;

  // The first activation lazily builds the cross-tab search index. Keep the
  // user's expanded state while that second-stage setup runs; otherwise an
  // empty search box immediately collapses again after the first click.
  const firstSetup = !input.dataset.dsSearchIndexReady;
  if (firstSetup) {
    setSettingsSearchExpanded(!!input.value.trim());
  }

  if (firstSetup) {
    input.dataset.dsSearchIndexReady = "1";
    const activate = () => {
      if (input.dataset.dsSearchActivating === "1") return;
      input.dataset.dsSearchActivating = "1";
      setSettingsSearchExpanded(true, { focus: true });
      window.setTimeout(() => {
        const started = performance.now();
        delete input.dataset.dsSearchActivating;
        setupSettingsSearch();
        optionsPhaseSample("settings:search-index-build", performance.now() - started);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }, 0);
    };
    toggle?.addEventListener("click", activate, { once: true });
    input.addEventListener("focus", activate, { once: true });
    return;
  }
  toggle?.addEventListener("click", () => {
    const card = $("settingsSearchCard");
    const currentlyOpen = !card?.classList.contains("is-collapsed");
    if (currentlyOpen && input.value.trim()) { input.focus(); return; }
    setSettingsSearchExpanded(!currentlyOpen, { focus: !currentlyOpen });
  });
  input.addEventListener("focus", () => setSettingsSearchExpanded(true));

  function cleanSearchText(value) {
    return String(value || "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function nearestSubheading(target, card) {
    let found = "";
    card.querySelectorAll("h3").forEach(heading => {
      if (heading === target || (heading.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING)) {
        found = cleanSearchText(heading.textContent);
      }
    });
    return found;
  }

  function labelPrimaryText(label) {
    if (!label) return "";
    const directSpan = label.querySelector(":scope > span");
    if (directSpan) return cleanSearchText(directSpan.textContent);

    // Do not let select options, dependency helper buttons, validation text,
    // or dynamic counters become the visible search-result label.
    const clone = label.cloneNode(true);
    clone.querySelectorAll("input, select, textarea, button, small, .hint, .setting-dependency-note").forEach(node => node.remove());
    return cleanSearchText(clone.textContent);
  }

  function targetLabel(target) {
    if (!target) return "Setting";
    if (target.matches("label")) return labelPrimaryText(target);
    if (target.matches("button")) return cleanSearchText(target.textContent || target.getAttribute("aria-label"));
    const label = target.closest("label");
    if (label) return labelPrimaryText(label);
    return cleanSearchText(target.textContent || target.getAttribute?.("aria-label")) || "Setting";
  }

  function isSearchNoiseButton(button) {
    if (!button) return true;
    if (button.closest([
      ".settings-search-results",
      ".bot-manager-list",
      ".bot-manager-pager",
      ".bot-manager-bulkbar",
      ".bot-availability-list",
      ".tab-cleanup-session-list",
      ".tab-cleanup-topic-list",
      ".tab-cleanup-review-list",
      ".creator-relation-list",
      ".control-health-results",
      ".control-storage-grid"
    ].join(","))) return true;
    if (button.matches(".settings-card-toggle, .settings-card-pin, .settings-card-reset")) return true;

    const text = cleanSearchText(button.textContent || button.getAttribute("aria-label"));
    return /^(?:show\s+(?:\d+\s+more|first\s+\d+|\d+)|load\s+more|open\s+profile|open\s+chat|copy\s+link|select|remove|recheck)$/i.test(text);
  }

  // One indexed feature per registry entry, with its distinct named controls
  // available as targeted matches. Generic words from long descriptions and
  // entire Settings cards must never turn into hundreds of unrelated results.
  const SEARCH_CONTROL_DETAILS = {
    enableChatKeyboardShortcuts: {name:'Chat keyboard shortcuts',aliases:['arrow keys','hotkeys','custom controls','continue key','regenerate key']},
    contextWarningShowMeter: {name:'Context Meter',aliases:['memory full','context usage','remaining tokens','context indicator']},
    enableContextWindowWarning: {name:'Context window warning',aliases:['memory full','older messages forgotten']},
    enableFavoritesRecovery: {name:'Favorites Recovery',aliases:['missing favorites','favorite searching','lost favorites']},
    enableFavoritesCollectionManager: {name:'Favorites Collection Manager',aliases:['collection sorting','category sorting','sort favorites','manage collections','collection rules','collection recommendations','main read','genuine favorites']},
    runtimePerformanceMode: {name:'Performance mode',aliases:['lag','slow chat','freezes','stutter','resource saving']},
    showChatTags: { name: "Show bot tags in the chat introduction", aliases: ["bot tags", "tags at start of chat", "greeting tags"] },
    showChatTagLinks: { name: "Make bot tags clickable in chats" },
    showChatTagAddButtons: { name: "Add chat tags to saved filters" },
    groupLastSpeakerFirst: { name: "Show the last group-chat speaker first" },
    wrapGroupChatPicker: { name: "Wrap group-chat speaker buttons onto multiple rows" },
    enableAutoPersonaAssignment: { name: "Automatic Persona assignment", aliases: ["auto switch persona", "persona rules", "new chat persona"] },
    autoPersonaRules: { name: "Automatic Persona rules", aliases: ["persona matching", "persona rules by tags", "import persona rules"] },
    rememberLastPersonaPerBot: { name: "Remember the last observed Persona per bot", aliases: ["persona history fallback", "last persona"] },
    showQuickMoreLikeButtons: {
      name: "More Like This",
      aliases: ["more like", "positive recommendation", "similar bots", "recommend more"],
      description: "Adds an ↑ button to bot cards to send a positive recommendation preference (+1). It does not publicly Like or rate the bot; recommendation effects are not verified."
    },
    showQuickLessLikeButtons: {
      name: "Stop recommending me this",
      aliases: ["less like this", "less like", "negative recommendation"],
      description: "Adds SpicyChat's Less Like This action to bot cards to send negative recommendation feedback. This is separate from a native Dislike rating."
    },
    showQuickDislikeButtons: {
      name: "Quick Dislike button",
      aliases: ["dislike button", "bot card dislike", "native thumbs down"],
      description: "Adds a separate Dislike control to bot cards on desktop. The native chat rating must be verified; it does not reuse Less Like history."
    },
    cardDensityMode: {
      name: "Card density",
      description: "Choose normal, compact or dense bot cards while browsing listings."
    },
    cardClickBehavior: {
      name: "Bot card click behavior",
      description: "Choose whether clicking a bot card opens SpicyChat normally or goes to its public profile first."
    },
    showRecentlySeenButton: {
      name: "Recently Seen listing button",
      description: "Shows a Recently Seen shortcut on bot listing pages when local history tracking is enabled."
    },
    recentlySeenLimit: {
      name: "Recently Seen history limit",
      description: "Sets how many locally seen bots QoL remembers in Recently Seen history."
    },
    showQuickNotInterestedButtons: {
      name: "Quick Not Interested button",
      description: "Adds a Not Interested button to cards. This updates QoL's local filters, not a public SpicyChat rating."
    },
    showSctOwnedActions: {
      name: "Open / manage owned creations in SCT",
      description: "Opens Creator Tools to resolve project associations. No account credentials or definitions are sent."
    },
    showSctAssociationLookup: {
      name: "Check SCT project associations",
      description: "Manually check a creation through a one-time SCT approval. No saved credentials or automatic checks."
    },
    showSctReferenceActions: {
      name: "Save public resources as SCT references",
      description: "Opens the SCT reference form. Saving requires confirmation in Creator Tools."
    },
    enablePrivateReviews: {
      name: "Private personal ratings and reviews",
      description: "Keep separate, account-scoped local reviews. No native votes or automatic review upload."
    },
    showQuickBotPreview: {
      name: "Quick Bot Preview",
      description: "Inspect available public bot details without starting a chat. Loads details only when opened."
    },
    scCreatorsCompatibility: {
      name: "SC Creators compatibility",
      description: "Keep QoL card controls separate from SC Creators overlays. No data sharing."
    },
    showCopyBotInfoButtons: {
      name: "Copy Bot Info button",
      description: "Adds a button on bot cards to copy available public bot details."
    },
    enableBotComparison: {
      name: "Side-by-side bot comparison",
      description: "Lets you compare available bot-card details side by side without changing the bots."
    },
    trackRecentlySeenBots: {
      name: "Recently Seen bot history",
      description: "Keeps a local history of bots you've seen while browsing SpicyChat."
    },
    rulebookBlockingEnabled: {
      name: "Public Rulebook blocking",
      description: "Allows QoL to hide public Rulebook cards using your configured blocking rules. Off by default."
    },
    applyBotBlockingToRulebooks: {
      name: "Apply bot blocking to Rulebooks",
      description: "Also applies your existing blocked bot words, names and creators to public Rulebook cards."
    },
    showRulebookBlockButtons: {
      name: "Quick Block button for Rulebooks",
      description: "Shows a Block action on public Rulebook cards, including those in Attach Rulebook discovery."
    },
    lorebookBlockingEnabled: {
      name: "Public Lorebook blocking",
      description: "Allows QoL to hide public Lorebook cards using your selected blocking rules."
    },
    applyBotBlockingToLorebooks: {
      name: "Apply bot blocking to Lorebooks",
      description: "Also applies normal blocked bot words, tags and creators to public Lorebooks."
    },
    showLorebookBlockButtons: {
      name: "Quick Block button for Lorebooks",
      description: "Adds an optional quick Block action to public Lorebook cards."
    }
  };

  const items = [];
  const seenControlIds = new Set();
  const summarize = text => {
    const value = cleanSearchText(text);
    if (value.length <= 195) return value;
    const cut = value.slice(0, 193);
    const boundary = cut.lastIndexOf(" ");
    return `${cut.slice(0, boundary > 125 ? boundary : 193).replace(/[.,;:]+$/, "")}…`;
  };
  const appendItem = data => items.push({ index: items.length, ...data });
  for (const entry of featureRegistry) {
    if (!entry?.id || !entry?.name || entry.planned) continue;
    const controlIds = [...new Set([
      entry.setting,
      ...(Array.isArray(entry.settings) ? entry.settings : []),
      ...(Array.isArray(entry.searchSettings) ? entry.searchSettings : [])
    ].filter(Boolean))];
    if (controlIds.length && controlIds.every(id => isSettingOwnedByExcludedFeature(id))) continue;
    const candidateIds = [entry.target, ...controlIds].filter(id => id && !isSettingOwnedByExcludedFeature(id));
    const candidates = candidateIds.map(id => document.getElementById(String(id))).filter(Boolean);
    const target = candidates.find(node => node.closest(".tab-page")) || null;
    const card = target?.closest(".card") || null;
    const page = target?.closest(".tab-page") || null;
    const deferredId = candidateIds.find(id => window.dsqDeferredFeaturePanelTabForControl?.(id));
    if (entry.catalogueHidden && !page && !deferredId) continue;
    const tabName = page?.dataset.page || window.dsqDeferredFeaturePanelTabForControl?.(deferredId) || "features";
    const tabButton = document.querySelector(`.tab-button[data-tab="${CSS.escape(tabName)}"]`);
    const tabLabel = cleanSearchText(tabButton?.textContent) || "Features";
    const name = cleanSearchText(entry.name);
    const home = target || $("featureIndexSearch") || $("featureIndexList");
    appendItem({
      featureId: entry.id,
      entry, controlIds, candidateIds, deferredId: !target ? deferredId : null,
      target: home,
      control: target?.matches?.("input, select, textarea, button") ? target : null,
      card: card || $("featureIndexList"),
      tabName, tabLabel,
      cardHeading: name,
      subheading: "",
      label: name,
      description: summarize(entry.description) || "Find the controls for this QoL feature.",
      kind: "feature",
      searchText: cleanSearchText([
        name, entry.category, entry.description, tabLabel, tabName, ...(entry.aliases || []),
        ...controlIds.map(id => `${id} ${id.replace(/([a-z0-9])([A-Z])/g, "$1 $2")} ${SEARCH_ALIASES[id] || ""}`),
        // Keep the visible control label searchable even for features with a
        // single toggle whose label differs from the catalogue name.
        ...(controlIds.length === 1 ? [targetLabel(document.getElementById(controlIds[0]))] : [])
      ].join(" ")).toLowerCase(),
      targetText: name.toLowerCase()
    });

    // A single-control feature is already represented by its named entry.
    // Multi-control features also expose their individual controls, but the
    // renderer chooses ONE best result per feature for any given query.
    if (controlIds.length < 2) continue;
    for (const id of controlIds) {
      if (seenControlIds.has(id) || isSettingOwnedByExcludedFeature(id)) continue;
      const node = document.getElementById(String(id));
      const nodePage = node?.closest(".tab-page");
      const deferredTab = window.dsqDeferredFeaturePanelTabForControl?.(id);
      if (!nodePage && !deferredTab) continue;
      const label = node ? cleanSearchText(targetLabel(node)) : id.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/^./, c => c.toUpperCase());
      if (!label || label === "Setting") continue;
      seenControlIds.add(id);
      const detail = SEARCH_CONTROL_DETAILS[id] || {};
      const controlName = cleanSearchText(detail.name || label);
      const nodeTab = nodePage?.dataset.page || deferredTab || tabName;
      const nodeTabButton = document.querySelector(`.tab-button[data-tab="${CSS.escape(nodeTab)}"]`);
      appendItem({
        featureId: entry.id,
        entry, controlIds: [id], candidateIds: [id], deferredId: !node ? id : null,
        target: node,
        control: node?.matches("input, select, textarea, button") ? node : null,
        card: node?.closest(".card") || card || $("featureIndexList"),
        tabName: nodeTab,
        tabLabel: cleanSearchText(nodeTabButton?.textContent) || tabLabel,
        cardHeading: name,
        subheading: "",
        label: controlName,
        description: summarize(detail.description || entry.description) || "Adjust this feature's behavior.",
        kind: "setting",
        // Search control labels and specifically curated aliases only; don't
        // inherit broad parent aliases/descriptions for every child control.
        searchText: cleanSearchText([controlName, label, detail.description, SEARCH_ALIASES[id], ...(detail.aliases || [])].filter(Boolean).join(" ")).toLowerCase(),
        targetText: controlName.toLowerCase()
      });
    }
  }

  const clearResults = () => {
    host.hidden = true;
    host.replaceChildren();
  };

  const scoreMatch = (item, query, terms) => {
    let score = 0;
    if (item.featureId === "personal-for-you" && /^(?:qol )?for you$/.test(query)) score += 3000;
    if (item.targetText === query) score += 1000;
    else if (item.targetText.startsWith(query)) score += 700;
    else if (item.targetText.includes(query)) score += 500;
    if (item.label.toLowerCase().includes(query)) score += 300;
    for (const term of terms) {
      if (item.targetText.includes(term)) score += 35;
      if (item.label.toLowerCase().startsWith(term)) score += 20;
    }
    // Prefer a direct feature title over a vague child match, but give a
    // precise child label its own result (for example, More Like This).
    if (item.kind === "feature") score += 90;
    return score;
  };

  let searchJumpGeneration = 0;
  const revealAndScrollTo = async item => {
    const jumpId = ++searchJumpGeneration;
    const ids = item.candidateIds || item.controlIds || [];
    const resolveControl = () => ids.map(id => $(id)).find(node => node?.isConnected && node.closest(".tab-page") && !node.matches("[data-dsq-feature-panel]"));
    let resolved = resolveControl();
    const destination = resolved?.closest(".tab-page")?.dataset.page ||
      ids.map(id => window.dsqDeferredFeaturePanelTabForControl?.(id)).find(Boolean) || item.tabName;
    if (activeOptionsTab() !== destination) setActiveTab(destination);
    if (destination !== "features") {
      try { await window.dsqHydrateFeaturePanelsForTab?.(destination); } catch {}
      if (jumpId !== searchJumpGeneration || activeOptionsTab() !== destination) return;
      resolved = resolveControl();
      if (!resolved && item.deferredId) { showSettingsToast("That setting could not be loaded. Open its section and retry."); return; }
      if (resolved) item = { ...item, tabName: resolved.closest(".tab-page").dataset.page, target: resolved, card: resolved.closest(".card"), control: resolved.matches("input, select, textarea, button") ? resolved : null };
      else item = { ...item, tabName: destination };
    }
    // Search navigation must reveal disabled features even in the enabled-only view.
    if (typeof settingsShowEnabledOnly !== "undefined" && settingsShowEnabledOnly) {
      settingsShowEnabledOnly = false;
      try { sessionStorage.setItem(SETTINGS_ENABLED_ONLY_KEY, "0"); } catch {}
      applySettingsEnabledOnlyFilter();
    }
    const compact = window.matchMedia?.("(max-width: 720px)")?.matches === true ||
      PLATFORM_API?.detectEnvironment?.()?.android === true;
    if (compact) {
      // Mobile WebView's soft keyboard changes the visual viewport while a
      // smooth scroll is in progress. Close it and shrink the sticky search
      // panel before measuring a target in another tab.
      if (document.activeElement === input) input.blur();
      setSettingsSearchExpanded(false);
    }

    if (activeOptionsTab() !== item.tabName) setActiveTab(item.tabName);
    if (item.tabName === "features" && item.kind === "feature") {
      const featureSearch = $("featureIndexSearch");
      if (featureSearch) {
        // Other filters may hide the result even when the title matches.
        for (const id of ["featureIndexCategory", "featureIndexStatus", "featureIndexPlatform"]) {
          const filter = $(id);
          if (filter && [...filter.options].some(option => option.value === "all")) filter.value = "all";
        }
        featureSearch.value = item.label;
        featureSearch.dispatchEvent(new Event("input", { bubbles: true }));
      }
    }
    expandSettingsCardForTarget(item.target);
    recordRecentSettingsCard(item.card);

    // The catalogue rebuilds its cards after filters change. Prefer the
    // actual feature row instead of scrolling to the catalogue search field.
    const resolveTarget = () => {
      if (item.tabName === "features" && item.kind === "feature") {
        const row = [...document.querySelectorAll("#featureIndexList .feature-index-item")].find(node =>
          node.dataset.featureId === item.featureId);
        if (row) return row;
      }
      const fresh = resolveControl();
      const node = fresh || (item.target?.isConnected ? item.target : (item.card?.isConnected ? item.card : null));
      return node?.closest(".tab-page")?.dataset.page === item.tabName ? node : null;
    };
    const openDetails = node => {
      let details = node?.closest?.("details") || null;
      while (details) {
        details.open = true;
        details = details.parentElement?.closest?.("details") || null;
      }
    };
    openDetails(item.target);
    document.querySelectorAll(".ds-search-target").forEach(target => target.classList.remove("ds-search-target"));

    const jump = (attempt = 0) => {
      if (jumpId !== searchJumpGeneration || activeOptionsTab() !== item.tabName) return;
      const target = resolveTarget();
      if (target?.isConnected) { expandSettingsCardForTarget(target); openDetails(target); }
      if (!target?.isConnected || !target.getClientRects().length) {
        if (attempt < 5) window.setTimeout(() => jump(attempt + 1), 75);
        return;
      }
      target.classList.add("ds-search-target");
      const focusTarget = item.control?.isConnected ? item.control :
        target.querySelector?.("input, select, textarea, button");
      const isNativeSelect = focusTarget?.tagName === "SELECT";
      if (compact) {
        // A direct document scroll avoids the unreliable nested smooth
        // scrollIntoView path on Android, and keeps the target below search.
        const stickyHeight = $("settingsSearchCard")?.getBoundingClientRect().height || 0;
        const viewport = window.visualViewport?.height || window.innerHeight;
        const topMargin = Math.min(Math.max(stickyHeight + 16, 70), Math.max(85, viewport * 0.25));
        const nextTop = Math.max(0, window.scrollY + target.getBoundingClientRect().top - topMargin);
        window.scrollTo({ top: nextTop, behavior: "instant" });
      } else {
        target.scrollIntoView({ behavior: "instant", block: "center", inline: "nearest" });
      }
      if (attempt === 0 && compact) {
        // The keyboard can take another frame or two to disappear. Verify
        // alignment once after it settles, without installing observers.
        window.setTimeout(() => jump(6), 280);
      } else {
        window.setTimeout(() => { if (jumpId === searchJumpGeneration) target.classList.remove("ds-search-target"); }, 2200);
      }
    };
    requestAnimationFrame(() => requestAnimationFrame(() => jump()));
  };

  function fuzzyTermMatch(text, term) {
    const hay = String(text || "").toLowerCase();
    const needle = String(term || "").toLowerCase();
    if (!needle) return true;
    if (hay.includes(needle)) return true;
    // Short queries such as "tag" must not match unrelated titles simply
    // because t, a and g appear somewhere in a long feature name.
    if (needle.length <= 4) return false;
    // One typo in a *word* is enough; do not fuzzy-match across whole labels.
    const withinOneEdit = word => {
      if (Math.abs(word.length - needle.length) > 1) return false;
      let i = 0, j = 0, edits = 0;
      while (i < word.length && j < needle.length) {
        if (word[i] === needle[j]) { i++; j++; continue; }
        if (++edits > 1) return false;
        if (word.length > needle.length) i++;
        else if (word.length < needle.length) j++;
        else { i++; j++; }
      }
      return edits + (word.length - i) + (needle.length - j) <= 1;
    };
    return hay.split(/[^\p{L}\p{N}]+/u).some(word => word && withinOneEdit(word));
  }

  let lastMatches = [];

  const render = () => {
    const rawQuery = String(input.value || "").trim().toLowerCase();
    const rawTerms = rawQuery.split(/\s+/).filter(Boolean);
    const view = $("settingsDiscoveryView")?.value || "all";
    const basic = $("settingsDiscoveryLevel")?.value === "basic";
    if (view === "recent") {
      lastMatches = [];
      renderSettingsPreferenceHistory(host, rawQuery);
      return;
    }
    if (view === "pinned") refreshSettingsDiscoveryPins();
    const eligible = items.filter(item => settingsDiscoveryIncludes(item, view, basic));
    if (!rawTerms.length && view === "all" && !basic) {
      lastMatches = [];
      clearResults();
      return;
    }

    const terms = rawTerms.filter(term => !GENERIC_QUERY_TERMS.has(term));
    // Typing only "setting" or "options" should not dump the whole index.
    // A genuine feature named "Settings search" is still discoverable.
    const genericOnly = terms.length === 0;
    const query = genericOnly ? rawQuery : terms.join(" ");
    const directItems = eligible.filter(item => !rawTerms.length ? item.kind === "feature" : genericOnly
      ? item.targetText.includes(query)
      : terms.every(term => item.searchText.includes(term)));
    const directSet = new Set(directItems);
    const candidateItems = directItems.length || genericOnly
      ? directItems
      : eligible.filter(item => terms.every(term => fuzzyTermMatch(item.searchText, term)));

    // One result per registered feature. If a search matches an individual
    // control more closely than its parent, point at that exact control.
    const grouped = new Map();
    for (const item of candidateItems) {
      const score = scoreMatch(item, query, terms) + (directSet.has(item) ? 0 : -120);
      const previous = grouped.get(item.featureId);
      if (!previous || score > previous.score ||
          (score === previous.score && item.label.length < previous.item.label.length)) {
        grouped.set(item.featureId, { item, score });
      }
    }
    const matches = [...grouped.values()]
      .sort((a, b) => b.score - a.score || a.item.label.length - b.item.label.length || a.item.index - b.item.index)
      .slice(0, rawTerms.length ? 50 : 200);

    lastMatches = matches;
    host.hidden = false;

    if (!matches.length) {
      host.replaceChildren(makeElement("div", {
        className: "settings-search-empty",
        text: rawQuery ? `No features matched “${rawQuery}”.` : "No features in this view."
      }));
      return;
    }

    const buttons = matches.map(({ item }) => {
      const path = [item.tabLabel, item.label];
      const explanation = item.description;
      const button = makeElement("button", {
        className: "settings-search-result",
        attrs: { type: "button" },
        dataset: { searchItemIndex: item.index }
      }, [
        makeElement("strong", { text: path.join(" › ") }),
        makeElement("small", { text: explanation })
      ]);
      return button;
    });

    host.replaceChildren(...buttons);

    host.querySelectorAll(".settings-search-result").forEach(button => {
      button.addEventListener("click", () => {
        const item = items[Number(button.dataset.searchItemIndex)];
        if (!item) return;
        input.value = "";
        if ($("settingsDiscoveryView")) $("settingsDiscoveryView").value = "all";
        clearResults();
        revealAndScrollTo(item);
      });
    });
  };

  const renderDebounced = debounceCallback(() => { OPTIONS_PERFORMANCE.searchRenders += 1; const started = performance.now(); render(); optionsPhaseSample("settings:search-render", performance.now() - started); }, 120);
  input.addEventListener("input", () => { lastMatches = []; renderDebounced(); });
  for (const id of ["settingsDiscoveryView", "settingsDiscoveryLevel"]) $(id)?.addEventListener("change", () => { lastMatches = []; renderDebounced(); });
  window.dsqRefreshPreferenceDiscovery = () => {
    if (!$("settingsSearchBody")?.hidden && ["enabled", "recent"].includes($("settingsDiscoveryView")?.value)) renderDebounced();
  };
  input.addEventListener("keydown", event => {
    if (event.key === "Enter" && input.value.trim()) render();
    if (event.key === "Enter" && lastMatches.length) {
      event.preventDefault();
      const item = lastMatches[0]?.item;
      if (item) {
        input.value = "";
        if ($("settingsDiscoveryView")) $("settingsDiscoveryView").value = "all";
        clearResults();
        revealAndScrollTo(item);
      }
      return;
    }
    if (event.key !== "Escape") return;
    input.value = "";
    clearResults();
  });

  try {
    const initial = new URLSearchParams(location.search || "").get("search") || "";
    if (initial) {
      input.value = initial;
      setTimeout(() => { render(); input.focus(); }, 80);
    }
  } catch {}
}

function applyFeatureChangeBadges(lastSeenVersion) {
  document.querySelectorAll(".feature-badge").forEach(badge => badge.remove());
  const currentVersion = chrome.runtime.getManifest?.().version || "0";
  let visible = 0;

  Object.entries(FEATURE_CHANGE_MARKERS).forEach(([id, marker]) => {
    if (compareVersions(marker.version, currentVersion) > 0) return;
    if (lastSeenVersion && compareVersions(marker.version, lastSeenVersion) <= 0) return;

    const control = $(id);
    const label = control?.closest("label");
    const target = label?.querySelector("span") || label;
    if (!target) return;

    const badge = document.createElement("span");
    badge.className = "feature-badge";
    badge.textContent = marker.label || "New";
    badge.title = `${marker.label || "Changed"} in v${displayReleaseVersion(marker.version)}`;
    target.appendChild(badge);
    visible += 1;
  });

  CARD_CHANGE_MARKERS.forEach(marker => {
    if (compareVersions(marker.version, currentVersion) > 0) return;
    if (lastSeenVersion && compareVersions(marker.version, lastSeenVersion) <= 0) return;
    const target = document.querySelector(marker.selector);
    if (!target) return;
    const badge = document.createElement("span");
    badge.className = "feature-badge";
    badge.textContent = marker.label || "New";
    badge.title = `${marker.label || "Changed"} in v${displayReleaseVersion(marker.version)}`;
    target.appendChild(badge);
    visible += 1;
  });

  const summary = $("settingsUpdateSummary");
  if (summary) {
    summary.hidden = visible === 0;
    summary.textContent = visible
      ? `${visible} setting${visible === 1 ? " is" : "s are"} new or updated since the version you last reviewed.`
      : "";
  }

  const tabBadge = $("changelogUpdateBadge");
  if (tabBadge) {
    tabBadge.hidden = visible === 0;
    tabBadge.textContent = visible ? String(visible) : "";
    tabBadge.title = visible ? `${visible} new or updated setting${visible === 1 ? "" : "s"}` : "";
  }
}

function setPageSetting(id, value) {
  const el = $(id);
  if (!el) return;
  if (el.type === "checkbox" || el.type === "radio") el.checked = !!value;
  else el.value = value;
}

async function applyPreset(name) {
  const status = $("presetStatus");
  if (!settingsAutosaveReady) { if (status) status.textContent = "Settings are still loading. Try again shortly."; return false; }
  const plan = settingsPreferencePresetPlan(name);
  if (!plan) return false;
  for (const key of plan) {
    setPageSetting(key, true);
    queueSettingsAutosaveValue(key, true, { delay: 0 });
  }
  const saved = await flushSettingsAutosave({ force: true });
  updateSettingDependencies();
  applySettingsEnabledOnlyFilter();
  DS_FEATURE_INDEX_REFRESH?.();
  if (status) status.textContent = saved ? `${plan.length} settings added and saved. Existing features and custom values kept.` : "Could not verify setup save. Try Save now.";
  window.dsqRefreshPreferenceDiscovery?.();
  return saved;
}

async function applyOptInBaseline({ showStatus = false, onlyMissing = false } = {}) {
  // Explicit reset/first run, not a migration of existing preferences.
  if (!settingsAutosaveReady) throw new Error("Settings are still loading.");
  const environment = PLATFORM_API?.detectEnvironment?.();
  const baseline = new Set(BASELINE_SAFETY_ON_KEYS);
  const persisted = onlyMissing ? await storageGetChecked(["settings"]) : null;
  if (persisted && !persisted.ok) throw Error("Saved settings unavailable; setup left unchanged.");
  for (const key of new Set([...OPTIONAL_FEATURE_KEYS, ...baseline, "enabled"])) {
    if (typeof DEFAULT_SETTINGS[key] !== "boolean" || isSettingOwnedByExcludedFeature(key)) continue;
    if (onlyMissing && Object.hasOwn(persisted.data.settings || {}, key)) continue;
    const next = key === "enabled" || baseline.has(key);
    if (PLATFORM_API?.settingCompatibility?.(key, environment)?.supported === false) continue;
    setPageSetting(key, next);
    queueSettingsAutosaveValue(key, next, { delay: 0 });
  }
  if (!await flushSettingsAutosave({ force: true })) throw new Error("Could not verify default settings save.");
  updateSettingDependencies();
  applySettingsEnabledOnlyFilter();
  DS_FEATURE_INDEX_REFRESH?.();
  if (showStatus) {
    const status = $("presetStatus");
    if (status) status.textContent = "Extra features turned off. Default protections, saved lists and presets were kept.";
  }
}

async function disableOptionalFeatures() {
  await applyOptInBaseline({ showStatus: true });
}

async function finishFirstRunSetup() {
  if (!await storageSetVerified({
    [FIRST_RUN_SETUP_PENDING_KEY]: false,
    [FIRST_RUN_SETUP_COMPLETED_KEY]: true
  })) throw Error("Setup completion could not be saved. Settings navigation remains available.");
}

function closeFirstRunSetupDialog() {
  const dialog = $("firstRunSetupDialog");
  if (!dialog) return;
  try { dialog.close(); } catch { dialog.removeAttribute("open"); }
}

async function chooseFirstRunSetup(choice) {
  const normalized = String(choice || "").toLowerCase();
  if (normalized === "chatting") { if (!await applyPreset("recommended")) return false; }
  else if (normalized === "creator") { if (!await applyPreset("creator")) return false; }
  else if (normalized === "both") { if (!await applyPreset("both")) return false; }
  else if (normalized === "off") await disableOptionalFeatures();
  else return false;
  await finishFirstRunSetup();
  closeFirstRunSetupDialog();
  return true;
}

async function showFirstRunSetupDialog({ manual = false } = {}) {
  const dialog = $("firstRunSetupDialog");
  if (!dialog) return false;
  if (!manual) {
    const state = await storageGet([FIRST_RUN_SETUP_PENDING_KEY, FIRST_RUN_SETUP_COMPLETED_KEY, FIRST_RUN_OPT_IN_DEFAULTS_KEY]);
    if (state[FIRST_RUN_SETUP_COMPLETED_KEY] === true || state[FIRST_RUN_SETUP_PENDING_KEY] !== true) return false;
    // A genuinely fresh install should not inherit checked child/sub-options
    // just because their parent feature has sensible historical defaults. Save
    // a clean opt-in baseline once; the user's wizard choice is applied after.
    if (state[FIRST_RUN_OPT_IN_DEFAULTS_KEY] !== true) {
      try {
        await applyOptInBaseline({ onlyMissing: true });
        if (!await storageSetVerified({ [FIRST_RUN_OPT_IN_DEFAULTS_KEY]: true })) throw Error("Setup defaults could not be verified.");
      } catch {
        showFirstRunSetupStatus("Could not verify initial defaults. You can still configure Settings manually or retry setup.");
      }
    }
  }
  try {
    if (!dialog.open) dialog.show();
  } catch {
    dialog.setAttribute("open", "");
  }
  return true;
}

function showFirstRunSetupStatus(message) {
  const status = $("firstRunSetupStatus");
  if (status) status.textContent = message;
  const preset = $("presetStatus");
  if (preset) preset.textContent = message;
  if (message) showSettingsToast(message);
}

function setupFirstRunWizard() {
  document.querySelectorAll("[data-first-run-choice]").forEach(button => {
    button.addEventListener("click", () => {
      if (button.disabled) return;
      const buttons = [...document.querySelectorAll("[data-first-run-choice]")];
      buttons.forEach(item => { item.disabled = true; });
      chooseFirstRunSetup(button.dataset.firstRunChoice).then(ok => {
        if (!ok) showFirstRunSetupStatus("Setup was not saved. Try again or choose manually.");
      }).catch(() => {
        showFirstRunSetupStatus("Setup was not saved. Try again or choose manually.");
      }).finally(() => buttons.forEach(item => { item.disabled = false; }));
    });
  });
  $("firstRunCustomize")?.addEventListener("click", async () => {
    closeFirstRunSetupDialog();
    void finishFirstRunSetup().catch(() => showFirstRunSetupStatus("Could not save setup dismissal. You can continue using Settings and retry setup later."));
    const card = $("quickSetupCard");
    card?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  });
}

function setupPresets() {
  $("applyMinimalPreset")?.addEventListener("click", () => previewSettingsPreferencePreset("minimal"));
  $("applyRecommendedPreset")?.addEventListener("click", () => previewSettingsPreferencePreset("recommended"));
  $("applyCreatorPreset")?.addEventListener("click", () => previewSettingsPreferencePreset("creator"));
  $("startCustomSetup")?.addEventListener("click", () => showFirstRunSetupDialog({ manual: true }));
  $("disableOptionalFeatures")?.addEventListener("click", disableOptionalFeatures);
  setupFirstRunWizard();
}
