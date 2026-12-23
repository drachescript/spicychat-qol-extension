// Offline Research ZIP consolidation. Reuses the Research v2 reader and keeps
// original compressed entry bytes; no account reads, network, or checkpoints.
(() => {
  'use strict';
  const MAX_ZIP=250_000_000, TARGET=245_000_000, MAX_ENTRIES=60_000;
  const encoder=new TextEncoder();
  const fail=(ok,message)=>{if(!ok)throw Error(message);};
  const uint=(v,min=0)=>Number.isSafeInteger(v)&&v>=min;
  const bounded=v=>typeof v==='string'&&v.length>0&&v.length<=160;
  const sizeOf=e=>e.compressed+76+256+encoder.encode(e.name).length*4;
  const maxEntry=32*1024*1024;
  function makeZip(entries,max=MAX_ZIP){
    fail(entries.length>0&&entries.length<=MAX_ENTRIES,'ZIP entry limit exceeded');
    let offset=0,directorySize=0;
    const body=[],directory=[];
    const u16=(v,o,n)=>v.setUint16(o,n,true),u32=(v,o,n)=>v.setUint32(o,n,true);
    const date=new Date(),dt=((Math.min(2107,Math.max(1980,date.getFullYear()))-1980)<<9)|((date.getMonth()+1)<<5)|date.getDate();
    const tm=(date.getHours()<<11)|(date.getMinutes()<<5)|(date.getSeconds()>>1);
    for(const e of entries){
      const name=encoder.encode(e.name),n=name.length;
      fail(e.data.size===e.compressed&&uint(e.size)&&e.size<=maxEntry&&e.compressed<=maxEntry&&[0,8].includes(e.method),'Invalid ZIP entry');
      const local=new Uint8Array(30+n),l=new DataView(local.buffer);
      u32(l,0,0x04034b50);u16(l,4,20);u16(l,6,0x800);u16(l,8,e.method);u16(l,10,tm);u16(l,12,dt);
      u32(l,14,e.crc);u32(l,18,e.compressed);u32(l,22,e.size);u16(l,26,n);local.set(name,30);
      const central=new Uint8Array(46+n),c=new DataView(central.buffer);
      u32(c,0,0x02014b50);u16(c,4,20);u16(c,6,20);u16(c,8,0x800);u16(c,10,e.method);u16(c,12,tm);u16(c,14,dt);
      u32(c,16,e.crc);u32(c,20,e.compressed);u32(c,24,e.size);u16(c,28,n);u32(c,42,offset);central.set(name,46);
      body.push(local,e.data);directory.push(central);offset+=local.length+e.compressed;directorySize+=central.length;
    }
    const tail=new Uint8Array(22),end=new DataView(tail.buffer);
    u32(end,0,0x06054b50);u16(end,8,entries.length);u16(end,10,entries.length);u32(end,12,directorySize);u32(end,16,offset);
    fail(offset+directorySize+22<=max,'Merged ZIP exceeds the 250 MB limit');
    return new Blob([...body,...directory,tail],{type:'application/zip'});
  }
  function makeManifestEntry(manifest,crc32){
    const bytes=encoder.encode(JSON.stringify(manifest));
    return {name:'manifest.json',method:0,crc:crc32(bytes),size:bytes.length,compressed:bytes.length,data:new Blob([bytes])};
  }
  async function mergeSpeedZips(files,{check=()=>{},progress=()=>{},confirmUnidentified=()=>false,target=TARGET,max=MAX_ZIP,entryLimit=MAX_ENTRIES}={}){
    fail(files.length>=2,'Choose at least two Research ZIP parts.');
    fail(files.length<=2000,'Select at most 2,000 ZIP parts at once.');
    const api=globalThis.DSQYourStatsResearch;
    fail(api?.openResearchZip,'Research ZIP reader unavailable.');
    const sources=[];let inputEntries=0,normal=false,hasSpeed=false;
    for(const [index,file] of files.entries()){
      check();progress({phase:'Inspecting ZIPs',done:index,total:files.length});
      const a=await api.openResearchZip(file),s=a.manifest.summary;
      const speed=s?.exportMode==='messages-only-speed',full=s?.exportMode==='incremental-changed-conversations';
      fail(speed||full,'Unsupported Research Export mode.');
      normal||=full;hasSpeed||=speed;
      if(speed){
        fail(uint(s.fromConversation,1)&&uint(s.throughConversation,s.fromConversation)&&uint(s.selectedConversations,s.throughConversation)&&uint(s.messagesInThisPart),'Missing or invalid Speed snapshot range.');
        fail(a.groups.length===s.throughConversation-s.fromConversation+1&&a.groups.length>0,'Conversation count does not match the Speed snapshot range.');
        fail(s.snapshotId==null||bounded(s.snapshotId),'Invalid snapshot identity.');
        fail(a.declaredPaths.length===a.groups.reduce((n,g)=>n+1+g.chunks.size,0)&&a.groups.every(g=>g.meta&&g.chunks.size&&!g.evidence),'Unexpected or incomplete Speed ZIP contents.');
      }
      inputEntries+=a.declaredPaths.length;fail(inputEntries<=250000,'Too many entries for one merge. Select fewer files.');
      sources.push({a,s,speed});
    }
    // Account scope is authoritative; older native-ID-only parts can be
    // matched using the exact same scope derivation as Research Import.
    let sourceScope=null,sourceOwner=null,anonymous=0;
    for(const {a,s} of sources){
      const derived=a.owner?await api.resumeScope(a.owner):null;
      fail(!a.scope||!derived||a.scope===derived,'Inconsistent export account identity.');
      const scope=a.scope||derived;
      const prior=s.merge?.accountEvidence?.knownScope??null;
      fail(prior===null||typeof prior==='string'&&/^[a-f0-9]{64}$/.test(prior),'Invalid retained account evidence.');
      fail(!scope||!prior||scope===prior,'Inconsistent retained account identity.');
      // A manual confirmation does not verify the account of unknown parts.
      // Retain any known scope only as a future mismatch constraint.
      if(!scope)anonymous++;
      const constraint=scope||prior;
      fail(!sourceScope||!constraint||sourceScope===constraint,'ZIP parts contain different account identities.');
      fail(!sourceOwner||!a.owner||sourceOwner===a.owner,'ZIP parts contain different account identities.');
      sourceScope=sourceScope||constraint;sourceOwner=sourceOwner||a.owner;
    }
    const snapshotKey=({a,s})=>s.snapshotId?'snapshot:'+s.snapshotId:a.run?'run:'+a.run:null;
    const first=sources[0],snapshot=first.s.snapshotId??first.a.run;
    const sameSnapshot=!!snapshotKey(first)&&sources.every(x=>snapshotKey(x)===snapshotKey(first)&&x.s.selectedConversations===first.s.selectedConversations&&x.s.merge?.mode!=='combined-exports'&&x.s.speedDelta!==true);
    const sameAnonymousRun=anonymous===sources.length&&((normal&&!hasSpeed)||sameSnapshot)&&first.a.run&&sources.every(x=>x.a.run===first.a.run);
    const manualAccountConfirmation=anonymous>0&&!sameAnonymousRun;
    if(manualAccountConfirmation){
      check();
      fail(await confirmUnidentified({unidentified:anonymous,total:sources.length,knownAccount:!!sourceScope})===true,'Cannot verify a shared account: confirmation required. Original ZIPs are unchanged.');
      check();
    }
    const accountStatus=manualAccountConfirmation||sources.some(x=>x.s.merge?.accountEvidence?.status==='user-confirmed-unverified')?'user-confirmed-unverified':anonymous?'unidentified-same-run':'matching-account-identifiers';
    const accountEvidence={status:accountStatus,...(sourceScope?{knownScope:sourceScope}:{})};
    sources.sort((x,y)=>x.s.fromConversation-y.s.fromConversation||x.a.generatedAt.localeCompare(y.a.generatedAt)||String(x.a.run).localeCompare(String(y.a.run)));
    const dateMs=v=>typeof v==='number'?(Number.isFinite(v)&&v>0?v:0):typeof v==='string'?(Date.parse(v)||0):0;
    const winners=new Map();
    let done=0,duplicates=0,retainedVerified=0,ambiguous=0;
    const total=sources.reduce((n,x)=>n+x.a.groups.length,0);
    // A fresh container timestamp must never make an old repacked history
    // appear newer. For old merged parts use their original range receipt.
    function chronology(a,s,m,group,index){
      const receipt=s.merge?.conversationSources?.[group.id];
      const originalPart=s.merge?.sourceParts?.find(p=>p.fromConversation<=s.fromConversation+index&&p.throughConversation>=s.fromConversation+index);
      const date=receipt?dateMs(receipt.sourceGeneratedAt):s.merge?dateMs(originalPart?.generatedAt):dateMs(a.generatedAt);
      return {checkedAt:dateMs(m.history.sync?.checkedAt)||dateMs(receipt?.checkedAt),sourceGeneratedAt:date,
        sourceRunId:receipt?.sourceRunId??(s.merge?originalPart?.runId:a.run)??null,
        sourcePart:receipt?.sourcePart??(s.merge?originalPart?.part:a.part)??null};
    }
    function quality(h){
      const e=h.evidence,p=e?.pagination,status=p?.status,terminal=p?.terminalEvidence||h.paginationEvidence;
      if(h.complete!==true||status==='incomplete-or-reused'||p?.syncMode==='catch-up-failed'||e?.duplicateRows>0||e?.invalidIds>0)return 0;
      if(status==='observed-terminal'||status==='retained-checkpoint-not-full-reread'||['explicit-root','empty-page','short-page','checkpoint-anchor'].includes(terminal))return 2;
      return 1; // legacy complete flag without retained pagination proof
    }
    function compare(old,next){
      if(old.quality!==next.quality)return next.quality-old.quality;
      const oldAt=old.receipt.checkedAt||old.receipt.sourceGeneratedAt,nextAt=next.receipt.checkedAt||next.receipt.sourceGeneratedAt;
      if(oldAt!==nextAt)return nextAt-oldAt;
      if(old.fingerprint===next.fingerprint)return 0;
      ambiguous++;
      // Same timestamp (or no timestamp): deterministic, not a claim of
      // recency. Compare original evidence rather than selection order.
      return next.fingerprint.localeCompare(old.fingerprint);
    }
    if(normal)return mergeNormalResearch(sources,{mixed:hasSpeed,api,check,progress,target,max,entryLimit,accountStatus,accountEvidence,sourceScope:anonymous?null:sourceScope,sourceOwner:anonymous?null:sourceOwner,dateMs,quality,compare});
    for(const {a,s} of sources){
      let sourceMessages=0,index=0;
      for(const group of a.groups){
        check();progress({phase:'Verifying exported conversations',done,total});
        const metadata=await a.readVerifiedJson(group.meta),m=metadata.value;
        fail(m?.conversation?.conversationId?.toLowerCase()===group.id&&m.exportMode==='messages-only-speed','Invalid Speed conversation metadata.');
        fail(uint(m.history?.retrieved),'Missing retrieved message count.');
        const entries=[metadata.packed];let count=0;
        for(let i=1;i<=group.chunks.size;i++){
          check();fail(group.chunks.has(i),'Missing message chunk.');
          const {value,packed}=await a.readVerifiedJson(group.chunks.get(i));
          fail(value?.conversationId?.toLowerCase()===group.id&&value.order==='oldest-first'&&Array.isArray(value.messages),'Invalid message chunk identity or order.');
          count+=value.messages.length;entries.push(packed);
        }
        fail(count===m.history.retrieved,'Conversation message total does not match its export metadata.');
        const q=quality(m.history),receipt=chronology(a,s,m,group,index);
        const next={id:group.id,entries,count,quality:q,receipt,position:s.fromConversation+index,
          fingerprint:entries.map(e=>e.size+':'+e.crc).join(','),warning:!!m.history.countWarning,legacy:m.history.paginationEvidence==='legacy-checkpoint'};
        const old=winners.get(group.id);
        if(old){
          duplicates++;
          if(old.quality===2&&q<2||q===2&&old.quality<2)retainedVerified++;
          if(compare(old,next)>0)winners.set(group.id,next);
        }else winners.set(group.id,next);
        index++;sourceMessages+=count;done++;
      }
      fail(sourceMessages===s.messagesInThisPart,'Part message total does not match its manifest.');
    }
    const chosen=[...winners.values()].sort((x,y)=>x.position-y.position||x.id.localeCompare(y.id));
    // Only claim original snapshot coverage when all original positions
    // appear exactly once in a contiguous range. Unions are not live inventories.
    const contiguous=!manualAccountConfirmation&&sameSnapshot&&chosen.every((x,i)=>x.position===chosen[0].position+i)&&
      sources.every(({a,s})=>a.groups.every((g,i)=>winners.get(g.id).position===s.fromConversation+i));
    const selected=contiguous?first.s.selectedConversations:chosen.length;
    const start=contiguous?chosen[0].position:1,end=start+chosen.length-1;
    const complete=contiguous&&start===1&&end===selected&&sources.some(x=>x.s.throughConversation===selected&&x.s.completeSnapshot===true);
    const runId=crypto.randomUUID().replaceAll('-','');
    const identity={runId,analyticsContract:'dsq-research-analytics-v1',...((!anonymous&&(sourceScope||sourceOwner))?{account:{...(sourceScope?{resumeScope:sourceScope}:{}),...(sourceOwner?{nativeId:sourceOwner}:{})}}:{})};
    const totalMessages=chosen.reduce((n,x)=>n+x.count,0);
    fail(uint(totalMessages),'Message total exceeds supported range.');
    const outputs=[];
    let current=[],receipts={},estimated=0,from=start,through=from-1,partMessages=0,discrepancies=0,legacy=0;
    function flush(){
      check();if(!current.length)return;
      const part=outputs.length+1,summary={exportMode:'messages-only-speed',snapshotId:contiguous?snapshot:runId,botSelection:'all',selectedConversations:selected,fromConversation:from,throughConversation:through,messagesInThisPart:partMessages,
        includes:{messages:true,memories:false,characterDefinitions:false,lorebooks:false,rulebooks:false,storyResearch:false},finalizationReason:'local-zip-merge',completeSnapshot:complete&&through===selected,
        historyCoverage:'preserved-source-export-evidence',nativeHistoryCompleteness:'not-independently-proven',countDiscrepanciesInPart:discrepancies,legacyHistoriesInPart:legacy,priorLegacyPartCoverageUnknown:sources.some(x=>x.s.priorLegacyPartCoverageUnknown===true),
        merge:{version:2,mode:contiguous?'snapshot-range':'combined-exports',sourcePartCount:sources.length,selectedRangeComplete:complete,accountEvidence,conversationSources:receipts}};
      const manifest={format:'ds-chat-memory-character-research-v2',...identity,generatedAt:new Date().toISOString(),part,selection:{botLimit:'all'},safetyLimits:{compressedBytesPerPart:MAX_ZIP},summary,files:current.map(e=>({path:e.name,bytes:e.size,compressedBytes:e.compressed,crc32:e.crc}))};
      const manifestEntry=makeManifestEntry(manifest,api.crc32);
      const blob=makeZip([manifestEntry,...current],max);
      outputs.push({name:`spicychat-research-speed-${runId}-part-${String(part).padStart(3,'0')}.zip`,blob,conversations:through-from+1,messages:partMessages});
      current=[];receipts={};estimated=0;partMessages=0;discrepancies=0;legacy=0;from=through+1;
    }
    for(const x of chosen){
      check();progress({phase:'Packing selected histories',done:through-start+1,total:chosen.length});
      const bytes=x.entries.reduce((n,e)=>n+sizeOf(e),0)+encoder.encode(JSON.stringify(x.receipt)).length+100;
      fail(bytes<=target&&x.entries.length+1<=entryLimit,'One conversation exceeds the output part limit; cannot split it safely.');
      if(current.length&&(estimated+bytes>target||current.length+x.entries.length+1>entryLimit))flush();
      current.push(...x.entries);receipts[x.id]=x.receipt;estimated+=bytes;through++;partMessages+=x.count;
      if(x.warning)discrepancies++;if(x.legacy)legacy++;
    }
    flush();check();progress({phase:'Complete',done:chosen.length,total:chosen.length});
    return {outputs,conversations:chosen.length,messages:totalMessages,complete,combined:!contiguous,from:start,through:end,selected,sourceCount:sources.length,accountStatus,duplicates,retainedVerified,ambiguous,partial:chosen.filter(x=>x.quality===0).length,legacy:chosen.filter(x=>x.quality===1).length};
  }
  // Normal research files may cross ZIP boundaries. Reconstruct each source
  // run first; never assemble a conversation from unrelated export runs.
  async function mergeNormalResearch(sources,ctx){
    const {mixed,api,check,progress,target,max,entryLimit,accountStatus,accountEvidence,sourceScope,sourceOwner,dateMs,quality}=ctx;
    const uuid='[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
    const chatPath=new RegExp('^conversations/('+uuid+')/(conversation\\.json|messages-(\\d{4,})\\.json|memories\\.json|rulebook-states\\.json|story-moments\\.json|ooc-directives\\.json|generation-metadata\\.json|historical-research-(?:rulebook-states|story-moments|ooc-directives|generation-metadata)\\.json|previously-saved-unavailable-\\d{4,}\\.json)$','i');
    const characterPath=new RegExp('^characters/('+uuid+')\\.json$','i');
    const localPath=/^local-observations\/(coverage|(?:generations|actions)-\d{6,})\.json$/;
    const runs=new Map(),history=new Map(),characters=new Map(),memories=new Map(),historicalSidecars=new Map(),local={generations:new Map(),actions:new Map()};
    let duplicates=0,retainedVerified=0,ambiguous=0,done=0,localAt=0,observationSources=0,localPartial=false,localVerified=true;
    const total=sources.reduce((n,x)=>n+x.a.declaredPaths.length,0);
    const same=(x,y)=>x.packed.crc===y.packed.crc&&x.packed.size===y.packed.size;
    const rank=(old,next)=>{
      if(!old)return true;
      if(old.quality!==next.quality)return next.quality>old.quality;
      if(old.at!==next.at)return next.at>old.at;
      if(old.fingerprint!==next.fingerprint){ambiguous++;return next.fingerprint>old.fingerprint;}
      return false;
    };
    function sourceReceipt(a,s,path,value,at){
      const id=chatPath.exec(path)?.[1]?.toLowerCase();
      const prior=s.merge?.fileSources?.[path]??(id?s.merge?.conversationSources?.[id]:null);
      const oldIndex=id&&s.merge?.sourceParts?a.groups.findIndex(g=>g.id===id):-1;
      const oldPart=oldIndex>=0?s.merge.sourceParts.find(p=>p.fromConversation<=s.fromConversation+oldIndex&&p.throughConversation>=s.fromConversation+oldIndex):null;
      const date=prior?dateMs(prior.sourceGeneratedAt):s.merge?dateMs(oldPart?.generatedAt):dateMs(a.generatedAt);
      const mode=prior?.sourceExportMode??value?.mergeHistorySource??s.exportMode;
      return {checkedAt:dateMs(at)||dateMs(prior?.checkedAt),sourceGeneratedAt:date,sourceRunId:prior?.sourceRunId??oldPart?.runId??a.run??null,sourcePart:prior?.sourcePart??oldPart?.part??a.part,
        sourceExportMode:mode==='messages-only-speed'?'messages-only-speed':'incremental-changed-conversations'};
    }
    function candidate(record,q){return {...record,quality:q,at:record.receipt.checkedAt||record.receipt.sourceGeneratedAt,fingerprint:record.packed.size+':'+record.packed.crc};}
    async function pack(name,value){
      const bytes=encoder.encode(JSON.stringify(value));
      fail(bytes.length<=maxEntry,'Merged JSON entry is too large.');
      let data=new Blob([bytes]),method=0;
      try{const compressed=await new Response(data.stream().pipeThrough(new CompressionStream('deflate-raw'))).blob();if(compressed.size<data.size){data=compressed;method=8;}}catch{/* Stored ZIP entry is portable. */}
      return {name,method,crc:api.crc32(bytes),size:bytes.length,compressed:data.size,data};
    }
    for(const [i,x] of sources.entries()){
      const key=x.speed?'speed-file:'+i:'normal:'+(x.a.run||'unidentified-file:'+i),list=runs.get(key)||[];list.push(x);runs.set(key,list);
    }
    for(const parts of runs.values()){
      const groups=new Map(),observations=new Map();
      for(const {a,s,speed} of parts){
        let sourceMessages=0;
        for(const path of a.declaredPaths){
          check();progress({phase:'Verifying Research ZIP entries',done:done++,total});
          const match=chatPath.exec(path),bot=characterPath.exec(path);
          fail(match||bot||localPath.test(path),'Unsupported Research entry: '+path);
          const {value,packed}=await a.readVerifiedJson(path);
          const name=path.toLowerCase(),receipt=sourceReceipt(a,s,path,value,match?.[2]==='conversation.json'?value?.history?.sync?.checkedAt:match?.[2]==='memories.json'?value?.checkedAt:bot?value?.fetchedAt:null);
          const record={value,packed,receipt,source:a};
          if(bot){
            const id=bot[1].toLowerCase();
            fail(value?.schema==='ds-research-character-v1'&&value.botId?.toLowerCase()===id,'Character metadata identity mismatch.');
            const live=value.fetchStatus==='present'&&!value.historicalFallback&&!value.lastRefreshError;
            const linkedIncomplete=(value.linkedLorebooks||[]).some(x=>x.paginationComplete!==true||!['present','empty'].includes(x.status));
            const next=candidate(record,live?(linkedIncomplete?2:3):value.fetchStatus==='present'?1:0),old=characters.get(id);
            if(rank(old,next))characters.set(id,next);
          }else if(match){
            const id=match[1].toLowerCase(),file=match[2].toLowerCase();
            fail((file==='conversation.json'?value?.conversation?.conversationId:value?.conversationId)?.toLowerCase()===id,'Conversation entry identity mismatch.');
            const g=groups.get(id)||new Map();groups.set(id,g);
            if(speed&&file==='conversation.json')fail(value.exportMode==='messages-only-speed','Invalid Speed conversation metadata.');
            if(speed&&/^messages-\d+\.json$/.test(file)){fail(value.order==='oldest-first'&&Array.isArray(value.messages),'Invalid Speed message chunk.');sourceMessages+=value.messages.length;}
            if(g.has(file)){fail(same(g.get(file),record),'Conflicting entries in the same Research run.');continue;}
            // Keep only parsed metadata required for decisions; messages and
            // story data stay in original compressed slices.
            if(/^messages-\d+\.json$/.test(file)){
              fail(value.order==='oldest-first'&&Array.isArray(value.messages),'Invalid Research message chunk.');
              record.value={count:value.messages.length};
            }else if(file.startsWith('previously-saved-unavailable-')){
              fail(Array.isArray(value.messages),'Invalid historical message chunk.');record.value={count:value.messages.length};
            }else if(!['conversation.json','memories.json'].includes(file))record.value=null;
            g.set(file,record);
          }else{
            if(observations.has(name)){fail(same(observations.get(name),record),'Conflicting local observation pages.');continue;}
            observations.set(name,record);
          }
        }
        if(speed)fail(sourceMessages===s.messagesInThisPart,'Part message total does not match its manifest.');
      }
      for(const [id,g] of groups){
        check();const meta=g.get('conversation.json'),m=meta?.value;
        fail(meta&&uint(m.history?.retrieved),'Missing conversation metadata. Select all parts of the original Research run.');
        const chunks=[...g].filter(([name])=>/^messages-\d+\.json$/.test(name)).sort((a,b)=>Number(a[0].match(/\d+/)[0])-Number(b[0].match(/\d+/)[0]));
        fail(chunks.length&&chunks.every(([name],i)=>Number(name.match(/\d+/)[0])===i+1),'Missing message chunks. Select all parts of the original Research run.');
        const count=chunks.reduce((n,[,r])=>n+r.value.count,0);
        fail(count===m.history.retrieved,'Conversation message total mismatch. Select all parts of the original Research run.');
        const q=quality(m.history),next={id,g,meta,count,quality:q,at:meta.receipt.checkedAt||meta.receipt.sourceGeneratedAt,fingerprint:chunks.map(([,r])=>r.packed.size+':'+r.packed.crc).join(',')+':'+meta.packed.crc};
        const old=history.get(id);
        if(old){duplicates++;if((old.quality===2)!==(q===2))retainedVerified++;if(old.meta.value.conversation.botId?.toLowerCase()!==m.conversation.botId?.toLowerCase())throw Error('Conflicting chatbot identity for the same conversation.');}
        if(rank(old,next))history.set(id,next);
        // Story and generation sidecars are specific to a history capture.
        // Keep earlier normal sidecars as historical evidence when the
        // winning history has no matching current sidecar.
        for(const [name,r] of g){
          const kind=name.replace(/^historical-research-/,'');
          if(!['rulebook-states.json','story-moments.json','ooc-directives.json','generation-metadata.json'].includes(kind))continue;
          const key=id+'/'+kind,receipt={...r.receipt,checkedAt:r.receipt.checkedAt||(name.startsWith('historical-research-')?0:meta.receipt.checkedAt)};
          const next=candidate({...r,receipt},name.startsWith('historical-research-')?1:q===2?3:2);
          if(rank(historicalSidecars.get(key),next))historicalSidecars.set(key,next);
        }
        const memory=g.get('memories.json');
        if(memory){
          const v=memory.value;fail(Array.isArray(v.memories),'Invalid Memory records.');
          const verified=v.paginationComplete===true&&['retrieved','empty-confirmed'].includes(v.status);
          fail(v.status!=='empty-confirmed'||v.memories.length===0,'Invalid confirmed-empty Memory snapshot.');
          const next=candidate(memory,verified?2:v.memories.length?1:0);
          if(rank(memories.get(id),next))memories.set(id,next);
        }
      }
      // Preserve observations across runs without duplicating event IDs.
      if(observations.size){
        observationSources++;
        const coverage=observations.get('local-observations/coverage.json')?.value;
        if(coverage)fail(coverage.format==='dsq-research-local-observations-v1'&&uint(coverage.capturedThrough,1),'Invalid local observation coverage.');
        localVerified&&=coverage?.scope==='verified-account-wide-local-observations'&&parts.every(x=>!!x.a.scope&&x.a.scope===sourceScope);
        localAt=Math.max(localAt,coverage?.capturedThrough||0);
        for(const collection of ['generations','actions']){
          const pages=[...observations].filter(([p])=>p.startsWith('local-observations/'+collection+'-')).sort((a,b)=>a[0].localeCompare(b[0]));
          const c=coverage?.collections?.[collection];
          let rows=0;
          for(const [path,r] of pages){
            const v=r.value;
            fail(v?.format==='dsq-research-local-observation-page-v1'&&v.collection===collection&&v.page===Number(path.match(/-(\d+)\.json$/)[1])&&uint(v.capturedThrough,1)&&Array.isArray(v.rows)&&v.rows.length>0&&v.rows.length<=500,'Invalid local observation page.');
            fail(!coverage||v.capturedThrough===coverage.capturedThrough,'Observation capture date mismatch.');
            localAt=Math.max(localAt,v.capturedThrough);rows+=v.rows.length;
            for(const row of v.rows){
              fail(typeof row?.id==='string'&&new RegExp('^'+uuid+'$','i').test(row.id)&&uint(row.at)&&row.at<=v.capturedThrough,'Invalid observation ID or timestamp.');
              const id=row.id.toLowerCase(),old=local[collection].get(id),fingerprint=JSON.stringify(row);
              if(old)fail(old.row.at===row.at,'Conflicting observation timestamps.');
              if(!old||v.capturedThrough>old.at||v.capturedThrough===old.at&&fingerprint>old.fingerprint)local[collection].set(id,{row,at:v.capturedThrough,fingerprint});
            }
          }
          if(!c||c.status!=='complete'||c.pages!==pages.length||c.rows!==rows||pages.some(([p],i)=>Number(p.match(/-(\d+)\.json$/)[1])!==i+1))localPartial=true;
        }
      }
    }
    fail(history.size||characters.size||observationSources,'No Research records found.');
    const runId=crypto.randomUUID().replaceAll('-',''),filename=n=>`spicychat-research-${runId}-part-${String(n).padStart(3,'0')}.zip`;
    const identity={runId,analyticsContract:'dsq-research-analytics-v1',...(sourceScope?{account:{resumeScope:sourceScope,...(sourceOwner?{nativeId:sourceOwner}:{})}}:{})};
    const outputs=[],characterParts=new Map();
    let packedChats=0,missingCharacters=0,missingMemories=0,historicalCount=0,speedHistories=0;
    let current=[],receipts={},estimated=0,partConversations=new Set(),partCharacters=[],partMessages=0,partMemories=0;
    const totalMessages=[...history.values()].reduce((n,x)=>n+x.count,0);
    const totalMemories=[...memories.values()].reduce((n,x)=>n+x.value.memories.length,0);
    function flush(){
      check();if(!current.length)return;
      const part=outputs.length+1,summary={exportMode:'incremental-changed-conversations',requestedArchiveMode:'merged',finalizationReason:'local-zip-merge',archiveCoverage:'combined-selected-exports-not-complete-account-snapshot',completeSnapshot:false,botSelection:'all',selectedConversations:history.size,conversationsInThisPart:[...partConversations],characterFilesInThisPart:partCharacters,messagesRead:partMessages,memoriesRead:partMemories,merge:{version:4,mode:'combined-exports',mixedExportTypes:mixed,accountEvidence,sourcePartCount:sources.length,fileSources:receipts}};
      const manifest={format:'ds-chat-memory-character-research-v2',...identity,generatedAt:new Date().toISOString(),part,selection:{botLimit:'all'},safetyLimits:{compressedBytesPerPart:MAX_ZIP},summary,files:current.map(e=>({path:e.name,bytes:e.size,compressedBytes:e.compressed,crc32:e.crc}))};
      const blob=makeZip([makeManifestEntry(manifest,api.crc32),...current],max);
      outputs.push({name:filename(part),blob,conversations:partConversations.size,messages:partMessages});
      current=[];receipts={};estimated=0;partConversations=new Set();partCharacters=[];partMessages=0;partMemories=0;
    }
    function append(packed,receipt,id=null,counts={}){
      check();const bytes=sizeOf(packed)+encoder.encode(JSON.stringify(receipt||{})).length+encoder.encode(packed.name).length*2+120;
      fail(bytes<=target,'One Research entry exceeds output part limit.');
      if(current.length&&(estimated+bytes>target||current.length+2>entryLimit))flush();
      fail(entryLimit>=2,'ZIP entry limit exceeded.');
      current.push(packed);estimated+=bytes;if(receipt)receipts[packed.name]=receipt;
      if(id)partConversations.add(id);
      if(counts.character){partCharacters.push(packed.name);characterParts.set(counts.character,filename(outputs.length+1));}
      partMessages+=counts.messages||0;partMemories+=counts.memories||0;
    }
    for(const [id,c] of [...characters].sort(([a],[b])=>a.localeCompare(b)))append(c.packed,c.receipt,null,{character:id});
    for(const [id,x] of [...history].sort(([a],[b])=>a.localeCompare(b))){
      check();progress({phase:'Packing selected Research histories',done:packedChats++,total:Math.max(1,history.size)});
      const m={...x.meta.value},bot=m.conversation.botId?.toLowerCase(),memory=memories.get(id);
      const origin=x.meta.receipt.sourceExportMode;
      m.mergeHistorySource=origin;
      if(origin==='messages-only-speed')speedHistories++;
      // Full-format output contains independently selected normal metadata,
      // even when the authoritative history was captured by Speed Export.
      m.exportMode='incremental-changed-conversations';
      delete m.mergeHistoricalResearchFiles;
      const historical=[];
      for(const kind of ['rulebook-states.json','story-moments.json','ooc-directives.json','generation-metadata.json']){
        if(x.g.has(kind))continue;
        const r=historicalSidecars.get(id+'/'+kind);
        if(!r)continue;
        const name='historical-research-'+kind;
        const packed={...r.packed,name:'conversations/'+id+'/'+name};
        historical.push({packed,receipt:r.receipt});
        (m.mergeHistoricalResearchFiles??={})[kind]={file:name,status:'historical-not-current-history',checkedAt:r.receipt.checkedAt||r.receipt.sourceGeneratedAt||null};
      }
      // Missing selected-part references stay explicitly unavailable.
      if(m.storyResearchFiles){m.storyResearchFiles={...m.storyResearchFiles};for(const [key,name] of Object.entries(m.storyResearchFiles))if(!x.g.has(String(name).toLowerCase()))delete m.storyResearchFiles[key];}
      if(m.characterFile||characters.has(bot)){
        if(characters.has(bot)){m.characterFile=characters.get(bot).packed.name;m.characterArchivePart=characterParts.get(bot);}
        else {missingCharacters++;m.mergeMissingCharacterReference={file:m.characterFile??null,originalPart:m.characterArchivePart??null};delete m.characterFile;delete m.characterArchivePart;}
      }
      if(memory){const v=memory.value;m.memoryStatus=v.status;m.memoryError=v.reason??null;m.memoryPaginationComplete=v.paginationComplete===true;m.memoryCheckedAt=v.checkedAt??null;}
      else {missingMemories++;m.memoryStatus='not-in-selected-parts';m.memoryError='Memory file not present in selected ZIPs';m.memoryPaginationComplete=false;m.memoryCheckedAt=null;}
      append(await pack(x.meta.packed.name,m),x.meta.receipt,id);
      for(const [name,r] of x.g){
        if(name==='conversation.json'||name==='memories.json'||name.startsWith('historical-research-'))continue;
        append(r.packed,r.receipt,id,{messages:name.startsWith('messages-')?r.value.count:0});
      }
      if(memory)append(memory.packed,memory.receipt,id,{memories:memory.value.memories.length});
      for(const r of historical){append(r.packed,r.receipt,id);historicalCount++;}
    }
    if(observationSources){
      const coverage={format:'dsq-research-local-observations-v1',capturedThrough:localAt,scope:sourceScope&&localVerified?'verified-account-wide-local-observations':'unverified-account-local-observations',consistency:'merged-selected-local-observations-not-atomic',nativeHistoryModels:'not-inferred',collections:{}};
      for(const collection of ['generations','actions']){
        const rows=[...local[collection].values()].map(x=>x.row).sort((a,b)=>a.at-b.at||a.id.localeCompare(b.id));let pages=0;
        for(let i=0;i<rows.length;i+=500){const page=++pages;append(await pack(`local-observations/${collection}-${String(page).padStart(6,'0')}.json`,{format:'dsq-research-local-observation-page-v1',collection,page,capturedThrough:localAt,rows:rows.slice(i,i+500)}));}
        coverage.collections[collection]={status:localPartial?'partial':'complete',rows:rows.length,pages};
      }
      append(await pack('local-observations/coverage.json',coverage));
    }
    flush();check();progress({phase:'Complete',done:history.size,total:history.size});
    return {outputs,normal:true,mixed,speedHistories,historicalCount,conversations:history.size,messages:totalMessages,memories:totalMemories,characters:characters.size,observations:local.generations.size+local.actions.size,missingCharacters,missingMemories,localPartial,combined:true,complete:false,sourceCount:sources.length,duplicates,retainedVerified,ambiguous,accountStatus,partial:[...history.values()].filter(x=>x.quality===0).length,legacy:[...history.values()].filter(x=>x.quality===1).length};
  }
  const api={mergeSpeedZips,mergeResearchZips:mergeSpeedZips,makeZip};
  if(typeof module==='object'&&module.exports)module.exports=api;else globalThis.DSQSpeedZipMerge=Object.freeze(api);
})();
