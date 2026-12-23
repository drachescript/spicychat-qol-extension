/* Native QoL Research Export v2 reader. Local ZIP32 only; never extracts to disk. */
(() => {
  'use strict';
  const MAX_ZIP=300000000, MAX_ENTRY=32*1024*1024, MAX_DIRECTORY=32*1024*1024;
  const decoder=new TextDecoder('utf-8',{fatal:true});
  const fail=(ok,message)=>{if(!ok)throw Error(message);};
  const validAccountId=v=>typeof v==='string'&&v.length>0&&v.length<=160&&!/[\s\x00-\x1f\x7f]/.test(v);
  const uuid='[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
  const pathPattern=new RegExp(`^conversations/(${uuid})/(conversation\\.json|messages-(\\d{4,})\\.json|generation-metadata\\.json)$`,'i');
  const table=Uint32Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
  function crc32(bytes){let crc=0xffffffff;for(const b of bytes)crc=table[(crc^b)&255]^(crc>>>8);return (crc^0xffffffff)>>>0;}
  const view=b=>new DataView(b.buffer,b.byteOffset,b.byteLength);
  async function read(blob,start,length){fail(Number.isSafeInteger(start)&&Number.isSafeInteger(length)&&start>=0&&length>=0&&start+length<=blob.size,'ZIP bounds invalid');return new Uint8Array(await blob.slice(start,start+length).arrayBuffer());}
  async function inflate(bytes,size){
    fail(typeof DecompressionStream==='function','This browser cannot decompress Research Export ZIPs');
    let stream;try{stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));}catch{throw Error('This browser does not support raw ZIP deflate');}
    const reader=stream.getReader(),out=new Uint8Array(size);let offset=0;
    try{for(;;){const {done,value}=await reader.read();if(done)break;fail(offset+value.length<=size,'ZIP entry expanded beyond declared size');out.set(value,offset);offset+=value.length;}}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
    fail(offset===size,'ZIP entry size mismatch');return out;
  }
  async function openResearchZip(blob){
    fail(blob instanceof Blob&&blob.size>=22&&blob.size<=MAX_ZIP,'Research Export part must be a ZIP of at most 300 MB');
    const tail=await read(blob,Math.max(0,blob.size-65557),Math.min(blob.size,65557)),tv=view(tail);
    let e=-1;for(let i=tail.length-22;i>=0;i--)if(tv.getUint32(i,true)===0x06054b50&&i+22+tv.getUint16(i+20,true)===tail.length){e=i;break;}
    fail(e>=0,'ZIP end record not found');
    const u16=(o)=>tv.getUint16(e+o,true),u32=(o)=>tv.getUint32(e+o,true);
    const count=u16(10),length=u32(12),offset=u32(16),end=blob.size-tail.length+e;
    fail(u16(4)===0&&u16(6)===0&&u16(8)===count&&count>0&&count<65535&&length<=MAX_DIRECTORY&&offset+length===end,'Unsupported ZIP directory (ZIP64 or split ZIP)');
    const directory=await read(blob,offset,length),dv=view(directory),entries=new Map();let p=0;
    for(let i=0;i<count;i++){
      fail(p+46<=length&&dv.getUint32(p,true)===0x02014b50,'Invalid ZIP directory entry');
      const f=o=>dv.getUint16(p+o,true),g=o=>dv.getUint32(p+o,true);
      const flags=f(8),method=f(10),crc=g(16),compressed=g(20),size=g(24),n=f(28),extra=f(30),comment=f(32),local=g(42),next=p+46+n+extra+comment;
      fail(next<=length&&n>0&&n<=1024&&f(34)===0&&(flags&~0x800)===0&&(method===0||method===8)&&size<=MAX_ENTRY&&compressed<=MAX_ENTRY&&local+30<=offset,'Unsupported or oversized ZIP entry');
      const name=decoder.decode(directory.subarray(p+46,p+46+n));
      fail(!entries.has(name)&&!name.includes('\\')&&!name.includes('\0')&&!name.startsWith('/')&&!name.split('/').some(x=>x==='..'||x==='.'),'Duplicate or unsafe ZIP path');
      fail(method!==0||size===compressed,'Invalid stored ZIP entry');
      entries.set(name,{name,flags,method,crc,compressed,size,local});p=next;
    }
    fail(p===length,'ZIP directory length mismatch');
    async function readVerifiedJson(name){
      const entry=entries.get(name);fail(entry,'Missing ZIP entry: '+name);
      const {local,flags,method,crc,compressed,size}=entry;
      const header=await read(blob,local,30),h=view(header),n=h.getUint16(26,true),extra=h.getUint16(28,true);
      const start=local+30+n+extra;
      fail(h.getUint32(0,true)===0x04034b50&&h.getUint16(6,true)===flags&&h.getUint16(8,true)===method&&h.getUint32(14,true)===crc&&h.getUint32(18,true)===compressed&&h.getUint32(22,true)===size&&n<=1024&&start+compressed<=offset,'ZIP local header mismatch');
      fail(decoder.decode(await read(blob,local+30,n))===name,'ZIP filename mismatch');
      const raw=await read(blob,start,compressed),bytes=method===0?raw:await inflate(raw,size);
      fail(bytes.length===size&&crc32(bytes)===crc,'ZIP CRC mismatch: '+name);
      try{return {value:JSON.parse(decoder.decode(bytes)),packed:{name,method,crc,size,compressed,data:blob.slice(start,start+compressed)}};}catch{throw Error('Invalid JSON: '+name);}
    }
    const json=async name=>(await readVerifiedJson(name)).value;
    const manifest=await json('manifest.json');
    fail(manifest?.format==='ds-chat-memory-character-research-v2'&&Number.isSafeInteger(manifest.part)&&manifest.part>0&&typeof manifest.generatedAt==='string'&&Number.isFinite(Date.parse(manifest.generatedAt))&&Array.isArray(manifest.files)&&manifest.files.length===entries.size-1,'Not a supported Research Export v2 part');
    const declared=new Set(),groups=new Map(),characterFiles=new Map();
    for(const item of manifest.files){
      const entry=entries.get(item?.path);
      fail(entry&&entry.name!=='manifest.json'&&!declared.has(entry.name)&&item.bytes===entry.size&&item.compressedBytes===entry.compressed&&item.crc32===entry.crc,'Research Export manifest does not match ZIP directory');
      declared.add(entry.name);const character=/^characters\/([0-9a-f-]{36})\.json$/i.exec(entry.name);if(character)characterFiles.set(character[1].toLowerCase(),entry.name);const match=pathPattern.exec(entry.name);if(!match)continue;
      const id=match[1].toLowerCase(),group=groups.get(id)||{id,meta:null,chunks:new Map()};groups.set(id,group);
      if(match[2].toLowerCase()==='conversation.json'){fail(!group.meta,'Duplicate conversation metadata');group.meta=entry.name;}
      else if(match[2].toLowerCase()==='generation-metadata.json'){fail(!group.evidence,'Duplicate message metadata');group.evidence=entry.name;}
      else{const index=Number(match[3]);fail(Number.isSafeInteger(index)&&index>=1&&!group.chunks.has(index),'Invalid or duplicate message chunk index');group.chunks.set(index,entry.name);}
    }
    async function characterMetadata(check=()=>{}){const result=new Map();for(const [id,path] of characterFiles){check();try{const c=await json(path);if(c?.schema!=='ds-research-character-v1'||c.botId?.toLowerCase()!==id)continue;const raw=c.exposedCharacterData?.character||c.exposedCharacterData?.data?.character||c.exposedCharacterData||{},seed=c.exposedConversationCharacterData||{};const name=c.fields?.name?.value||raw.name||seed.name;const avatar=raw.avatar_url||seed.avatar_url;const title=c.fields?.publicTitle?.value||c.fields?.title?.value||raw.title||seed.title;result.set(id,{title:typeof title==='string'?title.slice(0,200):'',name:typeof name==='string'?name.slice(0,200):'',avatar:typeof avatar==='string'?avatar.slice(0,1000):''});}catch{/* History import must not fail on an independent metadata file. */}}return result;}
    const owner=manifest.account?.nativeId??null;fail(owner===null||validAccountId(owner),'Invalid export account metadata');
    const scope=manifest.account?.resumeScope??null;fail(scope===null||(typeof scope==='string'&&/^[a-f0-9]{64}$/.test(scope)),'Invalid export account scope');
    const run=manifest.runId??null;fail(run===null||(typeof run==='string'&&/^[a-f0-9]{32}$/.test(run)),'Invalid export run identity');
    // Old exports identify their run only in the original download filename.
    // Never join unrelated anonymous files by conversation ID alone.
    const filename=typeof blob.name==='string'?blob.name:'';
    const legacy=/^spicychat-research-(?:speed-)?([a-f0-9]{32})-part-(\d+)(?: \(\d+\))?\.zip$/i.exec(filename);
    return {manifest,declaredPaths:[...declared],readVerifiedJson,owner,scope,run:run||(legacy&&Number(legacy[2])===manifest.part?legacy[1].toLowerCase():null),part:manifest.part,generatedAt:manifest.generatedAt,filename,groups:[...groups.values()],json,characterMetadata,inventoryFiles:[...declared].filter(n=>/^characters\/[0-9a-f-]{36}\.json$/i.test(n)||/^conversations\/[0-9a-f-]{36}\/(?:memories|rulebook-states|story-moments|ooc-directives)\.json$/i.test(n)),localFiles:[...entries.keys()].filter(n=>/^local-observations\/(?:coverage|(?:generations|actions)-\d{6,})\.json$/.test(n))};
  }
  async function planArchives(archives,check=()=>{},pause=async()=>{}){
    const runs=new Map();
    for(const [i,archive] of archives.entries()){
      check();const key=archive.run?'run:'+archive.run:'file:'+i;
      if(!runs.has(key))runs.set(key,[]);runs.get(key).push(archive);
    }
    const result=[];
    for(const parts of runs.values()){
      parts.sort((a,b)=>a.part-b.part);const seenParts=new Set(),groups=new Map(),metadata=new Map();
      for(const archive of parts){
        check();fail(!seenParts.has(archive.part),'Duplicate part number in the same export run; select only one copy of each part');seenParts.add(archive.part);
        for(const [id,m] of await archive.characterMetadata(check)){const prior=metadata.get(id)||{};metadata.set(id,{name:m.name||prior.name||'',title:m.title||prior.title||'',avatar:m.avatar||prior.avatar||''});}
        for(const group of archive.groups){
          if(!groups.has(group.id))groups.set(group.id,{id:group.id,meta:null,chunks:new Map(),problem:null,filename:archive.filename});
          const target=groups.get(group.id);
          if(group.meta){if(target.meta)target.problem='Duplicate conversation metadata within export run';else target.meta={archive,path:group.meta};}
          if(group.evidence){if(target.evidence)target.evidenceProblem='Duplicate message metadata sidecar';else target.evidence={archive,path:group.evidence};}
          for(const [index,path] of group.chunks){if(target.chunks.has(index))target.problem='Duplicate message chunk within export run';else target.chunks.set(index,{archive,path});}
        }
        await pause();
      }
      result.push({groups:[...groups.values()],metadata});
    }
    return result;
  }
  async function snapshot(group,storage,check=()=>{},metadata=new Map(),pause=async()=>{},localCandidates=[],toolkitByBot=null){
    check();fail(!group.problem,group.problem);fail(group.meta&&group.chunks.size,'Missing conversation metadata or message chunks; select all parts from the original export run');
    for(let i=1;i<=group.chunks.size;i++)fail(group.chunks.has(i),'Missing message chunk; select all parts from the original export run');
    const {archive,path}=group.meta,meta=await archive.json(path);
    fail(meta?.conversation?.conversationId?.toLowerCase()===group.id,'Conversation path does not match metadata');
    const details=metadata.get(meta.conversation.botId?.toLowerCase());if(details){meta.conversation.botName=details.name||meta.conversation.botName;meta.conversation.botAvatar=details.avatar;meta.conversation.botTitle=details.title;}
    let candidates=[];
    if(group.evidence&&!group.evidenceProblem){try{fail(group.evidence.archive.scope&&group.evidence.archive.scope===archive.scope,'Unverified archived message metadata account scope');const side=await group.evidence.archive.json(group.evidence.path);fail(side?.schema==='dsq-research-message-evidence-v1'&&side.conversationId?.toLowerCase()===group.id&&['local-cache-matched-message-conversation-date','verified-account-local-evidence-matched-message-conversation-date'].includes(side.source)&&Array.isArray(side.rows)&&side.rows.length<=10000,'Invalid message metadata sidecar');const keys=new Set();for(const row of side.rows){const v=storage.importResearchModelEvidence(row,group.id);fail(v&&!keys.has(v.id+':'+v.createdAt),'Invalid or duplicate message metadata');keys.add(v.id+':'+v.createdAt);candidates.push(v);}}catch(e){check();group.evidenceProblem=String(e.message||e).slice(0,300);candidates=[];}}
    const archivedCount=candidates.length;
    // Both sources still have to match each retained AI message's ID and date.
    // Keep cache previous-ID checks; do not use a candidate to overwrite
    // stronger archived evidence on the same message version.
    const archivedKeys=new Set(candidates.map(v=>v.id+':'+v.createdAt));
    const acc=storage.createHistoryAccumulator(meta,{archiveAt:archive.generatedAt,attribution:'explicit-import',messageEvidence:[...candidates,...localCandidates.filter(v=>v?.record)],toolkitEvidence:toolkitByBot?.get(meta.conversation.botId?.toLowerCase())});
    let records=0;
    for(let i=1;i<=group.chunks.size;i++){
      check();const ref=group.chunks.get(i),chunk=await ref.archive.json(ref.path);fail(chunk?.order==='oldest-first'&&Array.isArray(chunk.messages),'Invalid message chunk order or records');
      records+=chunk.messages.length;acc.add(chunk);await pause();
    }
    // The metadata's retrieved count detects a missing trailing chunk, even
    // when all selected chunk indices are consecutive. Source-partial histories
    // are still allowed when all the records actually exported are present.
    fail(Number.isSafeInteger(meta.history?.retrieved)&&meta.history.retrieved===records,'Exported message count does not match selected chunks; select all parts from the original export run');
    check();const snap=acc.finish();if(archivedCount&&(snap.messageEvidence||[]).filter(v=>archivedKeys.has(v.id+':'+v.createdAt)).length!==archivedCount)group.evidenceProblem='Some archived metadata could not be matched to retained AI messages; unmatched entries ignored.';return snap;
  }

  // Independent account-scoped archival evidence. Never add it to the live quota ledger.
  const retainedObservationCap=50000;
  const modelAttribution=v=>(globalThis.DSQYourStatsStorage||(typeof require==='function'?require('./your-stats-storage.js'):null)).modelAttribution(v);
  const validObservationModel=v=>typeof v==='string'&&/^[a-z0-9][a-z0-9 ._:/+()\-]{0,159}$/i.test(v)?v:null;
  function compactObservation(r,collection){
    const out={id:r.id.toLowerCase(),at:r.at,kind:r.kind};if(collection==='actions')return out;
    out.outcome=['success','failed','unconfirmed'].includes(r.outcome)?r.outcome:'other';
    out.actualModel=validObservationModel(r.actualModel);out.requestedModel=validObservationModel(r.requestedModel);out.responseEngine=validObservationModel(r.responseEngine);if(r.conflictingModel===true)out.conflictingModel=true;
    if(r.source==='history-recovered')out.historyRecovered=true;
    if(r.source==='network'&&Number.isSafeInteger(r.startedAt)&&r.at>=r.startedAt&&r.at-r.startedAt<=3600000)out.elapsedMs=r.at-r.startedAt;
    if(Number.isSafeInteger(r.responseWords)&&r.responseWords>=0&&r.responseWords<=1000000)out.responseWords=r.responseWords;
    return out;
  }
  function summarizeObservations(rows,collection){
    if(collection==='actions'){const actions={};for(const r of rows)actions[r.kind]=(actions[r.kind]||0)+1;return {actions};}
    const generation={success:0,failed:0,unconfirmed:0,other:0,regeneration:0,continuation:0,normal:0,unknownModel:0,historyRecovered:0},models=new Map();
    for(const r of rows){const outcome=r.outcome;generation[outcome]++;if(outcome==='other')continue;
      if(outcome==='success'){if(['regeneration','continuation','normal'].includes(r.kind))generation[r.kind]++;if(r.historyRecovered)generation.historyRecovered++;}
      const {type,model,attribution,key}=modelAttribution(r);if(type==='unknown')generation.unknownModel++;
      const v=models.get(key)||{model,type,attribution,success:0,failed:0,unconfirmed:0,regeneration:0,durationMs:0,durationSamples:0,words:0,wordSamples:0};v[outcome]++;
      if(outcome==='success'){if(r.kind==='regeneration')v.regeneration++;if(Number.isSafeInteger(r.elapsedMs)){v.durationMs+=r.elapsedMs;v.durationSamples++;}if(Number.isSafeInteger(r.responseWords)){v.words+=r.responseWords;v.wordSamples++;}}models.set(key,v);
    }
    return {generation,models:[...models.values()].sort((a,b)=>b.success-a.success||a.model.localeCompare(b.model))};
  }
  function mergeObservationSnapshots(old,incoming){
    if(!incoming)return old||null;if(!old)return incoming;
    const result={...old,at:Math.max(old.at,incoming.at),coverage:{...old.coverage},events:{...(old.events||{})},collectionAt:{...old.collectionAt},legacy:{...(old.legacy||{})}};
    for(const collection of ['generations','actions']){
      const a=old.coverage?.[collection],b=incoming.coverage?.[collection];if(!b)continue;
      const oldAt=old.collectionAt?.[collection]||old.at,newAt=incoming.collectionAt?.[collection]||incoming.at;
      const oldRows=old.events?.[collection],newRows=incoming.events?.[collection];
      const subset=x=>collection==='actions'?{actions:x.actions}:{generation:x.generation,models:x.models};
      const adopt=()=>{Object.assign(result,subset(incoming));result.coverage[collection]=b;result.collectionAt[collection]=newAt;if(Array.isArray(newRows))result.events[collection]=newRows;else delete result.events[collection];};
      if(!a?.unique){if(a?.status==='complete'&&!b.unique&&b.status!=='complete')continue;adopt();continue;}if(!b.unique)continue;
      if(Array.isArray(oldRows)&&Array.isArray(newRows)){
        const map=new Map(oldRows.map(r=>[r.id,r]));
        for(const v of newRows){const p=map.get(v.id);if(!p){map.set(v.id,v);continue;}
          if(collection==='actions'){if(p.kind!==v.kind||p.at!==v.at)throw Error('Conflicting archived action identity; previous evidence retained');continue;}
          // The later capture may resolve an unconfirmed event. Null fields
          // never erase known metadata; contradictory terminal outcomes stop
          // the merge rather than create a fabricated success/failure count.
          if(['success','failed'].includes(p.outcome)&&['success','failed'].includes(v.outcome)&&p.outcome!==v.outcome)throw Error('Conflicting archived generation outcome; previous evidence retained');
          const later=newAt>=oldAt?v:p,earlier=later===v?p:v,merged={...earlier,...later};
          for(const k of ['actualModel','requestedModel','responseEngine','elapsedMs','responseWords'])if(later[k]==null&&earlier[k]!=null)merged[k]=earlier[k];
          if(p.conflictingModel||v.conflictingModel||['actualModel','requestedModel','responseEngine'].some(k=>p[k]&&v[k]&&p[k]!==v[k]))merged.conflictingModel=true;
          if(['success','failed'].includes(earlier.outcome)&&!['success','failed'].includes(later.outcome))merged.outcome=earlier.outcome;
          if(p.historyRecovered||v.historyRecovered)merged.historyRecovered=true;map.set(v.id,merged);
        }
        if(map.size>retainedObservationCap)throw Error('Combined archived observation limit reached; previous evidence retained');
        const rows=[...map.values()].sort((x,y)=>x.at-y.at||x.id.localeCompare(y.id)),same=JSON.stringify(rows)===JSON.stringify(oldRows.slice().sort((x,y)=>x.at-y.at||x.id.localeCompare(y.id)));if(!same){Object.assign(result,summarizeObservations(rows,collection));result.events[collection]=rows;result.collectionAt[collection]=Math.max(oldAt,newAt);result.coverage[collection]={status:'retained-union',rows:rows.length,unique:rows.length};}else if(newAt>oldAt)result.collectionAt[collection]=newAt;
        // Reimporting the legacy capture with the same summary supplies IDs.
        const legacy=result.legacy[collection];if(legacy&&newAt===legacy.at&&b.unique===legacy.coverage.unique)delete result.legacy[collection];
      }else if(Array.isArray(newRows)){
        if(oldAt!==newAt||a.unique!==b.unique)result.legacy[collection]={at:oldAt,coverage:a,...subset(old)};
        adopt();
      }else if(!Array.isArray(oldRows)&&newAt>=oldAt&&b.unique>=a.unique){adopt();}
      else if(!Array.isArray(newRows)&&!result.legacy[collection]&&b.unique>a.unique)result.legacy[collection]={at:newAt,coverage:b,...subset(incoming)};
    }
    if(!Object.keys(result.legacy).length)delete result.legacy;return result;
  }
  async function readLocalObservations(archives,scope,check=()=>{},pause=async()=>{}){
    const runs=new Map();for(const a of archives){if(!a.run||a.scope!==scope)continue;const parts=runs.get(a.run)||[];parts.push(a);runs.set(a.run,parts);}
    let best=null;const warnings=[];
    for(const parts of runs.values()){
      const indices=parts.filter(a=>a.localFiles.includes('local-observations/coverage.json'));if(!indices.length){if(parts.some(a=>a.localFiles.length))warnings.push('Local observation coverage file missing; select every part.');continue;}
      try{
        fail(indices.length===1,'Duplicate local observation coverage');const index=await indices[0].json('local-observations/coverage.json');
        const at=index?.capturedThrough;fail(index?.format==='dsq-research-local-observations-v1'&&index.scope==='verified-account-wide-local-observations'&&Number.isSafeInteger(at)&&at>0&&at<=Date.now()+60000,'Invalid local observation coverage');
        const files=new Map();for(const a of parts)for(const path of a.localFiles){fail(!files.has(path),'Duplicate local observation file');files.set(path,a);}
        const generation={success:0,failed:0,unconfirmed:0,other:0,regeneration:0,continuation:0,normal:0,unknownModel:0,historyRecovered:0},actions={},models=new Map(),coverage={},events={};
        for(const collection of ['generations','actions']){
          const c=index.collections?.[collection];fail(c&&['complete','partial','unavailable'].includes(c.status)&&Number.isSafeInteger(c.rows)&&c.rows>=0&&Number.isSafeInteger(c.pages)&&c.pages>=0&&c.pages<=files.size&&c.rows<=c.pages*500&&(c.status!=='unavailable'||c.rows===0),'Invalid local observation counts');
          let count=0;const ids=new Map(),retained=c.rows<=retainedObservationCap?[]:null;
          for(let page=1;page<=c.pages;page++){
            check();const path=`local-observations/${collection}-${String(page).padStart(6,'0')}.json`,a=files.get(path);fail(a,'Missing local observation page; select all export parts');const data=await a.json(path);files.delete(path);
            fail(data?.format==='dsq-research-local-observation-page-v1'&&data.collection===collection&&data.page===page&&data.capturedThrough===at&&Array.isArray(data.rows)&&data.rows.length>0&&data.rows.length<=500,'Invalid local observation page');
            for(const r of data.rows){
              fail(typeof r?.id==='string'&&new RegExp('^'+uuid+'$','i').test(r.id)&&Number.isSafeInteger(r.at)&&r.at>=0&&r.at<=at,'Invalid local observation');count++;
              // A migration may have kept the same operation in more than one scoped store.
              const identity=r.id.toLowerCase(),fingerprint=collection==='actions'?`${r.at}:${r.kind}`:null;if(ids.has(identity)){fail(collection==='actions'&&ids.get(identity)===fingerprint,'Conflicting or repeated local observation identity');continue;}ids.set(identity,fingerprint);if(retained)retained.push(compactObservation(r,collection));
              if(collection==='actions'){fail(['conversation-clear','conversation-update','lorebook-entry-create','lorebook-entry-delete','character-update','rulebook-create','rulebook-attach'].includes(r.kind),'Unknown action observation');actions[r.kind]=(actions[r.kind]||0)+1;continue;}
              const outcome=['success','failed','unconfirmed'].includes(r.outcome)?r.outcome:'other';generation[outcome]++;if(outcome==='other')continue;
              if(outcome==='success'){if(['regeneration','continuation','normal'].includes(r.kind))generation[r.kind]++;if(r.source==='history-recovered')generation.historyRecovered++;}
              const {type,model,attribution,key}=modelAttribution(r);if(type==='unknown')generation.unknownModel++;const label=model;if(!models.has(key)&&models.size>=1000&&type!=='unknown')throw Error('Too many distinct archived model labels');
              const v=models.get(key)||{model:label,type,attribution,success:0,failed:0,unconfirmed:0,regeneration:0,durationMs:0,durationSamples:0,words:0,wordSamples:0};v[outcome]++;
              if(outcome==='success'){if(r.kind==='regeneration')v.regeneration++;if(r.source==='network'&&Number.isSafeInteger(r.startedAt)&&r.at>=r.startedAt&&r.at-r.startedAt<=3600000){v.durationMs+=r.at-r.startedAt;v.durationSamples++;}if(Number.isSafeInteger(r.responseWords)&&r.responseWords>=0&&r.responseWords<=1000000){v.words+=r.responseWords;v.wordSamples++;}}models.set(key,v);
            }
            await pause();
          }
          fail(count===c.rows,'Local observation count mismatch');coverage[collection]={status:c.status,rows:count,unique:ids.size};if(retained)events[collection]=retained;
        }
        files.delete('local-observations/coverage.json');fail(!files.size,'Undeclared local observation pages');
        const snapshot={version:1,at,coverage,generation,actions,models:[...models.values()].sort((a,b)=>b.success-a.success),events,collectionAt:{generations:at,actions:at}};
        best=mergeObservationSnapshots(best,snapshot);
      }catch(e){check();warnings.push(String(e.message||e).slice(0,300));}
    }
    return {snapshot:best,warnings};
  }

  // Selected-part inventory: counts only, independent of the live/history ledgers.
  // Re-import replaces a snapshot; it never accumulates the same records twice.
  const inventoryDomains={characters:['characterFiles','liveCharacters','otherCharacterFiles','historicalCharacterFiles','emptyCharacterRecords','ratingScores','taggedCharacters','charactersWithLinkedLorebooks','charactersWithRulebookFlag','charactersWithLorebookFlag','distinctCreators','standardCharacters','groupCharacters','knownCharacterLanguage'],memories:['memoryFiles','completeMemoryFiles','conversationsWithMemories','confirmedEmptyMemoryFiles','memories','autoMemories','userMemories','pinnedMemories'],rulebooks:['rulebookFiles','rulebookDefinitions','rulebookStateChats','rulebookSnapshots'],story:['storyMomentFiles','storyMomentChats','storyMomentSnapshots'],directives:['oocFiles','oocChats','oocDirectives','oocMessages']};
  function inventoryGroups(v){
    if(!v?.counts)return {};
    if(v.groups)return v.groups;
    return Object.fromEntries(Object.entries(inventoryDomains).filter(([,ks])=>v.counts[ks[0]]>0).map(([k,ks])=>[k,{at:v.at,parts:v.parts,invalidFiles:v.counts.invalidFiles||0,counts:Object.fromEntries(ks.filter(x=>Number.isSafeInteger(v.counts[x])).map(x=>[x,v.counts[x]]))}]));
  }
  function mergeInventorySnapshots(old,incoming){
    if(!incoming?.counts)return old||null;if(!old?.counts)return {...incoming,groups:inventoryGroups(incoming)};
    const groups={...inventoryGroups(old)},next=inventoryGroups(incoming);
    for(const [key,v] of Object.entries(next)){
      const prior=groups[key],fields=inventoryDomains[key];if(!fields)continue;
      // Prefer newer data with at least comparable coverage. A partial/speed
      // export cannot erase a broader verified full snapshot. Newly supported
      // fields of the same capture fill gaps without changing source dates.
      if(!prior||v.at>=prior.at&&v.counts[fields[0]]>=prior.counts[fields[0]]&&(!v.invalidFiles||prior.invalidFiles)){
        groups[key]={...v,counts:v.at===prior?.at?{...prior.counts,...v.counts}:v.counts};
      }else{const missing=fields.filter(k=>prior.counts[k]===undefined&&Number.isSafeInteger(v.counts[k]));if(missing.length){groups[key]={...prior,counts:{...prior.counts},fieldSources:{...prior.fieldSources}};for(const k of missing){groups[key].counts[k]=v.counts[k];groups[key].fieldSources[k]=v.at;}}}
    }
    const latest=incoming.at>=old.at?incoming:old;
    const counts={conversations:Math.max(old.counts.conversations||0,incoming.counts.conversations||0),invalidFiles:latest.counts.invalidFiles||0};for(const g of Object.values(groups))Object.assign(counts,g.counts);
    const analytics={...(old.analytics||{})};for(const [k,v] of Object.entries(incoming.analytics||{})){const prior=analytics[k];if(!prior||v.at>=prior.at&&v.coverage>=prior.coverage)analytics[k]=v;}
    return {version:1,at:Math.max(old.at,incoming.at),scope:'independent-archive-coverage',parts:latest.parts,counts,groups,analytics};
  }
  async function readResearchInventory(archives,check=()=>{},pause=async()=>{}){
    const runs=new Map(),warnings=[];let best=null;
    for(const [i,a] of archives.entries()){const k=a.run||'anonymous:'+i,parts=runs.get(k)||[];parts.push(a);runs.set(k,parts);}
    for(const parts of runs.values()){
      const ids=new Set(parts.flatMap(a=>a.groups.map(g=>g.id))),seen=new Set();
      const m={conversations:ids.size,characterFiles:0,liveCharacters:0,otherCharacterFiles:0,historicalCharacterFiles:0,emptyCharacterRecords:0,ratingScores:0,taggedCharacters:0,charactersWithLinkedLorebooks:0,charactersWithRulebookFlag:0,charactersWithLorebookFlag:0,distinctCreators:0,standardCharacters:0,groupCharacters:0,knownCharacterLanguage:0,memoryFiles:0,completeMemoryFiles:0,conversationsWithMemories:0,confirmedEmptyMemoryFiles:0,memories:0,autoMemories:0,userMemories:0,pinnedMemories:0,rulebookFiles:0,rulebookDefinitions:0,rulebookStateChats:0,rulebookSnapshots:0,storyMomentFiles:0,storyMomentChats:0,storyMomentSnapshots:0,oocFiles:0,oocChats:0,oocDirectives:0,oocMessages:0,invalidFiles:0};
      let scanned=0,at=0;const creators=new Set();const isCount=n=>Number.isSafeInteger(n)&&n>=0;
      const byBot=new Map(), tagRank=new Map(), languageRank=new Map(), creatorRank=new Map(), memoryMonths=new Map(), usedBots=new Set();
      const bump=(map,key,label,weight)=>{if(!key)return;const row=map.get(key)||{label,bots:0,chats:0,records:0};row.bots++;row.chats+=weight.chats;row.records+=weight.records;map.set(key,row);};
      const top=map=>[...map.values()].sort((a,b)=>b.records-a.records||b.chats-a.chats||a.label.localeCompare(b.label)).slice(0,100);
      for(const a of parts){for(const g of a.groups){check();if(!g.meta||usedBots.has(g.id))continue;try{const d=await a.json(g.meta),c=d.conversation,h=d.history;if(c?.conversationId?.toLowerCase()!==g.id||c.row?.id?.toLowerCase()!==g.id||typeof c.botId!=='string'||! /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(c.botId)||c.row?.character_id?.toLowerCase()!==c.botId.toLowerCase()||!h?.complete||!isCount(h.retrieved))continue;usedBots.add(g.id);const id=c.botId.toLowerCase(),weight=byBot.get(id)||{chats:0,records:0};weight.chats++;weight.records+=h.retrieved;byBot.set(id,weight);}catch(e){check();}if(++scanned%64===0)await pause();}}
      let rankedBots=0,rankedRecords=0;
      for(const a of parts){at=Math.max(at,Date.parse(a.generatedAt));for(const path of a.inventoryFiles||[]){
        check();const identity=path.toLowerCase();if(seen.has(identity)){m.invalidFiles++;continue;}seen.add(identity);
        try{
          const x=await a.json(path),segments=identity.split('/');
          if(segments[0]==='characters'){
            fail(x?.schema==='ds-research-character-v1'&&x.botId?.toLowerCase()===segments[1].slice(0,-5).toLowerCase(),'Character identity mismatch');
            m.characterFiles++;const raw=x.exposedCharacterData?.character||x.exposedCharacterData?.data?.character||x.exposedCharacterData||{};
            if(x.fetchStatus==='present'&&!x.lastRefreshError&&!x.historicalFallback&&raw.id?.toLowerCase()===x.botId.toLowerCase()){
              m.liveCharacters++;const weight=byBot.get(x.botId.toLowerCase());if(weight){rankedBots++;rankedRecords+=weight.records;
                for(const [key,tag] of new Map((Array.isArray(x.officialTagsRaw)?x.officialTagsRaw:[]).filter(t=>typeof t==='string'&&t.length>0&&t.length<=80).map(t=>[t.toLowerCase(),t])))bump(tagRank,key,tag,weight);
                if(typeof raw.language==='string'&&/^[a-z-]{2,16}$/i.test(raw.language))bump(languageRank,raw.language.toLowerCase(),raw.language,weight);
                if(typeof raw.creator_user_id==='string'&&raw.creator_user_id){const label=typeof raw.creator_username==='string'&&raw.creator_username.trim()?raw.creator_username.trim().slice(0,120):'Unknown creator';bump(creatorRank,raw.creator_user_id,label,weight);}}
              if(typeof raw.rating_score==='number'&&Number.isFinite(raw.rating_score))m.ratingScores++;
              if(Array.isArray(x.officialTagsRaw)&&x.officialTagsRaw.length)m.taggedCharacters++;
              if(Array.isArray(x.linkedLorebookIds)&&x.linkedLorebookIds.length)m.charactersWithLinkedLorebooks++;
              if(raw.has_rulebook===true)m.charactersWithRulebookFlag++;if(raw.has_lorebooks===true)m.charactersWithLorebookFlag++;if(typeof raw.creator_user_id==='string'&&raw.creator_user_id)creators.add(raw.creator_user_id);if(raw.type==='STANDARD')m.standardCharacters++;if(raw.type==='META')m.groupCharacters++;if(typeof raw.language==='string'&&raw.language)m.knownCharacterLanguage++;
            }else{m.otherCharacterFiles++;if(x.fetchStatus==='present'&&(x.lastRefreshError||x.historicalFallback))m.historicalCharacterFiles++;if(x.fetchFailureKind==='character-api-empty-record'||x.fetchError==='character-api-empty-record'||x.lastRefreshError?.failureKind==='character-api-empty-record')m.emptyCharacterRecords++;}
          }else{
            const id=segments[1].toLowerCase();fail(ids.has(id)&&x?.conversationId?.toLowerCase()===id,'Sidecar identity mismatch');
            switch(segments[2]){
              case 'memories.json':{
                fail(Array.isArray(x.memories),'Invalid Memory records');const unique=new Set();for(const r of x.memories){fail(typeof r?.id==='string'&&(new RegExp('^'+uuid+'$','i').test(r.id)||(new RegExp('^'+uuid+'[.]'+uuid+'$','i').test(r.id)&&r.id.slice(0,36).toLowerCase()===id))&&r.conversation_id?.toLowerCase()===id&&!unique.has(r.id.toLowerCase()),'Invalid Memory identity');unique.add(r.id.toLowerCase());}
                m.memoryFiles++;if(x.paginationComplete===true&&['retrieved','empty-confirmed'].includes(x.status))m.completeMemoryFiles++;
                if(x.memories.length)m.conversationsWithMemories++;if(x.status==='empty-confirmed'&&x.paginationComplete===true&&!x.memories.length)m.confirmedEmptyMemoryFiles++;
                m.memories+=x.memories.length;for(const r of x.memories){if(r.memory_type==='auto')m.autoMemories++;if(r.memory_type==='user')m.userMemories++;if(r.is_pinned===true)m.pinnedMemories++;const ts=r.createdAt??r.created_at;const date=typeof ts==='number'?ts:typeof ts==='string'&&/^\d{13}$/.test(ts)?Number(ts):typeof ts==='string'&&/^\d{4}-\d\d-\d\dT/.test(ts)?Date.parse(ts):NaN;if(Number.isSafeInteger(date)&&date>=946684800000&&date<=8640000000000000){const month=new Date(date).toISOString().slice(0,7);memoryMonths.set(month,(memoryMonths.get(month)||0)+1);}}break;
              }
              case 'rulebook-states.json':{
                fail(Array.isArray(x.perMessage)&&isCount(x.messageStateCount)&&x.perMessage.length===x.messageStateCount,'Invalid Rulebook snapshot count');m.rulebookFiles++;if(x.definition&&typeof x.definition==='object')m.rulebookDefinitions++;m.rulebookSnapshots+=x.perMessage.length;if(x.perMessage.length)m.rulebookStateChats++;break;
              }
              case 'story-moments.json':{
                fail(Array.isArray(x.snapshots)&&isCount(x.observedSnapshots)&&x.snapshots.length===x.observedSnapshots,'Invalid Story Moment count');m.storyMomentFiles++;m.storyMomentSnapshots+=x.snapshots.length;if(x.snapshots.length)m.storyMomentChats++;break;
              }
              case 'ooc-directives.json':{
                fail(Array.isArray(x.directives)&&isCount(x.found)&&x.directives.length===x.found,'Invalid OOC directive count');const messages=new Set();for(const d of x.directives){fail(typeof d?.messageId==='string'&&new RegExp('^'+uuid+'$','i').test(d.messageId),'Invalid OOC message identity');messages.add(d.messageId.toLowerCase());}m.oocFiles++;if(x.found)m.oocChats++;m.oocDirectives+=x.found;m.oocMessages+=messages.size;break;
              }
            }
          }
        }catch(e){check();m.invalidFiles++;}
        if(++scanned%64===0)await pause();
      }}
      m.distinctCreators=creators.size;if(!seen.size)continue;
      if(m.invalidFiles)warnings.push('Archive inventory skipped '+m.invalidFiles+' invalid or duplicate files.');
      const analytics={};if(m.characterFiles&&rankedBots)analytics.discovery={at,coverage:rankedBots,records:rankedRecords,completeChats:usedBots.size,tags:top(tagRank),languages:top(languageRank),creators:top(creatorRank)};
      if(m.memoryFiles)analytics.memoryTimeline={at,coverage:m.completeMemoryFiles,dated:[...memoryMonths.values()].reduce((a,b)=>a+b,0),months:[...memoryMonths].sort()};
      const snapshot={version:1,at,scope:'selected-export-parts',parts:parts.length,counts:m,analytics};
      best=mergeInventorySnapshots(best,snapshot);
    }
    return {snapshot:best,warnings};
  }

  async function resumeScope(nativeId){fail(validAccountId(nativeId),'Invalid verified native account ID');const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('dsq-research-resume-v1:'+nativeId));return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');}
  async function accountKey(nativeId){fail(validAccountId(nativeId),'Invalid verified native account ID');const id=new RegExp('^'+uuid+'$','i').test(nativeId)?nativeId.toLowerCase():nativeId;const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('dsq-your-stats-native-account-v1:'+id));return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');}
  const api={openResearchZip,planArchives,snapshot,accountKey,resumeScope,crc32,readLocalObservations,readResearchInventory,mergeInventorySnapshots,mergeObservationSnapshots,summarizeObservations};if(typeof module==='object'&&module.exports)module.exports=api;else globalThis.DSQYourStatsResearch=Object.freeze(api);
})();
