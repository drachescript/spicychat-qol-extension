// Account-scoped Research restore baseline. No native requests or page access.
(() => {
  'use strict';
  const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  const validScope=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
  const fail=(ok,msg)=>{if(!ok)throw Error(msg);};
  const count=n=>Number.isSafeInteger(n)&&n>=0?n:null;
  const date=v=>{const n=typeof v==='number'?v:Date.parse(v);return Number.isFinite(n)&&n>0&&n<=Date.now()+60000?n:0;};
  const DB='dsq-research-restored-baselines-v1';
  async function open(){
    return new Promise((resolve,reject)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore('records',{keyPath:'key'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
  }
  const key=(scope,type,id='')=>{fail(validScope(scope),'Invalid account scope');return scope+':'+type+':'+id.toLowerCase();};
  async function get(db,scope,type,id){return new Promise((resolve,reject)=>{const r=db.transaction('records').objectStore('records').get(key(scope,type,id));r.onsuccess=()=>resolve(r.result||null);r.onerror=()=>reject(r.error);});}
  // Repeated imports never overwrite a newer baseline. A transaction compares
  // the existing row and commits atomically. History and Memory dates differ.
  async function put(db,scope,type,id,value){
    return new Promise((resolve,reject)=>{
      const k=key(scope,type,id),tx=db.transaction('records','readwrite'),store=tx.objectStore('records'),r=store.get(k);let changed=false;
      r.onsuccess=()=>{const old=r.result;
        if((type==='history'||type==='archive-history')&&old&&old.botId!==value.botId){tx.abort();return;}
        if(!old||value.at>old.at||value.at===old.at&&(value.quality||0)>(old.quality||0)){
          store.put({...value,key:k,scope});changed=true;
        }
      };
      tx.oncomplete=()=>resolve(changed);tx.onerror=tx.onabort=()=>reject(tx.error||Error('Cache restore transaction aborted'));
    });
  }
  async function clear(db,scope){
    const prefix=key(scope,'','').slice(0,-1);
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('records','readwrite');
      tx.objectStore('records').delete(IDBKeyRange.bound(prefix,prefix+'\uffff'));
      tx.oncomplete=resolve;tx.onerror=tx.onabort=()=>reject(tx.error||Error('Cache clear interrupted'));
    });
  }
  function historyEvidence(h){
    const p=h?.evidence?.pagination,status=p?.status,terminal=p?.terminalEvidence||h?.paginationEvidence;
    return h?.complete===true&&h.sync?.mode!=='catch-up-failed'&&status!=='incomplete-or-reused'&&!h.evidence?.duplicateRows&&!h.evidence?.invalidIds&&
      (status==='observed-terminal'||status==='retained-checkpoint-not-full-reread'||['explicit-root','empty-page','short-page','checkpoint-anchor'].includes(terminal));
  }
  function sourceDate(a,path,id,at){
    const s=a.manifest.summary,r=s?.merge?.fileSources?.[path]??s?.merge?.conversationSources?.[id];
    return date(at)||date(r?.checkedAt)||date(r?.sourceGeneratedAt)||(!s?.merge?date(a.generatedAt):0);
  }
  // Restore only structurally usable full histories. Legacy/unverified or
  // interrupted captures remain in the ZIP, not in the high-water cache.
  async function restore(files,{scope,confirmUnidentified=()=>false,check=()=>{},progress=()=>{},db,api=globalThis.DSQYourStatsResearch}={}){
    fail(validScope(scope)&&api&&db,'Verified account and local cache required.');
    fail(files.length>0&&files.length<=2000,'Select 1–2,000 Research ZIP parts.');
    const archives=[];let unknown=0,entries=0;
    for(const file of files){
      check();const a=await api.openResearchZip(file),s=a.manifest.summary;
      fail(['messages-only-speed','incremental-changed-conversations'].includes(s?.exportMode),'Unsupported Research Export format.');
      const derived=a.owner?await api.resumeScope(a.owner):null,prior=s.merge?.accountEvidence?.knownScope;
      fail(!a.scope||!derived||a.scope===derived,'Conflicting account identities.');
      fail(!a.scope||a.scope===scope,'ZIP belongs to a different account.');
      fail(!derived||derived===scope,'ZIP belongs to a different account.');
      fail(!prior||prior===scope,'ZIP contains a different known account.');
      if(!a.scope&&!derived)unknown++;
      entries+=a.declaredPaths.length;fail(entries<=250000,'Select fewer ZIP files.');
      archives.push(a);
    }
    if(unknown)fail(await confirmUnidentified(unknown,archives.length)===true,'Account confirmation declined. No cache changes.');
    check();
    const planned=await api.planArchives(archives,check);
    // Resolve all archives before writes; per-record validation is resumable.
    const runs=new Map();for(const [i,a] of archives.entries()){const k=a.run||'file:'+i,list=runs.get(k)||[];list.push(a);runs.set(k,list);}
    let enabled=false;const enable=async()=>{if(!enabled){await put(db,scope,'enabled','',{at:Date.now(),quality:1});enabled=true;}};
    let restored=0,skipped=0,memories=0,characters=0,done=0;
    const total=planned.reduce((n,p)=>n+p.groups.length,0);
    for(const p of planned)for(const group of p.groups){
      check();progress({done:done++,total});
      if(group.problem||!group.meta||!group.chunks.size){skipped++;continue;}
      const {archive:a,path}=group.meta,m=await a.json(path),c=m?.conversation,h=m?.history;
      if(!uuid.test(c?.botId||'')||c?.conversationId?.toLowerCase()!==group.id||!historyEvidence(h)||count(h.retrieved)===null){skipped++;continue;}
      const at=sourceDate(a,path,group.id,h.sync?.checkedAt);
      const rows=[],seen=new Set();let valid=true;
      for(let i=1;i<=group.chunks.size;i++){
        check();const item=group.chunks.get(i);if(!item){valid=false;break;}
        const v=await item.archive.json(item.path);
        if(v?.conversationId?.toLowerCase()!==group.id||v.order!=='oldest-first'||!Array.isArray(v.messages)){valid=false;break;}
        for(const raw of v.messages){
          const id=String(raw?.id||'').toLowerCase();
          if(!uuid.test(id)||seen.has(id)||raw.conversation_id!=null&&String(raw.conversation_id).toLowerCase()!==group.id){valid=false;break;}
          seen.add(id);
          // Export annotations are not native message fields; remove for live comparisons.
          const {messageType,messageTypeSource,...row}=raw;rows.push(row);
        }
        if(!valid)break;
      }
      if(!valid||rows.length!==h.retrieved||!at||(!rows.length&&!(count(h.expected)===0&&(h.evidence?.pagination?.terminalEvidence||h.paginationEvidence)==='empty-page'))||rows[0]?.prev_id||rows.some(r=>r.prev_id&&!seen.has(String(r.prev_id).toLowerCase()))){skipped++;continue;}
      check();
      const history={messages:rows,header:h.apiMetadata??null,expected:count(h.expected),pages:count(h.pages)||0,complete:true,terminalEvidence:h.evidence?.pagination?.terminalEvidence||h.paginationEvidence||null,newestMessageId:String(rows.at(-1)?.id||''),lastCheckedAt:at,restoredBaseline:true,source:'research-zip-baseline',sync:{mode:'restored-unchecked',checkedAt:at}};
      await enable();
      await recordArchive(db,scope,group.id,c.botId.toLowerCase(),history);
      if(await put(db,scope,'history',group.id,{botId:c.botId.toLowerCase(),at,quality:2,history}))restored++;else skipped++;
    }
    for(const a of archives)for(const path of a.inventoryFiles){
      check();const match=/^conversations\/([0-9a-f-]{36})\/memories\.json$/i.exec(path),bot=/^characters\/([0-9a-f-]{36})\.json$/i.exec(path);
      if(!match&&!bot)continue;
      const v=await a.json(path);
      if(match){
        const id=match[1].toLowerCase(),at=sourceDate(a,path,id,v?.checkedAt);
        if(!at||v?.conversationId?.toLowerCase()!==id||v.paginationComplete!==true||!['retrieved','empty-confirmed'].includes(v.status)||!Array.isArray(v.memories)||(v.status==='retrieved')!==!!v.memories.length)continue;
        const ids=new Set();if(v.memories.some(r=>typeof r?.id!=='string'||r.conversation_id?.toLowerCase()!==id||ids.has(r.id.toLowerCase())||!ids.add(r.id.toLowerCase())))continue;
        // Preserve only complete Memory snapshots, and their original age.
        await enable();
        if(await put(db,scope,'memory',id,{at,quality:2,memory:{status:v.status,items:v.memories,paginationComplete:true,pages:count(v.pages)||0,checkedAt:at,nextCursor:null}}))memories++;
      }else{
        const id=bot[1].toLowerCase(),at=sourceDate(a,path,id,v?.fetchedAt);
        if(!at||v?.schema!=='ds-research-character-v1'||v.botId?.toLowerCase()!==id||v.fetchStatus!=='present'||v.lastRefreshError||v.historicalFallback)continue;
        await enable();
        if(await put(db,scope,'character',id,{at,quality:2,record:v}))characters++;
      }
    }
    progress({done:total,total});return {restored,skipped,memories,characters};
  }
  function stable(v){if(Array.isArray(v))return v.map(stable);if(v&&typeof v==='object')return Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])]));return v;}
  // Hash native rows in fixed-size chunks, not one giant serialized history.
  // Export-only message annotations do not participate in the comparison.
  async function fingerprint(history){
    const rows=history?.messages;
    if(history?.complete!==true||!Array.isArray(rows)||(!rows.length&&!(history.expected===0&&history.terminalEvidence==='empty-page')))return null;
    const enc=new TextEncoder(),hash=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
    const chunks=[];
    for(let i=0;i<rows.length;i+=150){
      chunks.push(await hash(JSON.stringify(rows.slice(i,i+150).map(({messageType,messageTypeSource,...row})=>stable(row)))));
    }
    return hash('dsq-archive-history-v1:'+rows.length+':'+chunks.join(''));
  }
  async function recordArchive(db,scope,id,botId,history,digest){
    const fp=digest||await fingerprint(history),at=date(history?.lastCheckedAt);
    if(!fp||!at)return false;
    return put(db,scope,'archive-history',id,{botId,at,quality:2,fingerprint:fp,count:history.messages.length});
  }
  // Prior-version imports can be promoted only if the original restored
  // snapshot has never been replaced with a live cache check.
  async function archiveReceipt(db,scope,id,botId){
    let receipt=await get(db,scope,'archive-history',id);
    if(!receipt){
      const row=await get(db,scope,'history',id);
      if(row?.botId===botId&&row.history?.source==='research-zip-baseline'&&row.history.sync?.mode==='restored-unchecked'){
        await recordArchive(db,scope,id,botId,row.history);
        receipt=await get(db,scope,'archive-history',id);
      }
    }
    return receipt?.botId===botId?receipt:null;
  }
  function validSpeedRange(state,catalog,pending){
    const {next,ids}=pending,skipped=pending.skipped??0;
    if(!Array.isArray(ids)||!ids.length||!Number.isSafeInteger(skipped)||skipped<0||(!state.delta&&skipped!==0)||ids.length+skipped!==next-state.next)return false;
    let offset=0;
    for(let i=state.next;i<next;i++)if(catalog[i]?.conversationId===ids[offset])offset++;
    return offset===ids.length;
  }
  // A contiguous overlap with the saved suffix and a compatible native count
  // is necessary for catch-up. Otherwise fall back to the usual full read.
  function reconcile(previous,latest,expected,header,at=Date.now()){
    const old=previous?.messages;
    if(!Array.isArray(old)||!old.length||!Array.isArray(latest)||!latest.length)return null;
    const id=r=>String(r?.id||'').toLowerCase(),anchor=id(old.at(-1)),index=latest.findIndex(r=>id(r)===anchor);
    if(index<0||latest.length-index>old.length)return null;
    const seen=new Set(),oldIds=new Set(old.map(id));let updated=0;
    for(let i=0;i<latest.length;i++){
      const k=id(latest[i]);if(!uuid.test(k)||seen.has(k))return null;seen.add(k);
      if(i<index){if(oldIds.has(k))return null;}
      else if(k!==id(old[old.length-1-(i-index)]))return null;
    }
    const prior=count(previous.expected),now=count(expected);
    if(prior===null||now===null||now-prior!==index)return null;
    const oldest=latest.at(-1),overlap=latest.length-index;
    if(Object.hasOwn(oldest,'prev_id')&&!oldest.prev_id&&overlap!==old.length)return null;
    // If a native predecessor exists, it must match the boundary beneath
    // the overlap. Do not stitch across a deletion or changed branch.
    if(overlap<old.length&&oldest.prev_id&&String(oldest.prev_id).toLowerCase()!==id(old[old.length-overlap-1]))return null;
    const current=old.slice(0,old.length-overlap);
    for(let i=latest.length-1;i>=index;i--){const r=latest[i],saved=old[old.length-1-(i-index)];if(JSON.stringify(stable(r))!==JSON.stringify(stable(saved)))updated++;current.push(r);}
    current.push(...latest.slice(0,index).reverse());
    return {...previous,messages:current,header,expected:now,complete:true,terminalEvidence:'checkpoint-anchor',newestMessageId:String(current.at(-1).id),lastCheckedAt:at,restoredBaseline:false,
      sync:{mode:index||updated?'catch-up':'unchanged',checkedAt:at,added:index,updated,anchorFound:true,restoredBaseline:true}};
  }
  const api={open,get,put,clear,restore,reconcile,fingerprint,recordArchive,archiveReceipt,validSpeedRange};
  if(typeof module==='object'&&module.exports)module.exports=api;else globalThis.DSQResearchCacheRestore=Object.freeze(api);
})();
