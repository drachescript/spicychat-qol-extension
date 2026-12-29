"use strict";

// Feature-owned background helpers: storage. Full QoL and Custom use the same source.

function alarmName(tabId) {
  return `${LOAD_ALL_ALARM_PREFIX}${tabId}`;
}

function tabIdFromAlarm(name) {
  if (!name.startsWith(LOAD_ALL_ALARM_PREFIX)) return null;

  const raw = name.slice(LOAD_ALL_ALARM_PREFIX.length);
  const id = Number(raw);

  return Number.isFinite(id) ? id : null;
}

function scheduleLoadStep(tabId) {
  if (!tabId) return;

  activeLoaders.add(tabId);

  chrome.alarms.create(alarmName(tabId), {
    delayInMinutes: 0.1, periodInMinutes: 1
  });
}

function stopLoader(tabId) {
  if (!tabId) return;

  activeLoaders.delete(tabId);
  chrome.alarms.clear(alarmName(tabId));
}

let blockedAdditionTail=Promise.resolve();
function addBlockedBotRecords(message, removing=false) {
  const add=async()=>{
    const ids=Array.isArray(message.ids)?message.ids:[], names=Array.isArray(message.names)?message.names:[];
    const validIds=ids.filter(id=>typeof id==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id));
    const validNames=names.filter(n=>typeof n==="string"&&n.length<=500&&n.trim());
    if(validIds.length!==ids.length||validNames.length!==names.length||ids.length>5000||names.length>5000)throw Error("Invalid block additions");
    const saved=await dsqReadSettingsPart(["blockedBots","settings",settingStorageKey("blockedBotIds"),settingStorageKey("blockedBotNames"),"qolSyncBlockedRemovalProofsV1","qolSyncStateV1"]);
    const current=saved.blockedBots;
    if(current!==undefined&&(!current||!Array.isArray(current.ids)||!Array.isArray(current.names)||!current.meta||typeof current.meta!=="object"))throw Error("Blocked store unavailable or invalid");
    const next={ids:[...new Set([...(current?.ids||[]),...validIds])],names:[...new Set([...(current?.names||[]),...validNames])],meta:{...(current?.meta||{})}};
    for(const id of [...validIds,...validNames.map(n=>"name:"+n)])if(Object.hasOwn(message.meta||{},id)&&message.meta[id]&&typeof message.meta[id]==="object")next.meta[id]={...(next.meta[id]||{}),...message.meta[id]};
    const keys=[...validIds.map(v=>v.toLowerCase()),...validNames.map(v=>"name:"+v.trim().toLowerCase())];
    const proofStore={...(saved.qolSyncBlockedRemovalProofsV1||{})};
    if(removing)for(const key of keys)delete proofStore[key];
    if(removing){
      if(typeof globalThis.DSQBuildBlockedRemovalProofs==="function"){
        const proofs=await globalThis.DSQBuildBlockedRemovalProofs(validIds.filter(id=>(current?.ids||[]).some(v=>String(v).toLowerCase()===id.toLowerCase())),validNames.filter(n=>(current?.names||[]).includes(n))).catch(()=>({}));
        Object.assign(proofStore,proofs);
      }
      const idSet=new Set(validIds.map(id=>id.toLowerCase())),nameSet=new Set(validNames);
      const keepId=id=>!idSet.has(String(id).toLowerCase()),keepName=name=>!nameSet.has(name);
      next.ids=(current?.ids||[]).filter(keepId);next.names=(current?.names||[]).filter(keepName);
      for(const key of Object.keys(next.meta))if(idSet.has(key.toLowerCase())||nameSet.has(key)||key.startsWith("name:")&&nameSet.has(key.slice(5)))delete next.meta[key];
      const legacyIds=saved[settingStorageKey("blockedBotIds")]??saved.settings?.blockedBotIds??[];
      const legacyNames=saved[settingStorageKey("blockedBotNames")]??saved.settings?.blockedBotNames??[];
      if(!Array.isArray(legacyIds)||!Array.isArray(legacyNames))throw Error("Legacy block list unavailable");
      if(!await storageSet({blockedBots:next,qolSyncBlockedRemovalProofsV1:proofStore,settings:{blockedBotIds:legacyIds.filter(keepId),blockedBotNames:legacyNames.filter(keepName)}}))throw Error("Block removal not saved");
    }else{
      const existing=new Set([...(current?.ids||[]).map(v=>String(v).toLowerCase()),...(current?.names||[]).map(v=>"name:"+String(v).trim().toLowerCase())]);
      const account=saved.qolSyncStateV1?.accountId;
      if(account)for(const key of keys)if(!existing.has(key))proofStore[key]={account,kind:"block-intent",rev:crypto.randomUUID()};
      if(!await storageSet({blockedBots:next,qolSyncBlockedRemovalProofsV1:proofStore}))throw Error("Blocked additions not saved");
    }
    const confirmed = await dsqReadSettingsPart(["blockedBots",settingStorageKey("blockedBotIds"),settingStorageKey("blockedBotNames")]);
    const store = confirmed.blockedBots;
    if (!Array.isArray(store?.ids) || !Array.isArray(store?.names)) throw Error("Blocked list readback failed");
    const idSet = new Set(store.ids.map(id=>String(id).toLowerCase())), nameSet = new Set(store.names);
    if (validIds.some(id=>idSet.has(id.toLowerCase())===removing) || validNames.some(name=>nameSet.has(name)===removing)) throw Error("Blocked list change not confirmed");
    if (removing && (validIds.some(id=>(confirmed[settingStorageKey("blockedBotIds")]||[]).some(value=>String(value).toLowerCase()===id.toLowerCase())) || validNames.some(name=>(confirmed[settingStorageKey("blockedBotNames")]||[]).includes(name)))) throw Error("Legacy block removal not confirmed");
    return {ok:true,store};
  };
  const locked = () => globalThis.navigator?.locks?.request ? navigator.locks.request("dsq-android-block-additions",add) : add();
  const result=blockedAdditionTail.then(locked,locked);blockedAdditionTail=result.catch(()=>{});return result;
}

function settingStorageKey(name) {
  return `${GRANULAR_SETTING_PREFIX}${String(name || "").trim()}`;
}

function settingNameFromStorageKey(key) {
  const value = String(key || "");
  return value.startsWith(GRANULAR_SETTING_PREFIX) ? value.slice(GRANULAR_SETTING_PREFIX.length) : "";
}

function largeStorageCompressionAvailable() {
  return typeof CompressionStream === "function" && typeof DecompressionStream === "function" && typeof TextEncoder === "function" && typeof TextDecoder === "function";
}

function largeStorageSummary(key, value) {
  const summary = {};
  for (const field of LARGE_STORAGE_SUMMARY_FIELDS[key] || []) {
    if (!Object.prototype.hasOwnProperty.call(value || {}, field)) continue;
    const item = value[field];
    if (item == null || ["string", "number", "boolean"].includes(typeof item)) summary[field] = item;
  }
  return summary;
}

async function largeStorageStreamBytes(bytes, kind) {
  const stream = kind === "compress" ? new CompressionStream("gzip") : new DecompressionStream("gzip");
  const source = new Blob([bytes]).stream();
  return new Uint8Array(await new Response(source.pipeThrough(stream)).arrayBuffer());
}

async function packLargeStorageRecord(key, record) {
  let json;
  try { json = JSON.stringify(record.value); }
  catch { return record; }
  if (typeof json !== "string") return record;
  const bytes = new TextEncoder().encode(json);
  if (!largeStorageCompressionAvailable() || bytes.byteLength < LARGE_STORAGE_MIN_BYTES || bytes.byteLength > LARGE_STORAGE_MAX_UNPACKED_BYTES) return record;
  try {
    const packed = await largeStorageStreamBytes(bytes, "compress");
    if (packed.byteLength > bytes.byteLength * (1 - LARGE_STORAGE_MIN_SAVINGS)) return record;
    // Verify that compression is reversible before replacing the original.
    const restored = await largeStorageStreamBytes(packed, "decompress");
    if (restored.byteLength !== bytes.byteLength || new TextDecoder().decode(restored) !== json) return record;
    return {
      id: record.id, codec: LARGE_STORAGE_CODEC, payload: packed,
      bytesBefore: bytes.byteLength, summary: largeStorageSummary(key, record.value)
    };
  } catch {
    return record; // Unsupported/failed compression must never block storage.
  }
}

async function unpackLargeStorageRecord(row) {
  if (!row || !row.codec) return row?.value && typeof row.value === "object" ? row.value : null;
  if (row.codec !== LARGE_STORAGE_CODEC) throw new Error("Unknown QoL stored-record codec; refusing to discard the saved record.");
  if (!largeStorageCompressionAvailable()) throw new Error("This browser cannot decompress existing QoL stored records.");
  const data = row.payload instanceof Uint8Array ? row.payload : new Uint8Array(row.payload || []);
  if (!data.byteLength || Number(row.bytesBefore || 0) > LARGE_STORAGE_MAX_UNPACKED_BYTES) throw new Error("Invalid compressed QoL stored record.");
  const restored = await largeStorageStreamBytes(data, "decompress");
  if (restored.byteLength > LARGE_STORAGE_MAX_UNPACKED_BYTES || (row.bytesBefore && restored.byteLength !== row.bytesBefore)) throw new Error("Damaged QoL compressed stored record.");
  const value = JSON.parse(new TextDecoder().decode(restored));
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid decoded QoL stored record.");
  return value;
}

async function unpackLargeStorageRows(rows) {
  // Keep the existing six-stream bound, without waiting for the slowest
  // stream of every group of six before starting the next record.
  const result = new Array(rows.length);
  const packed = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row.codec) {
      if(!row.id||!row.value||typeof row.value!=="object"||Array.isArray(row.value))throw Error("Invalid stored record; read aborted instead of dropping data.");
      result[i]={id:row.id,value:row.value};
    }
    else packed.push([i,row]);
  }
  let cursor = 0, failed = false;
  async function decodeLane() {
    while (!failed && cursor < packed.length) {
      const [index,row] = packed[cursor++];
      try { result[index] = {id:row.id,value:await unpackLargeStorageRecord(row)}; }
      catch (error) { failed = true; throw error; }
    }
  }
  await Promise.all(Array.from({length:Math.min(6,packed.length)},decodeLane));
  return result;
}

async function packLargeStorageRecords(key, records) {
  const packed = [];
  for (let i = 0; i < records.length; i += 6) {
    packed.push(...await Promise.all(records.slice(i, i + 6).map(row => packLargeStorageRecord(key, row))));
  }
  return packed;
}

async function optimizeLargeStoragePage(key, { afterId = "", limit = 30 } = {}) {
  if (!LARGE_STORAGE_KEYS.has(key)) throw new Error("Unknown QoL storage category.");
  if (!largeStorageCompressionAvailable()) throw new Error("Gzip compression is unavailable in this browser.");
  await ensureLargeStorageMigrated(key);
  const db = await openLargeStorageDb(key);
  const safeLimit = Math.max(1, Math.min(LARGE_STORAGE_OPTIMIZE_BATCH_LIMIT, Number(limit) || 30));
  const startId = String(afterId || "");
  const source = db.transaction(key, "readonly").objectStore(key);
  const range = startId ? IDBKeyRange.lowerBound(startId, true) : null;
  const rows = await idbRequest(source.getAll(range, safeLimit));
  const candidates = [];
  let alreadyCompressed = 0;
  let tooSmall = 0;
  for (const row of rows || []) {
    if (row?.codec === LARGE_STORAGE_CODEC) { alreadyCompressed++; continue; }
    if (!row?.value || typeof row.value !== "object") continue;
    const packed = await packLargeStorageRecord(key, { id: row.id, value: row.value });
    if (packed.codec === LARGE_STORAGE_CODEC) {
      candidates.push({ id: row.id, previous: JSON.stringify(row.value), packed });
    } else tooSmall++;
  }
  let converted = 0;
  let concurrentChanges = 0;
  if (candidates.length) {
    const tx = db.transaction(key, "readwrite");
    const store = tx.objectStore(key);
    const done = idbTransactionDone(tx);
    for (const entry of candidates) {
      const req = store.get(entry.id);
      req.onsuccess = () => {
        const latest = req.result;
        if (!latest || latest.codec || JSON.stringify(latest.value) !== entry.previous) { concurrentChanges++; return; }
        store.put(entry.packed);
        converted++;
      };
    }
    await done;
  }
  const nextAfterId = rows?.length ? String(rows[rows.length - 1].id) : startId;
  return {
    ok: true, key, scanned: rows.length, converted, alreadyCompressed, tooSmall,
    concurrentChanges, nextAfterId, done: rows.length < safeLimit
  };
}

function largeStorageRequestedKeys(keys) {
  if (keys == null) return [...LARGE_STORAGE_KEYS].filter(key=>key!=="rulebookStatus");
  const list = typeof keys === "string" ? [keys] : (Array.isArray(keys) ? keys : Object.keys(keys || {}));
  return [...new Set(list.filter(key => LARGE_STORAGE_KEYS.has(String(key || ""))))];
}

function largeStorageLocalKeys(keys) {
  if (keys == null) return null;
  if (typeof keys === "string") return LARGE_STORAGE_KEYS.has(keys) ? [] : [keys];
  if (Array.isArray(keys)) return keys.filter(key => !LARGE_STORAGE_KEYS.has(String(key || "")));
  if (keys && typeof keys === "object") {
    return Object.fromEntries(Object.entries(keys).filter(([key]) => !LARGE_STORAGE_KEYS.has(String(key || ""))));
  }
  return keys;
}

let rulebookStatusDbPromise = null;
function openRulebookStatusDb() {
  if (rulebookStatusDbPromise) return rulebookStatusDbPromise;
  rulebookStatusDbPromise = new Promise((resolve,reject)=>{
    const request=indexedDB.open('dragon-spicychat-qol-rulebook-status-v1',1);
    request.onupgradeneeded=()=>{
      const db=request.result;
      if(!db.objectStoreNames.contains('rulebookStatus'))db.createObjectStore('rulebookStatus',{keyPath:'id'});
      if(!db.objectStoreNames.contains(LARGE_STORAGE_META_STORE))db.createObjectStore(LARGE_STORAGE_META_STORE,{keyPath:'key'});
    };
    request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>{db.close();rulebookStatusDbPromise=null;};resolve(db);};
    request.onerror=()=>reject(request.error||Error('Rulebook history storage unavailable'));
    request.onblocked=()=>reject(Error('Rulebook history storage blocked'));
  }).catch(error=>{rulebookStatusDbPromise=null;throw error;});
  return rulebookStatusDbPromise;
}
function openLargeStorageDb(key) {
  if(key==='rulebookStatus')return openRulebookStatusDb();
  if (largeStorageDbPromise) return largeStorageDbPromise;
  largeStorageDbPromise = new Promise((resolve, reject) => {
    try {
      const request = indexedDB.open(LARGE_STORAGE_DB_NAME, LARGE_STORAGE_DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        for (const key of LARGE_STORAGE_KEYS) {
          if(key==='rulebookStatus')continue;
          if (!db.objectStoreNames.contains(key)) db.createObjectStore(key, { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains(LARGE_STORAGE_META_STORE)) {
          db.createObjectStore(LARGE_STORAGE_META_STORE, { keyPath: "key" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Could not open QoL large-data IndexedDB."));
      request.onblocked = () => reject(new Error("QoL large-data IndexedDB upgrade was blocked."));
    } catch (error) {
      reject(error);
    }
  }).catch(error => {
    largeStorageDbPromise = null;
    throw error;
  });
  return largeStorageDbPromise;
}

function idbRequest(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("IndexedDB request failed."));
  });
}

function idbTransactionDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error || new Error("IndexedDB transaction failed."));
    tx.onabort = () => reject(tx.error || new Error("IndexedDB transaction aborted."));
  });
}

function normalizeLargeStorageRecords(value) {
  const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const rawMeta = source.meta && typeof source.meta === "object" && !Array.isArray(source.meta) ? source.meta : source;
  const records = [];
  for (const [rawId, rawValue] of Object.entries(rawMeta || {})) {
    const id = String(rawId || rawValue?.id || "").trim();
    if (!id || !rawValue || typeof rawValue !== "object" || Array.isArray(rawValue)) continue;
    records.push({ id, value: rawValue });
  }
  return records;
}

async function largeStorageMeta(key) {
  const db = await openLargeStorageDb(key);
  const tx = db.transaction(LARGE_STORAGE_META_STORE, "readonly");
  return (await idbRequest(tx.objectStore(LARGE_STORAGE_META_STORE).get(key))) || null;
}

async function writeLargeStorageMeta(key, extra = {}) {
  const db = await openLargeStorageDb(key);
  const tx = db.transaction(LARGE_STORAGE_META_STORE, "readwrite");
  tx.objectStore(LARGE_STORAGE_META_STORE).put({ key, migrated: true, updatedAt: Date.now(), ...extra });
  await idbTransactionDone(tx);
  return true;
}

async function replaceLargeStorage(key, value, { markMigrated = true } = {}) {
  if (!LARGE_STORAGE_KEYS.has(key)) return false;
  const records = await packLargeStorageRecords(key, normalizeLargeStorageRecords(value));
  const db = await openLargeStorageDb(key);
  const tx = db.transaction([key, LARGE_STORAGE_META_STORE], "readwrite");
  const store = tx.objectStore(key);
  store.clear();
  for (const record of records) store.put(record);
  if (markMigrated) {
    tx.objectStore(LARGE_STORAGE_META_STORE).put({
      key,
      migrated: true,
      updatedAt: Date.now(),
      count: records.length
    });
  }
  await idbTransactionDone(tx);
  return true;
}

async function mergeLargeStorageEntries(key, entries) {
  if (!LARGE_STORAGE_KEYS.has(key)) return false;
  const startedAt = Date.now();
  await ensureLargeStorageMigrated(key);
  const records = normalizeLargeStorageRecords({ meta: entries });
  if (!records.length) return true;
  const packedRecords = await packLargeStorageRecords(key, records);
  const db = await openLargeStorageDb(key);
  const tx = db.transaction([key, LARGE_STORAGE_META_STORE], "readwrite");
  const store = tx.objectStore(key);
  for (const record of packedRecords) store.put(record);
  tx.objectStore(LARGE_STORAGE_META_STORE).put({ key, migrated: true, updatedAt: Date.now() });
  await idbTransactionDone(tx);
  qolBackgroundTrace("storage", "indexeddb", { action: "merge", key, records: records.length, durationMs: Date.now() - startedAt });
  return true;
}

async function readLargeStorage(key) {
  if (!LARGE_STORAGE_KEYS.has(key)) return { meta: {} };
  const startedAt = Date.now();
  await ensureLargeStorageMigrated(key);
  const db = await openLargeStorageDb(key);
  const tx = db.transaction(key, "readonly");
  const rows = await unpackLargeStorageRows(await idbRequest(tx.objectStore(key).getAll()));
  const meta = {};
  for (const row of rows || []) {
    const id = String(row?.id || "").trim();
    if (id && row?.value && typeof row.value === "object") meta[id] = row.value;
  }
  qolBackgroundTrace("storage", "indexeddb", { action: "read-all", key, records: Object.keys(meta).length, durationMs: Date.now() - startedAt });
  return { meta };
}

