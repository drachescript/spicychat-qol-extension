if (!window.__DSQ_TAB_GATE__?.paused) {
(() => {
  "use strict";

  const DS = window.DragonScriptQoL;
  if (!DS) return;

  // Message metadata handling is adapted from S.AI Toolkit by OnyxMizuna.
  // S.AI Toolkit is licensed under GPL-3.0.
  // https://github.com/OnyxMizuna/SAI-Toolkit

  const STORAGE_KEY = "messageGenerationMetadata";
  const SOURCE = "spicychat-qol-generation-metadata";
  const BUFFER_KEY = "__DSQ_GENERATION_METADATA_BUFFER__";
  const MAX_RECORDS = 15000;
  const pendingRecords = new Map();
  let saving = false;

  let records = {};
  let loadPromise = null;
  let saveTimer = null;
  let displaySaveFailures = 0;
  let metadataRetryTimers = [];
  let initializedRoute = "";
  let lastDisplaySignature = "";
  const dirtyRecordIds = new Set();
  const MODEL_UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
  const historicalFields = ["requestedModel", "responseEngine", "actualModel", "serverModel", "toolkitModel"];
  let historical = null;
  function historicalTime(value) {
    const n = typeof value === "number" ? value : typeof value === "string" && /^\d{13}$/.test(value) ? Number(value) : typeof value === "string" && /^\d{4}-\d\d-\d\dT/.test(value) ? Date.parse(value) : NaN;
    return Number.isSafeInteger(n) && n >= 946684800000 && n <= 8640000000000000 ? n : null;
  }
  function historicalState() {
    const route = String(location.pathname || "");
    const conversationId = String(DS.getPageState?.()?.conversationId || "").toLowerCase();
    if (!historical || historical.route !== route || historical.conversationId !== conversationId) {
      historical = {route, conversationId, observed: new Map(), attempted: new Set(), rows: new Map(), toolkitAttempted: new Set(), scope: null, auth: null, busy: false, retryAt: 0, failures: 0};
    }
    return historical;
  }
  const historicalAuth = () => document.documentElement?.getAttribute("data-ds-card-token-main-auth") === "1" ? document.documentElement.getAttribute("data-ds-card-token-main-auth-at") : null;
  function noteHistoricalVersion(row, conversationId) {
    const state = historicalState();
    const id = String(row?.id || "").toLowerCase(), at = historicalTime(row?.createdAt);
    if (!MODEL_UUID.test(id) || !MODEL_UUID.test(state.conversationId) || String(conversationId || "").toLowerCase() !== state.conversationId || row?.role !== "bot" || at === null) return;
    // Only message versions observed on this route in this document, not a
    // possibly outdated cache record or the timestamp of a current model.
    if ((state.observed.get(id) || 0) > at) return false;
    const changed = state.observed.get(id) !== at;
    if (changed) {
      const old = state.observed.get(id);
      if (old !== undefined) { state.rows.delete(id); state.attempted.delete(id + ":" + old); }
      state.observed.set(id, at);
    }
    while (state.observed.size > 2400) {
      const first = state.observed.keys().next().value;
      state.attempted.delete(first + ":" + state.observed.get(first)); state.rows.delete(first); state.observed.delete(first);
    }
    return changed;
  }
  function historicalRecord(id, base) {
    const state = historicalState();
    const key = String(id).toLowerCase();
    const row = state.auth && state.auth === historicalAuth() ? state.rows.get(key) : null;
    if (!row || state.observed.get(key) !== row.createdAt) return base;
    const exact = base && String(base.conversationId).toLowerCase() === state.conversationId && historicalTime(base.createdAt) === row.createdAt && base.accountScope && state.scope?.split(":").includes(base.accountScope) ? base : {};
    const result = {...exact, id:key, conversationId:state.conversationId, createdAt:row.createdAt, role:"bot", historicalRecovered:true};
    for (const field of historicalFields) {
      if (exact[field] && row[field] && exact[field] !== row[field]) result.conflictingModel = true;
      if (exact[field] || row[field]) result[field] = exact[field] || row[field];
    }
    result.conflictingModel = !!(result.conflictingModel || exact.conflictingModel || row.conflictingModel);
    result.evidenceOrigins = row.evidenceOrigins;
    result.importedEvidence = row.evidenceOrigins?.some(x=>x==='imported-portable'||x==='imported-legacy'||x==='imported-research')===true;
    // Historical labels do not establish a newly captured live generation.
    // In particular, do not feed imported prompt counts into the context meter.
    return result;
  }
  async function recoverVisibleModels(roots, settings) {
    if (!modelDisplayRequested(settings) || DS.sharedRuntimeCapability?.("historicalModelLookup")!==true || !DS.readObservedAccountScope || DS.canStartForegroundWork?.() === false || document.hidden || DS.isQolWorkerTab?.() || DS.state?.bulkChatHistoryLoadActive) return;
    const state = historicalState(), auth = historicalAuth();
    if (!auth || !MODEL_UUID.test(state.conversationId) || state.busy || state.failures >= 3 || Date.now() < state.retryAt) return;
    const wanted = new Map(),toolkitWanted=new Map();
    for (const root of roots) {
      if (wanted.size >= 64) break;
      if (!root?.isConnected || !isAiMessage(root) || DS.isMessageEditPending?.(root)) continue;
      const id = String(root.id || "").replace(/^message-/, "").toLowerCase(), at = state.observed.get(id);
      if (!at) continue;
      const base = records[id];
      if(settings.saiToolkitCompatibility!==false && settings.toolkitStatsState!=="disabled"){
        const block=matchingToolkitStats(root);
        const label=observedToolkitLabel(root,block,toolkitDisplayRows(block));
        if(label&&toolkitWanted.size<64&&!(state.auth===auth&&state.toolkitAttempted.has(id+":"+at+":"+label)))toolkitWanted.set(id,{id,createdAt:at,toolkitModel:label});
      }
      if (!toolkitWanted.has(id) && base && historicalTime(base.createdAt) === at && String(base.conversationId).toLowerCase() === state.conversationId && (base.conflictingModel || (base.actualModel && base.responseEngine))) continue;
      if (state.auth === auth && state.attempted.has(id + ":" + at)) continue;
      wanted.set(id, {id, createdAt:at});
    }
    if (!wanted.size && !toolkitWanted.size && !(state.rows.size && state.auth !== auth)) return;
    state.busy = true;
    const ownership = DS.foregroundWorkToken?.();
    const valid = () => historicalState() === state && !document.hidden && DS.foregroundWorkCurrent?.(ownership) !== false && DS.canStartForegroundWork?.() !== false && DS.state?.settings?.enabled && modelDisplayRequested(DS.state.settings);
    const identityKey = value => value ? value.scope + ":" + (value.importedScope || "") : "";
    const repaint = ids => {for (const id of ids) {const root = document.getElementById("message-" + id); if (root?.isConnected) applyToMessage(root, DS.state.settings);}};
    const defer = () => {state.retryAt=Date.now()+5000;state.failures++;};
    try {
      const identity = await DS.readObservedAccountScope();
      if (!valid() || !identity || historicalAuth() !== auth) {defer();return;}
      const scopeChanged = state.scope !== identityKey(identity);
      const authChanged = state.auth !== auth;
      const oldIds = scopeChanged ? [...state.rows.keys()] : authChanged ? [...wanted.keys()].filter(id=>state.rows.has(id)) : [];
      // Imported account identity may temporarily become unavailable. If the
      // bearer identity itself changes, require fresh history observations.
      const accountChanged = !!state.scope && state.scope.split(":")[0] !== identity.scope;
      if (scopeChanged) {state.rows.clear();state.attempted.clear();state.toolkitAttempted.clear();state.scope=identityKey(identity);}
      if (accountChanged) state.observed.clear();
      state.auth = auth;
      if (oldIds.length) repaint(oldIds);
      const refs = [...wanted.values()].filter(ref => !state.attempted.has(ref.id + ":" + ref.createdAt) && state.observed.get(ref.id) === ref.createdAt);
      const reply = refs.length ? await new Promise(resolve => {
        let done=false; const timer=setTimeout(()=>finish(null),8000);
        function finish(value){if(done)return;done=true;clearTimeout(timer);resolve(value);}
        try {chrome.runtime.sendMessage({type:"DSQ_MESSAGE_METADATA_LOOKUP",accountScope:identity.scope,importedScope:identity.importedScope,conversationId:state.conversationId,refs},value=>finish(chrome.runtime.lastError?null:value));}catch{finish(null);}
      }) : {ok:true,rows:[]};
      const after = await DS.readObservedAccountScope();
      if (!valid() || identityKey(after)!==state.scope || historicalAuth()!==auth || !reply?.ok || !Array.isArray(reply.rows)) {defer();return;}
      state.failures=0;
      const expected = new Map(refs.map(ref=>[ref.id,ref.createdAt]));
      for (const ref of refs) if(state.observed.get(ref.id)===ref.createdAt)state.attempted.add(ref.id+":"+ref.createdAt);
      const changed=[];
      for (const row of reply.rows) {
        if (!row || row.conversationId!==state.conversationId || expected.get(row.id)!==row.createdAt || state.observed.get(row.id)!==row.createdAt || !expected.has(row.id)) continue;
        state.rows.set(row.id,row);changed.push(row.id);
      }
      // A Toolkit display label is an unverified hint, not native model evidence.
      // Do not dump Toolkit storage or overwrite a retained label when its
      // display detail setting changes. Only exact observed message versions.
      const hints=[];
      for(const hint of toolkitWanted.values()){
        const key=hint.id+":"+hint.createdAt+":"+hint.toolkitModel;
        if(state.observed.get(hint.id)!==hint.createdAt||state.toolkitAttempted.has(key))continue;
        const root=document.getElementById('message-'+hint.id),block=matchingToolkitStats(root);
        if(!root?.isConnected||observedToolkitLabel(root,block,toolkitDisplayRows(block))!==hint.toolkitModel)continue;
        if(state.rows.get(hint.id)?.toolkitModel){state.toolkitAttempted.add(key);continue;}
        hints.push({...hint,conversationId:state.conversationId,role:'bot',accountScope:identity.scope});
      }
      if(hints.length&&valid()&&historicalAuth()===auth){
        const saved=await new Promise(resolve=>{let done=false;const timer=setTimeout(()=>finish(null),8000);function finish(v){if(done)return;done=true;clearTimeout(timer);resolve(v);}
          try{chrome.runtime.sendMessage({type:'DSQ_MESSAGE_METADATA_PATCH',toolkitVisible:true,rows:hints},v=>finish(chrome.runtime.lastError?null:v));}catch{finish(null);}});
        const current=await DS.readObservedAccountScope();
        if(valid()&&identityKey(current)===state.scope&&historicalAuth()===auth&&saved?.ok&&saved.retained===hints.length){
          for(const hint of hints){if(state.observed.get(hint.id)!==hint.createdAt)continue;
            state.toolkitAttempted.add(hint.id+":"+hint.createdAt+":"+hint.toolkitModel);
            const prior=state.rows.get(hint.id)||{};state.rows.set(hint.id,{...prior,id:hint.id,createdAt:hint.createdAt,conversationId:hint.conversationId,toolkitModel:prior.toolkitModel||hint.toolkitModel});changed.push(hint.id);
          }
        }else defer();
      }
      while(state.toolkitAttempted.size>2400)state.toolkitAttempted.delete(state.toolkitAttempted.values().next().value);
      repaint(changed);
      const perf=DS.state.runtimePerformance||(DS.state.runtimePerformance={});
      perf.historicalModelLocalLookups=(perf.historicalModelLocalLookups||0)+1;
      perf.historicalModelLocalRefs=(perf.historicalModelLocalRefs||0)+refs.length;
      perf.historicalModelLocalHits=(perf.historicalModelLocalHits||0)+changed.length;
    } catch {defer();}
    finally {state.busy=false;}
  }

  function clean(value) {
    return String(value || "").replace(/\s+/g, " ").trim();
  }

  function numberOrNull(value) {
    if (value == null || value === "" || typeof value === "boolean") return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  function normalizeSettings(value) {
    if (!value || typeof value !== "object") return null;
    return {
      maxTokens: numberOrNull(value.max_new_tokens ?? value.max_tokens ?? value.maxTokens),
      temperature: numberOrNull(value.temperature),
      topP: numberOrNull(value.top_p ?? value.topP),
      topK: numberOrNull(value.top_k ?? value.topK),
      repetitionPenalty: numberOrNull(value.repetition_penalty ?? value.repetitionPenalty),
      presencePenalty: numberOrNull(value.presence_penalty ?? value.presencePenalty),
      frequencyPenalty: numberOrNull(value.frequency_penalty ?? value.frequencyPenalty)
    };
  }

  function normalizeRecord(value) {
    if (!value || typeof value !== "object" || !value.id) return null;
    return {
      id: String(value.id),
      conversationId: value.conversationId ? String(value.conversationId) : null,
      role: String(value.role || ""),
      createdAt: value.createdAt || null,
      requestedModel: clean(value.requestedModel || value.inferenceModel).slice(0, 160),
      responseEngine: clean(value.responseEngine || value.engine).slice(0, 160),
      // Keep verified server model selection distinct from the requested alias,
      // engine/backend and any unverified generic response `model` field.
      actualModel: clean(value.actualModel).slice(0, 160),
      serverModel: clean(value.serverModel || value.model).slice(0, 160),
      modelResponseObserved: value.modelResponseObserved === true,
      conflictingModel: value.conflictingModel === true,
      settings: normalizeSettings(value.settings || value.inferenceSettings),
      elapsedMs: numberOrNull(value.elapsedMs),
      estimatedTokens: numberOrNull(value.estimatedTokens),
      promptTokens: numberOrNull(value.promptTokens),
      contextLimit: numberOrNull(value.contextLimit),
      previousId: value.previousId ? String(value.previousId) : null,
      generationKind: ["normal","regeneration","continuation"].includes(value.generationKind)?value.generationKind:null,
      continued: !!value.continued,
      isAlternative: !!value.isAlternative,
      updatedAt: Date.now()
    };
  }

  function ensureLoaded() {
    // A history event and the first DOM pass can arrive concurrently. Share
    // the storage load so a late completion never overwrites newer metadata.
    if (!loadPromise) {
      loadPromise = Promise.resolve().then(() => DS.storageGet(STORAGE_KEY)).then(result => {
        const saved = result?.[STORAGE_KEY];
        records = saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
      }).catch(() => { records = {}; });
    }
    return loadPromise;
  }

  function compactRecords() {
    const entries = Object.entries(records);
    if (entries.length <= MAX_RECORDS) return;

    entries
      .sort((a, b) => Number(b[1]?.updatedAt || 0) - Number(a[1]?.updatedAt || 0))
      .slice(MAX_RECORDS)
      .forEach(([id]) => delete records[id]);
  }

  function sendPatch(rows) {
    return new Promise(resolve=>{
      const timer=setTimeout(()=>resolve(null),15000);
      const done=value=>{clearTimeout(timer);resolve(value);};
      try { chrome.runtime.sendMessage({type:"DSQ_MESSAGE_METADATA_PATCH",rows},reply=>{if(chrome.runtime.lastError)done(null);else done(reply);}); }
      catch { done(null); }
    });
  }
  function scheduleSave() {
    if (!pendingRecords.size || saveTimer!==null) return;
    // Do not debounce indefinitely while history events keep arriving.
    saveTimer = setTimeout(flushPending,displaySaveFailures?Math.min(5000,350*2**displaySaveFailures):350);
  }
  async function flushPending() {
    if(saveTimer!==null)clearTimeout(saveTimer);
    saveTimer=null;
    if(saving||!pendingRecords.size)return;
    saving=true;
    try{
      const batch=[...pendingRecords.values()].slice(0,200);
      const sentAt=performance.now();
      const result=await sendPatch(batch);
      window.__DSQ_REPORT_MODEL_STORAGE__?.(result,"display",batch.length,performance.now()-sentAt);
      if(result?.ok&&!result.cacheError){
        displaySaveFailures=0;
        for(const row of batch)if(pendingRecords.get(row.id)===row)pendingRecords.delete(row.id);
        compactRecords();
      }else{
        // Keep the batch on a cache failure; durable evidence is independent.
        // Limit automatic retries; subsequent observations can re-arm the lane.
        displaySaveFailures=Math.min(3,displaySaveFailures+1);
      }
    }finally{saving=false;if(pendingRecords.size&&displaySaveFailures<3)scheduleSave();}
  }

  function mergeRecord(value) {
    const incoming = normalizeRecord(value);
    if (!incoming) return;

    const time=v=>typeof v==="number"?v:Date.parse(v);
    if(!incoming.conversationId||!Number.isFinite(time(incoming.createdAt)))return;
    const existing = records[incoming.id];
    if(existing?.conversationId&&existing.conversationId!==incoming.conversationId)return;
    if(existing&&time(existing.createdAt)>time(incoming.createdAt))return;
    const previous = existing?.conversationId===incoming.conversationId && time(existing.createdAt)===time(incoming.createdAt) && existing.role===incoming.role ? existing : {};
    // A new generation may reuse an ID. Never inherit a previously resolved
    // model into a new reply whose server response omitted that field.
    const newResponse = incoming.modelResponseObserved;
    const next = {
      ...previous,
      ...incoming,
      settings: {...(previous.settings||{}),...Object.fromEntries(Object.entries(incoming.settings||{}).filter(([,v])=>v!==null))},
      conflictingModel: previous.conflictingModel===true||incoming.conflictingModel===true||["requestedModel","actualModel","responseEngine","serverModel"].some(k=>previous[k]&&incoming[k]&&previous[k]!==incoming[k]),
      requestedModel: previous.requestedModel || incoming.requestedModel || "",
      responseEngine: previous.responseEngine || incoming.responseEngine || "",
      actualModel: previous.actualModel || incoming.actualModel || "",
      serverModel: previous.serverModel || incoming.serverModel || "",
      modelResponseObserved: newResponse || previous.modelResponseObserved === true,
      elapsedMs: incoming.elapsedMs ?? previous.elapsedMs ?? null,
      estimatedTokens: incoming.estimatedTokens ?? previous.estimatedTokens ?? null,
      promptTokens: incoming.promptTokens ?? previous.promptTokens ?? null,
      contextLimit: incoming.contextLimit ?? previous.contextLimit ?? null,
      previousId: incoming.previousId || previous.previousId || null,
      createdAt: incoming.createdAt || previous.createdAt || null,
      conversationId: incoming.conversationId || previous.conversationId || null,
      generationKind: incoming.generationKind || previous.generationKind || null,
      continued: incoming.continued || previous.continued === true,
      isAlternative: incoming.isAlternative || previous.isAlternative === true,
      updatedAt: Date.now()
    };
    // Compare only this exact message version, not the entire metadata cache.
    // Normalize missing/null fields and timestamps before comparing. Pending
    // writes still remain queued; live evidence is persisted independently.
    if (existing && previous === existing) {
      const comparable = row => {
        const normalized = normalizeRecord(row);
        delete normalized.updatedAt;
        normalized.createdAt = time(normalized.createdAt);
        return normalized;
      };
      if (JSON.stringify(comparable(existing)) === JSON.stringify(comparable(next))) {
        const metrics=window.__DSQ_MODEL_STORAGE_METRICS__;
        if(metrics)metrics.generationMetadataDisplayUnchangedSkipped=(metrics.generationMetadataDisplayUnchangedSkipped||0)+1;
        return;
      }
    }
    records[incoming.id] = next;
    contextRecordRevision++;
    pendingRecords.set(incoming.id, next);
    while(pendingRecords.size>2000){const ordinary=[...pendingRecords].find(([,v])=>!v.modelResponseObserved&&!v.requestedModel&&!v.actualModel&&!v.responseEngine&&!v.serverModel);pendingRecords.delete(ordinary?.[0]||pendingRecords.keys().next().value);}
    dirtyRecordIds.add(incoming.id);
    return true;
  }

  function retryLoadedMetadata(ids) {
    // A newly loaded history response can precede React's message wrappers.
    // Retry the actual affected IDs rather than scanning the whole chat on a timer.
    metadataRetryTimers.forEach(clearTimeout);
    metadataRetryTimers = [];
    const pending = [...new Set(ids.filter(Boolean))].slice(-180);
    if (!pending.length) return;
    for (const delay of [250, 1200]) {
      metadataRetryTimers.push(setTimeout(() => {
        const settings = DS.state?.settings || {};
        if (!settings.enabled || !metadataFeatureRequested(settings) || !DS.isSingleChatPage?.()) return;
        const roots = [];
        for (const id of pending) {
          const root = document.getElementById(`message-${id}`);
          if (!root) continue;
          // A wrapper may have been marked ready before its metadata arrived.
          delete root.dataset.dsGenerationMetadataReady;
          applyToMessage(root, settings);
          dirtyRecordIds.delete(id);
          roots.push(root);
        }
        void recoverVisibleModels(roots, settings);
      }, delay));
    }
  }

  async function handleBridgeMessage(message) {
    if (message?.source !== SOURCE || !["DSQ_MESSAGES_LOADED","DSQ_NEW_GENERATION"].includes(message.type)) return;
    await ensureLoaded();

    if (message.type === "DSQ_MESSAGES_LOADED") {
      const conversationId = message.payload?.conversationId || null;
      const ids = [];
      for (const item of message.payload?.messages || []) {
        const observed = noteHistoricalVersion(item, item.conversationId || conversationId);
        const changed = mergeRecord({ ...item, conversationId: item.conversationId || conversationId });
        if((changed || (observed && modelDisplayRequested(DS.state?.settings||{})))&&item?.id) ids.push(String(item.id));
      }
      scheduleSave();
      if(metadataFeatureRequested(DS.state?.settings||{})){
        if(ids.length){DS.scheduleRun?.();retryLoadedMetadata(ids);}
        else {const m=DS.state.runtimePerformance||(DS.state.runtimePerformance={});m.generationMetadataUnchangedHistoryWakeSkips=(m.generationMetadataUnchangedHistoryWakeSkips||0)+1;}
      }else dirtyRecordIds.clear();
      return;
    }

    if (message.type === "DSQ_NEW_GENERATION") {
      noteHistoricalVersion(message.payload, message.payload?.conversationId);
      const changed = mergeRecord(message.payload || {});
      void flushPending();
      if(metadataFeatureRequested(DS.state?.settings||{})){
        if(changed){DS.scheduleRun?.(); retryLoadedMetadata([String(message.payload?.id || "")]);}
      }else dirtyRecordIds.clear();
    }
  }

  function timestamp(value) {
    if (!value) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  function formatTimestamp(value, settings) {
    const date = timestamp(value);
    if (!date) return "";

    const time = date.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: settings.messageTimestampShowSeconds ? "2-digit" : undefined,
      hour12: !settings.messageTimestamp24Hour
    });

    const dateText = date.toLocaleDateString();
    return settings.messageTimestampDateFirst === false ? `${time} · ${dateText}` : `${dateText} · ${time}`;
  }

  function formatNumber(value, digits = 2) {
    if (!Number.isFinite(Number(value))) return "";
    return Number(value).toFixed(digits).replace(/\.0+$/, "").replace(/(\.\d*?)0+$/, "$1");
  }

  function hasModelEvidence(record) {
    return !!(record && (record.requestedModel || record.responseEngine || record.actualModel ||
      record.serverModel || record.toolkitModel || record.modelResponseObserved || record.conflictingModel));
  }

  function actualModelStatusText(record) {
    if (!hasModelEvidence(record)) return "";
    if(record.conflictingModel)return "Actual model: conflicting evidence";
    return record.actualModel ? `Actual model: ${clean(record.actualModel)}` : "Actual model: Not reported";
  }

  function modelText(record, shown = {}) {
    if (!hasModelEvidence(record)) return "";
    const parts = [];
    const requested = clean(record.requestedModel);
    const engine = clean(record.responseEngine);
    const actual = clean(record.actualModel);
    const serverModel = clean(record.serverModel);
    if (requested && !shown.requested) parts.push(`Requested: ${requested}`);
    if (engine && !shown.engine) parts.push(`Engine: ${engine}`);
    // A generic top-level response model may be an alias rather than a
    // resolved backend. Report it honestly, but don't call it "actual".
    if (!shown.server && serverModel) {
      parts.push(`Server model (unverified): ${serverModel}`);
    }
    if (record.toolkitModel && !shown.toolkit) parts.push(`Toolkit historical label (unverified): ${clean(record.toolkitModel)}`);
    if (!shown.actual) parts.push(actualModelStatusText(record));
    return parts.join(" · ");
  }

  function modelDisplayRequested(settings) {
    return settings.showGenerationModel === true ||
      (settings.showGenerationMetadata === true && !metadataDetailRequested(settings));
  }

  function settingsText(value) {
    if (!value) return "";
    const parts = [];
    if (value.maxTokens != null) parts.push(`Max ${formatNumber(value.maxTokens, 0)}`);
    if (value.temperature != null) parts.push(`Temp ${formatNumber(value.temperature)}`);
    if (value.topP != null) parts.push(`Top P ${formatNumber(value.topP)}`);
    if (value.topK != null) parts.push(`Top K ${formatNumber(value.topK, 0)}`);
    if (value.repetitionPenalty != null) parts.push(`Repeat ${formatNumber(value.repetitionPenalty)}`);
    return parts.join(" · ");
  }

  function isAiMessage(root) {
    // Newer SpicyChat replies may omit the bot profile link entirely.
    if (root.querySelector('[data-chat-bubble-side="bot"]')) return true;
    if (root.querySelector('[data-chat-bubble-side="user"]')) return false;
    return !!root.querySelector("a[href*='/chatbot/'], a[aria-label='chatbot-profile']");
  }

  function findMetadataHost(root) {
    // Prefer the bubble column, whose children are the header, message and
    // controls. The metadata can be inserted after its direct-child header;
    // we never assume a nested menu button is an insertBefore reference.
    const bubble = root.querySelector('[data-testid="ChatBubble-Column"][data-chat-bubble-side]')
      || root.querySelector('[data-chat-bubble-side]');
    if (bubble) return bubble;

    const textNodes = Array.from(root.querySelectorAll(
      "span.leading-6, div[class*='overflow-wrap'], div[class*='break-words']"
    )).filter(node => clean(node.textContent));

    const last = textNodes[textNodes.length - 1];
    if (!last) return null;

    let node = last;
    for (let i = 0; node && node !== root && i < 5; i++, node = node.parentElement) {
      if (node.parentElement && clean(node.textContent).length > 0) {
        const buttons = node.querySelectorAll("button").length;
        if (buttons === 0 && node.children.length <= 8) return node;
      }
    }

    return last.parentElement;
  }


  function messageBodyText(root) {
    if (!(root instanceof Element)) return "";
    const candidates = [...root.querySelectorAll("div[class*='overflow-wrap'], div[class*='break-words']")]
      .filter(el => clean(el.textContent))
      .sort((a, b) => clean(b.textContent).length - clean(a.textContent).length);
    const host = candidates[0];
    if (host) {
      const clone = host.cloneNode(true);
      clone.querySelectorAll("button, svg, .ds-message-quick-actions, .ds-generation-metadata, .ds-translation-output, [data-ds-translation-output]").forEach(el => el.remove());
      const text = clean(clone.textContent);
      if (text) return text;
    }
    return clean(DS.getCachedMessageText?.(root) || "");
  }

  function estimateMessageTokens(text) {
    const value = String(text || "");
    if (!value.trim()) return 0;

    let latinLike = 0;
    let punctuation = 0;
    let weighted = 0;

    for (const char of value) {
      if (/\s/u.test(char)) continue;
      if (/\p{Script=Cyrillic}/u.test(char)) { weighted += 3; continue; }
      if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(char)) { weighted += 1.5; continue; }
      if (/\p{Extended_Pictographic}/u.test(char)) { weighted += 2.5; continue; }
      if (/[^\p{L}\p{N}]/u.test(char)) { punctuation += 1; continue; }
      if (/^[\x00-\x7F]$/u.test(char) || /\p{Script=Latin}/u.test(char)) latinLike += 1;
      else weighted += 1.75;
    }

    // English/Latin prose averages around four characters per token. Punctuation
    // and non-Latin scripts are handled separately because byte/4 badly
    // underestimates Cyrillic and other Unicode-heavy text. This is deliberately
    // a conservative local estimate rather than a model-specific tokenizer.
    return Math.max(1, Math.round(latinLike / 4 + punctuation * 0.35 + weighted));
  }

  function metadataDetailRequested(settings) {
    return (
      settings.showMessageTimestamps === true ||
      settings.showGenerationModel === true ||
      settings.showGenerationElapsed === true ||
      settings.showGenerationSettings === true
    );
  }

  function metadataFeatureRequested(settings) {
    return settings.showGenerationMetadata === true || metadataDetailRequested(settings) || settings.showMessageTokenEstimate === true || settings.enableContextWindowWarning === true || settings.contextWarningShowMeter === true || settings.showSavedMemoryIndicator === true;
  }


  const CONTEXT_WARNING_ID = "ds-context-window-warning";
  const contextWarningState = { route: "", dismissedAtPercent: 0, meterDismissed: false, lastBrowserNoticeKey: "" };

  // Context observations are snapshots, not a live reconstruction of inference input.
  // A bounded active-chain sample is diagnostic only: never treat it as usage.
  let contextSample = null;
  let contextRecordRevision = 0;
  function contextEvidence() {
    const conversationId = String(DS.getPageState?.()?.conversationId || '');
    if (!conversationId) return {latest:null, historyTokens:null, historyMessages:0};
    const list = document.querySelector('[data-testid="ChatMessageList"]');
    let tail = list?.lastElementChild;
    let tailRecord = null, latest = null;
    // Prefer the mounted selected branch, not the most recently imported record.
    for (let n=0;tail && n<12;tail=tail.previousElementSibling,n++) {
      const root=tail.matches('[id^="message-"]')?tail:tail.querySelector('[id^="message-"]');
      const rec=records[String(root?.id||'').replace(/^message-/, '')];
      if (!rec || rec.conversationId !== conversationId) continue;
      tailRecord ||= rec;
      if (rec.role === 'bot') { latest=rec; break; }
    }
    // Legacy chat: use the existing shared root cache, without a full DOM fallback.
    if (!list) {
      const roots=DS.getLoadedMessageRoots?.() || [];
      for (let i=roots.length-1;i>=0 && i>=roots.length-12;i--) {
        const rec=records[String(roots[i]?.id||'').replace(/^message-/, '')];
        if (!rec || rec.conversationId !== conversationId) continue;
        tailRecord ||= rec;
        if (rec.role === 'bot') { latest=rec; break; }
      }
    }
    const key = `${conversationId}:${tailRecord?.id||''}:${contextRecordRevision}`;
    if (contextSample?.key===key) return {...contextSample,latest};
    let cursor=tailRecord, sum=0, measured=0, steps=0;
    const seen=new Set();
    while(cursor && cursor.conversationId===conversationId && steps<128 && !seen.has(cursor.id)) {
      seen.add(cursor.id); steps++;
      if(Number.isFinite(cursor.estimatedTokens) && cursor.estimatedTokens>=0){sum+=cursor.estimatedTokens;measured++;}
      cursor=records[cursor.previousId];
    }
    contextSample={key,historyTokens:measured?sum:null,historyMessages:measured};
    return {...contextSample,latest};
  }

  // Native displayed capacity is current only while that native label is mounted.
  function mountedNativeContextLimit() {
    const panel = document.querySelector('[data-testid="ModalGenerationSettings-Panel"]');
    const label = panel?.querySelector('[data-translate-key="chat:modal.generationSettings.contextMemory.description"]');
    if (!label || !label.getClientRects().length || getComputedStyle(label).visibility !== 'visible') return 0;
    const match = String(label.textContent || '').trim().match(/^Your current tier and model choice gives you access to ([\d,]+) tokens of memory[.!]?$/i);
    const value = match ? Number(match[1].replace(/,/g, '')) : 0;
    return Number.isSafeInteger(value) && value >= 512 ? value : 0;
  }

  function contextSnapshot(latest, nativeLimit, manualLimit, historyTokens=null, historyMessages=0) {
    const validLimit=v=>Number.isSafeInteger(Number(v)) && Number(v)>=512 ? Number(v):null;
    const validTokens=v=>v!==null && v!==undefined && v!=='' && Number.isFinite(Number(v)) && Number(v)>=0?Number(v):null;
    const generationLimit=validLimit(latest?.contextLimit);
    const native=validLimit(nativeLimit), manual=validLimit(manualLimit);
    const limit=native??generationLimit??manual;
    const limitSource=native?'native-display':generationLimit?'generation-evidence':manual?'manual':'unknown';
    const promptTokens=latest?.modelResponseObserved===true?validTokens(latest.promptTokens):null;
    const outputReserve=latest?.modelResponseObserved===true?validTokens(latest.settings?.maxTokens):null;
    // Different capacities mean a changed model/tier or conflicting evidence.
    // Display the old prompt separately, not as a current percentage.
    const capacityChanged=!!(native && generationLimit && native!==generationLimit);
    const comparable=promptTokens!==null && limit!==null && !capacityChanged && !latest?.conflictingModel;
    const used=comparable?promptTokens+(outputReserve??0):null;
    const percent=used===null?null:Math.min(100,used/limit*100);
    const observationTime=latest?.createdAt ? new Date(latest.createdAt).getTime():null;
    return {limit,limitSource,generationLimit,nativeLimit:native,promptTokens,outputReserve,used,percent,
      source:comparable?'captured':'unknown',capacityChanged,observationTime:Number.isFinite(observationTime)?observationTime:null,
      historyTokens,historyMessages,historyExceedsCapacity:limit!==null&&historyTokens!==null&&historyTokens>limit,
      remaining:used===null||outputReserve===null?null:Math.max(0,limit-used)};
  }
  function contextUsage(settings) {
    const evidence=contextEvidence();
    return contextSnapshot(evidence.latest,mountedNativeContextLimit(),settings.contextWarningManualLimit,evidence.historyTokens,evidence.historyMessages);
  }

  function removeContextWarning() {
    document.getElementById(CONTEXT_WARNING_ID)?.remove();
  }

  function sendContextBrowserNotification(info) {
    const settings = DS.state?.settings || {};
    if (!settings.contextWarningBrowserNotifications) return;
    const route = String(location.pathname || "");
    const bucket = Math.max(1, Math.floor(info.percent / 5));
    const key = `${route}:${bucket}`;
    if (contextWarningState.lastBrowserNoticeKey === key) return;
    contextWarningState.lastBrowserNoticeKey = key;
    try {
      chrome.runtime.sendMessage({
        type: "DS_CONTEXT_WINDOW_NOTIFICATION",
        percent: Math.round(info.percent),
        used: Math.round(info.used),
        limit: Math.round(info.limit),
        url: location.href
      }, () => void chrome.runtime.lastError);
    } catch {}
  }

  function applyContextWarning(settings) {
    if ((!settings.enableContextWindowWarning && !settings.contextWarningShowMeter) || !DS.isSingleChatPage?.()) {
      removeContextWarning(); return;
    }
    if (document.hidden) return;
    const route = String(location.pathname || '');
    if (contextWarningState.route !== route) {
      contextWarningState.route=route; contextWarningState.dismissedAtPercent=0;
      contextWarningState.lastBrowserNoticeKey=''; contextWarningState.dismissedReason='';
      removeContextWarning();
    }
    const info=contextUsage(settings);
    const diagnostic={nativeCapacity:info.nativeLimit,generationCapacity:info.generationLimit,promptTokens:info.promptTokens,responseReserve:info.outputReserve,measuredHistoryTokens:info.historyTokens,measuredMessages:info.historyMessages,capacityChanged:info.capacityChanged};
    const signature=JSON.stringify(diagnostic);
    if(contextWarningState.diagnosticSignature!==signature){contextWarningState.diagnosticSignature=signature;DS.trace?.('generation-metadata').event('context-capacity',diagnostic);}
    const red=Math.min(99,Math.max(50,Number(settings.contextWarningThreshold)||85));
    const yellow=Math.min(red-1,Math.max(1,Number(settings.contextMeterYellowThreshold)||70));
    const mobile=window.matchMedia?.('(max-width: 760px), (pointer: coarse)')?.matches ?? window.innerWidth<=760;
    const meter=!!settings.contextWarningShowMeter && (mobile?settings.contextMeterMobile!==false:settings.contextMeterDesktop!==false);
    const thresholdWarning=!!settings.enableContextWindowWarning && info.percent!==null && info.percent>=red &&
      (!contextWarningState.dismissedAtPercent || info.percent>=contextWarningState.dismissedAtPercent+5);
    const reason=info.capacityChanged?'capacity changed':info.historyExceedsCapacity?'history exceeds capacity':'';
    const evidenceWarning=!!settings.enableContextWindowWarning && !!reason && contextWarningState.dismissedReason!==reason;
    if (!meter && !thresholdWarning && !evidenceWarning) {removeContextWarning();return;}
    let bar=document.getElementById(CONTEXT_WARNING_ID);
    if (!bar) {
      bar=document.createElement('div');bar.id=CONTEXT_WARNING_ID;bar.dataset.dsOwned='1';
      const details=document.createElement('details');details.className='ds-context-meter-details';
      const summary=document.createElement('summary');summary.className='ds-context-meter-summary';
      const dot=document.createElement('span');dot.className='ds-context-meter-dot';dot.setAttribute('aria-hidden','true');
      const label=document.createElement('span');label.className='ds-context-meter-label';
      const progress=document.createElement('progress');progress.max=100;progress.className='ds-context-meter-progress';progress.setAttribute('aria-label','Last observed context usage');
      summary.append(dot,label,progress);
      const panel=document.createElement('div');panel.className='ds-context-meter-breakdown';
      const breakdown=document.createElement('div');breakdown.className='ds-context-meter-breakdown-text';
      const refresh=document.createElement('button');refresh.type='button';refresh.textContent='Refresh local evidence';
      refresh.addEventListener('click',event=>{if(!event.isTrusted)return;contextSample=null;applyContextWarning(DS.state?.settings||{});});
      panel.append(breakdown,refresh);details.append(summary,panel);
      const warning=document.createElement('span');warning.className='ds-context-window-warning-text';warning.setAttribute('role','status');
      const dismiss=document.createElement('button');dismiss.type='button';dismiss.className='ds-context-window-warning-dismiss';dismiss.textContent='×';dismiss.title='Dismiss this warning';dismiss.setAttribute('aria-label','Dismiss context warning');
      dismiss.addEventListener('click',()=>{contextWarningState.dismissedAtPercent=Number(bar.dataset.percent)||0;contextWarningState.dismissedReason=bar.dataset.reason||'';applyContextWarning(DS.state?.settings||{});});
      bar.append(details,warning,dismiss);
    }
    const mode=['percent','tokens','bar','icon'].includes(settings.contextMeterDisplay)?settings.contextMeterDisplay:'percent';
    const format=n=>n===null?'Unavailable':Math.round(n).toLocaleString();
    const ratio=info.percent===null?'?':`${Math.round(info.percent)}%`;
    const color=info.percent===null||info.outputReserve===null?'unknown':info.percent>=red?'red':info.percent>=yellow?'yellow':'green';
    const source=info.limitSource==='native-display'?'Native displayed capacity':info.limitSource==='generation-evidence'?'Last generation capacity':info.limitSource==='manual'?'Manual capacity':'Capacity unavailable';
    const observed=info.observationTime?new Date(info.observationTime).toLocaleString():'Unavailable';
    const warningText=[thresholdWarning?`Last observed context ${ratio}${info.outputReserve===null?' (prompt only)':''}. Older messages may be omitted.`:'',evidenceWarning?(reason==='capacity changed'?'Current capacity differs from the last generation; ratio unavailable.':'Sampled history alone exceeds the capacity; not all history can fit.'):''].filter(Boolean).join(' ');
    const label=mode==='tokens'?`Last context ${format(info.used)} / ${format(info.limit)}${info.used!==null&&info.outputReserve===null?' (prompt only)':''}`:mode==='icon'?'':`Last context ${ratio}${info.percent!==null&&info.outputReserve===null?' (prompt only)':''}`;
    const detail=[`Context capacity: ${format(info.limit)} (${source})`,`Captured prompt tokens: ${format(info.promptTokens)}`,`Last requested response reserve: ${format(info.outputReserve)}`,`Available after prompt and reserve: ${format(info.remaining)}`,`Last observed reply: ${observed}`,`Sampled active-chain message tokens: ${info.historyTokens===null?'Unavailable':'~'+format(info.historyTokens)} (${info.historyMessages} measured messages; partial history, not inference usage)`,`Native displayed capacity: ${format(info.nativeLimit)}; last generation capacity: ${format(info.generationLimit)}${info.capacityChanged?" (different capacities)":"."}`,'Saved Memories are separate. Exact recalled Memories, message cutoff, and assembled definition/Lorebook/Rulebook contributions are not reported.','A captured ratio describes the last observed generation, not current model/Persona settings or the next prompt.'].filter(Boolean).join('\n');
    const text=(selector,value)=>{const el=bar.querySelector(selector);if(el.textContent!==value)el.textContent=value;};
    text('.ds-context-meter-label',label);text('.ds-context-meter-breakdown-text',detail);text('.ds-context-window-warning-text',warningText);
    const summary=bar.querySelector('summary');const tooltip=`Context ${ratio} · ${source} · last observed ${observed}`;
    if(summary.title!==tooltip)summary.title=tooltip;
    if(summary.getAttribute('aria-label')!==tooltip)summary.setAttribute('aria-label',tooltip);
    const progress=bar.querySelector('progress');if(info.percent===null){if(progress.hasAttribute('value'))progress.removeAttribute('value');}else if(progress.value!==info.percent)progress.value=info.percent;
    const attrs={meterOnly:warningText?'0':'1',source:info.source,percent:info.percent===null?'':String(info.percent),reason:evidenceWarning?reason:'',meter:meter?'1':'0',warning:warningText?'1':'0',mode,color};
    for(const [k,v] of Object.entries(attrs))if(bar.dataset[k]!==v)bar.dataset[k]=v;
    // Put the QoL surface beside native controls, never inside a disabled native fieldset.
    const box=document.querySelector('[data-testid="ChatV2MessageBox"]');
    const header=settings.contextMeterPlacement==='header'?document.querySelector('[data-testid="ChatHeader"]'):null;
    const memory=document.getElementById('ds-saved-memory-indicator');
    const composerAnchor=memory?.parentElement===box?.parentElement?memory:box;
    const anchor=settings.contextMeterPlacement==='floating'?null:header||composerAnchor;
    const parent=anchor?.parentElement;
    const placement=anchor?(header?'header':'composer'):'floating';
    if(bar.dataset.placement!==placement)bar.dataset.placement=placement;
    if(anchor&&parent && !anchor.closest('[inert],[aria-hidden="true"]')) {
      if(bar.parentElement!==parent || (header?bar.previousElementSibling!==anchor:bar.nextElementSibling!==anchor)) {
        if(header)anchor.after(bar);else anchor.before(bar);
      }
    } else {if(bar.dataset.placement!=='floating')bar.dataset.placement='floating';if(bar.parentElement!==document.documentElement)document.documentElement.appendChild(bar);}
    if(thresholdWarning)sendContextBrowserNotification(info);
  }

  function displayLines(record, root, settings) {
    const lines = [];
    const ai = isAiMessage(root);

    // Keep the original combined switch useful as a one-click default, but do
    // not require it. If no individual detail is selected, the combined switch
    // shows the original default trio. Individual checkboxes work independently.
    const combinedDefaults = settings.showGenerationMetadata === true && !metadataDetailRequested(settings);

    if (settings.showMessageTokenEstimate === true) {
      const estimated = estimateMessageTokens(messageBodyText(root));
      if (estimated) lines.push(`~${estimated.toLocaleString()} tok est.`);
    }

    if (settings.showMessageTimestamps === true || combinedDefaults) {
      const value = formatTimestamp(record?.createdAt, settings);
      if (value) lines.push(value);
    }

    if (ai && (settings.showGenerationModel === true || combinedDefaults)) {
      // When Toolkit owns the usual statistics, display only the additional
      // actual-model status. Do not duplicate requested model/timestamps.
      const evidence = settings.toolkitModelEvidence;
      const value = evidence ? modelText(record, evidence) : modelText(record);
      if (value) lines.push(value);
    }

    if (ai && (settings.showGenerationElapsed === true || combinedDefaults) && record?.elapsedMs != null) {
      lines.push(`${formatNumber(record.elapsedMs / 1000, 1)}s generation`);
    }

    if (ai && settings.showGenerationSettings === true) {
      const value = settingsText(settings.toolkitRemainingSettings ?? record?.settings);
      if (value) lines.push(value);
    }

    return lines;
  }

  function toolkitDisplayRows(block){return block?Array.from(block.childNodes||[]).map(node=>node.nodeName==='BR'?'\n':node.textContent||'').join('').split(/\n+/).map(clean).filter(Boolean):[];}
  function matchingToolkitStats(root) {
    const id = String(root?.id || '').replace(/^message-/, '').toLowerCase();
    if (!MODEL_UUID.test(id)) return null;
    const blocks = [...root.querySelectorAll('.generation-stats')].filter(block =>
      block.isConnected && String(block.dataset?.versionId || '').toLowerCase() === id &&
      !block.closest('[hidden],.hidden,[aria-hidden="true"],[inert]') && block.style.display !== 'none' && block.style.visibility !== 'hidden');
    return blocks.length === 1 ? blocks[0] : null;
  }
  function observedToolkitLabel(root,block,rows){
    const id=String(root?.id||'').replace(/^message-/,'').toLowerCase();
    const state=historicalState();
    if(!block||!isAiMessage(root)||!MODEL_UUID.test(id)||!state.observed.has(id)||!historicalAuth()||String(block.dataset?.versionId||'').toLowerCase()!==id||rows.length<2)return '';
    return toolkitModelDisplayLabel(rows);
  }
  function toolkitModelDisplayLabel(rows) {
    if (rows.length < 2) return '';
    // Toolkit renders its model on line one only when line two contains the
    // generation settings. Timestamp-only and ID-only blocks are not models.
    if(!/^(?:Tokens:\s*\d+\s*\|\s*Temp:\s*[\d.]+\s*\|\s*Top P:\s*[\d.]+\s*\|\s*Top K:\s*\d+|\d+\s*\|\s*[\d.]+\s*\|\s*[\d.]+\s*\|\s*\d+)$/i.test(rows[1]))return '';
    const label=rows[0],parts=label.split(/\s*→\s*/);
    if(parts.length>2||parts.some(part=>!/[a-z]/i.test(part)||! /^[a-z0-9][a-z0-9 ._:/+()\-]{0,159}$/i.test(part)||/^unknown(?: model)?$|^n\/a$|^null$|^undefined$/i.test(part)))return '';
    return parts.join(' → ');
  }
  function applyToMessage(root, settings) {
    const id = String(root.id || "").replace(/^message-/, "");
    if (!id) return;

    let record = historicalRecord(id, records[id]);
    const existing = root.querySelector(":scope .ds-generation-metadata");
    let messageSettings = settings;
    const compatibility = settings.saiToolkitCompatibility !== false;
    const toolkit = compatibility ? matchingToolkitStats(root) : null;
    const statsState = settings.toolkitStatsState ?? (compatibility ? DS.getSaiToolkitFeatureStatus?.("generationStats") : "unknown");
    const timeState = settings.toolkitTimeState ?? (compatibility ? DS.getSaiToolkitFeatureStatus?.("timestamps") : "unknown");
    if (compatibility && toolkit) {
      messageSettings = {...settings};
      // Toolkit's block may contain *only* a timestamp or ID. Never treat
      // the existence of that block as evidence for all other metadata.
      // Toolkit joins display rows with <br>. Keep line boundaries so a
      // decimal temperature cannot be mistaken for a time of day.
      const rows = toolkitDisplayRows(toolkit);
      const label=observedToolkitLabel(root,toolkit,rows);
      if(label && statsState!=="disabled" && (!record?.toolkitModel||record.toolkitModel===label)){
        record={...record,id,role:"bot",conversationId:historicalState().conversationId,createdAt:historicalState().observed.get(id),toolkitModel:label,toolkitVisibleObserved:true};
      }
      const combined = settings.showGenerationMetadata === true && !metadataDetailRequested(settings);
      messageSettings.showGenerationMetadata = false;
      messageSettings.showMessageTimestamps = settings.showMessageTimestamps === true || combined;
      messageSettings.showGenerationModel = modelDisplayRequested(settings);
      messageSettings.showGenerationElapsed = settings.showGenerationElapsed === true || combined;
      const timestampRows = toolkitModelDisplayLabel(rows) ? rows.slice(2) : rows;
      const timestampVisible = timestampRows.some(line => !/^ID:/i.test(line) && /\b\d{1,2}:\d{2}\b/.test(line));
      if (timeState !== "disabled" && timestampVisible) messageSettings.showMessageTimestamps = false;
      if (statsState !== "disabled" && toolkit) {
        const matching = (a,b) => !!clean(b) && clean(a).toLowerCase() === clean(b).toLowerCase();
        const displayLabel = toolkitModelDisplayLabel(rows);
        const pairs = displayLabel ? [displayLabel.split(/\s*→\s*/)] : [];
        const requested = pairs.some(parts=>matching(parts[0],record?.requestedModel));
        const actual = false; // Toolkit display labels cannot establish explicit actual-model evidence.
        const server = false; // Do not collapse the native server-model hint into the Toolkit label.
        const engine = pairs.some(parts=>parts.length===2 && matching(parts[1],record?.responseEngine));
        const toolkitLabel = !!displayLabel && matching(displayLabel,record?.toolkitModel);
        messageSettings.toolkitModelEvidence = {requested,actual,engine,server,toolkit:toolkitLabel};
        // Toolkit verbose and compact generation-slider lines, not timestamp/ID.
        const sliderLine = rows.find(line => /^(?:Tokens:\s*)?\d+\s*\|/.test(line));
        const sliderValues = sliderLine?.match(/^(?:Tokens:\s*)?(\d+)\s*\|\s*(?:Temp:\s*)?([\d.]+)\s*\|\s*(?:Top P:\s*)?([\d.]+)\s*\|\s*(?:Top K:\s*)?(\d+)$/i)?.slice(1).map(Number);
        const native = record?.settings;
        if (native && sliderValues?.every(Number.isFinite)) {
          const fields = ["maxTokens","temperature","topP","topK"];
          const remaining = {...native};
          fields.forEach((key,i) => { if (native[key] != null && Number(native[key]) === sliderValues[i]) delete remaining[key]; });
          messageSettings.toolkitRemainingSettings = remaining;
        }
      }
    }
    const lines = displayLines(record, root, messageSettings);

    const expanded = isAiMessage(root) && !!record && settings.showGenerationMetadata === true;
    if (!lines.length && !expanded) {
      existing?.remove();
      root.dataset.dsGenerationMetadataReady = "1";
      return;
    }

    const host = findMetadataHost(root);
    if (!host) return;

    // Read only retained evidence. Details are available without fabricating missing values.
    const detailLines = expanded ? [
      `Requested model: ${record.requestedModel || 'Not captured'}`,
      `Server-reported engine: ${record.responseEngine || 'Not captured'}`,
      `Explicit actual model: ${record.conflictingModel?'Conflicting evidence — not resolved':record.actualModel || 'Not reported'}`,
      `Other server model hint (unverified): ${record.serverModel || 'Not captured'}`,
      `Observed message timestamp: ${formatTimestamp(record.createdAt,settings)||'Not captured'}`,
      `Captured generation settings: ${settingsText(record.settings)||'Not captured'}`,
      `Generation duration: ${record.elapsedMs!=null?formatNumber(record.elapsedMs/1000,1)+' s':'Not captured'}`,
      `Prompt tokens: ${record.promptTokens??'Not captured'}`,
      `Estimated message tokens: ${record.estimatedTokens??'Not captured'}`,
      ...(record.toolkitModel?[`Toolkit historical label (unverified): ${record.toolkitModel}`]:[]),
      `Source: ${record.historicalRecovered?(record.importedEvidence?'Matched historical evidence (includes imported records)':'Matched local historical evidence (account, conversation, message and timestamp)'):record.modelResponseObserved?'Captured native response evidence':'Retained local metadata; generation response not established'}`,
      ...(record.conflictingModel?['Conflicting model evidence — review Your Stats.']:[]),
      'Different identifiers alone do not establish a fallback. Current settings are never substituted.'
    ] : [];
    const signature = JSON.stringify([lines,detailLines]);
    let element = existing;
    if (!element) {
      element = document.createElement("div");
      element.className = "ds-generation-metadata";
    }
    // For the current chat bubble, place metadata immediately below the
    // header. Use a DIRECT child as the reference node (or append safely).
    // For older layouts, preserve the previous append-only behavior.
    const isBubbleColumn = host.matches?.('[data-chat-bubble-side]');
    const reference = isBubbleColumn ? [...host.children].filter(child => child !== element && !child.matches('.ds-generation-metadata,.generation-stats'))[1] || null : null;
    if (element.parentElement !== host || (reference && element.nextElementSibling !== reference)) {
      if (isBubbleColumn && reference) host.insertBefore(element, reference);
      else host.appendChild(element);
    }

    const compact = settings.compactGenerationMetadata !== false;
    const text = compact ? lines.join(" · ") : lines.join("\n");
    const title = lines.join("\n");
    if (element.dataset.signature === signature && element.classList.contains("compact") === compact && element.title === title && (expanded ? !!element.querySelector("details") : element.textContent === text)) {
      root.dataset.dsGenerationMetadataReady = "1";
      return;
    }
    element.classList.toggle("compact", compact);
    element.dataset.signature = signature;
    const wasOpen = !!element.querySelector('details[open]');
    element.textContent = text;
    if (expanded) {
      const details=document.createElement('details');details.open=wasOpen;const summary=document.createElement('summary');summary.textContent='Generation evidence';const pre=document.createElement('div');pre.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere';pre.textContent=detailLines.join('\n');details.append(summary,pre);element.append(details);
    }
    element.title = title;
    root.dataset.dsGenerationMetadataReady = "1";
  }

  function cleanup() {
    metadataRetryTimers.forEach(clearTimeout);
    metadataRetryTimers = [];
    document.querySelectorAll(".ds-generation-metadata").forEach(node => node.remove());
    document.querySelectorAll("[data-ds-generation-metadata-ready]").forEach(root => delete root.dataset.dsGenerationMetadataReady);
    initializedRoute = "";
    lastDisplaySignature = "";
    historical = null;
  }

  DS.applyGenerationMetadata = async function applyGenerationMetadata() {
    const settings = DS.state?.settings || {};
    if (
      !settings.enabled ||
      !metadataFeatureRequested(settings) ||
      !DS.isSingleChatPage?.()
    ) {
      cleanup();
      removeContextWarning();
      DS.removeSavedMemoryIndicator?.();
      return;
    }

    DS.applySavedMemoryIndicator?.();
    const detailsWanted=settings.showGenerationMetadata === true || metadataDetailRequested(settings) || settings.showMessageTokenEstimate === true;
    if (!detailsWanted) {
      if (initializedRoute || lastDisplaySignature) cleanup();
      if (settings.enableContextWindowWarning || settings.contextWarningShowMeter) await ensureLoaded();
      if (DS.state?.settings?.enabled && DS.isSingleChatPage?.()) applyContextWarning(DS.state.settings);
      return;
    }

    const displaySettings = {...settings,
      toolkitStatsState: DS.getSaiToolkitFeatureStatus?.("generationStats"),
      toolkitTimeState: DS.getSaiToolkitFeatureStatus?.("timestamps")
    };
    await ensureLoaded();
    const route = String(location.pathname || "");
    const displaySignature = JSON.stringify({
      toolkitCompatibility: settings.saiToolkitCompatibility !== false,
      toolkitStats: displaySettings.toolkitStatsState,
      toolkitTimestamps: displaySettings.toolkitTimeState,
      combined: displaySettings.showGenerationMetadata === true,
      timestamps: displaySettings.showMessageTimestamps === true,
      seconds: displaySettings.messageTimestampShowSeconds === true,
      hour24: displaySettings.messageTimestamp24Hour === true,
      dateFirst: displaySettings.messageTimestampDateFirst !== false,
      model: displaySettings.showGenerationModel === true,
      modelStatusOnly: displaySettings.modelStatusOnly === true,
      elapsed: displaySettings.showGenerationElapsed === true,
      sliders: displaySettings.showGenerationSettings === true,
      tokens: displaySettings.showMessageTokenEstimate === true,
      compact: displaySettings.compactGenerationMetadata !== false
    });
    const force = initializedRoute !== route || lastDisplaySignature !== displaySignature;
    initializedRoute = route;
    lastDisplaySignature = displaySignature;

    const laneRoots = DS.getCurrentMessageLaneRoots?.() || [];
    const historyBusy = !!DS.state?.bulkChatHistoryLoadActive || Date.now() < Number(DS.state?.chatHistoryBatchUntil || 0);
    const applied = new Set();
    const applyOnce = root => { if (!root || applied.has(root)) return; applied.add(root); applyToMessage(root, displaySettings); };
    if (force) {
      const loadedRoots = DS.getMessageEnhancerRoots?.({ newest: 24, margin: 1400 }) || DS.getLoadedMessageRoots?.() || document.querySelectorAll("[id^='message-']");
      loadedRoots.forEach(applyOnce);
    } else if (laneRoots.length) {
      laneRoots.forEach(applyOnce);
      const counters = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
      counters.generationMetadataScopedPasses = Number(counters.generationMetadataScopedPasses || 0) + 1;
      counters.generationMetadataScopedMessages = Number(counters.generationMetadataScopedMessages || 0) + laneRoots.length;
    } else if (!historyBusy) {
      const roots = DS.getMessageEnhancerRoots?.({ readyAttribute: "data-ds-generation-metadata-ready", readyValue: "1", newest: 24, margin: 1400 })
        || document.querySelectorAll("[id^='message-']:not([data-ds-generation-metadata-ready='1'])");
      roots.forEach(applyOnce);
    } else {
      const counters = DS.state.runtimePerformance || (DS.state.runtimePerformance = {});
      counters.generationMetadataHistoryDeferrals = Number(counters.generationMetadataHistoryDeferrals || 0) + 1;
    }
    if (!historyBusy) {
      for (const id of dirtyRecordIds) {
        const root = document.getElementById(`message-${id}`);
        if (root) applyOnce(root);
      }
      dirtyRecordIds.clear();
      applyContextWarning(settings);
      // Reuse the scheduler's selected roots. No native fetch, polling or
      // extra full-history DOM scan for historical labels.
      void recoverVisibleModels(applied, displaySettings);
    }
  };

  DS.invalidateGenerationMetadataCompatibility = () => { lastDisplaySignature = ""; };
  DS.removeGenerationMetadata = function removeGenerationMetadata() { cleanup(); removeContextWarning(); DS.removeSavedMemoryIndicator?.(); };
  DS.MESSAGE_GENERATION_METADATA_KEY = STORAGE_KEY;

  window.addEventListener("message", event => {
    if (event.source !== window || event.data?.source !== SOURCE) return;
    handleBridgeMessage(event.data);
  });

  window.addEventListener("pagehide",()=>{void flushPending();});
  window.__DSQ_GENERATION_METADATA_READY__ = true;
  const buffered = Array.isArray(window[BUFFER_KEY]) ? window[BUFFER_KEY].splice(0) : [];
  buffered.forEach(handleBridgeMessage);
})();

}
