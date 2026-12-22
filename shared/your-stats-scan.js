/* Read-only two-level native conversation scan. No network or storage until called. */
(()=>{'use strict';
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v)?v.toLowerCase():null;
const need=(v,m)=>{if(!v)throw Error(m);};
const initial=()=>({version:1,outer:'',seeds:null,seedIndex:0,inner:'',rows:null,rowIndex:0,seedFound:false,visited:0,stored:0,enriched:0,skipped:0,bots:0,outerSeen:[],innerSeen:[],finished:false});
function marker(r){return r.last_message_id&&uuid(r.last_message_id)&&r.updatedAt?JSON.stringify([r.last_message_id,String(r.updatedAt).slice(0,80),r.num_messages??r.message_count??null]):null;}
function normalize(r,bot){const id=uuid(r?.id), b=uuid(r?.character_id)||bot;need(id&&b&&(!bot||b===bot),'Invalid conversation or bot identity');return {...r,id,character_id:b};}
async function scan({state=initial(),read,store,storage,checkpoint,check=()=>{},progress=()=>{},maxBots=Infinity,force=false,resume=null,checkpointLane=null,pageProgress=()=>{},invalidations={},inventoryRows=null,completeProgress=()=>{},inventoryProgress=()=>{},cloneIdentities=new Set()}){
need(state.version===1,'Invalid scan checkpoint');
const durable=checkpointLane!==null;if(durable){need(!!store.checkpointAppend&&!!store.checkpointLoad&&!!store.checkpointClear&&!!globalThis.crypto?.subtle,'Durable history checkpoint unavailable');resume||={};}
const resetResume=()=>{if(resume)for(const key of Object.keys(resume))delete resume[key];};
async function headKey(r){
 const items=r.rows.map(x=>[x.id,x.prev_id??null,x.createdAt??null,x.role??null,x.is_alternative??null,x.content??null,x.image_url??null,x.audio_url??null,x.greeting_audio_url??null]);
 if(!durable)return JSON.stringify(items.map(x=>x.slice(0,3)));
 const data=JSON.stringify([items,r.expected??null,r.personaId??null,r.personaName??null]);
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data));return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
 const startBots=state.bots;let cache={};try{if(typeof chrome!=='undefined'){const data=await chrome.storage.local.get('messageGenerationMetadata');cache=data?.messageGenerationMetadata||{};}}catch{}
 const byConversation=new Map();for(const row of Object.values(cache)){const id=uuid(row?.conversationId);if(!id||row.role!=='bot'||!uuid(row.id))continue;const list=byConversation.get(id)||Object.create(null);list[row.id]=row;byConversation.set(id,list);}
 const candidatesFor=id=>storage.messageEvidenceCandidates?.(byConversation.get(id),id)||[];
 async function evidenceMarker(rows){if(!rows.length||!globalThis.crypto?.subtle)return null;const sorted=rows.slice().sort((a,b)=>a.record.id.localeCompare(b.record.id));const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(sorted)));return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');}