async function readLargeStorageRecords(key, ids = [], { strict = false } = {}) {
  if (!LARGE_STORAGE_KEYS.has(key)) return {};
  const startedAt = Date.now();
  await ensureLargeStorageMigrated(key);
  const cleanIds = [...new Set((Array.isArray(ids) ? ids : [ids]).map(id => String(id || "").trim()).filter(Boolean))];
  if (!cleanIds.length) return {};
  const db = await openLargeStorageDb(key);
  const tx = db.transaction(key, "readonly");
  const store = tx.objectStore(key);
  const rows = await Promise.all(cleanIds.map(id => { const read = idbRequest(store.get(id)); return strict ? read : read.catch(() => null); }));
  const decoded = await unpackLargeStorageRows(rows.filter(Boolean));
  if (strict && decoded.some(row => !row?.value || typeof row.value !== "object" || Array.isArray(row.value))) throw new Error("Stored record could not be decoded safely");
  const byId = new Map(decoded.map(row => [row.id, row.value]));
  const out = {};
  for (let i = 0; i < cleanIds.length; i += 1) {
    const value = byId.get(cleanIds[i]);
    if (value && typeof value === "object") out[cleanIds[i]] = value;
  }
  qolBackgroundTrace("storage", "indexeddb", { action: "read-records", key, requested: cleanIds.length, records: Object.keys(out).length, durationMs: Date.now() - startedAt }, { level: "deep" });
  return out;
}

function canonicalArchiveRecord(value) {
  return JSON.stringify(value,(_k,v)=>v&&typeof v==="object"&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
}
function sameRawArchiveRecord(a,b) {
  if (!a || !b || a.id!==b.id || a.codec!==b.codec) return false;
  if (!a.codec) return canonicalArchiveRecord(a.value)===canonicalArchiveRecord(b.value);
  const x=new Uint8Array(a.payload||[]),y=new Uint8Array(b.payload||[]);
  return a.bytesBefore===b.bytesBefore&&x.length===y.length&&x.every((v,i)=>v===y[i]);
}
async function removeLargeStorageRecords(key, ids = [], expectedRecords = null) {
  if (!LARGE_STORAGE_KEYS.has(key)) return { ok: false, key, removed: 0, count: 0 };
  const startedAt = Date.now();
  await ensureLargeStorageMigrated(key);
  const cleanIds = [...new Set((Array.isArray(ids) ? ids : [ids]).map(id => String(id || "").trim()).filter(Boolean))];
  if (!cleanIds.length) return { ok: true, key, removed: 0, count: Number((await largeStorageMeta(key).catch(() => null))?.count || 0) };

  const db = await openLargeStorageDb(key);
  const verified = new Map();
  if (key === "botArchive" || expectedRecords) {
    if (!expectedRecords || typeof expectedRecords !== "object") throw Error("Exact archive revisions required for deletion.");
    const reading = db.transaction(key,"readonly").objectStore(key);
    const raw = await Promise.all(cleanIds.map(id=>idbRequest(reading.get(id))));
    for (const r of raw) if (r && Object.hasOwn(expectedRecords,r.id)) {
      const decoded=await unpackLargeStorageRecord(r);
      if(canonicalArchiveRecord(decoded)===canonicalArchiveRecord(expectedRecords[r.id])) verified.set(r.id,r);
    }
  }
  const tx = db.transaction([key, LARGE_STORAGE_META_STORE], "readwrite");
  const store = tx.objectStore(key);
  let removed = 0; const removedIds=[];
  for (const id of cleanIds) {
    const existing = await idbRequest(store.get(id));
    if (!existing || ((key==="botArchive"||expectedRecords) && !sameRawArchiveRecord(existing,verified.get(id)))) continue;
    store.delete(id);
    removedIds.push(id); removed += 1;
  }
  const count = Number(await idbRequest(store.count()).catch(() => 0)) || 0;
  tx.objectStore(LARGE_STORAGE_META_STORE).put({ key, migrated: true, updatedAt: Date.now(), count });
  await idbTransactionDone(tx);
  qolBackgroundTrace("storage", "indexeddb", { action: "remove-records", key, requested: cleanIds.length, removed, count, durationMs: Date.now() - startedAt }, { level: "deep" });
  return { ok: true, key, removed, removedIds, count };
}

async function readLargeStoragePage(key, { afterId = "", limit = 250 } = {}) {
  if (!LARGE_STORAGE_KEYS.has(key)) return { key, rows: [], nextAfterId: "", done: true };
  const startedAt = Date.now();
  await ensureLargeStorageMigrated(key);
  const db = await openLargeStorageDb(key);
  const tx = db.transaction(key, "readonly");
  const store = tx.objectStore(key);
  const safeLimit = Math.max(25, Math.min(500, Number(limit) || 250));
  const cursorAfter = String(afterId || "").trim();
  const range = cursorAfter ? IDBKeyRange.lowerBound(cursorAfter, true) : null;
  const fetchStarted = Date.now();
  const rows = await idbRequest(store.getAll(range, safeLimit));
  const fetchedAt = Date.now();
  const decodedRows = await unpackLargeStorageRows(rows);
  const decodedAt = Date.now();
  const cleanRows = [];
  for (const row of decodedRows) {
    const id = String(row?.id || "").trim();
    if (!id || !row?.value || typeof row.value !== "object") continue;
    cleanRows.push({ id, value: row.value });
  }
  const nextAfterId = rows.length ? String(rows[rows.length - 1].id) : cursorAfter;
  const result = { key, rows: cleanRows, nextAfterId, done: (rows || []).length < safeLimit, timing: { idbReadWallMs: fetchedAt - fetchStarted, decodeWallMs: decodedAt - fetchedAt, resultBuildMs: Date.now() - decodedAt, preparationWallMs: fetchStarted - startedAt } };
  qolBackgroundTrace("storage", "indexeddb", { action: "read-page", key, records: cleanRows.length, limit: safeLimit, done: result.done, durationMs: Date.now() - startedAt, idbReadWallMs: fetchedAt - fetchStarted, decodeWallMs: decodedAt - fetchedAt, resultBuildMs: Date.now() - decodedAt, preparationWallMs: fetchStarted - startedAt }, { level: "deep" });
  return result;
}

async function clearLargeStorage(key) {
  if (!LARGE_STORAGE_KEYS.has(key)) return false;
  const db = await openLargeStorageDb(key);
  const tx = db.transaction([key, LARGE_STORAGE_META_STORE], "readwrite");
  tx.objectStore(key).clear();
  tx.objectStore(LARGE_STORAGE_META_STORE).put({ key, migrated: true, updatedAt: Date.now(), count: 0 });
  await idbTransactionDone(tx);
  try { await new Promise(resolve => chrome.storage.local.remove([key], () => resolve())); } catch {}
  return true;
}

async function ensureLargeStorageMigrated(key) {
  if (!LARGE_STORAGE_KEYS.has(key)) return true;
  if (largeStorageMigrationPromises.has(key)) return largeStorageMigrationPromises.get(key);
  const promise = (async () => {
    if(key==='rulebookStatus'){await openLargeStorageDb(key);return true;}
    const existingMeta = await largeStorageMeta(key).catch(() => null);
    if (existingMeta?.migrated) return true;

    // One-time .29 migration. Import the legacy monolithic object, verify the
    // per-record IDB count, then remove ONLY that legacy chrome.storage key.
    const legacy = await new Promise(resolve => {
      try { chrome.storage.local.get([key], value => resolve(value?.[key])); }
      catch { resolve(undefined); }
    });
    const records = normalizeLargeStorageRecords(legacy);
    await replaceLargeStorage(key, legacy);

    const db = await openLargeStorageDb(key);
    const tx = db.transaction(key, "readonly");
    const count = Number(await idbRequest(tx.objectStore(key).count())) || 0;
    if (count < records.length) throw new Error(`Large storage migration verification failed for ${key}.`);

    await writeLargeStorageMeta(key, { count });
    try { await new Promise(resolve => chrome.storage.local.remove([key], () => resolve())); } catch {}
    return true;
  })().finally(() => largeStorageMigrationPromises.delete(key));
  largeStorageMigrationPromises.set(key, promise);
  return promise;
}

async function getLargeStorageValues(keys) {
  const requested = largeStorageRequestedKeys(keys);
  const data = {};
  for (const key of requested) data[key] = await readLargeStorage(key);
  return data;
}

async function getLargeStorageStats(keys = null) {
  const startedAt = Date.now();
  const stats = {};
  for (const key of largeStorageRequestedKeys(keys)) {
    // The new scoped overview is read-only even for a legacy/unmigrated store.
    if (keys != null && !(await largeStorageMeta(key))?.migrated) continue;
    await ensureLargeStorageMigrated(key);
    const db = await openLargeStorageDb(key);
    const tx = db.transaction(key, "readonly");
    stats[key] = Number(await idbRequest(tx.objectStore(key).count())) || 0;
  }
  qolBackgroundTrace("storage", "indexeddb", { action: "stats", stores: Object.keys(stats).length, records: Object.values(stats).reduce((sum, value) => sum + Number(value || 0), 0), durationMs: Date.now() - startedAt }, { level: "deep" });
  return stats;
}

async function setLargeStorageValues(values) {
  const startedAt = Date.now();
  const source = values && typeof values === "object" && !Array.isArray(values) ? values : {};
  const changed = [];
  for (const key of LARGE_STORAGE_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(source, key)) continue;
    await replaceLargeStorage(key, source[key]);
    try { await new Promise(resolve => chrome.storage.local.remove([key], () => resolve())); } catch {}
    changed.push(key);
  }
  qolBackgroundTrace("storage", "indexeddb", { action: "replace", keys: changed, stores: changed.length, durationMs: Date.now() - startedAt });
  return { ok: true, keys: changed };
}

// Detached browser events must observe rejections without manufacturing a
// settings snapshot. Keep diagnostics categorical (no raw storage errors).
function dsqBackgroundTaskFailed(operation, error) {
  const message = String(error?.message || error || "");
  const reason = message === "Settings read timed out" ? "settings-timeout"
    : message === "Settings changed during hydration" ? "settings-changed"
    : /^(?:Migrated settings index missing|Invalid settings index|Invalid settings record|Incomplete settings projection|Settings unavailable)$/.test(message) ? "settings-unavailable"
    : "background-task-failed";
  try { qolBackgroundTrace("storage", "background-task", { operation, reason, outcome: "skipped" }); } catch {}
}
function dsqObserveBackgroundTask(operation, promise) {
  // Only for fire-and-forget operations. Request/response callers retain the
  // original rejection so they can report failure to their caller.
  void Promise.resolve(promise).catch(error => dsqBackgroundTaskFailed(operation, error));
}

let dsqSettingsReadInFlight = null;
let dsqSettingsReadEpoch = 0;
function dsqInvalidateSharedSettingsRead() {
  dsqSettingsReadEpoch++;
  dsqSettingsReadInFlight = null;
}
function dsqSettingsKeysChanged(keys) {
  return keys.some(key => key === "settings" || key === GRANULAR_SETTINGS_INDEX_KEY || key === GRANULAR_SETTINGS_MIGRATION_KEY || key === GRANULAR_SETTINGS_REVISION_KEY || !!settingNameFromStorageKey(key));
}
// Strict, in-flight-only projection for the existing settings-only consumers.
// Neither the completed snapshot nor a failed read is reused by later callers.
function dsqReadSettingsPart(keys) {
  return new Promise((resolve,reject)=>{
    let settled=false; const timer=setTimeout(()=>finish(null,"Settings read timed out"),10000);
    function finish(data,error){if(settled)return;settled=true;clearTimeout(timer);if(error||!data||typeof data!=="object"||Array.isArray(data)||data.ok===false)reject(Error(error||"Settings unavailable"));else resolve(data);}
    try{const p=chrome.storage.local.get(keys,data=>finish(data,chrome.runtime.lastError?.message));p?.then?.(v=>finish(v),e=>finish(null,String(e)));}catch(e){finish(null,String(e));}
  });
}
let dsqObservedSettingsNames = null;
let dsqObservedSettingsNamesFlight = null;
chrome.storage.onChanged?.addListener((changes, area) => {
  if (area !== "local") return;
  for (const key of Object.keys(changes)) {
    const name = settingNameFromStorageKey(key);
    if (!name || !dsqObservedSettingsNames) continue;
    if (Object.hasOwn(changes[key], "newValue")) dsqObservedSettingsNames.add(name);
    else dsqObservedSettingsNames.delete(name);
  }
});
async function dsqSettingsObservedNames(){
  if (dsqObservedSettingsNames) return [...dsqObservedSettingsNames];
  if (dsqObservedSettingsNamesFlight) return dsqObservedSettingsNamesFlight;
  if (typeof chrome.storage.local.getKeys !== "function") return [];
  dsqObservedSettingsNamesFlight = new Promise(resolve => {
    let done = false;
    const finish = keys => { if (done) return; done = true; clearTimeout(timer); const names = Array.isArray(keys) ? keys.map(settingNameFromStorageKey).filter(name => name && !["__proto__", "constructor", "prototype"].includes(name)) : [];
      if (Array.isArray(keys)) dsqObservedSettingsNames = new Set(names);
      resolve(names); };
    const timer = setTimeout(() => finish(null), 1500);
    try { const p = chrome.storage.local.getKeys(keys => finish(chrome.runtime.lastError ? null : keys)); p?.then?.(finish, () => finish(null)); } catch { finish(null); }
  }).finally(() => { dsqObservedSettingsNamesFlight = null; });
  return dsqObservedSettingsNamesFlight;
}
async function dsqReadSharedSettingsProjection(){
  const first=await dsqReadSettingsPart(["settings",GRANULAR_SETTINGS_INDEX_KEY,GRANULAR_SETTINGS_MIGRATION_KEY]);
  const raw=first[GRANULAR_SETTINGS_INDEX_KEY];
  if(first[GRANULAR_SETTINGS_MIGRATION_KEY]===true&&raw===undefined)throw Error("Migrated settings index missing");
  if(raw!==undefined&&(!Array.isArray(raw)||raw.some(name=>typeof name!=="string"||!name.trim()||name!==name.trim()||["__proto__","constructor","prototype"].includes(name))))throw Error("Invalid settings index");
  if(Object.hasOwn(first,"settings")&&(!first.settings||typeof first.settings!=="object"||Array.isArray(first.settings)))throw Error("Invalid settings record");
  const index=[...new Set([...(raw||[]), ...await dsqSettingsObservedNames()])];
  const granular=index.length?await dsqReadSettingsPart(index.map(settingStorageKey)):{};
  if(index.some(name=>!Object.hasOwn(granular,settingStorageKey(name))))throw Error("Incomplete settings projection");
  const merged={...(first.settings||{})};
  for(const name of index)Object.defineProperty(merged,name,{value:granular[settingStorageKey(name)],enumerable:true,configurable:true,writable:true});
  // Update the index cache only if the caller later accepts this projection.
  return {result:{...first,...(Object.hasOwn(first,"settings")||index.length?{settings:merged}:{})},index};
}
async function storageGet(keys, attempt=0) {
  if (!(Array.isArray(keys) && keys.length === 1 && keys[0] === "settings")) return dsqReadStorageUnshared(keys);
  // Share only an outstanding exact settings read. Never retain saved bot lists,
  // metadata, account records or a completed settings snapshot in the worker.
  let job = dsqSettingsReadInFlight;
  if (!job) {
    job = { epoch: dsqSettingsReadEpoch, joins: 0, started: performance.now() };
    dsqSettingsReadInFlight = job;
    job.promise = dsqReadSharedSettingsProjection().finally(() => {
      if (dsqSettingsReadInFlight === job) dsqSettingsReadInFlight = null;
      if (job.joins) qolBackgroundTrace("storage", "shared-settings-read", { action: "coalesced", requests: job.joins + 1, avoidedLogicalReads: job.joins, durationMs: Math.round(performance.now() - job.started) });
    });
  } else job.joins++;
  const {result,index} = await job.promise;
  // A second invalidation also rejects: never return a knowingly stale projection.
  if(job.epoch!==dsqSettingsReadEpoch){if(attempt>=2)throw Error("Settings changed during hydration");return storageGet(keys,attempt+1);}
  granularSettingsIndexCache=new Set(index);
  return typeof structuredClone === "function" ? structuredClone(result) : JSON.parse(JSON.stringify(result));
}
async function dsqReadStorageUnshared(keys) {
  const largeKeys = largeStorageRequestedKeys(keys);
  let largeData = {};
  if (largeKeys.length) {
    try { largeData = await getLargeStorageValues(keys); } catch {}
  }

  const localKeys = largeStorageLocalKeys(keys);
  const requested = typeof localKeys === "string" ? [localKeys] : (Array.isArray(localKeys) ? localKeys : null);
  const wantsSettings = keys == null || requested?.includes("settings");
  const firstKeys = !wantsSettings || localKeys == null ? localKeys : [...new Set([...(requested || []), GRANULAR_SETTINGS_INDEX_KEY, GRANULAR_SETTINGS_MIGRATION_KEY])];
  const first = await new Promise(resolve => chrome.storage.local.get(firstKeys, resolve));
  const result = first || {};
  if (wantsSettings) {
    const index = [...new Set([...(Array.isArray(result[GRANULAR_SETTINGS_INDEX_KEY]) ? result[GRANULAR_SETTINGS_INDEX_KEY] : []).map(name => String(name || "").trim()).filter(Boolean), ...await dsqSettingsObservedNames()])];
    granularSettingsIndexCache = new Set(index);
    const granular = localKeys == null || !index.length
      ? result
      : await new Promise(resolve => chrome.storage.local.get(index.map(settingStorageKey), resolve));
    const hadLegacy = result.settings && typeof result.settings === "object";
    const merged = hadLegacy ? { ...result.settings } : {};
    let found = false;
    for (const name of index) {
      const key = settingStorageKey(name);
      if (!Object.prototype.hasOwnProperty.call(granular || {}, key)) continue;
      merged[name] = granular[key];
      found = true;
    }
    if (hadLegacy || found) result.settings = merged;
    else delete result.settings;
  }
  return { ...result, ...largeData };
}

async function storageSet(values) {
  const payload = values && typeof values === "object" ? { ...values } : {};
  const largePayload = {};
  for (const key of LARGE_STORAGE_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(payload, key)) continue;
    largePayload[key] = payload[key];
    delete payload[key];
  }
  if (Object.keys(largePayload).length) await setLargeStorageValues(largePayload);
  if (payload.settings && typeof payload.settings === "object") {
    const settings = payload.settings;
    delete payload.settings;
    const latest = await dsqReadSettingsPart([GRANULAR_SETTINGS_INDEX_KEY]);
    if (Object.hasOwn(latest, GRANULAR_SETTINGS_INDEX_KEY) && !Array.isArray(latest[GRANULAR_SETTINGS_INDEX_KEY])) return false;
    const previousIndex = latest[GRANULAR_SETTINGS_INDEX_KEY] || [];
    granularSettingsIndexCache = new Set([...previousIndex, ...await dsqSettingsObservedNames()]);
    let indexChanged = granularSettingsIndexCache.size !== previousIndex.length;
    for (const [name, value] of Object.entries(settings)) {
      payload[settingStorageKey(name)] = value;
      if (!granularSettingsIndexCache.has(name)) { granularSettingsIndexCache.add(name); indexChanged = true; }
    }
    if (indexChanged) payload[GRANULAR_SETTINGS_INDEX_KEY] = [...granularSettingsIndexCache].sort();
    payload[GRANULAR_SETTINGS_MIGRATION_KEY] = true;
    payload[GRANULAR_SETTINGS_REVISION_KEY] = Date.now();
  }
  if (!Object.keys(payload).length) return true;
  const settingsTouched = dsqSettingsKeysChanged(Object.keys(payload));
  if (settingsTouched) dsqInvalidateSharedSettingsRead();
  return new Promise(resolve => chrome.storage.local.set(payload, () => {
    if (settingsTouched) dsqInvalidateSharedSettingsRead();
    resolve(!chrome.runtime.lastError);
  }));
}

