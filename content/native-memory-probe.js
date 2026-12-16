// v0.2.57 opt-in, read-only Memory quality experiment; no page DOM scanner.
// Uses existing generation-metadata completion events. 15 normal successful
// exchanges by default (configurable), cooldown, no concurrent GETs, and no data transmitted to QoL logs.
if (!window.__DSQ_TAB_GATE__?.paused) (()=>{
  'use strict';
  const canStart=()=>window.DSQAndroidLifecycle?.canStart()!==false;
  const SOURCE='spicychat-qol-generation-metadata';
  const UUID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
  const JWT=/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
  const validToken=t=>{
    if(typeof t!=='string'||t.length>12000||!JWT.test(t))return false;
    try{const segment=t.split('.')[1].replace(/-/g,'+').replace(/_/g,'/');
      const claims=JSON.parse(atob(segment.padEnd(Math.ceil(segment.length/4)*4,'=')));
      return Number(claims.exp||0)*1000>Date.now()+30000;
    }catch{return false;}
  };
  let enabled=false,showCount=false,route='',count=0,busy=false,lastCheck=0,blockedUntil=0,sequence=0,everyReplies=15;
  const normalizedCadence=value=>[5,10,15,20,30].includes(Number(value))?Number(value):15;
  const settingKey='dsSettingV1:nativeMemoryQualityProbe', cadenceKey='dsSettingV1:nativeMemoryProbeEveryReplies', countKey='dsSettingV1:showSavedMemoryIndicator';
  const watchKeys=['settings','dsSettingV1:enabled',settingKey,cadenceKey,countKey];
  let settingsEpoch=0;
  function reloadSettings(){
    const epoch=++settingsEpoch;
    chrome.storage.local.get(watchKeys,r=>{
      if(epoch!==settingsEpoch||chrome.runtime.lastError)return;
      const global=(r['dsSettingV1:enabled']??r.settings?.enabled)!==false;
      const nextQuality=global&&(r[settingKey]??r.settings?.nativeMemoryQualityProbe)===true;
      const nextCount=global&&(r[countKey]??r.settings?.showSavedMemoryIndicator)===true;
      if(enabled!==nextQuality||showCount!==nextCount){++sequence;count=0;}
      enabled=nextQuality;showCount=nextCount;everyReplies=normalizedCadence(r[cadenceKey]??r.settings?.nativeMemoryProbeEveryReplies);
      if(!showCount)removeMemoryIndicator();else paintMemoryIndicator();
    });
  }
  chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&watchKeys.some(key=>Object.hasOwn(changes,key)))reloadSettings();});

  const tokenFromStorage=store=>{
    try{for(let i=0;i<store.length;i++){
      const text=store.getItem(store.key(i))||'';
      if(text.length>1000000)continue;
      if(text.length<12000&&validToken(text))return text;
      if(text.startsWith('{')&&text.length<1000000){try{
        const obj=JSON.parse(text),list=[obj, obj?.stsTokenManager,obj?.stsTokenManager?.accessToken,obj?.accessToken,obj?.user,obj?.user?.stsTokenManager];
        for(const x of list){const t=typeof x==='string'?x:x?.accessToken||x?.idToken;if(validToken(t||''))return t;}
      }catch{}}
    }}catch{}return '';
  };
  const MEMORY_AUTH_REQUEST='ds-qol-native-memory-auth-request-v1';
  const MEMORY_AUTH_RESPONSE='ds-qol-native-memory-auth-response-v1';
  let lastSuccessfulCheck=0;
  // Exactly one scoped request for the active conversation; no bearer token
  // goes into extension storage, page attributes, support reports or logs.
  async function getCapturedAuth(conversationId){
    const match=/^\/chat\/([0-9a-f-]{36})\/([0-9a-f-]{36})\/?$/i.exec(location.pathname);
    if(!match||match[2].toLowerCase()!==conversationId)return '';
    try{window.DSCardTokenBridgeLoader?.ensure?.();}catch{}
    const requestId='mem-'+crypto.randomUUID().replace(/-/g,'');
    return new Promise(resolve=>{
      let finished=false;
      const finish=value=>{
        if(finished)return;finished=true;clearTimeout(timer);
        window.removeEventListener(MEMORY_AUTH_RESPONSE,onResponse);
        window.removeEventListener('ds-qol-card-token-auth-captured-v1',onCaptured);
        resolve(value);
      };
      const onResponse=event=>{
        const data=event?.detail||{};
        if(data.requestId!==requestId||data.conversationId!==conversationId)return;
        finish(validToken(data.token)?data.token:'');
      };
      // SpicyChat may capture its token shortly after the bridge initializes.
      // One re-dispatch on the genuine auth-capture signal is enough.
      let resent=false;
      const onCaptured=event=>{
        if(resent||!event?.detail?.hasAuth)return;
        resent=true;dispatch();
      };
      const dispatch=()=>{try{window.dispatchEvent(new CustomEvent(MEMORY_AUTH_REQUEST,{
        detail:{requestId,conversationId}
      }));}catch{}};
      const timer=setTimeout(()=>finish(''),2200);
      window.addEventListener(MEMORY_AUTH_RESPONSE,onResponse);
      window.addEventListener('ds-qol-card-token-auth-captured-v1',onCaptured);
      dispatch();
    });
  }
  async function getAuth(){
    let token=tokenFromStorage(localStorage)||tokenFromStorage(sessionStorage);
    if(token)return token;
    if(!indexedDB||typeof indexedDB.databases!=='function')return '';
    try{
      if(!(await indexedDB.databases()).some(db=>db.name==='firebaseLocalStorageDb'))return '';
      const db=await new Promise(resolve=>{const req=indexedDB.open('firebaseLocalStorageDb');req.onsuccess=()=>resolve(req.result);req.onerror=()=>resolve(null);});
      if(!db)return '';
      try{
        if(!db.objectStoreNames.contains('firebaseLocalStorage'))return '';
        const rows=await new Promise(resolve=>{const r=db.transaction('firebaseLocalStorage','readonly').objectStore('firebaseLocalStorage').getAll();r.onsuccess=()=>resolve(r.result||[]);r.onerror=()=>resolve([]);});
        for(const row of rows){const v=row?.value||row;token=v?.stsTokenManager?.accessToken||v?.accessToken||v?._tokenResponse?.idToken||'';if(validToken(token))return token;}
      }finally{db.close();}
    }catch{}
    return '';
  }
  const MEMORY_INDICATOR_ID='ds-saved-memory-indicator';
  let lastObservation=null,lastAttempt=null;
  const capability=op=>window.DragonScriptQoL?.sharedRuntimeCapability?.(op)===true;
  const currentAuthStamp=()=>document.documentElement?.getAttribute('data-ds-card-token-main-auth')==='1'?document.documentElement.getAttribute('data-ds-card-token-main-auth-at')||'':'';
  function clearUnmatchedObservation(id){const auth=currentAuthStamp();if(lastObservation&&(lastObservation.conversationId!==id||!auth||lastObservation.authStamp!==auth))lastObservation=null;if(lastAttempt&&(lastAttempt.conversationId!==id||lastAttempt.authStamp!==auth))lastAttempt=null;}
  function activeConversation(){return /^\/chat\/([0-9a-f-]{36})\/([0-9a-f-]{36})\/?$/i.exec(location.pathname)?.[2]?.toLowerCase()||'';}
  function removeMemoryIndicator(){document.getElementById(MEMORY_INDICATOR_ID)?.remove();}
  function paintMemoryIndicator(){
    const DS=window.DragonScriptQoL,id=activeConversation();
    if(!showCount||!UUID.test(id)||DS?.isQolPausedForTab?.()||DS?.isQolWorkerTab?.()){removeMemoryIndicator();return;}
    if(document.hidden)return;
    clearUnmatchedObservation(id);
    const composer=document.querySelector('[data-testid="ChatV2MessageBox"]');
    if(!composer?.parentElement||composer.closest('[inert],[aria-hidden="true"]')){removeMemoryIndicator();return;}
    let panel=document.getElementById(MEMORY_INDICATOR_ID);
    if(!panel){
      panel=document.createElement('details');panel.id=MEMORY_INDICATOR_ID;panel.dataset.dsOwned='1';
      const label=document.createElement('summary');label.style.cursor='pointer';
      const description=document.createElement('div');description.dataset.memoryDescription='1';description.style.whiteSpace='pre-line';
      const button=document.createElement('button');button.type='button';button.textContent='Refresh saved Memories';
      button.addEventListener('click',async e=>{if(!e.isTrusted)return;const routeAtClick=activeConversation(),status=panel.querySelector('[role="status"]');status.textContent='Checking…';const result=await startManualCheck(true);if(!panel.isConnected||routeAtClick!==activeConversation())return;status.textContent=result.ok?(lastObservation?'':'Complete check: '+result.count+' saved Memories (not retained without a live auth marker).'):'Check: '+result.status;});
      const status=document.createElement('span');status.setAttribute('role','status');
      panel.append(label,description,button,status);
      Object.assign(panel.style,{fontSize:'12px',padding:'3px 8px',border:'1px solid currentColor',borderRadius:'6px',margin:'2px 0',maxWidth:'100%',overflowWrap:'anywhere'});
      Object.assign(button.style,{font:'inherit',border:'1px solid currentColor',borderRadius:'4px',padding:'2px 5px',margin:'5px'});
    }
    const observed=lastObservation?.conversationId===id?lastObservation:null;
    const attempt=lastAttempt?.conversationId===id?lastAttempt:null;
    const age=observed?Math.max(0,Math.floor((Date.now()-observed.checkedAt)/60000)):null;
    const stale=age!==null&&age>=30;
    const summary=observed?`Saved Memories: ${observed.count}${stale?' (older check)':''}`:
      attempt?.observedCount>0?`Saved Memories: ≥${attempt.observedCount} (partial)`:'Saved Memories: unknown';
    const parts=[observed?`Retrieved ${observed.count} saved Memories; pagination ended.`:'No complete observation for this conversation.',
      observed?`Last successful observation: ${new Date(observed.checkedAt).toLocaleString()} (${age} min ago).`:'',
      observed?.savedTokenEstimate!=null?`Estimated saved text tokens: ~${observed.savedTokenEstimate.toLocaleString()}.`:'Saved text token estimate unavailable.',
      observed?.comparisonAvailable?`Changes since previous complete read: +${observed.added} / -${observed.removed} / ~${observed.updated}.`:observed&&enabled?'Quality comparison unavailable or initial baseline.':'',
      !capability('savedMemoryCount')?'Saved Memory count is unavailable on this runtime.':'',
      attempt&&!attempt.ok?`Last attempt: ${attempt.status}${attempt.observedCount?` (${attempt.observedCount} observed; incomplete)`:''}.`:'',
      'Saved capacity, pin/origin breakdown and generation-specific recalled Memories are unavailable. This is not inference context usage.',
      !enabled?'Count-only mode: manual refresh; no automatic Memory requests.':'Uses the existing opted-in Memory check cadence.'].filter(Boolean).join('\n');
    const label=panel.querySelector('summary');if(label.textContent!==summary)label.textContent=summary;
    if(label.title!==parts)label.title=parts;
    const desc=panel.querySelector('[data-memory-description]');if(desc.textContent!==parts)desc.textContent=parts;
    const button=panel.querySelector('button');const unavailable=busy||!capability('savedMemoryCount');if(button.disabled!==unavailable)button.disabled=unavailable;
    if(panel.parentElement!==composer.parentElement||panel.nextElementSibling!==composer)composer.before(panel);
  }
  function startManualCheck(awaitResult=false){
    const id=activeConversation();
    if(!canStart()||document.hidden)return {ok:false,status:'foreground-tab-required'};
    if(!enabled&&!showCount)return {ok:false,status:'monitor-disabled'};
    if(!capability('savedMemoryCount'))return {ok:false,status:'unsupported-runtime-capability'};
    if(!UUID.test(id))return {ok:false,status:'open-a-chat'};
    if(busy)return {ok:false,status:'already-checking'};
    if(route!==id){route=id;count=0;lastCheck=0;blockedUntil=0;lastSuccessfulCheck=0;++sequence;}
    if(Date.now()<blockedUntil||Date.now()-lastCheck<60000)return {ok:false,status:'cooldown',nextCheckAt:Math.max(blockedUntil,lastCheck+60000)};
    count=0;const job=check(id);paintMemoryIndicator();return awaitResult?job.then(result=>result||{ok:false,status:'session-changed'}):{ok:true,status:'started'};
  }
  window.DragonScriptQoL ||= {};
  window.DragonScriptQoL.applySavedMemoryIndicator=paintMemoryIndicator;
  window.DragonScriptQoL.removeSavedMemoryIndicator=removeMemoryIndicator;

  let activeAttemptAt = 0;
  function traceProbe(event, result = {}) {
    const DS = window.DragonScriptQoL;
    if (!DS?.isDiagnosticTraceActive?.("normal")) return;
    // Explicit whitelist: never serialize response objects, raw memory data,
    // conversation identifiers, tokens, stored hashes, or request URLs.
    const allowedStatuses = new Set([
      "auth-not-ready", "auth-rejected", "invalid-chat-or-auth", "access-denied",
      "cooldown", "already-checking", "rate-limited", "server-unavailable",
      "http-failed", "unknown-response-shape", "memory-list-too-large",
      "baseline-storage-error", "extension-error", "timeout", "request-error",
      "unexpected-error", "attempted", "succeeded", "unchanged", "baseline"
    ]);
    const status = result.ok ? (result.baseline ? "baseline" : (result.changed ? "succeeded" : "unchanged")) :
      (allowedStatuses.has(result.status) ? result.status : "request-error");
    DS.diagEvent?.("native-memory-probe", event, {
      status, ok: !!result.ok, httpStatus: Number(result.httpStatus || 0),
      durationMs: Math.max(0, Date.now() - activeAttemptAt),
      baseline: !!result.baseline, unchanged: !!result.ok && !result.baseline && !result.changed,
      added: Number(result.added || 0), removed: Number(result.removed || 0),
      updated: Number(result.updated || 0)
    });
  }
  function publish(result,authStamp=currentAuthStamp()){
    if(route!==activeConversation()||authStamp!==currentAuthStamp())return null;
    const metadata={checkedAt:Date.now(),...result};
    // Results remain document-local and require a matching observed auth
    // session to be retained in the chat UI. A direct manual result is still
    // returned to its caller if storage-fallback auth had no live marker.
    if(authStamp){lastAttempt={...metadata,conversationId:route,authStamp};if(result.ok&&result.paginationComplete)lastObservation=lastAttempt;}
    traceProbe(result.ok ? "check-succeeded" : "check-failed", result);
    paintMemoryIndicator();return metadata;
  }
  async function check(id){
    if(!canStart()||!capability('savedMemoryCount'))return;
    const ownership=window.DSQAndroidLifecycle?.capture();
    const current=()=>window.DSQAndroidLifecycle?.current(ownership)!==false;
    const signal=++sequence;busy=true;lastCheck=Date.now();activeAttemptAt=lastCheck;
    traceProbe("check-attempted", {status:"attempted"});
    try{
      // Prefer SpicyChat's live captured login (also used by the Archive
      // bridge); browser storage is only a fallback for older site sessions.
      const captured=await getCapturedAuth(id);
      const token=captured||await getAuth();
      if(!current()||(!enabled&&!showCount)||signal!==sequence||route!==id||activeConversation()!==id)return;
      if(!token){blockedUntil=Date.now()+60000;return publish({ok:false,status:'auth-not-ready',
        authSource:'unavailable',nextCheckAt:blockedUntil,lastSuccessfulCheck});}
      const authStamp=currentAuthStamp();
      const response=await new Promise(resolve=>chrome.runtime.sendMessage({
        type:'DS_NATIVE_MEMORY_PROBE',conversationId:id,authToken:token,qualityRequested:enabled&&capability('savedMemoryQuality'),
        appVersion:document.querySelector('meta[name="app-version"]')?.content||''
      },r=>resolve(chrome.runtime.lastError?{ok:false,status:'extension-error'}:r)));
      if(!current()||(!enabled&&!showCount)||signal!==sequence||route!==id||activeConversation()!==id||authStamp!==currentAuthStamp())return;
      const retryAfterMs=Math.max(0,Math.min(1800000,Number(response?.retryAfterMs)||0));
      if(retryAfterMs)blockedUntil=Math.max(blockedUntil,Date.now()+retryAfterMs);
      else if(response?.status==='auth-rejected'||response?.status==='invalid-chat-or-auth')blockedUntil=Date.now()+300000;
      const complete=response?.ok===true&&response?.paginationComplete===true&&Number.isSafeInteger(response.count)&&response.count>=0;
      if(complete)lastSuccessfulCheck=Date.now();
      const compared=complete&&enabled&&capability('savedMemoryQuality')&&response?.comparisonAvailable===true;
      return publish({
        checkedAt:Date.now(),ok:complete,status:response?.status||'',
        authSource:captured?'captured-session':'browser-storage',lastSuccessfulCheck,
        httpStatus:Number(response?.httpStatus)||0,nextCheckAt:blockedUntil||0,
        baseline:response?.baseline===true,changed:compared?response?.changed===true:null,comparisonAvailable:compared,comparisonStatus:response?.comparisonStatus||'unavailable',
        count:complete?response.count:null,added:compared&&Number.isSafeInteger(response.added)?response.added:null,
        removed:compared&&Number.isSafeInteger(response.removed)?response.removed:null,updated:compared&&Number.isSafeInteger(response.updated)?response.updated:null,
        quality:enabled&&capability('savedMemoryQuality')&&response?.quality?Object.fromEntries(['empty','veryShort','long','overNativeLimit','exactDuplicateTexts','uncertain','ambiguousReference','unstructured','possibleConflicts'].filter(k=>Number.isSafeInteger(response.quality[k])&&response.quality[k]>=0).map(k=>[k,response.quality[k]])):null,
        paginationComplete:complete,
        observedCount:Number.isSafeInteger(response?.observedCount)&&response.observedCount>=0?response.observedCount:0,
        savedTokenEstimate:Number.isSafeInteger(response?.savedTokenEstimate)&&response.savedTokenEstimate>=0?response.savedTokenEstimate:null
      },authStamp);
    }catch{if(current()&&signal===sequence&&route===id&&activeConversation()===id)return publish({ok:false,status:'unexpected-error',lastSuccessfulCheck});}
    finally{busy=false;paintMemoryIndicator();}
  }
  // One explicit user-triggered check; no background interval or scanning.
  // Preserve the same cooldown, auth, route and failure backoff protections.
  chrome.runtime.onMessage.addListener((message,_sender,sendResponse)=>{
    if(message?.type!=='DSQ_NATIVE_MEMORY_CHECK_NOW')return;
    const result=startManualCheck(message.awaitResult===true);
    if(result?.then){result.then(sendResponse,()=>sendResponse({ok:false,status:'unexpected-error'}));return true;}
    sendResponse(result);return false;
  });
  window.addEventListener('message',event=>{
    if(!canStart()||document.hidden||!enabled||!capability('savedMemoryQuality')||!capability('savedMemoryCount')||Date.now()<blockedUntil||event.source!==window||event.origin!==location.origin||
       event.data?.source!==SOURCE||event.data?.type!=='DSQ_NEW_GENERATION')return;
    const m=event.data.payload||{};
    if(m.continued||m.alternativeMessageId||m.isAlternative)return;
    const path=location.pathname.match(/^\/chat\/([0-9a-f-]{36})\/([0-9a-f-]{36})(?:\/|$)/i);
    if(!path||!UUID.test(m.conversationId||''))return;
    const id=path[2].toLowerCase();if(id!==String(m.conversationId).toLowerCase())return;
    if(route!==id){route=id;count=0;lastCheck=0;blockedUntil=0;lastSuccessfulCheck=0;++sequence;}
    count++;
    if(count<everyReplies||busy||Date.now()-lastCheck<60000)return;
    count=0;void check(id).catch(()=>{});
  });
  reloadSettings();
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)paintMemoryIndicator();});
})();
