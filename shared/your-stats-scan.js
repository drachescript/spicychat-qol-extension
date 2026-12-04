/* Read-only two-level native conversation scan. No network or storage until called. */
(()=>{'use strict';
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v)?v.toLowerCase():null;
const need=(v,m)=>{if(!v)throw Error(m);};
const initial=()=>({version:1,outer:'',seeds:null,seedIndex:0,inner:'',rows:null,rowIndex:0,seedFound:false,visited:0,stored:0,enriched:0,skipped:0,bots:0,outerSeen:[],innerSeen:[],finished:false});
function marker(r){return r.last_message_id&&uuid(r.last_message_id)&&r.updatedAt?JSON.stringify([r.last_message_id,String(r.updatedAt).slice(0,80),r.num_messages??r.message_count??null]):null;}
function normalize(r,bot){const id=uuid(r?.id), b=uuid(r?.character_id)||bot;need(id&&b&&(!bot||b===bot),'Invalid conversation or bot identity');return {...r,id,character_id:b};}
async function scan({state=initial(),read,store,storage,checkpoint,check=()=>{},progress=()=>{},maxBots=Infinity,force=false}){
need(state.version===1,'Invalid scan checkpoint'); const startBots=state.bots;let cache={};try{if(typeof chrome!=='undefined'){const data=await chrome.storage.local.get('messageGenerationMetadata');cache=data?.messageGenerationMetadata||{};}}catch{}
 const byConversation=new Map();for(const row of Object.values(cache)){const id=uuid(row?.conversationId);if(!id||row.role!=='bot'||!uuid(row.id))continue;const list=byConversation.get(id)||Object.create(null);list[row.id]=row;byConversation.set(id,list);}
 const candidatesFor=id=>storage.messageEvidenceCandidates?.(byConversation.get(id),id)||[];
 async function evidenceMarker(rows){if(!rows.length||!globalThis.crypto?.subtle)return null;const sorted=rows.slice().sort((a,b)=>a.record.id.localeCompare(b.record.id));const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(sorted)));return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');}

async function save(){await checkpoint(state);progress(state);}
async function call(action,extra={}){check();const r=await read(action,extra);check();need(r?.ok,r?.error||'Native read failed');need(Array.isArray(r.rows)&&r.rows.length<=(action==='history'?10000:100),'Invalid native page');return r;}
function nextCursor(rows,field,old,seen){const next=uuid(rows.at(-1)?.[field]);need(next&&next!==old&&!seen.includes(next),'Native pagination repeated or has no cursor');seen.push(next);need(seen.length<=10000,'Pagination limit reached');return next;}
while(!state.finished&&state.bots-startBots<maxBots){
 check();
 if(!state.seeds){const r=await call('list',{cursor:state.outer});state.seeds=r.rows.map(x=>normalize(x));state.seedIndex=0;if(!state.seeds.length){state.finished=true;await save();break;}await save();}
 if(state.seedIndex>=state.seeds.length){if(state.seeds.length<100){state.finished=true;await save();break;}state.outer=nextCursor(state.seeds,'character_id',state.outer,state.outerSeen);state.seeds=null;await save();continue;}
 const seed=state.seeds[state.seedIndex],bot=seed.character_id;
 if(!state.rows){const r=await call('list',{botId:bot,cursor:state.inner});state.rows=r.rows.map(x=>normalize(x,bot));state.rowIndex=0;state.seedFound ||= state.rows.some(x=>x.id===seed.id);await save();}
 if(state.rowIndex>=state.rows.length){if(state.rows.length<100){need(state.seedFound,'Per-bot list did not contain its known conversation; restart the scan to reconcile changes');state.seedIndex++;state.bots++;state.inner='';state.innerSeen=[];state.seedFound=false;state.rows=null;await save();continue;}state.inner=nextCursor(state.rows,'id',state.inner,state.innerSeen);state.rows=null;await save();continue;}
 const row=state.rows[state.rowIndex],old=await store.get(row.id),m=marker(row),candidates=candidatesFor(row.id),metadataMarker=await evidenceMarker(candidates);check();
 if(!force&&m&&old?.complete?.details?.version>=(storage.historyDetailsVersion||2)&&(!metadataMarker||old.complete.metadataMarker===metadataMarker)&&old.complete.scanMarker===m&&Date.now()-old.complete.capturedAt<7*86400000){const additions={};for(const field of ['botName','botTitle','botAvatar'])if(!old.complete[field]&&row[field])additions[field]=row[field];if(Object.keys(additions).length){const result=await store.putBatch([{...old.complete,...additions}]);need(result[0].status!=='conflict','History identity or capture conflict');if(result[0].status==='enriched')state.enriched=(state.enriched||0)+1;else state.skipped++;}else state.skipped++;}
 else{
  let cursor='',seen=new Set(),n=0,acc=null,complete=false;
  for(let page=0;page<2000;page++){
   const r=await call('history',{botId:bot,conversationId:row.id,cursor});
   if(!acc){need(r.rows.length||!old?.complete?.totals.records,'Empty response for previously recovered chat');acc=storage.createHistoryAccumulator({conversation:{conversationId:row.id,botId:bot,row},history:{expected:Number.isSafeInteger(r.expected)?r.expected:row.num_messages??row.message_count,complete:false,apiMetadata:{userPersona:{id:r.personaId,name:r.personaName}},sync:{checkedAt:Date.now()}}},{attribution:'verified-native',messageEvidence:candidates});}
   acc.add({conversationId:row.id,messages:r.rows});n+=r.rows.length;
   const tail=r.rows.at(-1);if(!r.rows.length||r.rows.length<100||(Object.hasOwn(tail,'prev_id')&&tail.prev_id===null)){complete=true;break;}
   const next=uuid(tail.id);need(next&&next!==cursor&&!seen.has(next),'History pagination repeated');seen.add(next);cursor=next;
  }
  need(complete,'History page limit reached; previous snapshot retained');check();const snapshot=acc.finish({reportedRetrieved:n,sourceComplete:true});snapshot.scanMarker=m;if(metadataMarker)snapshot.metadataMarker=metadataMarker;
  const result=await store.putBatch([snapshot]);need(result[0].status!=='conflict','History identity or capture conflict');if(result[0].status==='stored')state.stored++;else if(result[0].status==='enriched')state.enriched=(state.enriched||0)+1;
 }
 state.rowIndex++;state.visited++;await save();
}
return state;
}
const api={initial,scan,marker};if(typeof module==='object'&&module.exports)module.exports=api;else globalThis.DSQYourStatsScan=Object.freeze(api);
})();
