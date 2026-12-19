// Avoid installing early API/network hooks on per-tab-disabled page loads.
if (!(() => { try {
    if (sessionStorage.getItem("ds-qol-tab-paused-v1") !== "1") return false;
    return !(/dsQol(?:BotStatusWorker|RecommendationWorker|LorebookBackupWorker|ListingRefillWorker|QuickDislikeWorker|QuickLessLikeWorker)=1/i.test(location.search) || /^(?:bot-status|lorebook-backup|recommendation|listing-refill|quick-dislike|less-like)$/.test(String(sessionStorage.getItem("dsQolBackgroundWorkerKind") || "")));
  } catch { return false; } })()) {
(() => {
  "use strict";

  const dislikeParams = new URLSearchParams(location.search || "");
  const dislikeRoute = /^\/chat\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/?$/i.exec(location.pathname);
  if (dislikeParams.get("dsQuickDislike") === "1" && dislikeRoute &&
      dislikeParams.get("dsQuickBotId")?.toLowerCase() === dislikeRoute[1].toLowerCase() &&
      !!dislikeParams.get("dsQuickJobId")) return;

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
  let quotaEnabled = false, openedTracking = false, performanceDiagnostics = false, personaHistory = false, desktopActivity = false;
  window.__DSQ_OPENED_EVIDENCE_BUFFER__ ||= [];
  window.addEventListener("ds-qol-opened-evidence-v1",event=>{if(window.DragonScriptQoL?.state?.openedClickTrackerInstalled)return;try{const row=JSON.parse(event.detail);const buffer=window.__DSQ_OPENED_EVIDENCE_BUFFER__;if(buffer.length<32)buffer.push(row);}catch{}});
  window.__DSQ_ORGANIZER_READ_BUFFER__ ||= [];
  window.addEventListener('ds-qol-organizer-read-evidence-v1',event=>{
    if(typeof window.__DSQ_ORGANIZER_READ_RECEIVE__==='function'){window.__DSQ_ORGANIZER_READ_RECEIVE__(event);return;}
    if(window.__DSQ_ORGANIZER_READ_BUFFER__.length<32)window.__DSQ_ORGANIZER_READ_BUFFER__.push(event.detail);
  });
  const lifecycle=globalThis.DSQAndroidLifecycle;
  window.addEventListener("ds-qol-android-generation-v1",e=>{try{const row=JSON.parse(e.detail); lifecycle?.activity("generation",row.id,row.phase);}catch{}});

  // Positive evidence only. An empty set is NOT proof of inactivity: streams,
  // early requests, other clients and unobserved bridges may remain unknown.
  const desktopGenerationRequests=new Set();let desktopGenerationOverflow=false;
  window.__DSQ_DESKTOP_GENERATION_OBSERVED__=()=>desktopGenerationOverflow||desktopGenerationRequests.size>0;
  window.addEventListener("ds-qol-desktop-generation-v1",e=>{
    let row;try{row=JSON.parse(e.detail);}catch{return;}
    if(!desktopActivity&&row?.phase!=="end")return;
    if(!row||!idPattern.test(row.id||""))return;
    const perf=window.DragonScriptQoL?.state?.runtimePerformance;
    if(row.phase==="start"&&!desktopGenerationRequests.has(row.id)){
      if(desktopGenerationRequests.size>=128)desktopGenerationOverflow=true;else desktopGenerationRequests.add(row.id);
      if(perf)perf.adaptiveGenerationObservedStarts=Number(perf.adaptiveGenerationObservedStarts||0)+1;
    }else if(row.phase==="end"&&desktopGenerationRequests.delete(row.id)){
      if(perf)perf.adaptiveGenerationObservedEnds=Number(perf.adaptiveGenerationObservedEnds||0)+1;
    }
    if(document.hidden)window.DragonScriptQoL?.syncAdaptiveTabLifecycle?.("generation-observed");
  });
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
    if(reply.cacheError)add('generationMetadataCacheWriteFailures');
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
    if (["native-request","native-response"].includes(value.settingsProvenance)) row.settingsProvenance=value.settingsProvenance;
    row.settings={};for(const [key,aliases] of Object.entries(mapping)){const v=aliases.map(k=>settings[k]).find(v=>typeof v==="number"&&Number.isFinite(v));if(v!==undefined)row.settings[key]=v;}
    return row;
  }
  // Failure-only, scoped outbox. Do not add storage writes to the healthy
  // generation path. A background failure does not imply local storage works.
  const recoveryChecked=new Map();
  const recoveryInFlight=new Set();
  const outboxKey=row=>`dsqModelRecovery:${row.accountScope}:${row.conversationId}`;
  const rowKey=row=>`${row.id}:${row.createdAt}`;
  const liveWriteKey=row=>[row.accountScope||"unscoped",row.conversationId,row.id,row.createdAt].join(":");
  const noticeCooldownMs=5*60*1000;
  let lastNotice=null;
  function countRecovery(key,n=1){storageMeasurements[key]=(storageMeasurements[key]||0)+n;}
  function recoveryStatus(text,kind="pending",scope=null){
    if(!enabled||window.__DSQ_TAB_GATE__?.paused)return;
    // Confirmed local recovery is routine, not a user-actionable failure.
    // Never let a later pending row overwrite an unresolved loss warning.
    if(lastNotice?.kind==='unconfirmed'&&kind!=='unconfirmed'){
      countRecovery('generationMetadataRecoveryNoticesSuppressed');return;
    }
    storageMeasurements.generationMetadataRecoveryStatus=text;
    const root=document.documentElement;if(!root)return;
    root.dataset.dsqModelRecoveryStatus=text;
    let notice=document.getElementById('dsq-model-recovery-notice');
    const now=Date.now();
    if(kind==='pending'){
      if(lastNotice?.kind==='pending'&&lastNotice.scope!==scope)scope=null;
      lastNotice={kind,scope,at:now};
      notice?.remove();
      countRecovery('generationMetadataRecoveryNoticesSuppressed');return;
    }
    // Dismiss applies to the current incident, not just the current DOM node.
    if(lastNotice?.kind===kind&&(notice||now-lastNotice.at<noticeCooldownMs)){
      countRecovery('generationMetadataRecoveryNoticesSuppressed');return;
    }
    lastNotice={kind,scope,at:now};
    if(!notice){notice=document.createElement('div');notice.id='dsq-model-recovery-notice';notice.dataset.dsOwned='1';notice.setAttribute('role','status');notice.style.cssText='position:fixed;right:12px;bottom:85px;max-width:min(330px,calc(100vw - 24px));z-index:2147483000;padding:9px;background:#25262b;color:white;border:1px solid #a88b43;border-radius:8px;font:12px/1.4 system-ui;';(document.body||root).append(notice);}
    notice.replaceChildren(document.createTextNode(text+' '));const dismiss=document.createElement('button');dismiss.type='button';dismiss.textContent='Dismiss';dismiss.onclick=()=>notice.remove();notice.append(dismiss);
  }
  function clearPendingNotice(row){
    if(lastNotice?.kind!=="pending"||lastNotice.scope!==outboxKey(row))return;
    // Another conversation's pending records may still exist. This only
    // resolves the notice for the exact drained outbox.
    document.getElementById('dsq-model-recovery-notice')?.remove();
    storageMeasurements.generationMetadataRecoveryStatus='QoL generation evidence recovered.';
    if(document.documentElement)document.documentElement.dataset.dsqModelRecoveryStatus='QoL generation evidence recovered.';
    lastNotice=null;
  }
  function recoveryStorage(method,arg){return new Promise((resolve,reject)=>{let done=false;const timer=setTimeout(()=>finish(Error('Local recovery storage timed out')),8000);function finish(err,value){if(done)return;done=true;clearTimeout(timer);err?reject(err):value===false||value?.ok===false?reject(Error("Recovery storage rejected operation")):resolve(value);}try{const ret=chrome.storage.local[method](arg,value=>finish(chrome.runtime.lastError?Error(chrome.runtime.lastError.message):null,value));ret?.then?.(v=>finish(null,v),e=>finish(e));}catch(e){finish(e);}});}
  const personaHistoryKey='dsqNativePersonaHistoryV1';
  let personaPending=new Map(),personaFlush=null,personaSaving=false,personaSaveEpoch=0;
  function countPersona(key,n=1){storageMeasurements[key]=(storageMeasurements[key]||0)+n;}
  function flushPersonaHistory(){
    personaFlush=null;if(personaSaving||!personaHistory||window.__DSQ_TAB_GATE__?.paused||!personaPending.size||lifecycle?.canStart()===false)return;
    if(!navigator.locks?.request){countPersona('nativePersonaHistoryStorageUnavailable');personaPending.clear();return;}
    const batch=personaPending,epoch=personaSaveEpoch;personaPending=new Map();personaSaving=true;
    void navigator.locks.request(personaHistoryKey,async()=>{
      if(!personaHistory||epoch!==personaSaveEpoch||window.__DSQ_TAB_GATE__?.paused||lifecycle?.canStart()===false)return;
      const data=await recoveryStorage('get',[personaHistoryKey]);if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Invalid Persona history storage');
      const raw=data[personaHistoryKey];if(raw!==undefined&&(raw?.version!==1||!raw.accounts||typeof raw.accounts!=='object'||Array.isArray(raw.accounts)))throw Error('Invalid Persona history storage');
      const saved=raw||{version:1,accounts:{}};let changed=false;let total=Object.values(saved.accounts).reduce((n,g)=>n+Object.keys(g.rows||{}).length,0);
      for(const [key,rows] of batch){
        if(!saved.accounts[key]&&Object.keys(saved.accounts).length>=8){countPersona('nativePersonaHistoryLimit',rows.size);continue;}
        const group=saved.accounts[key]||(saved.accounts[key]={rows:{},limited:false});if(!group.rows||typeof group.rows!=='object'||Array.isArray(group.rows))throw Error('Invalid account history');
        let size=Object.keys(group.rows).length;
        for(const r of rows.values()){
          const old=group.rows[r.conversation];if(old&&old.bot!==r.bot)continue;
          if(!old&&(size>=4000||total>=4000)){if(!group.limited){group.limited=true;changed=true;}countPersona('nativePersonaHistoryLimit');continue;}
          const next=mergePersonaRow(old,r);if(old&&old.persona===next.persona&&old.lastAt===next.lastAt&&old.userAt===next.userAt&&old.name===next.name&&old.title===next.title&&old.conflict===next.conflict&&old.source===next.source&&old.latestConfirmed?.id===next.latestConfirmed?.id&&Math.abs(next.at-old.at)<60000)continue;if(old&&JSON.stringify({...old,at:0})===JSON.stringify({...next,at:0}))continue;
          if(!old){size++;total++;}group.rows[r.conversation]=next;changed=true;
        }
      }
      if(changed&&personaHistory&&epoch===personaSaveEpoch&&!window.__DSQ_TAB_GATE__?.paused&&lifecycle?.canStart()!==false){await recoveryStorage('set',{[personaHistoryKey]:saved});countPersona('nativePersonaHistoryWrites');}
    }).catch(()=>countPersona('nativePersonaHistoryStorageUnavailable')).finally(()=>{personaSaving=false;if(personaPending.size&&personaHistory&&!personaFlush)personaFlush=setTimeout(flushPersonaHistory,500);});
  }
  function mergePersonaRow(old,r){
    if(!old)return {...r,observedPersonas:r.observedPersonas||(r.persona?[{id:r.persona,at:r.at}]:[]),latestConfirmed:Object.hasOwn(r,"latestConfirmed")?r.latestConfirmed:r.persona?{id:r.persona,at:r.at}:null,conflict:!!r.conflict};
    if(old.bot!==r.bot)return old;
    // Out-of-order responses cannot replace newer observed association. Preserve
    // a changed or unknown association as uncertainty rather than ordering by arrival.
    const newer=r.at>=old.at?r:old,prior=newer===r?old:r;
    const same=newer.persona===prior.persona;
    const seen=new Map();for(const row of [old,r])for(const v of [...(row.observedPersonas||[]),...(row.persona?[{id:row.persona,at:row.at}]:[]),...(row.latestConfirmed?[row.latestConfirmed]:[])])if(idPattern.test(v?.id||'')&&Number.isSafeInteger(v.at))seen.set(v.id,Math.max(seen.get(v.id)||0,v.at));
    const observedPersonas=[...seen].map(([id,at])=>({id,at})).sort((a,b)=>b.at-a.at||a.id.localeCompare(b.id)).slice(0,32);
    const best=observedPersonas[0],latestConfirmed=best&&observedPersonas[1]?.at!==best.at?best:null;
    return {...newer,observedPersonas,latestConfirmed,name:newer.name||prior.name||'',title:newer.title||prior.title||'',lastAt:Math.max(newer.lastAt||0,prior.lastAt||0)||null,userAt:same?Math.max(newer.userAt||0,prior.userAt||0)||null:newer.userAt,conflict:!!(old.conflict||r.conflict||!same)};
  }
  window.addEventListener('ds-qol-native-persona-history-v1',event=>{
    if(!personaHistory||window.__DSQ_TAB_GATE__?.paused||window.top!==window||lifecycle?.canStart()===false)return;
    try{
      const d=JSON.parse(event.detail);if(!/^[a-f0-9]{64}$/.test(d.key||'')||!Array.isArray(d.rows)||d.rows.length>100)return;
      if(!personaPending.has(d.key)&&personaPending.size>=8)return;
      const pending=personaPending.get(d.key)||new Map();personaPending.set(d.key,pending);
      const stamp=v=>Number.isSafeInteger(v)&&v>=946684800000&&v<=Date.now()+60000?v:null;
      for(const r of d.rows){if(!idPattern.test(r?.bot||'')||!idPattern.test(r.conversation||'')||!stamp(r.at)||!['native-list','native-history'].includes(r.source))continue;
        const id=r.conversation.toLowerCase();if(!pending.has(id)&&pending.size>=400)continue;
        const clean={bot:r.bot.toLowerCase(),conversation:id,persona:idPattern.test(r.persona||'')?r.persona.toLowerCase():null,at:r.at,lastAt:stamp(r.lastAt),userAt:stamp(r.userAt),source:r.source,name:typeof r.name==='string'?r.name.slice(0,200):'',title:typeof r.title==='string'?r.title.slice(0,200):''};
        if(clean.userAt&&(!clean.lastAt||clean.userAt>clean.lastAt))clean.userAt=null;
        pending.set(id,mergePersonaRow(pending.get(id),clean));
      }
      if(!personaFlush&&!personaSaving&&pending.size)personaFlush=setTimeout(flushPersonaHistory,500);
    }catch{}
  });
  function durableLedgerAck(reply,expected){
    if(reply?.ok!==true||reply.ledgerError===true||reply.ledgerSaved!==expected)return false;
    const ack=reply.ledgerAck;
    if(ack!==undefined)return ack?.schemaVersion===1&&ack.complete===true&&ack.committed===expected&&ack.requested===expected;
    // Older desktop versions used the post-transaction ledgerSaved count.
    // A new native host advertising this contract must implement the ack.
    const host=globalThis.DSQNativeCapabilities;
    return !(host?.schemaVersion===1&&host.operations?.durableModelEvidence===true);
  }
  async function withRecovery(row,fn){
    if(!row.accountScope||!navigator.locks?.request)throw Error('Scoped recovery storage unavailable');
    const key=outboxKey(row);return navigator.locks.request(key,async()=>{
      const data=await recoveryStorage('get',[key]);if(!data||typeof data!=='object'||Array.isArray(data)||data.ok===false)throw Error('Invalid recovery read');
      const saved=data[key];if(saved!==undefined&&(!saved||typeof saved!=='object'||Array.isArray(saved)))throw Error('Invalid recovery queue');
      const entries={...(saved||{})};
      return fn(entries,async()=>{
        await recoveryStorage('set',{[key]:entries});
        // Failure-only outbox: verify the exact scoped record before claiming
        // it is saved, or before declaring a recovery queue drained.
        const readback=await recoveryStorage('get',[key]);
        if(!readback||typeof readback!=='object'||JSON.stringify(readback[key])!==JSON.stringify(entries))throw Error('Recovery storage readback mismatch');
      });
    });
  }
  async function queueRecovery(row){
    await withRecovery(row,async(entries,save)=>{const k=rowKey(row);if(Object.hasOwn(entries,k)&&JSON.stringify(entries[k])!==JSON.stringify(row))throw Error('Conflicting pending model evidence');if(Object.hasOwn(entries,k))return;if(Object.keys(entries).length>=128)throw Error('Recovery queue full');entries[k]=row;await save();});
    const key=outboxKey(row);
    // Do not reset the replay cooldown on every new queued generation.
    if(!recoveryChecked.has(key)||recoveryChecked.get(key)===Infinity)recoveryChecked.set(key,Date.now()+60000);
    countRecovery('generationMetadataRecoveryQueued');
  }
  async function acknowledgeRecovery(row){await withRecovery(row,async(entries,save)=>{const k=rowKey(row);if(JSON.stringify(entries[k])!==JSON.stringify(row))return;delete entries[k];await save();countRecovery('generationMetadataRecoveryCommitted');if(!Object.keys(entries).length){recoveryChecked.set(outboxKey(row),Infinity);clearPendingNotice(row);}});}
  function recoverOnce(row){
    if(!row.accountScope||!navigator.locks?.request)return;
    const key=outboxKey(row),now=Date.now();
    if(recoveryInFlight.has(key)||recoveryInFlight.size>=8||now<(recoveryChecked.get(key)||0))return;
    if(!recoveryChecked.has(key)&&recoveryChecked.size>=64)recoveryChecked.delete(recoveryChecked.keys().next().value);
    recoveryChecked.set(key,now+60000);recoveryInFlight.add(key);
    void withRecovery(row,async(entries,save)=>{
      // Exact request-derived account/conversation only. Invalid records stay
      // untouched; no full storage scans and no unscoped replay.
      const rows=Object.entries(entries).filter(([k,v])=>v?.accountScope===row.accountScope&&v.conversationId===row.conversationId&&rowKey(v)===k&&nativeGenerationPatch(v)&&modelFields.some(f=>!!v[f])&&!liveWrites.has(liveWriteKey(v))&&rowKey(v)!==rowKey(row)).slice(0,32);
      if(!enabled||window.__DSQ_TAB_GATE__?.paused)return;
      if(!rows.length){if(!Object.keys(entries).length){recoveryChecked.set(key,Infinity);clearPendingNotice(row);}return;}
      const result=await new Promise(resolve=>{let settled=false;const timer=setTimeout(()=>finish(null),15000);function finish(v){if(settled)return;settled=true;clearTimeout(timer);resolve(v);}try{chrome.runtime.sendMessage({type:'DSQ_MESSAGE_METADATA_PATCH',rows:rows.map(([,v])=>v)},v=>finish(chrome.runtime.lastError?null:v));}catch{finish(null);}});
      if(durableLedgerAck(result,rows.length)){for(const [k] of rows)delete entries[k];await save();countRecovery('generationMetadataRecoveryCommitted',rows.length);if(!Object.keys(entries).length){recoveryChecked.set(key,Infinity);clearPendingNotice(row);}}
      else {classifySaveFailure(result,rows.length,true);recoveryStatus('QoL generation evidence is saved locally and awaiting durable recovery.','pending',key);}
    }).catch(()=>{storageMeasurements.generationMetadataRecoveryReadFailures=(storageMeasurements.generationMetadataRecoveryReadFailures||0)+1;}).finally(()=>recoveryInFlight.delete(key));
  }
  function classifySaveFailure(reply,expected,requiresLedger){
    if(!reply){countRecovery('generationMetadataTransportFailures');return;}
    if(reply.ok!==true){countRecovery('generationMetadataRejectedReplies');return;}
    if(!requiresLedger){countRecovery('generationMetadataRetentionUnconfirmed');return;}
    if(reply.ledgerError===true){countRecovery('generationMetadataLedgerAckRejected');return;}
    if(reply.retained===expected&&reply.ledgerSaved!==expected)countRecovery('generationMetadataCacheOnlyReplies');
    if(reply.ledgerAck===undefined)countRecovery('generationMetadataLedgerAckMissing');
    else countRecovery('generationMetadataLedgerAckRejected');
  }
  let overflowRecoveryWrites=0;
  function persistNativeGeneration(value) {
    if (!enabled || window.__DSQ_TAB_GATE__?.paused) return;
    const row=nativeGenerationPatch(value);if(!row)return;
    recoverOnce(row);
    const key=liveWriteKey(row);if(liveWrites.has(key))return;
    storageMeasurements.generationMetadataLiveCaptured=(storageMeasurements.generationMetadataLiveCaptured||0)+1;
    if(!row.accountScope)storageMeasurements.generationMetadataLiveUnscoped=(storageMeasurements.generationMetadataLiveUnscoped||0)+1;
    if(liveWrites.size>=64){
      const dropped=()=>{storageMeasurements.generationMetadataPendingDropped=(storageMeasurements.generationMetadataPendingDropped||0)+1;};
      if(row.accountScope&&modelFields.some(k=>!!row[k])&&overflowRecoveryWrites<8){
        overflowRecoveryWrites++;
        void queueRecovery(row).then(()=>recoveryStatus('QoL generation evidence is saved locally and awaiting durable recovery.','pending',outboxKey(row))).catch(()=>{dropped();recoveryStatus('QoL generation statistics could not be confirmed in local recovery storage. This warning does not indicate lost chat messages. Keep this tab open.','unconfirmed');}).finally(()=>overflowRecoveryWrites--);
      }else{dropped();recoveryStatus('QoL generation statistics could not be confirmed in local recovery storage. This warning does not indicate lost chat messages. Keep this tab open.','unconfirmed');}return;
    }
    const requiresLedger=!!row.accountScope&&modelFields.some(k=>!!row[k]);
    const job={attempts:0,queued:false};liveWrites.set(key,job);
    function attempt(){
      if(liveWrites.get(key)!==job||!enabled||window.__DSQ_TAB_GATE__?.paused){liveWrites.delete(key);return;}
      job.attempts++;
      if(job.attempts>1)storageMeasurements.generationMetadataRetries=(storageMeasurements.generationMetadataRetries||0)+1;
      const sentAt=performance.now();
      let settled=false;const timer=setTimeout(()=>finish(null),15000);
      async function finish(reply){if(settled)return;settled=true;clearTimeout(timer);window.__DSQ_REPORT_MODEL_STORAGE__(reply,"live",1,performance.now()-sentAt);
        if(reply?.ok&&(requiresLedger?durableLedgerAck(reply,1):reply.retained===1)){liveWrites.delete(key);if(job.queued)void acknowledgeRecovery(row).catch(()=>{});const root=document.documentElement;if(root){root.dataset.dsqNativeModelSaved=String(Number(root.dataset.dsqNativeModelSaved||0)+1);root.dataset.dsqNativeModelCacheSize=String(reply.modelBearing||0);}return;}
        classifySaveFailure(reply,1,requiresLedger);
        if(!job.queued&&requiresLedger){try{await queueRecovery(row);job.queued=true;}catch{countRecovery('generationMetadataRecoveryQueueFailures');}}
        // Save to the outbox immediately, but do not interrupt the user for a
        // transient acknowledgement failure while bounded retries remain.
        if(job.attempts<3){setTimeout(attempt,job.attempts*1500);return;}
        countRecovery('generationMetadataTerminalFailures');liveWrites.delete(key);
        const root=document.documentElement;if(root)root.dataset.dsqNativeModelSaveFailures=String(Number(root.dataset.dsqNativeModelSaveFailures||0)+1);
        if(job.queued)recoveryStatus('QoL generation evidence is saved locally and awaiting durable recovery.','pending',outboxKey(row));
        else recoveryStatus('QoL generation statistics could not be confirmed in local recovery storage. This warning does not indicate lost chat messages. Keep this tab open.','unconfirmed');}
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
      enabled, quotaEnabled, openedTracking, performanceDiagnostics, personaHistory, androidActivity: lifecycle?.managed === true, desktopActivity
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
      if ((next || quota || openedTracking || personaHistory || desktopActivity || lifecycle?.managed) && !injected) injectBridge();
      return;
    }
    enabled = next; quotaEnabled = quota;
    if (enabled || quotaEnabled || openedTracking || personaHistory || desktopActivity || lifecycle?.managed) injectBridge();
    else if (injected) sendState();
  }

  function applySettings(settings) {
    // Capture generation responses whenever QoL requests metadata or context
    // diagnostics, regardless of which extension draws the visual statistics.
    const nextPersona=!!settings?.enabled&&(settings?.rememberLastPersonaPerBot===true||settings?.enablePersonaChatHistory===true);const changedPersona=nextPersona!==personaHistory;if(changedPersona)personaSaveEpoch++;personaHistory=nextPersona;if(!personaHistory){clearTimeout(personaFlush);personaFlush=null;personaPending.clear();}
    const nextOpened=!!settings?.enabled&&settings?.trackOpenedChats===true;
    const changedOpened=nextOpened!==openedTracking;openedTracking=nextOpened;
    const nextDesktop=!!settings?.enabled&&((settings?.adaptiveTabLifecycle===true&&settings?.pauseQolInHiddenTabs===true)||settings?.autoAfkEnabled===true||settings?.lowMemoryProtectionEnabled===true||settings?.duplicateTabGuardEnabled===true)&&!lifecycle?.managed&&!/Android|iPhone|iPad|iPod/i.test(navigator.userAgent||"");
    const changedDesktop=nextDesktop!==desktopActivity;desktopActivity=nextDesktop;
    const nextDiagnostics=settings?.performanceDiagnostics===true, changedDiagnostics=nextDiagnostics!==performanceDiagnostics;performanceDiagnostics=nextDiagnostics;
    setEnabled(!!settings?.enabled && metadataRequested(settings), !!settings?.enabled && settings?.dailyMessageLimitTrackerEnabled === true);
    if((changedOpened||changedDiagnostics||changedPersona||changedDesktop)&&injected)sendState();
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
      settings?.contextWarningShowMeter ||
      settings?.nativeMemoryQualityProbe
    );
  }

  window.__DSQ_SET_GENERATION_METADATA_ENABLED__ = setEnabled;

  const GRANULAR_SETTING_PREFIX = "dsSettingV1:";
  const watchedSettingNames = ["enabled", "saiToolkitCompatibility", "showGenerationMetadata", "showMessageTimestamps", "showGenerationModel", "showGenerationElapsed", "showGenerationSettings", "enableContextWindowWarning", "contextWarningShowMeter", "nativeMemoryQualityProbe", "dailyMessageLimitTrackerEnabled", "trackOpenedChats", "performanceDiagnostics", "rememberLastPersonaPerBot", "enablePersonaChatHistory", "adaptiveTabLifecycle", "pauseQolInHiddenTabs", "autoAfkEnabled", "lowMemoryProtectionEnabled", "duplicateTabGuardEnabled"];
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
    if(lifecycle.canStart()&&(!previous||!previous.foreground||!previous.appVisible||previous.handoff||reason==='account-change')){refreshWatched();if(personaPending.size&&!personaFlush&&!personaSaving)personaFlush=setTimeout(flushPersonaHistory,500);}
  });
  refreshWatched();
  compat?.watchLocal?.((changes, areaName) => {
    if (areaName !== "local" || lifecycle?.canStart()===false || !applyWatchedChanges(changes)) return;
    applySettings(watchedSettings);
  });
})();

}
