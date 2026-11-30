'use strict';
importScripts('your-stats-details.js','your-stats-storage.js','your-stats-research-import.js');
let running=false,cancelled=false;
const pause=()=>new Promise(resolve=>setTimeout(resolve,0));
self.onmessage=async({data})=>{
  if(data?.type==='cancel'){cancelled=true;return;}
  if(data?.type!=='start'||running)return;
  running=true;cancelled=false;let store;const counts={processed:0,stored:0,duplicate:0,older:0,conflict:0,complete:0,partial:0,failed:0};let current='';
  const check=()=>{if(cancelled)throw Error('Import cancelled');};
  const report=(type,extra={})=>self.postMessage({type,counts:{...counts},...extra});
  try{
    if(!Array.isArray(data.files)||!data.files.length||data.files.length>100||data.confirmed!==true)throw Error('Select up to 100 parts and confirm account attribution');
    const key=await DSQYourStatsResearch.accountKey(data.nativeId);
    // Validate every part's declared account before committing any records.
    const archives=[];for(const file of data.files){check();const archive=await DSQYourStatsResearch.openResearchZip(file);if(archive.owner&&await DSQYourStatsResearch.accountKey(archive.owner)!==key)throw Error('Export account differs from the connected account');archives.push(archive);await pause();}
    const metadata=new Map();for(const archive of archives){check();for(const [id,m] of await archive.characterMetadata())metadata.set(id,m);await pause();}
    store=await DSQYourStatsStorage.open({enabled:true,accountKey:key});
    for(let i=0;i<data.files.length;i++){
      check();const file=data.files[i];current=file.name||`Part ${i+1}`;
      report('progress',{file:current,fileIndex:i+1,fileCount:data.files.length,stage:'Checking ZIP directory and manifest'});
      const archive=archives[i];let batch=[],done=0;
      async function flush(){if(!batch.length)return;check();const saved=await store.putBatch(batch);for(let j=0;j<saved.length;j++){counts[saved[j].status]++;counts[batch[j].complete?'complete':'partial']++;counts.processed++;}done+=batch.length;batch=[];report('progress',{file:current,fileIndex:i+1,fileCount:data.files.length,part:archive.part,done,total:archive.groups.length,stage:'Importing history'});await pause();}
      for(const group of archive.groups){
        check();let snap;try{snap=await archive.snapshot(group,DSQYourStatsStorage,check,metadata);}catch(e){if(cancelled)throw e;counts.failed++;done++;report('warning',{file:current,conversationId:group.id,message:String(e.message||e).slice(0,400)});await pause();continue;}
        batch.push(snap);if(batch.length>=16)await flush();else await pause();
      }
      await flush();report('progress',{file:current,fileIndex:i+1,fileCount:data.files.length,part:archive.part,done,total:archive.groups.length,stage:archive.groups.length?'Part processed':'No conversation histories in this part'});
    }
    const persisted=await store.countRows();store.close();store=null;
    store=await DSQYourStatsStorage.open({enabled:true,accountKey:key});
    if(await store.countRows()!==persisted)throw Error('Saved history count changed after reopening storage');
    report('finished',{cancelled:false,persisted,accountKey:key});
  }catch(e){report(cancelled?'finished':'error',{cancelled,message:String(e.message||e).slice(0,500),file:current});}
  finally{store?.close();running=false;}
};
