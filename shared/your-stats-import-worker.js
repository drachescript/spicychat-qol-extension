'use strict';
importScripts('your-stats-details.js','your-stats-storage.js','your-stats-research-import.js');
let running=false,cancelled=false;
const pause=()=>new Promise(resolve=>setTimeout(resolve,0));
self.onmessage=async({data})=>{
  if(data?.type==='cancel'){cancelled=true;return;}
  if(data?.type!=='start'||running)return;
  running=true;cancelled=false;let store;const counts={processed:0,stored:0,enriched:0,duplicate:0,older:0,conflict:0,complete:0,partial:0,failed:0};let current='';
  const check=()=>{if(cancelled)throw Error('Import cancelled');};
  const report=(type,extra={})=>self.postMessage({type,counts:{...counts},...extra});
  try{
    if(!Array.isArray(data.files)||!data.files.length||data.files.length>100||data.confirmed!==true)throw Error('Select up to 100 parts and confirm account attribution');
    let toolkit=null;if(data.toolkitFile){if(data.toolkitFile.size>80*1024*1024)throw Error("Toolkit file exceeds 80 MiB");toolkit=DSQYourStatsStorage.toolkitCandidates(JSON.parse(await data.toolkitFile.text()));}
    const key=await DSQYourStatsResearch.accountKey(data.nativeId),scope=await DSQYourStatsResearch.resumeScope(data.nativeId),modelScope=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('dsq-quota-account-v1:'+data.nativeId))),x=>x.toString(16).padStart(2,'0')).join('');
    // Check every selected manifest and account before any statistics write.
    const archives=[];for(const [i,file] of data.files.entries()){
      check();current=file.name||`Part ${i+1}`;report('progress',{file:current,fileIndex:i+1,fileCount:data.files.length,stage:'Checking ZIP directory and manifest'});
      const archive=await DSQYourStatsResearch.openResearchZip(file);
      if((archive.owner&&await DSQYourStatsResearch.accountKey(archive.owner)!==key)||(archive.scope&&archive.scope!==scope))throw Error('Export account differs from the connected account');
      archives.push(archive);await pause();
    }
    const runs=await DSQYourStatsResearch.planArchives(archives,check,pause);
    report('progress',{file:current,stage:'Checking archived local generation and action evidence'});
    const local=await DSQYourStatsResearch.readLocalObservations(archives,scope,check,pause);
    for(const message of local.warnings)report('warning',{file:current,conversationId:'Local observations',message});
    report('progress',{file:current,stage:'Checking Memory, Rulebook, Story Moment and character coverage'});
    const inventory=await DSQYourStatsResearch.readResearchInventory(archives,check,pause);
    for(const message of inventory.warnings)report('warning',{file:current,conversationId:'Archive inventory',message});
    const total=runs.reduce((n,r)=>n+r.groups.length,0);if(!total&&!local.snapshot)throw Error('No conversation histories or verified local observations in the selected ZIP parts');
    store=await DSQYourStatsStorage.open({enabled:true,accountKey:key});
    const cacheByConversation=new Map();for(const item of Array.isArray(data.messageEvidence)?data.messageEvidence.slice(0,200000):[]){const id=item?.record?.conversationId;if(typeof id!=='string')continue;const v=DSQYourStatsStorage.cleanMessageEvidence(item.record,id);if(!v)continue;const list=cacheByConversation.get(id)||[];list.push({record:v,previousId:item.previousId||null});cacheByConversation.set(id,list);}
    let batch=[],done=0,matchedMetadata=0,modelLedgerWarnings=0;const toolkitMatches=new Set();
    const progress=()=>report('progress',{file:current,done,total,stage:'Importing reconstructed histories'});
    async function flush(){if(!batch.length)return;check();const saved=await store.putBatch(batch);for(let j=0;j<saved.length;j++){counts[saved[j].status]++;counts[batch[j].complete?'complete':'partial']++;counts.processed++;}const retained=batch.flatMap((snap,i)=>saved[i].status==='conflict'?[]:(snap.messageEvidence||[]).filter(DSQYourStatsStorage.modelFieldsPresent));try{for(let i=0;i<retained.length;i+=500)await DSQYourStatsStorage.writeModelEvidence(modelScope,retained.slice(i,i+500));}catch{modelLedgerWarnings++;}done+=batch.length;batch=[];progress();await pause();}
    for(const run of runs){for(const group of run.groups){
      check();current=group.filename;let snap;
      try{snap=await DSQYourStatsResearch.snapshot(group,DSQYourStatsStorage,check,run.metadata,pause,cacheByConversation.get(group.id)||[],toolkit?.byBot);}catch(e){if(cancelled)throw e;counts.failed++;done++;report('warning',{file:current,conversationId:group.id,message:String(e.message||e).slice(0,400)});progress();await pause();continue;}
      if(group.evidenceProblem)report('warning',{file:current,conversationId:group.id,message:group.evidenceProblem});matchedMetadata+=snap.messageEvidence?.length||0;for(const v of snap.messageEvidence||[])if(v.toolkitModel)toolkitMatches.add(v.id);batch.push(snap);if(batch.length>=16)await flush();else await pause();
    }}
    await flush();check();progress();
    const persisted=await store.countRows();store.close();store=null;
    store=await DSQYourStatsStorage.open({enabled:true,accountKey:key});
    if(await store.countRows()!==persisted)throw Error('Saved history count changed after reopening storage');
    report('finished',{cancelled:false,persisted,accountKey:key,localObservations:local.snapshot,localWarnings:local.warnings.length,inventory:inventory.snapshot,inventoryWarnings:inventory.warnings.length,matchedMetadata,modelLedgerWarnings,toolkit:toolkit?{candidates:toolkit.matchedCandidates,matched:toolkitMatches.size,skipped:toolkit.skipped}:null});
  }catch(e){report(cancelled?'finished':'error',{cancelled,message:String(e.message||e).slice(0,500),file:current});}
  finally{store?.close();running=false;}
};
