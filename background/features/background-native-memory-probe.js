'use strict';
// Experimental, read-only, opt-in native Memory watcher. Privacy invariant:
// native Memory text NEVER leaves this background handler or enters export logs.
// Only aggregate change/quality counts return to the content script.
(() => {
  const UUID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
  const JWT=/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
  const inFlight=new Set(),cooldowns=new Map(),failureCounts=new Map();
  const MAX_BACKOFF=30*60*1000;
  const MIN_CHECK_GAP=60*1000;
  function retryAfterMs(response){
    const raw=response.headers?.get('Retry-After')||'';
    if(/^\d+$/.test(raw))return Math.min(MAX_BACKOFF,Math.max(MIN_CHECK_GAP,Number(raw)*1000));
    const at=Date.parse(raw);
    return Number.isFinite(at)?Math.min(MAX_BACKOFF,Math.max(MIN_CHECK_GAP,at-Date.now())):0;
  }
  function failureDelay(key,status,result){
    if(status==='auth-rejected'||status==='invalid-chat-or-auth')return 5*60*1000;
    if(status==='rate-limited')return result?.retryAfterMs||5*60*1000;
    if(status==='access-denied')return 5*60*1000;
    if(result?.retryAfterMs)return Math.min(MAX_BACKOFF,result.retryAfterMs);
    if(status==='already-checking')return 0;
    const attempts=Math.min(6,(failureCounts.get(key)||0)+1);
    failureCounts.set(key,attempts);
    return Math.min(MAX_BACKOFF,MIN_CHECK_GAP*Math.pow(2,Math.max(0,attempts-1)));
  }
  const storageGet=key=>new Promise(resolve=>chrome.storage.local.get(key,result=>
    resolve(chrome.runtime.lastError?{ok:false}:{ok:true,value:result?.[key]||null})));
  const storageSet=(key,value)=>new Promise(resolve=>chrome.storage.local.set({[key]:value},()=>
    resolve(!chrome.runtime.lastError)));
  function accountKey(token){
    try{
      const raw=token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/');
      const claims=JSON.parse(atob(raw.padEnd(Math.ceil(raw.length/4)*4,'=')));
      const subject=String(claims.user_id||claims.sub||claims.uid||'');
      return subject.length<256?subject:'';
    }catch{return '';}
  }

  const digest=async s=>{
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));
    return Array.from(new Uint8Array(bytes)).map(b=>b.toString(16).padStart(2,'0')).join('');
  };
  const textOf=m=>{
    const parts=[m?.content,m?.text,m?.memory,m?.description];
    for(const item of parts){if(typeof item==='string')return item.slice(0,16000);if(typeof item?.text==='string')return item.text.slice(0,16000);}
    return '';
  };
  // Research Export uses 50-row pages and the last returned scoped Memory ID.
  // A short final page is the observed completion contract, not a storage quota.
  const MEMORY_PAGE_SIZE=50, MEMORY_MAX_PAGES=10;
  async function readMemoryPages(conversationId, request, pause=()=>new Promise(resolve=>setTimeout(resolve,350))) {
    const items=[],seen=new Set();let cursor='';
    for(let page=0;page<MEMORY_MAX_PAGES;page++) {
      const response=await request(cursor);
      if(!response.ok)return {...response,items,complete:false};
      const rows=response.items;
      if(!Array.isArray(rows)||rows.length>MEMORY_PAGE_SIZE)return {ok:false,status:'unknown-response-shape',items,complete:false};
      const ids=rows.map(item=>String(item?.id||item?.memory_id||'').toLowerCase());
      const valid=id=>id.startsWith(conversationId+'.')&&UUID.test(id.slice(conversationId.length+1));
      if(ids.some(id=>!valid(id)||seen.has(id))||new Set(ids).size!==ids.length)
        return {ok:false,status:'invalid-or-repeated-memory-id',items,complete:false};
      for(let i=0;i<rows.length;i++){seen.add(ids[i]);items.push(rows[i]);}
      if(rows.length<MEMORY_PAGE_SIZE){
        // Do not contradict explicit pagination metadata if it is ever present.
        if(response.more===true)return {ok:false,status:'partial-memory-list',items,complete:false};
        return {ok:true,items,complete:true,pages:page+1};
      }
      cursor=ids.at(-1);
      if(page+1<MEMORY_MAX_PAGES)await pause();
    }
    return {ok:false,status:'memory-page-safety-limit',items,complete:false};
  }
  function estimatedSavedMemoryTokens(items) {
    let total=0;
    for(const item of items){
      const candidates=[item?.content,item?.text,item?.memory,item?.description];
      const raw=candidates.find(v=>typeof v==='string'||typeof v?.text==='string');
      const text=typeof raw==='string'?raw:raw?.text;
      if(typeof text!=='string'||text.length>16000)return null;
      let weighted=0;
      for(const char of text){
        if(/\s/u.test(char))continue;
        if(/\p{Script=Cyrillic}/u.test(char))weighted+=3;
        else if(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(char))weighted+=1.5;
        else if(/\p{Extended_Pictographic}/u.test(char))weighted+=2.5;
        else if(/[^\p{L}\p{N}]/u.test(char))weighted+=.35;
        else if(/^[\x00-\x7F]$/u.test(char)||/\p{Script=Latin}/u.test(char))weighted+=.25;
        else weighted+=1.75;
      }
      total+=text.trim()?Math.max(1,Math.round(weighted)):0;
    }
    return total;
  }

  dsqRegisterBackgroundMessageHandler('DS_NATIVE_MEMORY_PROBE','native-memory-probe',(message,sender,respond)=>{
    const page=sender?.url||sender?.tab?.url||'';
    const match=/^https:\/\/(?:www\.)?spicychat\.ai\/chat\/([0-9a-f-]{36})\/([0-9a-f-]{36})(?:[/?#]|$)/i.exec(page);
    const conversationId=String(message?.conversationId||'').toLowerCase();
    const token=String(message?.authToken||'');
    if(!match||!UUID.test(conversationId)||match[2].toLowerCase()!==conversationId||
       !JWT.test(token)||token.length>12000){respond({ok:false,status:'invalid-chat-or-auth'});return false;}
    // Persist the baseline in extension storage so a sleeping MV3 background
    // worker or a second tab doesn't reset every comparison to "first read".
    const account=accountKey(token);
    if(!account){respond({ok:false,status:'account-unverified'});return false;}
    const key=`${account}:${conversationId}`;
    const cooldown=cooldowns.get(key);
    if(cooldown?.until>Date.now()){
      respond({ok:false,status:'cooldown',httpStatus:cooldown.httpStatus||0,retryAfterMs:cooldown.until-Date.now()});return false;
    }
    if(inFlight.has(key)){respond({ok:false,status:'already-checking'});return false;}
    inFlight.add(key);
    (async()=>{
      const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
      let snapshot;
      try {
        const headers={Authorization:`Bearer ${token}`,Accept:'application/json, text/plain, */*',
          'x-app-id':'spicychat','x-platform':'WEB','x-platform-os':'DESKTOP'};
        if(typeof message.appVersion==='string'&&/^[\w.\-]{1,32}$/.test(message.appVersion))headers['x-app-version']=message.appVersion;
        snapshot=await readMemoryPages(conversationId,async cursor=>{
          const params=new URLSearchParams({include_import_status:'true'});
          if(cursor)params.set('last_id',cursor);
          const response=await fetch(`https://prod.nd-api.com/conversations/${conversationId}/memories?${params}`,{method:'GET',headers,credentials:'include',cache:'no-store',signal:controller.signal});
          if(response.status===401)return {ok:false,status:'auth-rejected',httpStatus:401};
          if(response.status===429)return {ok:false,status:'rate-limited',httpStatus:429,retryAfterMs:retryAfterMs(response)};
          if(response.status===403)return {ok:false,status:'access-denied',httpStatus:403,retryAfterMs:5*60*1000};
          if(response.status>=500)return {ok:false,status:'server-unavailable',httpStatus:response.status};
          if(!response.ok)return {ok:false,status:'http-failed',httpStatus:response.status};
          if(Number(response.headers?.get('Content-Length')||0)>2*1024*1024)return {ok:false,status:'memory-list-too-large'};
          const raw=await response.text();
          if(raw.length>2*1024*1024)return {ok:false,status:'memory-list-too-large'};
          let json;try{json=JSON.parse(raw);}catch{return {ok:false,status:'unknown-response-shape'};}
          const items=Array.isArray(json)?json:Array.isArray(json?.memories)?json.memories:
            Array.isArray(json?.data?.memories)?json.data.memories:Array.isArray(json?.data)?json.data:null;
          return {ok:true,items,more:json?.has_more===true||json?.data?.has_more===true};
        });
      } finally {clearTimeout(timer);}
      if(!snapshot.complete){
        // Never replace the comparison baseline or emit deletion counts from partial pages.
        return {schemaVersion:1,ok:false,status:snapshot.status||'partial-memory-list',httpStatus:snapshot.httpStatus||0,
          retryAfterMs:snapshot.retryAfterMs||0,observedCount:snapshot.items.length,paginationComplete:false};
      }
      const items=snapshot.items;
      const qualityRequested=message.qualityRequested===true;
      const savedTokenEstimate=estimatedSavedMemoryTokens(items);
      const countResult={schemaVersion:1,ok:true,status:'count-only',count:items.length,observedCount:items.length,paginationComplete:true,savedTokenEstimate,comparisonAvailable:false,comparisonStatus:'not-requested',baseline:null,changed:null,added:null,removed:null,updated:null,quality:null};
      if(!qualityRequested)return countResult;
      const map=new Map(),lengths=[],canonicalCounts=new Map();
      const weak={uncertain:0,ambiguousReference:0,unstructured:0,possibleConflicts:0};
      const candidates=[];
      for(const item of items){
        const id=String(item?.id||item?.memory_id||'');
        if(!id||id.length>150)continue;
        const text=textOf(item);
        const fp=await digest(id+'\n'+text+'\n'+String(item?.updated_at||item?.updatedAt||''));
        map.set(await digest(id),fp);lengths.push(text.length);
        if(qualityRequested&&text.trim()){
          const normalized=text.normalize('NFKC').toLocaleLowerCase().replace(/\s+/g,' ').trim();
          canonicalCounts.set(normalized,(canonicalCounts.get(normalized)||0)+1);
          // Heuristics only: these flags never rewrite, remove or publish Memory.
          if(/\b(?:maybe|perhaps|might|probably|possibly|seems?|i think|unsure|not sure)\b/i.test(normalized))weak.uncertain++;
          if(/^(?:he|she|they|it|this|that|him|her|his|their)\b/i.test(normalized))weak.ambiguousReference++;
          if(normalized.length>=100 && !/[.!?;:\n]/.test(text))weak.unstructured++;
          if(candidates.length<300){
            const subject=normalized.slice(0,90).replace(/\b(?:not|never|no|isn't|wasn't|doesn't)\b/g,'').replace(/\s+/g,' ');
            if(subject.length>=22)candidates.push({subject,negative:/\b(?:not|never|no|isn't|wasn't|doesn't)\b/i.test(normalized)});
          }
        }
      }
      // Count possible polarity conflicts only in a bounded subset and only
      // when substantial text is shared. Never call these confirmed contradictions.
      for(let i=0;i<candidates.length;i++){
        const first=candidates[i];
        for(let j=i+1;j<candidates.length;j++){
          const second=candidates[j];
          if(first.negative!==second.negative && first.subject===second.subject){weak.possibleConflicts++;break;}
        }
      }
      const storeKey='dsNativeMemoryProbeBaselineV1:'+ (await digest(key)).slice(0,40);
      const read=await storageGet(storeKey).catch(()=>({ok:false}));
      const stored=read.value;
      const validStored=stored?.version===2&&Array.isArray(stored.pairs)&&stored.pairs.length<=5000&&stored.pairs.every(p=>Array.isArray(p)&&p.length===2&&p.every(v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)))&&new Set(stored.pairs.map(p=>p[0])).size===stored.pairs.length;
      // A failed or malformed persistent read must not authorize replacing
      // comparison history. The retrieved count and quality remain usable.
      const canCompare=read.ok===true&&(!stored||validStored);
      const prior=canCompare&&validStored?new Map(stored.pairs):null;
      const added=prior?[...map.keys()].filter(id=>!prior.has(id)).length:0;
      const removed=prior?[...prior.keys()].filter(id=>!map.has(id)).length:0;
      const updated=prior?[...map.entries()].filter(([id,fp])=>prior.has(id)&&prior.get(id)!==fp).length:0;
      // Never persist raw Memory text, Memory IDs or bearer tokens.
      const persisted=canCompare&&await storageSet(storeKey,{version:2,pairs:[...map.entries()],checkedAt:Date.now()}).catch(()=>false);
      const comparisonAvailable=!!prior;
      const changed=comparisonAvailable?!!(added+removed+updated):null;
      return {...countResult,status:!canCompare||!persisted?'comparison-storage-unavailable':'success',
        comparisonAvailable,comparisonStatus:!canCompare?'baseline-read-unavailable':!persisted?'baseline-write-unavailable':comparisonAvailable?'compared':'baseline-created',
        baseline:canCompare&&persisted&&!prior,changed,added:comparisonAvailable?added:null,removed:comparisonAvailable?removed:null,updated:comparisonAvailable?updated:null,
        quality:!comparisonAvailable||changed?{empty: lengths.filter(n=>n===0).length,veryShort:lengths.filter(n=>n>0&&n<30).length,
          long:lengths.filter(n=>n>200).length,overNativeLimit:lengths.filter(n=>n>250).length,
          exactDuplicateTexts:[...canonicalCounts.values()].reduce((n,count)=>n+Math.max(0,count-1),0),
          ...weak}:null};
    })().then(result=>{
      const status=result?.status||'';
      const wait=result?.ok?MIN_CHECK_GAP:failureDelay(key,status,result);
      if(result?.ok)failureCounts.delete(key);
      if(wait){cooldowns.set(key,{until:Date.now()+wait,httpStatus:Number(result?.httpStatus)||0});
        if(cooldowns.size>200)cooldowns.delete(cooldowns.keys().next().value);}
      respond({...result,retryAfterMs:result?.ok?0:wait});
    }).catch(err=>{
      const status=err?.name==='AbortError'?'timeout':'request-error';
      const wait=failureDelay(key,status);
      cooldowns.set(key,{until:Date.now()+wait,httpStatus:0});
      respond({ok:false,status,retryAfterMs:wait});
    })
      .finally(()=>inFlight.delete(key));
    return true;
  });
})();
