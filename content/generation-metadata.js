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
  let metadataRetryTimers = [];
  let initializedRoute = "";
  let lastDisplaySignature = "";
  const dirtyRecordIds = new Set();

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
    if (!pendingRecords.size) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flushPending,350);
  }
  async function flushPending() {
    if(saving||!pendingRecords.size)return;
    saving=true;
    try{
      const batch=[...pendingRecords.values()].slice(0,200);
      const sentAt=performance.now();
      const result=await sendPatch(batch);
      window.__DSQ_REPORT_MODEL_STORAGE__?.(result,"display",batch.length,performance.now()-sentAt);
      if(result?.ok){
        for(const row of batch)if(pendingRecords.get(row.id)===row)pendingRecords.delete(row.id);
        compactRecords();
        if(pendingRecords.size)scheduleSave();
      }else{
        // No stale whole-cache fallback. Retry on a future observed event only.
      }
    }finally{saving=false;}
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
        for (const id of pending) {
          const root = document.getElementById(`message-${id}`);
          if (!root) continue;
          // A wrapper may have been marked ready before its metadata arrived.
          delete root.dataset.dsGenerationMetadataReady;
          applyToMessage(root, settings);
          dirtyRecordIds.delete(id);
        }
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
        if(mergeRecord({ ...item, conversationId: item.conversationId || conversationId })&&item?.id) ids.push(String(item.id));
      }
      scheduleSave();
      if(metadataFeatureRequested(DS.state?.settings||{})){
        if(ids.length){DS.scheduleRun?.();retryLoadedMetadata(ids);}
        else {const m=DS.state.runtimePerformance||(DS.state.runtimePerformance={});m.generationMetadataUnchangedHistoryWakeSkips=(m.generationMetadataUnchangedHistoryWakeSkips||0)+1;}
      }else dirtyRecordIds.clear();
      return;
    }

    if (message.type === "DSQ_NEW_GENERATION") {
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
      record.serverModel || record.modelResponseObserved || record.conflictingModel));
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
    return settings.showGenerationMetadata === true || metadataDetailRequested(settings) || settings.showMessageTokenEstimate === true || settings.enableContextWindowWarning === true;
  }


  const CONTEXT_WARNING_ID = "ds-context-window-warning";
  const contextWarningState = { route: "", dismissedAtPercent: 0, meterDismissed: false, lastBrowserNoticeKey: "" };

  function currentChatRecords() {
    const loadedRoots = DS.getLoadedMessageRoots?.() || [...document.querySelectorAll("[id^='message-']")];
    const visibleIds = loadedRoots.map(root => String(root.id || "").replace(/^message-/, "")).filter(Boolean);
    const visible = visibleIds.map(id => records[id]).filter(Boolean);
    const conversationId = [...visible].reverse().find(record => record?.conversationId)?.conversationId || null;

    // Prefer the active previous-message chain so regenerations/alternate replies
    // that are stored for the same conversation are not all counted at once.
    const tailId = [...visibleIds].reverse().find(id => records[id]);
    const chain = [];
    const seen = new Set();
    let cursor = tailId || "";
    while (cursor && records[cursor] && !seen.has(cursor) && chain.length < 12000) {
      seen.add(cursor);
      const record = records[cursor];
      chain.push(record);
      cursor = String(record?.previousId || "");
    }
    chain.reverse();

    const pool = chain.length >= Math.max(2, visible.length)
      ? chain
      : (conversationId ? Object.values(records).filter(record => record?.conversationId && record.conversationId === conversationId && !record?.isAlternative) : visible);
    return { visible, pool, conversationId };
  }

  // The native label describes displayed model/tier capacity, not consumed context.
  // Never retain this value after the panel closes or across conversations.
  function mountedNativeContextLimit() {
    const panel = document.querySelector('[data-testid="ModalGenerationSettings-Panel"]');
    const label = panel?.querySelector('[data-translate-key="chat:modal.generationSettings.contextMemory.description"]');
    if (!label || !label.getClientRects().length || getComputedStyle(label).visibility !== 'visible') return 0;
    const match = String(label.textContent || '').trim().match(/^Your current tier and model choice gives you access to ([\d,]+) tokens of memory[.!]?$/i);
    const value = match ? Number(match[1].replace(/,/g, '')) : 0;
    return Number.isSafeInteger(value) && value >= 512 ? value : 0;
  }

  function contextUsage(settings) {
    const { visible, pool } = currentChatRecords();
    const ordered = [...pool].sort((a, b) => Number(a?.updatedAt || 0) - Number(b?.updatedAt || 0));
    const latest = [...ordered].reverse().find(Boolean) || [...visible].reverse().find(Boolean) || null;
    const manualLimit = Math.max(0, Number(settings.contextWarningManualLimit) || 0);
    const autoLimit = Math.max(0, Number(latest?.contextLimit) || 0);
    const nativeLimit = mountedNativeContextLimit();
    const limit = nativeLimit || (autoLimit >= 512 ? autoLimit : (manualLimit >= 512 ? manualLimit : 0));
    const limitSource = nativeLimit ? "native-display" : autoLimit >= 512 ? "generation-evidence" : "manual";
    if (!limit) return { limit: 0, used: 0, percent: 0, source: "unknown" };

    const exactPrompt = Math.max(0, Number(latest?.promptTokens) || 0);
    if (exactPrompt && !nativeLimit) {
      const outputReserve = Math.max(0, Number(latest?.settings?.maxTokens) || 0);
      const used = Math.min(limit, exactPrompt + Math.min(outputReserve, Math.max(0, limit - exactPrompt)));
      return { limit, used, percent: Math.min(100, (used / limit) * 100), source: "api", limitSource, promptTokens: exactPrompt, outputReserve };
    }

    let estimated = ordered.reduce((sum, record) => sum + Math.max(0, Number(record?.estimatedTokens) || 0), 0);
    if (!estimated) {
      estimated = visible.reduce((sum, rootRecord) => sum + Math.max(0, Number(rootRecord?.estimatedTokens) || 0), 0);
    }
    if (!estimated) {
      const loadedRoots = DS.getLoadedMessageRoots?.() || document.querySelectorAll("[id^='message-']");
      for (const root of loadedRoots) estimated += estimateMessageTokens(messageBodyText(root));
    }
    // Bot definition, memory, lorebook matches and formatting add prompt overhead that
    // is not represented by chat-message text. A small safety margin intentionally
    // warns early instead of promising model-specific tokenizer precision.
    const used = Math.min(limit, Math.round(estimated * 1.12));
    return { limit, used, percent: Math.min(100, (used / limit) * 100), source: "estimate", limitSource };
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
    if (!settings.enableContextWindowWarning || !DS.isSingleChatPage?.()) {
      removeContextWarning();
      return;
    }
    const route = String(location.pathname || "");
    if (contextWarningState.route !== route) {
      contextWarningState.route = route;
      contextWarningState.dismissedAtPercent = 0;
      contextWarningState.meterDismissed = false;
      contextWarningState.lastBrowserNoticeKey = "";
    }
    const info = contextUsage(settings);
    const threshold = Math.min(99, Math.max(50, Number(settings.contextWarningThreshold) || 85));
    const meterOnly=!!settings.contextWarningShowMeter && info.limit && info.percent < threshold;
    if (!info.limit || (meterOnly && contextWarningState.meterDismissed) || (!meterOnly && (info.percent < threshold || (contextWarningState.dismissedAtPercent && info.percent < contextWarningState.dismissedAtPercent + 5)))) {
      removeContextWarning();
      return;
    }

    let bar = document.getElementById(CONTEXT_WARNING_ID);
    if (!bar) {
      bar = document.createElement("div");
      bar.id = CONTEXT_WARNING_ID;
      const text = document.createElement("div");
      text.className = "ds-context-window-warning-text";
      const dismiss = document.createElement("button");
      dismiss.type = "button";
      dismiss.className = "ds-context-window-warning-dismiss";
      dismiss.textContent = "×";
      dismiss.title = "Dismiss until context usage rises another 5%";
      dismiss.addEventListener("click", () => {
        if(bar.dataset.meterOnly==='1') contextWarningState.meterDismissed=true;
        else contextWarningState.dismissedAtPercent = Number(bar.dataset.percent || 0);
        bar.remove();
      });
      bar.append(text, dismiss);
      document.documentElement.appendChild(bar);
    }
    const text = bar.querySelector(".ds-context-window-warning-text");
    const approx = info.source === "estimate" ? "~" : "";
    const detail = `${approx}${Math.round(info.used).toLocaleString()} / ${Math.round(info.limit).toLocaleString()} tokens`;
    const isEstimate=info.source==='estimate';
    const sourceText=(isEstimate?'local estimate':'captured prompt usage + output reserve')+(info.limitSource==='native-display'?'; native displayed capacity':'');
    const caution='An exact message cutoff cannot be calculated from token usage alone; bot definitions, Memories and Lorebooks also use context.';
    const nextText=meterOnly?`Context ${Math.round(info.percent)}% (${detail}; ${sourceText}).`:
      `Context ${Math.round(info.percent)}% full (${detail}; ${sourceText}). Older RP messages may start dropping from the model context.`;
    const nextTitle=`${sourceText}. ${caution}`;
    if(text.textContent!==nextText)text.textContent=nextText;
    if(bar.title!==nextTitle)bar.title=nextTitle;
    for(const [key,value] of Object.entries({meterOnly:meterOnly?'1':'0',source:info.source,percent:String(info.percent)}))if(bar.dataset[key]!==value)bar.dataset[key]=value;
    if (!meterOnly && info.limitSource !== "native-display") sendContextBrowserNotification(info);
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
      const value = settingsText(record?.settings);
      if (value) lines.push(value);
    }

    return lines;
  }

  function applyToMessage(root, settings) {
    const id = String(root.id || "").replace(/^message-/, "");
    if (!id) return;

    const record = records[id];
    const existing = root.querySelector(":scope .ds-generation-metadata");
    let messageSettings = settings;
    const compatibility = settings.saiToolkitCompatibility !== false;
    const toolkit = compatibility ? root.querySelector(".generation-stats") : null;
    const statsState = settings.toolkitStatsState ?? (compatibility ? DS.getSaiToolkitFeatureStatus?.("generationStats") : "unknown");
    const timeState = settings.toolkitTimeState ?? (compatibility ? DS.getSaiToolkitFeatureStatus?.("timestamps") : "unknown");
    if (compatibility && (toolkit || timeState === "enabled")) {
      messageSettings = {...settings};
      // Toolkit's block may contain *only* a timestamp or ID. Never treat
      // the existence of that block as evidence for all other metadata.
      const text = String(toolkit?.textContent || "");
      // Toolkit joins display rows with <br>. Keep line boundaries so a
      // decimal temperature cannot be mistaken for a time of day.
      const rows = toolkit ? Array.from(toolkit.childNodes || []).map(node => node.nodeName === "BR" ? "\n" : node.textContent || "").join("").split(/\n+/).map(clean).filter(Boolean) : [];
      const combined = settings.showGenerationMetadata === true && !metadataDetailRequested(settings);
      messageSettings.showGenerationMetadata = false;
      messageSettings.showMessageTimestamps = settings.showMessageTimestamps === true || combined;
      messageSettings.showGenerationModel = modelDisplayRequested(settings);
      messageSettings.showGenerationElapsed = settings.showGenerationElapsed === true || combined;
      const timestampVisible = /(?:\b\d{1,2}:\d{2}\b|\b\d{4}[-/]\d{1,2}[-/]\d{1,2}\b)/.test(text);
      if (timeState === "enabled" || (timeState !== "disabled" && timestampVisible)) messageSettings.showMessageTimestamps = false;
      if (statsState !== "disabled" && toolkit) {
        const matching = (a,b) => !!clean(b) && clean(a).toLowerCase() === clean(b).toLowerCase();
        const pairs = rows.map(line=>line.split(/\s*→\s*/));
        const requested = pairs.some(parts=>matching(parts[0],record?.requestedModel));
        const actual = pairs.some(parts=>parts.length===2 && matching(parts[1],record?.actualModel));
        const server = pairs.some(parts=>parts.length===2 && matching(parts[1],record?.serverModel));
        const engine = pairs.some(parts=>parts.length===2 && matching(parts[1],record?.responseEngine));
        messageSettings.toolkitModelEvidence = {requested,actual,engine,server};
        // Toolkit verbose and compact generation-slider lines, not timestamp/ID.
        if (/Tokens:\s*\d+.*Temp:/i.test(text) || /\d+\s*\|\s*[\d.]+\s*\|\s*[\d.]+\s*\|\s*\d+/.test(text)) messageSettings.showGenerationSettings = false;
      }
    }
    const lines = displayLines(record, root, messageSettings);

    const expanded = isAiMessage(root) && !!record && settings.showGenerationMetadata === true && !toolkit;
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
      `Source: ${record.modelResponseObserved?'Captured native response evidence':'Retained local metadata; generation response not established'}`,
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
    const reference = isBubbleColumn ? [...host.children].find(child => child !== element && !child.classList?.contains('ds-generation-metadata') && child !== host.firstElementChild) : null;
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
    }
  };

  DS.invalidateGenerationMetadataCompatibility = () => { lastDisplaySignature = ""; };
  DS.removeGenerationMetadata = function removeGenerationMetadata() { cleanup(); removeContextWarning(); };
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
