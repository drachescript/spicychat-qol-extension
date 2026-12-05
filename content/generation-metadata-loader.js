// Avoid installing early API/network hooks on per-tab-disabled page loads.
if (!(() => { try {
    if (sessionStorage.getItem("ds-qol-tab-paused-v1") !== "1") return false;
    return !(/dsQol(?:BotStatusWorker|RecommendationWorker|LorebookBackupWorker|ListingRefillWorker|QuickDislikeWorker|QuickLessLikeWorker)=1/i.test(location.search) || /^(?:bot-status|lorebook-backup|recommendation|listing-refill|quick-dislike|less-like)$/.test(String(sessionStorage.getItem("dsQolBackgroundWorkerKind") || "")));
  } catch { return false; } })()) {
(() => {
  "use strict";

  // The dedicated owner-editor backup reads native hydrated controls only.
  // Do not start unrelated bridges or settings listeners on every editor load.
  if (/^\/chatbot\/edit\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\/?$/i.test(location.pathname) &&
      new URLSearchParams(location.search).get("dsQolBotBackupWorker") === "1") return;


  const bootstrapParams = new URLSearchParams(location.search || "");
  const botStatusBootstrap = bootstrapParams.get("dsQolBotStatusWorker") === "1";
  if (botStatusBootstrap) {
    // Persist this before SpicyChat's router gets a chance to rewrite/reload the
    // Home URL. sessionStorage is tab-scoped, so it never marks other tabs.
    try { sessionStorage.setItem("dsQolBackgroundWorkerKind", "bot-status"); } catch {}
  }
  let sessionWorkerKind = "";
  try { sessionWorkerKind = String(sessionStorage.getItem("dsQolBackgroundWorkerKind") || ""); } catch {}
  if (
    sessionWorkerKind === "bot-status" ||
    botStatusBootstrap ||
    bootstrapParams.get("dsQolRecommendationWorker") === "1" ||
    bootstrapParams.get("dsQuickLessLike") === "1"
  ) {
    // Background API helpers do not need generation metadata/timestamp
    // interception. Keep only the auth/API bridge required by their task.
    return;
  }

  const SOURCE = "spicychat-qol-generation-metadata";
  const CONTROL_SOURCE = "spicychat-qol-generation-metadata-control";
  const BUFFER_KEY = "__DSQ_GENERATION_METADATA_BUFFER__";

  // Early quota events can arrive before document_idle. Never silently drop
  // them just because the visual tracker has not initialized.
  const quotaBuffer=window.__DSQ_QUOTA_BUFFER__={rows:[],dropped:0};
  window.addEventListener('ds-qol-quota-scoped-v1',event=>{
    let row;try{row=JSON.parse(event.detail);}catch{return;}
    if(!row||!['scope','bind','generation','pending','recovery-history'].includes(row.type))return;
    if(typeof window.__DSQ_QUOTA_RECEIVE__==='function'){window.__DSQ_QUOTA_RECEIVE__(row);return;}
    if(quotaBuffer.rows.length>=256){quotaBuffer.rows.shift();quotaBuffer.dropped++;}
    quotaBuffer.rows.push(row);
  });
  // Only sanitized local operation labels and a request-derived hashed scope.
  window.addEventListener('ds-qol-stats-action-v1',event=>{
    if(!quotaEnabled||window.__DSQ_TAB_GATE__?.paused)return;
    try{const row=JSON.parse(event.detail);if(!/^[a-f0-9]{64}$/.test(row.key)||!['conversation-clear','conversation-update','lorebook-entry-create','lorebook-entry-delete','character-update','rulebook-create','rulebook-attach'].includes(row.kind))return;
      chrome.runtime.sendMessage({type:'DSQ_STATS_ACTION',action:'record',row},()=>{void chrome.runtime.lastError;});}catch{}
  });
  let injected = false;
  let enabled = false;
  let quotaEnabled = false, openedTracking = false, performanceDiagnostics = false;
  window.__DSQ_OPENED_EVIDENCE_BUFFER__ ||= [];
  window.addEventListener("ds-qol-opened-evidence-v1",event=>{if(window.DragonScriptQoL?.state?.openedClickTrackerInstalled)return;try{const row=JSON.parse(event.detail);const buffer=window.__DSQ_OPENED_EVIDENCE_BUFFER__;if(buffer.length<32)buffer.push(row);}catch{}});
  const lifecycle=globalThis.DSQAndroidLifecycle;
  window.addEventListener("ds-qol-android-generation-v1",e=>{try{const row=JSON.parse(e.detail); lifecycle?.activity("generation",row.id,row.phase);}catch{}});

  window[BUFFER_KEY] = Array.isArray(window[BUFFER_KEY]) ? window[BUFFER_KEY] : [];

  // Persist the same event that drives the message display, before any cosmetic
  // scheduling or Toolkit compatibility can suppress rendering. No extra API reads.
  const storageMeasurements = window.__DSQ_MODEL_STORAGE_METRICS__ = Object.assign(Object.create(null), {generationMetadataCollectorReady:1,generationMetadataWriteAttempts:0});
  window.__DSQ_REPORT_MODEL_STORAGE__ = function(reply,source="unknown",submitted=0,roundTripMs=0) {
    const m=storageMeasurements,add=(k,n=1)=>{if(Number.isSafeInteger(n)&&n>=0)m[k]=(m[k]||0)+n;};
    add('generationMetadataWriteAttempts');
    if(source==='live')add('generationMetadataLiveAttempts');
    if(source==='display')add('generationMetadataDisplayAttempts');
    add('generationMetadataSubmitted',submitted);
    add('generationMetadataRoundTripMs',Math.max(0,Math.round(roundTripMs)));
    for(const [field,suffix] of Object.entries({queueWaitMs:'QueueWaitMs',cacheReadMs:'CacheReadMs',ledgerMs:'LedgerMs',mergeMs:'MergeMs',cacheWriteMs:'CacheWriteMs',cacheWrites:'CacheWrites',ledgerCandidates:'LedgerCandidates',ledgerAdded:'LedgerAdded',ledgerUpdated:'LedgerUpdated',retained:'Retained'}))if(Number.isSafeInteger(reply?.[field])&&reply[field]>=0)add('generationMetadata'+suffix,reply[field]);
    if(Number.isFinite(reply?.writeDurationMs)&&reply.writeDurationMs>=0){const ms=Math.round(reply.writeDurationMs);add('generationMetadataWriteDurationMs',ms);add('generationMetadataWriteSamples');m.generationMetadataLastWriteMs=ms;m.generationMetadataMaxWriteMs=Math.max(m.generationMetadataMaxWriteMs||0,ms);}
    if(!reply?.ok){add('generationMetadataSaveFailures');return;}
    add('generationMetadataAccepted',reply.accepted??0);add('generationMetadataEvicted',reply.evicted??0);add('generationMetadataLedgerSaved',reply.ledgerSaved??0);
    if(Number.isSafeInteger(reply.modelBearing)&&reply.modelBearing>=0)m.generationMetadataModelBearing=reply.modelBearing;
    if(reply.ledgerError)add('generationMetadataLedgerFailures');
  };
  const liveWrites = new Map();
  const modelFields = ["requestedModel", "responseEngine", "actualModel", "serverModel"];
  const numberFields = ["elapsedMs", "estimatedTokens", "promptTokens", "contextLimit"];
  const idPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
  function nativeGenerationPatch(value) {
    if (!value || value.role !== "bot" || value.modelResponseObserved !== true || !idPattern.test(value.id || "") || !idPattern.test(value.conversationId || "")) return null;
    const at = typeof value.createdAt === "number" ? value.createdAt : Date.parse(value.createdAt);
    if (!Number.isSafeInteger(at) || at <= 0) return null;
    const row = {id:value.id,conversationId:value.conversationId,role:"bot",createdAt:at,modelResponseObserved:true,previousId:value.previousId,continued:value.continued===true,isAlternative:value.isAlternative===true};
    if (/^[a-f0-9]{64}$/.test(value.accountScope || "")) row.accountScope=value.accountScope;
    for (const k of modelFields) if (typeof value[k] === "string") row[k]=value[k];
    for (const k of numberFields) if (typeof value[k] === "number" && Number.isFinite(value[k])) row[k]=value[k];
    const settings=value.settings||value.inferenceSettings||{};
    const mapping={maxTokens:["max_new_tokens","max_tokens","maxTokens"],temperature:["temperature"],topP:["top_p","topP"],topK:["top_k","topK"],repetitionPenalty:["repetition_penalty","repetitionPenalty"],presencePenalty:["presence_penalty","presencePenalty"],frequencyPenalty:["frequency_penalty","frequencyPenalty"]};
    row.settings={};for(const [key,aliases] of Object.entries(mapping)){const v=aliases.map(k=>settings[k]).find(v=>typeof v==="number"&&Number.isFinite(v));if(v!==undefined)row.settings[key]=v;}
    return row;
  }
  function persistNativeGeneration(value) {
    if (!enabled || window.__DSQ_TAB_GATE__?.paused) return;
    const row=nativeGenerationPatch(value);if(!row)return;
    const key=row.id+":"+row.createdAt;if(liveWrites.has(key))return;
    storageMeasurements.generationMetadataLiveCaptured=(storageMeasurements.generationMetadataLiveCaptured||0)+1;
    if(!row.accountScope)storageMeasurements.generationMetadataLiveUnscoped=(storageMeasurements.generationMetadataLiveUnscoped||0)+1;
    if(liveWrites.size>=64){liveWrites.delete(liveWrites.keys().next().value);storageMeasurements.generationMetadataPendingDropped=(storageMeasurements.generationMetadataPendingDropped||0)+1;}
    const job={attempts:0};liveWrites.set(key,job);
    function attempt(){
      if(liveWrites.get(key)!==job||!enabled||window.__DSQ_TAB_GATE__?.paused){liveWrites.delete(key);return;}
      job.attempts++;
      if(job.attempts>1)storageMeasurements.generationMetadataRetries=(storageMeasurements.generationMetadataRetries||0)+1;
      const sentAt=performance.now();
      let settled=false;const timer=setTimeout(()=>finish(null),15000);
      function finish(reply){if(settled)return;settled=true;clearTimeout(timer);window.__DSQ_REPORT_MODEL_STORAGE__(reply,"live",1,performance.now()-sentAt);
        if(reply?.ok&&(row.accountScope&&modelFields.some(k=>!!row[k])?reply.ledgerSaved===1:reply.retained===1)){liveWrites.delete(key);const root=document.documentElement;if(root){root.dataset.dsqNativeModelSaved=String(Number(root.dataset.dsqNativeModelSaved||0)+1);root.dataset.dsqNativeModelCacheSize=String(reply.modelBearing||0);}return;}
        if(job.attempts<3)setTimeout(attempt,job.attempts*1500);else{storageMeasurements.generationMetadataTerminalFailures=(storageMeasurements.generationMetadataTerminalFailures||0)+1;liveWrites.delete(key);const root=document.documentElement;if(root)root.dataset.dsqNativeModelSaveFailures=String(Number(root.dataset.dsqNativeModelSaveFailures||0)+1);}}
      try{chrome.runtime.sendMessage({type:"DSQ_MESSAGE_METADATA_PATCH",rows:[row]},reply=>finish(chrome.runtime.lastError?null:reply));}catch{finish(null);}
    }attempt();
  }
  window.addEventListener("ds-qol-native-model-v1",event=>{try{persistNativeGeneration(JSON.parse(event.detail));}catch{}});
  window.addEventListener("message", event => {
    if (event.source !== window || event.data?.source !== SOURCE) return;


    if(event.data?.type==="DSQ_METADATA_MEASUREMENTS"){
      if(performanceDiagnostics)for(const key of ["generationObserverHistoryRows","generationObserverHistoryNormalizeMs","generationObserverFetchClones","generationObserverCloneSyncMs","generationObserverFetchReadWallMs","generationObserverProcessingMs","generationObserverParseFailures","generationObserverXhrReads","generationObserverXhrReadMs"]){const v=event.data.payload?.[key];if(typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<1e12)storageMeasurements[key]=v;}
      return;
    }
    if (window.__DSQ_GENERATION_METADATA_READY__) return;
    const buffer = window[BUFFER_KEY];
    buffer.push(event.data);
    if (buffer.length > 160) buffer.splice(0, buffer.length - 160);
  });

  function sendState() {
    window.postMessage({
      source: CONTROL_SOURCE,
      type: "DSQ_GENERATION_METADATA_ENABLED",
      enabled, quotaEnabled, openedTracking, performanceDiagnostics, androidActivity: lifecycle?.managed === true
    }, "*");
  }

  function injectBridge() {
    if (injected) {
      sendState();
      return;
    }

    const path = "content/generation-metadata-bridge.js";
    let url = globalThis.DSQBrowserApiCompat?.extensionUrl?.(path);
    // Preserve older Android/WebExtension injectors without the helper.
    if (!url) try { url = globalThis.chrome?.runtime?.getURL?.(path); } catch {}
    if (!url) try { url = globalThis.browser?.runtime?.getURL?.(path); } catch {}
    if (!url) return;
    injected = true;
    const script = document.createElement("script");
    script.src = url;
    script.async = false;
    script.dataset.dsQolGenerationMetadataBridge = "1";
    script.addEventListener("load", () => {
      sendState();
      script.remove();
    }, { once: true });
    script.addEventListener("error", () => {
      injected = false; // Permit a settings-triggered retry after transient failures.
      script.remove();
    }, { once: true });
    const append = () => {
      const root = document.documentElement || document.head || document.body;
      if (!root) return;
      try { root.appendChild(script); }
      catch { injected = false; script.remove(); }
    };

    if (document.documentElement || document.head || document.body) append();
    else document.addEventListener("readystatechange", append, { once: true });
  }

  function setEnabled(nextEnabled, nextQuota = quotaEnabled) {
    const next = !!nextEnabled, quota = !!nextQuota;
    if (enabled === next && quotaEnabled === quota) {
      if ((next || quota || openedTracking || lifecycle?.managed) && !injected) injectBridge();
      return;
    }
    enabled = next; quotaEnabled = quota;
    if (enabled || quotaEnabled || openedTracking || lifecycle?.managed) injectBridge();
    else if (injected) sendState();
  }

  function applySettings(settings) {
    // Capture generation responses whenever QoL requests metadata or context
    // diagnostics, regardless of which extension draws the visual statistics.
    const nextOpened=!!settings?.enabled&&settings?.trackOpenedChats===true;
    const changedOpened=nextOpened!==openedTracking;openedTracking=nextOpened;
    const nextDiagnostics=settings?.performanceDiagnostics===true, changedDiagnostics=nextDiagnostics!==performanceDiagnostics;performanceDiagnostics=nextDiagnostics;
    setEnabled(!!settings?.enabled && metadataRequested(settings), !!settings?.enabled && settings?.dailyMessageLimitTrackerEnabled === true);
    if((changedOpened||changedDiagnostics)&&injected)sendState();
  }


  function metadataRequested(settings) {
    return !!(
      settings?.dailyMessageLimitTrackerEnabled === true ||
      settings?.showGenerationMetadata ||
      settings?.showMessageTimestamps ||
      settings?.showGenerationModel ||
      settings?.showGenerationElapsed ||
      settings?.showGenerationSettings ||
      settings?.enableContextWindowWarning ||
      settings?.nativeMemoryQualityProbe
    );
  }

  window.__DSQ_SET_GENERATION_METADATA_ENABLED__ = setEnabled;

  const GRANULAR_SETTING_PREFIX = "dsSettingV1:";
  const watchedSettingNames = ["enabled", "saiToolkitCompatibility", "showGenerationMetadata", "showMessageTimestamps", "showGenerationModel", "showGenerationElapsed", "showGenerationSettings", "enableContextWindowWarning", "nativeMemoryQualityProbe", "dailyMessageLimitTrackerEnabled", "trackOpenedChats", "performanceDiagnostics"];
  const watchedSettings = {};

  function settingStorageKey(name) { return `${GRANULAR_SETTING_PREFIX}${name}`; }

  function hydrateWatchedSettings(result = {}) {
    const next = { ...(result.settings || {}) };
    for (const name of watchedSettingNames) {
      const key = settingStorageKey(name);
      if (Object.prototype.hasOwnProperty.call(result, key)) next[name] = result[key];
    }
    if (!Object.hasOwn(next,"dailyMessageLimitTrackerEnabled")) next.dailyMessageLimitTrackerEnabled=true;
    Object.assign(watchedSettings, next);
    return watchedSettings;
  }

  function applyWatchedChanges(changes = {}) {
    let changed = false;
    if (changes.settings) { Object.assign(watchedSettings, changes.settings.newValue || {}); changed = true; }
    for (const name of watchedSettingNames) {
      const change = changes[settingStorageKey(name)];
      if (!change) continue;
      if (change.newValue === undefined) delete watchedSettings[name];
      else watchedSettings[name] = change.newValue;
      changed = true;
    }
    return changed;
  }

  // A missing storage reply must not enable an optional interceptor.
  const compat = globalThis.DSQBrowserApiCompat;
  function refreshWatched(){
    void compat?.readLocal?.(["settings", ...watchedSettingNames.map(settingStorageKey)]).then(result => {
      if (result) applySettings(hydrateWatchedSettings(result));
    }).catch(() => {});
  }
  if(lifecycle?.managed)injectBridge();
  lifecycle?.subscribe((next,previous,reason)=>{
    if(!previous)injectBridge();
    else if(injected)sendState();
    if(lifecycle.canStart()&&(!previous||!previous.foreground||!previous.appVisible||previous.handoff||reason==='account-change'))refreshWatched();
  });
  refreshWatched();
  compat?.watchLocal?.((changes, areaName) => {
    if (areaName !== "local" || lifecycle?.canStart()===false || !applyWatchedChanges(changes)) return;
    applySettings(watchedSettings);
  });
})();

}