function botStatusDeltaEntries(value) {
  const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const out = {};
  for (const [rawId, rawEntry] of Object.entries(source)) {
    const id = String(rawId || "").trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) continue;
    if (!rawEntry || typeof rawEntry !== "object" || Array.isArray(rawEntry)) continue;
    out[id] = rawEntry;
  }
  return out;
}

function persistBotStatusDelta(message = {}) {
  const availabilityUpdates = botStatusDeltaEntries(message.availabilityUpdates);
  const archiveUpdates = botStatusDeltaEntries(message.archiveUpdates);
  const availabilityIds = Object.keys(availabilityUpdates);
  const archiveIds = Object.keys(archiveUpdates);

  if (!availabilityIds.length && !archiveIds.length) {
    return Promise.resolve({ ok: true, availability: 0, archive: 0 });
  }

  botStatusPersistQueue = botStatusPersistQueue.catch(() => null).then(async () => {
    try {
      // v0.2.29: per-bot IDB writes. A one-bot Bot Status result no longer
      // clones and rewrites the complete archive/availability objects.
      if (availabilityIds.length && message.feedbackPreflight === true) {
        const previous = await readLargeStorageRecords("botAvailability", availabilityIds, { strict: true });
        const newEntries = {};
        for (const id of availabilityIds) {
          // Do not replace or downgrade a Bot Status record (including evidence,
          // snapshots and history) with a recommendation API preflight.
          if (previous[id]) continue;
          const row = availabilityUpdates[id];
          // A missing API character alone is not a confirmed deletion.
          newEntries[id] = { ...row, status: row.status === "available" ? "available" : "unknown" };
        }
        if (Object.keys(newEntries).length) await mergeLargeStorageEntries("botAvailability", newEntries);
      } else if (availabilityIds.length) await mergeLargeStorageEntries("botAvailability", availabilityUpdates);
      if (archiveIds.length) await mergeLargeStorageEntries("botArchive", archiveUpdates);
      return { ok: true, availability: availabilityIds.length, archive: archiveIds.length };
    } catch (error) {
      return {
        ok: false,
        error: error?.message || String(error),
        availability: availabilityIds.length,
        archive: archiveIds.length
      };
    }
  });

  return botStatusPersistQueue;
}


