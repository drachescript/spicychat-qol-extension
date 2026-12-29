(() => {
  "use strict";

  // Network metadata capture is adapted from S.AI Toolkit by OnyxMizuna.
  // S.AI Toolkit is licensed under GPL-3.0.
  // https://github.com/OnyxMizuna/SAI-Toolkit

  if (window.__DSQ_GENERATION_METADATA_BRIDGE__) return;
  window.__DSQ_GENERATION_METADATA_BRIDGE__ = true;

  const SOURCE = "spicychat-qol-generation-metadata";
  const CONTROL_SOURCE = "spicychat-qol-generation-metadata-control";

  let enabled = false, measure = false, rpLiveScope=null,rpLiveUser=false,rpLiveBot=false;
  let lastMeasureAt=-Infinity;
  const measureTotals=Object.create(null);
  function measured(name,n=1){if(measure&&Number.isFinite(n)&&n>=0)measureTotals[name]=Math.round(((measureTotals[name]||0)+n)*10)/10;}
  function publishMeasurements(){if(!measure||performance.now()-lastMeasureAt<30000)return;lastMeasureAt=performance.now();window.postMessage({source:SOURCE,type:"DSQ_METADATA_MEASUREMENTS",payload:{...measureTotals}},"*");}

  let quotaEnabled = false, quotaEpoch = 0, androidActivity = false, desktopActivity = false, openedTracking = false, personaHistory = false, personaEpoch = 0;
  function generationActivity(method,url,gen){
    if((!androidActivity&&!desktopActivity)||!gen||!approvedQuotaUrl(url))return ()=>{};
    const channel=androidActivity?"ds-qol-android-generation-v1":"ds-qol-desktop-generation-v1";
    const id=crypto.randomUUID();let done=false;
    const emit=phase=>{try{window.dispatchEvent(new CustomEvent(channel,{detail:JSON.stringify({id,phase})}));}catch{}};
    emit('start');return ()=>{if(!done){done=true;emit('end');}};
  }
  const QUOTA_SOURCE = 'spicychat-qol-generation-quota';
  // These exact mutation endpoints were observed in the retained Inspector recording.
  const actionId='[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}', actionRx=s=>new RegExp('^'+s+'/?$','i');
  const actionRules=[['DELETE',actionRx('/conversations/'+actionId+'/messages'),'conversation-clear'],['PATCH',actionRx('/conversation/'+actionId),'conversation-update'],['POST',actionRx('/lorebooks/'+actionId+'/entries'),'lorebook-entry-create'],['DELETE',actionRx('/lorebooks/'+actionId+'/entries/'+actionId),'lorebook-entry-delete'],['PATCH',actionRx('/v2/characters/'+actionId),'character-update'],['POST',actionRx('/rulebooks'),'rulebook-create'],['POST',actionRx('/rulebooks/'+actionId+'/attach'),'rulebook-attach']];
  function statsAction(method,url){if(!quotaEnabled||!approvedQuotaUrl(url))return null;try{const p=new URL(url).pathname;const kind=actionRules.find(([m,r])=>m===method&&r.test(p))?.[2];return kind?{kind,id:crypto.randomUUID(),epoch:quotaEpoch}:null;}catch{return null;}}
  function statsActionDone(action,status,scope){if(!action||!quotaEnabled||action.epoch!==quotaEpoch||status<200||status>=300)return;void scope.then(key=>{if(key&&quotaEnabled&&action.epoch===quotaEpoch)window.dispatchEvent(new CustomEvent('ds-qol-stats-action-v1',{detail:JSON.stringify({key,id:action.id,kind:action.kind,at:Date.now()})}));}).catch(()=>{});}
  const API_HOSTS = new Set(['prod.nd-api.com','ts-lb.nd-api.com']);

  window.addEventListener("message", event => {
    if (event.source !== window || event.data?.source !== CONTROL_SOURCE) return;
    if (event.data?.type === "DSQ_GENERATION_METADATA_ENABLED") {
      enabled = !!event.data.enabled;rpLiveScope=/^[a-f0-9]{64}$/.test(event.data.rpLiveScope||"")?event.data.rpLiveScope:null;rpLiveUser=!!rpLiveScope&&event.data.rpLiveUser===true;rpLiveBot=!!rpLiveScope&&event.data.rpLiveBot===true;
      measure = event.data.performanceDiagnostics === true;
      androidActivity = event.data.androidActivity === true;
      desktopActivity = event.data.desktopActivity === true;
      openedTracking = event.data.openedTracking === true;
      const nextPersona=event.data.personaHistory===true;if(nextPersona!==personaHistory)personaEpoch++;personaHistory=nextPersona;
      const nextQuota = event.data.quotaEnabled === true;
      if (quotaEnabled !== nextQuota) quotaEpoch++;
      quotaEnabled = nextQuota;
    }
  });

  function emit(type, payload) {
    if (!enabled) return;
    window.postMessage({ source: SOURCE, type, payload }, "*");
  }

  function urlText(value) {
    if (typeof value === "string") return value;
    if (value && typeof value.url === "string") return value.url;
    try { return String(value || ""); } catch { return ""; }
  }

  function parseJson(value) {
    if (!value) return null;
    if (typeof value === "object" && !(value instanceof FormData) && !(value instanceof URLSearchParams)) {
      return value;
    }
    if (typeof value !== "string") return null;
    try { return JSON.parse(value); } catch { return null; }
  }

  function isMessagesRequest(method, url) {
    return String(method || "GET").toUpperCase() === "GET" && /\/messages(?:[/?#]|$)/i.test(url);
  }

  function isGenerationRequest(method, url, body) {
    if (String(method || "GET").toUpperCase() !== "POST") return false;
    if (!/(?:\/chat|\/story)/i.test(url)) return false;
    if (/conversation-image|image-generation|\/image(?:[/?#]|$)/i.test(url)) return false;

    const parsed = parseJson(body);
    if (!parsed) return false;

    return (
      typeof parsed.message === "string" ||
      parsed.continue_chat === true ||
      !!parsed.inference_model ||
      !!parsed.inference_settings
    );
  }

  function numeric(value) {
    if (value == null || value === "" || typeof value === "boolean") return null;
    const number = Number(value);
    return Number.isFinite(number) && number >= 0 ? number : null;
  }

  function firstNumeric(...values) {
    for (const value of values) {
      const number = numeric(value);
      if (number != null) return number;
    }
    return null;
  }

  function messageText(message) {
    if (!message || typeof message !== "object") return "";
    const candidates = [
      message.text, message.content, message.message, message.body, message.response,
      message?.content?.text, message?.content?.parts, message?.message?.text, message?.message?.content,
      message?.data?.text, message?.data?.content, message?.data?.message
    ];
    for (const value of candidates) {
      if (typeof value === "string" && value.trim()) return value;
      if (value && typeof value === "object" && !Array.isArray(value)) {
        const nested = value.text || value.content || value.message;
        if (typeof nested === "string" && nested.trim()) return nested;
      }
      if (Array.isArray(value)) {
        const text = value.map(item => typeof item === "string" ? item : (item?.text || item?.content || "")).filter(Boolean).join(" ");
        if (text.trim()) return text;
      }
    }
    return "";
  }

  function estimateTokens(text) {
    const value = String(text || "");
    if (!value.trim()) return null;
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
    return Math.max(1, Math.round(latinLike / 4 + punctuation * 0.35 + weighted));
  }

  function contextLimitFrom(...sources) {
    for (const source of sources) {
      if (!source || typeof source !== "object") continue;
      const settings = source.inference_settings || source.settings || source;
      const value = firstNumeric(
        settings.context_window, settings.contextWindow, settings.context_length, settings.contextLength,
        settings.max_context_length, settings.maxContextLength, settings.max_context_tokens, settings.maxContextTokens,
        settings.context_size, settings.contextSize, source.context_window, source.context_length, source.max_context_length
      );
      if (value != null && value >= 512) return value;
    }
    return null;
  }

  function promptUsageFrom(data) {
    const usage = data?.usage || data?.data?.usage || data?.meta?.usage || data?.data?.meta?.usage || {};
    return firstNumeric(
      usage.prompt_tokens, usage.promptTokens, usage.input_tokens, usage.inputTokens,
      data?.prompt_tokens, data?.promptTokens, data?.input_tokens, data?.inputTokens,
      data?.data?.prompt_tokens, data?.data?.promptTokens
    );
  }

  function normalizeMessage(message, fallbackRole = "") {
    if (!message || typeof message !== "object" || !message.id) return null;
    return {
      id: String(message.id),
      role: String(message.role || fallbackRole || ""),
      conversationId: message.conversation_id || message.conversationId || null,
      createdAt: message.createdAt || message.created_at || null,
      // `inference_model` is SpicyChat's configured model field. A plain
      // `model` may be server-selected or an alias, so keep it unverified.
      inferenceModel: modelIdentifier(message.inference_model),
      serverModel: modelIdentifier(message.model),
      actualModel: explicitActualModel(message, message.metadata, message.generation_metadata, message.generationMetadata),
      responseEngine: modelIdentifier(message.engine),
      inferenceSettings: message.inference_settings || message.settings || null,
      previousId: message.prev_id || null,
      isAlternative: !!message.is_alternative,
      estimatedTokens: estimateTokens(messageText(message)),
      contextLimit: contextLimitFrom(message)
    };
  }

  // Only explicit server-side resolution fields can identify an actual model.
  // A generic `model` or `inference_model` may simply repeat the requested
  // alias/preset, so never promote those fields to "actual model".
  function modelIdentifier(value) {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      value = value.id ?? value.model_id ?? value.name ?? null;
    }
    return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, 160) || null : null;
  }

  function explicitActualModel(...sources) {
    for (const source of sources) {
      if (!source || typeof source !== "object" || Array.isArray(source)) continue;
      const value = modelIdentifier(
        source.actual_model ?? source.actualModel ?? source.model_used ?? source.modelUsed ??
        source.used_model ?? source.usedModel ?? source.effective_model ?? source.effectiveModel ??
        source.served_model ?? source.servedModel ?? source.resolved_model ?? source.resolvedModel ??
        source.completion_model ?? source.completionModel ?? source.backend_model ?? source.backendModel
      );
      if (value) return value;
    }
    return null;
  }

  function responseModelHint(data) {
    // Top-level server model identifiers are worth showing but cannot alone
    // prove the model used. Exclude the request and the message's inference_model.
    for (const source of [data, data?.data, data?.result, data?.response]) {
      const value = modelIdentifier(source?.model ?? source?.model_id ?? source?.modelId);
      if (value) return value;
    }
    return null;
  }

  function messagesArray(data) {
    if (Array.isArray(data?.messages)) return data.messages;
    if (Array.isArray(data?.data?.messages)) return data.data.messages;
    if (Array.isArray(data?.conversation?.messages)) return data.conversation.messages;
    return [];
  }

  function emitLoadedMessages(data) {
    const started=measure?performance.now():0;
    const messages = messagesArray(data).map(message => normalizeMessage(message)).filter(Boolean);
    measured("generationObserverHistoryRows",messages.length);
    if(measure)measured("generationObserverHistoryNormalizeMs",performance.now()-started);
    if (!messages.length) return;

    emit("DSQ_MESSAGES_LOADED", {
      conversationId: data?.conversation_id || data?.chat_id || data?.id || data?.data?.conversation_id || null,
      label: data?.label || data?.data?.label || null,
      messages
    });
  }

  function requestDetails(body) {
    const parsed = parseJson(body) || {};
    return {
      conversationId: parsed.conversation_id || parsed.chat_id || null,
      requestedModel: modelIdentifier(parsed.inference_model),
      settings: parsed.inference_settings || null,
      contextLimit: contextLimitFrom(parsed, parsed.inference_settings),
      continued: parsed.continue_chat === true,
      alternativeMessageId: parsed.alt_message_id || null,
      generationKind: parsed.continue_chat===true? "continuation" : (parsed.alt_message_id||parsed.regenerate===true||parsed.regenerate_chat===true)?"regeneration":typeof parsed.message==="string"?"normal":"unknown",
      rpLiveScope,
      rpSubmittedWords:rpLiveUser&&typeof parsed.message==="string"&&parsed.continue_chat!==true&&!parsed.alt_message_id&&!parsed.regenerate&&!parsed.regenerate_chat?(parsed.message.slice(0,12000).match(/[\p{L}\p{N}]+/gu)||[]).length:null,
      startedAt: Date.now(),
      startedPerf: performance.now()
    };
  }

  function generationApplicationFailed(data) {
    return [data, data?.data, data?.result, data?.response].some(v => v?.error || v?.success === false);
  }
  function generationConversationMatches(data, message, expected) {
    if (!expected) return true;
    const ids = [message?.conversation_id, message?.conversationId, data?.conversation_id, data?.conversationId, data?.chat_id, data?.data?.conversation_id];
    return ids.filter(Boolean).every(id => String(id).toLowerCase() === String(expected).toLowerCase());
  }
  function emitGenerationResponse(data, request, scope, rpOnly=false) {
    const responseMessage = data?.message || data?.data?.message || data?.result?.message || data?.response?.message;
    // HTTP success is necessary but not sufficient: application errors can
    // carry an existing message object. Never turn that into new model evidence.
    if (!data || generationApplicationFailed(data)) return;
    const role = String(responseMessage?.role || "bot").toLowerCase();
    if (!["bot", "assistant", "character", "ai"].includes(role)) return;
    const message = enabled&&!rpOnly?normalizeMessage(responseMessage, "bot"):responseMessage?.id?{id:String(responseMessage.id),conversationId:responseMessage.conversation_id||responseMessage.conversationId||null,isAlternative:!!responseMessage.is_alternative,estimatedTokens:rpLiveBot?estimateTokens(messageText(responseMessage)):null}:null;
    if (!message) return;
    if (!generationConversationMatches(data, responseMessage, request?.conversationId)) return;
    message.role = "bot";

    // Report an actual engine only when the server supplies an engine field.
    // The requested inference_model is tracked separately below.
    const responseEngine = data?.engine || data?.data?.engine || data?.result?.engine
      || data?.response?.engine || responseMessage?.engine || null;
    const requestedModel = request?.requestedModel || message.inferenceModel || null;
    const actualModel = explicitActualModel(
      responseMessage, responseMessage?.metadata, responseMessage?.generation_metadata,
      responseMessage?.generationMetadata, data, data?.data, data?.result, data?.response,
      data?.metadata, data?.generation, data?.generation?.metadata,
      data?.data?.metadata, data?.data?.generation
    );
    const serverModel = responseModelHint(data) || message.serverModel || null;

    const payload = {
      ...message,
      conversationId: message.conversationId || request?.conversationId || data?.conversation_id || data?.chat_id || null,
      requestedModel,
      responseEngine: modelIdentifier(responseEngine),
      actualModel,
      serverModel,
      modelResponseObserved: true,
      settings: request?.settings || message.inferenceSettings || null,
      settingsProvenance: request?.settings ? "native-request" : message.inferenceSettings ? "native-response" : null,
      promptTokens: promptUsageFrom(data),
      contextLimit: contextLimitFrom(data, data?.data, request, request?.settings, message) || request?.contextLimit || message.contextLimit || null,
      elapsedMs: request ? Math.max(0, Math.round(performance.now() - request.startedPerf)) : null,
      continued: !!request?.continued,
      alternativeMessageId: request?.alternativeMessageId || null,
      generationKind: request?.generationKind || "unknown"
    };
    // Separate local-only numeric observation; never forwarded to the model
    // ledger, diagnostics or cloud. A successful generation is not acceptance.
    if(rpLiveScope&&request?.rpLiveScope===rpLiveScope){
      const requestedScope=rpLiveScope,text=rpLiveBot?messageText(responseMessage):null,botWords=typeof text==="string"?(text.slice(0,12000).match(/[\p{L}\p{N}]+/gu)||[]).length:null;
      void Promise.resolve(scope).then(key=>{if(key===requestedScope&&rpLiveScope===requestedScope)window.dispatchEvent(new CustomEvent("ds-qol-rp-live-v1",{detail:JSON.stringify({id:message.id,conversationId:payload.conversationId,accountScope:key,modelResponseObserved:true,isAlternative:message.isAlternative,alternativeMessageId:payload.alternativeMessageId,generationKind:payload.generationKind,streamFinal:rpOnly===true,estimatedTokens:rpLiveBot?message.estimatedTokens:null,botWords,submittedWords:rpLiveUser?request.rpSubmittedWords:null})}));}).catch(()=>{});
    }
    // The account scope is a local bearer-derived hash, never a token or user ID.
    if(rpOnly)return; // Never duplicate Toolkit/native generation metrics.
    emit("DSQ_NEW_GENERATION",payload);
    void Promise.resolve(scope).then(key=>{if(enabled)window.dispatchEvent(new CustomEvent("ds-qol-native-model-v1",{detail:JSON.stringify({...payload,accountScope:key||null})}));},()=>{if(enabled)window.dispatchEvent(new CustomEvent("ds-qol-native-model-v1",{detail:JSON.stringify(payload)}));});
  }

  // Optional RP-only stream observation. Do not reconstruct deltas or infer
  // acceptance. Only explicitly terminal frames with a complete native
  // message and matching conversation are eligible. Unrecognized streams
  // are ignored, with no retry or extra request.
  function rpFinalStreamMessage(raw,expected){
    if(!expected||typeof raw!=="string"||raw.length>131072)return null;
    let final=null;
    const inspect=(value,event)=>{
      if(!value||generationApplicationFailed(value))return false;
      if(!/^(?:message[._-]completed|generation[._-]completed|message[._-]final|generation[._-]final|completed|final)$/i.test(String(event||value.type||value.event||""))&&value.final!==true&&value.completed!==true)return true;
      const m=value.message||value.data?.message||value.result?.message||value.response?.message;
      if(!m||typeof m.id!=="string"||!m.conversation_id&&!m.conversationId||String(m.conversation_id||m.conversationId).toLowerCase()!==String(expected).toLowerCase()||!["bot","assistant","character","ai"].includes(String(m.role||"").toLowerCase())||!messageText(m))return true;
      if(final&&JSON.stringify(final)!==JSON.stringify(value))return false;
      final=value;return true;
    };
    if(/^\s*(?:data:|event:|:)/m.test(raw)){
      for(const block of raw.split(/\r?\n\r?\n/)){
        const lines=block.split(/\r?\n/),event=lines.find(l=>l.startsWith("event:"))?.slice(6).trim(),body=lines.filter(l=>l.startsWith("data:")).map(l=>l.slice(5).trim()).join("\n");
        if(!body||body==="[DONE]")continue;
        try{if(!inspect(JSON.parse(body),event))return null;}catch{return null;}
      }
    }else{
      for(const line of raw.split(/\r?\n/)){if(!line.trim())continue;try{if(!inspect(JSON.parse(line),null))return null;}catch{return null;}}
    }
    return final;
  }
  async function readRpFinalStream(response,request,scope){
    if(!request?.rpLiveScope||request.rpLiveScope!==rpLiveScope||!request.conversationId||!response?.ok||!response.clone)return;
    let reader,timer,expired=false,raw="",bytes=0;
    try{
      reader=response.clone().body?.getReader();if(!reader)return;
      const decoder=new TextDecoder();
      timer=setTimeout(()=>{expired=true;try{void reader.cancel().catch(()=>{});}catch{}},60000);
      for(;;){
        const {done,value}=await reader.read();
        if(expired||request.rpLiveScope!==rpLiveScope)return;
        if(done){raw+=decoder.decode();break;}
        bytes+=value.byteLength;if(bytes>131072)return;
        raw+=decoder.decode(value,{stream:true});
      }
      const final=rpFinalStreamMessage(raw,request.conversationId);if(final&&!expired&&request.rpLiveScope===rpLiveScope)emitGenerationResponse(final,request,scope,true);
    }catch{}finally{clearTimeout(timer);try{void reader?.cancel().catch(()=>{});}catch{}}
  }

  // Quota research observes the existing network operation only. Never read
  // request headers, persist message IDs/text, or tee an open-ended stream.
  function approvedQuotaUrl(url) {
    try { const u=new URL(url,location.href);return u.protocol==='https:'&&API_HOSTS.has(u.hostname); } catch {return false;}
  }
  // Bind observations to the actual request, not the currently visible account.
  // The token and its claims stay in MAIN; only a SHA-256 local scope leaves it.
  let lastQuotaIdentity='', lastQuotaScope=null;
  function quotaScope(token) {
    try {
      const raw=String(token||'').replace(/^bearer\s+/i,'').split('.')[1];
      if(!raw||raw.length>16000)return Promise.resolve(null);
      const base=raw.replace(/-/g,'+').replace(/_/g,'/');
      const claims=JSON.parse(atob(base.padEnd(Math.ceil(base.length/4)*4,'=')));
      if(typeof claims.iss!=='string'||!claims.iss||typeof claims.sub!=='string'||!claims.sub)return Promise.resolve(null);
      const identity=JSON.stringify([claims.iss,claims.sub]);
      if(identity!==lastQuotaIdentity){lastQuotaIdentity=identity;lastQuotaScope=crypto.subtle.digest('SHA-256',new TextEncoder().encode('dsq-quota-bearer-v1:'+identity)).then(b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join(''),()=>null);}
      return lastQuotaScope;
    }catch{return Promise.resolve(null);}
  }
  function quotaPrivate(detail){try{window.dispatchEvent(new CustomEvent('ds-qol-quota-scoped-v1',{detail:JSON.stringify(detail)}));}catch{}}
  const quotaUuid=v=>typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v)?v.toLowerCase():null;
  const quotaHash=async (...parts)=>parts.every(Boolean)?Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(parts)))),x=>x.toString(16).padStart(2,'0')).join(''):null;
  function quotaBindRequest(req,scope){if(!req)return;req.scope=scope;req.identity=Promise.all([quotaHash('conversation',req.conversation),quotaHash('request',req.conversation,req.nativeRequest)]);req.pending=Promise.all([scope,req.identity]).then(([key,[conversationKey,requestKey]])=>{if(quotaEnabled&&req.epoch===quotaEpoch){quotaPrivate({type:'scope',key,startedAt:req.startedAt});if(conversationKey)quotaPrivate({type:'pending',key,payload:{id:req.id,startedAt:req.startedAt,kind:req.kind,conversationKey,requestKey}});}}).catch(()=>{});}
  function quotaAccountRequest(method,url) {
    if (!quotaEnabled || method!=='GET' || !approvedQuotaUrl(url)) return false;
    try {return new URL(url,location.href).pathname==='/v2/users';}catch{return false;}
  }
  async function quotaAccountObserved(data,scope) {
    if(!quotaEnabled)return;
    const user=data?.user||data?.data?.user||data?.data||data;
    if(!user||typeof user.id!=='string'||!user.id||user.id.length>160)return;
    try {
      const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('dsq-quota-account-v1:'+user.id));
      const accountKey=Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');const key=await scope;if(quotaEnabled&&key)quotaPrivate({type:'bind',key,accountKey});if(quotaEnabled)window.postMessage({source:QUOTA_SOURCE,type:'account',accountKey},'*');
    }catch{}
  }
  function quotaRequest(method,url,body,generation) {
    if(!quotaEnabled||!generation||!approvedQuotaUrl(url))return null;
    const parsed=parseJson(body)||{};
    const requestedModel=modelIdentifier(parsed.inference_model);
    const kind=parsed.continue_chat===true?'continuation':(parsed.alt_message_id||parsed.regenerate===true||parsed.regenerate_chat===true)?'regeneration':typeof parsed.message==='string'?'normal':'unknown';
    return {id:crypto.randomUUID(),startedAt:Date.now(),kind,requestedModel,epoch:quotaEpoch,conversation:quotaUuid(parsed.conversation_id||parsed.chat_id),nativeRequest:quotaUuid(parsed.request_id)};
  }
  function quotaErrorCode(data) {
    for(const candidate of [data?.code,data?.error_code,data?.errorCode,data?.error?.code,data?.error?.error_code,data?.data?.code,data?.data?.error_code,data?.detail?.code,data?.errors?.[0]?.code]){
      if(typeof candidate==='string'&&/^SC-\d{3}-\d{4}$/i.test(candidate))return candidate.toUpperCase();
    }
    // Some native error objects use a string field containing the code.
    // Extract only the bounded code, never send the surrounding text.
    for(const candidate of [data?.error,data?.message,data?.detail,data?.error?.message]){
      if(typeof candidate==='string'){const code=candidate.slice(0,500).match(/\bSC-\d{3}-\d{4}\b/i)?.[0];if(code)return code.toUpperCase();}
    }
    return null;
  }
  // Read only headers actually exposed by the browser. In Chromium even a
  // caught getResponseHeader() call for an unexposed header logs a warning.
  function accessibleXhrHeaders(xhr) {
    const headers = new Map();
    try {
      for (const line of String(xhr.getAllResponseHeaders() || '').split(/\r?\n/)) {
        const colon = line.indexOf(':');
        if (colon < 1) continue;
        const name = line.slice(0, colon).trim().toLowerCase();
        const value = line.slice(colon + 1).trim();
        headers.set(name, headers.has(name) ? headers.get(name) + ', ' + value : value);
      }
    } catch {}
    return headers;
  }
  function accessibleFetchHeaders(response) {
    const headers = new Map();
    try { response?.headers?.forEach((value, name) => headers.set(name.toLowerCase(), value)); } catch {}
    return headers;
  }
  function quotaHeaders(get) {
    const values={};
    for(const name of ['retry-after','ratelimit-limit','ratelimit-remaining','ratelimit-reset','x-ratelimit-limit','x-ratelimit-remaining','x-ratelimit-reset']){
      try { const v=String(get?.(name)||'').trim();if(/^\d{1,12}$/.test(v))values[name]=v;
        else if(name==='retry-after'&&/^[A-Z][a-z]{2}, \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} GMT$/.test(v)&&Number.isFinite(Date.parse(v)))values[name]=v;
      }catch{}
    }
    return values;
  }
  function quotaResponse(req,status,data,getHeader,unconfirmedReason='') {
    if(!req||!quotaEnabled||req.epoch!==quotaEpoch)return;
    const failed=generationApplicationFailed(data);
    const code=(status<200||status>=300||failed)?quotaErrorCode(data):null, message=data?.message||data?.data?.message||data?.result?.message||data?.response?.message;
    const role=String(message?.role||'').toLowerCase();
    const validMessage=!!(message&&typeof message==='object'&&typeof message.id==='string'&&message.id&&(!role||['bot','assistant','character','ai'].includes(role))&&generationConversationMatches(data,message,req.conversation));
    const ok=status>=200&&status<300;
    const outcome=!status?'unconfirmed':!ok||code||failed?'failed':validMessage?'success':'unconfirmed';
    const payload={id:req.id,startedAt:req.startedAt,kind:req.kind,requestedModel:req.requestedModel,actualModel:outcome==='success'?explicitActualModel(message,message?.metadata,message?.generation_metadata,data,data?.data,data?.result,data?.response):null,responseEngine:outcome==='success'?modelIdentifier(data?.engine||data?.data?.engine||data?.result?.engine||data?.response?.engine||message?.engine):null,responseWords:outcome==='success'&&messageText(message)?(messageText(message).match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu)||[]).length:null,at:Date.now(),status:Number(status)||0,outcome,code,headers:quotaHeaders(getHeader),reason:outcome==='unconfirmed'?(!status?'network-failure':unconfirmedReason||'unrecognized-response'):null};
    window.postMessage({source:QUOTA_SOURCE,type:'generation',payload},'*');
    // Keep the original network accounting; private correlation keys contain no raw IDs.
    void Promise.all([req.scope||Promise.resolve(null),req.identity||Promise.resolve([]),req.pending]).then(async ([key,[conversationKey,requestKey]])=>{const responseKey=outcome==='success'?await quotaHash('response',req.conversation,quotaUuid(message?.id),String(quotaTimestamp(message)||'')):null;if(quotaEnabled&&req.epoch===quotaEpoch)quotaPrivate({type:'generation',key,payload:{...payload,conversationKey,requestKey,responseKey}});}).catch(()=>{});
  }
  // Passive history evidence: a saved assistant reply is not necessarily
  // a newly charged generation (regenerations can replace earlier replies).
  // Emit only its timestamp, never IDs, conversation IDs or message text.
  function quotaTimestamp(row){const raw=row?.createdAt??row?.created_at;const t=typeof raw==='string'?Date.parse(raw):typeof raw==='number'?(raw<1e12?raw*1000:raw):NaN;return Number.isSafeInteger(t)?t:null;}
  function quotaHistoryObserved(data,startedAt,requestEpoch,scope,url) {
    if(!quotaEnabled||requestEpoch!==quotaEpoch)return;
    const at=Date.now();let latest=0;
    for(const row of messagesArray(data)){
      if(!['bot','assistant','character','ai'].includes(String(row?.role||'').toLowerCase()))continue;
      const raw=row.createdAt??row.created_at;
      const t=typeof raw==='string'?Date.parse(raw):typeof raw==='number'?(raw<1e12?raw*1000:raw):NaN;
      if(Number.isSafeInteger(t)&&t>at-14*86400000&&t<=at)latest=Math.max(latest,t);
    }
    if(latest)window.postMessage({source:QUOTA_SOURCE,type:'history-time',startedAt,at,replyAt:latest},'*');
    // Only native first-page history on an actual chat. Never use extension export reads.
    let u;try{u=new URL(url,location.href);}catch{return;}
    if(u.searchParams.get('last_id')||u.searchParams.get('cursor')||/dsQol|ds-research-export/i.test(location.search))return;
    const conversation=quotaUuid(u.pathname.match(/\/messages\/([0-9a-f-]{36})\/?$/i)?.[1]);if(!conversation)return;
    const candidates=messagesArray(data).filter(r=>['bot','assistant','character','ai'].includes(String(r?.role||'').toLowerCase())&&quotaUuid(r.id)&&quotaTimestamp(r)>=at-15*60000&&quotaTimestamp(r)<=at&&(!r.conversation_id||quotaUuid(r.conversation_id)===conversation)).slice(0,100);
    if(!candidates.length)return;
    void Promise.all([scope,quotaHash('conversation',conversation),Promise.all(candidates.map(async r=>({at:quotaTimestamp(r),requestKey:await quotaHash('request',conversation,quotaUuid(r.request_id)),responseKey:await quotaHash('response',conversation,quotaUuid(r.id),String(quotaTimestamp(r)))})))]).then(([key,conversationKey,rows])=>{if(quotaEnabled&&requestEpoch===quotaEpoch&&key)quotaPrivate({type:'recovery-history',key,payload:{conversationKey,rows,startedAt}});}).catch(()=>{});
  }
  function quotaResponseBodyAllowed(type,length) {
    return !/text\/event-stream|application\/(?:x-)?ndjson|application\/json-seq/i.test(type)&&(!length||Number(length)<=524288)&&(!type||/json/i.test(type));
  }

  const openedUUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  const openedId=v=>openedUUID.test(String(v||''))?String(v).toLowerCase():'';
  function openedScope(method,url,body,gen){
    if((!openedTracking&&!enabled)||!approvedQuotaUrl(url)||/dsQol|ds-research-export|dsQuick/i.test(location.search))return null;
    const route=location.pathname.match(/^\/(?:[a-z]{2}\/)?chat\/([0-9a-f-]{36})(?:\/([0-9a-f-]{36}))?\/?$/i);if(!route||!openedId(route[1]))return null;
    const botId=openedId(route[1]),conversation=openedId(route[2]);
    let path;try{path=new URL(url,location.href).pathname;}catch{return null;}
    const history=path.match(/^\/characters\/([0-9a-f-]{36})\/messages(?:\/([0-9a-f-]{36}))?\/?$/i);
    if(openedTracking&&method==='GET'&&history&&openedId(history[1])===botId&&(!conversation||openedId(history[2])===conversation))return {botId,conversation,kind:'history',path:location.pathname};
    if(method!=='POST')return null;
    const parsed=parseJson(body);if(!parsed)return null;
    const creation=path.match(/^\/characters\/([0-9a-f-]{36})\/conversations\/?$/i);
    if(creation&&!conversation&&openedId(creation[1])===botId){
      const messages=parsed.messages;
      // Observed native edited-greeting save: one bot-role message, no user message.
      if(Array.isArray(messages)&&messages.length===1&&messages[0]?.role==='bot'&&messageText(messages[0]).trim())return {botId,conversation:'',kind:'greeting-save',path:location.pathname};
      return null;
    }
    if(!openedTracking||!gen||!/^\/chat\/?$/i.test(path)||typeof parsed.message!=='string'||!parsed.message.trim()||parsed.continue_chat===true||parsed.alt_message_id||parsed.regenerate===true||parsed.regenerate_chat===true)return null;
    const requestConversation=openedId(parsed.conversation_id||parsed.chat_id);
    if(conversation&&requestConversation!==conversation)return null;
    const requestBot=openedId(parsed.character_id||parsed.characterId||parsed.bot_id);
    if(requestBot&&requestBot!==botId||!conversation&&!requestBot)return null;
    return {botId,conversation:requestConversation||conversation,kind:'user-message',path:location.pathname};
  }
  const organizerEvidenceSeen=new Set();
  function openedResponse(scope,status,data,requestScope){
    if(!scope||(!openedTracking&&!(enabled&&scope.kind==="greeting-save"))||status<200||status>=300||!data||data.error||data.success===false)return;
    const now=location.pathname.match(/^\/(?:[a-z]{2}\/)?chat\/([0-9a-f-]{36})(?:\/([0-9a-f-]{36}))?\/?$/i);
    if(!now||openedId(now[1])!==scope.botId||scope.conversation&&now[2]&&openedId(now[2])!==scope.conversation)return;
    let conversation=scope.conversation;
    if(scope.kind==='history'){
      if(location.pathname!==scope.path)return;
      if(!messagesArray(data).some(m=>String(m?.role||'').toLowerCase()==='user'&&openedId(m.id)&&(!scope.conversation||!m.conversation_id||openedId(m.conversation_id)===scope.conversation)))return;
    }else{
      const message=data?.message||data?.data?.message||data?.result?.message||data?.response?.message;
      conversation=openedId(data.conversation_id||data.conversationId||data.chat_id||data.conversation?.id||data.data?.conversation_id||data.data?.conversation?.id||message?.conversation_id||(scope.kind==='greeting-save'?(data.id||data.data?.id):''));
      if(!conversation||scope.conversation&&conversation!==scope.conversation||now[2]&&conversation!==openedId(now[2]))return;
      // A successful explicit native write plus a conversation ID is evidence;
      // a bare route change or zero-valued list counter never is.
    }
    if(openedTracking)try{window.dispatchEvent(new CustomEvent('ds-qol-opened-evidence-v1',{detail:JSON.stringify({botId:scope.botId,evidence:scope.kind,conversationId:conversation})}));}catch{}
    if(['user-message','greeting-save'].includes(scope.kind)&&openedId(conversation))void Promise.resolve(requestScope).then(key=>{
      if((openedTracking||enabled&&scope.kind==='greeting-save')&&/^[a-f0-9]{64}$/.test(key||''))window.dispatchEvent(new CustomEvent('ds-qol-native-chat-write-v1',{detail:JSON.stringify({accountScope:key,bot:scope.botId,conversation,kind:scope.kind==='greeting-save'?'creation':'generation',at:Date.now()})}));
    }).catch(()=>{});
    if(scope.kind==='history'||scope.kind==='user-message')void Promise.resolve(requestScope).then(key=>{
      if(!/^[a-f0-9]{64}$/.test(key||'')||!openedTracking)return;
      const signature=key+':'+scope.botId;if(organizerEvidenceSeen.has(signature))return;
      if(organizerEvidenceSeen.size>=4096)organizerEvidenceSeen.clear();organizerEvidenceSeen.add(signature);
      window.dispatchEvent(new CustomEvent('ds-qol-organizer-read-evidence-v1',{detail:JSON.stringify({scopeKey:key,botId:scope.botId})}));
    }).catch(()=>{});
  }
  // Retain only native conversation associations, not chat text or Persona definitions.
  // A list counter is not evidence that a user sent a message. First-page history
  // and an explicitly user-authored last_message are separate interaction evidence.
  function personaObservationRequest(method,url){
    if(!personaHistory||method!=='GET'||!approvedQuotaUrl(url)||/dsQol|ds-research-export|dsQuick/i.test(location.search))return null;
    try{const u=new URL(url,location.href),p=u.pathname;
      const list=p==='/v2/conversations'||/^\/v2\/characters\/[0-9a-f-]{36}\/conversations\/?$/i.test(p);
      if(list)return {kind:'list',epoch:personaEpoch,path:location.pathname,at:Date.now(),bot:quotaUuid(p.split('/')[3])};
      const m=location.pathname.match(/^\/(?:[a-z]{2}\/)?chat\/([0-9a-f-]{36})\/([0-9a-f-]{36})\/?$/i);
      const id=quotaUuid(p.match(/\/messages\/([0-9a-f-]{36})\/?$/i)?.[1]);
      if(!m||id!==quotaUuid(m[2])||u.searchParams.has('last_id')||u.searchParams.has('cursor'))return null;
      return {kind:'history',epoch:personaEpoch,path:location.pathname,at:Date.now(),bot:quotaUuid(m[1]),conversation:id};
    }catch{return null;}
  }
  function personaObservationRows(request,data){
    if(!request||!data||generationApplicationFailed(data))return [];
    const at=request.at, timestamp=v=>{const n=quotaTimestamp(v);return n&&n>=946684800000&&n<=at+60000?n:null;};
    const user=v=>['user','human'].includes(String(v?.role||'').toLowerCase());
    if(request.kind==='list'){
      const rows=Array.isArray(data)?data:Array.isArray(data.data)?data.data:null;if(!rows||rows.length>100)return [];
      return rows.flatMap(r=>{const bot=quotaUuid(r?.character_id||r?.character?.id),conversation=quotaUuid(r?.id||r?.conversation_id);if(!bot||!conversation||request.bot&&request.bot!==bot||r.character?.id&&quotaUuid(r.character.id)!==bot)return [];
        const lastAt=timestamp(r.last_message), persona=quotaUuid(r.user_persona_id);
        return [{bot,conversation,persona,at,lastAt,userAt:user(r.last_message)?lastAt:null,source:'native-list',name:typeof r.character?.name==='string'?r.character.name.slice(0,200):'',title:typeof r.character?.title==='string'?r.character.title.slice(0,200):''}];});
    }
    if(data.conversation_id&&quotaUuid(data.conversation_id)!==request.conversation)return [];
    const rows=messagesArray(data);if(!rows.length||rows.length>200)return [];
    let lastAt=null,userAt=null;
    for(const r of rows){if(r?.conversation_id&&quotaUuid(r.conversation_id)!==request.conversation)return [];if(!quotaUuid(r?.id))continue;const t=timestamp(r);if(t){lastAt=Math.max(lastAt||0,t);if(user(r))userAt=Math.max(userAt||0,t);}}
    return [{bot:request.bot,conversation:request.conversation,persona:quotaUuid(data.userPersona?.id),at,lastAt,userAt,source:'native-history'}];
  }
  function personaObservation(request,data,scope){
    if(!personaHistory||request?.epoch!==personaEpoch||request.path!==location.pathname)return;
    const rows=personaObservationRows(request,data);if(!rows.length)return;
    void Promise.resolve(scope).then(key=>{if(key&&personaHistory&&request.epoch===personaEpoch&&request.path===location.pathname)window.dispatchEvent(new CustomEvent('ds-qol-native-persona-history-v1',{detail:JSON.stringify({key,rows})}));}).catch(()=>{});
  }
  // If metadata/quota did not already read this response, bound the extra
  // native response inspection. Never clone a stream or issue a history read.
  async function readOpenedResponse(response){
    const reader=response.clone().body?.getReader();if(!reader)return null;let size=0;const chunks=[];
    try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>524288){void reader.cancel();return null;}chunks.push(value);}const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.byteLength;}return JSON.parse(new TextDecoder().decode(bytes));}catch{return null;}finally{try{reader.releaseLock();}catch{}}
  }
  const originalFetch = window.fetch;
  if (typeof originalFetch === "function") {
    window.fetch = function (...args) {
      if ((!enabled && !quotaEnabled && !androidActivity && !openedTracking && !personaHistory && !rpLiveScope) || args[1]?.[Symbol.for("dsq.ownedHistoryRead")] === true) return originalFetch.apply(this, args);
      const input=args[0],init=args[1]||{},url=urlText(input),method=String(init.method||input?.method||'GET').toUpperCase(),body=init.body;
      const gen=isGenerationRequest(method,url,body),generationRequest=(enabled||rpLiveScope)&&approvedQuotaUrl(url)&&gen?requestDetails(body):null,opened=openedScope(method,url,body,gen);
      let quota=null;try{quota=quotaRequest(method,url,body,gen);}catch{}
      const accountRead=quotaAccountRequest(method,url), history=enabled&&approvedQuotaUrl(url)&&isMessagesRequest(method,url), quotaHistory=quotaEnabled&&approvedQuotaUrl(url)&&isMessagesRequest(method,url)&&/^\/(?:[a-z]{2}\/)?chat\//i.test(location.pathname),historyStartedAt=Date.now(),historyEpoch=quotaEpoch;
      const persona=personaObservationRequest(method,url);const stats=statsAction(method,url);let scope=Promise.resolve(null);
      if(generationRequest||quota||accountRead||quotaHistory||stats||persona||opened)try{scope=quotaScope(new Headers(init.headers??input?.headers).get('authorization'));}catch{}
      quotaBindRequest(quota,scope);
      const finishActivity=generationActivity(method,url,gen);
      let result;try{result=originalFetch.apply(this,args);}catch(error){finishActivity();throw error;}
      // Do not consume native response streams. For JSON, completion follows the
      // response clone's parse; for streams activity is bounded by the native observer/TTL.
      if(gen&&(androidActivity||desktopActivity))Promise.resolve(result).then(r=>{
        const type=String(r?.headers?.get?.('content-type')||'');
        if(/text\/event-stream|application\/(?:x-)?ndjson|application\/json-seq/i.test(type))return;
        if(!r?.clone||!quotaResponseBodyAllowed(type,r.headers?.get?.('content-length'))){finishActivity();return;}
        // Avoid a second body clone when existing quota/metadata observation handles it.
        if(!generationRequest&&!quota)finishActivity();
      },finishActivity).catch(finishActivity);
      if(stats)Promise.resolve(result).then(r=>statsActionDone(stats,r?.status,scope),()=>{}).catch(()=>{});
      if(!generationRequest&&!quota&&!accountRead&&!history&&!quotaHistory&&!opened&&!persona)return result;
      Promise.resolve(result).then(response=>{
        const exposed=accessibleFetchHeaders(response), get=n=>exposed.get(n), type=String(get('content-type')||'');
        const stream=/text\/event-stream|application\/(?:x-)?ndjson|application\/json-seq/i.test(type);
        if(!response?.clone||stream){if(stream&&rpLiveScope&&generationRequest)void readRpFinalStream(response,generationRequest,scope);if(!stream)finishActivity();quotaResponse(quota,response?.status,null,get,stream?'stream-not-observed':'response-unavailable');return;}
        const readMetadata=response.ok&&(enabled&&history||(enabled||rpLiveScope)&&generationRequest);
        const readQuota=quotaEnabled&&(quota||accountRead||quotaHistory)&&quotaResponseBodyAllowed(type,get('content-length'));
        if(!readMetadata&&!readQuota){if((opened||persona)&&response.ok&&quotaResponseBodyAllowed(type,get('content-length')))void readOpenedResponse(response).then(data=>{if(opened)openedResponse(opened,response.status,data,scope);if(persona)personaObservation(persona,data,scope);}).catch(()=>{});finishActivity();quotaResponse(quota,response.status,null,get,'body-not-observed');return;}
        const measureRead=measure, readAt=measureRead?performance.now():0;
        // Request context belongs to this promise, not a 60-second observer
        // deadline. A slow native response is still eligible on completion.
        let clone;
        try { clone=response.clone(); }
        catch { measured("generationObserverParseFailures");publishMeasurements();quotaResponse(quota,response.status,null,get,'response-unavailable');finishActivity();return; }
        if(measureRead&&measure){measured("generationObserverFetchClones");measured("generationObserverCloneSyncMs",performance.now()-readAt);}
        clone.json().then(data=>{
          if(measureRead&&measure)measured("generationObserverFetchReadWallMs",performance.now()-readAt);
          const processingAt=measure?performance.now():0;
          if(opened)try{openedResponse(opened,response.status,data,scope);}catch{}
          if(persona&&response.ok)try{personaObservation(persona,data,scope);}catch{}
          if(enabled&&readMetadata&&history)try{emitLoadedMessages(data);}catch{}
          if(quotaHistory&&response.status>=200&&response.status<300)try{quotaHistoryObserved(data,historyStartedAt,historyEpoch,scope,url);}catch{}
          if((enabled||rpLiveScope)&&readMetadata&&generationRequest)try{emitGenerationResponse(data,generationRequest,scope);}catch{}
          if(readQuota){if(accountRead&&response.status>=200&&response.status<300)void quotaAccountObserved(data,scope);quotaResponse(quota,response.status,data,get);}
          else quotaResponse(quota,response.status,null,get,'body-not-observed');
          if(measure){measured("generationObserverProcessingMs",performance.now()-processingAt);publishMeasurements();}
        },()=>{measured("generationObserverParseFailures");publishMeasurements();quotaResponse(quota,response.status,null,get,'unrecognized-response');}).finally(finishActivity);
      },()=>{finishActivity();quotaResponse(quota,0,null,null,'network-failure');}).catch(finishActivity);
      return result;
    };
  }
  const originalOpen = XMLHttpRequest.prototype.open;
  const originalSend = XMLHttpRequest.prototype.send;
  const originalSetHeader=XMLHttpRequest.prototype.setRequestHeader;
  XMLHttpRequest.prototype.setRequestHeader=function(name,value){
    if((enabled||quotaEnabled||personaHistory||openedTracking||rpLiveScope)&&String(name).toLowerCase()==='authorization'&&approvedQuotaUrl(this.__dsqMetadataUrl))this.__dsqQuotaScope=quotaScope(value);
    return originalSetHeader.call(this,name,value);
  };
  XMLHttpRequest.prototype.open = function (method,url,...rest) {
    this.__dsqQuotaScope=null;
    this.__dsqMetadataMethod=enabled||quotaEnabled||androidActivity||openedTracking||personaHistory||rpLiveScope?String(method||'GET').toUpperCase():'';
    this.__dsqMetadataUrl=enabled||quotaEnabled||androidActivity||openedTracking||personaHistory||rpLiveScope?urlText(url):'';
    return originalOpen.call(this,method,url,...rest);
  };
  XMLHttpRequest.prototype.send = function (body) {
    if(!enabled&&!quotaEnabled&&!androidActivity&&!openedTracking&&!personaHistory&&!rpLiveScope)return originalSend.call(this,body);
    const method=this.__dsqMetadataMethod||'GET',url=this.__dsqMetadataUrl||'',gen=isGenerationRequest(method,url,body),opened=openedScope(method,url,body,gen);
    const generationRequest=(enabled||rpLiveScope)&&approvedQuotaUrl(url)&&gen?requestDetails(body):null,history=enabled&&approvedQuotaUrl(url)&&isMessagesRequest(method,url),accountRead=quotaAccountRequest(method,url),quotaHistory=quotaEnabled&&approvedQuotaUrl(url)&&isMessagesRequest(method,url)&&/^\/(?:[a-z]{2}\/)?chat\//i.test(location.pathname),historyStartedAt=Date.now(),historyEpoch=quotaEpoch;
    let quota=null;try{quota=quotaRequest(method,url,body,gen);}catch{}
    const finishActivity=generationActivity(method,url,gen);
    if(gen&&(androidActivity||desktopActivity))this.addEventListener("loadend",finishActivity,{once:true});
    const persona=personaObservationRequest(method,url);const scope=this.__dsqQuotaScope||Promise.resolve(null);quotaBindRequest(quota,scope);const stats=statsAction(method,url);if(stats)this.addEventListener('loadend',()=>statsActionDone(stats,this.status,scope),{once:true});
    if(history||generationRequest||quota||accountRead||quotaHistory||opened||persona){
      this.addEventListener('loadend',()=>{
        const status=this.status,exposed=accessibleXhrHeaders(this),get=n=>exposed.get(n);
        const readMetadata=status>=200&&status<300&&(enabled&&history||(enabled||rpLiveScope)&&generationRequest);
        const readQuota=quotaEnabled&&(quota||accountRead||quotaHistory)&&quotaResponseBodyAllowed(String(get('content-type')||''),get('content-length'));
        let data=null;
        const measureRead=measure, readAt=measureRead?performance.now():0;
        if(readMetadata||readQuota||(opened||persona)&&status>=200&&status<300&&quotaResponseBodyAllowed(String(get('content-type')||''),get('content-length')))try{const raw=this.responseType==='json'?null:this.responseText;if(readMetadata||readQuota||raw===null||raw.length<=524288)data=this.responseType==='json'?this.response:JSON.parse(raw);}catch{}
        if(measureRead&&measure&&(readMetadata||readQuota)){measured("generationObserverXhrReads");measured("generationObserverXhrReadMs",performance.now()-readAt);if(!data)measured("generationObserverParseFailures");}
        const processingAt=measure?performance.now():0;
        if(data&&opened)openedResponse(opened,status,data,scope);
        if(data&&persona&&status>=200&&status<300)personaObservation(persona,data,scope);
        if(data&&readMetadata){if(history)emitLoadedMessages(data);if(generationRequest)emitGenerationResponse(data,generationRequest,scope);}
        if(data&&quotaHistory&&status>=200&&status<300)quotaHistoryObserved(data,historyStartedAt,historyEpoch,scope,url);
        if(data&&readQuota&&accountRead&&status>=200&&status<300)void quotaAccountObserved(data,scope);
        quotaResponse(quota,status,readQuota?data:null,get,data?'':'body-not-observed');
        if(measure&&(readMetadata||readQuota)){measured("generationObserverProcessingMs",performance.now()-processingAt);publishMeasurements();}
      },{once:true});
    }
    try{return originalSend.call(this,body);}catch(error){finishActivity();throw error;}
  };
})();
