// Explicit extension dashboard reads only. No background polling or writes.
(()=>{
  'use strict';
  // A paused or capability-pruned tab may not initialize core.js.
  const DS=window.DragonScriptQoL;
  if(window.__DSQ_TAB_GATE__?.paused || !DS?.state || window.__DSQ_STATS_NATIVE__ || DS.state.qolBackgroundWorker==='bot-backup')return;
  window.__DSQ_STATS_NATIVE__=true;
  chrome.runtime.onMessage.addListener((m,s,reply)=>{
    if(!['DSQ_YOUR_STATS_NATIVE','DSQ_YOUR_STATS_IDLE_NATIVE'].includes(m?.type))return;
    const idle=m.type==='DSQ_YOUR_STATS_IDLE_NATIVE';
    if(s.id!==chrome.runtime.id||(idle?(s.tab||s.url&&!s.url.startsWith(chrome.runtime.getURL(''))):(!s.url||!(s.url.split(/[?#]/)[0]===chrome.runtime.getURL('your-stats.html')||(['account','ready'].includes(m.action)&&s.url.split(/[?#]/)[0]===chrome.runtime.getURL('options.html'))))))return false;
    if(idle&&(DS.state?.chatExportLock?.active||DS.chatAutomationWorkObserved?.()||((m.manual!==true||m.action==='history')&&(DS.nativeGenerationActivityObserved?.()||(!document.hidden&&document.hasFocus?.()&&document.activeElement?.matches?.('textarea,input,[contenteditable=true]')))))){reply({ok:false,error:'Shared scanner paused during native activity'});return false;}
    if(idle&&!['ready','cachedAccount','account','list','history','favorites','favoritePage','collections','collectionMembers','botMetadata','personaMetadata'].includes(m.action))return false;
    if(DS?.canStartForegroundWork?.()===false || (idle && DS?.isNativeAndroidStorage?.())){reply({ok:false,error:'foreground-tab-required'});return false;}
    if(window.__DSQ_TAB_GATE__?.paused||DS?.state?.settings?.enabled!==true||DS?.isQolWorkerTab?.()){reply({ok:false,error:'QoL is paused or disabled in this tab.'});return false;}
    if(m.action==='ready'){
      // Only check local bridge readiness; never send an authenticated API request here.
      window.DSCardTokenBridgeLoader?.ensure?.();
      const root=document.documentElement;
      reply({ok:true,ready:root?.getAttribute('data-dsq-your-stats-bridge')==='1'&&root?.getAttribute('data-ds-card-token-main-auth')==='1',scannerVersion:root?.getAttribute('data-dsq-shared-scanner-bridge')==='2'?2:1,reader:root?.getAttribute('data-dsq-your-stats-bridge')==='1',auth:root?.getAttribute('data-ds-card-token-main-auth')==='1'});return false;
    }
    (async()=>{
      try{
        if(!['account','cachedAccount','list','history','quota','favorites','enableQuota','botMetadata','personaMetadata','favoritePage','collections','collectionMembers'].includes(m.action))throw Error('Unknown stats action.');
        if(m.action==='quota'||m.action==='enableQuota'){
          // Reuse the existing quota read path, never insert or estimate from historical messages.
          const identity=await request({action:'account'});
          if(!identity.ok||identity.id!==m.accountId)throw Error('Account changed. Reconnect.');
          if(m.action==='enableQuota'){if(await DS.saveSettingsPatch({dailyMessageLimitTrackerEnabled:true},{immediate:true})===false)throw Error('Could not save tracker setting');reply({ok:true});return;}
          if(DS.state?.settings?.dailyMessageLimitTrackerEnabled!==true)throw Error('Generation tracker is disabled in this tab.');
          const key=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('dsq-quota-account-v1:'+identity.id))),x=>x.toString(16).padStart(2,'0')).join('');
          chrome.runtime.sendMessage({type:'DS_GENERATION_QUOTA_RESEARCH',action:'summary',accountKey:key},r=>{if(chrome.runtime.lastError||!r?.ok)reply({ok:false,error:'Generation observations unavailable.'});else reply({ok:true,retained:r.retainedSuccess,success:r.success,failed:r.failed,unconfirmed:r.unconfirmed,recovered:r.recoveredSuccess||0,recoveryUnverified:r.recoveryUnverified||0,coverage:'partial'});});return;
        }
        const read=()=>request({action:m.action,accountId:m.accountId,botId:m.botId,conversationId:m.conversationId,cursor:m.cursor,collectionId:m.collectionId,idleRead:idle});
        if(navigator.locks?.request){
          const result=await navigator.locks.request('dsq-research-export-v1',{mode:'shared',ifAvailable:true},lock=>lock?read():{ok:false,error:'Research Export is active; statistics scanning can resume later.'});
          reply(result);
        }else if(idle)throw Error('Shared read lock unavailable; idle scan paused.');
        else reply(await read());
      }catch(e){reply({ok:false,error:String(e.message||e).slice(0,200)});}
    })();return true;
  });
  // Explicit local review account check; no new native transport.
  DS.readPrivateReviewAccount=async()=>{const read=()=>request({action:'account'});const r=navigator.locks?.request?await navigator.locks.request('dsq-research-export-v1',{mode:'shared',ifAvailable:true},lock=>lock?read():{ok:false,error:'Research Export is active. Try again after it finishes.'}):await read();if(!r?.ok)throw Error(r?.error||'Account unavailable');return r.id;};
  // One optional account verification only if the native reader has no current identity.
  DS.readPersonaHistoryAccount=async({cachedOnly=false}={})=>{const cached=await request({action:'cachedAccount'});if(cached?.ok)return cached.id;if(cachedOnly)return null;return DS.readPrivateReviewAccount();};
  const cloneUuid=v=>typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
  async function cloneScope(){
    if(document.documentElement?.getAttribute('data-dsq-your-stats-bridge')!=='1')return null;
    const id=await DS.readPersonaHistoryAccount({cachedOnly:true});
    if(!id)return null;
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('dsq-your-stats-native-account-v1:'+(cloneUuid(id)?id.toLowerCase():id)));
    return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
  }
  // Enable this passive observer only when the user explicitly selected deep
  // history for this device. No new Memory API calls are made.
  async function passiveMemoryGate(){
    try{const d=await DS.storageGet(['dsqIdleReadConfigV1','dsqScannerSyncConfigV1'],{strict:true}),cfg=d.dsqIdleReadConfigV1;
      const on=DS.state.settings?.enabled===true&&cfg?.history===true&&/^[a-f0-9]{64}$/.test(cfg.key||'')&&cfg.mode!=='disabled'&&!['receiver','off'].includes(d.dsqScannerSyncConfigV1?.role);
      if(on)document.documentElement?.setAttribute('data-dsq-passive-memory-evidence','1');else document.documentElement?.removeAttribute('data-dsq-passive-memory-evidence');
    }catch{document.documentElement?.removeAttribute('data-dsq-passive-memory-evidence');}
  }
  void passiveMemoryGate();
  chrome.storage?.onChanged?.addListener((changes,area)=>{if(area==='local'&&(changes.dsqIdleReadConfigV1||changes.settings||changes.dsqScannerSyncConfigV1))void passiveMemoryGate();});
  window.addEventListener('ds-qol-native-memory-evidence-v1',e=>{void(async()=>{
    const d=JSON.parse(e.detail),scope=await cloneScope();if(!scope||d.scope!==scope||!DS.state.settings?.enabled||!navigator.locks?.request||!cloneUuid(d.bot)||!cloneUuid(d.conversation)||!Number.isSafeInteger(d.at)||Math.abs(Date.now()-d.at)>30000||!['observed','auto','user','pinned'].every(k=>Number.isSafeInteger(d[k])&&d[k]>=0&&d[k]<=5000)||d.auto+d.user>d.observed||d.pinned>d.observed)return;
    const values=await DS.storageGet(['dsqIdleReadConfigV1','dsqScannerSyncConfigV1'],{strict:true}),cfg=values.dsqIdleReadConfigV1;if(cfg?.key!==scope||cfg.history!==true||cfg.mode==='disabled'||['receiver','off'].includes(values.dsqScannerSyncConfigV1?.role))return;
    const key='dsqNativeMemoryEvidenceV1:'+scope;
    await navigator.locks.request(key,async()=>{if(await cloneScope()!==scope)return;const prior=(await DS.storageGet([key],{strict:true}))[key];if(prior!==undefined&&prior?.version!==1)return;const rows={...(prior?.rows||{})},old=rows[d.conversation];if(old&&(old.bot!==d.bot||old.at>=d.at))return;
      rows[d.conversation]={bot:d.bot,at:d.at,observed:d.observed,auto:d.auto,user:d.user,pinned:d.pinned,coverage:'first-native-page'};
      await DS.storageSet({[key]:{version:1,rows:Object.fromEntries(Object.entries(rows).sort((a,b)=>b[1].at-a[1].at).slice(0,2000))}},{immediate:true});
    });
  })().catch(()=>{});});
  async function recordHistoryInvalidation(d){
    if(!DS.state.settings?.enabled||!navigator.locks?.request||!cloneUuid(d.bot)||!cloneUuid(d.conversation)||!Number.isSafeInteger(d.at)||Math.abs(Date.now()-d.at)>30000)return;
    const scope=await cloneScope();if(!scope||scope!==d.scope)return;
    const manualKey='dsqStatsHistoryTrackingV1:'+scope,rpKey='dsqRpConfigV1:'+scope;
    const config=await DS.storageGet(['dsqIdleReadConfigV1',manualKey,rpKey],{strict:true}),cfg=config.dsqIdleReadConfigV1,rp=config[rpKey];
    if(!(cfg?.key===scope&&cfg.history===true)&&config[manualKey]!==true&&!(rp?.enabled===true&&rp.history===true))return;
    const key='dsqHistoryInvalidationsV1:'+scope;
    await navigator.locks.request(key,async()=>{if(await cloneScope()!==scope)return;
      const old=(await DS.storageGet([key],{strict:true}))[key],rows={...(old?.version===1?old.rows:{})},prior=rows[d.conversation];
      if(prior&&prior.bot!==d.bot||prior?.at>=d.at)return;
      rows[d.conversation]={bot:d.bot,at:d.at,kind:['clear','generation','clone','creation'].includes(d.kind)?d.kind:'mutation',...(cloneUuid(d.eventId)?{eventId:d.eventId}:{})};
      await DS.storageSet({[key]:{version:1,rows:Object.fromEntries(Object.entries(rows).sort((a,b)=>b[1].at-a[1].at).slice(0,2000))}},{immediate:true});
    });
  }
  window.addEventListener('ds-qol-native-history-invalidated-v1',e=>{try{void recordHistoryInvalidation(JSON.parse(e.detail)).catch(()=>{});}catch{}});
  // Reuse the existing successful native generation observation; verify the
  // request's bearer scope and current native account before marking a history.
  // Reuse the existing native Opened receipt for explicit user-message /
  // edited-greeting creation successes, including a new conversation on a bot.
  window.addEventListener('ds-qol-native-chat-write-v1',e=>{void(async()=>{
    const d=JSON.parse(e.detail);if(!cloneUuid(d.bot)||!cloneUuid(d.conversation)||!['generation','creation'].includes(d.kind)||!/^[a-f0-9]{64}$/.test(d.accountScope||'')||!Number.isSafeInteger(d.at)||Math.abs(Date.now()-d.at)>30000)return;
    const scope=await cloneScope(),bearer=await DS.readObservedAccountScope?.();if(!scope||bearer?.scope!==d.accountScope||await cloneScope()!==scope)return;
    if(d.kind==='creation'&&navigator.locks?.request){
      const key='dsqConversationCreationV1:'+scope;
      await navigator.locks.request(key,async()=>{
        if(await cloneScope()!==scope)return;
        const raw=(await DS.storageGet([key],{strict:true}))[key];
        if(raw!==undefined&&raw?.version!==1)return;
        const rows={...(raw?.rows||{})};
        if(rows[d.conversation]||Object.keys(rows).length>=10000)return;
        rows[d.conversation]={bot:d.bot,observedAt:d.at,sourceEvidence:'explicit-native-creation-receipt'};
        await DS.storageSet({[key]:{version:1,rows}},{immediate:true});
      });
    }
    await recordHistoryInvalidation({...d,scope});
  })().catch(()=>{});});
  // A separate explicit permission enables local observations of confirmed
  // native generation receipts. Never count a generated alternative as an
  // accepted message, and never fetch history or retain response text here.
  async function recordLiveRp(d,route,scope){
    if(!DS.state.settings?.enabled||!navigator.locks?.request)return;
    const ck='dsqRpConfigV1:'+scope,lk='dsqRpStageV1:'+scope+':live',cloneKey='dsqCloneAncestryV1:'+scope;
    const config=(await DS.storageGet([ck],{strict:true}))[ck];
    if(!config?.enabled||!config.live||!(config.bot||config.user)||!config.style)return;
    await navigator.locks.request('dsq-rp:'+scope,async()=>{
      if(await cloneScope()!==scope||(await DS.readObservedAccountScope?.())?.scope!==d.accountScope||location.pathname.toLowerCase()!==route[0])return;
      const values=await DS.storageGet([ck,lk,cloneKey],{strict:true}),c=values[ck];
      if(c?.revision!==config.revision||!c.enabled||!c.live||!(c.bot||c.user)||!c.style||(c.excluded||[]).some(id=>id===route[1]||id===route[2])||values[cloneKey]?.rows?.[route[2]])return;
      if(/\b(?:counter bot|test driver|automated test)\b/i.test(document.querySelector('[data-testid="ChatV2Header-Name"]')?.textContent||''))return;
      const old=values[lk],events=old?.revision===c.revision&&Array.isArray(old.events)?old.events:[];
      if(events.some(e=>e.id===d.id))return;
      const cutoff=Date.now()-(Number(c.retainDays)||0)*86400000;
      const retained=events.filter(e=>!c.retainDays||e.at>=cutoff).slice(-Math.min(999,Math.max(24,(Number(c.retainCount)||500)-1)));
      const count=v=>Number.isSafeInteger(v)&&v>=0&&v<=12000;
      const kind=['continuation','regeneration','normal'].includes(d.generationKind)?d.generationKind:'unknown';
      const observation={id:d.id,bot:route[1],conversation:route[2],at:Date.now(),kind,streamFinal:d.streamFinal===true,alternative:d.isAlternative===true||!!d.alternativeMessageId};
      if(c.bot&&count(d.botWords))observation.botWords=d.botWords;
      if(c.bot&&Number.isFinite(d.estimatedTokens)&&d.estimatedTokens>=0&&d.estimatedTokens<=1000000)observation.estimatedTokens=Math.round(d.estimatedTokens);
      if(c.user&&kind==='normal'&&count(d.submittedWords))observation.submittedWords=d.submittedWords;
      if(!['botWords','submittedWords'].some(k=>Object.hasOwn(observation,k)))return;
      retained.push(observation);
      if(await DS.storageSet({[lk]:{version:1,revision:c.revision,events:retained}},{immediate:true})!==true){DS.trace?.('your-stats').event('rp-live-observation',{processed:0,ok:false});return;}
      const verified=(await DS.storageGet([lk],{strict:true}))[lk];
      const persisted=verified?.revision===c.revision&&verified.events?.some(e=>e.id===observation.id&&e.conversation===observation.conversation&&e.at===observation.at);
      DS.trace?.('your-stats').event('rp-live-observation',{processed:persisted?1:0,stored:persisted?verified.events.length:0,ok:!!persisted});
    });
  }
  let liveRpEpoch=0;
  async function updateLiveRpGate(){
    const epoch=++liveRpEpoch;window.__DSQ_SET_RP_LIVE_SCOPE__?.(null);
    if(!DS.state.settings?.enabled||!/^\/(?:[a-z]{2}\/)?chat\//i.test(location.pathname)||!navigator.locks?.request||DS.isQolWorkerTab?.())return;
    try{
      const scope=await cloneScope();if(!scope||epoch!==liveRpEpoch)return;
      const ck='dsqRpConfigV1:'+scope,c=(await DS.storageGet([ck],{strict:true}))[ck];
      if(!c?.enabled||!c.live||!c.style||!(c.bot||c.user))return;
      const bearer=await DS.readObservedAccountScope?.();
      if(epoch===liveRpEpoch&&bearer?.scope&&await cloneScope()===scope)window.__DSQ_SET_RP_LIVE_SCOPE__?.(bearer.scope,c);
    }catch{}
  }
  // Refresh only on focus, navigation or permission changes; no polling or native reads.
  window.addEventListener('focus',()=>void updateLiveRpGate());
  window.addEventListener('popstate',()=>void updateLiveRpGate());
  window.addEventListener('pageshow',()=>void updateLiveRpGate());
  chrome.storage?.onChanged?.addListener((changes,area)=>{if(area==='local'&&Object.keys(changes).some(k=>k.startsWith('dsqRpConfigV1:')||k==='settings'||k==='dsSettingV1:enabled'))void updateLiveRpGate();});
  let liveRpRoute=null;DS.syncRpLiveRoute=()=>{if(location.pathname!==liveRpRoute){liveRpRoute=location.pathname;void updateLiveRpGate();}};
  void updateLiveRpGate();
  window.addEventListener('ds-qol-rp-live-v1',e=>{void(async()=>{
    const d=JSON.parse(e.detail),route=location.pathname.toLowerCase().match(/^\/(?:[a-z]{2}\/)?chat\/([0-9a-f-]{36})\/([0-9a-f-]{36})\/?$/i);
    if(!route||!cloneUuid(route[1])||!cloneUuid(route[2])||!cloneUuid(d.id)||d.modelResponseObserved!==true||d.conversationId?.toLowerCase()!==route[2]||!/^[a-f0-9]{64}$/.test(d.accountScope||''))return;
    const scope=await cloneScope();if(!scope||(await DS.readObservedAccountScope?.())?.scope!==d.accountScope||await cloneScope()!==scope)return;
    await recordLiveRp(d,route,scope);
  })().catch(()=>{});});
  window.addEventListener('ds-qol-native-model-v1',e=>{void (async()=>{
    const d=JSON.parse(e.detail),route=location.pathname.toLowerCase().match(/^\/(?:[a-z]{2}\/)?chat\/([0-9a-f-]{36})\/([0-9a-f-]{36})\/?$/i);
    if(!route||d.modelResponseObserved!==true||!cloneUuid(d.id)||d.conversationId?.toLowerCase()!==route[2]||!/^[a-f0-9]{64}$/.test(d.accountScope||''))return;
    const scope=await cloneScope(),bearer=await DS.readObservedAccountScope?.();if(!scope||bearer?.scope!==d.accountScope||await cloneScope()!==scope)return;
    // The shared writer checks scanner, manual Stats and RP-history permissions.
    // A scanner-only gate here lost successful generation invalidations for manual users.
    await recordHistoryInvalidation({scope,bot:route[1],conversation:route[2],at:Date.now(),kind:'generation',eventId:d.id});
  })().catch(()=>{});});
  window.addEventListener('ds-qol-native-clone-evidence-v1',e=>{void (async()=>{
    if(!DS.state.settings?.enabled||!navigator.locks?.request)return;
    const d=JSON.parse(e.detail);
    if(![d.source,d.destination,d.bot].every(cloneUuid)||d.source===d.destination||d.sourceMessageId!==null&&!cloneUuid(d.sourceMessageId)||!Number.isFinite(d.observedAt)||Math.abs(Date.now()-d.observedAt)>30000)return;
    const scope=await cloneScope();if(!scope||d.scope!==scope)return;
    const key='dsqCloneAncestryV1:'+scope;
    await navigator.locks.request(key,async()=>{
      if(await cloneScope()!==scope)return;
      const raw=(await DS.storageGet([key],{strict:true}))[key];
      if(raw!==undefined&&(raw?.version!==1||!raw.rows||typeof raw.rows!=='object'||Array.isArray(raw.rows)))return;
      const rows={...(raw?.rows||{})};
      if(Object.hasOwn(rows,d.destination)||Object.keys(rows).length>=10000)return;
      let ancestor=d.source;const seen=new Set([d.destination]);
      while(ancestor){if(seen.has(ancestor))return;seen.add(ancestor);ancestor=rows[ancestor]?.source;}
      rows[d.destination]={source:d.source,destination:d.destination,bot:d.bot,sourceMessageId:d.sourceMessageId,mode:['full','partial'].includes(d.mode)?d.mode:null,observedAt:d.observedAt,sourceEvidence:'explicit-native-clone-receipt'};
      await DS.storageSet({[key]:{version:1,rows}},{immediate:true});
    });
    await recordHistoryInvalidation({scope,bot:d.bot,conversation:d.destination,at:d.observedAt,kind:'clone'});
  })().catch(()=>{});});
  DS.readVerifiedConversationCreations=async()=>{
    try{const scope=await cloneScope();if(!scope)return {};
      const key='dsqConversationCreationV1:'+scope,raw=(await DS.storageGet([key],{strict:true}))[key];
      return await cloneScope()===scope&&raw?.version===1?raw.rows||{}:{};
    }catch{return {};}
  };
  DS.readVerifiedConversationCreation=async(conversation,bot)=>{
    if(!cloneUuid(conversation)||!cloneUuid(bot))return null;
    const row=(await DS.readVerifiedConversationCreations())[conversation.toLowerCase()];
    return row?.bot===bot.toLowerCase()?row:null;
  };
  DS.readVerifiedConversationClones=async()=>{
    try{const scope=await cloneScope();if(!scope)return {};
      const key='dsqCloneAncestryV1:'+scope,raw=(await DS.storageGet([key],{strict:true}))[key];
      return await cloneScope()===scope&&raw?.version===1?raw.rows||{}:{};
    }catch{return {};}
  };
  DS.readVerifiedConversationClone=async(conversation,bot)=>{
    if(!cloneUuid(conversation)||!cloneUuid(bot))return null;
    const row=(await DS.readVerifiedConversationClones())[conversation.toLowerCase()];
    return row?.bot===bot.toLowerCase()?row:null;
  };
  // Explicit account-bound roster read, reusing the native stats metadata path.
  // This is not a scanner or a periodic request.
  DS.readPersonaHistoryRoster=async (accountId,library=false)=>{
    if(!(library?DS.state.settings?.enablePersonaOrganizer&&DS.state.settings.personaOrgLibrary!==false:DS.state.settings?.enablePersonaChatHistory===true)||!DS.state.settings.enabled)throw Error('Persona history disabled.');
    const read=()=>request({action:'personaMetadata',accountId});
    const r=navigator.locks?.request?await navigator.locks.request('dsq-research-export-v1',{mode:'shared',ifAvailable:true},l=>l?read():null):null;
    if(!r?.ok||!Array.isArray(r.rows))throw Error('Verified Persona roster unavailable.');return r.rows;
  };
  // A local bridge read only; scope matches the generation ledger's actual
  // request-bearer hash. Optional imported scope requires cached native identity.
  DS.readObservedAccountScope=async()=>{
    if(DS.canStartForegroundWork?.()===false||DS.isQolWorkerTab?.()||window.__DSQ_TAB_GATE__?.paused)return null;
    const ownership=DS.foregroundWorkToken?.(),path=location.pathname;
    if(document.documentElement?.getAttribute('data-ds-card-token-main-auth')!=='1')return null;
    return new Promise(resolve=>{
      const requestId=crypto.randomUUID(),type='ds-qol-observed-scope-result-v1';let timer;
      const finish=value=>{clearTimeout(timer);window.removeEventListener(type,on);resolve(value);};
      const on=e=>{try{const d=JSON.parse(e.detail);if(d.requestId!==requestId)return;if(path!==location.pathname||DS.foregroundWorkCurrent?.(ownership)===false||!/^[a-f0-9]{64}$/.test(d.scope||''))return finish(null);finish({scope:d.scope,importedScope:/^[a-f0-9]{64}$/.test(d.importedScope||'')?d.importedScope:null});}catch{}};
      timer=setTimeout(()=>finish(null),750);window.addEventListener(type,on);window.dispatchEvent(new CustomEvent('ds-qol-observed-scope-read-v1',{detail:requestId}));
    });
  };
  async function request(data){
    if(DS?.canStartForegroundWork?.()===false)return {ok:false,error:"foreground-tab-required"};
    const ownership=DS?.foregroundWorkToken?.();
    window.DSCardTokenBridgeLoader?.ensure?.();
    for(let i=0;i<30&&document.documentElement?.getAttribute('data-dsq-your-stats-bridge')!=='1';i++)await new Promise(r=>setTimeout(r,100));
    if(document.documentElement?.getAttribute('data-dsq-your-stats-bridge')!=='1')return {ok:false,error:'Bridge not ready. Reload My Chats after updating QoL.'};
    return new Promise(resolve=>{
      const requestId=crypto.randomUUID(),event='ds-qol-your-stats-response-v1';let timer;
      const finish=v=>{clearTimeout(timer);window.removeEventListener(event,on);resolve(v);};
      const on=e=>{try{const d=typeof e.detail==='string'?JSON.parse(e.detail):e.detail;if(d?.requestId===requestId)finish(DS?.foregroundWorkCurrent?.(ownership)===false?{ok:false,error:"foreground-tab-required"}:d);}catch{}};
      timer=setTimeout(()=>finish({ok:false,error:'Native session unavailable. Open or reload My Chats and reconnect.'}),28000);
      window.addEventListener(event,on);window.dispatchEvent(new CustomEvent('ds-qol-your-stats-request-v1',{detail:JSON.stringify({requestId,...data})}));
    });
  }
})();