// Chat export pages live in a separate extension-origin database. The page and
// its cursor are committed in the same transaction; no chat text goes into sync,
// chrome.storage.local, or diagnostic events.
let dsqChatExportDatabase = null;
const dsqChatExportProtectedTabs = new Map();
function dsqChatExportTabProtected(tab) {
  const row = dsqChatExportProtectedTabs.get(Number(tab?.id));
  if (!row) return false;
  const route=dsqExportRoute(tab?.url);
  if (row.until < Date.now() || !route||route.origin!==row.origin||'/chat/'+route.bot+'/'+route.conv!==row.path) {
    dsqChatExportProtectedTabs.delete(Number(tab?.id)); return false;
  }
  return true;
}
function dsqOpenChatExportDatabase() {
  if (!dsqChatExportDatabase) dsqChatExportDatabase = new Promise((resolve, reject) => {
    const r = indexedDB.open('dsq-chat-export-checkpoints-v1', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('jobs');
      r.result.createObjectStore('pages');
    };
    r.onsuccess = () => {
      const db = r.result;
      db.onversionchange = () => { db.close(); dsqChatExportDatabase = null; };
      resolve(db);
    };
    r.onerror = () => reject(r.error || Error('Could not open export checkpoints'));
    r.onblocked = () => reject(Error('Export checkpoint database is blocked'));
  }).catch(error => { dsqChatExportDatabase = null; throw error; });
  return dsqChatExportDatabase;
}
// Browser-owned tab URL plus a challenge to its *current* top frame. A
// MessageSender URL can describe the initial document rather than the SPA
// conversation. A document-local capability never enters page DOM or logs.
const dsqExportUuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
function dsqExportRoute(raw) {
  try {
    const url=new URL(raw||'');
    if(url.protocol!=='https:'||!['spicychat.ai','www.spicychat.ai'].includes(url.hostname)||url.port||url.username||url.password)return null;
    const parts=url.pathname.split('/').filter(Boolean);
    if(parts.length&&/^[a-z]{2}(?:-[a-z]{2})?$/i.test(parts[0]))parts.shift();
    const valid=parts[0]==='chat'&&dsqExportUuid.test(parts[1]||'')&&(parts.length===2||parts.length===3&&dsqExportUuid.test(parts[2]||''));
    return {origin:url.origin,shape:valid?(parts.length===3?'saved-chat':'bot-chat'):parts[0]==='chats'?'chat-list':'other',bot:valid?parts[1].toLowerCase():'',conv:valid&&parts.length===3?parts[2].toLowerCase():''};
  }catch{return null;}
}
function dsqExportBindingError(reason, evidence={}) {
  // The trace contains only bounded categorical values, never the request
  // object, URL, account scope, conversation ID or document capability.
  try{qolBackgroundTrace('checkpoint-preflight','chat-export',{outcome:'rejected',reason,...evidence},{critical:true});}catch{}
  const error=Error('Open the exact saved conversation on the verified account to access its export checkpoint. Reload the current chat if its route or session recently changed.');
  error.code='checkpoint-route-mismatch';error.bindingReason=reason;return error;
}
function dsqProbeExportDocument(tabId, message) {
  return new Promise(resolve=>{
    let settled=false;
    const finish=value=>{if(settled)return;settled=true;clearTimeout(timer);resolve(value);};
    const timer=setTimeout(()=>finish(null),10000);
    try{const pending=chrome.tabs.sendMessage(tabId,message,{frameId:0},response=>finish(chrome.runtime.lastError?null:response||null));if(pending?.then)pending.then(response=>finish(response||null),()=>finish(null));}catch{finish(null);}
  });
}
async function dsqChatExportScope(sender,message) {
  const frame=dsqExportRoute(sender?.url), reportedTab=dsqExportRoute(sender?.tab?.url);
  const evidence={senderShape:frame?.shape||'untrusted',reportedTabShape:reportedTab?.shape||'unavailable',lifecycle:['active','prerender','cached','pending_deletion'].includes(sender?.documentLifecycle)?sender.documentLifecycle:'unavailable',topFrame:sender?.frameId===0,documentIdentityPresent:typeof sender?.documentId==='string'};
  const reject=reason=>{throw dsqExportBindingError(reason,evidence);};
  const bot=String(message.characterId||'').toLowerCase(),conv=String(message.conversationId||'').toLowerCase(),tabId=sender?.tab?.id,binding=message.binding;
  if(sender?.id!==chrome.runtime.id)reject('extension-identity');
  if(sender.frameId!==0)reject('not-top-frame');
  if(sender.documentLifecycle&&sender.documentLifecycle!=='active')reject('inactive-document');
  if(!Number.isInteger(tabId)||tabId<0)reject('tab-unavailable');
  if(!dsqExportUuid.test(bot)||!dsqExportUuid.test(conv))reject('invalid-conversation');
  if(!frame||(sender.origin&&sender.origin!==frame.origin)||(sender.tab.url&&(!reportedTab||reportedTab.origin!==frame.origin)))reject('untrusted-origin');
  if(!binding||!dsqExportUuid.test(binding.documentNonce||'')||binding.operationNonce!=null&&!dsqExportUuid.test(binding.operationNonce)||!Number.isSafeInteger(binding.routeEpoch)||binding.routeEpoch<0||! /^[a-f0-9]{64}$/.test(binding.accountScope||''))reject('binding-unavailable');
  const exact=r=>r?.origin===frame.origin&&r.bot===bot&&r.conv===conv;
  const live=await tabsGet(tabId),current=dsqExportRoute(live?.url);
  evidence.currentTabShape=current?.shape||'unavailable';evidence.senderRouteExact=exact(frame);evidence.reportedTabRouteExact=exact(reportedTab);
  if(!live||live.id!==tabId||live.discarded===true)reject('current-tab-unavailable');
  if(!exact(current))reject('current-route-mismatch');
  if(live.pendingUrl&&!exact(dsqExportRoute(live.pendingUrl)))reject('navigation-pending');
  // Target frame 0, NOT the potentially stale MessageSender document. The
  // current content document must possess the exact initiating nonce and
  // still have the same route epoch and observed native-account scope.
  const proof=await dsqProbeExportDocument(tabId,{type:'DS_CHAT_EXPORT_BINDING_PROBE',characterId:bot,conversationId:conv,binding});
  if(proof?.ok!==true)reject(['document-mismatch','route-changed','account-changed','account-unavailable','inactive-document'].includes(proof?.reason)?proof.reason:'document-unconfirmed');
  const after=await tabsGet(tabId);
  if(!after||after.id!==tabId||after.discarded===true||!exact(dsqExportRoute(after.url))||after.pendingUrl&&!exact(dsqExportRoute(after.pendingUrl)))reject('route-changed-after-probe');
  return {key:bot+':'+conv,path:'/chat/'+bot+'/'+conv,tabId,origin:frame.origin,accountScope:binding.accountScope,documentNonce:binding.documentNonce,operationNonce:binding.operationNonce||binding.documentNonce,routeEpoch:binding.routeEpoch};
}
function dsqExportAssertOwner(job,scope){
  if(job?.accountScope&&job.accountScope!==scope.accountScope)throw dsqExportBindingError('saved-account-mismatch');
}
function dsqExportPublicResult(result){
  if(!result)return result;
  const out={...result};
  for(const key of ['job','recovery'])if(out[key]){const {accountScope,...visible}=out[key];out[key]=visible;}
  return out;
}
// Settings maintenance is authorized independently of the conversation route.
// The reviewed snapshot is kept in worker memory, never returned with IDs/text.
let dsqChatExportClearReview = null;
function dsqChatExportMaintenance(message, sender) {
  if (sender?.id !== chrome.runtime.id || String(sender?.url || '').split(/[?#]/,1)[0] !== chrome.runtime.getURL('options.html') || (sender.frameId != null && sender.frameId !== 0)) throw Error('Export maintenance is available only from QoL Settings.');
  const active = () => [...dsqChatExportProtectedTabs.values()].some(row => row.until > Date.now());
  return dsqOpenChatExportDatabase().then(db => new Promise((resolve,reject) => {
    const clearing = message.action === 'settings-clear';
    const tx = db.transaction(['jobs','pages'], clearing ? 'readwrite' : 'readonly');
    const jobs = tx.objectStore('jobs'), pages = tx.objectStore('pages');
    let result, failure;
    const abort = error => { failure=error; try{tx.abort();}catch{} };
    tx.oncomplete=()=>resolve({ok:true,...result});
    tx.onabort=tx.onerror=()=>reject(failure||tx.error||Error('Export maintenance transaction failed'));
    const keys=jobs.getAllKeys(), rows=jobs.getAll(), pageCount=pages.count();
    let ready=0;
    const finish=()=>{
      if(++ready!==3)return;
      try{
        const values=rows.result||[], ids=keys.result||[];
        const signature=JSON.stringify(ids.map((key,i)=>[key,values[i]?.jobId,values[i]?.revision]));
        const staged=values.filter((row,i)=>String(ids[i]).endsWith(':recovery')),saved=values.filter((row,i)=>!String(ids[i]).endsWith(':recovery'));
        const counts={captures:saved.length,recoveryStages:staged.length,recoveryRows:staged.reduce((n,row)=>n+Math.max(0,Number(row.rawUniqueCount)||0),0),pages:pageCount.result,messages:saved.reduce((n,row)=>n+Math.max(0,Number(row.rawUniqueCount)||0),0)};
        // A recent unfinished job may have survived a worker restart. Require
        // the user to stop it first, or wait until its short lease expires.
        const running=active()||values.some(row=>row.reason==='fetching'&&Date.now()-Number(row.checkpointAt||0)<300000);
        if(!clearing){
          const token=crypto.randomUUID();dsqChatExportClearReview={token,signature,pages:counts.pages,until:Date.now()+120000};
          result={...counts,token,active:running};return;
        }
        const review=dsqChatExportClearReview;
        if(!review||message.token!==review.token||review.until<Date.now()||review.signature!==signature||review.pages!==counts.pages)throw Error('Saved exports changed or review expired. Check saved exports again.');
        if(running)throw Error('An export may still be active. Pause fetching or finish the download before clearing; retry after the protection window if necessary.');
        // Both stores are cleared atomically. No other database is touched.
        pages.clear();jobs.clear();dsqChatExportClearReview=null;result={cleared:true,...counts};
      }catch(error){abort(error);}
    };
    keys.onsuccess=finish;rows.onsuccess=finish;pageCount.onsuccess=finish;
  }));
}
// A replacement scan is a separate, unpublished job. Its page namespace is
// immutable after promotion, so even a huge verified replacement can be made
// current by a single pointer update instead of copying every transcript row.
const DSQ_EXPORT_RECOVERY_MAX_PAGES=10000, DSQ_EXPORT_RECOVERY_MAX_BYTES=512*1024*1024;
function dsqExportPageKey(scope,job) { return job?.branchStorage===true ? `${scope.key}:branch:${job.jobId}` : scope.key; }
function dsqExportRecoveryKey(scope) { return `${scope.key}:recovery`; }
function dsqExportPageRange(key) { return IDBKeyRange.bound([key,0],[key,Number.MAX_SAFE_INTEGER]); }
function dsqExportDiscardRecovery(scope,jobs,pages,done=()=>{}) {
  const key=dsqExportRecoveryKey(scope),read=jobs.get(key);
  read.onsuccess=()=>{
    const stage=read.result;
    if(stage?.accountScope&&stage.accountScope!==scope.accountScope){try{jobs.transaction.abort();}catch{}return;}
    if(stage){pages.delete(dsqExportPageRange(dsqExportPageKey(scope,stage)));jobs.delete(key);}
    done();
  };
}
function dsqExportRecoveryPageEvidence(page,stage) {
  if(!Array.isArray(page?.rawIds)||!page.rawIds.length||page.rawIds.length>10000||!Array.isArray(page.messages)||!Array.isArray(page.linkEvidence)||page.rawRows!==page.rawIds.length||page.cursorBefore!==stage.cursor||page.cursorAfter!==page.rawIds.at(-1)||page.cursorAfter===stage.cursor||page.duplicates||page.missing||page.chainBreaks)throw Error('Invalid recovery page');
  const ids=new Set(page.rawIds),links=new Map(page.linkEvidence),active=new Set();
  if(ids.size!==page.rawIds.length||ids.has(stage.cursor)||links.size!==page.linkEvidence.length||[...links.keys()].some(id=>!ids.has(id))||(stage.pages&&[...stage.firstIds,...(stage.cursorHistory||[])].some(id=>ids.has(id))))throw Error('Repeated recovery ID or invalid link evidence');
  let expected=stage.lastExpectedPrev||'',checked=0,raw=stage.rawUniqueCount||0,standard=0;
  for(const id of page.rawIds){
    if(typeof id!=='string'||!id||(raw&&expected!==id))throw Error('Recovery previous-message link contradicts the chain');
    if(raw)checked++;
    raw++;expected=String(links.get(id)||'');
  }
  if(page.linksChecked!==checked)throw Error('Recovery link count mismatch');
  if(!stage.pages&&(JSON.stringify(page.rawIds)!==JSON.stringify(stage.firstIds)||JSON.stringify(page.rawIds.map(id=>links.has(id)?String(links.get(id)||''):null))!==JSON.stringify(stage.headLinks)))throw Error('Recovery head changed before the first page was saved');
  for(const row of page.messages){if(!ids.has(row.id)||active.has(row.id))throw Error('Invalid recovery message identity');active.add(row.id);if(['user','human','bot','assistant','character'].includes(row.role))standard++;}
  const count=Number(page.lastReportedCount||0);
  if(!Number.isSafeInteger(count)||count<0||(count&&stage.lastReportedCount&&count!==stage.lastReportedCount))throw Error('Conversation count changed during recovery');
  return {rawUniqueCount:raw,linksChecked:(stage.linksChecked||0)+checked,lastExpectedPrev:expected,lastHasLink:links.has(page.cursorAfter),cursor:page.cursorAfter,allActiveCount:(stage.allActiveCount||0)+active.size,standardCount:(stage.standardCount||0)+standard,lastReportedCount:count||stage.lastReportedCount||0};
}
// Read-only staged graph audit. Retain identities/links, never message bodies,
// in the worker; only aggregate counters and page/row positions leave it.
function dsqCreateRecoveryAudit(stage) {
  const nodes=new Map(), MAX_IDS=500000;
  const report={schemaVersion:1,pagesExpected:stage.pages,pagesRead:0,rawRows:0,identityRows:0,uniqueIdentities:0,verifiedActiveChainLength:0,orderedVerifiedPrefix:0,activeExportRows:0,duplicateIdentities:0,conflictingDuplicates:0,missingIdentities:0,missingLinkEvidence:0,missingParents:0,pendingTailParent:0,cycles:0,cycleIdentities:0,disconnectedIdentities:0,explicitRoots:0,earlyRoots:0,paginationGaps:0,cursorConflicts:0,adjacencyConflicts:0,invalidPageEvidence:0,metadataConflicts:0,firstIssuePage:0,firstIssueRow:0,firstIssueKind:'none',auditComplete:true};
  let lastPage=0, previous='', previousParent=null, prefix=true,head='',linksChecked=0,standard=0;
  const issue=(kind,page,row=0)=>{if(report.firstIssueKind==='none'){report.firstIssueKind=kind;report.firstIssuePage=page;report.firstIssueRow=row;}};
  const add=(pageNo,page)=>{
    if(nodes.size+(Array.isArray(page?.rawIds)?page.rawIds.length:0)>MAX_IDS){report.auditComplete=false;issue('audit-identity-budget',pageNo);return false;}
    report.pagesRead++;
    if(pageNo!==lastPage+1){report.paginationGaps+=Math.max(1,pageNo-lastPage-1);issue('missing-page',pageNo);prefix=false;}
    lastPage=pageNo;
    if(page?.jobId!==stage.jobId||!Array.isArray(page.rawIds)||!Array.isArray(page.linkEvidence)||!Array.isArray(page.messages)||!page.rawIds.length||page.rawIds.length>10000){report.invalidPageEvidence++;issue('invalid-page',pageNo);prefix=false;return true;}
    const ids=page.rawIds, idSet=new Set(ids), links=new Map();
    report.rawRows+=Number.isSafeInteger(page.rawRows)&&page.rawRows>=0?page.rawRows:ids.length;
    report.identityRows+=ids.length;
    if(page.rawRows!==ids.length||page.duplicates||page.missing||page.chainBreaks){report.invalidPageEvidence++;issue('page-count-or-link-flags',pageNo);prefix=false;}
    for(const pair of page.linkEvidence){
      if(!Array.isArray(pair)||pair.length!==2||typeof pair[0]!=='string'||!idSet.has(pair[0])||typeof pair[1]!=='string'){report.invalidPageEvidence++;issue('invalid-link-evidence',pageNo);continue;}
      if(links.has(pair[0])){report.invalidPageEvidence++;if(links.get(pair[0])!==pair[1])report.conflictingDuplicates++;issue('duplicate-link-evidence',pageNo);}
      else links.set(pair[0],pair[1]);
    }
    if(page.cursorBefore!==previous||page.cursorAfter!==ids.at(-1)||page.cursorAfter===page.cursorBefore){report.cursorConflicts++;issue('cursor-conflict',pageNo);prefix=false;}
    if(pageNo===1&&(JSON.stringify(ids)!==JSON.stringify(stage.firstIds)||JSON.stringify(ids.map(id=>links.has(id)?links.get(id):null))!==JSON.stringify(stage.headLinks))){report.metadataConflicts++;issue('head-evidence-conflict',pageNo);prefix=false;}
    let pageChecks=0;
    for(let i=0;i<ids.length;i++){
      const id=ids[i],parent=links.has(id)?links.get(id):null;
      if(typeof id!=='string'||!id){report.missingIdentities++;issue('missing-identity',pageNo,i+1);prefix=false;continue;}
      if(!head)head=id;
      if(previous){
        if(previousParent===id){linksChecked++;pageChecks++;}
        else{report.adjacencyConflicts++;if(previousParent==='')report.earlyRoots++;issue(previousParent===null?'missing-previous-link':previousParent===''?'root-before-end':'previous-link-mismatch',pageNo,i+1);prefix=false;}
      }
      if(parent===null)report.missingLinkEvidence++;
      if(parent==='')report.explicitRoots++;
      const existing=nodes.get(id);
      if(existing){report.duplicateIdentities++;if(existing.parent!==parent){existing.conflict=true;report.conflictingDuplicates++;}issue('duplicate-identity',pageNo,i+1);prefix=false;}
      else nodes.set(id,{parent,conflict:false,visited:0,head:false});
      if(prefix)report.orderedVerifiedPrefix++;
      previous=id;previousParent=parent;
    }
    if(page.linksChecked!==pageChecks){report.metadataConflicts++;issue('page-link-count-mismatch',pageNo);}
    const active=new Set();for(const row of page.messages){if(!row||!idSet.has(row.id)||active.has(row.id)){report.invalidPageEvidence++;issue('active-row-identity-conflict',pageNo);continue;}active.add(row.id);if(['user','human','bot','assistant','character'].includes(row.role))standard++;}
    report.activeExportRows+=active.size;
    if(page.lastReportedCount&&stage.lastReportedCount&&page.lastReportedCount!==stage.lastReportedCount){report.metadataConflicts++;issue('reported-count-conflict',pageNo);}
    return true;
  };
  const finish=()=>{
    report.uniqueIdentities=nodes.size;
    if(report.auditComplete){
      if(lastPage<stage.pages){report.paginationGaps+=stage.pages-lastPage;issue('missing-tail-pages',lastPage+1);}
      if(lastPage>stage.pages||report.identityRows!==stage.rawUniqueCount||report.rawRows!==stage.rawUniqueCount||linksChecked!==stage.linksChecked||report.activeExportRows!==stage.allActiveCount||standard!==stage.standardCount||previous!==stage.cursor||String(previousParent||'')!==stage.lastExpectedPrev||!!(previousParent!==null)!==stage.lastHasLink){report.metadataConflicts++;issue('stage-metadata-mismatch',lastPage);}
    }
    // Walk the head-reachable graph and all remaining components in linear time.
    let id=stage.firstIds?.[0]||head,headTerminal='no-head';
    while(id&&nodes.has(id)){
      const n=nodes.get(id);if(n.conflict){headTerminal='conflicting-identity';break;}if(n.head){headTerminal='cycle';break;}
      n.head=true;report.verifiedActiveChainLength++;
      if(n.parent===null){headTerminal='missing-root-evidence';break;}
      if(n.parent===''){headTerminal='explicit-root';break;}
      id=n.parent;headTerminal=nodes.has(id)?'linked':'missing-parent';
    }
    for(const [key,n] of nodes){
      if(!n.head)report.disconnectedIdentities++;
      if(n.parent&&!nodes.has(n.parent)){if(key===previous)report.pendingTailParent++;else report.missingParents++;}
      if(n.visited)continue;
      let cur=key;while(cur&&nodes.has(cur)&&!nodes.get(cur).visited){const x=nodes.get(cur);x.visited=1;cur=x.conflict?null:x.parent;}
      if(cur&&nodes.get(cur)?.visited===1){report.cycles++;let c=cur;do{report.cycleIdentities++;c=nodes.get(c).parent;}while(c!==cur&&nodes.has(c));}
      cur=key;while(cur&&nodes.get(cur)?.visited===1){const x=nodes.get(cur);x.visited=2;cur=x.conflict?null:x.parent;}
    }
    report.rootStatus=headTerminal;
    report.verifiedLinks=linksChecked;
    const structural=report.duplicateIdentities+report.conflictingDuplicates+report.missingIdentities+report.missingParents+report.cycles+report.disconnectedIdentities+report.earlyRoots+report.paginationGaps+report.cursorConflicts+report.adjacencyConflicts+report.invalidPageEvidence+report.metadataConflicts;
    report.structuralIssues=structural;
    report.repairAssessment=!report.auditComplete?'audit-incomplete':structural?'local-structural-review-required':!nodes.size?'empty-stage':headTerminal==='explicit-root'?'root-ready-for-existing-validation':headTerminal==='missing-parent'?'retry-saved-boundary':headTerminal==='missing-root-evidence'?'verify-end-at-saved-boundary':'local-structural-review-required';
    report.canResume=report.auditComplete&&!structural&&(nodes.size===0||['explicit-root','missing-parent','missing-root-evidence'].includes(headTerminal));
    return report;
  };
  return {add,finish};
}
function dsqExportRecoveryOperation(message,scope,old,jobs,pages,respond,abort) {
  const key=dsqExportRecoveryKey(scope), action=message.action,req=jobs.get(key);
  req.onsuccess=()=>{try{
    const stage=req.result||null;
    dsqExportAssertOwner(stage,scope);
    const baseMatches=!!old&&old.jobId===message.jobId&&old.revision===message.revision;
    const current=stage&&old&&stage.baseJobId===old.jobId&&stage.baseRevision===old.revision;
    if(!baseMatches)throw Error('Saved capture changed; reopen Export before continuing recovery');
    if(action==='recovery-get'){respond({recovery:stage,baseMatches:!!current});return;}
    if(action==='recovery-begin'){
      const firstIds=message.firstIds,headLinks=message.headLinks,limit=Number(message.limit),count=Number(message.expectedCount||0);
      if(!Array.isArray(firstIds)||!firstIds.length||firstIds.length>10000||firstIds.some(id=>typeof id!=='string'||!id)||new Set(firstIds).size!==firstIds.length||!Array.isArray(headLinks)||headLinks.length!==firstIds.length||headLinks.some(link=>link!==null&&typeof link!=='string')||!Number.isInteger(limit)||limit<1||limit>200||!Number.isSafeInteger(count)||count<0)throw Error('Invalid recovery head');
      if(!message.restart&&current&&stage.limit===limit&&JSON.stringify(stage.firstIds)===JSON.stringify(firstIds)&&JSON.stringify(stage.headLinks)===JSON.stringify(headLinks)&&(!count||!stage.lastReportedCount||count===stage.lastReportedCount)){respond({recovery:stage,resumed:true});return;}
      // An obsolete unpublished stage may be replaced only against its exact
      // revision, with an independently complete active backup left untouched.
      if(stage){
        const changed=JSON.stringify(stage.firstIds)!==JSON.stringify(firstIds)||JSON.stringify(stage.headLinks)!==JSON.stringify(headLinks)||!!(count&&stage.lastReportedCount&&count!==stage.lastReportedCount);
        const activeComplete=old.complete===true&&!old.headChanged&&!old.countChanged&&!old.missingRawIds&&!old.duplicateRawRows&&!old.chainBreaks&&!old.incrementalSnapshot&&Number(old.rawUniqueCount)>0&&Number(old.linksChecked)===Number(old.rawUniqueCount)-1&&['api-chain-start','api-exhausted'].includes(old.reason)&&!old.lastExpectedPrev&&!old.checkpointWriteUnconfirmed&&!old.cancelled&&!Number(old.mountedEvidence?.missing||0)&&old.mountedEvidence?.orderMatches!==false;
        const replaceObsolete=message.obsoleteHead===true&&current&&activeComplete&&changed&&stage.limit===limit&&stage.branchStorage===true&&stage.jobId!==old.jobId;
        if(message.restart!==true||stage.jobId!==message.priorRecoveryId||stage.revision!==message.priorRecoveryRevision||((stage.pages||stage.rawUniqueCount)&&!replaceObsolete))throw Error('Recovery head or base changed; staged recovery and previous capture retained.');
        pages.delete(dsqExportPageRange(dsqExportPageKey(scope,stage)));
      }
      const next={jobId:crypto.randomUUID(),branchStorage:true,baseJobId:old.jobId,baseRevision:old.revision,revision:0,pages:0,rawUniqueCount:0,linksChecked:0,lastExpectedPrev:'',lastHasLink:false,cursor:'',firstIds,headLinks,cursorHistory:[],headIds:firstIds.slice(0,20),limit,expectedCount:count,lastReportedCount:count,allActiveCount:0,standardCount:0,bytes:0,reason:'branch-recovery',checkpointAt:Date.now(),persona:message.persona?{name:String(message.persona.name||'').slice(0,2000),avatar_url:String(message.persona.avatar_url||'').slice(0,4000)}:null};
      jobs.put({...next,accountScope:scope.accountScope},key);respond({recovery:next,restarted:!!stage});return;
    }
    if(!stage||stage.jobId!==message.recoveryId||stage.revision!==message.recoveryRevision||(!current&&action!=='recovery-audit'))throw Error('Recovery stage changed; reopen Export');
    const pageKey=dsqExportPageKey(scope,stage);
    if(action==='recovery-audit'){
      const audit=dsqCreateRecoveryAudit(stage), scan=pages.openCursor(dsqExportPageRange(pageKey));
      scan.onsuccess=()=>{try{const cursor=scan.result;if(!cursor||!audit.add(cursor.key[1],cursor.value)){const report=audit.finish();report.baseMatches=!!current;if(!current){report.canResume=false;report.repairAssessment='previous-capture-revision-changed';}respond({audit:report});return;}cursor.continue();}catch(error){abort(error);}};
      return;
    }
    if(action==='recovery-commit'){
      const page=message.page,bytes=new TextEncoder().encode(JSON.stringify(page)).length;
      if(stage.pages>=DSQ_EXPORT_RECOVERY_MAX_PAGES||bytes>8*1024*1024||stage.bytes+bytes>DSQ_EXPORT_RECOVERY_MAX_BYTES)throw Error('Recovery storage safety limit reached; previous capture retained');
      const evidence=dsqExportRecoveryPageEvidence(page,stage);
      const next={...stage,...evidence,revision:stage.revision+1,pages:stage.pages+1,cursorHistory:[...(stage.cursorHistory||[]),evidence.cursor],bytes:stage.bytes+bytes,checkpointAt:Date.now()};
      const commit=()=>{pages.add({...page,jobId:stage.jobId},[pageKey,next.pages]);jobs.put({...next,accountScope:scope.accountScope},key);respond({recovery:next});};
      if(message.graphRepair===true){
        // Graph repair may select a different cursor than response list order.
        // Check every selected identity and its pending parent against the
        // entire existing stage before committing, in the same transaction.
        const wanted=new Set(page.rawIds);if(evidence.lastExpectedPrev)wanted.add(evidence.lastExpectedPrev);
        const scan=pages.openCursor(dsqExportPageRange(pageKey));let scanned=0;
        scan.onsuccess=()=>{try{const c=scan.result;
          if(!c){if(scanned!==stage.pages)throw Error('Graph repair stage page count changed');commit();return;}
          if(c.key[1]!==++scanned||c.value?.jobId!==stage.jobId||!Array.isArray(c.value.rawIds))throw Error('Graph repair stage page missing or inconsistent');
          if(c.value.rawIds.some(id=>wanted.has(id)))throw Error('Graph repair overlaps saved identities; previous capture and stage retained');
          c.continue();
        }catch(error){abort(error);}};
        return;
      }
      commit();return;
    }
    if(action!=='recovery-finish')throw Error('Unknown recovery operation');
    // Only a verified root (or the exact old terminal root on an empty API
    // response) permits promotion. Revalidate the entire staged ID chain in
    // the same transaction, one page at a time; never load all message bodies.
    if(!stage.pages||stage.lastExpectedPrev||stage.linksChecked!==stage.rawUniqueCount-1||!['api-chain-start','api-exhausted'].includes(message.reason)||message.reason==='api-chain-start'&&!stage.lastHasLink||message.reason==='api-exhausted'&&stage.lastHasLink)throw Error('Recovery has not reached a verified root');
    const mounted=message.mountedIds;
    if(!Array.isArray(mounted)||mounted.length>1000000||mounted.some(id=>typeof id!=='string'||!id)||new Set(mounted).size!==mounted.length)throw Error('Invalid mounted message evidence');
    const wanted=new Set(mounted),matched=[],seen=new Set();let pageNo=0,previous='',expected='',raw=0,active=0,standard=0,lastHasLink=false;
    const publish=()=>{
      if(pageNo!==stage.pages||raw!==stage.rawUniqueCount||active!==stage.allActiveCount||standard!==stage.standardCount||previous!==stage.cursor||expected||lastHasLink!==stage.lastHasLink)throw Error('Recovery totals or root changed');
      matched.reverse();const missing=mounted.length-matched.length,orderMatches=!missing&&matched.every((id,i)=>id===mounted[i]);
      if(mounted.length&&!orderMatches)throw Error('Fresh API history still disagrees with the mounted conversation; previous capture retained');
      const timing=message.timings||{},numeric=k=>Math.max(0,Math.min(Number.MAX_SAFE_INTEGER,Number(timing[k])||0));
      const next={jobId:stage.jobId,branchStorage:true,revision:old.revision+1,pages:stage.pages,limit:stage.limit,cursor:'',reason:message.reason,rootEvidence:message.reason==='api-chain-start'?'explicit-root':'saved-root-matched',expectedCount:stage.expectedCount||stage.lastReportedCount,lastReportedCount:stage.lastReportedCount,rawUniqueCount:raw,rawRowsSeen:raw,duplicateRawRows:0,missingRawIds:0,chainBreaks:0,linksChecked:stage.linksChecked,lastExpectedPrev:'',headIds:stage.headIds,persona:stage.persona,countChanged:false,headChanged:false,allActiveCount:active,standardCount:standard,checkpointAt:Date.now(),lastRequestAt:Date.now(),elapsedMs:numeric('elapsedMs'),requestMs:numeric('requestMs'),networkMs:numeric('networkMs'),retries:numeric('retries'),authRefreshes:numeric('authRefreshes'),chainVerificationCpuMs:numeric('chainVerificationCpuMs'),originalRetrievalMs:null,retrievalElapsedMs:null,options:message.options,automaticRefresh:true,branchRecovered:true,complete:true,mountedEvidence:mounted.length?{status:'matched',checked:mounted.length,missing:0,orderMatches:true}:{status:'not-checked'}};
      // Old active namespace and the recovery record are removed atomically;
      // the new active job points to the already written staged pages.
      pages.delete(dsqExportPageRange(dsqExportPageKey(scope,old)));jobs.put({...next,accountScope:scope.accountScope},scope.key);jobs.delete(key);respond({job:next});
    };
    const finish=()=>{
      if(message.reason==='api-chain-start'){publish();return;}
      if(!['api-chain-start','api-exhausted'].includes(old.reason))throw Error('Saved root unavailable');
      const read=pages.get([dsqExportPageKey(scope,old),old.pageSegments?.[0]?.last||old.pages]);
      read.onsuccess=()=>{try{if(read.result?.jobId!==old.jobId||read.result.rawIds?.at(-1)!==previous)throw Error('Fresh history does not match the saved root');publish();}catch(error){abort(error);}};
    };
    const scan=pages.openCursor(dsqExportPageRange(pageKey));
    scan.onsuccess=()=>{try{
      const cursor=scan.result;if(!cursor){finish();return;}
      const page=cursor.value;
      if(cursor.key[1]!==++pageNo||page.jobId!==stage.jobId||page.cursorBefore!==previous||!Array.isArray(page.rawIds)||!page.rawIds.length||!Array.isArray(page.linkEvidence)||!Array.isArray(page.messages))throw Error('Recovery page missing or inconsistent');
      const links=new Map(page.linkEvidence),ids=new Set(page.rawIds),activeIds=new Set();
      for(const id of page.rawIds){if(seen.has(id)||(raw&&expected!==id))throw Error('Recovery repeats an ID or contradicts an earlier link');seen.add(id);raw++;previous=id;lastHasLink=links.has(id);expected=String(links.get(id)||'');if(wanted.has(id))matched.push(id);}
      for(const row of page.messages){if(!ids.has(row.id)||activeIds.has(row.id))throw Error('Recovery message identity changed');activeIds.add(row.id);active++;if(['user','human','bot','assistant','character'].includes(row.role))standard++;}
      if(page.cursorAfter!==previous)throw Error('Recovery cursor changed');
      cursor.continue();
    }catch(error){abort(error);}};
  }catch(error){abort(error);}};
}
// Audit a completed capture in the worker, retaining only IDs and predecessor
// evidence. Raw page order is not the conversation path: siblings can be returned.
function dsqCreateSavedGraphAudit(job, mountedIds) {
  const MAX_IDS=500000, MAX_BRANCH_LABELS=10000;
  const nodes=new Map(), seenHeads=[], ranges=job.pageSegments||[{first:1,last:job.pages}];
  const report={schemaVersion:2,pagesExpected:job.pages,pagesRead:0,rawRowsChecked:0,distinctSavedIds:0,duplicateSavedIds:0,conflictingIdentities:0,missingLinkEvidence:0,missingParents:0,explicitRoots:0,endpointRootInferred:false,cycles:0,cycleIdentities:0,disconnectedIdentities:0,invalidPageEvidence:0,metadataConflicts:0,contradictions:0,linksChecked:0,verifiedActiveChainLength:0,offBranchCount:0,activeChainOrderMatches:true,rawCountMatches:false,originalLinksChecked:job.linksChecked,originalContradictions:job.chainBreaks,structuralIssues:0,auditComplete:true,graphVerified:false,examples:[],scope:'Local saved graph only; no server history revalidation. Raw rows retained, including off-branch replies. No chat text or message IDs in report.'};
  let prior='',priorParent=null,head='',oldest='',standard=0,exportable=0,segmentIndex=ranges.length-1,nextPage=ranges[segmentIndex]?.first,sequence=0;
  let validRanges=Array.isArray(ranges)&&ranges.length>0, boundary=1;
  for(const r of ranges){if(!Number.isSafeInteger(r.first)||!Number.isSafeInteger(r.last)||r.first!==boundary||r.last<r.first){validRanges=false;break;}boundary=r.last+1;}
  if(!validRanges||boundary!==job.pages+1)throw Error('Saved page ranges do not cover capture');
  const issue=(kind,page,row=0)=>{if(report.examples.length<20)report.examples.push({kind,page,row});};
  const invalid=(kind,page,row=0)=>{report.invalidPageEvidence++;issue(kind,page,row);};
  const add=(number,page)=>{
    const range=ranges[segmentIndex];
    if(number!==nextPage||!range){invalid('page-order',number);return false;}
    if(nodes.size+(Array.isArray(page?.rawIds)?page.rawIds.length:0)>MAX_IDS){report.auditComplete=false;issue('identity-budget',number);return false;}
    report.pagesRead++;
    const segmentStart=number===range.first, segmentEnd=number===range.last;
    if(!page||page.jobId!==job.jobId||!Array.isArray(page.rawIds)||!page.rawIds.length||page.rawIds.length>10000||!Array.isArray(page.linkEvidence)||!Array.isArray(page.messages)){invalid('invalid-page',number);return false;}
    const ids=page.rawIds, idSet=new Set(ids), links=new Map(), rows=new Map();
    if(page.rawRows!==ids.length||page.duplicates||page.missing)invalid('raw-count-or-identity-flags',number);
    if(page.cursorBefore!==(segmentStart?'':prior)||!(page.cursorAfter===ids.at(-1)||segmentIndex===0&&segmentEnd&&job.reason==='api-chain-start'&&page.cursorAfter===''))invalid('cursor-evidence',number);
    if(page.lastReportedCount&&job.expectedCount&&page.lastReportedCount!==job.expectedCount){report.metadataConflicts++;issue('reported-count-changed',number);}
    report.rawRowsChecked+=ids.length;
    for(const pair of page.linkEvidence){
      if(!Array.isArray(pair)||pair.length!==2||!idSet.has(pair[0])||typeof pair[1]!=='string'||pair[1]!==pair[1].trim()){invalid('invalid-link-evidence',number);continue;}
      if(links.has(pair[0])){invalid('duplicate-link-evidence',number);if(links.get(pair[0])!==pair[1])report.conflictingIdentities++;}
      else links.set(pair[0],pair[1]);
    }
    for(const row of page.messages){
      if(!row||!idSet.has(row.id)||rows.has(row.id)){invalid('message-identity',number);continue;}
      rows.set(row.id,row);exportable++;if(['user','human','bot','assistant','character'].includes(row.role))standard++;
      if(row.parentLinkUnavailable===true||Object.hasOwn(row,'previousId')&&(!links.has(row.id)||row.previousId!==(links.get(row.id)||null))){report.conflictingIdentities++;issue('conflicting-parent-evidence',number);}
    }
    for(let i=0;i<ids.length;i++){
      const id=ids[i], parent=links.has(id)?links.get(id):null;
      if(typeof id!=='string'||!id||id!==id.trim()){invalid('invalid-id',number,i+1);continue;}
      if(!head)head=id;
      if(seenHeads.length<(job.headIds?.length||0))seenHeads.push(id);
      if(priorParent!==null&&priorParent!==''){report.linksChecked++;if(priorParent!==id)report.contradictions++;}
      else if(priorParent==='')report.contradictions++;
      if(nodes.has(id)){report.duplicateSavedIds++;if(nodes.get(id).parent!==parent)report.conflictingIdentities++;issue('duplicate-id',number,i+1);}
      else nodes.set(id,{parent,ordinal:sequence++,visit:0,active:false,exportable:rows.has(id)});
      prior=id;priorParent=parent;oldest=id;
    }
    if(segmentEnd){segmentIndex--;nextPage=ranges[segmentIndex]?.first;}else nextPage++;
    return true;
  };
  const finish=()=>{
    report.distinctSavedIds=nodes.size;
    report.rawCountMatches=report.rawRowsChecked===job.rawUniqueCount&&nodes.size===job.rawUniqueCount&&job.rawRowsSeen===job.rawUniqueCount;
    if(report.pagesRead!==job.pages||segmentIndex!==-1||!report.rawCountMatches||exportable!==job.allActiveCount||standard!==job.standardCount||!head||!Array.isArray(job.headIds)||!job.headIds.length||job.headIds.length>20||JSON.stringify(seenHeads)!==JSON.stringify(job.headIds)){report.metadataConflicts++;issue('saved-totals-or-head',0);}
    // Endpoint exhaustion is the legacy root evidence when the oldest row
    // has no predecessor field. Never infer any other missing link.
    const tail=nodes.get(oldest);
    if(tail?.parent===null&&job.reason==='api-exhausted'&&!job.lastExpectedPrev&&report.pagesRead===job.pages){tail.parent='';report.endpointRootInferred=true;}
    for(const node of nodes.values()){
      if(node.parent===null)report.missingLinkEvidence++;
      else if(node.parent===''){if(!report.endpointRootInferred||node!==tail)report.explicitRoots++;}
      else if(!nodes.has(node.parent))report.missingParents++;
    }
    let id=head, lastOrdinal=-1;
    while(id){const node=nodes.get(id);if(!node||node.active)break;node.active=true;report.verifiedActiveChainLength++;if(node.ordinal<=lastOrdinal)report.activeChainOrderMatches=false;lastOrdinal=node.ordinal;if(node.parent===null)break;id=node.parent;}
    const reachedRoot=id==='';
    // Iterative walk with path compression; each ID is visited at most once.
    // A sibling is valid only if its entire predecessor path joins the same root.
    for(const [start,node] of nodes){
      if(node.visit)continue;
      const path=[];let cur=start,good=false;
      while(cur){const n=nodes.get(cur);if(!n)break;if(n.visit===2){good=true;break;}if(n.visit===3)break;if(n.visit===1){report.cycles++;const at=path.indexOf(n);report.cycleIdentities+=at<0?1:path.length-at;break;}n.visit=1;path.push(n);if(n.parent===''){good=n.active;break;}if(n.parent===null)break;cur=n.parent;}
      for(const n of path)n.visit=good?2:3;
    }
    const offBranchIds=[];
    for(const [key,node] of nodes){if(node.visit!==2)report.disconnectedIdentities++;if(!node.active){report.offBranchCount++;if(offBranchIds.length<MAX_BRANCH_LABELS)offBranchIds.push(key);if(!node.exportable){report.invalidPageEvidence++;issue('off-branch-body-unavailable',0);}}}
    const rootCount=report.explicitRoots+(report.endpointRootInferred?1:0);
    // Keep genuine structural failures separate from harmless adjacency differences.
    report.structuralIssues=report.invalidPageEvidence+report.metadataConflicts+report.duplicateSavedIds+report.conflictingIdentities+report.missingLinkEvidence+report.missingParents+report.cycles+report.disconnectedIdentities+(rootCount!==1?1:0)+(reachedRoot?0:1);
    const activeOrder=new Map();for(let i=0,cur=head;cur&&i<nodes.size;i++){const n=nodes.get(cur);if(!n||activeOrder.has(cur))break;activeOrder.set(cur,i);cur=n.parent;}
    let last=Infinity,missing=0,orderMatches=true;
    for(const m of mountedIds){const ordinal=activeOrder.get(m);if(ordinal===undefined){missing++;continue;}if(ordinal>=last)orderMatches=false;last=ordinal;}
    report.mounted={status:mountedIds.length?(missing||!orderMatches?'conflict':'matched'):'not-checked',checked:mountedIds.length,missing,orderMatches};
    if(missing||!orderMatches)report.structuralIssues++;
    report.graphVerified=report.auditComplete&&report.structuralIssues===0;
    report.headReachableCount=report.verifiedActiveChainLength;
    const boundaryNode=nodes.get(id);
    report.headChainBoundary=reachedRoot?'root':boundaryNode?.active&&boundaryNode.parent!==null?'cycle':boundaryNode?.parent===null?'missing-link':'missing-parent';
    let contiguous=true,unresolvedPrefix=0,rawMissing=0,rawLast=Infinity,rawOrder=true;
    for(const node of nodes.values()){
      if(node.active!==(node.ordinal<report.headReachableCount))contiguous=false;
      if(!node.active&&node.parent&& !nodes.has(node.parent))unresolvedPrefix++;
    }
    for(const key of mountedIds){const ordinal=nodes.get(key)?.ordinal;if(ordinal===undefined){rawMissing++;continue;}if(ordinal>=rawLast)rawOrder=false;rawLast=ordinal;}
    report.rawMounted={status:mountedIds.length?(rawMissing||!rawOrder?'conflict':'matched'):'not-checked',checked:mountedIds.length,missing:rawMissing,orderMatches:!rawMissing&&rawOrder};
    report.unresolvedPrefixParentCount=unresolvedPrefix;
    report.inheritedPrefixCandidate=report.auditComplete&&report.rawCountMatches&&report.headChainBoundary==='missing-parent'&&contiguous&&report.offBranchCount>0&&unresolvedPrefix>=Math.max(1,report.offBranchCount-1);
    report.unclassifiedCount=report.graphVerified?0:report.offBranchCount;
    report.offBranchMembershipVerified=report.graphVerified;
    return {report,offBranchIds:report.graphVerified&&offBranchIds.length===report.offBranchCount?offBranchIds:null};
  };
  return {add,finish,next:()=>nextPage};
}

// Device-local consent is deliberately outside the settings/backup storage
// schema. A separate database also avoids changing the resumable capture schema.
let dsqExportPermissionCache=null,dsqExportPermissionTail=Promise.resolve();
const dsqExportPermissionTransactions=new Set();
async function dsqExportPermissionDisk(value){
  const db=await new Promise((resolve,reject)=>{
    const req=indexedDB.open('dsq-chat-export-local-permission-v1',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('permission');
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error||Error('Local export permission unavailable'));
    req.onblocked=()=>reject(Error('Local export permission database blocked'));
  });
  try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction('permission',value===undefined?'readonly':'readwrite'),store=tx.objectStore('permission');
    const req=value===undefined?store.get('resumable'):store.put(value,'resumable');
    tx.oncomplete=()=>resolve(value===undefined?req.result??'unset':value);
    tx.onabort=tx.onerror=()=>reject(tx.error||Error('Local export permission not saved'));
  });}finally{db.close();}
}
async function dsqExportPermissionState(){
  if(dsqExportPermissionCache===null){
    const value=await dsqExportPermissionDisk();
    if(!['unset','granted','denied'].includes(value))throw Error('Invalid local export permission; change it in QoL Settings.');
    if(dsqExportPermissionCache===null)dsqExportPermissionCache=value;
  }
  return dsqExportPermissionCache;
}
function dsqExportPermissionRequest(message,sender){
  const run=async()=>{
    const settings=sender?.id===chrome.runtime.id&&String(sender?.url||'').split(/[?#]/,1)[0]===chrome.runtime.getURL('options.html')&&(sender.frameId==null||sender.frameId===0);
    const frame=dsqExportRoute(sender?.url);
    if(!settings){
      if(sender?.id!==chrome.runtime.id||sender.frameId!==0||!frame||!Number.isInteger(sender.tab?.id))throw Error('Local export permission requires a top-level QoL chat or Settings.');
      const live=dsqExportRoute((await tabsGet(sender.tab.id))?.url);
      if(live?.shape!=='saved-chat'||live.origin!==frame.origin)throw Error('Open the saved chat before changing export permission.');
    }
    const prior=await dsqExportPermissionState();
    if(message.action==='permission-status')return {ok:true,state:prior};
    const value=message.value;
    if(!['granted','denied'].includes(value))throw Error('Invalid local export permission choice.');
    // A delayed first-run prompt cannot undo an explicit settings revocation.
    if(!settings&&prior!=='unset')return {ok:true,state:prior};
    if(value==='denied'){
      dsqExportPermissionCache='denied';
      for(const tx of dsqExportPermissionTransactions)try{tx.abort();}catch{}
    }
    try{
      await dsqExportPermissionDisk(value);
      const confirmed=await dsqExportPermissionDisk();
      if(confirmed!==value)throw Error('Local export permission write not confirmed.');
      dsqExportPermissionCache=confirmed;
      return {ok:true,state:confirmed};
    }catch(error){dsqExportPermissionCache='unconfirmed';throw error;}
  };
  const next=dsqExportPermissionTail.then(run);dsqExportPermissionTail=next.catch(()=>{});return next;
}
async function dsqChatExportCheckpoint(message, sender) {
  if (message.action==='permission-status'||message.action==='permission-set')return dsqExportPermissionRequest(message,sender);
  if (message.action === 'settings-overview' || message.action === 'settings-clear') return dsqChatExportMaintenance(message,sender);
  const action = message.action;
  if(action==='release'){
    // No database access. A stale operation may release only its own lease,
    // never the new conversation's or another operation's protection.
    const tabId=sender?.tab?.id,b=message.binding,lease=dsqChatExportProtectedTabs.get(tabId),frame=dsqExportRoute(sender?.url);
    if(sender?.id===chrome.runtime.id&&sender.frameId===0&&lease&&frame?.origin===lease.origin&&b?.documentNonce===lease.documentNonce&&(b.operationNonce||b.documentNonce)===lease.operationNonce&&b.routeEpoch===lease.routeEpoch&&b.accountScope===lease.accountScope&&lease.path==='/chat/'+String(message.characterId).toLowerCase()+'/'+String(message.conversationId).toLowerCase())dsqChatExportProtectedTabs.delete(tabId);
    return {ok:true};
  }
  await dsqExportPermissionTail;
  if(await dsqExportPermissionState()!=='granted')throw Error('Resumable chat export storage is not allowed on this device. Enable it in QoL Settings.');
  let scope = await dsqChatExportScope(sender, message);
  if (Number.isInteger(scope.tabId)) dsqChatExportProtectedTabs.set(scope.tabId, {path:scope.path,origin:scope.origin,documentNonce:scope.documentNonce,operationNonce:scope.operationNonce,routeEpoch:scope.routeEpoch,accountScope:scope.accountScope,until:Date.now()+300000});
  if(action==='download-status'){
    // Exact, unguessable blob URL from this conversation's origin only. Do not
    // expose browser download lists, paths, filenames or unrelated URLs.
    const url=String(message.blobUrl||'');
    const origin=scope.origin;
    if(!url.startsWith(`blob:${origin}/`)||! /^[0-9a-f-]{36}$/i.test(url.slice(`blob:${origin}/`.length)))throw Error('Invalid export download reference');
    if(!chrome.downloads?.search||!chrome.permissions?.contains)return {ok:true,state:'unavailable'};
    const granted=await new Promise(resolve=>chrome.permissions.contains({permissions:['downloads']},allowed=>resolve(!chrome.runtime.lastError&&allowed)));
    if(!granted)return {ok:true,state:'unavailable'};
    return new Promise(resolve=>chrome.downloads.search({url,limit:2},items=>{
      if(chrome.runtime.lastError)return resolve({ok:true,state:'unavailable'});
      const matches=(items||[]).filter(item=>item.url===url||item.finalUrl===url);
      if(matches.length!==1)return resolve({ok:true,state:'unconfirmed'});
      const item=matches[0];
      resolve({ok:true,state:['complete','interrupted','in_progress'].includes(item.state)?item.state:'unconfirmed'});
    }));
  }
  const dbOpenAt=performance.now();
  const db = await dsqOpenChatExportDatabase();
  if(performance.now()-dbOpenAt>50)scope=await dsqChatExportScope(sender,message);
  // Revalidate after opening the database if the open was cold/async; no page
  // can write under a different conversation key.
  const write = action === 'commit' || action === 'clear' || action==='append' || action==='replace-short' || action==='replace-short-graph' || action==='replace-branch' || ['recovery-begin','recovery-commit','recovery-finish'].includes(action);
  return new Promise((resolve, reject) => {
    if(dsqExportPermissionCache!=='granted'){reject(Error('Resumable export permission was revoked; saved capture retained.'));return;}
    const tx = db.transaction(['jobs','pages'], write ? 'readwrite' : 'readonly');
    dsqExportPermissionTransactions.add(tx);
    const jobs = tx.objectStore('jobs'), pages = tx.objectStore('pages');
    let result, failure;
    const abort = error => { failure = error; try { tx.abort(); } catch {} };
    tx.oncomplete = () => {dsqExportPermissionTransactions.delete(tx);resolve({ok:true,...dsqExportPublicResult(result)});};
    tx.onabort = tx.onerror = () => {dsqExportPermissionTransactions.delete(tx);reject(failure || tx.error || Error('Export checkpoint transaction failed'));};
    const req = jobs.get(scope.key);
    req.onsuccess = () => {
      try {
        const old = req.result || null;
        dsqExportAssertOwner(old,scope);
        const pageKey=dsqExportPageKey(scope,old);
        if(action.startsWith('recovery-')){dsqExportRecoveryOperation(message,scope,old,jobs,pages,value=>{result=value;},abort);return;}
        if (action === 'get') { result = { job: old }; return; }
        if(action==='audit-saved-graph'){
          if(!old||old.jobId!==message.jobId||old.revision!==message.revision||!['api-chain-start','api-exhausted'].includes(old.reason))throw Error('Completed saved capture changed; reopen Export');
          const mounted=message.mountedIds;
          if(!Array.isArray(mounted)||mounted.length>1000000||mounted.some(id=>typeof id!=='string'||!id)||new Set(mounted).size!==mounted.length)throw Error('Invalid mounted message evidence');
          const audit=dsqCreateSavedGraphAudit(old,mounted),started=performance.now();
          const step=()=>{
            const number=audit.next();
            if(number===undefined){result=audit.finish();result.report.verificationWallMs=Math.round(performance.now()-started);return;}
            const read=pages.get([pageKey,number]);
            read.onsuccess=()=>{try{if(!audit.add(number,read.result)){result=audit.finish();result.report.verificationWallMs=Math.round(performance.now()-started);return;}step();}catch(error){abort(error);}};
          };
          step();return;
        }

        // Bounded, read-only batching amortizes extension messaging and IDB
        // transaction overhead. A single oversized page remains readable as before.
        if(action==='page-batch'){
          const numbers=message.pageNumbers;
          if(!old||old.jobId!==message.jobId||old.revision!==message.revision||!Array.isArray(numbers)||!numbers.length||numbers.length>4||new Set(numbers).size!==numbers.length||numbers.some(n=>!Number.isInteger(n)||n<1||n>old.pages))throw Error('Checkpoint changed or invalid page batch');
          const output=[];let size=0;
          const step=()=>{
            if(output.length===numbers.length){result={pages:output};return;}
            const number=numbers[output.length],read=pages.get([pageKey,number]);
            read.onsuccess=()=>{try{
              if(!read.result||read.result.jobId!==old.jobId)throw Error('Missing saved export page');
              const {jobId,...saved}=read.result;
              const page=message.idsOnly?{...saved,messages:undefined}:saved;
              // Conservative UTF-8 size bound, no large combined serialization.
              const estimate=JSON.stringify(page).length*3;
              if(output.length&&size+estimate>2*1024*1024){result={pages:output};return;}
              output.push({number,page});size+=estimate;
              if(size>=2*1024*1024){result={pages:output};return;}
              step();
            }catch(error){abort(error);}};
          };
          step();return;
        }
        if (action === 'page') {
          if (!old || old.jobId !== message.jobId || !Number.isInteger(message.page) || message.page < 1 || message.page > old.pages) throw Error('Checkpoint page is no longer available');
          const read = pages.get([pageKey,message.page]);
          read.onsuccess = () => {
            if (!read.result || read.result.jobId !== old.jobId) { abort(Error('Missing saved export page')); return; }
            const {jobId,...page} = read.result;
            result = {page:message.idsOnly ? {...page,messages:undefined,activeRoles:page.activeRoles} : page};
          };
          return;
        }
        if (action === 'clear') {
          if (!old || old.jobId !== message.jobId || old.revision !== message.revision) throw Error('Checkpoint changed; reopen export before clearing');
          pages.delete(dsqExportPageRange(pageKey));
          dsqExportDiscardRecovery(scope,jobs,pages,()=>{jobs.delete(scope.key);result={};});return;
        }
        if(action==='replace-short-graph'){
          const next=message.job,page=message.page,mounted=message.mountedIds;
          if(!old||old.jobId!==message.jobId||old.revision!==message.revision||old.rawUniqueCount>10000||!next||typeof next.jobId!=='string'||!next.jobId||next.jobId.length>100||next.jobId===old.jobId||next.revision!==old.revision+1||next.pages!==1||next.rawUniqueCount>10000||next.rawUniqueCount<1||!['api-chain-start','api-exhausted'].includes(next.reason)||next.cursor||next.lastExpectedPrev||next.headChanged||next.countChanged||next.incrementalSnapshot||next.pageSegments||next.duplicateRawRows||next.missingRawIds||!Array.isArray(mounted)||!mounted.length||mounted.length>200||mounted.some(id=>typeof id!=='string'||!id)||new Set(mounted).size!==mounted.length||new TextEncoder().encode(JSON.stringify(page)).length>8*1024*1024)throw Error('Invalid or stale fresh capture');
          const audit=dsqCreateSavedGraphAudit(next,mounted);
          if(!audit.add(1,{...page,jobId:next.jobId}))throw Error('Fresh graph page rejected; previous capture retained');
          const {report,offBranchIds}=audit.finish();
          if(!report.graphVerified||report.structuralIssues||report.mounted.status!=='matched'||report.linksChecked!==next.linksChecked||report.contradictions!==next.chainBreaks)throw Error('Fresh history graph could not be verified; previous capture retained');
          const publish=()=>{
            const committed={...next,branchStorage:false,checkpointAt:Date.now(),complete:true,mountedEvidence:report.mounted};
            pages.delete(dsqExportPageRange(pageKey));pages.add({...page,jobId:next.jobId},[scope.key,1]);jobs.put({...committed,accountScope:scope.accountScope},scope.key);
            dsqExportDiscardRecovery(scope,jobs,pages);result={job:committed,report,offBranchIds};
          };
          // If the prior capture established a terminal root, preserve that
          // proof for endpoint-inferred roots; a partial old job has no root.
          if(next.reason==='api-exhausted'&&['api-chain-start','api-exhausted'].includes(old.reason)){
            const read=pages.get([pageKey,old.pageSegments?.[0]?.last||old.pages]);
            read.onsuccess=()=>{try{if(read.result?.jobId!==old.jobId||read.result.rawIds?.at(-1)!==page.rawIds.at(-1))throw Error('Fresh history root differs from saved capture');publish();}catch(error){abort(error);}};
          }else publish();return;
        }
        if(action==='replace-branch'){
          const next=message.job,batch=message.replacePages;
          // Validate the entire staged branch before publishing any replacement.
          // All deletes and writes share one transaction; abort preserves the old job.
          if(!old||old.jobId!==message.jobId||old.revision!==message.revision||!next||typeof next.jobId!=='string'||!next.jobId||next.jobId.length>100||next.jobId===old.jobId||next.revision!==old.revision+1||!Array.isArray(batch)||!batch.length||batch.length>25||next.pages!==batch.length||!['api-chain-start','api-exhausted'].includes(next.reason)||next.cursor||next.lastExpectedPrev||next.complete!==true||next.chainBreaks||next.missingRawIds||next.duplicateRawRows||next.headChanged||next.countChanged||next.incrementalSnapshot||next.pageSegments||next.mountedEvidence?.status==='conflict'||next.mountedEvidence?.missing||next.mountedEvidence?.orderMatches===false)throw Error('Invalid or stale branch replacement');
          if(new TextEncoder().encode(JSON.stringify(batch)).length>8*1024*1024+1024)throw Error('Branch replacement exceeds size limit');
          const ids=new Set();let raw=0,active=0,standard=0,prevId='',expected='',lastHasLink=false,reported=0;
          for(const page of batch){
            if(!Array.isArray(page.rawIds)||!page.rawIds.length||page.rawIds.length>10000||!Array.isArray(page.messages)||new TextEncoder().encode(JSON.stringify(page)).length>8*1024*1024||!Array.isArray(page.linkEvidence)||page.rawRows!==page.rawIds.length||page.cursorBefore!==prevId||page.cursorAfter!==page.rawIds.at(-1))throw Error('Invalid branch page');
            const count=Number(page.lastReportedCount||0);if(count&&reported&&count!==reported)throw Error('Branch count changed');if(count)reported=count;
            const pageIds=new Set(page.rawIds),links=new Map(page.linkEvidence),activeIds=new Set();
            if(links.size!==page.linkEvidence.length||[...links.keys()].some(id=>!pageIds.has(id)))throw Error('Invalid branch link evidence');
            for(const id of page.rawIds){
              if(typeof id!=='string'||!id||ids.has(id)||(raw&&expected!==id))throw Error('Invalid branch message chain');
              ids.add(id);raw++;prevId=id;lastHasLink=links.has(id);expected=String(links.get(id)||'');
            }
            for(const row of page.messages){if(!pageIds.has(row.id)||activeIds.has(row.id))throw Error('Invalid branch message identity');activeIds.add(row.id);active++;if(['user','human','bot','assistant','character'].includes(row.role))standard++;}
          }
          if(expected||next.rawUniqueCount!==raw||next.rawRowsSeen!==raw||next.linksChecked!==raw-1||next.allActiveCount!==active||next.standardCount!==standard||JSON.stringify(next.headIds)!==JSON.stringify([...ids].slice(0,20))||(next.reason==='api-chain-start'&&!lastHasLink))throw Error('Invalid branch totals or root');
          const publish=()=>{pages.delete(dsqExportPageRange(pageKey));batch.forEach((page,i)=>pages.add({...page,jobId:next.jobId},[scope.key,i+1]));jobs.put({...next,accountScope:scope.accountScope,branchStorage:false,checkpointAt:Date.now()},scope.key);dsqExportDiscardRecovery(scope,jobs,pages);result={revision:next.revision};};
          if(next.reason==='api-chain-start'){publish();return;}
          if(!['api-exhausted','api-chain-start'].includes(old.reason))throw Error('Saved root unavailable');
          const oldestPage=old.pageSegments?.[0]?.last||old.pages;
          const read=pages.get([pageKey,oldestPage]);read.onsuccess=()=>{if(read.result?.jobId!==old.jobId||read.result.rawIds?.at(-1)!==prevId){abort(Error('Replacement root differs from saved capture'));return;}publish();};return;
        }
        if(action==='replace-short'){
          // Keep the old snapshot until the replacement page and job can be
          // published in the same transaction. Revision checks prevent races.
          const next=message.job, page=message.page;
          if(!old||old.jobId!==message.jobId||old.revision!==message.revision||old.rawUniqueCount>200||!['api-exhausted','api-chain-start'].includes(old.reason)||!next||typeof next.jobId!=='string'||next.jobId.length>100||next.jobId===old.jobId||next.revision!==old.revision+1||next.pages!==1||!['api-exhausted','api-chain-start'].includes(next.reason)||next.cursor||!Array.isArray(page?.rawIds)||!Array.isArray(page.messages)||!page.rawIds.length||page.rawIds.length>200||page.rawRows!==page.rawIds.length||next.rawUniqueCount!==page.rawIds.length||next.rawRowsSeen!==page.rawRows||next.linksChecked!==page.rawIds.length-1||next.chainBreaks||next.missingRawIds||next.duplicateRawRows||next.headChanged||next.countChanged)throw Error('Invalid or stale short capture replacement');
          const ids=new Set(page.rawIds), active=new Set();let standard=0;
          if(ids.size!==page.rawIds.length||page.rawIds.some(id=>typeof id!=='string'||!id)||!Array.isArray(page.linkEvidence)||JSON.stringify(next.headIds)!==JSON.stringify(page.rawIds.slice(0,20)))throw Error('Invalid replacement IDs');
          const links=new Map(page.linkEvidence);
          for(let i=0;i+1<page.rawIds.length;i++)if(links.get(page.rawIds[i])!==page.rawIds[i+1])throw Error('Invalid replacement chain');
          if(links.get(page.rawIds.at(-1)))throw Error('Replacement chain does not end');
          if(next.reason==='api-chain-start'&&!links.has(page.rawIds.at(-1)))throw Error('Missing explicit root evidence');
          for(const row of page.messages){if(!ids.has(row.id)||active.has(row.id))throw Error('Invalid replacement message identity');active.add(row.id);if(['user','human','bot','assistant','character'].includes(row.role))standard++;}
          if(next.allActiveCount!==active.size||next.standardCount!==standard)throw Error('Invalid replacement counts');
          const publish=()=>{pages.delete(dsqExportPageRange(pageKey));pages.add({...page,jobId:next.jobId},[scope.key,1]);jobs.put({...next,accountScope:scope.accountScope,branchStorage:false,checkpointAt:Date.now()},scope.key);dsqExportDiscardRecovery(scope,jobs,pages);result={revision:next.revision};};
          if(next.reason==='api-chain-start'){publish();return;}
          // An empty terminal page without an explicit root must agree with
          // the oldest saved ID. Never replace on an unexplained truncation.
          const oldestPage=old.pageSegments?.[0]?.last||old.pages;
          const read=pages.get([pageKey,oldestPage]);read.onsuccess=()=>{
            if(read.result?.jobId!==old.jobId||read.result.rawIds?.at(-1)!==page.rawIds.at(-1)){abort(Error('Replacement root differs from saved capture'));return;}
            publish();
          };return;
        }
        if(action==='append'){
          const next=message.job, batch=message.appendPages;
          if(!old||!next||old.jobId!==next.jobId||next.revision!==old.revision+1||!['api-exhausted','api-chain-start'].includes(old.reason)||!Array.isArray(batch)||!batch.length||batch.length>25||next.pages!==old.pages+batch.length)throw Error('Saved capture changed or invalid append batch');
          const ranges=old.pageSegments||(old.pages?[{first:1,last:old.pages}]:[]);
          if(JSON.stringify(next.pageSegments)!==JSON.stringify([...ranges,{first:old.pages+1,last:next.pages}]))throw Error('Invalid appended page order');
          let raw=0,active=0,standard=0;const ids=new Set();
          for(const page of batch){
            if(!Array.isArray(page.rawIds)||!Array.isArray(page.messages)||!page.rawIds.length||page.rawIds.length>10000||page.messages.length>page.rawIds.length||page.rawRows!==page.rawIds.length||new TextEncoder().encode(JSON.stringify(page)).length>8*1024*1024)throw Error('Invalid appended page');
            const pageIds=new Set(page.rawIds);
            for(const id of page.rawIds){if(typeof id!=='string'||!id||ids.has(id))throw Error('Repeated appended ID');ids.add(id);}
            const activeIds=new Set();for(const row of page.messages){if(!pageIds.has(row.id)||activeIds.has(row.id))throw Error('Invalid appended message identity');activeIds.add(row.id);if(['user','human','bot','assistant','character'].includes(row.role))standard++;}
            raw+=page.rawIds.length;active+=page.messages.length;
          }
          if(next.rawUniqueCount!==old.rawUniqueCount+raw||next.allActiveCount!==old.allActiveCount+active||next.standardCount!==old.standardCount+standard||next.complete!==false)throw Error('Invalid appended counts');
          batch.forEach((page,i)=>pages.add({...page,jobId:next.jobId},[pageKey,old.pages+i+1]));
          jobs.put({...next,accountScope:scope.accountScope,branchStorage:old.branchStorage===true,checkpointAt:Date.now()},scope.key);dsqExportDiscardRecovery(scope,jobs,pages);result={revision:next.revision};return;
        }
        if (action !== 'commit') throw Error('Unknown checkpoint operation');
        const next = message.job;
        const base = Number(old?.revision || 0);
        if (!next || typeof next.jobId !== 'string' || next.jobId.length > 100 || next.revision !== base+1 ||
            (old && old.jobId !== next.jobId) || next.pages !== Number(old?.pages || 0)+(message.page?1:0)) throw Error('Export checkpoint changed in another tab; reopen to resume');
        if (message.page) {
          if (!Array.isArray(message.page.rawIds) || !Array.isArray(message.page.messages) || message.page.rawIds.length > 10000 || message.page.messages.length > message.page.rawIds.length || new TextEncoder().encode(JSON.stringify(message.page)).length > 8*1024*1024) throw Error('Invalid checkpoint page');
          pages.add({...message.page,jobId:next.jobId},[pageKey,next.pages]);
        }
        jobs.put({...next,accountScope:scope.accountScope,branchStorage:old?.branchStorage===true,checkpointAt:Date.now()},scope.key); result={revision:next.revision};
        // A terminal refresh or resumed partial write invalidates the prior revision.
        if(old&&old.reason!=='fetching')dsqExportDiscardRecovery(scope,jobs,pages);
      } catch(error) { abort(error); }
    };
  });
}

// Local generation research. Separate from synced preferences, chat exports and
// large-data backups; no content, credentials, conversation or server message IDs.
let dsqQuotaDbPromise;
const DSQ_QUOTA_WINDOW = 86400000;
const DSQ_QUOTA_RETENTION = 14 * DSQ_QUOTA_WINDOW;
// The reference window is a display aid, never a server reset. State is
// derived from timestamped observations and committed with the event ledger.
const DSQ_QUOTA_CYCLE_SCHEMA = 4;
const DSQ_QUOTA_SUSTAINED = 10; // Heuristic, not a confirmed full reset.
const DSQ_QUOTA_CAPS = {free:2000,paid_minimal:2000,paid_basic:5000,paid_premium:5000};
function dsqQuotaCycleEmpty(){return {version:DSQ_QUOTA_CYCLE_SCHEMA,lastAt:0,lastId:'',totalSuccess:0,byKind:{normal:0,regeneration:0,continuation:0,unknown:0},usage:0,usageStart:null,usageStartKind:'tracking',lastSuccess:null,lastRestriction:null,episode:null,priorEpisode:null,tier:null};}
function dsqQuotaApplyCycle(state,row){
  const at=row.at;
  state.lastAt=at;state.lastId=row.id;
  if(row.outcome==='reset-estimate'){state.usage=0;state.usageStart=at;state.usageStartKind='manual';state.cycleReason='manual-estimate-reset';return state;}
  if(DSQ_QUOTA_CAPS[row.tier])state.tier=row.tier;
  const cap=DSQ_QUOTA_CAPS[state.tier]||null;
  if(row.outcome==='success'){
    state.totalSuccess++;state.byKind[Object.hasOwn(state.byKind,row.kind)?row.kind:'unknown']++;state.usage++;state.lastSuccess=at;
    if(!state.usageStart)state.usageStart=at;
    const e=state.episode;
    if(e){
      if(e.active)state.cycleReason='observed-recovery';e.active=false;e.firstRecoveryAt??=at;e.lastRecoveryAt=at;e.successes++;
      e.consecutive++;
      // A sustained run supports a *display* cycle boundary, not a verified
      // reset. Keep the earlier 1–2 successes, and retain the ledger.
      if(e.consecutive>=DSQ_QUOTA_SUSTAINED&&!e.sustainedAt){
        e.sustainedAt=at;
        state.cycleReason='sustained-recovery';if(state.usageStartKind!=='manual'&&(e.quotaEvidence||state.usageStartKind==='tracking')){state.usage=e.successes;state.usageStart=e.firstRecoveryAt;state.usageStartKind='sustained-recovery';}
      }
    }
    return state;
  }
  if(row.restriction!=='yes')return state;
  const notice=row.source==='native-limit-notice';
  const prior=state.episode;
  const explicit=notice&&[2000,5000].includes(row.limit);
  // No generic 429 is proof of quota exhaustion. Full observed usage plus
  // rejection is sufficient for a suspected quota, even without a banner.
  const reached=!!cap&&((state.usage>=cap&&state.usageStart&&at-state.usageStart<=DSQ_QUOTA_WINDOW)||
    (prior?.successes>=cap&&prior.sustainedAt));
  // A quota-sized observed recovery run is stronger evidence than an old
  // elapsed reference window. Never require the whole run to fit in 24h.
  const newCycle=!!prior&&!!cap&&!prior.active&&((prior.successes>=cap&&prior.sustainedAt)||(prior.sustainedAt&&state.usageStartKind==='sustained-recovery'&&state.usage>=cap&&state.usageStart));
  // A later restriction after sustained recovery without a full allowance is
  // ambiguous: retain historical episode, but do not reuse its expired clock.
  const newAmbiguous=!!prior&&prior.sustainedAt&&!prior.active&&!newCycle;
  if(!prior||newCycle||newAmbiguous){
    if(prior)state.priorEpisode={...prior};
    state.cycleReason=newCycle?'full-observed-allowance':newAmbiguous?'restriction-after-sustained-recovery':'initial-restriction';
    state.episode={id:row.id,start:at,firstRecoveryAt:null,lastRecoveryAt:null,sustainedAt:null,successes:0,consecutive:0,active:true,quotaEvidence:null,quotaNoticeAt:null,lastRejectionAt:null,lastRestrictionAt:at,newCycle:!!newCycle,uncertainAnchor:!!newAmbiguous};
  }else state.cycleReason=prior.active?'repeated-rejection':'partial-recovery-restricted';
  const e=state.episode;
  // A later banner may establish the nature of an earlier rejection, but
  // never interpret the native midnight text as a reset timestamp.
  if(explicit){e.quotaEvidence='native-notice';e.quotaNoticeAt??=at;}
  else if((newCycle||(!e.uncertainAnchor&&reached))&&!e.quotaEvidence)e.quotaEvidence='observed-ceiling';
  if(explicit&&!e.anchorUnverified)e.uncertainAnchor=false;
  e.active=true;e.consecutive=0;e.lastRestrictionAt=at;
  if(!notice)e.lastRejectionAt=at;
  state.lastRestriction={at,code:row.code,status:row.status,headers:row.headers||{},source:row.source||'network',limit:row.limit||null};
  return state;
}
function dsqQuotaCycleAppend(meta,row){
  const state=meta.cycle;
  if(state?.version!==DSQ_QUOTA_CYCLE_SCHEMA||meta.cycleDirty||row.at<state.lastAt||(row.at===state.lastAt&&row.id<=state.lastId))return {...meta,cycleDirty:true};
  return {...meta,cycle:dsqQuotaApplyCycle(state,row)};
}
// Upgrade in place, replaying only once (or on an out-of-order observation).
// A single transaction prevents a concurrent event from being lost.
async function dsqQuotaEnsureCycle(db,account,now){
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(['events','accounts'],'readwrite'),a=tx.objectStore('accounts'),g=a.get(account);let result;
    g.onsuccess=()=>{
      const meta=g.result||{account,trackingStart:now};
      if(meta.cycle?.version===DSQ_QUOTA_CYCLE_SCHEMA&&!meta.cycleDirty){result=meta;return;}
      const state=dsqQuotaCycleEmpty();if(DSQ_QUOTA_CAPS[meta.tier])state.tier=meta.tier;const r=tx.objectStore('events').index('accountAt').openCursor(dsqQuotaRange([account],0,Number.MAX_SAFE_INTEGER));
      r.onsuccess=()=>{const c=r.result;if(c){dsqQuotaApplyCycle(state,c.value);c.continue();return;}
        // Sparse legacy evidence cannot establish whether an expired anchor belongs to the current cycle.
        const sparseLegacy=meta.cycle?.version===2&&state.episode?.active&&state.episode.firstRecoveryAt&&state.episode.start+DSQ_QUOTA_WINDOW<=now&&state.totalSuccess<(DSQ_QUOTA_CAPS[state.tier]||2000);
        const uncertainId=sparseLegacy?state.episode.id:meta.uncertainCycleId;
        if(uncertainId&&state.episode?.id===uncertainId){state.episode.anchorUnverified=true;state.episode.uncertainAnchor=true;state.cycleReason='legacy-incomplete-cycle-evidence';}
        result={...meta,uncertainCycleId:uncertainId||null,scopeLabel:meta.scopeLabel||crypto.randomUUID(),cycle:state,cycleDirty:false};a.put(result);};
    };
    tx.oncomplete=()=>resolve(result);tx.onabort=tx.onerror=()=>reject(tx.error||Error('Generation cycle migration failed'));
  });
}
function dsqQuotaOpen(){
  if(dsqQuotaDbPromise)return dsqQuotaDbPromise;
  dsqQuotaDbPromise=new Promise((resolve,reject)=>{
    const r=indexedDB.open('dsq-generation-observations-v1',2);
    r.onupgradeneeded=e=>{
      const events=e.oldVersion===0?r.result.createObjectStore('events',{keyPath:['account','id']}):r.transaction.objectStore('events');
      if(e.oldVersion===0){events.createIndex('accountAt',['account','at']);events.createIndex('outcomeAt',['account','outcome','at']);events.createIndex('restrictionAt',['account','restriction','at']);r.result.createObjectStore('accounts',{keyPath:'account'});}
      events.createIndex('accountRequest',['account','requestKey']);events.createIndex('accountResponse',['account','responseKey']);events.createIndex('accountSource',['account','source']);events.createIndex('accountRecoveryCandidate',['account','recoveryCandidate']);
    };
    let rejected=false;
    r.onsuccess=()=>{const db=r.result;if(rejected){db.close();return;}db.onversionchange=()=>{db.close();dsqQuotaDbPromise=null;};resolve(db);};
    r.onerror=()=>{rejected=true;reject(r.error||Error('Generation observation storage unavailable'));};
    r.onblocked=()=>{rejected=true;reject(Error('Generation observation storage upgrade blocked'));};
  }).catch(e=>{dsqQuotaDbPromise=null;throw e;});
  return dsqQuotaDbPromise;
}
function dsqQuotaSanitize(raw,account,now=Date.now()){
  if(!raw||typeof raw.id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw.id)||
     !Number.isSafeInteger(raw.at)||!Number.isSafeInteger(raw.startedAt)||raw.startedAt>raw.at||raw.at>now+60000||raw.at<now-DSQ_QUOTA_RETENTION||
     !['success','failed','unconfirmed'].includes(raw.outcome)||!Number.isInteger(raw.status)||raw.status<0||raw.status>599||
     (raw.outcome==='success'&&!(raw.status>=200&&raw.status<300)))throw Error('Invalid generation observation');
  const code=typeof raw.code==='string'&&/^SC-\d{3}-\d{4}$/.test(raw.code)?raw.code:null;
  const headers={};
  for(const name of ['retry-after','ratelimit-limit','ratelimit-remaining','ratelimit-reset','x-ratelimit-limit','x-ratelimit-remaining','x-ratelimit-reset']){
    const v=raw.headers?.[name];
    if(typeof v==='string'&&(/^\d{1,12}$/.test(v)||(name==='retry-after'&&/^[A-Z][a-z]{2}, \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} GMT$/.test(v)&&Number.isFinite(Date.parse(v)))))headers[name]=v;
  }
  const restriction=raw.status===429||code==='SC-001-5201'?'yes':'no';
  const outcome=restriction==='yes'?'failed':raw.outcome;
  return {account,id:raw.id.toLowerCase(),at:raw.at,startedAt:raw.startedAt,status:raw.status,outcome,code,restriction,headers,
    source:'network',requestedModel:dsqStatsModel(raw.requestedModel),actualModel:dsqStatsModel(raw.actualModel),responseEngine:dsqStatsModel(raw.responseEngine),responseWords:Number.isSafeInteger(raw.responseWords)&&raw.responseWords>=0&&raw.responseWords<=1000000?raw.responseWords:null,conversationKey:dsqRecoveryKey(raw.conversationKey),requestKey:dsqRecoveryKey(raw.requestKey),responseKey:dsqRecoveryKey(raw.responseKey),
    kind:['normal','regeneration','continuation','unknown'].includes(raw.kind)?raw.kind:'unknown',
    reason:outcome==='unconfirmed'&&['stream-not-observed','body-not-observed','response-unavailable','unrecognized-response','network-failure'].includes(raw.reason)?raw.reason:null,
    tier:['free','paid_minimal','paid_basic','paid_premium'].includes(raw.tier)?raw.tier:null,
    tierEvidence:['free','paid_minimal','paid_basic','paid_premium'].includes(raw.tier)&&raw.tierEvidence==='native-header-near-request'?'native-header-near-request':null};
}
function dsqQuotaErrorCategory(error){return ['AbortError','InvalidStateError','NotFoundError','TransactionInactiveError','QuotaExceededError','VersionError','DataError','ConstraintError','SecurityError','UnknownError'].includes(error?.name)?error.name:'other';}
function dsqQuotaRecoveryTerminal(row){return !!row&&(row.outcome==='success'||row.restriction==='yes'||(row.status>=400&&row.status<500&&row.status!==408));}
function dsqQuotaRange(prefix,from,to){return IDBKeyRange.bound([...prefix,from],[...prefix,to]);}
// A single ordered worker lane coordinates alias binding with ledger writes.
// IDB commits still provide durability and atomicity across worker restarts.
let dsqQuotaLane=Promise.resolve();
async function dsqQuotaTraceState(m,s,trigger){
  const subscribed=typeof qolDiagnosticHasSubscribers==='function'&&qolDiagnosticHasSubscribers('normal');
  if(!subscribed&&m.quotaDiagnostic!==true)return;
  try{
    const v=await dsqQuotaSummaryRead({...m,action:'summary'},s),e=v.episode;
    if(subscribed)qolBackgroundTrace('quota-state','generation-quota',{scope:v.scopeLabel,tier:v.tier,tierEvidence:v.tierEvidence,ceiling:v.ceiling,retained:v.retained,retainedSuccess:v.retainedSuccess,observed24h:v.success,lifetime:v.lifetimeSuccess,estimatedUsage:v.observedUsage,coverage:v.coverage,coverageGaps:v.coverageGaps,scopeLinked:v.scopeLinked,restriction:e?.active?(e.quotaEvidence?'suspected-quota':'unknown-rate-limit'):'not-observed',cycleId:e?.id||null,initialRestriction:e?.start||null,latestRejection:e?.lastRejectionAt||null,deadline:e?.quotaEvidence&&!e.uncertainAnchor?e.start+DSQ_QUOTA_WINDOW:null,firstRecovery:e?.firstRecoveryAt||null,sustainedRecovery:e?.sustainedAt||null,recoverySuccesses:e?.successes||0,cycleReason:v.cycleReason,deduplicated:v.duplicates,removed:v.removed,trigger},{critical:!!e?.active||trigger!=='count-checkpoint'});
    // Return only to the requesting page; never publish another tab's account state as its own.
    if(m.quotaDiagnostic===true)return {...v,diagnosticTrigger:trigger};
  }catch(error){try{qolBackgroundTrace('quota-storage-error','generation-quota',{operation:'snapshot',outcome:'failed',errorCategory:dsqQuotaErrorCategory(error)},{critical:true});}catch{}}
}

