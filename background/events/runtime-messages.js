"use strict";
// Report-link collector: separate from Archive uploads and native reporting.
// Serializing mutations in this background context prevents concurrent cards,
// tabs and the popup from overwriting one another's saved lists.
const DSQ_RATING_HISTORY_KEY = "dsqPublicBotRatingHistoryV1";
let dsqRatingWrites = Promise.resolve();
function dsqRatingStorageUpdate(message, sender) {
  // Only the extension's content scripts on the native site may provide public
  // observations. The dashboard can explicitly clear its browser-local history.
  let site = false, dashboard = false;
  try { const url = new URL(sender?.url || sender?.tab?.url || ""); site = url.protocol === "https:" && url.hostname === "spicychat.ai"; } catch {}
  try { dashboard = sender?.url === chrome.runtime.getURL("your-stats.html"); } catch {}
  if (!(message.clear === true ? dashboard : site)) return Promise.resolve({ ok: false });
  const job = dsqRatingWrites.catch(() => {}).then(async () => {
    if (message.clear === true) { await dsReportStorageCall("remove", DSQ_RATING_HISTORY_KEY); return { ok: true }; }
    const rows = Array.isArray(message.rows) ? message.rows.slice(0, 200) : [];
    const stored = await dsReportStorageCall("get", ["settings", DSQ_RATING_HISTORY_KEY]);
    if (stored.settings?.enabled === false || stored.settings?.showBotRatingScores !== true) return { ok: false };
    const history = new Map(Object.entries(stored[DSQ_RATING_HISTORY_KEY] || {}).filter(([id, samples]) => DS_REPORT_UUID.test(id) && Array.isArray(samples)));
    const now = Date.now(), day = Math.floor(now / 86400000);
    let changed = false;
    for (const row of rows) {
      const id = String(row?.id || "").toLowerCase(), score = row?.score;
      if (!DS_REPORT_UUID.test(id) || typeof score !== "number" || !Number.isFinite(score)) continue;
      const samples = (history.get(id) || []).filter(v => Number.isFinite(v?.at) && Number.isFinite(v?.score)).slice(-8);
      const last = samples[samples.length - 1];
      if (last?.score === score && Math.floor(last.at / 86400000) === day) continue;
      samples.push({ at: now, score });
      history.delete(id); history.set(id, samples.slice(-8)); changed = true;
    }
    if (changed) {
      while (history.size > 2000) history.delete(history.keys().next().value);
      await dsReportStorageCall("set", { [DSQ_RATING_HISTORY_KEY]: Object.fromEntries(history) });
    }
    return { ok: true };
  });
  dsqRatingWrites = job;
  return job;
}
const DS_REPORT_LINKS_KEY = "dsReportBotLinksV1";
const DS_REPORT_UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
let dsReportLinksWrites = Promise.resolve();
function dsReportCanonicalLink(value) {
  const id = String(value || "").trim().toLowerCase();
  return DS_REPORT_UUID.test(id) ? `https://spicychat.ai/chatbot/${id}` : "";
}
function dsReportStorageCall(method, value) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let timeout = 0;
    const finish = (result, error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      if (error) reject(error instanceof Error ? error : new Error(String(error)));
      else if(result===false||result?.ok===false)reject(new Error("Collector storage rejected operation"));
      else resolve(result || {});
    };
    timeout = setTimeout(() => finish(null, new Error("Collector storage timed out")), 10000);
    try {
      const api = chrome.storage?.local?.[method];
      if (typeof api !== "function") throw new Error("Storage API unavailable");
      const callback = result => finish(result, chrome.runtime?.lastError?.message || "");
      let pending;
      try { pending = api.call(chrome.storage.local, value, callback); }
      catch (error) {
        // Promise-only APIs such as partial iOS WebExtensions may reject
        // callback arguments; retry once with a Promise, never poll.
        pending = api.call(chrome.storage.local, value);
      }
      if (pending && typeof pending.then === "function") pending.then(result => finish(result), error => finish(null, error));
    } catch (error) { finish(null, error); }
  });
}
function normalizeReportLinks(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw Error("Invalid collector storage; saved list unchanged");
  const links = new Set();
  for (const item of value) {
    let url;
    try { url = new URL(String(item).trim()); } catch { throw Error("Unrecognized saved report link; list unchanged"); }
    const match = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:chatbot|chat)\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/?$/i.exec(url.pathname);
    if (url.protocol !== "https:" || !/^(?:www\.)?spicychat\.ai$/i.test(url.hostname) || url.port || url.username || url.password || !match) throw Error("Unrecognized saved report link; list unchanged");
    links.add("https://spicychat.ai/chatbot/" + match[1].toLowerCase());
  }
  return [...links];
}
async function dsReportLinksRead() {
  const result = await dsReportStorageCall("get", DS_REPORT_LINKS_KEY);
  return normalizeReportLinks(result?.[DS_REPORT_LINKS_KEY]);
}
function dsReportLinkMessage(message, sender, sendResponse) {
  const type = String(message?.type || "");
  const operation = async () => {
    if (type === "DS_REPORT_LINK_ADD") {
      // No remote websites can write this list directly, and non-SpicyChat
      // extension pages cannot masquerade as a bot card.
      const url = String(sender?.url || sender?.tab?.url || "");
      if (!/^https:\/\/(?:www\.)?spicychat\.ai\//i.test(url)) return { ok: false, error: "Not a SpicyChat page" };
      const link = dsReportCanonicalLink(message.id);
      if (!link) return { ok: false, error: "Invalid bot ID" };
      const links = await dsReportLinksRead();
      if (links.includes(link)) return { ok: true, added: false, count: links.length, link, links };
      if (links.length >= 20000) return { ok: false, error: "Collector full; copy and clear your saved links first" };
      links.push(link);
      await dsReportStorageCall("set", { [DS_REPORT_LINKS_KEY]: links });
      const verified = await dsReportLinksRead();
      const confirmed = new Set(verified);
      if (!links.every(value => confirmed.has(value))) throw Error("Collector save could not be verified");
      return { ok: true, added: true, count: verified.length, link, links: verified };
    }
    if (type === "DS_REPORT_LINK_CLEAR") {
      // Clearing is an explicit popup action, never a content-page action.
      const senderUrl = String(sender?.url || "");
      const popupUrl = String(chrome.runtime?.getURL?.("popup.html") || "");
      if (!popupUrl || ![popupUrl, chrome.runtime.getURL("options.html")].includes(senderUrl.split(/[?#]/)[0]) || sender.id !== chrome.runtime.id) return { ok: false, error: "Open QoL Settings or the popup to clear links" };
      await dsReportStorageCall("set", { [DS_REPORT_LINKS_KEY]: [] });
      if ((await dsReportLinksRead()).length) throw Error("Collector clear could not be verified");
      return { ok: true, count: 0 };
    }
    const links = await dsReportLinksRead();
    return { ok: true, count: links.length, links };
  };
  // Reads wait for queued writes; writes are independently serialized.
  const pending = dsReportLinksWrites.then(operation);
  if (type !== "DS_REPORT_LINK_GET") dsReportLinksWrites = pending.then(() => {}, () => {});
  pending.then(sendResponse, error => sendResponse({ ok: false, error: String(error?.message || error) }));
  return true;
}

// Feature/event-owned registration; invoked in original order by background-events.js.
// Public data only: fixed endpoint, no editor content, credentials or redirects.
let dsqOptimizationGuidePending = null;
async function dsqFetchOptimizationGuide() {
  const controller = new AbortController();
  const timeout = setTimeout(()=>controller.abort(),12000);
  const max=1024*1024;
  try {
    const res=await fetch("https://spicychatarchive.drache.uk/data/character-optimization-guide.json",{method:"GET",credentials:"omit",redirect:"error",referrerPolicy:"no-referrer",cache:"no-cache",headers:{Accept:"application/json"},signal:controller.signal});
    if(!res.ok)throw Error(`Archive HTTP ${res.status}`);
    if(Number(res.headers.get("content-length"))>max)throw Error("Guide exceeds 1 MiB");
    if(!res.body?.getReader)throw Error("Bounded response streaming unavailable");
    const reader=res.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});let bytes=0,raw="";
    try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>max){await reader.cancel();throw Error("Guide exceeds 1 MiB");}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();}
    finally{reader.releaseLock();}
    return {ok:true,raw};
  }finally{clearTimeout(timeout);}
}
function dsqOptimizationGuideMessage(message,sender,respond){
  let allowed=false;
  try{const u=new URL(sender?.url||sender?.tab?.url||"");allowed=u.protocol==="https:"&&/^(?:www\.)?spicychat\.ai$/i.test(u.hostname)&&/^\/(?:[a-z]{2}\/)?(?:chatbot\/(?:create|edit|[^/]+\/edit)|personas?\/(?:create|edit)|lorebooks?\/(?:create|edit|[^/]+\/edit))(?:\/|$)/i.test(u.pathname);}catch{}
  if(!allowed||!dsqBackgroundHasFeature("character-token-optimizer")||Object.keys(message||{}).some(k=>k!=="type")){respond({ok:false,error:"Guide request is not from a supported editor"});return false;}
  if(!dsqOptimizationGuidePending)dsqOptimizationGuidePending=dsqFetchOptimizationGuide().finally(()=>{dsqOptimizationGuidePending=null;});
  dsqOptimizationGuidePending.then(respond,e=>respond({ok:false,error:String(e?.message||e).slice(0,160)}));return true;
}
// The message display cache is shared by all tabs. Only the background may
// commit patches. New history reads cannot erase model-bearing generations.
const DSQ_MESSAGE_META_KEY = "messageGenerationMetadata";
let dsqMessageMetaWrites = Promise.resolve();
function dsqMergeMessageMetadata(cache, input) {
  const records = {...(cache && typeof cache === "object" && !Array.isArray(cache) ? cache : {})};
  const models = ["requestedModel", "actualModel", "responseEngine", "serverModel"];
  const numeric = ["elapsedMs", "estimatedTokens", "promptTokens", "contextLimit"];
  const settingsKeys = ["maxTokens", "temperature", "topP", "topK", "repetitionPenalty", "presencePenalty", "frequencyPenalty"];
  const time = v => { const n=typeof v === "number" ? v : Date.parse(v); return Number.isFinite(n) && n>0 ? n : null; };
  const hasEvidence = v => v?.modelResponseObserved === true || models.some(k=>typeof v?.[k]==="string" && v[k]) || v?.settings && settingsKeys.some(k=>typeof v.settings[k]==="number" && Number.isFinite(v.settings[k])) || ["elapsedMs","promptTokens","contextLimit"].some(k=>typeof v?.[k]==="number" && v[k]>0);
  let accepted = 0;
  for (const raw of input) {
    if (!raw || !DS_REPORT_UUID.test(String(raw.id||"")) || !DS_REPORT_UUID.test(String(raw.conversationId||"")) || !time(raw.createdAt) || !["bot","user"].includes(raw.role)) continue;
    const id = raw.id.toLowerCase(), conversationId = raw.conversationId.toLowerCase(), createdAt = time(raw.createdAt);
    const old = records[id];
    if (old?.conversationId && String(old.conversationId).toLowerCase()!==conversationId) continue;
    const oldAt = time(old?.createdAt);
    if (oldAt && oldAt>createdAt) continue;
    const same = oldAt===createdAt && old?.role===raw.role;
    const prior = same ? old : {};
    const incomingScope=/^[a-f0-9]{64}$/.test(raw.accountScope||"")?raw.accountScope:null;
    if(prior.accountScope&&incomingScope&&prior.accountScope!==incomingScope)continue;
    const next = {id, conversationId, createdAt: same ? prior.createdAt : raw.createdAt, role:raw.role, updatedAt:Date.now(), modelResponseObserved:prior.modelResponseObserved===true || raw.modelResponseObserved===true};
    if(prior.accountScope||incomingScope)next.accountScope=prior.accountScope||incomingScope;
    for(const k of models){const v=typeof raw[k]==="string" && /^[a-z0-9][a-z0-9 ._:/+()\-]{0,159}$/i.test(raw[k]) ? raw[k] : ""; next[k]=prior[k] || v; if(same&&v&&prior[k]&&v!==prior[k])next.conflictingModel=true;}
    if(prior.conflictingModel===true||raw.conflictingModel===true)next.conflictingModel=true;
    for(const k of numeric){const v=raw[k];if(typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=100000000)next[k]=v;else if(typeof prior[k]==="number")next[k]=prior[k];}
    const settings={};for(const k of settingsKeys){const v=raw.settings?.[k], p=prior.settings?.[k];if(typeof v==="number"&&Number.isFinite(v)&&Math.abs(v)<=1000000)settings[k]=v;else if(typeof p==="number"&&Number.isFinite(p))settings[k]=p;}
    if(Object.keys(settings).length){next.settings=settings;const source=raw.settingsProvenance||prior.settingsProvenance;if(["native-request","native-response"].includes(source))next.settingsProvenance=source;}
    const prev=raw.previousId||prior.previousId;if(DS_REPORT_UUID.test(String(prev||"")))next.previousId=prev.toLowerCase();
    if(["normal","regeneration","continuation"].includes(raw.generationKind)&&raw.modelResponseObserved===true)next.generationKind=raw.generationKind;else if(prior.generationKind)next.generationKind=prior.generationKind;
    next.continued=raw.continued===true||prior.continued===true;next.isAlternative=raw.isAlternative===true||prior.isAlternative===true;
    const unchanged=old&&Object.keys(next).every(k=>k==="updatedAt"||JSON.stringify(next[k])===JSON.stringify(old[k]))&&Object.keys(old).every(k=>k==="updatedAt"||Object.hasOwn(next,k));
    if(!unchanged){records[id]=next;accepted++;}
  }
  // Count the two retention classes once. Sorting the entire cache for each
  // changed row below the retention caps creates needless foreground pressure.
  let usefulCount=0, ordinaryCount=0, modelBearingCount=0;
  for(const row of Object.values(records)) {
    if(row?.role==="bot"&&hasEvidence(row)){usefulCount++;if(models.some(k=>!!row[k]))modelBearingCount++;}
    else ordinaryCount++;
  }
  if(usefulCount<=12000&&ordinaryCount<=3000)return {records,accepted,modelBearing:modelBearingCount,evicted:0};
  // A routine history visit must not evict useful model evidence. Keep a bounded
  // separate allowance for timestamp-only display records, not a lifetime ledger.
  const entries=Object.entries(records).sort((a,b)=>Number(b[1]?.updatedAt||0)-Number(a[1]?.updatedAt||0));
  const useful=entries.filter(([,v])=>v?.role==="bot"&&hasEvidence(v)).sort((a,b)=>Number(models.some(k=>!!b[1]?.[k]))-Number(models.some(k=>!!a[1]?.[k])));
  const ordinary=entries.filter(([,v])=>!(v?.role==="bot"&&hasEvidence(v)));
  return {records:Object.fromEntries([...useful.slice(0,12000),...ordinary.slice(0,3000)]),accepted,modelBearing:useful.slice(0,12000).filter(([,v])=>models.some(k=>!!v[k])).length,evicted:Math.max(0,useful.length-12000)+Math.max(0,ordinary.length-3000)};
}
function dsqToolkitVisibleEvidence(message,sender,respond){
  (async()=>{
    const url=new URL(sender.url||sender.tab?.url||'');const parts=url.pathname.replace(/^\/[a-z]{2}\//i,'/').split('/').filter(Boolean);
    if(sender.id!==chrome.runtime.id||sender.frameId!==0||url.protocol!=='https:'||!['spicychat.ai','www.spicychat.ai'].includes(url.hostname)||parts.length!==3||parts[0]!=='chat'||!DS_REPORT_UUID.test(parts[1])||!DS_REPORT_UUID.test(parts[2])||/dsQol|ds-research-export|dsQuick/i.test(url.search)||!dsqBackgroundHasFeature('generation-metadata'))throw Error('Invalid Toolkit hint source');
    const rows=message.rows;if(!Array.isArray(rows)||!rows.length||rows.length>64)throw Error('Invalid Toolkit hint batch');
    const scope=rows[0]?.accountScope;if(!/^[a-f0-9]{64}$/.test(scope||''))throw Error('Invalid account scope');
    const label=v=>typeof v==='string'&&v.split(/\s*→\s*/).length<=2&&v.split(/\s*→\s*/).every(x=>/^[a-z0-9][a-z0-9 ._:/+()\-]{0,159}$/i.test(x)&&!/^unknown(?: model)?$|^n\/a$|^null$|^undefined$/i.test(x));
    if(rows.some(v=>!DS_REPORT_UUID.test(v?.id||'')||v.conversationId!==parts[2].toLowerCase()||v.accountScope!==scope||v.role!=='bot'||!Number.isSafeInteger(v.createdAt)||v.createdAt<946684800000||v.createdAt>Date.now()+60000||!label(v.toolkitModel)))throw Error('Invalid Toolkit message version');
    const settings=await dsReportStorageCall('get',['settings','dsSettingV1:enabled','dsSettingV1:showGenerationMetadata','dsSettingV1:showGenerationModel','dsSettingV1:saiToolkitCompatibility']);
    if((settings['dsSettingV1:enabled']??settings.settings?.enabled)===false||(settings['dsSettingV1:saiToolkitCompatibility']??settings.settings?.saiToolkitCompatibility)===false||!['showGenerationMetadata','showGenerationModel'].some(k=>(settings['dsSettingV1:'+k]??settings.settings?.[k])===true))throw Error('Model compatibility display disabled');
    // Copy only the Toolkit hint, never a claimed actual model or settings.
    const result=await DSQYourStatsStorage.writeModelEvidence(scope,rows.map(v=>({id:v.id.toLowerCase(),conversationId:v.conversationId,createdAt:v.createdAt,toolkitModel:v.toolkitModel,modelResponseObserved:false,evidenceOrigin:"toolkit-hint"})));
    return {ok:true,retained:result.retained};
  })().then(respond,()=>respond({ok:false}));return true;
}
function dsqMessageMetadataPatch(message,sender,respond){
  if(message?.toolkitVisible===true)return dsqToolkitVisibleEvidence(message,sender,respond);
  let permitted=false;try{const u=new URL(sender.url||sender.tab?.url||"");permitted=sender.id===chrome.runtime.id&&sender.frameId===0&&u.protocol==="https:"&&["spicychat.ai","www.spicychat.ai"].includes(u.hostname)&&!/(?:dsQol|ds-research-export|dsQuick)/i.test(u.search);}catch{}
  if(!permitted||!Array.isArray(message.rows)||!message.rows.length||message.rows.length>200){respond({ok:false,error:"Invalid metadata patch"});return false;}
  const queuedAt=performance.now();
  let started=0;
  const phases={submitted:message.rows.length,queueWaitMs:0,cacheReadMs:0,ledgerMs:0,mergeMs:0,cacheWriteMs:0,cacheWrites:0,ledgerCandidates:0,ledgerAdded:0,ledgerUpdated:0};
  const job=dsqMessageMetaWrites.catch(()=>{}).then(async()=>{
    started=performance.now(); phases.queueWaitMs=Math.round(started-queuedAt);
    const keys=["dailyMessageLimitTrackerEnabled","showGenerationMetadata","showMessageTimestamps","showGenerationModel","showGenerationElapsed","showGenerationSettings","enableContextWindowWarning","contextWarningShowMeter","nativeMemoryQualityProbe","showChatExportButton","showChatCopyButton","showBulkChatResearchExport"];
    let phaseAt=performance.now();
    const state=await dsReportStorageCall("get",["settings","dsSettingV1:enabled",...keys.map(k=>"dsSettingV1:"+k)]);
    phases.cacheReadMs=Math.round(performance.now()-phaseAt);
    if((state["dsSettingV1:enabled"]??state.settings?.enabled)===false)return {ok:false,...phases,code:"metadata-disabled",error:"QoL is disabled",writeDurationMs:Math.round(performance.now()-started)};
    if(!keys.some((k,i)=>(state["dsSettingV1:"+k]??state.settings?.[k]??(i===0))===true))return {ok:false,...phases,code:"metadata-disabled",error:"Metadata capture is disabled",writeDurationMs:Math.round(performance.now()-started)};
    // Retain scoped native model versions before the bounded display cache.
    // Only approved native response rows are eligible here.
    const groups=new Map();for(const v of message.rows){if(v?.role!=='bot'||v.modelResponseObserved!==true||!(/^[a-f0-9]{64}$/).test(v.accountScope||'')||!DSQYourStatsStorage.modelFieldsPresent(v))continue;const a=groups.get(v.accountScope)||[];a.push(v);groups.set(v.accountScope,a);}
    phaseAt=performance.now();
    let ledgerSaved=0,ledgerError=false,cacheError=false;for(const [scope,rows] of groups){phases.ledgerCandidates+=rows.length;try{const saved=await DSQYourStatsStorage.writeModelEvidence(scope,rows.map(v=>({...v,observations:undefined,evidenceOrigin:"local-native"})));ledgerSaved+=saved.retained;phases.ledgerAdded+=saved.added;phases.ledgerUpdated+=saved.updated;}catch{ledgerError=true;}}
    phases.ledgerMs=Math.round(performance.now()-phaseAt);
    phaseAt=performance.now();
    let cacheState;
    try{cacheState=await dsReportStorageCall("get",[DSQ_MESSAGE_META_KEY]);}
    catch{cacheError=true;}
    const result=dsqMergeMessageMetadata(cacheState?.[DSQ_MESSAGE_META_KEY],message.rows);
    phases.mergeMs=Math.round(performance.now()-phaseAt);
    if(!cacheError&&(result.accepted||result.evicted)){
      phaseAt=performance.now();
      try{await dsReportStorageCall("set",{[DSQ_MESSAGE_META_KEY]:result.records});phases.cacheWrites=1;}
      catch{cacheError=true;}
      phases.cacheWriteMs=Math.round(performance.now()-phaseAt);
    }
    const retained=message.rows.filter(v=>{const r=result.records[String(v?.id||'').toLowerCase()];const time=x=>typeof x==='number'?x:Date.parse(x);return r&&r.conversationId===String(v.conversationId||'').toLowerCase()&&time(r.createdAt)===time(v.createdAt)&&r.role===v.role&&(!v.accountScope||r.accountScope===v.accountScope)&&(!v.modelResponseObserved||r.modelResponseObserved)&&['requestedModel','actualModel','responseEngine','serverModel'].every(k=>!v[k]||r[k]===v[k]);}).length;
    return {ok:true,...phases,accepted:result.accepted,retained:cacheError?0:retained,cacheError,ledgerSaved,ledgerError,ledgerAck:{schemaVersion:1,committed:ledgerSaved,requested:phases.ledgerCandidates,complete:!ledgerError&&ledgerSaved===phases.ledgerCandidates},modelBearing:result.modelBearing,evicted:result.evicted,writeDurationMs:Math.max(0,Math.round(performance.now()-started))};
  });
  dsqMessageMetaWrites=job;job.then(respond,()=>respond({ok:false,error:"Metadata storage failed",...phases,writeDurationMs:Math.max(0,Math.round(performance.now()-started))}));return true;
}

// Account-scoped Favorites scan staging. The existing favoriteBots store
// remains the canonical projection for settings, backup and sync consumers.
let dsqFavoriteJournalDbPromise;
function dsqFavoriteJournalDb(){
  if(!dsqFavoriteJournalDbPromise)dsqFavoriteJournalDbPromise=new Promise((resolve,reject)=>{
    const r=indexedDB.open('dragon-spicychat-qol-favorite-scan-v1',1);
    r.onupgradeneeded=()=>{const store=r.result.createObjectStore('rows',{keyPath:['scope','scan','id']});store.createIndex('scope','scope');};
    r.onsuccess=()=>{const db=r.result;db.onversionchange=()=>{db.close();dsqFavoriteJournalDbPromise=null;};resolve(db);};r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('Favorites journal database blocked'));
  }).catch(e=>{dsqFavoriteJournalDbPromise=null;throw e;});
  return dsqFavoriteJournalDbPromise;
}
function dsqFavoriteJournalMessage(message,sender,respond){
  (async()=>{
    const url=new URL(sender.url||sender.tab?.url||'');const scope=String(message.scope||''),scan=String(message.scan||'');
    if(sender.id!==chrome.runtime.id||sender.frameId!==0||url.protocol!=='https:'||!['spicychat.ai','www.spicychat.ai'].includes(url.hostname)||!/^\/(?:[a-z]{2}\/)?favorite-bots\/?$/i.test(url.pathname)||/dsQol|ds-research-export|dsQuick/i.test(url.search)||!/^[a-f0-9]{64}$/.test(scope)||!dsqBackgroundHasFeature('favorite-bots'))throw Error('Favorites journal not available on this route');
    const settings=await dsReportStorageCall('get',['settings','dsSettingV1:enabled']);if((settings['dsSettingV1:enabled']??settings.settings?.enabled)===false)throw Error('QoL disabled');
    const db=await dsqFavoriteJournalDb();
    const req=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
    const txDone=tx=>{const done=new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(tx.error||Error('Favorites journal transaction failed'));});done.catch(()=>{});return done;};
    const op=message.action;
    if(op==='ready'){const tx=db.transaction('rows','readonly'),done=txDone(tx);const count=await req(tx.objectStore('rows').index('scope').count(scope));await done;return {ok:true,count};}
    if(op==='append'){
      if(!DS_REPORT_UUID.test(scan)||!Array.isArray(message.rows)||!message.rows.length||message.rows.length>300)throw Error('Invalid Favorites journal batch');
      const rows=message.rows.map(raw=>{
        if(!DS_REPORT_UUID.test(raw?.id||'')||!Number.isSafeInteger(raw.observationAt)||raw.observationAt<946684800000||raw.observationAt>Date.now()+60000)throw Error('Invalid Favorites journal observation');
        const id=raw.id.toLowerCase(),clip=(v,n)=>typeof v==='string'?v.slice(0,n):'';
        const meta={id,name:clip(raw.name,240),creator:clip(raw.creator,240),description:clip(raw.description,2000),image:clip(raw.image,2000),tags:Array.isArray(raw.tags)?[...new Set(raw.tags.filter(v=>typeof v==='string'&&v.length<=120))].slice(0,45):[],chatUrl:'https://spicychat.ai/chat/'+id,profileUrl:'https://spicychat.ai/chatbot/'+id,cardMetaCaptured:true,observationAt:raw.observationAt};
        return {scope,scan,id,meta};
      });
      const tx=db.transaction('rows','readwrite'),done=txDone(tx),store=tx.objectStore('rows');
      // Hard bound protects against repeated abandoned scans. Never discard a
      // recoverable record automatically; callers fall back to legacy writes.
      if(await req(store.index('scope').count(scope))+rows.length>100000){await done;throw Error('Recover previous Favorites checkpoints first');}
      for(const row of rows)store.put(row);await done;return {ok:true,count:rows.length};
    }
    if(op==='read'){
      const after=message.after;if(after!=null&&(!Array.isArray(after)||after.length!==2||after.some(v=>!DS_REPORT_UUID.test(v))))throw Error('Invalid Favorites journal cursor');
      const tx=db.transaction('rows','readonly'),done=txDone(tx);
      const range=IDBKeyRange.bound(after?[scope,...after]:[scope],[scope,'\uffff'],!!after,false);
      const rows=await req(tx.objectStore('rows').getAll(range,501));await done;
      const page=rows.slice(0,500),last=page.at(-1);return {ok:true,rows:page.map(r=>({scan:r.scan,meta:r.meta})),next:rows.length>500?[last.scan,last.id]:null};
    }
    if(op==='clear'){
      if(!DS_REPORT_UUID.test(scan))throw Error('Invalid Favorites scan ID');
      const tx=db.transaction('rows','readwrite'),done=txDone(tx);tx.objectStore('rows').delete(IDBKeyRange.bound([scope,scan],[scope,scan,'\uffff']));await done;return {ok:true};
    }
    throw Error('Unknown Favorites journal operation');
  })().then(respond,e=>respond({ok:false,error:String(e?.message||e||'Favorites journal unavailable').slice(0,200)}));return true;
}
function dsqExactModelLookup(message,sender,respond){
  (async()=>{
    const u=new URL(sender.url||sender.tab?.url||'');const parts=u.pathname.replace(/^\/[a-z]{2}\//i,'/').split('/').filter(Boolean);const id=String(message.conversationId||'').toLowerCase();
    if(sender.id!==chrome.runtime.id||sender.frameId!==0||u.protocol!=='https:'||!['spicychat.ai','www.spicychat.ai'].includes(u.hostname)||parts.length!==3||parts[0]!=='chat'||!DS_REPORT_UUID.test(parts[1])||parts[2].toLowerCase()!==id||!DS_REPORT_UUID.test(id)||/dsQol|ds-research-export|dsQuick/i.test(u.search)||!/^[a-f0-9]{64}$/.test(message.accountScope||'')||!Array.isArray(message.refs)||message.refs.length>200||!(dsqBackgroundHasFeature('generation-metadata')||dsqBackgroundMessageAllowed('DS_CHAT_EXPORT_CHECKPOINT')))return {ok:false};
    const state=await dsReportStorageCall('get',['settings','dsSettingV1:enabled']);if((state['dsSettingV1:enabled']??state.settings?.enabled)===false)return {ok:false};
    const scopes=[message.accountScope];if(/^[a-f0-9]{64}$/.test(message.importedScope||'')&&message.importedScope!==message.accountScope)scopes.push(message.importedScope);
    const results=await Promise.all(scopes.map(scope=>DSQYourStatsStorage.lookupModelEvidence(scope,id,message.refs)));
    return {ok:true,rows:DSQYourStatsStorage.combineModelEvidence(results.flat())};
  })().then(respond,()=>respond({ok:false}));return true;
}
let dsqMemoryFolderWrites=Promise.resolve();
function dsqMemoryFolders(message,sender,respond){
  const scope=String(message.conversationId||"").toLowerCase();let allowed=false;
  try{const u=new URL(sender.url||sender.tab?.url||"");const parts=u.pathname.replace(/^\/[a-z]{2}\//i,"/").split("/").filter(Boolean);allowed=sender.id===chrome.runtime.id&&sender.frameId===0&&u.protocol==="https:"&&["spicychat.ai","www.spicychat.ai"].includes(u.hostname)&&parts[0]==="chat"&&parts.length===3&&DS_REPORT_UUID.test(parts[1])&&parts.at(-1).toLowerCase()===scope&&DS_REPORT_UUID.test(scope)&&!/(?:dsQol|ds-research-export|dsQuick)/i.test(u.search);}catch{}
  if(!allowed||!["read","assign"].includes(message.action)){respond({ok:false});return false;}
  const key="dsqNativeMemoryFoldersV1:"+scope;
  const job=dsqMemoryFolderWrites.catch(()=>{}).then(async()=>{
    const saved=await dsReportStorageCall("get",[key,"settings","dsSettingV1:enabled"]);if((saved["dsSettingV1:enabled"]??saved.settings?.enabled)===false)return {ok:false};const map={...(saved[key]||{})};
    if(message.action==="assign"){
      const ids=message.ids,folder=String(message.folder||"").replace(/\s+/g," ").trim().slice(0,80);
      if(!Array.isArray(ids)||!ids.length||ids.length>1000||ids.some(id=>typeof id!=="string"||!/^MemoryManagerCard-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}(?:\.[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})?$/i.test(id)))return {ok:false,error:"Unverified Memory card identity"};
      if(ids.some(id=>id.includes(".")&&id.slice("MemoryManagerCard-".length).split(".")[0].toLowerCase()!==scope))return {ok:false,error:"Memory belongs to another conversation"};
      for(const id of ids){if(folder)map[id]=folder;else delete map[id];}
      if(Object.keys(map).length>10000)return {ok:false,error:"Folder limit reached"};
      await dsReportStorageCall("set",{[key]:map});
    }return {ok:true,folders:map};
  });dsqMemoryFolderWrites=job;job.then(respond,()=>respond({ok:false,error:"Folder storage unavailable"}));return true;
}

const DSQ_BETA_CAPABILITY_KEY = "dsSpicyChatBetaCapabilitiesV1";
const DSQ_BETA_FIELDS = ["publicLorebooks", "storyMode", "rulebooks"];
const DSQ_BETA_EVIDENCE = new Set(["lorebooks-explore", "public-lorebook-control", "public-lorebook-disabled", "story-route", "story-menu", "rulebooks-ui"]);
let dsqBetaBatch = [], dsqBetaTimer = null, dsqBetaQueue = Promise.resolve();
function dsqBetaCapabilityMerge(previous, observation, now) {
  const old = previous && typeof previous === "object" ? previous : {};
  const oldCaps = old.capabilities || {};
  const capabilities = Object.fromEntries(DSQ_BETA_FIELDS.map(key => [key, ["available", "unavailable"].includes(observation[key]) ? observation[key] : ["available", "unavailable"].includes(oldCaps[key]) ? oldCaps[key] : "unknown"]));
  const detected = Object.values(capabilities).includes("available");
  const evidence = [...new Set([...(Array.isArray(old.evidence) ? old.evidence : []).filter(x => DSQ_BETA_EVIDENCE.has(x)), ...observation.evidence])].slice(-12);
  const changed = old.detected !== detected || DSQ_BETA_FIELDS.some(key => oldCaps[key] !== capabilities[key]) || evidence.join("|") !== (Array.isArray(old.evidence) ? old.evidence : []).join("|");
  if (!changed && now - Number(old.lastCheckedAt || 0) <= 6 * 60 * 60 * 1000) return old;
  return {schema:1, detected, capabilities, evidence, firstDetectedAt:detected ? Number(old.firstDetectedAt)||now : Number(old.firstDetectedAt)||0, lastDetectedAt:detected ? now : Number(old.lastDetectedAt)||0, lastCheckedAt:now, lastPath:observation.path};
}
function dsqFlushBetaBatch() {
  if (dsqBetaTimer !== null) clearTimeout(dsqBetaTimer);
  dsqBetaTimer = null;
  const batch = dsqBetaBatch.splice(0);
  if (!batch.length) return;
  const task = dsqBetaQueue.catch(()=>{}).then(async()=>{
    const started=performance.now();
    const stored=await dsReportStorageCall("get", DSQ_BETA_CAPABILITY_KEY);
    const previous=stored[DSQ_BETA_CAPABILITY_KEY];
    let next=previous;
    for (const {observation} of batch) next=dsqBetaCapabilityMerge(next,observation,Date.now());
    const changed=next!==previous;
    if (changed) await dsReportStorageCall("set", {[DSQ_BETA_CAPABILITY_KEY]:next});
    if (batch.length>1 || !changed) qolBackgroundTrace("storage","beta-capabilities",{action:"observation-batch",requests:batch.length,writes:changed?1:0,durationMs:Math.round(performance.now()-started)});
    return {ok:true,state:next};
  });
  dsqBetaQueue=task;
  task.then(result=>batch.forEach(row=>row.respond(result)),()=>batch.forEach(row=>row.respond({ok:false})));
}
function dsqBetaCapabilityMessage(message,sender,respond) {
  let u;
  try {u=new URL(sender.url||sender.tab?.url||"");} catch {respond({ok:false});return false;}
  if (sender.id!==chrome.runtime.id || sender.frameId!==0 || u.protocol!=="https:" || !["spicychat.ai","www.spicychat.ai"].includes(u.hostname) || /dsQol|ds-research-export|dsQuick/i.test(u.search)) {respond({ok:false});return false;}
  const raw=message.observed;
  if (!raw || !DSQ_BETA_FIELDS.every(key=>["available","unavailable","unknown"].includes(raw[key]))) {respond({ok:false});return false;}
  const observation=Object.fromEntries(DSQ_BETA_FIELDS.map(key=>[key,raw[key]]));
  observation.evidence=(Array.isArray(raw.evidence)?raw.evidence.slice(0,12):[]).filter(x=>DSQ_BETA_EVIDENCE.has(x));
  observation.path=u.pathname.replace(/^\/[a-z]{2}(?=\/)/i, "").replace(/\/+$/, "")||"/";
  dsqBetaBatch.push({observation,respond});
  if(dsqBetaBatch.length>=100) dsqFlushBetaBatch();
  else if(dsqBetaTimer===null) dsqBetaTimer=setTimeout(dsqFlushBetaBatch,60);
  return true;
}

// One short-lived shared browser snapshot per restoration burst; no storage
// or native requests. Return only a bounded relative admission delay to caller.
let dsqStartupTabSnapshot = null;
let dsqStartupTabSnapshotAt = 0;
function dsqStartupPriorityDelay(rows, tabId) {
  const own=rows.find(t=>t.id===tabId);
  if(!own || !Number.isFinite(own.lastAccessed) || own.lastAccessed<=0) return null;
  const rank=rows.filter(t=>t.id!==tabId && Number.isFinite(t.lastAccessed) && t.lastAccessed>own.lastAccessed).length;
  return Math.min(1400,rank*80);
}
async function dsqStartupPriority(sender) {
  if(sender?.id!==chrome.runtime.id || sender.frameId!==0 || !Number.isInteger(sender.tab?.id) ||
      !isSpicyChatUrl(sender.url) || !isSpicyChatUrl(sender.tab.url) || isDedicatedWorkerTab(sender.tab)) return {ok:false};
  if(!dsqStartupTabSnapshot || Date.now()-dsqStartupTabSnapshotAt>3000) {
    dsqStartupTabSnapshotAt=Date.now();
    dsqStartupTabSnapshot=Promise.resolve().then(()=>tabsQuery({url:["https://spicychat.ai/*","https://www.spicychat.ai/*"]}))
      .then(tabs=>tabs.filter(t=>isSpicyChatUrl(t.url)&&!isDedicatedWorkerTab(t)&&!t.discarded).map(t=>({id:t.id,lastAccessed:t.lastAccessed})))
      .catch(()=>[]);
  }
  const delayMs=dsqStartupPriorityDelay(await dsqStartupTabSnapshot,sender.tab.id);
  return delayMs===null?{ok:false}:{ok:true,delayMs};
}
// Full Favorites coverage snapshots: desktop extension-origin IndexedDB.
// The old local-storage snapshot remains a recovery copy. Stage bounded chunks,
// verify the ordered membership, then publish a single transactional pointer.
let dsqCoverageDbPromise;
function dsqCoverageDb(){
  if(!dsqCoverageDbPromise)dsqCoverageDbPromise=new Promise((resolve,reject)=>{
    const r=indexedDB.open('dragon-spicychat-qol-favorites-coverage-v1',1);
    r.onupgradeneeded=()=>{r.result.createObjectStore('state');r.result.createObjectStore('chunks',{keyPath:['generation','part']});};
    r.onsuccess=()=>{const db=r.result;db.onversionchange=()=>{db.close();dsqCoverageDbPromise=null;};resolve(db);};
    r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('Favorites coverage database blocked'));
  }).catch(e=>{dsqCoverageDbPromise=null;throw e;});
  return dsqCoverageDbPromise;
}
const DSQ_COVERAGE_LIMIT=300000,DSQ_COVERAGE_CHUNK=80;
function dsqCoverageIds(index){
  if(!index||index.version!==2||!Array.isArray(index.ids)||!Array.isArray(index.localRecoveredIds)||index.ids.length+index.localRecoveredIds.length>DSQ_COVERAGE_LIMIT*2)throw Error('Invalid Favorites coverage index');
  if([...index.ids,...index.localRecoveredIds].some(id=>typeof id!=='string'||!DS_REPORT_UUID.test(id)||id!==id.toLowerCase()))throw Error('Invalid Favorites coverage ID');
  if(new Set(index.ids).size!==index.ids.length||new Set(index.localRecoveredIds).size!==index.localRecoveredIds.length)throw Error('Duplicate Favorites coverage ID');
  const ids=[...new Set([...index.ids,...index.localRecoveredIds])];
  if(ids.length>DSQ_COVERAGE_LIMIT||!Number.isFinite(index.checkedAt)||index.checkedAt<=0||index.metaChunks!==Math.ceil(ids.length/DSQ_COVERAGE_CHUNK))throw Error('Invalid Favorites coverage size');
  if(index.accountKey&&!/^[a-f0-9]{64}$/.test(index.accountKey))throw Error('Invalid Favorites account scope');
  return ids;
}
function dsqCoverageChunk(row){
  if(!row||!Number.isSafeInteger(row.part)||row.part<0||row.part>=Math.ceil(DSQ_COVERAGE_LIMIT/DSQ_COVERAGE_CHUNK)||!Array.isArray(row.ids)||!row.ids.length||row.ids.length>DSQ_COVERAGE_CHUNK||!row.meta||typeof row.meta!=='object'||Array.isArray(row.meta))throw Error('Invalid Favorites metadata chunk');
  if(new Set(row.ids).size!==row.ids.length||row.ids.some(id=>typeof id!=='string'||!DS_REPORT_UUID.test(id)||id!==id.toLowerCase()||!Object.hasOwn(row.meta,id)||!row.meta[id]||typeof row.meta[id]!=='object'||Array.isArray(row.meta[id]))||Object.keys(row.meta).length!==row.ids.length||JSON.stringify(row).length>4*1024*1024)throw Error('Invalid Favorites metadata rows');
  return {part:row.part,ids:row.ids,meta:row.meta};
}
function dsqFavoritesCoverageMessage(message,sender,respond){
  (async()=>{
    const url=new URL(sender.url||sender.tab?.url||'');
    if(sender.id!==chrome.runtime.id||sender.frameId!==0||url.protocol!=='https:'||!['spicychat.ai','www.spicychat.ai'].includes(url.hostname)||!/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?favorite-bots\/?$/i.test(url.pathname)||/dsQol|ds-research-export|dsQuick/i.test(url.search)||!dsqBackgroundHasFeature('favorites-recovery'))throw Error('Favorites coverage unavailable on this route');
    const settings=await dsReportStorageCall('get',['settings','dsSettingV1:enabled']);if((settings['dsSettingV1:enabled']??settings.settings?.enabled)===false&&message.action!=='abort')throw Error('QoL disabled');
    const db=await dsqCoverageDb(),op=message.action,generation=message.generation,expected=message.expected??null;
    const req=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
    if(op!=='read'&&!DS_REPORT_UUID.test(generation||''))throw Error('Invalid Favorites snapshot generation');
    if(expected!==null&&!DS_REPORT_UUID.test(expected))throw Error('Invalid Favorites base generation');
    const write=['stage','commit','abort'].includes(op);
    const tx=db.transaction(['state','chunks'],write?'readwrite':'readonly'),state=tx.objectStore('state'),chunks=tx.objectStore('chunks');
    const done=new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(tx.error||Error('Favorites snapshot transaction failed'));});done.catch(()=>{});
    const range=id=>IDBKeyRange.bound([id],[id,Number.MAX_SAFE_INTEGER]);
    try{
      const active=await req(state.get('active'))||null;
      if(op==='read'){await done;return {ok:true,snapshot:active};}
      if(op==='chunks'){
        if(active?.generation!==generation||!Number.isSafeInteger(message.start)||message.start<0||!Number.isSafeInteger(message.count)||message.count<1||message.count>8||message.start+message.count>active.index.metaChunks)throw Error('Favorites snapshot changed or invalid read');
        const rows=await req(chunks.getAll(IDBKeyRange.bound([generation,message.start],[generation,message.start+message.count-1])));
        if(rows.length!==message.count)throw Error('Favorites snapshot metadata is incomplete');
        await done;return {ok:true,rows:rows.map(({generation:_,...row})=>row)};
      }
      if(op==='abort'){
        if(active?.generation!==generation&&active?.previous!==generation){chunks.delete(range(generation));const stages=(await req(state.get('stages'))||[]).filter(s=>s.generation!==generation);state.put(stages,'stages');}
        await done;return {ok:true};
      }
      if((active?.generation??null)!==expected||generation===active?.generation||generation===active?.previous)throw Error('Favorites snapshot changed in another tab');
      if(op==='stage'){
        if(!Array.isArray(message.rows)||!message.rows.length||message.rows.length>8)throw Error('Invalid Favorites staging batch');
        const rows=message.rows.map(dsqCoverageChunk);if(new Set(rows.map(r=>r.part)).size!==rows.length)throw Error('Duplicate chunk');
        const now=Date.now(),stages=[];
        for(const s of await req(state.get('stages'))||[]){
          if(s.generation===generation||s.generation===active?.generation||s.generation===active?.previous)continue;
          // Reclaim only abandoned staging data, never a committed snapshot.
          if(now-s.at>86400000)chunks.delete(range(s.generation));else stages.push(s);
        }
        if(stages.length>=8)throw Error('Too many incomplete Favorites saves; retry after pending saves finish.');
        stages.push({generation,at:now});state.put(stages,'stages');
        for(const row of rows)chunks.put({...row,generation});
        await done;return {ok:true,count:rows.length};
      }
      if(op==='commit'){
        const index=message.index,ids=dsqCoverageIds(index);
        if(active&&Number(active.index.checkedAt)>index.checkedAt)throw Error('Newer Favorites snapshot exists');
        if(await req(chunks.count(range(generation)))!==index.metaChunks)throw Error('Incomplete Favorites staging');
        // Verify using a cursor instead of materializing all metadata twice.
        let pos=0,part=0;
        await new Promise((resolve,reject)=>{const r=chunks.openCursor(range(generation));r.onerror=()=>reject(r.error);r.onsuccess=()=>{const c=r.result;if(!c){resolve();return;}const row=c.value;if(row.part!==part++||row.ids.length!==Math.min(DSQ_COVERAGE_CHUNK,ids.length-pos)||row.ids.some((id,i)=>id!==ids[pos+i])){reject(Error('Favorites staged membership does not match index'));return;}pos+=row.ids.length;c.continue();};});
        if(pos!==ids.length)throw Error('Incomplete Favorites staged membership');
        // Retain one previous committed generation. Never clear the legacy copy.
        if(active?.previous)chunks.delete(range(active.previous));
        state.put((await req(state.get('stages'))||[]).filter(s=>s.generation!==generation),'stages');
        state.put({generation,previous:active?.generation||null,index},'active');
        await done;return {ok:true,generation};
      }
      throw Error('Unknown Favorites coverage operation');
    }catch(e){try{tx.abort();}catch{}await done.catch(()=>{});throw e;}
  })().then(respond,e=>respond({ok:false,error:String(e?.message||'Favorites coverage unavailable').slice(0,200)}));return true;
}
function registerQolBackgroundRuntimeMessages() {
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if(message?.type==="DSQ_STARTUP_PRIORITY") {
    dsqStartupPriority(sender).then(sendResponse,()=>sendResponse({ok:false}));return true;
  }
  if (message?.type === "DSQ_NATIVE_MEMORY_FOLDERS") return dsqMemoryFolders(message,sender,sendResponse);
  if (message?.type === "DSQ_BETA_CAPABILITY_OBSERVATION") return dsqBetaCapabilityMessage(message,sender,sendResponse);
  if (message?.type === "DSQ_MESSAGE_METADATA_LOOKUP") return dsqExactModelLookup(message,sender,sendResponse);
  if (message?.type === "DSQ_FAVORITES_COVERAGE") return dsqFavoritesCoverageMessage(message,sender,sendResponse);
  if (message?.type === "DSQ_FAVORITES_SCAN_JOURNAL") return dsqFavoriteJournalMessage(message,sender,sendResponse);
  if (message?.type === "DSQ_MESSAGE_METADATA_PATCH") return dsqMessageMetadataPatch(message,sender,sendResponse);
  if (message?.type === "DSQ_COMMUNITY_FEEDBACK") return DSQCommunityFeedback.message(message,sender,sendResponse);
  if (["DS_SCT_MANAGED_STATUS","DS_SCT_MANAGED_EXPECTED_ACCOUNT","DS_SCT_MANAGED_CONNECT","DS_SCT_MANAGED_VALIDATE","DS_SCT_MANAGED_AUTO","DS_SCT_MANAGED_CONTEXT","DS_SCT_MANAGED_WORKER","DS_SCT_MANAGED_DISCONNECT"].includes(message?.type)) return dsqSctManagedMessage(message,sender,sendResponse);
  if (["DS_SCT_INSPECTOR_CONFIG","DS_SCT_INSPECTOR_STATUS","DS_SCT_INSPECTOR_EVENT","DS_SCT_INSPECTOR_TEST"].includes(message?.type)) return dsqSctMessage(message,sender,sendResponse);
  if (!dsqBackgroundMessageAllowed(message?.type)) {
    sendResponse({ ok: false, error: "This feature is not installed in this build." });
    return false;
  }
  if (message?.type === "DSQ_PERSONA_USAGE") {
    (async()=>{
      let u;try{u=new URL(sender?.url||'');}catch{return {ok:false};}
      const scope=message.observedScope, key=message.accountKey;
      if(sender.id!==chrome.runtime.id||sender.frameId!==0||!sender.tab||u.protocol!=='https:'||!['spicychat.ai','www.spicychat.ai'].includes(u.hostname)||/dsQol|ds-research-export|dsQuick/i.test(u.search)||!/^\/(?:[a-z]{2}\/)?(?:personas\/?$|(?:chat|story)\/)/i.test(u.pathname)||!/^[a-f0-9]{64}$/.test(scope||'')||(key!==null&&!/^[a-f0-9]{64}$/.test(key||''))||!globalThis.DSQYourStatsStorage)return {ok:false};
      const data=await dsReportStorageCall('get',['settings','dsSettingV1:enabled','dsSettingV1:enablePersonaOrganizer','dsqNativePersonaHistoryV1']);
      if((data['dsSettingV1:enabled']??data.settings?.enabled)===false||(data['dsSettingV1:enablePersonaOrganizer']??data.settings?.enablePersonaOrganizer)!==true)return {ok:false};
      const aggregator=DSQYourStatsStorage.createPersonaUsageSummary(data.dsqNativePersonaHistoryV1?.accounts?.[scope]);
      let store;try{
        if(key){store=await DSQYourStatsStorage.open({enabled:true,accountKey:key});let after=null;do{const page=await store.page({after,limit:16});for(const row of page.rows)aggregator.consume(row);after=page.next;}while(after);}
        return {ok:true,...aggregator.finish(),savedHistoryRead:!!key};
      }finally{store?.close();}
    })().then(sendResponse,()=>sendResponse({ok:false,error:'Saved Persona usage unavailable'}));return true;
  }
  if (message?.type === "DSQ_PERSONA_LAST") {
    (async()=>{let u;try{u=new URL(sender?.url||sender?.tab?.url||'');}catch{return {ok:false};}const id=String(message.botId||'').toLowerCase();if(sender.id!==chrome.runtime.id||u.protocol!=='https:'||!['spicychat.ai','www.spicychat.ai'].includes(u.hostname)||/dsQol|ds-research-export|dsQuick/i.test(u.search)||!dsqOpenedUUID.test(id)||!new RegExp('^/(?:[a-z]{2}/)?(?:chat|chatbot)/'+id+'/?$','i').test(u.pathname)||! /^[a-f0-9]{64}$/.test(message.accountKey||''))return {ok:false};const stored=await dsReportStorageCall('get',['settings','dsSettingV1:enabled','dsSettingV1:enableAutoPersonaAssignment','dsSettingV1:rememberLastPersonaPerBot']);if((stored['dsSettingV1:enabled']??stored.settings?.enabled)===false||(stored['dsSettingV1:enableAutoPersonaAssignment']??stored.settings?.enableAutoPersonaAssignment)!==true||(stored['dsSettingV1:rememberLastPersonaPerBot']??stored.settings?.rememberLastPersonaPerBot)!==true||!globalThis.DSQYourStatsStorage)return {ok:false};const store=await DSQYourStatsStorage.open({enabled:true,accountKey:message.accountKey});try{return {ok:true,persona:(await store.latestPersona(id))?.persona||null};}finally{store.close();}})().then(sendResponse,()=>sendResponse({ok:false}));return true;
  }
  if (message?.type === "DSQ_OPENED_LIFECYCLE_SUMMARY") {if(sender.id!==chrome.runtime.id||String(sender.url||'').split(/[?#]/)[0]!==chrome.runtime.getURL('options.html')){sendResponse({ok:false});return false;}sendResponse({ok:true,counts:{...dsqOpenedCounts}});return false;}
  if (message?.type === "DSQ_OPENED_TEMP_REFRESH") { dsqOpenedTempRefresh().then(sendResponse,()=>sendResponse({ok:false})); return true; }
  if (message?.type === "DSQ_OPENED_PROMOTE") { dsqOpenedPromote(message,sender).then(result=>{if(!result?.ok)dsqOpenedCount('unresolved');sendResponse(result);},error=>{dsqOpenedCount('unresolved');sendResponse({ok:false,error:String(error?.message||error)});}); return true; }
  if (message?.type === "DS_CHARACTER_OPTIMIZATION_GUIDE_FETCH") return dsqOptimizationGuideMessage(message,sender,sendResponse);
  if (["DS_REPORT_LINK_ADD", "DS_REPORT_LINK_GET", "DS_REPORT_LINK_CLEAR"].includes(message?.type)) {
    return dsReportLinkMessage(message, sender, sendResponse);
  }
  const ownedMessageHandler = dsqBackgroundFeatureMessageHandlers[String(message?.type || "")];
  if (ownedMessageHandler) return ownedMessageHandler(message, sender, sendResponse);
  if (message?.type === "DS_CHAT_EXPORT_CHECKPOINT") {
    dsqChatExportCheckpoint(message, sender).then(sendResponse, error => sendResponse({ok:false,error:String(error?.message || error),...(error?.code==='checkpoint-route-mismatch'?{code:error.code,bindingReason:error.bindingReason||'unavailable'}:{})}));
    return true;
  }
  if (["DS_SUPPORT_HISTORY_APPEND", "DS_SUPPORT_HISTORY_GET", "DS_SUPPORT_HISTORY_CLEAR"].includes(message?.type)) {
    return dsqSupportHistoryRequest(message, sender, sendResponse);
  }
  if(message?.type==='DS_FAVORITES_RECOVERY_SEARCH'){
    (async()=>{
      const senderUrl=String(sender?.url||sender?.tab?.url||'');
      const ids=[...new Set(Array.isArray(message.ids)?message.ids:[])];
      const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
      if(!/^https:\/\/(?:www\.)?spicychat\.ai\/favorite-bots(?:[?#]|$)/i.test(senderUrl) ||
         !ids.length||ids.length>40||ids.some(x=>typeof x!=='string'||!uuid.test(x)))
        return {ok:false,error:'Invalid Favorites recovery batch.'};
      const filter=`application_ids:spicychat && character_id:[${ids.map(id=>"'"+id.toLowerCase()+"'").join(',')}] && type:STANDARD`;
      const result=await typesenseMultiSearch([{
        collection:'public_characters_alias',q:'*',query_by:'name',filter_by:filter,
        per_page:40,page:1,highlight_fields:'none'
      }],12500,EXACT_MESSAGE_TYPESENSE_KEY,'favorites-recovery');
      if(!result?.ok)return {ok:false,error:result?.error||'Search failed',status:result?.status};
      const data=result.data?.results?.[0];
      if(!data||data.error)return {ok:false,error:'Search returned an invalid result.'};
      const allowed=new Set(ids.map(x=>x.toLowerCase()));
      const bots=(data.hits||[]).map(x=>x.document||{}).filter(x=>allowed.has(String(x.character_id||'').toLowerCase()))
        .map(x=>({id:x.character_id.toLowerCase(),name:String(x.name||x.title||'').slice(0,250),
          // The search document can have both a character name and a separate
          // listing title. Keep both; name is not a substitute for the title.
          title:String(x.title||'').slice(0,1200),
          creator:String(x.creator_username||'').slice(0,150),
          description:String(x.description||x.tagline||x.short_description||x.shortDescription||'').slice(0,1800),
          tags:[...new Set((Array.isArray(x.tags)?x.tags:typeof x.tags==='string'?x.tags.split(/[,\n]/):[]).map(z=>typeof z==='string'?z:z?.name||z?.label||z?.tag||z?.title||'').filter(z=>typeof z==='string').map(z=>z.trim()).filter(z=>z&&z.length<=120))].slice(0,45),
          image:String(x.avatar_url||'').slice(0,1000),visibility:String(x.visibility||'').slice(0,60),
          isNSFW:x.is_nsfw===true}) );
      return {ok:true,bots};
    })().then(sendResponse).catch(e=>sendResponse({ok:false,error:String(e?.message||e)}));
    return true;
  }
  if (message?.type === "DS_QOL_DIAGNOSTIC_SUBSCRIBE") {
    sendResponse(qolDiagnosticSubscribe(sender, message));
    return false;
  }

  if (message?.type === "DS_QOL_DIAGNOSTIC_STATUS_QUERY") {
    let traceLevel = "off";
    for (const sub of qolDiagnosticSubscribers.values()) {
      if (!sub?.active) continue;
      if (sub.traceLevel === "deep") { traceLevel = "deep"; break; }
      traceLevel = "normal";
    }
    sendResponse({ ok: true, active: traceLevel !== "off", traceLevel, subscribers: qolDiagnosticSubscribers.size, latestSeq: qolDiagnosticBackgroundSeq });
    return false;
  }

  if (message?.type === "DS_QOL_DIAGNOSTIC_BACKGROUND_EMIT") {
    const level = message?.level === "deep" ? "deep" : "normal";
    const event = qolBackgroundTrace(String(message?.event || "event"), String(message?.feature || "options"), message?.meta || {}, { level, critical: !!message?.critical });
    sendResponse({ ok: true, seq: Number(event?.seq || 0) });
    return false;
  }
  const tabId = sender.tab?.id;

  if (message?.type === "DS_BOT_STATUS_PERSIST_DELTA") {
    persistBotStatusDelta(message).then(sendResponse).catch(error => {
      sendResponse({ ok: false, error: error?.message || String(error) });
    });
    return true;
  }

  if (message?.type === "DS_REQUEST_DOWNLOAD_PERMISSION") {
    if (!chrome.permissions?.contains || !chrome.permissions?.request) {
      sendResponse({ ok: false, status: "permissions-api-unavailable" });
      return false;
    }
    chrome.permissions.contains({ permissions: ["downloads"] }, allowed => {
      if (chrome.runtime.lastError) {
        sendResponse({ ok: false, status: "permission-check-failed", error: chrome.runtime.lastError.message });
        return;
      }
      if (allowed) {
        sendResponse({ ok: true, alreadyGranted: true });
        return;
      }
      try {
        chrome.permissions.request({ permissions: ["downloads"] }, granted => {
          const error = chrome.runtime.lastError?.message || "";
          sendResponse({
            ok: !!granted && !error,
            granted: !!granted,
            status: granted ? "granted" : "not-granted",
            error
          });
        });
      } catch (error) {
        sendResponse({ ok: false, status: "request-failed", error: error?.message || String(error) });
      }
    });
    return true;
  }

  if (message?.type === "DS_DOWNLOAD_TEXT_FILE") {
    const text = String(message.text ?? "");
    const filename = String(message.filename || "spicychat-qol-export.json")
      .replace(/[\\/:*?"<>|]+/g, "-")
      .replace(/^\.+|\.+$/g, "")
      .slice(0, 180) || "spicychat-qol-export.json";
    const mimeType = String(message.mimeType || "application/octet-stream").slice(0, 120);
    if (!text || text.length > 12_000_000) {
      sendResponse({ ok: false, error: "Export payload is empty or too large." });
      return false;
    }
    if (!chrome.permissions?.contains || !chrome.downloads?.download) {
      sendResponse({ ok: false, status: "download-manager-unavailable" });
      return false;
    }
    chrome.permissions.contains({ permissions: ["downloads"] }, allowed => {
      if (chrome.runtime.lastError || !allowed) {
        sendResponse({ ok: false, status: "downloads-permission-not-granted" });
        return;
      }
      try {
        const bytes = new TextEncoder().encode(text);
        let binary = "";
        const chunkSize = 0x8000;
        for (let i = 0; i < bytes.length; i += chunkSize) {
          binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
        }
        const url = `data:${mimeType};base64,${btoa(binary)}`;
        chrome.downloads.download({ url, filename, conflictAction: "uniquify", saveAs: false }, id => {
          if (chrome.runtime.lastError || !Number.isFinite(Number(id))) {
            sendResponse({ ok: false, error: chrome.runtime.lastError?.message || "Download manager rejected the file." });
          } else {
            sendResponse({ ok: true, downloadId: Number(id) });
          }
        });
      } catch (error) {
        sendResponse({ ok: false, error: error?.message || String(error) });
      }
    });
    return true;
  }

  if (message?.type === "DS_BOT_EXPORT_HELPER") {
    const sourceTabId=sender.tab?.id;
    const runId=String(message?.runId||"");
    if(!Number.isInteger(sourceTabId)||!BOT_EXPORT_ID_RE.test(runId)){
      sendResponse({ok:false,error:"Invalid backup run."});return false;
    }
    if(message.action==="cancel"){
      sendResponse(cancelFreshBotEditor(sourceTabId,runId));return false;
    }
    if(!botExportSourcePath(sender.url||sender.tab?.url)){
      sendResponse({ok:false,error:"Open My Creations to back up owned bots."});return false;
    }
    const id = String(message?.id || "").trim().toLowerCase();
    if (!/^[0-9a-f]{8}-[0-9a-f-]{20,}$/i.test(id)) {
      sendResponse({ ok: false, error: "Invalid chatbot ID." });
      return false;
    }
    queueFreshBotEditor({ id, runId },sourceTabId).then(sendResponse).catch(error => {
      sendResponse({ ok: false, error: error?.message || String(error) });
    });
    return true;
  }

  if (message?.type === "DS_LOREBOOK_EXPORT_HELPER_RELEASE") {
    // Only a Lorebook editor content script may release its own completed
    // capture. It does not authorize closing an arbitrary browser tab.
    const id = String(message?.id || "").trim().toLowerCase();
    const senderUrl = String(sender?.url || sender?.tab?.url || "");
    let authorized = false;
    try {
      const page = new URL(senderUrl);
      authorized = page.protocol === "https:" &&
        /^(?:www\.)?spicychat\.ai$/i.test(page.hostname) &&
        new RegExp(`^/lorebook/edit/${id}(?:/entries)?/?$`, "i").test(decodeURIComponent(page.pathname)) &&
        /^[0-9a-f]{8}-[0-9a-f-]{20,}$/i.test(id);
    } catch {}
    if (!authorized) {
      sendResponse({ ok: false, error: "Lorebook helper release was not requested from its editor." });
      return false;
    }
    releaseLorebookExportHelperAfterCapture(id)
      .then(sendResponse)
      .catch(error => sendResponse({ ok: false, error: error?.message || String(error) }));
    return true;
  }

  if (message?.type === "DS_LOREBOOK_EXPORT_HELPER") {
    const url = String(message.url || "");
    const token = String(message.token || "").trim().slice(0, 140);
    const target = String(message.target || "").trim().slice(0, 20);
    const id = String(message.id || "").trim().slice(0, 200);
    if (!/^https:\/\/(?:www\.)?spicychat\.ai\/lorebook\/edit\//i.test(url) || !token || !["details", "entries"].includes(target)) {
      sendResponse({ ok: false, error: "Invalid Lorebook helper request." });
      return false;
    }
    queueLorebookExportHelper({ url, token, target, id })
      .then(sendResponse)
      .catch(error => sendResponse({ ok: false, tabId: 0, error: error?.message || String(error) }));
    return true;
  }

  if (message?.type === "DS_BG_REQUEST_IMAGE_PERMISSION") {
    const url = dsqSafeBackgroundImageUrl(message.url);
    if (!url) { sendResponse({ ok: false, error: "Only public HTTPS image URLs are supported." }); return false; }
    dsqBgRequestOrigin(dsqBgOriginPattern(url)).then(sendResponse).catch(error => sendResponse({ ok: false, error: String(error) }));
    return true;
  }

  if (message?.type === "DS_BG_FETCH_IMAGE_URL") {
    dsqFetchBackgroundImage(message.url).then(sendResponse).catch(error => sendResponse({ ok: false, error: error?.message || String(error) }));
    return true;
  }

  if (message?.type === "DS_CHARACTER_INDEX_METADATA_FETCH") {
    fetchCharacterIndexMetadata(message)
      .then(sendResponse)
      .catch(error => sendResponse({ ok: false, status: "worker-error", error: error?.message || String(error), metadata: [], missing: [] }));
    return true;
  }

  if (message?.type === "DSQ_RATING_OBSERVATIONS") {
    dsqRatingStorageUpdate(message, sender).then(sendResponse).catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message?.type === "DS_EXACT_MESSAGE_COUNTS_FETCH") {
    fetchExactMessageCounts(message)
      .then(sendResponse)
      .catch(error => sendResponse({ ok: false, status: "worker-error", error: error?.message || String(error), counts: [] }));
    return true;
  }

  if (message?.type === "DS_CARD_TOKEN_BRIDGE_DIAG") {
    sendResponse(recordCardTokenBridge(message));
    return;
  }

  if (message?.type === "DS_CARD_TOKEN_FETCH") {
    fetchCardTokenCharacter(message)
      .then(sendResponse)
      .catch(error => sendResponse({ ok: false, status: "worker-error", error: error?.message || String(error) }));
    return true;
  }

  if (message?.type === "DS_QOL_BACKGROUND_WORKER_IDENTITY_QUERY") {
    const senderTabId = Number(sender?.tab?.id || 0);
    restoreBotStatusWorkerSession()
      .then(() => {
        const isBotStatus = !!senderTabId && (
          Number(botStatusWorkerTabId || 0) === senderTabId ||
          botStatusWorkerTabIds.has(senderTabId)
        );
        if (isBotStatus) {
          noteBotStatusWorkerHeartbeat(senderTabId, message?.sessionId || "");
          sendResponse({
            ok: true,
            worker: "bot-status",
            tabId: senderTabId,
            owned: !!botStatusWorkerOwned,
            sessionId: botStatusWorkerSessionId || "",
            heartbeatTtlMs: BOT_STATUS_WORKER_HEARTBEAT_TTL_MS,
            throttledTtlMs: BOT_STATUS_WORKER_THROTTLED_TTL_MS
          });
        } else {
          sendResponse({ ok: true, worker: "", tabId: senderTabId });
        }
      })
      .catch(error => sendResponse({ ok: false, worker: "", error: String(error?.message || error || "") }));
    return true;
  }

  if (message?.type === "DS_BOT_STATUS_PACE_WAIT") {
    const delayMs = Math.max(0, Math.min(10000, Number(message?.delayMs || 0)));
    // Keep the extension service worker/message channel alive for scan pacing.
    // This avoids relying on setTimeout cadence in a backgrounded Options tab,
    // which Chromium can throttle for minutes at a time.
    setTimeout(() => sendResponse({ ok: true, waitedMs: delayMs, at: Date.now() }), delayMs);
    return true;
  }

  if (message?.type === "DS_RECOMMENDATION_PACE_WAIT") {
    const delayMs = Math.max(0, Math.min(30000, Number(message?.delayMs || 0)));
    // Recommendation queues use service-worker-owned pacing too. Hidden
    // Options-page timers were the reason old Quick Dislike stretched a
    // sub-second interval into multi-minute gaps.
    setTimeout(() => sendResponse({ ok: true, waitedMs: delayMs, at: Date.now() }), delayMs);
    return true;
  }

  if (["DS_BLOCKED_BOT_ADD_RECORDS","DS_BLOCKED_BOT_REMOVE_RECORDS"].includes(message?.type)) {
    addBlockedBotRecords(message,message.type==="DS_BLOCKED_BOT_REMOVE_RECORDS").then(sendResponse).catch(error=>sendResponse({ok:false,error:String(error?.message||error)}));
    return true;
  }

  if (message?.type === "DS_LARGE_STORAGE_GET") {
    getLargeStorageValues(message?.keys ?? null)
      .then(data => sendResponse({ ok: true, data }))
      .catch(error => sendResponse({ ok: false, data: {}, error: String(error?.message || error || "") }));
    return true;
  }

  if (message?.type === "DS_LARGE_STORAGE_GET_RECORDS") {
    const key = String(message?.key || "");
    readLargeStorageRecords(key, message?.ids || [], { strict: key === "rulebookStatus" })
      .then(records => sendResponse({ ok: true, key, records }))
      .catch(error => sendResponse({ ok: false, key, records: {}, error: String(error?.message || error || "") }));
    return true;
  }

  if (message?.type === "DS_LARGE_STORAGE_REMOVE_RECORDS") {
    const key = String(message?.key || "");
    removeLargeStorageRecords(key, message?.ids || [], message.expectedRecords)
      .then(result => sendResponse(result))
      .catch(error => sendResponse({ ok: false, key, removed: 0, error: String(error?.message || error || "") }));
    return true;
  }

  if (message?.type === "DS_LARGE_STORAGE_GET_PAGE") {
    const key = String(message?.key || "");
    readLargeStoragePage(key, { afterId: message?.afterId || "", limit: message?.limit })
      .then(page => sendResponse({ ok: true, ...page }))
      .catch(error => sendResponse({ ok: false, key, rows: [], done: true, error: String(error?.message || error || "") }));
    return true;
  }

  if (message?.type === "DS_LARGE_STORAGE_OPTIMIZE_PAGE") {
    const key = String(message?.key || "");
    optimizeLargeStoragePage(key, { afterId: message?.afterId || "", limit: message?.limit })
      .then(sendResponse)
      .catch(error => sendResponse({ ok: false, key, error: String(error?.message || error || "") }));
    return true;
  }

  if (message?.type === "DS_LARGE_STORAGE_STATS") {
    getLargeStorageStats(message?.keys ?? null)
      .then(stats => sendResponse({ ok: true, stats }))
      .catch(error => sendResponse({ ok: false, stats: {}, error: String(error?.message || error || "") }));
    return true;
  }

  if (message?.type === "DS_LARGE_STORAGE_SET") {
    setLargeStorageValues(message?.values || {})
      .then(sendResponse)
      .catch(error => sendResponse({ ok: false, error: String(error?.message || error || "") }));
    return true;
  }

  if (message?.type === "DS_LARGE_STORAGE_MERGE") {
    const key = String(message?.key || "");
    mergeLargeStorageEntries(key, message?.entries || {})
      .then(ok => sendResponse({ ok: !!ok, key }))
      .catch(error => sendResponse({ ok: false, key, error: String(error?.message || error || "") }));
    return true;
  }

  if (message?.type === "DS_LARGE_STORAGE_REMOVE") {
    const keys = largeStorageRequestedKeys(message?.keys ?? null);
    Promise.all(keys.map(clearLargeStorage))
      .then(() => sendResponse({ ok: true, keys }))
      .catch(error => sendResponse({ ok: false, keys, error: String(error?.message || error || "") }));
    return true;
  }

  if (message?.type === "DS_BOT_STATUS_WORKER_HEARTBEAT") {
    const senderTabId = Number(sender?.tab?.id || 0);
    restoreBotStatusWorkerSession()
      .then(async () => {
        const accepted = noteBotStatusWorkerHeartbeat(senderTabId, message?.sessionId || "");
        if (accepted && senderTabId) {
          botStatusWorkerTabIds.add(senderTabId);
          if (!botStatusWorkerSessionId) {
            botStatusWorkerSessionId = String(message?.sessionId || createBotStatusWorkerSessionId());
            await rememberBotStatusWorker(senderTabId, !!botStatusWorkerOwned, botStatusWorkerSessionId);
          }
        }
        sendResponse({
          ok: accepted,
          worker: accepted ? "bot-status" : "",
          sessionId: accepted ? (botStatusWorkerSessionId || "") : "",
          heartbeatTtlMs: BOT_STATUS_WORKER_HEARTBEAT_TTL_MS,
          throttledTtlMs: BOT_STATUS_WORKER_THROTTLED_TTL_MS
        });
      })
      .catch(error => sendResponse({ ok: false, error: String(error?.message || error || "") }));
    return true;
  }

  if (message?.type === "DS_BOT_STATUS_RUN_EVENT") {
    const event = String(message.event || "bot-status-event").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80) || "bot-status-event";
    recordHelperLifecycle(event, message.detail || {})
      .then(diag => sendResponse({ ok: true, event: diag?.lastEvent || event }))
      .catch(error => sendResponse({ ok: false, error: String(error?.message || error || "") }));
    const tabId = Number(botStatusWorkerTabId || 0);
    if (tabId) tabsSendMessage(tabId, { type: "DS_BOT_STATUS_DIAG_EVENT", event, detail: message.detail || {} }).catch?.(() => null);
    return true;
  }

  if (message?.type === "DS_BOT_STATUS_HELPER_PREPARE") {
    prepareBotStatusWorker({ forceOwnHelper: message?.forceOwnHelper !== false })
      .then(worker => sendResponse({
        ok: !!worker?.tabId && worker?.ready !== false,
        ready: worker?.ready !== false,
        tabId: Number(worker?.tabId || 0),
        owned: !!worker?.owned,
        sessionId: String(worker?.sessionId || botStatusWorkerSessionId || ""),
        status: worker?.status || (worker?.tabId ? "ready" : "worker-tab-failed")
      }))
      .catch(error => sendResponse({ ok: false, ready: false, status: "worker-error", error: error?.message || String(error) }));
    return true;
  }

  if (message?.type === "DS_BOT_STATUS_HELPER_STATS") {
    sendResponse({ ok: true, ...currentBotStatusCheckStats() });
    return false;
  }

  if (message?.type === "DS_BOT_STATUS_HELPER_CHECK") {
    runBotStatusHelperCheck(message)
      .then(sendResponse)
      .catch(error => sendResponse({ ok: false, status: "worker-error", error: error?.message || String(error) }));
    return true;
  }

  if (message?.type === "DS_LOREBOOK_STATUS_HELPER_CHECK") {
    runLorebookStatusHelperCheck(message)
      .then(sendResponse)
      .catch(error => sendResponse({ ok: false, status: "unknown", httpStatus: 0, reason: error?.message || String(error) }));
    return true;
  }

  if (message?.type === "DS_LOREBOOK_STATUS_PUBLIC_CHECK_BATCH") {
    checkPublicLorebookIndexBatch(message)
      .then(sendResponse)
      .catch(error => sendResponse({ ok: false, error: error?.message || String(error) }));
    return true;
  }

  if (message?.type === "DS_LOREBOOK_PUBLIC_RECOVERY_FETCH") {
    fetchPublicLorebookRecovery(message)
      .then(sendResponse)
      .catch(error => sendResponse({ ok: false, status: "entry-query-failed", error: error?.message || String(error) }));
    return true;
  }

  if (message?.type === "DS_BOT_STATUS_HELPER_RELEASE") {
    releaseBotStatusWorker()
      .then(released => sendResponse({ ok: true, released }))
      .catch(error => sendResponse({ ok: false, error: error?.message || String(error) }));
    return true;
  }

  if (message?.type === "DS_QUICK_DISLIKE_CANCEL_BULK") {
    sendResponse({ ok: markQuickDislikeBulkRunCanceled(message.bulkRunId) });
    return;
  }

  if (message?.type === "DS_QUICK_DISLIKE_RELEASE_BULK") {
    // Wait for the native queue before closing its reused helper. Do not
    // touch the independent Less Like queue or its success journal.
    (quickDislikeChain = quickDislikeChain.catch(() => {}).then(() => releaseQuickDislikeBulkWorker(message.bulkRunId)))
      .then(released => sendResponse({ ok: true, released }))
      .catch(error => sendResponse({ ok: false, error: error?.message || String(error) }));
    return true;
  }

  if (message?.type === "DS_QUICK_DISLIKE_BOT") {
    queueQuickDislikeBot(message)
      .then(sendResponse)
      .catch(error => sendResponse({ ok: false, status: "worker-error", error: error?.message || String(error) }));
    return true;
  }

  if (message?.type === "DS_QUICK_LESS_LIKE_CANCEL_BULK") {
    sendResponse({ ok: markQuickLessLikeBulkRunCanceled(message.bulkRunId) });
    return;
  }

  if (message?.type === "DS_QUICK_LESS_LIKE_RELEASE_BULK") {
    (quickLessLikeChain = quickLessLikeChain.catch(() => {}).then(() => releaseQuickLessLikeBulkWorker(message.bulkRunId)))
      .then(released => sendResponse({ ok: true, released }))
      .catch(error => sendResponse({ ok: false, error: error?.message || String(error) }));
    return true;
  }

  if (message?.type === "DS_QUICK_LESS_LIKE_PREPARE_BULK") {
    prepareQuickLessLikeBulkWorker(message)
      .then(sendResponse)
      .catch(error => sendResponse({ ok: false, status: "recommendation-worker-error", error: error?.message || String(error) }));
    return true;
  }

  if (message?.type === "DS_QUICK_MORE_LIKE_BOT") {
    queueQuickMoreLikeBot({ ...message, sourceTabId: tabId })
      .then(sendResponse)
      .catch(error => sendResponse({ ok: false, status: "more-like-worker-error", error: error?.message || String(error) }));
    return true;
  }

  if (message?.type === "DS_QUICK_LESS_LIKE_BOT") {
    queueQuickLessLikeBot({ ...message, sourceTabId: tabId })
      .then(sendResponse)
      .catch(error => sendResponse({ ok: false, status: "worker-error", error: error?.message || String(error) }));
    return true;
  }


  if (message?.type === "DS_FOR_YOU_NATIVE_REFRESH") {
    (async()=>{
      if(Object.keys(message).some(k=>!['type','topics','batch','force','enrichIds'].includes(k))||!await dsqArchiveRecommendAllowed(sender,false))return {ok:false,status:"disabled"};
      if(message.enrichIds!==undefined)return dsqForYouEnrichCandidates(message.enrichIds);
      if(message.topics!==undefined)return dsqForYouTopicCandidates(message.topics,message.batch);
      return dsqForYouPublicSample(message.force===true,message.sourceUrl);
    })().then(sendResponse,()=>sendResponse({ok:false,status:"unavailable"}));
    return true;
  }
  if (message?.type === "DS_ARCHIVE_FOR_YOU_REFRESH") {
    dsqArchiveRecommendRefresh(message,sender).then(sendResponse,()=>sendResponse({ok:false,status:"unavailable",error:"Archive refresh unavailable."}));
    return true;
  }
  if (message?.type === "DS_RANDOM_CHAT_PICK") {
    pickRandomChatCandidates(message)
      .then(sendResponse)
      .catch(error => sendResponse({ ok: false, status: "random-chat-error", error: error?.message || String(error) }));
    return true;
  }

  if (message?.type === "DS_LISTING_REFILL_PAGE") {
    runListingRefillPageWorker({ ...message, sourceTabId: tabId })
      .then(sendResponse)
      .catch(error => sendResponse({ ok: false, status: "worker-error", error: error?.message || String(error) }));
    return true;
  }

  if (message?.type === "DS_LISTING_REFILL_RELEASE") {
    releaseListingRefillPageWorker(message.runId)
      .then(released => sendResponse({ ok: true, released }))
      .catch(error => sendResponse({ ok: false, error: error?.message || String(error) }));
    return true;
  }

  if (message?.type === "DS_LISTING_REFILL_FAVORITE") {
    runListingRefillFavoriteWorker(message)
      .then(sendResponse)
      .catch(error => sendResponse({ ok: false, status: "worker-error", error: error?.message || String(error) }));
    return true;
  }


  if (message?.type === "DS_CONTEXT_WINDOW_NOTIFICATION") {
    (async () => {
      const allowed = await hasOptionalPermission("notifications");
      if (!allowed) { sendResponse({ ok: false, status: "permission-missing" }); return; }
      const percent = Math.min(100, Math.max(0, Number(message.percent) || 0));
      const used = Math.max(0, Number(message.used) || 0);
      const limit = Math.max(0, Number(message.limit) || 0);
      const delivered = await createBrowserNotification(`ds-context-window:${Date.now()}`, {
        type: "basic",
        iconUrl: chrome.runtime.getURL("icons/icon128.png"),
        title: `SpicyChat context ${Math.round(percent)}% full`,
        message: `${Math.round(used).toLocaleString()} / ${Math.round(limit).toLocaleString()} tokens. Older RP messages may soon drop from the model's context.`
      });
      sendResponse({ ok: delivered });
    })().catch(error => sendResponse({ ok: false, error: error?.message || String(error) }));
    return true;
  }

  if (message?.type === "DS_CHAT_NUDGE_SYNC" || message?.type === "DS_CHAT_NUDGE_SCAN_NOW") {
    runChatNudgeScan()
      .then(summary => sendResponse({ ok: true, summary }))
      .catch(error => sendResponse({ ok: false, error: error?.message || String(error) }));
    return true;
  }

  if (message?.type === "DS_CREATOR_BOT_SCAN_NOW") {
    queueCreatorBotScan({ force: true, reason: "manual" })
      .then(summary => sendResponse({ ok: true, summary }))
      .catch(error => sendResponse({ ok: false, error: error?.message || String(error) }));
    return true;
  }

  if (message?.type === "DS_CREATOR_BOT_WEBHOOK_TEST") {
    sendCreatorBotDiscordWebhook(message.url, null, { test: true })
      .then(result => sendResponse(result))
      .catch(error => sendResponse({ ok: false, status: "worker-error", error: error?.message || String(error) }));
    return true;
  }

  if (message?.type === "DS_PERSONA_RENDERED_SNAPSHOT") {
    Promise.resolve().then(() => runPersonaRenderedSnapshotWorker(message, sender))
      .then(sendResponse)
      .catch(error => sendResponse({ ok: false, status: "worker-error", error: error?.message || String(error) }));
    return true;
  }

  if (message?.type === "DS_FETCH_PERSONA_IMAGE_DATA_URL") {
    Promise.resolve().then(() => fetchPersonaImageDataUrl(message.url, sender))
      .then(sendResponse)
      .catch(error => sendResponse({ ok: false, error: error?.message || String(error) }));
    return true;
  }

  if (message?.type === "DS_AUTO_AFK_ACTIVITY") {
    (async () => {
      const settings = await getAutoAfkSettings();
      if (settings.enabled === false || (!settings.autoAfkEnabled && !settings.lowMemoryProtectionEnabled) || !tabId) {
        sendResponse({ ok: false });
        return;
      }

      // Auto-AFK is independent from PC Protection. Focus/open/blur/activity
      // updates are useful to the AFK clock whenever Auto-AFK itself is on.
      if (settings.autoAfkEnabled || settings.lowMemoryProtectionEnabled) {
        await markAutoAfkActivity(tabId);
      }
      if (settings.lowMemoryProtectionEnabled) scheduleLowMemoryProtectionScan(350);
      sendResponse({ ok: true });
    })().catch(error => {
      dsqBackgroundTaskFailed("activity-message", error);
      try { sendResponse({ ok: false, error: "Activity update unavailable" }); } catch {}
    });
    return true;
  }

  if (message?.type === "DS_AUTO_AFK_DISCARD_NOW") {
    // Only the extension Options page may explicitly bypass the idle threshold.
    if (sender.id !== chrome.runtime.id || String(sender.url || "").split(/[?#]/)[0] !== chrome.runtime.getURL("options.html")) {
      sendResponse({ok:false,error:"Manual discard is available from QoL Settings only."}); return false;
    }
    runAutoAfkScan({manual:true}).then(summary => sendResponse({ok:!summary.busy,summary,error:summary.busy?"Cleanup is already running; try again shortly.":""}))
      .catch(() => sendResponse({ok:false,error:"Manual discard failed."}));
    return true;
  }
  if (message?.type === "DS_AUTO_AFK_RUN_NOW") {
    runAutoAfkScan()
      .then(summary => sendResponse({ ok: true, summary }))
      .catch(error => sendResponse({ ok: false, error: error?.message || String(error) }));
    return true;
  }


  if (message?.type === "DS_DUPLICATE_TABS_RUN_NOW") {
    queueDuplicateTabScan({ focusExisting: false })
      .then(summary => sendResponse({ ok: true, summary }))
      .catch(error => sendResponse({ ok: false, error: error?.message || String(error) }));
    return true;
  }

  if (message?.type === "DS_TAB_DIAGNOSTIC_COLLECT") {
    collectOpenSpicyChatTabDiagnostic()
      .then(report => sendResponse({ ok: true, report }))
      .catch(error => sendResponse({ ok: false, error: error?.message || String(error) }));
    return true;
  }

  if (message?.type === "DS_TAB_DIAGNOSTIC_ENRICH_ONE") {
    enrichOpenBotMetadata(message.botId, { force: !!message.force })
      .then(result => sendResponse(result))
      .catch(error => sendResponse({ ok: false, error: error?.message || String(error) }));
    return true;
  }

  if (message?.type === "DS_TAB_DIAGNOSTIC_WORKER_CLOSE") {
    closeTabCleanupWorker()
      .then(result => sendResponse(result))
      .catch(error => sendResponse({ ok: false, error: error?.message || String(error) }));
    return true;
  }

  if (message?.type === "DS_TAB_DIAGNOSTIC_WORKER_FOCUS") {
    focusTabCleanupWorker()
      .then(result => sendResponse(result))
      .catch(error => sendResponse({ ok: false, error: error?.message || String(error) }));
    return true;
  }

  if (message?.type === "DS_TAB_SESSION_REOPEN") {
    reopenTabSessionItems(message.items, String(message.mode || "current"))
      .then(summary => sendResponse({ ok: true, summary }))
      .catch(error => sendResponse({ ok: false, error: error?.message || String(error) }));
    return true;
  }

  if (message?.type === "DS_TAB_SESSION_MATCH_OPEN") {
    matchOpenTabSessionItems(message.items, message.protectPinned !== false)
      .then(summary => sendResponse({ ok: true, ...summary }))
      .catch(error => sendResponse({ ok: false, error: error?.message || String(error) }));
    return true;
  }

  if (message?.type === "DS_TAB_SESSION_CLOSE_MATCHES") {
    closeMatchedTabSessionItems(message.matches, message.protectPinned !== false)
      .then(summary => sendResponse({ ok: true, summary }))
      .catch(error => sendResponse({ ok: false, error: error?.message || String(error) }));
    return true;
  }

  if (message?.type === "DS_OPTIONS_OPEN_COMMAND_PALETTE" || message?.type === "DS_OPTIONS_CLEAR_COMMAND_PALETTE") {
    getOptionsSourceTab().then(tab => {
      if (!tab?.id) { sendResponse({ ok: false, error: "No open SpicyChat source tab found." }); return; }
      const type = message.type === "DS_OPTIONS_OPEN_COMMAND_PALETTE" ? "DS_OPEN_COMMAND_PALETTE" : "DS_CLEAR_COMMAND_PALETTE_HISTORY";
      chrome.tabs.sendMessage(tab.id, { type, query: String(message.query || "") }, response => {
        if (chrome.runtime.lastError) sendResponse({ ok: false, error: chrome.runtime.lastError.message || "Could not reach the SpicyChat tab." });
        else sendResponse(response || { ok: true });
      });
    });
    return true;
  }

  if (message?.type === "DS_OPTIONS_GET_QUICK_PANEL_TAB_STATE") {
    relayQuickPanelStateToOptions({ type: "DS_GET_QUICK_PANEL_TAB_STATE" })
      .then(sendResponse);
    return true;
  }

  if (message?.type === "DS_OPTIONS_SET_QUICK_PANEL_TAB_STATE") {
    relayQuickPanelStateToOptions({
      type: "DS_SET_QUICK_PANEL_TAB_STATE",
      enabled: !!message.enabled
    }).then(sendResponse);
    return true;
  }


  if (message?.type === "DS_GET_SPICYCHAT_TAB_SUMMARY") {
    getSpicyChatTabSummary()
      .then(summary => sendResponse({ ok: true, summary }))
      .catch(error => sendResponse({ ok: false, summary: null, error: String(error?.message || error || "") }));
    return true;
  }

  if (message?.type === "DSQ_STATS_DIAGNOSTIC") {
    if (sender.id !== chrome.runtime.id || String(sender.url||"").split(/[?#]/)[0] !== chrome.runtime.getURL("your-stats.html")) { sendResponse({ok:false}); return false; }
    const kinds = ['account','dashboard','import-progress','import-finished','scan-finished','scan-progress','storage','rp-analysis'];
    if (!kinds.includes(message.kind)) { sendResponse({ok:false}); return false; }
    const allowed = ['ok','changedAccount','durationMs','conversations','records','processed','stored','duplicate','older','conflict','complete','partial','failed','fileIndex','fileCount','bots','visited','skipped','cancelled','checkpoint','requests','accountCheckFailed','connectionLost','analysisMs','checkpointMs','processedPages','reusedPages','cancelledPages'];
    const meta = {};
    for (const k of allowed) { const v=message.meta?.[k]; if (typeof v === 'boolean' || (Number.isFinite(v) && v>=0 && v<=1e12)) meta[k]=v; }
    try { qolBackgroundTrace('your-stats-'+message.kind,'your-stats',meta); } catch {}
    chrome.storage.local.set({['dsqStatsDiagnosticV1:'+message.kind]:{at:Date.now(),...meta}}).then(()=>sendResponse({ok:true}),()=>sendResponse({ok:false}));
    return true;
  }

  if (message?.type === "DS_GET_DIAGNOSTIC_CONTEXT") {
    getReachableDiagnosticContext().then(sendResponse).catch(() => sendResponse({ ok: false, runtimeAvailable: false, url: "", title: "", pageDiagnostics: null }));
    return true;
  }

  if (message?.type === "DS_RECOVER_OPTIONS_SOURCE_PAGE" || message?.type === "DS_CLEAR_PAGE_RUNTIME_LOG") {
    getOptionsSourceTab().then(tab => {
      if (!tab?.id) {
        sendResponse({ ok: false, error: "No open SpicyChat tab found." });
        return;
      }
      const pageType = message.type === "DS_CLEAR_PAGE_RUNTIME_LOG" ? "DS_CLEAR_RUNTIME_LOG" : "DS_RECOVER_CURRENT_PAGE";
      try {
        chrome.tabs.sendMessage(tab.id, { type: pageType }, response => {
          if (chrome.runtime.lastError) {
            if (message.type === "DS_RECOVER_OPTIONS_SOURCE_PAGE") {
              sendResponse({ ok: false, error: "Runtime unavailable. Open a fresh SpicyChat tab or refresh the affected tab manually after saving drafts and finishing operations." });
              return;
            }
            sendResponse({ ok: false, error: chrome.runtime.lastError.message || "Could not reach the SpicyChat tab." });
            return;
          }
          sendResponse({ ok: response?.ok !== false, ...(response || {}) });
        });
      } catch (error) {
        sendResponse({ ok: false, error: error?.message || String(error) });
      }
    });
    return true;
  }

  if (message?.type === "DS_OPEN_SCT_ASSOCIATION_LOOKUP") {
    (async()=>{
      const routes={chatbot:"chatbots",lorebook:"lorebooks",rulebook:"rulebooks",group:"groups"};
      const kind=message.kind,id=message.nativeId;
      if(sender.id!==chrome.runtime.id||sender.frameId!==0||!Object.hasOwn(routes,kind)||typeof id!=="string"||!DS_REPORT_UUID.test(id))return {ok:false};
      const u=new URL(sender.url||"");
      if(u.protocol!=="https:"||!["spicychat.ai","www.spicychat.ai"].includes(u.hostname)||!new RegExp("^/(?:[a-z]{2}(?:-[a-z]{2})?/)?my-creations/"+routes[kind]+"/?$","i").test(u.pathname))return {ok:false};
      const stored=await dsReportStorageCall("get","settings");
      if(stored.settings?.enabled!==true||stored.settings?.showSctAssociationLookup!==true)return {ok:false};
      const url=chrome.runtime.getURL("sct-lookup.html#"+kind+":"+id.toLowerCase());
      return await new Promise(resolve=>chrome.tabs.create({url},tab=>resolve({ok:!!tab&&!chrome.runtime.lastError})));
    })().then(sendResponse,()=>sendResponse({ok:false}));
    return true;
  }

  if (message?.type === "DS_OPEN_OPTIONS_CHANGELOG") {
    chrome.tabs.create({ url: chrome.runtime.getURL("options.html#changelog") }, tab => {
      sendResponse({ ok: !!tab && !chrome.runtime.lastError });
    });
    return true;
  }

  if (message?.type === "DS_OPEN_OPTIONS_FROM_POPUP") {
    rememberOptionsSourceTab(Number(message.tabId)).catch(() => {});
    chrome.runtime.openOptionsPage(() => {
      sendResponse({ ok: !chrome.runtime.lastError });
    });
    return true;
  }

  if (message?.type === "DS_OPEN_OPTIONS_TARGET") {
    const sourceTabId = Number(message.tabId || tabId || 0);
    rememberOptionsSourceTab(sourceTabId).catch(() => {});
    const target = String(message.target || "general").replace(/[^a-z0-9-]/gi, "") || "general";
    const query = String(message.query || "").trim().slice(0, 180);
    const url = chrome.runtime.getURL(`options.html${query ? `?search=${encodeURIComponent(query)}` : ""}#${target}`);
    chrome.tabs.create({ url }, created => {
      if (created && !chrome.runtime.lastError) {
        sendResponse({ ok: true });
        return;
      }
      chrome.runtime.openOptionsPage(() => sendResponse({ ok: !chrome.runtime.lastError }));
    });
    return true;
  }

  if (message?.type === "DS_OPEN_OPTIONS") {
    rememberOptionsSourceTab(tabId).catch(() => {});
    const url = chrome.runtime.getURL("options.html#general");
    chrome.tabs.create({ url }, created => {
      if (created && !chrome.runtime.lastError) { sendResponse({ ok: true }); return; }
      chrome.runtime.openOptionsPage(() => sendResponse({ ok: !chrome.runtime.lastError }));
    });
    return true;
  }

  if (message?.type === "DS_CLOSE_CURRENT_TAB") {
    if (!tabId) {
      sendResponse({ ok: false });
      return false;
    }

    tabsRemove(tabId).then(sendResponse).catch(() => sendResponse({ ok: false, error: "Could not close tab" }));

    return true;
  }

  if (message?.type === "DS_BACKGROUND_JOB_ACQUIRE") {
    acquireBackgroundJob(message.jobType, {
      ownerTabId: tabId,
      detail: message.detail,
      maxHoldMs: message.maxHoldMs
    }).then(sendResponse).catch(error => sendResponse({ ok: false, error: error?.message || String(error) }));
    return true;
  }

  if (message?.type === "DS_BACKGROUND_JOB_RELEASE") {
    sendResponse({ ok: releaseBackgroundJob(message.leaseId) });
    return false;
  }

  if (message?.type === "DS_QUICK_LESS_LIKE_CLIENT_TIMING" || message?.type === "DS_QUICK_LESS_LIKE_RUN_TIMING") {
    const targetTabId = Number(message?.feedbackTabId || message?.tabId || 0);
    if (!targetTabId) {
      sendResponse({ ok: false, status: "missing-target-tab" });
      return false;
    }
    const forwardType = message.type === "DS_QUICK_LESS_LIKE_RUN_TIMING"
      ? "DS_QUICK_LESS_LIKE_RUN_TIMING"
      : "DS_QUICK_LESS_LIKE_TIMING";
    tabsSendMessage(targetTabId, {
      type: forwardType,
      botId: String(message?.botId || ""),
      runId: String(message?.runId || ""),
      phase: String(message?.phase || ""),
      timing: message?.timing && typeof message.timing === "object" ? message.timing : {},
      meta: message?.meta && typeof message.meta === "object" ? message.meta : {}
    }).then(response => sendResponse({ ok: !!response?.ok, response })).catch(error => sendResponse({ ok: false, error: error?.message || String(error) }));
    return true;
  }

  if (message?.type === "DS_LOAD_ALL_CHATS_START") {
    scheduleLoadStep(tabId);
    sendResponse({ ok: true });
    return false;
  }

  if (message?.type === "DS_LOAD_ALL_CHATS_STOP") {
    stopLoader(tabId);
    sendResponse({ ok: true });
    return false;
  }

  if (message?.type === "DS_LOAD_ALL_CHATS_RESCHEDULE") {
    scheduleLoadStep(tabId);
    sendResponse({ ok: true });
    return false;
  }

  if (message?.type === "DS_LOAD_ALL_CHATS_DONE") {
    stopLoader(tabId);
    sendResponse({ ok: true });
    return false;
  }

  return false;
});
}


// Explicit-user-action image downloader. Never runs on chat startup.
function dsqSafeBackgroundImageUrl(raw) {
  try {
    const u = new URL(String(raw || "").trim());
    if (u.protocol !== "https:" || u.username || u.password || u.href.length > 2048) return "";
    if (!u.hostname || /^(localhost|.*\.localhost|127\.|0\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|::1$)/i.test(u.hostname)) return "";
    return u.href;
  } catch { return ""; }
}

function dsqBgOriginPattern(url) {
  const u = new URL(url);
  return `${u.protocol}//${u.hostname}/*`;
}

function dsqBgHasOrigin(origin) {
  return new Promise(resolve => {
    try {
      chrome.permissions.contains({ origins: [origin] }, ok => resolve(!chrome.runtime.lastError && !!ok));
    } catch { resolve(false); }
  });
}

function dsqBgRequestOrigin(origin) {
  return new Promise(resolve => {
    try {
      chrome.permissions.request({ origins: [origin] }, ok => {
        const error = chrome.runtime.lastError?.message || "";
        resolve({ ok: !!ok && !error, error: error || (ok ? "" : "Image host permission wasn't granted.") });
      });
    } catch (error) { resolve({ ok: false, error: error?.message || String(error) }); }
  });
}

async function dsqFetchBackgroundImage(raw) {
  const url = dsqSafeBackgroundImageUrl(raw);
  if (!url) return { ok: false, error: "Enter a public HTTPS image URL." };
  const origin = dsqBgOriginPattern(url);
  if (!await dsqBgHasOrigin(origin)) return { ok: false, requiresPermission: true, origin };
  const cap = 8 * 1024 * 1024;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 18000);
  try {
    const response = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer", redirect: "follow", signal: controller.signal, cache: "no-store", headers: { Accept: "image/avif,image/webp,image/png,image/jpeg,image/gif,image/bmp" } });
    if (!response.ok) return { ok: false, error: `Image URL returned HTTP ${response.status}.` };
    if (!dsqSafeBackgroundImageUrl(response.url)) return { ok: false, error: "Image redirected to an unsupported URL." };
    if (!await dsqBgHasOrigin(dsqBgOriginPattern(response.url))) return { ok: false, error: "The image redirected to a host that hasn't been permitted." };
    const type = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    const allowed = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif", "image/bmp"]);
    if (!allowed.has(type)) return { ok: false, error: `The URL returned ${type || "unknown content"}, not a supported image.` };
    if (Number(response.headers.get("content-length") || 0) > cap) return { ok: false, error: "Image exceeds the 8 MB limit." };
    const reader = response.body?.getReader();
    if (!reader) return { ok: false, error: "The server didn't provide a readable image." };
    const chunks = []; let size = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > cap) { await reader.cancel().catch(() => {}); return { ok: false, error: "Image exceeds the 8 MB limit." }; }
      chunks.push(value);
    }
    if (!size) return { ok: false, error: "The image was empty." };
    const combined = new Uint8Array(size); let offset = 0;
    for (const chunk of chunks) { combined.set(chunk, offset); offset += chunk.byteLength; }
    let binary = ""; for (let i = 0; i < combined.length; i += 0x8000) binary += String.fromCharCode(...combined.subarray(i, i + 0x8000));
    const name = new URL(url).pathname.split("/").pop()?.slice(0, 120) || "Background from URL";
    return { ok: true, dataUrl: `data:${type};base64,${btoa(binary)}`, name, sourceUrl: url };
  } catch (error) {
    return { ok: false, error: error?.name === "AbortError" ? "Image download timed out." : (error?.message || "Image download failed.") };
  } finally { clearTimeout(timer); }
}
