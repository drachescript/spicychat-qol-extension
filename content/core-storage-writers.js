// Saving and downloading QoL data. Must load after core.js.
if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";
  const DS = window.DragonScriptQoL;
  if (!DS) return;
  DS.saveOpenedChats = async function saveOpenedChats(options = {}) {
    if (options.skipBlockedCleanup !== true) {
      await DS.enforceBlockedPriorityOverOpened?.({ persist: false });
    }

    const payload = {};
    if (options.metaOnly !== true) payload[DS.OPENED_KEY] = [...DS.state.openedChats];
    if (options.idsOnly !== true) payload[DS.OPENED_META_KEY] = DS.state.openedChatMeta || {};
    await DS.storageSet(payload);

    if (DS.state?.settings?.showQuickPanel) DS.updateQuickPanel?.();
  };

  DS.saveOpenedChatMeta = function saveOpenedChatMeta(id, meta = {}) {
    if (!id) return;

    DS.state.openedChatMeta = DS.state.openedChatMeta || {};
    DS.state.openedChatMeta[id] = {
      ...(DS.state.openedChatMeta[id] || {}),
      ...meta,
      id,
      savedAt: meta.savedAt || DS.state.openedChatMeta[id]?.savedAt || Date.now(),
      lastSeenAt: Date.now()
    };
  };

  // A rapid series of card blocks must survive storage.onChanged events from
  // earlier saves. Keep these optimistic additions until the corresponding
  // write has settled, and merge them into every incoming storage snapshot.
  const pendingBlockAdds = new Map();
  let blockedWriteTail = Promise.resolve();
  DS.pendingBlockedBotAdds = pendingBlockAdds;
  DS.notePendingBotBlock = function notePendingBotBlock(id, meta = {}) {
    const botId = String(id || "").trim().toLowerCase();
    if (!botId) return null;
    const record = { meta: { ...(meta || {}), id: botId }, state: "pending" };
    pendingBlockAdds.set(botId, record);
    return record;
  };
  DS.forgetPendingBotBlock = function forgetPendingBotBlock(id) {
    pendingBlockAdds.delete(String(id || "").trim().toLowerCase());
  };
  DS.finishPendingBotBlock = function finishPendingBotBlock(id, record, saved) {
    const botId = String(id || "").trim().toLowerCase();
    const current = pendingBlockAdds.get(botId);
    if (!current || (record && current !== record)) return;
    if (!saved) {
      pendingBlockAdds.delete(botId);
      return;
    }
    current.state = "saved";
    // Keep the optimistic ID briefly so delayed storage events from an older
    // block cannot overwrite the new one before the most recent event arrives.
    setTimeout(() => {
      if (pendingBlockAdds.get(botId) === current) pendingBlockAdds.delete(botId);
    }, 2000);
  };

  // Both callback and Promise bridges are supported. An ambiguous timeout is
  // not permission to replay a mutation through a different writer.
  function blockedWriterRequest(message) {
    return new Promise(resolve => {
      let settled = false;
      const finish = value => { if (settled) return; settled = true; clearTimeout(timer); resolve(value); };
      const timer = setTimeout(() => finish({ok:false,error:"writer-timeout"}), 20000);
      const fail = error => finish({ok:false,error:String(error?.message || error || "writer-unavailable")});
      try {
        let pending;
        try { pending = chrome.runtime.sendMessage(message, response => {
          const error = chrome.runtime?.lastError;
          if (error) fail(error); else finish(response === undefined ? {ok:false,error:"no-handler"} : response);
        }); } catch { pending = chrome.runtime.sendMessage(message); }
        if (pending?.then) pending.then(value => finish(value === undefined ? {ok:false,error:"no-handler"} : value), fail);
      } catch (error) { fail(error); }
    });
  }
  function unsupportedBlockedWriter(response) {
    return /unknown|unsupported|not.implemented|no.handler|receiving end does not exist/i.test(String(response?.error || "")+" "+String(response?.message || ""));
  }
  async function verifyBlockedMutation(ids, names, remove = false) {
    const result = await DS.storageGet(remove ? [DS.BLOCKED_BOTS_KEY,"settings"] : [DS.BLOCKED_BOTS_KEY], {strict:true});
    const store = result[DS.BLOCKED_BOTS_KEY];
    if (!Array.isArray(store?.ids) || !Array.isArray(store?.names)) throw Error("Blocked list could not be read back");
    const matches = (values, expected) => {
      const actual = new Set(values.map(v => String(v).trim().toLowerCase()));
      return expected.every(v => actual.has(String(v).trim().toLowerCase()) !== remove);
    };
    if (!matches(store.ids, ids) || !matches(store.names, names)) throw Error("Blocked list mutation could not be verified");
    if (remove && (!matches(result.settings?.blockedBotIds||[],ids) || !matches(result.settings?.blockedBotNames||[],names))) throw Error("Blocked list legacy mirrors could not be verified");
    return store;
  }

  DS.saveBlockedBots = function saveBlockedBots({explicitNames=[]} = {}) {
    // Serialize full-list writes. chrome.storage.local.set is last-write-wins,
    // so two overlapping writes of a 5k+ ID list can otherwise lose a click.
    const write = async () => {
      const store = DS.state.blockedBots || (DS.state.blockedBots = { ids: [], names: [], meta: {} });
      store.ids = DS.uniqueClean([...(store.ids || []), ...pendingBlockAdds.keys()]);
      store.names = DS.uniqueClean(store.names || []);
      if (!store.meta || typeof store.meta !== "object") store.meta = {};
      for (const [id, pending] of pendingBlockAdds) {
        store.meta[id] = { ...(store.meta[id] || {}), ...pending.meta };
      }
      // rawBlockedBots mirrors confirmed storage, not an optimistic snapshot.
      // Changing it before chrome.storage reports success can resurrect a
      // failed block after the next settings refresh.
      DS.refreshFastLookupCaches?.();


      // Capture only pending intents; never replay the full optimistic list.
      const current = DS.state.blockedBots || store;
      const snapshot = {
        ids: DS.uniqueClean([...(current.ids || []), ...pendingBlockAdds.keys()]),
        names: DS.uniqueClean(current.names || []),
        meta: { ...(current.meta || {}) }
      };
      for (const [id, pending] of pendingBlockAdds) {
        snapshot.meta[id] = { ...(snapshot.meta[id] || {}), ...pending.meta };
      }
      const ids=[...pendingBlockAdds].filter(([,pending])=>pending.state==="pending").map(([id])=>id);
      const names=DS.uniqueClean(explicitNames);
      const meta=Object.fromEntries([...ids,...names.map(n=>"name:"+n)].filter(k=>Object.hasOwn(snapshot.meta,k)).map(k=>[k,snapshot.meta[k]]));
      if (!ids.length && !names.length) return true;
      let response = await blockedWriterRequest({type:"DS_BLOCKED_BOT_ADD_RECORDS",ids,names,meta});
      if(!response?.ok && unsupportedBlockedWriter(response) && DS.isNativeAndroidStorage?.() && navigator.locks?.request) {
        response=await navigator.locks.request("dsq-android-block-additions",async()=>{
          const loaded=await DS.storageGet([DS.BLOCKED_BOTS_KEY,"qolSyncBlockedRemovalProofsV1","qolSyncStateV1"],{strict:true}),current=loaded[DS.BLOCKED_BOTS_KEY];
          if(current!==undefined&&(!Array.isArray(current?.ids)||!Array.isArray(current?.names)))throw Error("Blocked list unavailable");
          const next={ids:DS.uniqueClean([...(current?.ids||[]),...ids]),names:DS.uniqueClean([...(current?.names||[]),...names]),meta:{...(current?.meta||{}),...meta}};
          if(!await DS.storageSet({[DS.BLOCKED_BOTS_KEY]:next,qolSyncBlockedRemovalProofsV1:dsqFallbackBlockProofs(loaded,ids,names,false,current)},{immediate:true}))throw Error("Block addition failed");
          return {ok:true,store:await verifyBlockedMutation(ids,names)};
        });
      }
      if(!response?.ok||!response.store)throw Error("Authoritative blocked-list writer unavailable; no stale list saved.");
      response.store = await verifyBlockedMutation(ids,names);
      DS.state.rawBlockedBots = response.store;
      const removedOpened = await DS.enforceBlockedPriorityOverOpened?.({ persist: false }) || 0;
      const payload = {};
      if (removedOpened) {
        payload[DS.OPENED_KEY] = [...DS.state.openedChats];
        payload[DS.OPENED_META_KEY] = { ...(DS.state.openedChatMeta || {}) };
      }
      const saved = !Object.keys(payload).length || await DS.storageSet(payload, { immediate: true });
      // storageSet resolves false on failure; it does not necessarily throw.
      if (Object.keys(payload).length && saved !== true) DS.setQuickStatus?.("Blocked bot saved; opened-chat cleanup could not be saved.");

      if (DS.state?.settings?.showQuickPanel) DS.updateQuickPanel?.();
      return true;
    };
    const result = blockedWriteTail.catch(() => {}).then(write);
    blockedWriteTail = result.catch(() => {});
    return result;
  };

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

  DS.removeBlockedBotRecords = function removeBlockedBotRecords(ids=[],names=[]) {
    const write=async()=>{
      for(const id of ids)DS.forgetPendingBotBlock(id);
      let response = await blockedWriterRequest({type:"DS_BLOCKED_BOT_REMOVE_RECORDS",ids,names});
      if(!response?.ok&&unsupportedBlockedWriter(response)&&DS.isNativeAndroidStorage?.()&&navigator.locks?.request){
        response=await navigator.locks.request("dsq-android-block-additions",async()=>{
          const data=await DS.storageGet([DS.BLOCKED_BOTS_KEY,"settings","qolSyncListLedgerV1","qolSyncStateV1","qolSyncBlockedRemovalProofsV1"],{strict:true}),current=data[DS.BLOCKED_BOTS_KEY],settings=data.settings||{};
          if(current!==undefined&&(!Array.isArray(current?.ids)||!Array.isArray(current?.names)))throw Error("Blocked list unavailable");
          const i=new Set(ids),n=new Set(names),next={ids:(current?.ids||[]).filter(v=>!i.has(v)),names:(current?.names||[]).filter(v=>!n.has(v)),meta:{...(current?.meta||{})}};
          for(const k of [...ids,...names,...names.map(v=>"name:"+v)])delete next.meta[k];
          if(!await DS.storageSet({[DS.BLOCKED_BOTS_KEY]:next,qolSyncBlockedRemovalProofsV1:dsqFallbackBlockProofs(data,ids,names,true,current),settingsPatch:{blockedBotIds:(settings.blockedBotIds||[]).filter(v=>!i.has(v)),blockedBotNames:(settings.blockedBotNames||[]).filter(v=>!n.has(v))}},{immediate:true}))throw Error("Block removal failed");
          return {ok:true,store:await verifyBlockedMutation(ids,names,true)};
        });
      }
      if(!response?.ok||!response.store)throw Error("Block removal could not be saved.");
      response.store = await verifyBlockedMutation(ids,names,true);
      DS.state.rawBlockedBots=response.store;
      DS.state.settings.blockedBotIds=(DS.state.settings.blockedBotIds||[]).filter(id=>!ids.includes(id));
      DS.state.settings.blockedBotNames=(DS.state.settings.blockedBotNames||[]).filter(name=>!names.includes(name));
      DS.state.blockedBots={ids:DS.uniqueClean([...response.store.ids,...(DS.state.settings.blockedBotIds||[]),...pendingBlockAdds.keys()]),names:DS.uniqueClean([...response.store.names,...(DS.state.settings.blockedBotNames||[])]),meta:{...response.store.meta}};
      DS.refreshFastLookupCaches?.();return true;
    };
    const pending=blockedWriteTail.catch(()=>{}).then(write);blockedWriteTail=pending.catch(()=>{});return pending;
  };

  // Block controls must not report success or hide their card merely because
  // an optimistic in-memory lookup contains the ID. Wait for the stored copy.
  DS.confirmBotBlockStored = async function confirmBotBlockStored(id) {
    const botId = String(id || "").trim().toLowerCase();
    if (!botId) return false;
    try { await verifyBlockedMutation([botId], []); return true; } catch { return false; }
  };

  DS.saveNotInterestedBots = async function saveNotInterestedBots() {
    DS.state.notInterestedBots.ids =
      DS.uniqueClean(DS.state.notInterestedBots.ids);

    if (!DS.state.notInterestedBots.meta || typeof DS.state.notInterestedBots.meta !== "object") {
      DS.state.notInterestedBots.meta = {};
    }

    DS.refreshFastLookupCaches?.();

    await DS.storageSet({
      [DS.NOT_INTERESTED_KEY]: DS.state.notInterestedBots
    });

    if (DS.state?.settings?.showQuickPanel) DS.updateQuickPanel?.();
  };

  DS.saveFavoriteCreators = async function saveFavoriteCreators(store = DS.state.favoriteCreators) {
    DS.state.favoriteCreators = typeof DS.normalizeCreatorStore === "function"
      ? DS.normalizeCreatorStore(store)
      : store;

    await DS.storageSet({
      [DS.FAVORITE_CREATORS_KEY]: DS.state.favoriteCreators
    });

    if (DS.state?.settings?.showQuickPanel) DS.updateQuickPanel?.();
  };

  DS.saveFollowedCreators = async function saveFollowedCreators(store = DS.state.followedCreators) {
    DS.state.followedCreators = typeof DS.normalizeFollowedCreatorStore === "function"
      ? DS.normalizeFollowedCreatorStore(store)
      : store;

    await DS.storageSet({
      [DS.FOLLOWED_CREATORS_KEY]: DS.state.followedCreators
    });

    if (DS.state?.settings?.showQuickPanel) DS.updateQuickPanel?.();
  };

  DS.saveFavoriteBots = async function saveFavoriteBots(store = DS.state.favoriteBots) {
    const source = store && typeof store === "object" ? store : {};
    const normalized = {
      ids: DS.uniqueClean(Array.isArray(source.ids) ? source.ids : []),
      meta: source.meta && typeof source.meta === "object" ? source.meta : {}
    };

    const oldIds=DS.state.favoriteBots?.ids;
    DS.state.favoriteBots = normalized;
    if(!DS.sameFavoriteIdMembership?.(oldIds,normalized.ids))DS.state.favoriteBotIdSet=new Set(normalized.ids);
    const saved=await DS.storageSet({[DS.FAVORITE_BOTS_KEY]: normalized});
    return saved===true;
  };

  DS.saveBotOrganization = async function saveBotOrganization(store = DS.state.botOrganization) {
    const next = store && typeof store === "object" ? store : { collections: [], meta: {} };
    DS.state.botOrganization = {
      collections: DS.uniqueClean(Array.isArray(next.collections) ? next.collections : []),
      folderCovers: next.folderCovers && typeof next.folderCovers === "object" ? next.folderCovers : {},
      folderScopes: next.folderScopes && typeof next.folderScopes === "object" ? next.folderScopes : {},
      meta: next.meta && typeof next.meta === "object" ? next.meta : {}
    };
    const saved = await DS.storageSet({
      [DS.BOT_ORGANIZER_KEY]: DS.state.botOrganization
    });
    if (saved === false) throw new Error("QoL could not save the bot folders. Please try again.");
    if (DS.state?.settings?.showQuickPanel) DS.updateQuickPanel?.();
    return true;
  };

  DS.saveChatOrganization = async function saveChatOrganization(store = DS.state.chatOrganization) {
    const next = store && typeof store === "object" ? store : { meta: {} };
    const previous = DS.state.chatOrganization;
    const ownership = DS.foregroundWorkToken?.();
    const value = { meta: next.meta && typeof next.meta === "object" ? next.meta : {} };
    const saved = await DS.storageSet({ [DS.CHAT_ORGANIZER_KEY]: value });
    if (saved !== true || DS.foregroundWorkCurrent?.(ownership) === false) return false;
    // A newer storage notification may already have replaced the local cache.
    if (DS.state.chatOrganization === previous) DS.state.chatOrganization = value;
    if (DS.state?.settings?.showQuickPanel) DS.updateQuickPanel?.();
    return true;
  };

  DS.saveRecentlySeenBots = async function saveRecentlySeenBots(store = DS.state.recentlySeenBots) {
    const next = store && typeof store === "object" ? store : { entries: [] };
    DS.state.recentlySeenBots = {
      entries: Array.isArray(next.entries) ? next.entries : []
    };
    await DS.storageSet({
      [DS.RECENTLY_SEEN_BOTS_KEY]: DS.state.recentlySeenBots
    });
    if (DS.state?.settings?.showQuickPanel) DS.updateQuickPanel?.();
  };

  DS.saveLaterBots = async function saveLaterBots(store = DS.state.laterBots) {
    const next = store && typeof store === "object" ? store : { ids: [], meta: {} };

    DS.state.laterBots = {
      ids: DS.uniqueClean(Array.isArray(next.ids) ? next.ids : []),
      meta: next.meta && typeof next.meta === "object" ? next.meta : {}
    };

    DS.refreshFastLookupCaches?.();

    await DS.storageSet({
      [DS.LATER_BOTS_KEY]: DS.state.laterBots
    });

    if (DS.state?.settings?.showQuickPanel) DS.updateQuickPanel?.();
  };


  DS.requestDownloadPermission = function requestDownloadPermission() {
    return new Promise(resolve => {
      try {
        chrome.runtime.sendMessage({ type: "DS_REQUEST_DOWNLOAD_PERMISSION" }, response => {
          if (chrome.runtime.lastError) return resolve(false);
          resolve(!!response?.ok);
        });
      } catch {
        resolve(false);
      }
    });
  };

  DS.downloadTextFile = async function downloadTextFile(
    text,
    filename = "spicychat-qol-export.txt",
    mimeType = "text/plain;charset=utf-8",
    options = {}
  ) {
    const value = String(text ?? "");
    const safeName = String(filename || "spicychat-qol-export.txt")
      .replace(/[\\/:*?"<>|]+/g, "-")
      .replace(/^\.+|\.+$/g, "")
      .slice(0, 180) || "spicychat-qol-export.txt";
    const safeMime = String(mimeType || "application/octet-stream").slice(0, 120);
    if (!value) return { ok: false, error: "Export payload is empty." };

    // Android saver responses are not proof of an actual file write. In
    // particular, older wrappers acknowledge requests that become 0-byte
    // downloads. Preserve single-attempt behavior to avoid double downloads.
    const expectedBytes = new TextEncoder().encode(value).byteLength;
    const androidResult = raw => {
      let result = raw;
      if (typeof result === "string" && result.trim().startsWith("{")) {
        try { result = JSON.parse(result); } catch {}
      }
      const written = result && typeof result === "object"
        ? Number(result.bytesWritten ?? result.savedBytes ?? result.fileSize ?? result.byteCount ?? NaN)
        : NaN;
      if (result === false || result?.success === false || result?.ok === false || result?.error || written === 0) {
        return { ok: false, method: "android", error: String(result?.error || "Android file export failed or wrote 0 bytes."), bytesWritten: Number.isFinite(written) ? written : null };
      }
      if (Number.isFinite(written) && written >= expectedBytes) {
        return { ok: true, method: "android", bytesWritten: written };
      }
      return { ok: false, method: "android", accepted: true,
        error: "Android accepted the export but did not confirm the saved byte count." };
    };
    const androidPayload = {
      text: value, content: value, filename: safeName, fileName: safeName,
      mimeType: safeMime, byteLength: expectedBytes
    };
    const timedNativeCall = async promise => {
      let timer;
      try {
        return await Promise.race([
          Promise.resolve(promise),
          new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("Android file saver timed out; save not verified.")), 25000); })
        ]);
      } finally { clearTimeout(timer); }
    };
    if (typeof window._dsRequestExport === "function") {
      try {
        const response = await timedNativeCall(window._dsRequestExport(value, safeName));
        return androidResult(response);
      } catch (error) {
        return { ok: false, method: "android", error: String(error?.message || error) };
      }
    }
    if (window.flutter_inappwebview?.callHandler) {
      try {
        const response = await timedNativeCall(window.flutter_inappwebview.callHandler("exportChat", JSON.stringify(androidPayload)));
        return androidResult(response);
      } catch (error) {
        // A rejected operation may still have reached native code; never
        // silently retry via another handler and create duplicate downloads.
        return { ok: false, method: "android", error: String(error?.message || error) };
      }
    }

    // Ask for the optional downloads permission while the initiating click is
    // still fresh. Firefox/Opera can be stricter about downloads started after
    // a long async crawl, so the background download manager is preferred when
    // permission is available. Denial is harmless: the Blob fallback remains.
    if (options.requestPermission !== false) {
      try { await DS.requestDownloadPermission?.(); } catch {}
    }

    try {
      const managed = await new Promise(resolve => {
        chrome.runtime.sendMessage({
          type: "DS_DOWNLOAD_TEXT_FILE",
          text: value,
          filename: safeName,
          mimeType: safeMime
        }, response => {
          if (chrome.runtime.lastError) resolve(null);
          else resolve(response || null);
        });
      });
      if (managed?.ok) return { ok: true, method: "browser-manager", downloadId: managed.downloadId };
    } catch {}

    // Permission-free fallback for Chromium/Opera/Firefox. Keep the object URL
    // alive long enough for browsers that consume the click asynchronously.
    try {
      const blob = new Blob([value], { type: safeMime });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = safeName;
      anchor.rel = "noopener";
      anchor.style.display = "none";
      (document.body || document.documentElement).appendChild(anchor);
      try {
        anchor.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window }));
      } catch {
        anchor.click();
      }
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      return { ok: true, method: "blob-link" };
    } catch (error) {
      return { ok: false, error: error?.message || String(error) };
    }
  };

  DS.savePersonas = async function savePersonas(personas) {
    DS.state.savedPersonas = DS.cleanPersonas(personas);

    await DS.storageSet({
      [DS.PERSONAS_KEY]: DS.state.savedPersonas
    });

    if (DS.state?.settings?.showQuickPanel) DS.updateQuickPanel?.();
  };
})();
}