// Retry only a local read on a transient IDB failure. No generation, mutation
// replay or network request is made; preserve the ordered account lane.
async function dsqQuotaSummaryRead(m,s){
  try{return await dsqQuotaMessageInner(m,s);}catch(error){
    if(!['AbortError','InvalidStateError','TransactionInactiveError'].includes(error?.name))throw error;
    if(error.name==='InvalidStateError'){
      const old=dsqQuotaDbPromise;dsqQuotaDbPromise=null;
      try{(await old)?.close();}catch{}
    }
    return dsqQuotaMessageInner(m,s);
  }
}
function dsqQuotaMessage(m,s){const task=dsqQuotaLane.then(()=>m.action==='summary'?dsqQuotaSummaryRead(m,s):dsqQuotaMessageInner(m,s));dsqQuotaLane=task.catch(()=>{});return task;}
async function dsqQuotaBind(db,alias,target,now){
  if(alias===target)return;
  await new Promise((resolve,reject)=>{
    const tx=db.transaction(['events','accounts'],'readwrite'),a=tx.objectStore('accounts'),e=tx.objectStore('events');
    let source,dest;const x=a.get(alias),y=a.get(target);
    x.onsuccess=()=>{source=x.result||{};};
    y.onsuccess=()=>{dest=y.result||{account:target,trackingStart:now};
      if(source?.aliasTarget===target)return;
      if(source?.aliasTarget||dest.aliasTarget){tx.abort();return;}
      let moved=0,duplicates=0;
      const r=e.index('accountAt').openCursor(dsqQuotaRange([alias],0,Number.MAX_SAFE_INTEGER));
      r.onsuccess=()=>{const c=r.result;if(c){const row=c.value,g=e.get([target,row.id]);
        const finish=existing=>{if(!existing){e.add({...row,account:target});moved++;}else{const merged=dsqQuotaMergeAliasEvidence(existing,row);if(merged)e.put({...merged,account:target,id:existing.id});duplicates++;}c.delete();c.continue();};
        g.onsuccess=()=>{if(g.result){finish(g.result);return;}if(row.outcome==='success'&&row.responseKey&&row.conversationKey){const same=e.index('accountResponse').getAll([target,row.responseKey]);same.onsuccess=()=>finish(same.result.find(x=>x.outcome==='success'&&dsqQuotaSameResponse(x,row))||null);}else finish(null);};return;}
        a.put({...dest,scopeLabel:dest.scopeLabel||source.scopeLabel||crypto.randomUUID(),trackingStart:Math.min(dest.trackingStart||now,source.trackingStart||now),lastSavedReplyAt:Math.max(dest.lastSavedReplyAt||0,source.lastSavedReplyAt||0)||null,tier:(source.tierAt||0)>(dest.tierAt||0)?source.tier:dest.tier||source.tier||null,tierAt:Math.max(dest.tierAt||0,source.tierAt||0),tierEvidence:(source.tierAt||0)>(dest.tierAt||0)?source.tierEvidence:dest.tierEvidence||source.tierEvidence||null,coverageGaps:(dest.coverageGaps||0)+(source.coverageGaps||0),duplicates:(dest.duplicates||0)+(source.duplicates||0)+duplicates,removed:(dest.removed||0)+(source.removed||0),pendingRecovery:dsqRecoveryPending([...(dest.pendingRecovery||[]),...(source.pendingRecovery||[])],now),cycleDirty:true});
        a.put({account:alias,aliasTarget:target});
      };
    };
    tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(tx.error||Error('Account binding conflict or write failed'));
  });
}
const DSQ_RECOVERY_WINDOW=15*60000;
function dsqRecoveryKey(v){return typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)?v:null;}
function dsqRecoveryId(v){return typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v)?v.toLowerCase():null;}
function dsqRecoveryPending(rows,now){const by=new Map();for(const r of rows||[])if(dsqRecoveryId(r.id)&&dsqRecoveryKey(r.conversationKey)&&Number.isSafeInteger(r.startedAt)&&r.startedAt>=now-DSQ_RECOVERY_WINDOW&&r.startedAt<=now+1000)by.set(r.id,r);return [...by.values()].sort((a,b)=>a.startedAt-b.startedAt).slice(-128);}
// Preserve observation evidence independently of the ledger's countable outcome.
// These projections deliberately contain no account, conversation, request or response IDs.
function dsqQuotaNetworkEvidence(row){
 if(row?.source!=='network')return null;
 return {at:row.at,startedAt:row.startedAt,status:row.status,outcome:row.outcome,reason:row.reason??null,code:row.code??null,tier:row.tier??null,tierEvidence:row.tierEvidence??null,requestedModel:row.requestedModel??null,actualModel:row.actualModel??null,responseEngine:row.responseEngine??null};
}
function dsqQuotaRecoveredRow(account,p,old,exact){
 return {account,id:p.id,startedAt:p.startedAt,at:exact.at,status:0,outcome:'success',restriction:'no',kind:p.kind,source:'history-recovered',reason:null,conversationKey:p.conversationKey,requestKey:p.requestKey,responseKey:exact.responseKey,tier:p.tier||old?.tier||null,tierEvidence:p.tier?'native-header-near-request':old?.tierEvidence||(old?.tier?'legacy-unverified':null),historyEvidence:{at:exact.at,match:'exact-native-request'},networkEvidence:dsqQuotaNetworkEvidence(old),...(old?.previousNetworkEvidence?{previousNetworkEvidence:old.previousNetworkEvidence}:{})};
}
function dsqQuotaSameResponse(a,b){return !!(a?.conversationKey&&a.conversationKey===b?.conversationKey&&a.responseKey&&a.responseKey===b.responseKey);}
function dsqQuotaLateNetwork(prior,row){
 if(prior?.source!=='history-recovered'||row.source!=='network')return null;
 // Same attempt identity or exact native response. Never merge by time alone.
 if(!dsqQuotaSameResponse(prior,row)&&!(prior.id===row.id&&prior.startedAt===row.startedAt&&prior.conversationKey===row.conversationKey&&prior.requestKey===row.requestKey&&(!row.responseKey||row.responseKey===prior.responseKey)))return null;
 const evidence=dsqQuotaNetworkEvidence(row);
 if(prior.lateNetworkEvidence?.outcome==='success'||(prior.lateNetworkEvidence&&row.outcome!=='success'))return null;
 return {...prior,historyEvidence:prior.historyEvidence||{at:prior.at,match:'legacy-recovery'},networkEvidence:prior.networkEvidence||prior.lateNetworkEvidence||null,lateNetworkEvidence:evidence,requestedModel:prior.requestedModel||row.requestedModel||null,actualModel:prior.actualModel||row.actualModel||null,responseEngine:prior.responseEngine||row.responseEngine||null};
}
function dsqQuotaMergeAliasEvidence(dest,source){
 const same=dsqQuotaSameResponse(dest,source)||(dest.id===source.id&&dest.startedAt===source.startedAt&&dest.conversationKey===source.conversationKey&&dest.requestKey===source.requestKey&&(!dest.responseKey||!source.responseKey||dest.responseKey===source.responseKey));
 if(!same)return null;
 // Linking a verified account alias must not discard either evidence type.
 if(dest.source==='history-recovered'&&source.source==='network')return dsqQuotaLateNetwork(dest,source);
 if(source.source==='history-recovered'&&dest.source==='network')return dsqQuotaLateNetwork(source,dest)||source;
 if(dest.outcome!=='success'&&!dsqQuotaRecoveryTerminal(dest)&&source.outcome==='success')return {...source,...(dest.source==='network'?{previousNetworkEvidence:dsqQuotaNetworkEvidence(dest)}:{})};
 return null;
}
function dsqRecoveryMatch(pending,evidence,now){
 const c=dsqRecoveryKey(evidence?.conversationKey);if(!c||!Array.isArray(evidence.rows)||evidence.rows.length>100||!Number.isSafeInteger(evidence.startedAt)||evidence.startedAt>now+1000)return [];
 const rows=evidence.rows.filter(r=>dsqRecoveryKey(r.responseKey)&&Number.isSafeInteger(r.at)&&r.at<=evidence.startedAt&&r.at>=now-DSQ_RECOVERY_WINDOW);
 const matches=[];
 for(const p of pending.filter(p=>p.conversationKey===c&&p.startedAt<=evidence.startedAt)){
   const candidates=rows.filter(r=>r.at>=p.startedAt&&r.at-p.startedAt<=DSQ_RECOVERY_WINDOW);
   if(!candidates.length)continue;
   const exact=p.requestKey?candidates.filter(r=>r.requestKey===p.requestKey):[];
   const unique=exact.length===1&&pending.filter(q=>q.conversationKey===c&&q.requestKey===p.requestKey).length===1&&rows.filter(r=>r.responseKey===exact[0].responseKey).length===1;
   matches.push({p,exact:unique?exact[0]:null});
 }
 return matches;
}
async function dsqQuotaRecovery(db,account,action,evidence,now){
 let recovered=0,unverified=0,expired=0,pendingCount=0,duplicate=0,matched=0;
 await new Promise((resolve,reject)=>{const tx=db.transaction(['events','accounts'],'readwrite'),a=tx.objectStore('accounts'),e=tx.objectStore('events'),g=a.get(account);
 g.onsuccess=()=>{const meta=g.result||{account,trackingStart:now};let pending=dsqRecoveryPending(meta.pendingRecovery,now);expired=(meta.pendingRecovery||[]).filter(r=>Number.isSafeInteger(r.startedAt)&&r.startedAt<now-DSQ_RECOVERY_WINDOW).length;pendingCount=pending.length;
 if(action==='pending'){
   const id=dsqRecoveryId(evidence?.id),conversationKey=dsqRecoveryKey(evidence?.conversationKey),requestKey=dsqRecoveryKey(evidence?.requestKey),startedAt=evidence?.startedAt;
   if(!id||!conversationKey||!Number.isSafeInteger(startedAt)||startedAt<now-DSQ_RECOVERY_WINDOW||startedAt>now+1000)return;
   const lookup=e.get([account,id]);lookup.onsuccess=()=>{if(dsqQuotaRecoveryTerminal(lookup.result)){duplicate++;const filtered=pending.filter(p=>p.id!==id);pendingCount=filtered.length;if(filtered.length!==pending.length)a.put({...meta,pendingRecovery:filtered});return;}const previous=pending.find(p=>p.id===id);if(previous&&(previous.conversationKey!==conversationKey||previous.requestKey!==requestKey||previous.startedAt!==startedAt))return;pending=dsqRecoveryPending([...pending,previous||{id,conversationKey,requestKey,startedAt,kind:['normal','regeneration','continuation'].includes(evidence.kind)?evidence.kind:'unknown',tier: evidence.tierEvidence==='native-header-near-request'&&Object.hasOwn(DSQ_QUOTA_CAPS,evidence.tier)?evidence.tier:null}],now);pendingCount=pending.length;a.put({...meta,pendingRecovery:pending});};return;
 }
 const matches=dsqRecoveryMatch(pending,evidence,now);matched=matches.length;if(!matches.length){if((meta.pendingRecovery||[]).length!==pending.length)a.put({...meta,pendingRecovery:pending});return;}let i=0,dirty=false;
 const next=()=>{if(i>=matches.length){pendingCount=pending.length;a.put({...meta,pendingRecovery:pending,cycleDirty:meta.cycleDirty||dirty});return;}
  const {p,exact}=matches[i++],get=e.get([account,p.id]);get.onsuccess=()=>{const old=get.result;
   if(dsqQuotaRecoveryTerminal(old)){pending=pending.filter(x=>x.id!==p.id);next();return;}
   // Do not promote a request while it may still be completing. A normal network
   // response can resolve it first; an interrupted request is eligible after 30s.
   if(!old&&now-p.startedAt<30000){next();return;}
   const mark=()=>{if(!p.unverified){p.unverified=true;unverified++;if(old)e.put({...old,recoveryCandidate:'history-unverified'});else e.put({account,id:p.id,startedAt:p.startedAt,at:now,status:0,outcome:'unconfirmed',restriction:'no',kind:p.kind,source:'history-unverified',reason:'response-unavailable',conversationKey:p.conversationKey,requestKey:p.requestKey,tier:p.tier||null,tierEvidence:p.tier?'native-header-near-request':null});dirty=true;}next();};
   if(!exact){mark();return;}
   const qr=e.index('accountRequest').getAll([account,p.requestKey]),rr=e.index('accountResponse').getAll([account,exact.responseKey]);
   rr.onsuccess=()=>{const existing=rr.result.find(r=>r.id!==p.id&&r.outcome==='success'&&r.conversationKey===p.conversationKey&&r.requestKey===p.requestKey&&r.responseKey===exact.responseKey);
    if(existing){pending=pending.filter(x=>x.id!==p.id);if(old?.recoveryCandidate)e.put({...old,recoveryCandidate:null});duplicate++;next();return;}
    if([...qr.result,...rr.result].some(r=>r.id!==p.id&&r.outcome==='success')){mark();return;}
    // Exact native request identity, matching conversation, unique response and original timestamp.
    e.put(dsqQuotaRecoveredRow(account,p,old,exact));pending=pending.filter(x=>x.id!==p.id);dirty=true;recovered++;next();};
  };};next();
 };tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(tx.error||Error('Recovery observation write failed'));});
 try{qolBackgroundTrace("generation-recovery","generation-quota",{operation:action,recovered,unverified,expired,pending:pendingCount,duplicate,matched,originalTimestampPreserved:recovered>0});}catch{}
 return {ok:true,recovered,unverified};
}
async function dsqQuotaMessageInner(m,s){
  const dashboard=s.id===chrome.runtime.id&&s.url===chrome.runtime.getURL('your-stats.html')&&m.action==='summary'&&!s.tab?.url?.startsWith('https:');
  if(dashboard){
    const saved=(await chrome.storage.local.get('dsq-your-stats-saved-v1'))['dsq-your-stats-saved-v1'];
    const entry=Array.isArray(saved)?saved.find(a=>a.key===m.statsKey):null;
    if(!entry||!/^[a-f0-9]{64}$/.test(entry.quotaKey||''))throw Error('Reconnect once to link the local generation ledger to this saved account.');
    m={...m,accountKey:entry.quotaKey};
  }else{
    const url=new URL(s.url||s.tab?.url||'');
    if(s.id!==chrome.runtime.id||s.frameId!==0||url.protocol!=='https:'||!['spicychat.ai','www.spicychat.ai'].includes(url.hostname)||typeof m.accountKey!=='string'||!/^[0-9a-f]{64}$/.test(m.accountKey))throw Error('Verified account scope required');
  }
  let account=m.accountKey;const now=Date.now(),db=await dsqQuotaOpen();
  if(m.action==='bind'){
    if(typeof m.canonicalKey!=='string'||!/^[0-9a-f]{64}$/.test(m.canonicalKey))throw Error('Invalid canonical scope');
    await dsqQuotaBind(db,account,m.canonicalKey,now);return {ok:true,quotaState:await dsqQuotaTraceState(m,s,'scope-linked')};
  }
  const link=await idbRequest(db.transaction('accounts').objectStore('accounts').get(account));
  if(link?.aliasTarget)account=link.aliasTarget;
  if(m.action==='pending'||m.action==='recoverHistory')return dsqQuotaRecovery(db,account,m.action,m.evidence,now);
  if(m.action==='scopeInfo'||m.action==='gap'){
    let changedState=false;
    const tier=Object.hasOwn(DSQ_QUOTA_CAPS,m.tier)?m.tier:null;
    await new Promise((resolve,reject)=>{const tx=db.transaction('accounts','readwrite'),a=tx.objectStore('accounts'),g=a.get(account);g.onsuccess=()=>{const prior=g.result||{account,trackingStart:now};const n=m.action==='gap'?Math.min(256,Math.max(1,Number(m.count)||1)):0;const changed=tier&&tier!==prior.tier;if(n||changed||!prior.scopeLabel){changedState=true;a.put({...prior,scopeLabel:prior.scopeLabel||crypto.randomUUID(),coverageGaps:(prior.coverageGaps||0)+n,tier:tier||prior.tier||null,tierAt:changed?now:prior.tierAt||0,tierEvidence:tier?(m.tierEvidence==='native-header'?'native-header':'native-profile'):prior.tierEvidence||null});}};tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(tx.error||Error('Coverage write failed'));});return {ok:true,quotaState:changedState?await dsqQuotaTraceState(m,s,m.action==='gap'?'coverage-gap':'tier-change'):undefined};
  }
  if(m.action==='record'){
    const row=dsqQuotaSanitize(m.event,account,now);
    let inserted=false,traceReason=null,resolvedPending=0,mergedEvidence=false;
    await new Promise((resolve,reject)=>{
      const tx=db.transaction(['events','accounts'],'readwrite'),events=tx.objectStore('events'),accounts=tx.objectStore('accounts');
      const r=events.get([account,row.id]);
      r.onsuccess=()=>{
        const priorRow=r.result;
        const reconcile=other=>{
          const a=accounts.get(account);
          a.onsuccess=()=>{
            const prior=a.result||{account,trackingStart:row.startedAt}, pending=dsqRecoveryPending(prior.pendingRecovery,now);
            const start=pending.find(p=>p.id===row.id&&p.startedAt===row.startedAt&&p.conversationKey===row.conversationKey&&p.requestKey===row.requestKey);
            if(start?.tier){row.tier=start.tier;row.tierEvidence='native-header-near-request';}
            // A matching successful response in another observation is one generation.
            // Do not deduplicate merely by a request key (regeneration may reuse it).
            const canonical=other||priorRow;
            const late=dsqQuotaLateNetwork(canonical,row);
            const compatiblePrior=priorRow&&priorRow.startedAt===row.startedAt&&priorRow.conversationKey===row.conversationKey&&priorRow.requestKey===row.requestKey&&(!priorRow.responseKey||!row.responseKey||priorRow.responseKey===row.responseKey);
            const replace=!other&&compatiblePrior&&(priorRow.source==='history-unverified'||(priorRow.source==='network'&&!dsqQuotaRecoveryTerminal(priorRow)&&row.outcome==='success'));
            const duplicate=!!other||!!priorRow&&!replace;
            if(late){events.put(late);mergedEvidence=true;}
            if(replace&&!row.tier&&priorRow.tier){row.tier=priorRow.tier;row.tierEvidence=priorRow.tierEvidence||'legacy-unverified';}
            if(!duplicate){events.put(replace?{...row,...(row.outcome!=='success'?{recoveryCandidate:'history-unverified'}:{}),...(priorRow.source==='network'?{previousNetworkEvidence:dsqQuotaNetworkEvidence(priorRow)}:{})}:row);inserted=true;}
            const terminal=dsqQuotaRecoveryTerminal(row)||!!other||dsqQuotaRecoveryTerminal(priorRow);
            resolvedPending=terminal?pending.filter(p=>p.id===row.id).length:0;
            const tierUpdate=!duplicate&&row.tier&&row.startedAt>=(prior.tierAt||0);
            const base={...prior,pendingRecovery:pending.filter(p=>p.id!==row.id||!terminal),cycleDirty:prior.cycleDirty||replace,scopeLabel:prior.scopeLabel||crypto.randomUUID(),trackingStart:Math.min(prior.trackingStart||row.startedAt,row.startedAt),tier:tierUpdate?row.tier:prior.tier||null,tierAt:tierUpdate?row.startedAt:prior.tierAt||0,tierEvidence:tierUpdate?'native-header':prior.tierEvidence||null};
            if(duplicate){accounts.put({...base,duplicates:(prior.duplicates||0)+1});traceReason=mergedEvidence?'evidence-merged':'deduplicated';return;}
            const before=base.cycle?{active:base.cycle.episode?.active,sustained:base.cycle.episode?.sustainedAt,id:base.cycle.episode?.id,tier:base.cycle.tier}:null;
            if(base.cycle&&base.tier)base.cycle.tier=base.tier;
            const next=dsqQuotaCycleAppend(base,row);accounts.put(next);const after=next.cycle;
            if(row.restriction==='yes'||!before||next.cycleDirty||before.active!==after?.episode?.active||before.sustained!==after?.episode?.sustainedAt||before.id!==after?.episode?.id||before.tier!==after?.tier)traceReason='state-change';else if(after?.totalSuccess%100===0)traceReason='count-checkpoint';
          };
        };
        if(row.outcome==='success'&&row.responseKey&&row.conversationKey&&!dsqQuotaRecoveryTerminal(priorRow)){
          const response=events.index('accountResponse').getAll([account,row.responseKey]);
          response.onsuccess=()=>reconcile(response.result.find(x=>x.id!==row.id&&x.outcome==='success'&&dsqQuotaSameResponse(x,row))||null);
        }else reconcile(null);
      };
      tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(tx.error||Error('Observation write failed'));
    });
    if(resolvedPending||mergedEvidence)try{qolBackgroundTrace('generation-recovery','generation-quota',{operation:mergedEvidence?'network-evidence-merged':'network-confirmation',resolvedPending,recovered:0,mergedEvidence});}catch{}
    if(!inserted&&!mergedEvidence)try{qolBackgroundTrace('generation-duplicate','generation-quota',{duplicate:1});}catch{}
    if(inserted||mergedEvidence)try{qolBackgroundTrace('generation-observation','generation-quota',{at:row.at,startedAt:row.startedAt,status:row.status,outcome:row.outcome,code:row.code,kind:row.kind,tier:row.tier,tierEvidence:row.tierEvidence,headers:row.headers,reason:row.reason,mergedEvidence});}catch{}
    const quotaState=traceReason?await dsqQuotaTraceState(m,s,traceReason):undefined;
    return {ok:true,inserted,mergedEvidence,quotaState};
  }
  if(m.action==='historyTime'){
    // This is historical reply evidence, not a charged generation or recovery.
    if(!Number.isSafeInteger(m.replyAt)||m.replyAt<=now-DSQ_QUOTA_RETENTION||m.replyAt>now)throw Error('Invalid historical reply timestamp');
    await new Promise((resolve,reject)=>{
      const tx=db.transaction('accounts','readwrite'),a=tx.objectStore('accounts'),g=a.get(account);
      g.onsuccess=()=>{const prior=g.result||{account,trackingStart:now};if(m.replyAt>(prior.lastSavedReplyAt||0))a.put({...prior,lastSavedReplyAt:m.replyAt});};
      tx.oncomplete=resolve;tx.onerror=tx.onabort=()=>reject(tx.error||Error('Historical timestamp write failed'));
    });return {ok:true};
  }
  if(m.action==='nativeNotice'){
    // An explicit native limit banner is an observation, not an HTTP request.
    // Serialize read/check/write so concurrent tabs cannot restart the same notice.
    if(![2000,5000].includes(m.limit))throw Error('Invalid native limit notice');
    let inserted=false;
    await new Promise((resolve,reject)=>{
      const tx=db.transaction(['events','accounts'],'readwrite'),e=tx.objectStore('events'),a=tx.objectStore('accounts'),idx=e.index('outcomeAt');
      const r=idx.openCursor(dsqQuotaRange([account,'success'],0,now+60000),'prev');
      r.onsuccess=()=>{
        const since=(r.result?.value?.at||0)+1;
        const n=idx.openCursor(dsqQuotaRange([account,'notice'],0,now+60000),'prev');
        n.onsuccess=()=>{
          if(n.result?.value?.at>=since)return;
          // A stale banner after an observed recovery must not create another
          // episode merely because the editor reloaded or another tab opened.
          if(r.result&&m.fresh!==true){
            const later=e.index('restrictionAt').openCursor(dsqQuotaRange([account,'yes'],since,now+60000),'next');
            later.onsuccess=()=>{if(later.result)insert();};
          }else insert();
        };
        function insert(){
          const row={account,id:crypto.randomUUID(),at:now,startedAt:now,status:null,outcome:'notice',code:null,restriction:'yes',headers:{},kind:'unknown',reason:null,tier:null,source:'native-limit-notice',limit:m.limit};
          e.add(row);inserted=true;
          const g=a.get(account);g.onsuccess=()=>{const prior=g.result||{account,trackingStart:now};a.put(dsqQuotaCycleAppend({...prior,trackingStart:Math.min(prior.trackingStart||now,now)},row));};
        }
      };
      tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(tx.error||Error('Native restriction observation write failed'));
    });
    return {ok:true,inserted,quotaState:inserted?await dsqQuotaTraceState(m,s,'native-limit-notice'):undefined};
  }
  if(m.action==='resetEstimate'){
    await new Promise((resolve,reject)=>{const tx=db.transaction(['events','accounts'],'readwrite'),a=tx.objectStore('accounts'),e=tx.objectStore('events'),g=a.get(account);g.onsuccess=()=>{const prior=g.result||{account,trackingStart:now};const row={account,id:crypto.randomUUID(),at:now,startedAt:now,outcome:'reset-estimate',restriction:'no',tier:null};e.add(row);a.put(dsqQuotaCycleAppend(prior,row));};tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(tx.error||Error('Estimate reset failed'));});return {ok:true,quotaState:await dsqQuotaTraceState(m,s,'manual-estimate-reset')};
  }
  if(m.action==='clear'){
    await new Promise((resolve,reject)=>{
      const tx=db.transaction(['events','accounts'],'readwrite');const index=tx.objectStore('events').index('accountAt');
      const a=tx.objectStore('accounts'),g=a.get(account);let removed=0;
      g.onsuccess=()=>{const r=index.openCursor(dsqQuotaRange([account],0,Number.MAX_SAFE_INTEGER));r.onsuccess=()=>{const c=r.result;if(c){c.delete();removed++;c.continue();return;}a.put({account,scopeLabel:g.result?.scopeLabel||crypto.randomUUID(),trackingStart:now,tier:g.result?.tier||null,tierEvidence:g.result?.tierEvidence||null,removed:(g.result?.removed||0)+removed,duplicates:g.result?.duplicates||0,cycle:dsqQuotaCycleEmpty(),coverageGaps:0});};};tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(tx.error||Error('Observation clear failed'));
    });return {ok:true,quotaState:await dsqQuotaTraceState(m,s,'manual-history-clear')};
  }
  if(m.action==='export'){
    const tx=db.transaction('events'),r=tx.objectStore('events').index('accountAt').getAll(dsqQuotaRange([account],0,now+60000));
    const rows=await idbRequest(r);return {ok:true,events:rows.map(({account,conversationKey,requestKey,responseKey,...event})=>event)};
  }
  if(m.action!=='summary')throw Error('Unknown research operation');
  // Indexed rolling counts remain separate from the durable cycle estimate.
  // No time-based deletion or resets. Older versions' pruned rows are not recoverable.
  // Most summaries already have a current cycle. Avoid an unnecessary
  // read/write transaction on every polling tab. The serialized lane prevents
  // a ledger mutation from interleaving between this check and the counts.
  const meta=link?.aliasTarget?await idbRequest(db.transaction('accounts').objectStore('accounts').get(account)):link;
  if(meta?.cycle?.version!==DSQ_QUOTA_CYCLE_SCHEMA||meta.cycleDirty)await dsqQuotaEnsureCycle(db,account,now);
  const tx=db.transaction(['events','accounts']),events=tx.objectStore('events'),outcomes=events.index('outcomeAt');
  const [success,failed,unconfirmed,current,retained,recoveredSuccess,unverifiedRows,unverifiedNetwork]=await Promise.all([
    ...['success','failed','unconfirmed'].map(kind=>idbRequest(outcomes.count(dsqQuotaRange([account,kind],now-DSQ_QUOTA_WINDOW,now+60000)))),
    idbRequest(tx.objectStore('accounts').get(account)),idbRequest(events.index('accountAt').count(dsqQuotaRange([account],0,Number.MAX_SAFE_INTEGER))),idbRequest(events.index('accountSource').count([account,'history-recovered'])),idbRequest(events.index('accountSource').count([account,'history-unverified'])),idbRequest(events.index('accountRecoveryCandidate').count([account,'history-unverified']))
  ]);
  const cycle=current?.cycle||dsqQuotaCycleEmpty(),episode=cycle.episode;
  const tier=current?.tier||cycle.tier||null;
  // The cycle replay counts retained successes only. Historical pruning and
  // explicit clears make an all-time lifetime count unrecoverable. totalSuccess
  // remains a compatibility alias; do not label it lifetime in diagnostics.
  return {ok:true,success,failed,unconfirmed,retained,recoveredSuccess,recoveryUnverified:unverifiedRows+unverifiedNetwork,scopeLinked:!!link?.aliasTarget,scopeLabel:typeof current?.scopeLabel==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(current.scopeLabel)?current.scopeLabel:null,tier,tierEvidence:current?.tierEvidence||null,ceiling:DSQ_QUOTA_CAPS[tier]||null,coverageGaps:current?.coverageGaps||0,duplicates:current?.duplicates||0,removed:current?.removed||0,cycleReason:cycle.cycleReason||null,observedUsage:cycle.usage,retainedSuccess:cycle.totalSuccess,byKind:cycle.byKind,lifetimeSuccess:null,totalSuccess:cycle.totalSuccess,usageStart:cycle.usageStart,usageStartKind:cycle.usageStartKind,
    lastSuccess:cycle.lastSuccess,lastRestriction:cycle.lastRestriction,episode,priorEpisode:cycle.priorEpisode,
    episodeStart:episode?.start||null,episodeRequestAt:null,quotaNoticeAt:episode?.quotaNoticeAt||null,firstSuccessAfterRestriction:episode?.firstRecoveryAt||null,
    lastSavedReplyAt:current?.lastSavedReplyAt||null,trackingStart:current?.trackingStart||now,coverage:'partial',retentionDays:null};
}
dsqRegisterBackgroundMessageHandler('DS_GENERATION_QUOTA_RESEARCH','daily-message-limit',(m,s,respond)=>{dsqQuotaMessage(m,s).then(respond,e=>{try{qolBackgroundTrace('quota-storage-error','generation-quota',{operation:['record','summary','bind','scopeInfo','gap','clear','resetEstimate','export','historyTime','nativeNotice','pending','recoverHistory'].includes(m.action)?m.action:'invalid',outcome:'failed',errorCategory:dsqQuotaErrorCategory(e)},{critical:true});}catch{}respond({ok:false,error:String(e?.message||e)});});return true;});
