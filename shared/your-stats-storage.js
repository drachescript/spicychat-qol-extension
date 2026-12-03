/* Your Stats, local history foundation v1. No automatic initialization, listeners,
 * network requests, account detection or synchronization. Call from a trusted
 * extension context only, after verifying the native account and consent. */
(() => {
  'use strict';
  const DB='dsq-your-stats-v1', VERSION=2, STORE='conversations';
  const MAX_MESSAGES=500000, MAX_BATCH=64, MAX_DAYS=20000;
  const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v)?v.toLowerCase():null;
  const count=v=>Number.isSafeInteger(v)&&v>=0?v:null;
  const stamp=v=>{
    const n=typeof v==='number'?v:typeof v==='string'&&/^\d{13}$/.test(v)?Number(v):typeof v==='string'&&/^\d{4}-\d\d-\d\dT/.test(v)?Date.parse(v):NaN;
    return Number.isSafeInteger(n)&&n>=946684800000&&n<=8640000000000000?n:null;
  };
  const requireValue=(condition,reason)=>{if(!condition)throw Error(reason);};
  const min=(a,b)=>a===null?b:b===null?a:Math.min(a,b);
  const max=(a,b)=>a===null?b:b===null?a:Math.max(a,b);
  const day=t=>new Date(t).toISOString().slice(0,10);
  // Unicode words are an estimate, not a tokenizer or language-specific word count.
  function words(s){let n=0;for(const _ of s.matchAll(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu))n++;return n;}
  const name=v=>typeof v==='string'?v.trim().slice(0,200):'';
  const avatar=v=>{try{const u=new URL(v);return u.protocol==='https:'&&['cdn.nd-api.com','cms.cdn.nd-api.com'].includes(u.hostname)?u.href.slice(0,1000):'';}catch{return '';}};
  const fields=['records','user','ai','other','alternatives','explicitNonAlternatives','unknownAlternative','userWords','aiWords','imageReferences','audioReferences','missingText','missingTimestamp'];
  function empty(){return Object.fromEntries(fields.map(k=>[k,0]));}
  function createHistoryAccumulator(meta,{archiveAt,attribution}={}){
    requireValue(attribution==='explicit-import'||attribution==='verified-native','Account attribution required');
    const c=meta?.conversation,h=meta?.history,r=c?.row;
    const id=uuid(c?.conversationId),bot=uuid(c?.botId);
    requireValue(id&&bot&&h&&r&&uuid(r.id)===id&&uuid(r.character_id)===bot,'Invalid conversation identity');
    const capturedAt=stamp(h.sync?.checkedAt)||stamp(archiveAt);
    requireValue(capturedAt,'Missing capture timestamp');
    const expected=count(h.expected),reported=count(h.retrieved);
    const totals=empty(),daily=new Map(),seen=new Set();const detail=(globalThis.DSQStatsDetails||(typeof require==='function'?require('./your-stats-details.js'):null))?.accumulator();let oldest=null,newest=null,finished=false,chunkCount=0,duplicates=0;
    function add(chunk){
      requireValue(!finished&&uuid(chunk?.conversationId)===id&&Array.isArray(chunk.messages),'Invalid history chunk');
      requireValue(chunk.messages.length<=MAX_MESSAGES&&seen.size+chunk.messages.length<=MAX_MESSAGES,'Conversation limit exceeded');
      chunkCount++;
      for(const m of chunk.messages){
        const mid=uuid(m?.id);requireValue(mid&&uuid(m?.conversation_id)===id,'Invalid message identity');
        if(seen.has(mid)){duplicates++;continue;}seen.add(mid);
        const t=stamp(m.createdAt),role=m.role==='user'?'user':m.role==='bot'?'ai':'other';
        const row=empty();row.records=1;row[role]=1;
        if(role==='ai')row[m.is_alternative===true?'alternatives':m.is_alternative===false?'explicitNonAlternatives':'unknownAlternative']=1;
        if(typeof m.content==='string'){if(role==='user'||role==='ai')row[role+'Words']=words(m.content);}else row.missingText=1;
        detail?.add(role,m.content,row[role+'Words']||0,t,m.is_alternative);
        if(typeof m.image_url==='string'&&m.image_url)row.imageReferences=1;
        if((typeof m.audio_url==='string'&&m.audio_url)||(typeof m.greeting_audio_url==='string'&&m.greeting_audio_url))row.audioReferences=1;
        if(t===null)row.missingTimestamp=1;
        else {oldest=min(oldest,t);newest=max(newest,t);const key=day(t);if(!daily.has(key)){requireValue(daily.size<MAX_DAYS,'Activity date limit exceeded');daily.set(key,empty());}const d=daily.get(key);for(const k of fields)d[k]+=row[k];}
        for(const k of fields)totals[k]+=row[k];
      }
    }
    function finish(nativeResult){
      requireValue(!finished&&chunkCount>0,'No history chunks');finished=true;
      // A list-count warning is not itself proof that pagination failed.
      // The source's complete claim remains separate from local count validation.
      const sourceComplete=attribution==='verified-native'&&nativeResult?nativeResult.sourceComplete===true:h.complete===true;
      const retrieved=attribution==='verified-native'&&nativeResult?count(nativeResult.reportedRetrieved):reported;
      const complete=sourceComplete&&!h.error&&retrieved===totals.records&&duplicates===0;
      const value={schemaVersion:1,conversationId:id,botId:bot,personaId:uuid(h.apiMetadata?.userPersona?.id)||uuid(r.user_persona_id),createdAt:stamp(r.createdAt),capturedAt,attribution,evidence:'recovered',botName:name(c.botName||r.botName),botTitle:name(c.botTitle||r.botTitle),botAvatar:avatar(c.botAvatar||r.botAvatar),personaName:name(h.apiMetadata?.userPersona?.name),complete,sourceComplete,listExpected:expected,listMessageCount:count(r.message_count),listNumMessages:count(r.num_messages),reportedRetrieved:retrieved,duplicateRecords:duplicates,oldest,newest,totals:{...totals},days:[...daily].sort((a,b)=>a[0].localeCompare(b[0]))};
      if(detail)value.details=detail.finish();seen.clear();daily.clear();return value;
    }
    return Object.freeze({add,finish});
  }
  function cleanCounts(v){requireValue(v&&fields.every(k=>count(v[k])!==null),'Invalid statistics counts');const c=Object.fromEntries(fields.map(k=>[k,v[k]]));requireValue(c.records===c.user+c.ai+c.other&&c.ai===c.alternatives+c.explicitNonAlternatives+c.unknownAlternative&&['imageReferences','audioReferences','missingText','missingTimestamp'].every(k=>c[k]<=c.records),'Inconsistent statistics counts');return c;}
  function cleanSnapshot(s){
    requireValue(s?.schemaVersion===1&&s.evidence==='recovered'&&uuid(s.conversationId)&&uuid(s.botId)&&stamp(s.capturedAt)&&['explicit-import','verified-native'].includes(s.attribution),'Invalid history snapshot');
    const totals=cleanCounts(s.totals);requireValue(totals.records<=MAX_MESSAGES&&Array.isArray(s.days)&&s.days.length<=MAX_DAYS,'Snapshot limit exceeded');
    const sum=empty(),days=[],seen=new Set();
    for(const d of s.days){requireValue(Array.isArray(d)&&typeof d[0]==='string'&&/^\d{4}-\d\d-\d\d$/.test(d[0])&&!seen.has(d[0]),'Invalid activity day');const t=Date.parse(d[0]+'T00:00:00Z');requireValue(stamp(t)&&day(t)===d[0],'Invalid activity date');seen.add(d[0]);const c=cleanCounts(d[1]);requireValue(c.missingTimestamp===0,'Invalid dated counts');for(const k of fields)sum[k]+=c[k];days.push([d[0],c]);}
    requireValue(sum.records===totals.records-totals.missingTimestamp&&fields.every(k=>sum[k]<=totals[k]),'Inconsistent daily counts');
    days.sort((a,b)=>a[0].localeCompare(b[0]));
    const reported=count(s.reportedRetrieved),duplicates=count(s.duplicateRecords);requireValue(duplicates!==null,'Invalid duplicate count');
    const complete=s.complete===true&&s.sourceComplete===true&&reported===totals.records&&duplicates===0;
    const oldest=stamp(s.oldest),newest=stamp(s.newest);requireValue(sum.records===0?oldest===null&&newest===null:oldest!==null&&newest!==null&&oldest<=newest,'Invalid history dates');
    return {schemaVersion:1,conversationId:uuid(s.conversationId),botId:uuid(s.botId),personaId:uuid(s.personaId),createdAt:stamp(s.createdAt),capturedAt:stamp(s.capturedAt),attribution:s.attribution,evidence:'recovered',botName:name(s.botName),botTitle:name(s.botTitle),botAvatar:avatar(s.botAvatar),personaName:name(s.personaName),complete,sourceComplete:s.sourceComplete===true,listExpected:count(s.listExpected),listMessageCount:count(s.listMessageCount),listNumMessages:count(s.listNumMessages),reportedRetrieved:reported,duplicateRecords:duplicates,oldest,newest,totals,days,...(s.details?{details:(globalThis.DSQStatsDetails||(typeof require==='function'?require('./your-stats-details.js'):null)).clean(s.details)}:{}),...(typeof s.scanMarker==='string'&&s.scanMarker.length<=180?{scanMarker:s.scanMarker}:{})};
  }
  function merge(old,s){
    if(old&&(old.complete?.botId||old.partial?.botId)!==s.botId)return {status:'conflict',record:old};
    const key=s.complete?'complete':'partial',prior=old?.[key];
    if(prior&&prior.capturedAt>s.capturedAt)return {status:'older',record:old};
    if(prior&&prior.capturedAt===s.capturedAt){
      const comparable=x=>{const {botName,botTitle,botAvatar,personaName,details,...rest}=x;return rest;};
      if(JSON.stringify(comparable(prior))!==JSON.stringify(comparable(s)))return {status:'conflict',record:old};
      const enriched={...prior,...(!prior.details&&s.details?{details:s.details}:{}),botName:s.botName||prior.botName||'',botTitle:s.botTitle||prior.botTitle||'',botAvatar:s.botAvatar||prior.botAvatar||'',personaName:s.personaName||prior.personaName||''};
      return JSON.stringify(prior)===JSON.stringify(enriched)?{status:'duplicate',record:old}:{status:'stored',record:{...old,[key]:enriched}};
    }
    if(!s.complete&&old?.complete&&old.complete.capturedAt>=s.capturedAt)return {status:'older',record:old};
    const known=old?.complete||old?.partial||{};const record={complete:old?.complete||null,partial:old?.partial||null,[key]:{...s,botName:s.botName||known.botName||'',botTitle:s.botTitle||known.botTitle||'',botAvatar:s.botAvatar||known.botAvatar||'',personaName:s.personaName||(s.personaId===known.personaId?known.personaName:'')||''}};
    if(s.complete&&record.partial?.capturedAt<=s.capturedAt)record.partial=null;
    return {status:'stored',record};
  }
  const req=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error||Error('Statistics request failed'));});
  const done=tx=>new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||Error('Statistics transaction aborted'));tx.onerror=()=>reject(tx.error||Error('Statistics transaction failed'));});
  function openResult(r){return new Promise((resolve,reject)=>{let blocked=false;r.onsuccess=()=>{if(blocked)r.result.close();else resolve(r.result);};r.onerror=()=>reject(r.error);r.onblocked=()=>{blocked=true;reject(Error('Statistics database upgrade blocked; reload other QoL pages'));};});}
  function upgrade(r){const db=r.result,store=db.objectStoreNames.contains(STORE)?r.transaction.objectStore(STORE):db.createObjectStore(STORE,{keyPath:['accountKey','conversationId']});for(const kind of ['complete','partial']){const index='accountBot_'+kind;if(!store.indexNames.contains(index))store.createIndex(index,['accountKey',kind+'.botId']);}}
  function latestPersonaFromRows(rows,botId){
    let latest=null,tied=false,unknown=false;
    for(const row of rows){const entries=[row.complete,row.partial].filter(s=>s?.botId===botId).sort((a,b)=>b.capturedAt-a.capturedAt);const s=entries[0];if(!s||!entries.some(v=>v.totals?.user>0))continue;
      // Only a known recent message timestamp can order a past interaction.
      const times=entries.map(v=>stamp(v.newest)).filter(v=>v!==null);if(!times.length){unknown=true;continue;}const at=Math.max(...times);const persona=s.totals?.user>0&&stamp(s.newest)===at?uuid(s.personaId):null;
      if(!latest||at>latest.at){latest={persona,at};tied=false;}else if(at===latest.at&&persona!==latest.persona)tied=true;
    }return latest&&!tied&&!unknown&&latest.persona?latest:null;
  }
  async function open({enabled,accountKey}={}){
    requireValue(enabled===true&&typeof accountKey==='string'&&/^[0-9a-f]{64}$/.test(accountKey),'Disabled or missing verified account scope');
    const r=indexedDB.open(DB,VERSION);
    r.onupgradeneeded=()=>upgrade(r);
    const db=await openResult(r);
    let closed=false;function close(){closed=true;db.close();}db.onversionchange=close;
    function transaction(mode){requireValue(!closed,'Statistics store closed');let tx;try{tx=mode==='readwrite'?db.transaction(STORE,mode,{durability:'strict'}):db.transaction(STORE,mode);}catch(e){if(e instanceof TypeError)tx=db.transaction(STORE,mode);else throw e;}return {tx,store:tx.objectStore(STORE),finished:done(tx)};}
    const range=after=>IDBKeyRange.bound([accountKey,after||''],[accountKey,'\uffff'],!!after,false);
    async function putBatch(input){
      requireValue(Array.isArray(input)&&input.length<=MAX_BATCH,'Statistics batch limit exceeded');const snapshots=input.map(cleanSnapshot);
      const {tx,store,finished}=transaction('readwrite');const result=[];
      try{for(const s of snapshots){const prior=await req(store.get([accountKey,s.conversationId]));const next=merge(prior,s);if(next.status==='stored')await req(store.put({accountKey,conversationId:s.conversationId,...next.record}));result.push({conversationId:s.conversationId,status:next.status});}await finished;return result;}catch(e){try{tx.abort();}catch{}await finished.catch(()=>{});throw e;}
    }
    async function page({after=null,limit=50}={}){
      requireValue((after===null||uuid(after)===after)&&Number.isInteger(limit)&&limit>=1&&limit<=MAX_BATCH,'Invalid statistics page');
      const {store,finished}=transaction('readonly');const rows=await req(store.getAll(range(after),limit));await finished;
      return {rows:rows.map(({accountKey:_,...record})=>record),next:rows.length===limit?rows.at(-1).conversationId:null};
    }
    async function get(id){requireValue(uuid(id)===id,'Invalid conversation ID');const {store,finished}=transaction('readonly');const row=await req(store.get([accountKey,id]));await finished;return row||null;}
    async function clear(){const {store,finished}=transaction('readwrite');await req(store.delete(range(null)));await finished;}
    async function countRows(){const {store,finished}=transaction('readonly');const n=await req(store.count(range(null)));await finished;return n;}
    async function latestPersona(botId){requireValue(uuid(botId)===botId,'Invalid bot ID');const {store,finished}=transaction('readonly');const range=IDBKeyRange.only([accountKey,botId]);const [a,b]=await Promise.all(['complete','partial'].map(kind=>req(store.index('accountBot_'+kind).getAll(range,257))));await finished;if(a.length>256||b.length>256)return null;const rows=[...new Map([...a,...b].map(row=>[row.conversationId,row])).values()];return latestPersonaFromRows(rows,botId);}
    return Object.freeze({putBatch,page,get,clear,countRows,close,latestPersona});
  }
  // Discover existing account namespaces even if the dashboard's account list was lost.
  async function accountCounts(){
    const r=indexedDB.open(DB,VERSION);r.onupgradeneeded=()=>upgrade(r);
    const db=await openResult(r);db.onversionchange=()=>db.close();try{const tx=db.transaction(STORE,'readonly'),finished=done(tx),counts={};
      await new Promise((resolve,reject)=>{const cursor=tx.objectStore(STORE).openKeyCursor();cursor.onerror=()=>reject(cursor.error);cursor.onsuccess=()=>{const c=cursor.result;if(!c){resolve();return;}const k=c.primaryKey?.[0];if(typeof k==='string'&&/^[a-f0-9]{64}$/.test(k))counts[k]=(counts[k]||0)+1;c.continue();};});await finished;return counts;
    }finally{db.close();}
  }
  const api=Object.freeze({schemaVersion:1,databaseVersion:VERSION,createHistoryAccumulator,cleanSnapshot,open,accountCounts});
  if(typeof module==='object'&&module.exports)module.exports=Object.freeze({...api,merge,latestPersonaFromRows});else globalThis.DSQYourStatsStorage=api;
})();
