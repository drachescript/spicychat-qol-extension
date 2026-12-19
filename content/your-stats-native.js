// Explicit extension dashboard reads only. No background polling or writes.
(()=>{
  'use strict';
  // A paused or capability-pruned tab may not initialize core.js.
  const DS=window.DragonScriptQoL;
  if(window.__DSQ_TAB_GATE__?.paused || !DS?.state || window.__DSQ_STATS_NATIVE__)return;
  window.__DSQ_STATS_NATIVE__=true;
  chrome.runtime.onMessage.addListener((m,s,reply)=>{
    if(!['DSQ_YOUR_STATS_NATIVE','DSQ_YOUR_STATS_IDLE_NATIVE'].includes(m?.type))return;
    const idle=m.type==='DSQ_YOUR_STATS_IDLE_NATIVE';
    if(s.id!==chrome.runtime.id||(idle?(s.tab||s.url&&!s.url.startsWith(chrome.runtime.getURL(''))):(!s.url||!(s.url.split(/[?#]/)[0]===chrome.runtime.getURL('your-stats.html')||(['account','ready'].includes(m.action)&&s.url.split(/[?#]/)[0]===chrome.runtime.getURL('options.html'))))))return false;
    if(idle&&(DS.state?.chatExportLock?.active||DS.chatAutomationWorkObserved?.()||((m.manual!==true||m.action==='history')&&(DS.nativeGenerationActivityObserved?.()||(!document.hidden&&document.hasFocus?.()&&document.activeElement?.matches?.('textarea,input,[contenteditable=true]')))))){reply({ok:false,error:'Shared scanner paused during native activity'});return false;}
    if(idle&&!['ready','account','list','history','favorites','favoritePage','collections','collectionMembers','botMetadata','personaMetadata'].includes(m.action))return false;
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
        if(!['account','list','history','quota','favorites','enableQuota','botMetadata','personaMetadata','favoritePage','collections','collectionMembers'].includes(m.action))throw Error('Unknown stats action.');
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
  // Explicit account-bound roster read, reusing the native stats metadata path.
  // This is not a scanner or a periodic request.
  DS.readPersonaHistoryRoster=async accountId=>{
    if(DS.state.settings?.enablePersonaChatHistory!==true||!DS.state.settings.enabled)throw Error('Persona history disabled.');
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