async function save(){await checkpoint(state);progress(state);}
async function call(action,extra={}){check();const r=await read(action,extra);check();need(r?.ok,r?.error||'Native read failed');need(Array.isArray(r.rows)&&r.rows.length<=(action==='history'?10000:100),'Invalid native page');return r;}
function nextCursor(rows,field,old,seen){const next=uuid(rows.at(-1)?.[field]);need(next&&next!==old&&!seen.includes(next),'Native pagination repeated or has no cursor');seen.push(next);need(seen.length<=10000,'Pagination limit reached');return next;}
while(!state.finished&&state.bots-startBots<maxBots){
 check();
 if(!state.seeds){const r=await call('list',{cursor:state.outer});state.seeds=r.rows.map(x=>normalize(x));state.seedIndex=0;if(!state.seeds.length){state.finished=true;await save();break;}await save();}
 if(state.seedIndex>=state.seeds.length){if(state.targeted||state.inventoryPlan||state.seeds.length<100){state.finished=true;await save();break;}state.outer=nextCursor(state.seeds,'character_id',state.outer,state.outerSeen);state.seeds=null;await save();continue;}
 const seed=state.seeds[state.seedIndex],bot=seed.character_id;
 if(!state.rows){const cached=inventoryRows?.get(bot);state.rowsFromInventory=!!cached&&!state.inner&&!state.targeted;const r=state.targeted?{rows:[seed]}:state.rowsFromInventory?{rows:cached}:await call('list',{botId:bot,cursor:state.inner});state.rows=r.rows.map(x=>normalize(x,bot));if(state.rowsFromInventory)inventoryProgress(state.rows.length);state.rowIndex=0;state.seedFound ||= state.rows.some(x=>x.id===seed.id);await save();}
 if(state.rowIndex>=state.rows.length){if(state.rowsFromInventory||state.rows.length<100){need(state.seedFound,'Per-bot list did not contain its known conversation; restart the scan to reconcile changes');state.seedIndex++;state.bots++;state.inner='';state.innerSeen=[];state.seedFound=false;state.rows=null;state.rowsFromInventory=false;await save();continue;}state.inner=nextCursor(state.rows,'id',state.inner,state.innerSeen);state.rows=null;await save();continue;}
 const row=state.rows[state.rowIndex],old=await store.get(row.id),nativeMarker=marker(row),dirty=invalidations[row.id]?.bot===bot?invalidations[row.id].at:0,m=dirty?(nativeMarker||'')+'|mutation:'+dirty:nativeMarker,candidates=candidatesFor(row.id),metadataMarker=await evidenceMarker(candidates),identity=JSON.stringify([bot,row.id,m,metadataMarker]);check();let completedJournal=false;
 if(!force&&m&&old?.complete?.details?.version>=(storage.historyDetailsVersion||2)&&(!metadataMarker||old.complete.metadataMarker===metadataMarker)&&old.complete.scanMarker===m&&Date.now()-old.complete.capturedAt<7*86400000){const additions={};for(const field of ['botName','botTitle','botAvatar'])if(!old.complete[field]&&row[field])additions[field]=row[field];if(Object.keys(additions).length){const result=await store.putBatch([{...old.complete,...additions}]);need(result[0].status!=='conflict','History identity or capture conflict');if(result[0].status==='enriched')state.enriched=(state.enriched||0)+1;else state.skipped++;}else state.skipped++;}
 else{
  if(resume&&resume.identity!==identity)resetResume();
  let header=durable?await store.checkpointHeader(checkpointLane):null;
  if(header?.identity!==identity)header=null;
  if(header&&(!resume?.acc||resume.header?.pages!==header.pages)){
    resetResume();
    const saved=await store.checkpointLoad(checkpointLane);
    need(saved?.header?.identity===identity&&saved.header.pages===header.pages,'History checkpoint changed during restore');
    header=saved.header;
    const acc=storage.createHistoryAccumulator({conversation:{conversationId:row.id,botId:bot,row},history:{expected:header.expected,complete:false,apiMetadata:{userPersona:{id:header.personaId,name:header.personaName},nativeHeaderFeatures:header.nativeHeaderFeatures},sync:{checkedAt:header.capturedAt}}},{attribution:'verified-native',messageEvidence:candidates,collectIdentities:cloneIdentities.has(row.id)});
    const seen=new Set();let n=0;
    for(let i=0;i<saved.pages.length;i++){const page=saved.pages[i];need(!page.terminal||i===saved.pages.length-1,'Unexpected terminal checkpoint page');acc.addCompact(page.rows);n+=page.rows.length;if(!page.terminal){need(uuid(page.cursor)===page.cursor&&!seen.has(page.cursor),'Invalid checkpoint continuation');seen.add(page.cursor);}}
    need(n===header.records&&saved.pages.at(-1).cursor===header.cursor&&saved.pages.at(-1).terminal===header.terminal,'Checkpoint cursor/count mismatch');
    Object.assign(resume,{identity,header,head:header.head,cursor:header.cursor,seen,n,acc});pageProgress({pages:header.pages,records:n,restored:true});
  }
  // A durable header is authoritative, not an uncommitted in-memory page.
  if(durable&&!header)resetResume();
  let firstPage=null;
  if(resume?.cursor||header?.terminal||resume?.terminal){
    firstPage=await call('history',{botId:bot,conversationId:row.id,cursor:''});
    if(await headKey(firstPage)!==resume.head){if(durable)await store.checkpointClear(checkpointLane,identity);resetResume();header=null;}
    else firstPage=null;
  }
  let cursor=resume?.cursor||'',seen=resume?.seen||new Set(),n=resume?.n||0,acc=resume?.acc||null,complete=header?.terminal===true||resume?.terminal===true;
  if(resume){resume.identity=identity;resume.seen=seen;}
  for(let page=seen.size;!complete&&page<2000;page++){
   const r=firstPage||await call('history',{botId:bot,conversationId:row.id,cursor});firstPage=null;
   const head=cursor?(header?.head||resume?.head):await headKey(r);
   if(resume&&!cursor)resume.head=head;
   if(!acc){
     need(r.rows.length||!old?.complete?.totals.records||invalidations[row.id]?.bot===bot&&invalidations[row.id]?.kind==='clear'&&r.expected===0,'Empty response for previously recovered chat');
     const expected=Number.isSafeInteger(r.expected)?r.expected:row.num_messages??row.message_count,capturedAt=Date.now(),personaId=uuid(r.personaId),personaName=typeof r.personaName==='string'?r.personaName.slice(0,200):'';
     acc=storage.createHistoryAccumulator({conversation:{conversationId:row.id,botId:bot,row},history:{expected,complete:false,apiMetadata:{userPersona:{id:r.personaId,name:r.personaName},nativeHeaderFeatures:r.nativeHeaderFeatures},sync:{checkedAt:capturedAt}}},{attribution:'verified-native',messageEvidence:candidates,collectIdentities:cloneIdentities.has(row.id)});
     if(durable)header={version:1,identity,head,expected:expected??null,personaId,personaName,nativeHeaderFeatures:r.nativeHeaderFeatures,capturedAt,pages:0,records:0};
   }
   const tail=r.rows.at(-1),terminal=!r.rows.length||r.rows.length<100||(Object.hasOwn(tail,'prev_id')&&tail.prev_id===null);
   const next=terminal?cursor:uuid(tail.id);
   if(!terminal)need(next&&next!==cursor&&!seen.has(next)&&seen.size<1999,'History pagination repeated or page limit reached; previous snapshot retained');
   // Do not advance either cursor until the page and manifest are committed together.
   try{
     const compact=acc.add({conversationId:row.id,messages:r.rows});
     const newCount=n+r.rows.length;
     if(durable){const updated={...header,head,cursor:next,pages:header.pages+1,records:newCount,terminal};const at=Date.now();await store.checkpointAppend(checkpointLane,updated,compact);header=updated;pageProgress({pages:header.pages,records:newCount,checkpointMs:Date.now()-at});}
     n=newCount;if(!terminal)seen.add(next);cursor=next;complete=terminal;
     if(resume)Object.assign(resume,{identity,header,head,cursor,n,acc,seen,terminal});
   }catch(e){resetResume();throw e;}
   check();
  }
  need(complete,'History page limit reached; previous snapshot retained');check();
  // finish() consumes the accumulator. Keep the terminal journal until the
  // statistics transaction AND outer conversation cursor have both committed.
  resetResume();
  const snapshot=acc.finish({reportedRetrieved:n,sourceComplete:true});snapshot.scanMarker=m;if(metadataMarker)snapshot.metadataMarker=metadataMarker;
  const result=await store.putBatch([snapshot]);need(result[0].status!=='conflict','History identity or capture conflict');completedJournal=durable;completeProgress(snapshot);if(!snapshot.complete)state.partial=(state.partial||0)+1;if(result[0].status==='stored')state.stored++;else if(result[0].status==='enriched')state.enriched=(state.enriched||0)+1;
 }
 state.rowIndex++;state.visited++;await save();if(completedJournal)await store.checkpointClear(checkpointLane,identity);
}
if(durable&&state.finished)await store.checkpointClear(checkpointLane);
return state;
}
const api={initial,scan,marker};if(typeof module==='object'&&module.exports)module.exports=api;else globalThis.DSQYourStatsScan=Object.freeze(api);
})();
