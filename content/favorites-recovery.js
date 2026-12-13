// Full Favorites coverage, native-account membership and reviewed cleanup.
// All reads are explicit. History is retained independently of live membership.
if (!window.__DSQ_TAB_GATE__?.paused) (() => {
  'use strict';
  const DS=window.DragonScriptQoL;
  if(!DS)return;
  const NATIVE_QUEUE='dsFavoritesNativeCollectionJobV1', COLLECTION_RULE='dsFavoritesCollectionSuggestionRuleV1';
  let nativeJob=null,nativeWriteRunning=false,collectionFilter='',collectionRule=null;
  const HISTORY_STATUS='dsFavoritesHistorySyncStatusV1', OBSERVED_ADDED='dsFavoritesObservedAdditionsV1';
  const COVERAGE='dsFavoritesCoverageV1', META_PREFIX='dsFavoritesCoverageMetaV2:', BACKUP='dsFavoritesIdBackupV1', QUEUE='dsFavoritesLaterCleanupV1', SCAN='dsFavoritesScanStateV1', EXCLUSIONS='dsFavoritesCleanupExclusionsV1';
  const UUID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
  const PANEL='ds-favorites-full-panel', STYLE='ds-favorites-full-style', TAB='ds-favorites-full-open';
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  const uniq=ids=>[...new Set((ids||[]).map(x=>String(x||'').toLowerCase()).filter(x=>UUID.test(x)))];
  const text=x=>String(x||'').trim().slice(0,1200);
  const isPage=()=>/^\/(?:[a-z]{2}\/)?favorite-bots\/?$/i.test(DS.normalizedRoutePath?.() || location.pathname);
  const enabled=()=>isPage() && DS.state?.settings?.enabled!==false && DS.state?.settings?.enableFavoritesRecovery===true;
  // The native collection rollout changes what 'Favorites' can mean. Never
  // infer account-wide absence from an unsorted-list observation.
  const collectionEra=()=>!!(DS.favoritesCollectionLayout?.()||document.querySelector('[data-testid="FavoriteCollectionsListing"]'));
  const scopedCoverage=()=>collectionEra()||['collection-era-observed','native-collection-read'].includes(coverage?.membershipScope);
  let coverage=null,active=location.hash==='#recovered',busy=false,stop=false,page=1,selected=new Set(),search='',filter='all',sort='name',tag='',target=300;
  let status='No account recovery scan has run on this device.',cleanupExpanded=false,historySyncPending=false;
  let filterRenderTimer=null;
  let cleanupQueue=null, indexedBots=new Map(), exclusions=new Set(), lastRenderedLater=null, lastRenderedHistory=null;
  let observedAdditions={}; // First observed membership transitions, NOT original favorite dates.
  const VIEW_MODE='dsFullFavoritesDisplayModeV1', AUTO_TITLES='dsFavoritesAutoLoadPublicTitlesV1';
  const RESUME_NATIVE='dsFullFavoritesNativeResumeV1';
  let nativeRefreshNeeded=false;
  let viewMode='separate'; // Recovered-only view, or cards underneath native Favorites.
  let originalTitle='';
  // Only enrich the page being viewed, never the full account in the background.
  let autoTitles=true, autoTitleRequests=0;
  const attemptedTitles=new Set(), failedTitles=new Set(), scheduledTitlePages=new Set();
  const TITLE_AUTO_LIMIT=36, TITLE_BATCH=12;
  const cachedArchiveMetadata=new Map(), archiveRequested=new Set();
  let archiveReadRunning=false;
  function normalizeTags(raw){
    const values=typeof raw==='string'?raw.split(/[,\n]/):Array.isArray(raw)?raw:[];
    const seen=new Set(),result=[];
    for(const value of values){
      const label=text(typeof value==='string'?value:value?.name||value?.label||value?.tag||value?.title||'');
      const key=label.toLowerCase();
      if(!label||label.length>120||seen.has(key))continue;
      seen.add(key);result.push(label);if(result.length===45)break;
    }
    return result;
  }
  function mergeMetadata(id,...sources){
    // Later sources have priority only when they actually contain a value.
    // Do not treat an empty tag array or an ID placeholder as observed metadata.
    const merged={id};let tagTime=0;
    for(const source of sources){
      if(!source||typeof source!=='object')continue;
      for(const [key,value] of Object.entries(source)){
        if(key==='tags'||key==='tagsObservedAt'||key==='id')continue;
        if(value==null||value===''||(typeof value==='string'&&!value.trim())||
           (key==='name'&&String(value).toLowerCase()===id&&merged.name&&merged.name!==id))continue;
        merged[key]=value;
      }
      const tags=normalizeTags(source.tags);
      const at=Number(source.tagsObservedAt||source.lastSeenAt||source.checkedAt||0)||0;
      if(tags.length&&(!merged.tags?.length||at>=tagTime)){
        merged.tags=tags;tagTime=at;
      }
    }
    if(merged.tags?.length)merged.tagsObservedAt=tagTime;
    return merged;
  }
  function localMetadata(id,rec=coverage?.meta?.[id]){
    return mergeMetadata(id,cachedArchiveMetadata.get(id),DS.state?.laterBots?.meta?.[id],rec,DS.state?.favoriteBots?.meta?.[id]);
  }
  function archiveFields(record){
    return record?.fields||record?.current?.fields||record?.latest?.fields||record;
  }
  async function readCachedMetadata(ids){
    if(!ids.length||typeof DS.largeStorageGetRecords!=='function')return;
    const records=await DS.largeStorageGetRecords(DS.BOT_ARCHIVE_KEY||'botArchive',ids);
    for(const id of ids){const fields=archiveFields(records?.[id]);
      if(fields&&typeof fields==='object')cachedArchiveMetadata.set(id,canonical(id,fields));
    }
  }
  async function hydrateVisibleArchive(shown){
    if(busy||archiveReadRunning||!active||!enabled()||document.visibilityState!=='visible'||typeof DS.largeStorageGetRecords!=='function')return;
    const ids=shown.filter(m=>!m.tags.length&&!archiveRequested.has(m.id)).map(m=>m.id);
    if(!ids.length)return;
    ids.forEach(id=>archiveRequested.add(id));archiveReadRunning=true;
    try{await readCachedMetadata(ids);
      if(!busy&&active&&enabled()&&ids.some(id=>normalizeTags(cachedArchiveMetadata.get(id)?.tags).length))render();
    }catch{/* Explicit refresh can retry local reads. */}
    finally{archiveReadRunning=false;}
  }

  const make=(tag,txt='',cls='')=>{const el=document.createElement(tag);if(txt)el.textContent=txt;if(cls)el.className=cls;return el;};
  const button=(label,fn)=>{const el=make('button',label,'ds-full-btn');el.type='button';el.addEventListener('click',fn);return el;};
  const get=async key=>(await DS.storageGet?.([key],{strict:true}))?.[key];
  const save=async(key,val)=>{if(await DS.storageSet?.({[key]:val},{immediate:true})===false)throw Error('Could not save '+key);const check=await get(key);if(!check||JSON.stringify(check)!==JSON.stringify(val))throw Error('Could not verify '+key);};
  // Keep coverage metadata in small independently verified chunks. A single large
  // V1 local-storage object can fail its readback even after all searches succeed.
  const META_CHUNK=80;
  const metaKey=(slot,n)=>META_PREFIX+(slot?slot+':':'')+n;
  async function putChecked(key,value,check){
    if(await DS.storageSet?.({[key]:value},{immediate:true})===false)throw Error('Could not save '+key);
    const stored=await get(key);
    if(!check(stored,value))throw Error('Could not verify '+key);
  }
  const retainedIds=c=>uniq([...(c?.ids||[]),...(c?.localRecoveredIds||[])]);
  const unifiedIds=c=>uniq([...retainedIds(c),...(DS.state?.favoriteBots?.ids||[])]);
  let coverageGeneration=null;
  const desktopCoverage=()=>!DS.isNativeAndroidStorage?.();
  function coverageRequest(action,fields={}){
    return new Promise((resolve,reject)=>{
      try{chrome.runtime.sendMessage({type:'DSQ_FAVORITES_COVERAGE',action,...fields},r=>{
        const error=chrome.runtime.lastError;if(error||r?.ok!==true){reject(Error(r?.error||error?.message||'Favorites coverage storage unavailable; reload the extension'));return;}resolve(r);
      });}catch(e){reject(e);}
    });
  }
  async function readCoverage(){
    if(desktopCoverage()){
      const {snapshot}=await coverageRequest('read');
      if(snapshot){
        const {generation,index}=snapshot,meta={};
        if(!UUID.test(generation||'')||index?.version!==2||!Array.isArray(index.ids)||!Number.isSafeInteger(index.metaChunks)||index.metaChunks<0||index.metaChunks>3750)throw Error('Invalid saved Favorites coverage');
        for(let start=0;start<index.metaChunks;start+=8){
          const count=Math.min(8,index.metaChunks-start),{rows}=await coverageRequest('chunks',{generation,start,count});
          if(!Array.isArray(rows)||rows.length!==count)throw Error('Incomplete saved Favorites metadata');
          for(const row of rows){for(const id of row.ids){if(!row.meta?.[id])throw Error('Incomplete saved Favorites row');meta[id]=row.meta[id];}}
          if(start+8<index.metaChunks)await sleep(0);
        }
        if(Object.keys(meta).length!==retainedIds(index).length)throw Error('Saved Favorites coverage does not match metadata');
        if((await coverageRequest('read')).snapshot?.generation!==generation)throw Error('Favorites coverage changed during read; reopen the page');
        coverageGeneration=generation;return {...index,meta,metadataIncomplete:false};
      }
      coverageGeneration=null;
    }
    return readLegacyCoverage();
  }
  async function readLegacyCoverage(){
    const index=await get(COVERAGE);
    if(index?.version!==2||!Array.isArray(index.ids))return index;
    const keys=Array.from({length:Math.min(Math.ceil(retainedIds(index).length/META_CHUNK),Math.max(0,Number(index.metaChunks)||0))},(_,i)=>metaKey(index.metaSlot||'',i));
    if(!keys.length)return {...index,meta:{}};
    const parts=await DS.storageGet?.(keys)||{};
    const meta={};let loaded=0;
    for(const k of keys){
      const chunk=parts[k];
      if(!chunk||!Array.isArray(chunk.ids)||!chunk.meta)continue;
      for(const id of chunk.ids)if(chunk.meta[id]){meta[id]=chunk.meta[id];loaded++;}
    }
    return {...index,meta,metadataIncomplete:loaded!==retainedIds(index).length};
  }
  async function saveCoverage(c){
    const write=async()=>{
      if(desktopCoverage()){
        const previous=(await coverageRequest('read')).snapshot;
        if((previous?.generation??null)!==coverageGeneration)throw Error('Favorites coverage changed in another tab. Reopen the page.');
        const legacy=previous?null:await get(COVERAGE);
        if(Number((previous?.index||legacy)?.checkedAt||0)>Number(c.checkedAt||0))throw Error('A newer Favorites scan was saved in another tab. Reopen the page.');
        const ids=retainedIds(c),chunks=Math.ceil(ids.length/META_CHUNK);
        if(ids.length>300000)throw Error('Favorites coverage exceeds storage bounds. Existing snapshot retained.');
        const generation=crypto.randomUUID(),expected=coverageGeneration;
        const {meta:unused,metadataIncomplete:discard,metaSlot:oldSlot,...other}=c;
        const index={...other,ids:uniq(c.ids),localRecoveredIds:uniq(c.localRecoveredIds),version:2,metaChunks:chunks};
        try{
          for(let start=0;start<chunks;start+=8){
            const rows=Array.from({length:Math.min(8,chunks-start)},(_,i)=>{const part=start+i,group=ids.slice(part*META_CHUNK,(part+1)*META_CHUNK);return {part,ids:group,meta:Object.fromEntries(group.map(id=>[id,c.meta?.[id]||{id,found:false}]))};});
            const r=await coverageRequest('stage',{generation,expected,rows});if(r.count!==rows.length)throw Error('Favorites metadata stage not confirmed');
            if(start+8<chunks)await sleep(0);
          }
          if(!previous&&JSON.stringify(await get(COVERAGE))!==JSON.stringify(legacy))throw Error('Legacy Favorites snapshot changed during migration.');
          const r=await coverageRequest('commit',{generation,expected,index});if(r.generation!==generation)throw Error('Favorites snapshot commit not confirmed');
          coverageGeneration=generation;return;
        }catch(e){
          // A lost response is not proof of a failed transaction. Reconcile
          // against the committed pointer before abandoning the staged copy.
          const current=await coverageRequest('read').catch(()=>null);
          if(current?.snapshot?.generation===generation){coverageGeneration=generation;return;}
          await coverageRequest('abort',{generation}).catch(()=>{});throw e;
        }
      }
      const ids=retainedIds(c),chunks=Math.ceil(ids.length/META_CHUNK);
      const previousIndex=await get(COVERAGE);
      if(Number(previousIndex?.checkedAt||0)>Number(c.checkedAt||0))throw Error('A newer Favorites scan was saved in another tab. Reopen the page.');
      const slot=previousIndex?.metaSlot==='a'?'b':'a';
      // Compare the inactive slot in bounded groups. Reuse identical chunks;
      // never modify the active slot before committing its replacement index.
      for(let start=0;start<chunks;start+=8){
        const keys=Array.from({length:Math.min(8,chunks-start)},(_,i)=>metaKey(slot,start+i));
        const old=await DS.storageGet(keys,{strict:true});
        for(let i=0;i<keys.length;i++){
          const n=start+i,group=ids.slice(n*META_CHUNK,(n+1)*META_CHUNK);
          const value={ids:group,meta:Object.fromEntries(group.map(id=>[id,c.meta?.[id]||{id,found:false}]))};
          const serialized=JSON.stringify(value);
          if(JSON.stringify(old?.[keys[i]])===serialized)continue;
          await putChecked(keys[i],value,v=>JSON.stringify(v)===serialized);
        }
        if(start+8<chunks)await sleep(0);
      }
      if(JSON.stringify(await get(COVERAGE))!==JSON.stringify(previousIndex))throw Error('Favorites snapshot changed during save; rescan.');
      const {meta:unused,metadataIncomplete:discard,...other}=c;
      const index={...other,ids:uniq(c.ids),localRecoveredIds:uniq(c.localRecoveredIds),version:2,metaChunks:chunks,metaSlot:slot};
      await putChecked(COVERAGE,index,v=>JSON.stringify(v)===JSON.stringify(index));
    };
    if(navigator.locks?.request)return navigator.locks.request('dsq-favorites-coverage-v2',write);
    return write();
  }
  // UUIDs need only 16 bytes each. This is a membership backup, NOT an export
  // of private chats or a way to change the user's SpicyChat account.
  function packIds(ids){
    const clean=uniq(ids),bytes=new Uint8Array(clean.length*16);
    for(let i=0;i<clean.length;i++){
      const hex=clean[i].replace(/-/g,'');
      for(let j=0;j<16;j++)bytes[i*16+j]=parseInt(hex.slice(2*j,2*j+2),16);
    }
    let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
    let checksum=2166136261;
    for(const b of bytes){checksum=Math.imul(checksum^b,16777619)>>>0;}
    return {data:btoa(binary),count:clean.length,checksum:checksum.toString(16).padStart(8,'0')};
  }
  function unpackIds(snapshot){
    if(!snapshot||snapshot.encoding!=='uuid16/base64'||typeof snapshot.data!=='string')return [];
    if(!Number.isSafeInteger(snapshot.count)||snapshot.count<0||snapshot.count>150000||snapshot.data.length>3200000)return [];
    let raw;try{raw=atob(snapshot.data);}catch{return [];}if(raw.length!==snapshot.count*16)return [];
    const ids=[];
    for(let i=0;i<raw.length;i+=16){
      let h='';for(let j=0;j<16;j++)h+=raw.charCodeAt(i+j).toString(16).padStart(2,'0');
      ids.push(`${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}`);
    }
    const repack=packIds(ids);
    return repack.checksum===snapshot.checksum&&repack.count===snapshot.count?ids:[];
  }
  let backupBusy=false;
  async function captureIdBackup(ids,source='native-observed'){
    if(backupBusy)return false;
    backupBusy=true;
    try{
      const pack=packIds(ids),prior=await get(BACKUP);
      if(collectionEra()){
        // Keep pre-collection snapshots intact. An observed collection-era list
        // could be unsorted-only, so it must not rotate out an older full backup.
        const observed={encoding:'uuid16/base64',...pack,observedAt:Date.now(),source,scope:'collection-era-observed'};
        const old=prior?.collectionEraObservation;
        if(old?.checksum===pack.checksum&&old.data===pack.data)return true;
        await putChecked(BACKUP,{...(prior||{version:1,previous:[]}),collectionEraObservation:observed},v=>v?.collectionEraObservation?.checksum===pack.checksum&&unpackIds(v.collectionEraObservation).length===pack.count);
        return true;
      }
      if(prior?.latest?.checksum===pack.checksum&&prior.latest.count===pack.count&&prior.latest.data===pack.data)return true;
      const latest={encoding:'uuid16/base64',...pack,observedAt:Date.now(),source};
      const previous=[prior?.latest,...(prior?.previous||[])].filter(x=>x?.encoding==='uuid16/base64').slice(0,2);
      const next={...(prior||{}),version:1,latest,previous};
      await putChecked(BACKUP,next,v=>v?.latest?.checksum===latest.checksum&&v?.latest?.count===ids.length&&unpackIds(v.latest).length===ids.length);
      // Only an observed change from a PREVIOUS complete snapshot can establish
      // that an ID is newly added. A first-time 2k+ snapshot establishes no dates.
      if(prior?.latest?.encoding==='uuid16/base64'){
        const oldIds=unpackIds(prior.latest);
        if(oldIds.length===prior.latest.count){
          const oldSet=new Set(oldIds),added=uniq(ids).filter(id=>!oldSet.has(id));
          if(added.length){
            try{
              const previousLog=await get(OBSERVED_ADDED);
              const at={...(previousLog?.at||{})};
              for(const id of added)at[id]=latest.observedAt;
              const log={version:1,at};
              await putChecked(OBSERVED_ADDED,log,v=>v?.version===1&&added.every(id=>v?.at?.[id]===latest.observedAt));
              observedAdditions=at;
              // The native Favorites loaded-card sorter can use the same timestamps.
              DS.state.favoriteObservedAdditions=at;
              window.dispatchEvent(new Event('ds-qol-favorites-additions-updated'));
            }catch(error){console.warn('[SpicyChat QoL] Favorite addition dates not saved:',error?.message||error);}
          }
        }
      }
      return true;
    }catch(e){console.warn('[SpicyChat QoL] Favorites ID backup not saved:',e?.message||e);return false;}
    finally{backupBusy=false;}
  }
  async function capturePassive(){
    if (!DS.canStartForegroundWork()) return;
    if(!isPage()||DS.state?.settings?.enabled===false||DS.state?.settings?.passiveFavoritesIdBackup!==true)return;
    // The ordinary read path only uses SpicyChat's recently observed response.
    // No anonymous requests, no searches and no writes to SpicyChat.
    const r=await auth('read');
    if(r?.ok&&Array.isArray(r.ids)&&uniq(r.ids).length===r.ids.length)void captureIdBackup(uniq(r.ids));
  }
  async function exportIdBackup(){
    const saved=await get(BACKUP);const newest=saved?.nativeCollectionObservation||saved?.collectionEraObservation||saved?.latest;
    if(!newest||unpackIds(newest).length!==newest.count){update('No verified Favorites ID backup saved yet. Enable passive backup and visit Favorites.');return;}
    const data={format:'spicychat-qol-favorite-ids',version:1,source:'observed SpicyChat account favorites',...saved};
    const blob=new Blob([JSON.stringify(data)],{type:'application/json'});
    const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='spicychat-favorite-ids-'+new Date(newest.observedAt).toISOString().slice(0,10)+'.json';
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
    update(`Exported ${newest.count} IDs in the newest snapshot and retained available older snapshots. Collection-era observations are not proof of full account membership. Native Favorites unchanged.`);
  }

  // Export the account-verified idle snapshot without overwriting the older,
  // unscoped Favorites cache. A live identity check is required on every use.
  async function exportIdleIdBackup(){
    if(busy||!enabled())return;
    update('Verifying the current account for its idle Favorites backup…');
    try{
      window.DSCardTokenBridgeLoader?.ensure?.();
      const identity=await new Promise((resolve,reject)=>{
        const requestId=crypto.randomUUID(),event='ds-qol-your-stats-response-v1';
        const finish=(v,e)=>{clearTimeout(timer);window.removeEventListener(event,on);e?reject(Error(e)):resolve(v);};
        const on=e=>{if(e.detail?.requestId===requestId)finish(e.detail);};
        const timer=setTimeout(()=>finish(null,'Native account verification timed out.'),28000);
        window.addEventListener(event,on);window.dispatchEvent(new CustomEvent('ds-qol-your-stats-request-v1',{detail:{requestId,action:'account'}}));
      });
      if(!identity?.ok||typeof identity.id!=='string'||!identity.id||identity.id.length>160||/[\s\x00-\x1f\x7f]/.test(identity.id))throw Error('No verified native account.');
      const id=UUID.test(identity.id)?identity.id.toLowerCase():identity.id;
      const key=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('dsq-your-stats-native-account-v1:'+id))),b=>b.toString(16).padStart(2,'0')).join('');
      const storageKey='dsqIdleFavoritesV1:'+key,snapshot=(await chrome.storage.local.get(storageKey))[storageKey];
      if(snapshot?.version!==1||!Array.isArray(snapshot.ids)||!Number.isSafeInteger(snapshot.checkedAt)||snapshot.ids.length!==uniq(snapshot.ids).length)throw Error('No verified idle Favorites backup for this account yet. Enable idle scanning in Your Stats.');
      const pack=s=>({encoding:'uuid16/base64',...packIds(s.ids),observedAt:s.checkedAt,source:'idle-verified'});
      const data={format:'spicychat-qol-favorite-ids',version:1,source:'verified idle account favorites',accountKey:key,latest:pack(snapshot),previous:(snapshot.previous||[]).filter(s=>Array.isArray(s.ids)&&s.ids.length===uniq(s.ids).length&&Number.isSafeInteger(s.checkedAt)).slice(0,2).map(pack)};
      const url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='spicychat-idle-favorite-ids-'+new Date(snapshot.checkedAt).toISOString().slice(0,10)+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
      update(`Exported ${snapshot.ids.length} account-verified idle favorite IDs. No native Favorites were changed.`);
    }catch(e){update('Idle Favorites backup unavailable: '+String(e.message||e));}
  }

  function auth(action,id='',plan=null){
    return new Promise(resolve=>{
      if(!isPage()){resolve({ok:false,status:'not-on-favorites'});return;}
      const capability=action==='read-collections'?'nativeCollectionRead':action==='collection-write'?'nativeCollectionWrite':null;
      if(capability&&DS.sharedRuntimeCapability?.(capability)!==true){resolve({ok:false,status:'unsupported-runtime-capability'});return;}
      const requestId='dsfav-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,12)+(['read-collections','collection-write'].includes(action)?'-json':'');
      let done=false;
      const finish=r=>{if(done)return;done=true;clearTimeout(timer);window.removeEventListener('ds-qol-favorites-account-response-v1',receive);resolve(r);};
      const receive=e=>{try{const detail=typeof e.detail==='string'?JSON.parse(e.detail):e.detail;if(detail?.requestId===requestId)finish(detail);}catch{}};
      const timer=setTimeout(()=>finish({ok:false,status:'timeout'}),['read-collections','collection-write'].includes(action)?95000:17500);
      window.addEventListener('ds-qol-favorites-account-response-v1',receive);
      window.DSCardTokenBridgeLoader?.ensure?.();
      const detail={requestId,action,id,...(plan?{plan}:{})};window.dispatchEvent(new CustomEvent('ds-qol-favorites-account-request-v1',{detail:requestId.endsWith('-json')?JSON.stringify(detail):detail}));
    });
  }
  async function account(fresh=false){
    let r=await auth(fresh?'read-fresh':'read');
    // A successful native settings XHR may still be in flight during page boot.
    // Wait for that bounded, same-tab observation; never poll an anonymous API.
    if (!fresh && r.status === 'native-observation-needed') {
      await new Promise(resolve=>{
        let done=false;
        const finish=()=>{if(done)return;done=true;clearTimeout(timer);window.removeEventListener('ds-qol-favorites-native-observed-v1',finish);resolve();};
        const timer=setTimeout(finish,5000);
        window.addEventListener('ds-qol-favorites-native-observed-v1',finish);
      });
      r=await auth('read');
    }
    if(!r.ok||!Array.isArray(r.ids)){
      const reason=r.status==='native-observation-needed'?'native-observation-needed':
        r.status==='verification-auth-not-ready'?'Authenticated membership verification is not available (no captured session)':
        r.status==='auth-not-ready'?'SpicyChat auth has not been observed yet. Reload Favorites once, then try again':
        r.status==='write-auth-not-ready'?'Authenticated writes are not ready on this page':(r.status||'unknown');
      throw Error('Account Favorites read failed ('+reason+(r.httpStatus?' HTTP '+r.httpStatus:'')+'). No changes made.');
    }
    const ids=uniq(r.ids);if(ids.length!==r.ids.length)throw Error('Invalid or duplicate account IDs; no snapshot replaced.');return ids;
  }
  function query(ids){if(DS.sharedRuntimeCapability?.('favoritesRecoverySearch')!==true)return Promise.resolve({ok:false,error:'Favorites recovery search is unavailable on this runtime'});return new Promise(resolve=>{chrome.runtime.sendMessage({type:'DS_FAVORITES_RECOVERY_SEARCH',ids},r=>resolve(chrome.runtime.lastError?{ok:false,error:chrome.runtime.lastError.message}:r||{ok:false,error:'No reply'}));});}
  function imageUrl(raw){let s=text(raw);if(!s)return '';if(s.startsWith('avatars/'))s='https://cdn.nd-api.com/'+s;try{const u=new URL(s,location.origin);return u.protocol==='https:'?u.href:'';}catch{return '';}}
  const canonical=(id,m={})=>{
    const name=text(m.name||m.title||id);
    // SpicyChat stores a listing title separately from the character name.
    // Older cached coverage saved the name but discarded that title.
    const rawTitle=text(m.title||m.subtitle||'');
    const title=rawTitle && rawTitle.toLowerCase()!==name.toLowerCase()?rawTitle:'';
    const description=text(m.description||m.tagline||m.short_description||'');
    return {id,name,title,creator:text(m.creator||m.creator_username||''),description,
      image:imageUrl(m.image||m.avatar_url||m.avatarUrl||''),
      tags:normalizeTags(m.tags),...(m.tagsObservedAt?{tagsObservedAt:m.tagsObservedAt}:{}),
      visibility:text(m.visibility||''),chatUrl:`https://spicychat.ai/chat/${id}`,
      profileUrl:`https://spicychat.ai/chatbot/${id}`,isNSFW:m.isNSFW===true||m.is_nsfw===true};
  };
  const foundCount=c=>c?.ids?.filter(id=>c.meta?.[id]?.found===true).length||0;
  function update(msg){status=msg;const n=document.getElementById('ds-full-status');if(n)n.textContent=msg;}
  function showStopControl(){const n=document.getElementById('ds-favorites-full-recover');if(n)n.textContent='Stop after current request';}
  function matches(){if(!coverage)return [];
    const later=new Set(DS.state?.laterBots?.ids||[]),opened=DS.state?.openedChats;
    const blocked=DS.state?.blockedBotIdSet;
    const organizer=DS.state?.botOrganization?.meta||{};
    const index=new Map(coverage.ids.map((id,i)=>[id,i]));
    const currentIds=new Set(coverage.ids);
    const nativeMembership=new Map();for(const c of coverage.nativeCollections||[]){if(!Array.isArray(c.ids)||c.ids.length!==c.itemCount)continue;for(const id of c.ids){if(!nativeMembership.has(id))nativeMembership.set(id,[]);nativeMembership.get(id).push(c);}}
    const apiIds=Array.isArray(coverage.apiIds)?new Set(coverage.apiIds):null;
    // Recovery is not a second copy of the entire native listing. Show only
    // IDs absent from a VERIFIED native scan. Full-account records remain
    // explicitly reachable through the advanced account filter.
    const uncertain=scopedCoverage();
    const recoveryScope = !uncertain && (viewMode==='supplement' || (filter!=='account' && filter!=='history'));
    const sourceIds=filter==='history' && viewMode!=='supplement'
      ? unifiedIds(coverage).filter(id=>!currentIds.has(id))
      : recoveryScope ? coverage.ids.filter(id=>coverage.listingVerified===true && coverage.meta?.[id]?.recovered===true)
        : uncertain&&viewMode==='separate'?unifiedIds(coverage):coverage.ids;
    return sourceIds.map(id=>{
      const rec=coverage.meta?.[id]||{},m=canonical(id,localMetadata(id,rec));
      const localOpened=DS.state?.openedChatMeta?.[id]||{};
      const confirmedChat=localOpened.hasConfirmedUserMessage===true||Number(localOpened.userMessageCount||0)>0;
      return {...m,found:rec.found===true,recovered:!uncertain&&rec.recovered===true,inLater:later.has(id),opened:!!opened?.has?.(id),blocked:!!blocked?.has?.(id),unavailable:rec.found===false&&(!uncertain||Number(rec.checkedAt)>0),metadataUnknown:uncertain&&!rec.found&&!Number(rec.checkedAt),
        nativeConfirmed:!!apiIds?.has(id),nativeMemberships:nativeMembership.get(id)||[],historyOnly:!currentIds.has(id),listingEvidenceOnly:!!apiIds&&currentIds.has(id)&&!apiIds.has(id),
        indexedConversation:indexedBots.has(id),confirmedChat,excluded:exclusions.has(id),
        folders:Array.isArray(organizer[id]?.collections)?organizer[id].collections.map(text).filter(Boolean):[]};
    }).filter(m=>{
      const str=`${m.name} ${m.title} ${m.creator} ${m.description} ${m.id} ${m.tags.join(' ')}`.toLowerCase();
      if(search&&!str.includes(search.toLowerCase()))return false;
      if(collectionFilter==='none'&&m.nativeMemberships.length)return false;
      if(collectionFilter&&collectionFilter!=='none'&&!m.nativeMemberships.some(c=>c.id===collectionFilter))return false;
      if(filter==='native-confirmed'&&!m.nativeConfirmed||filter==='local-only'&&(m.nativeConfirmed||!m.historyOnly&&!m.listingEvidenceOnly))return false;
      if(tag&&!m.tags.some(t=>t.toLowerCase().includes(tag.toLowerCase())))return false;
      if(filter==='missing-tags'&&m.tags.length||filter==='recovered'&&!m.recovered||filter==='later'&&!m.inLater||filter==='opened'&&!m.opened||filter==='unopened'&&m.opened||filter==='blocked'&&!m.blocked||filter==='unavailable'&&!m.unavailable||
         filter==='chatted'&&!m.confirmedChat||filter==='indexed'&&!m.indexedConversation||filter==='opened-no-chat'&&(!m.opened||m.confirmedChat)||filter==='excluded'&&!m.excluded||
         filter==='suggest'&&(!(m.inLater||m.confirmedChat||m.opened)||m.excluded))return false;
      // Local hiding applies only to the QoL view; never delete or remove underlying records.
      if(DS.state?.settings?.hideBlockedBots&&m.blocked&&filter==='all')return false;
      return true;
    }).sort((a,b)=>{
      if(sort==='creator')return a.creator.localeCompare(b.creator)||a.name.localeCompare(b.name);
      if(sort==='added-new'||sort==='added-old'){
        const av=Number(observedAdditions[a.id]||0),bv=Number(observedAdditions[b.id]||0);
        // Unknown dates belong after observed additions, not at epoch 1970.
        if(!av||!bv)return (bv?1:0)-(av?1:0)||a.name.localeCompare(b.name);
        return (sort==='added-old'?av-bv:bv-av)||a.name.localeCompare(b.name);
      }
      if(sort==='recent')return (index.get(b.id)??0)-(index.get(a.id)??0);
      return a.name.localeCompare(b.name);
    });
  }
  // Favorite History is an independent, user-maintained store. Coverage is the
  // authoritative saved scan: never rewrite its result just because a large
  // legacy history write lost a race or failed browser quota/readback.
  async function noteHistorySync(state,c,detail=''){
    try{
      const value={state,checkedAt:Number(c?.checkedAt)||0,at:Date.now(),detail:String(detail).slice(0,180)};
      await putChecked(HISTORY_STATUS,value,v=>v?.state===state&&v?.checkedAt===value.checkedAt);
    }catch(error){console.warn('[SpicyChat QoL] Favorite History sync marker not saved:',error?.message||error);}
  }
  async function recordHistory(c){
    if(!c?.ids?.length||c.partial) return false;
    const key=DS.FAVORITE_BOTS_KEY||'favoriteBots';
    const ids=uniq(c.ids);
    const freshFields=['name','title','creator','description','image','tags','visibility','isNSFW'];
    // A read-modify-write can race with Favorite History/Later UI updates. Do
    // not compare huge JSON serializations or stamp all 2k+ records anew on
    // every recovery. Verify only the records actually updated, retrying with
    // the latest stored history if an intervening write changed it.
    for(let attempt=0;attempt<3;attempt++){
      const old=await get(key)||DS.state?.favoriteBots||{ids:[],meta:{}};
      const oldIds=Array.isArray(old.ids)?old.ids:[];
      const savedIds=new Set(oldIds);
      const additions=ids.filter(id=>!savedIds.has(id));
      const changes={}, changedFields={};
      for(const id of ids){
        const prior=old.meta?.[id]||{},current=c.meta?.[id]||{};
        const update={};
        if(current.found===true){
          for(const field of freshFields){
            const value=field==='tags'?normalizeTags(mergeMetadata(id,current,prior).tags):current[field];
            if(!((Array.isArray(value)&&value.length)||(!Array.isArray(value)&&value)))continue;
            // Do not overwrite unrelated personal QoL fields or write exact
            // duplicates just to refresh an account-membership timestamp.
            if(JSON.stringify(prior[field])!==JSON.stringify(value))update[field]=value;
          }
        }
        if(prior.id!==id)update.id=id;
        if(prior.profileUrl==null)update.profileUrl=`https://spicychat.ai/chatbot/${id}`;
        if(prior.chatUrl==null)update.chatUrl=`https://spicychat.ai/chat/${id}`;
        if(prior.favoriteMembership!=='current'||prior.removedAt||prior.removedReason){
          update.favoriteMembership='current';
          update.lastConfirmedFavoriteAt=c.checkedAt;
          update.removedAt=0;
          update.removedReason='';
        }
        if(Object.keys(update).length){changes[id]={...prior,...update};changedFields[id]=Object.keys(update);}
      }
      if(!additions.length&&!Object.keys(changes).length){
        DS.state.favoriteBots=old;
        historySyncPending=false;
        await noteHistorySync('complete',c);
        return true;
      }
      const next={...old,ids:[...oldIds,...additions],meta:{...(old.meta||{}),...changes}};
      const ok=await DS.storageSet?.({[key]:next},{immediate:true});
      if(ok!==false){
        const check=await get(key);
        const checkIds=new Set(check?.ids||[]);
        const verified=!!check&&additions.every(id=>checkIds.has(id))&&Object.entries(changes).every(([id,entry])=>{
          const saved=check.meta?.[id];
          if(!saved)return false;
          return (changedFields[id]||[]).every(field=>JSON.stringify(saved[field])===JSON.stringify(entry[field]));
        });
        if(verified){
          DS.state.favoriteBots=check;
          DS.refreshFastLookupCaches?.();
          historySyncPending=false;
          await noteHistorySync('complete',c);
          return true;
        }
      }
      if(attempt<2)await sleep(200*(attempt+1));
    }
    historySyncPending=true;
    await noteHistorySync('pending',c,'Full Favorite History store did not verify; coverage and ID snapshots are preserved.');
    return false;
  }
  async function retryHistorySync(){
    if(busy||!coverage||!enabled())return;
    busy=true;update('Syncing Favorite History from saved recovery (no account or search requests)…');
    try{
      const ok=await recordHistory(coverage);
      update(ok?'Favorite History synchronized from saved recovery. No network requests made.':
        'Favorite History sync is still pending. Saved recovery data is safe; try again later. No network requests made.');
    }catch(error){
      historySyncPending=true;
      await noteHistorySync('pending',coverage,error?.message||String(error));
      update('Favorite History sync pending: '+String(error?.message||error)+'. Saved recovery is unaffected.');
    }finally{busy=false;render();}
  }
  async function refreshCoverage(forceAll=false,fromNativeReload=false){
    if (!DS.canStartForegroundWork()) return;
    if(busy||!enabled())return;
    if(!fromNativeReload && !confirm('Read current account favorite IDs and check missing bots in small read-only searches? No Favorites will change.'))return;
    nativeRefreshNeeded=false;
    busy=true;stop=false;render();let partial=null;
    try{
      const era=collectionEra();let native=null;
      update(era?'Reading native favorite ID pages and collection membership…':'Reading current account favorites…');
      if(era){
        native=await auth('read-collections');
        if(stop||!enabled())throw Error('Scan stopped; previous backup retained.');
        if(!Array.isArray(native.collections)||!Array.isArray(native.ids)||uniq(native.ids).length!==native.ids.length||!/^[a-f0-9]{64}$/.test(native.accountKey||'')||(!native.membershipComplete&&!native.listComplete&&!native.ids.length&&!native.collections.some(c=>c?.membershipStatus==='verified')))throw Error('Native collection scan incomplete ('+(native.status||'unknown')+'); previous backup retained.');
        filter='account';
      }
      const savedMembership=era?[await get('dsFavoritesNativeMembershipV1'),await get('dsFavoritesNativeMembershipPartialV1')].filter(s=>s?.accountKey===native.accountKey).sort((a,b)=>Number(b.listingObservedAt||0)-Number(a.listingObservedAt||0))[0]:null;
      const listingEvidence=era&&savedMembership?.accountKey===native.accountKey?uniq(savedMembership.verifiedListingIds):[];
      const ids=era?uniq([...native.ids,...listingEvidence]):await account(),accountSet=new Set(ids);
      const apiIds=era?uniq(native.ids):[];
      const nativeIdSet=new Set(apiIds);
      const verifiedCollections=era?native.collections.filter(c=>c&&UUID.test(String(c.id||''))&&
        (c.membershipStatus==='verified'||c.membershipStatus==null&&native.membershipComplete===true)&&
        Number.isSafeInteger(c.itemCount)&&c.itemCount>=0&&Array.isArray(c.ids)&&
        c.ids.length===c.itemCount&&uniq(c.ids).length===c.ids.length&&
        c.ids.every(id=>nativeIdSet.has(String(id).toLowerCase()))):[];
      // Never treat a malformed or partially verified collection response as
      // complete membership, even when the overall native flag says it is.
      if(era&&native.membershipComplete&&(
        verifiedCollections.length!==native.collections.length||
        new Set(verifiedCollections.map(c=>c.id.toLowerCase())).size!==verifiedCollections.length))
        throw Error('Native collection membership receipt is inconsistent; previous backup retained.');
      if(era){
        // Do not rotate out a larger pre-collection or collection-era backup.
        const prior=await get(BACKUP),pack=packIds(apiIds);
        const snapshot={encoding:'uuid16/base64',...pack,observedAt:native.observedAt,source:'native API favorites and collections',scope:native.listComplete&&native.membershipComplete?'native-collection-read':'native-collection-partial-list',accountKey:native.accountKey};
        const earlier=prior?.nativeCollectionObservation;
        const previousNative=[earlier,...(prior?.previousNativeCollections||[])].filter(x=>x?.encoding==='uuid16/base64'&&x.data!==snapshot.data).slice(0,2);
        const full=native.listComplete&&native.membershipComplete;const field=full?'nativeCollectionObservation':'nativeCollectionPartialObservation';
        const largest=[prior?.largestNativeCollectionObservation,earlier,prior?.nativeCollectionPartialObservation,snapshot].filter(x=>x?.accountKey===native.accountKey&&x.encoding==='uuid16/base64').sort((a,b)=>b.count-a.count)[0];
        const next={...(prior||{version:1,previous:[]}),[field]:snapshot,...(largest?{largestNativeCollectionObservation:largest}:{}),...(full?{previousNativeCollections:previousNative}:{})};
        await putChecked(BACKUP,next,v=>v?.[field]?.checksum===pack.checksum&&unpackIds(v[field]).length===pack.count);
      }else await captureIdBackup(ids,'manual-recovery');
      const scan=await get(SCAN),previous=await readCoverage()||{};
      const localRecoveredIds=era&&previous.accountKey===native.accountKey?retainedIds(previous).filter(id=>!accountSet.has(id)):[];
      const liveListing=scan?.listingVerified===true&&Array.isArray(scan.ids)&&scan.ids.length>0;
      const savedListing=previous?.listingVerified===true&&Array.isArray(previous.listingIds)&&previous.listingIds.length>0;
      // No guessed 'recovered' flag when the native list has not been scanned.
      // An older complete listing may be reused, but its age stays visible.
      const listingSource=liveListing?scan.ids:(savedListing?previous.listingIds:[]);
      const listing=uniq(listingSource).filter(x=>accountSet.has(x));
      const listingVerified=!era&&!!(liveListing||savedListing),listingSet=new Set(listing);
      if(!era&&!listingVerified)throw Error('Scan native Favorites through its last page first. A verified listing is needed to identify the bots missing from it.');
      const meta={};const history=DS.state.favoriteBots?.meta||{};
      for(const id of localRecoveredIds)meta[id]={...previous.meta?.[id],...canonical(id,mergeMetadata(id,previous.meta?.[id],history[id])),recovered:false,source:'retained-previous-observation'};
      for(const id of ids){
        const prior=previous.meta?.[id];const remembered=history[id]||{};
        const known=era?(remembered.cardMetaCaptured===true||prior?.found===true):listingSet.has(id)||prior?.found===true;
        meta[id]={...canonical(id,mergeMetadata(id,DS.state?.laterBots?.meta?.[id],prior,remembered)),found:known,
          recovered:!era&&!listingSet.has(id),source:era?'collection-era-observation':'account',checkedAt:prior?.checkedAt||0};
      }
      // Re-query only the omitted IDs, and never re-query thousands of native
      // listing entries as a fallback for a missing coverage baseline.
      // Initial collection-era scan is an ID recovery, not thousands of network
      // lookups. Read cached Archive records in bounded chunks; explicit metadata
      // refresh can query missing IDs using the existing read-only search path.
      if(era&&typeof DS.largeStorageGetRecords==='function'){
        const missing=ids.filter(id=>!meta[id].tags.length||!meta[id].found);
        for(let i=0;i<missing.length&&!stop&&enabled();i+=200){
          const group=missing.slice(i,i+200);
          try{const records=await DS.largeStorageGetRecords(DS.BOT_ARCHIVE_KEY||'botArchive',group);
            for(const id of group){const row=records?.[id];const fields=row?.fields||row?.current?.fields||row?.latest?.fields||row;
              if(!fields||typeof fields!=='object')continue;
              const old=meta[id];meta[id]={...old,...canonical(id,mergeMetadata(id,fields,old)),archiveMetadata:true};
            }
          }catch{ /* cached metadata is optional, membership is not inferred */ }
          if(i%2000===0){update(`Reading saved Archive metadata · ${Math.min(i+200,missing.length)}/${missing.length}`);await sleep(0);}
        }
      }
      const queryIds=era?(forceAll?ids.filter(id=>!meta[id].found||!meta[id].tags.length):[]):ids.filter(id=>!listingSet.has(id)&&(forceAll||!meta[id].found||!meta[id].checkedAt));
      const maxRequests=Math.ceil(queryIds.length/40);
      partial={version:1,checkedAt:Date.now(),ids,localRecoveredIds,listingIds:era?[]:listing,listingCount:era?0:listing.length,listingVerified,membershipScope:era?(native.membershipComplete?'native-collection-read':'collection-era-observed'):'legacy-account',nativeListIds:era?native.listIds:undefined,nativeCollections:era?verifiedCollections:undefined,nativeCollectionsTotal:era?native.collections.length:undefined,accountKey:era?native.accountKey:undefined,nativeObservedAt:era?native.observedAt:undefined,apiIds:era?apiIds:undefined,apiListComplete:era?native.listComplete:undefined,verifiedListingIds:era?listingEvidence:undefined,listingEvidenceAt:era?savedMembership?.listingObservedAt||0:undefined,
        listingCheckedAt:liveListing?scan.lastCompleteAt:previous.listingCheckedAt||previous.checkedAt,
        nativeResultCount:Number((liveListing?scan.listingCount:previous.nativeResultCount)||0),accountCount:ids.length,meta,
        batchesDone:0,batchesTotal:maxRequests,partial:true};
      for(let start=0;start<queryIds.length;start+=40){
        if(stop||!enabled())break;
        const group=queryIds.slice(start,start+40);
        const r=await query(group);if(!r?.ok)throw Error('Search batch '+(1+start/40)+' failed: '+(r?.error||'unknown'));
        const found=new Set(),requested=new Set(group);for(const b of r.bots||[]){if(!requested.has(b.id))continue;found.add(b.id);const prior=meta[b.id];
          meta[b.id]={...prior,...canonical(b.id,mergeMetadata(b.id,prior,{...b,tagsObservedAt:Date.now()})),found:true,recovered:!era&&!listingSet.has(b.id),checkedAt:Date.now()};}
        for(const id of group)if(!found.has(id)){meta[id].found=false;meta[id].checkedAt=Date.now();}
        partial.batchesDone++;update(`Account ${ids.length} · Listing ${listing.length} · Indexed ${foundCount(partial)} · ${partial.batchesDone}/${maxRequests} searches · ${stop?'stopping':'running'}`);
        if(start+40<queryIds.length)await sleep(300);
      }
      partial.partial=stop||partial.batchesDone<maxRequests;partial.checkedAt=Date.now();
      coverage=partial;await saveCoverage(partial);
      if(era&&!partial.partial&&native.membershipComplete){try{await refreshCollectionRule(partial);}catch(e){console.warn('[QoL] Collection suggestions not refreshed',e?.message);}}
      let historyIssue='';
      if(!partial.partial&&!era){
        try{
          const synced=await recordHistory(coverage);
          if(!synced)historyIssue=' · Favorite History sync pending (recovery saved; retry without rescanning)';
        }catch(error){
          historySyncPending=true;
          await noteHistorySync('pending',coverage,error?.message||String(error));
          historyIssue=' · Favorite History sync pending (recovery saved; retry without rescanning)';
          console.warn('[SpicyChat QoL] Favorite History sync deferred:',error?.message||error);
        }
      }
      update(era?`Read ${apiIds.length.toLocaleString()} unique IDs from native API and ${verifiedCollections.length}/${native.collections.length} verified collections; ${ids.length.toLocaleString()} combined with saved account-scoped listing evidence.${native.membershipComplete?'':' Some collection counts could not be verified.'}${native.listComplete?'':' API list incomplete: '+native.status+'.'} API coverage beyond returned IDs is not established. Copy to Later or a private QoL folder. ${forceAll?'Metadata refresh':'ID scan'}${partial.partial?' stopped early':''}. Saved historical ID snapshots remain available.`:`Account ${ids.length} · Native listing ${listing.length||'not scanned'} · Recovered ${ids.filter(id=>!listingSet.has(id)&&meta[id].found).length} · Unavailable/unindexed ${ids.filter(id=>meta[id].found===false).length}${partial.partial?' · Incomplete, run recovery again':''}${historyIssue}.`);
    }catch(e){
      if(partial?.batchesDone){coverage=partial;try{partial.partial=true;await saveCoverage(partial);}catch{}}
      nativeRefreshNeeded=/native-observation-needed|http HTTP 403/i.test(String(e?.message||''));
      update(nativeRefreshNeeded
        ? 'SpicyChat did not provide a usable native account snapshot on this page. Use “Reload once & scan” to capture its own authenticated settings response. No changes made.'
        : partial?.batchesDone ? `Recovery search finished ${partial.batchesDone}/${partial.batchesTotal} batches; results kept in this tab but storage needs attention: ${e.message}. Favorites ID backup is separate.` : `Recovery stopped: ${e.message}`);
    }
    finally{busy=false;stop=false;render();}
  }
  async function refreshMissingMetadata(){
    if(busy||!coverage||!active||!enabled()||DS.canStartForegroundWork?.()===false)return;
    if(!confirm('Refresh missing tags and card details from saved metadata, cached Archive records and small public search batches? Native Favorites and collections will not change.'))return;
    busy=true;stop=false;render();
    const snapshot=coverage,ids=scopedCoverage()?unifiedIds(snapshot):retainedIds(snapshot),meta={...snapshot.meta};
    let checked=0,changed=0,remaining=0,error='';
    const needs=id=>{const m=canonical(id,localMetadata(id,meta[id]));return !m.tags.length||m.name===id;};
    const merge=(id,source)=>{
      const old=meta[id]||{id};const next={...old,...canonical(id,mergeMetadata(id,localMetadata(id,old),source))};
      if(JSON.stringify(old)!==JSON.stringify(next)){meta[id]=next;changed++;}
    };
    try{
      // Fill from existing local stores first; never replace membership flags.
      for(const id of ids)merge(id);
      const cached=ids.filter(needs);
      for(let i=0;i<cached.length;i+=200){
        if(stop||!active||!enabled())break;
        const group=cached.slice(i,i+200);
        try{await readCachedMetadata(group);for(const id of group)merge(id);}catch{}
        update(`Reading cached metadata · ${Math.min(i+200,cached.length)}/${cached.length}`);
        await sleep(0);
      }
      const missing=ids.filter(needs);remaining=missing.length;
      for(let i=0;i<missing.length;i+=40){
        if(stop||!active||!enabled()||document.visibilityState==='hidden')break;
        const group=missing.slice(i,i+40),requested=new Set(group);
        const r=await query(group);
        if(!r?.ok)throw Error(r?.error||'Public search failed');
        for(const bot of r.bots||[]){const id=String(bot?.id||'').toLowerCase();if(requested.has(id))merge(id,{...bot,tagsObservedAt:Date.now()});}
        checked+=group.length;
        update(`Missing metadata · ${checked}/${missing.length} searched`);
        if(i+40<missing.length)await sleep(300);
      }
    }catch(e){error=String(e?.message||e);}
    finally{
      try{
        if(changed){const next={...snapshot,meta,localRecoveredIds:scopedCoverage()?(()=>{const current=new Set(snapshot.ids);return ids.filter(id=>!current.has(id));})():snapshot.localRecoveredIds,metadataUpdatedAt:Date.now()};await saveCoverage(next);coverage=next;}
        const noTags=ids.filter(id=>!canonical(id,localMetadata(id,meta[id])).tags.length).length;
        update(`Metadata ${error?'stopped: '+error:stop||checked<remaining?'paused':'refreshed'} · ${checked}/${remaining} public IDs searched · ${noTags} saved IDs still have no known tags. Membership unchanged.`);
      }catch(e){update('Metadata save failed: '+String(e?.message||e)+'. Previous saved coverage retained.');}
      busy=false;stop=false;render();
    }
  }
  // Search misses are not proof of deletion. Recheck only unresolved account IDs,
  // using a freshly observed native account snapshot and small, read-only batches.
  // Preserve the old history and never infer an unfavorite from Typesense alone.
  async function recheckUnresolved(){
    if(busy||!coverage||!enabled()||!active)return;
    if(scopedCoverage()){update('Use Refresh missing metadata. Native collection membership is not verified.');return;}
    const oldIds=uniq(coverage.ids);
    const unresolved=oldIds.filter(id=>coverage.meta?.[id]?.recovered===true&&coverage.meta?.[id]?.found===false);
    if(!unresolved.length){update('No unresolved recovered bot IDs to recheck.');return;}
    if(!confirm(`Recheck ${unresolved.length} account Favorites missing from the search results? This uses SpicyChat's last observed account settings response. Reload Favorites first if you changed favorites on another device. No favorites will change.`))return;
    busy=true;stop=false;showStopControl();
    let checked=0,found=0,notIndexed=0;
    try{
      update('Checking SpicyChat’s last observed account Favorites membership…');
      const current=await account();
      const currentSet=new Set(current),oldSet=new Set(oldIds);
      const newIds=current.filter(id=>!oldSet.has(id));
      const gone=unresolved.filter(id=>!currentSet.has(id));
      const remaining=unresolved.filter(id=>currentSet.has(id));
      // Only reconcile removals when there are no new IDs needing native-listing
      // verification. Never wipe an existing scan's recovery classification.
      if(!newIds.length&&current.length!==oldIds.length){
        coverage.ids=current;
        coverage.accountCount=current.length;
        coverage.listingIds=(coverage.listingIds||[]).filter(id=>currentSet.has(id));
        coverage.listingCount=coverage.listingIds.length;
        coverage.membershipCheckedAt=Date.now();
      }
      for(let start=0;start<remaining.length;start+=40){
        if(stop||!active||!enabled()||document.visibilityState==='hidden')break;
        const group=remaining.slice(start,start+40);
        const res=await query(group);
        if(!res?.ok)throw Error('Search failed: '+(res?.error||'unknown'));
        const returned=new Set();
        for(const bot of res.bots||[]){
          const id=String(bot?.id||'').toLowerCase();
          if(!group.includes(id))continue;
          returned.add(id);
          const prior=coverage.meta[id]||{};
          coverage.meta[id]={...prior,...canonical(id,mergeMetadata(id,prior,{...bot,tagsObservedAt:Date.now()})),found:true,recovered:true,checkedAt:Date.now()};
          found++;
        }
        for(const id of group){
          if(returned.has(id))continue;
          const prior=coverage.meta[id]||{};
          coverage.meta[id]={...prior,found:false,recovered:true,checkedAt:Date.now()};
          notIndexed++;
        }
        checked+=group.length;
        update(`Rechecked ${checked}/${remaining.length} unresolved IDs · ${found} now found · ${notIndexed} still not returned.`);
        if(start+40<remaining.length)await sleep(400);
      }
      coverage.metadataUpdatedAt=Date.now();
      if(!stop){
        await saveCoverage(coverage);
        update(`${found} now found · ${notIndexed} still not returned by search · ${gone.length} no longer in the observed account list${newIds.length?' · '+newIds.length+' newly favorited bots require a full scan':''}. Favorite History retained.`);
      }else update('Unresolved recheck stopped; partial changes retained in this tab, no account writes made.');
    }catch(error){update('Unresolved recheck stopped: '+String(error?.message||error)+'. No account favorites changed.');}
    finally{busy=false;stop=false;render();}
  }
  // A recovered Typesense result can contain only its name, creator and tags.
  // Repeating the same Typesense search will not invent a missing public title.
  // Explicitly enrich a small on-screen batch via the existing public profile
  // reader; keep auth, request throttling and error handling in that shared helper.
  async function loadVisibleTitles(automatic=false,retryFailed=false){
    if (!DS.canStartForegroundWork()) return;
    if(busy||!coverage||!enabled()||!active)return;
    if(automatic && (scopedCoverage()||!autoTitles||document.visibilityState==='hidden'||autoTitleRequests>=TITLE_AUTO_LIMIT||viewMode!=='separate'))return;
    const reader=DS.fetchPublicCharacterFieldsDetailed;
    if(typeof reader!=='function'){
      update('The shared public bot details reader is unavailable on this tab. No metadata was changed.');return;
    }
    const visible=matches().slice((page-1)*48,page*48);
    const target=visible.filter(m=>coverage.ids.includes(m.id) && (m.found||m.name!==m.id) && (!m.title||(!automatic&&!m.tags.length)) && (retryFailed?failedTitles.has(m.id):!attemptedTitles.has(m.id)))
      .slice(0,automatic?Math.min(TITLE_BATCH,TITLE_AUTO_LIMIT-autoTitleRequests):TITLE_BATCH);
    if(!target.length){if(!automatic)update(retryFailed?'No previously failed public details on this page.':'No untried missing public titles/tags on this page. Use Retry failed public details if needed.');return;}
    // Do not destroy and recreate 48 picture cards before making network reads.
    busy=true;stop=false;showStopControl();
    let checked=0,filled=0,unavailable=0,failed=0,consecutiveFailures=0;
    try{
      for(const item of target){
        if(stop||!active||!enabled()||document.visibilityState==='hidden')break;
        update(`Reading public details ${checked+1}/${target.length}: ${item.name}…`);
        attemptedTitles.add(item.id);
        if(automatic)autoTitleRequests++;
        let result=null;
        try{result=await reader(item.id);}catch(error){result={ok:false,status:String(error?.message||error)};}
        checked++;
        if(result?.ok && result.fields && typeof result.fields==='object'){
          failedTitles.delete(item.id);consecutiveFailures=0;
          const prior=coverage.meta[item.id]||{id:item.id};
          const fields=result.fields;
          // Never use the name itself as a second subtitle. Do not overwrite
          // existing private/QoL-specific metadata with empty API fields.
          const raw=text(fields.title||fields.description||'');
          const title=raw && raw.toLowerCase()!==text(prior.name||item.name).toLowerCase()?raw:'';
          const description=text(fields.description||'');
          const tags=normalizeTags(fields.tags);
          if(title||description||tags.length){
            coverage.meta[item.id]={...prior,id:item.id,...(title?{title}:{}),...(description?{description}:{}),...(tags.length?{tags,tagsObservedAt:Date.now()}: {})};
            filled++;
          }else unavailable++;
        }else{
          failedTitles.add(item.id);failed++;consecutiveFailures++;
          if(result?.status==='rate-limited'||result?.httpStatus===429){
            update('Public profile lookups were rate-limited. Stopped without discarding saved metadata.');
            break;
          }
          if(result?.status==='auth-unavailable'||result?.status==='api-bridge-not-ready'||[401,403].includes(Number(result?.httpStatus||0))){
            update('Public profile authentication is unavailable. Stopped without discarding saved metadata.');
            break;
          }
          if(consecutiveFailures>=2 && ![404,410].includes(Number(result?.httpStatus||0))){
            update('Public profile lookups failed twice consecutively. Stopped to avoid repeated rejected requests.');
            break;
          }
        }
        if(checked<target.length)await sleep(450);
      }
      if(filled){
        // Updating public card text is NOT a fresh account-membership scan.
        coverage.metadataUpdatedAt=Date.now();
        await saveCoverage(coverage);
      }
      update(`Public details: ${filled} enriched, ${unavailable} not provided, ${failed} unavailable/failed (${checked}/${target.length} checked). ${stop?'Stopped.':'Use Load next 12 missing titles/tags for more.'}`);
    }catch(error){
      update(`Metadata enrichment stopped: ${error?.message||error}. Existing recovered data was kept; ${filled} refreshed in this tab.`);
    }finally{busy=false;stop=false;render();}
  }

  async function saveLater(ids,folder=null){
    if(!DS.copyFavoritesToLater)throw Error('Later migration module is not ready.');
    return DS.copyFavoritesToLater(uniq(ids).map(id=>canonical(id,localMetadata(id))),{folder});
  }
  async function copyBackupSnapshot(raw=null){
    if(busy)return;busy=true;
    try{
      const saved=raw||await get(BACKUP);
      const choices=[saved?.latest,saved?.largestNativeCollectionObservation,saved?.nativeCollectionObservation,saved?.nativeCollectionPartialObservation,saved?.collectionEraObservation,...(Array.isArray(saved?.previousNativeCollections)?saved.previousNativeCollections:[]),...(Array.isArray(saved?.previous)?saved.previous:[])].filter(s=>s&&Number.isSafeInteger(s.count)&&s.count>0&&s.count<=150000);
      const valid=[];for(const s of choices){try{const ids=unpackIds(s);if(ids.length===s.count)valid.push({s,ids});}catch{}}
      if(!valid.length){update('No valid saved ID snapshot found. No data changed.');return;}
      const pick=valid.length===1?'1':prompt('Choose a saved snapshot (not a live account membership check):\n'+valid.map(({s},i)=>`${i+1}. ${s.count.toLocaleString()} IDs · ${new Date(s.observedAt||0).toLocaleString()} · ${s.scope||s.source||'saved backup'}`).join('\n'),'1');
      if(pick===null)return;const chosen=valid[Number(pick)-1];if(!chosen)throw Error('Invalid snapshot selection.');
      if(!confirm(`Copy ${chosen.ids.length.toLocaleString()} IDs from this saved snapshot to Later? Confirm that this backup belongs to the account you intend to organize. No native collection or Favorites will change.`))return;
      let folder=null;if(confirm('Also assign these copies to a new or existing private QoL folder?')){folder=DS.promptLaterMigrationFolder?.();if(!folder)return;}
      busy=true;update('Saving snapshot to existing Later storage…');
      update(DS.describeLaterMigration(await saveLater(chosen.ids,folder)));
    }catch(e){update('Snapshot copy stopped: '+String(e?.message||e));}finally{busy=false;if(active)render();}
  }
  function importBackupSnapshot(){
    const input=make('input');input.type='file';input.accept='.json,application/json';
    input.addEventListener('change',async()=>{try{const file=input.files?.[0];if(!file||file.size>20*1024*1024)throw Error('Choose a Favorites ID JSON backup under 20 MiB.');
      const data=JSON.parse(await file.text());if(data?.format!=='spicychat-qol-favorite-ids'||data?.version!==1)throw Error('Unsupported Favorites ID backup format.');await copyBackupSnapshot(data);
    }catch(e){update('Import stopped: '+e.message);}},{once:true});input.click();
  }
  function observedUncollected(c){
    const collected=new Set((c?.nativeCollections||[]).flatMap(row=>uniq(row.ids)));
    return uniq([...(c?.verifiedListingIds||[]),...(c?.nativeListIds||[])]).filter(id=>!collected.has(id));
  }
  function buildSplitTargets(ids,base,size,collections){
    if(!Number.isSafeInteger(size)||size<1)throw Error('Enter a positive whole-number planning size.');
    base=String(base||'').trim();if(!base||base.length>80||/[\x00-\x1f\x7f]/.test(base))throw Error('Enter a collection name prefix of 1–80 characters.');
    const clean=uniq(ids);if(!clean.length)throw Error('No observed Favorites to split.');
    const total=Math.ceil(clean.length/size);if(total>200)throw Error('QoL preview safety limit: at most 200 new collections per plan. Use a larger size or smaller selection. This is not a native collection-count limit.');
    const used=new Set((collections||[]).map(c=>String(c.name||'').trim().toLowerCase()));
    const targets=[];let number=1;
    for(let i=0;i<clean.length;i+=size){
      let name;do{name=`${base} ${String(number++).padStart(2,'0')}`;}while(used.has(name.toLowerCase()));
      used.add(name.toLowerCase());targets.push({name,ids:clean.slice(i,i+size)});
    }
    return targets;
  }
  async function suggestTagCollections(){
    if(busy||!coverage||coverage.partial||coverage.membershipScope!=='native-collection-read')return;
    const snapshot=coverage,ids=observedUncollected(snapshot);
    if(!ids.length){update('No observed uncollected Favorites.');return;}
    busy=true;stop=false;render();
    const groups=new Map();let unknown=0;
    try{
      for(let offset=0;offset<ids.length;offset+=200){
        if(stop||!enabled()||!active||coverage!==snapshot){update('Collection suggestion preview cancelled.');return;}
        const batch=ids.slice(offset,offset+200);
        let records={};
        const unresolved=batch.filter(id=>!normalizeTags(localMetadata(id).tags).length);
        if(unresolved.length&&typeof DS.largeStorageGetRecords==='function'){
          try{records=await DS.largeStorageGetRecords(DS.BOT_ARCHIVE_KEY||'botArchive',unresolved)||{};}catch{/* No network fallback. */}
        }
        for(const id of batch){
          const tags=normalizeTags(localMetadata(id).tags);
          const observed=tags.length?tags:normalizeTags(archiveFields(records[id])?.tags);
          if(!observed.length){unknown++;continue;}
          for(const label of observed){const key=label.toLowerCase();if(!groups.has(key))groups.set(key,{name:label,ids:[]});groups.get(key).ids.push(id);}
        }
        update(`Collection suggestions: ${Math.min(offset+200,ids.length).toLocaleString()}/${ids.length.toLocaleString()} checked locally`);
        await sleep(0);
      }
      if(stop||!active||!enabled()||coverage!==snapshot)return;
      const rows=[...groups.values()].sort((a,b)=>b.ids.length-a.ids.length||a.name.localeCompare(b.name)).slice(0,40);
      if(!rows.length){update('No known tags. Refresh missing metadata first.');return;}
      const answer=prompt('Choose a suggested collection by native/archived tag. Counts may overlap; tags are not proof of current metadata. '+unknown.toLocaleString()+' IDs have unknown tags.\n'+rows.map((r,i)=>`${i+1}. ${r.name} (${r.ids.length.toLocaleString()})`).join('\n'),'1');
      if(answer===null)return;
      const row=rows[Number(answer)-1];if(!row)throw Error('Invalid suggestion.');
      busy=false;
      // Reuse the native queue: exact account and current membership checks,
      // explicit destination choice, split capacity, and confirmation.
      await prepareNativeCollectionJob(row.ids,row.name);
    }catch(e){update(e.message);}finally{busy=false;stop=false;render();}
  }
  function validCollectionRule(rule){return rule?.version===1&&/^[a-f0-9]{64}$/.test(rule.accountKey||'')&&UUID.test(rule.collectionId||'')&&typeof rule.name==='string'&&rule.name.trim()&&typeof rule.tag==='string'&&rule.tag.trim()&&rule.tag.length<=120&&Array.isArray(rule.seen)&&rule.seen.length<=150000&&Array.isArray(rule.pending)&&rule.pending.length<=150000;}
  // Serialize rule changes with the existing native queue lock. No new
  // observers or server reads, and the preview never sends native writes.
  async function configureCollectionRule(){
    if(busy||coverage?.membershipScope!=='native-collection-read'||coverage.partial)return;
    const snapshot=coverage;busy=true;
    try{
      const prior=await get(COLLECTION_RULE),choices=snapshot.nativeCollections||[];
      if(!choices.length)throw Error('Create a native collection first.');
      const pick=prompt('Optional rule: suggest assignments for newly observed Favorites when a later manual scan finds them. Native writes always require review.\n0. Disable rule\n'+choices.map((c,i)=>`${i+1}. ${c.name}`).join('\n'),'0');
      if(pick===null)return;
      let next=null;
      if(pick.trim()!=='0'){
        const c=choices[Number(pick)-1];if(!c)throw Error('Invalid collection.');
        const raw=prompt('Match an exact saved tag (case insensitive), or * for every newly observed ID:','*');if(raw===null)return;
        const tag=raw.trim().toLowerCase();if(!tag||tag.length>120)throw Error('Enter a tag or *.');
        if(!confirm('Save this local suggestion rule? It prepares review candidates during explicit scans only; it never creates Favorites or runs writes unattended.'))return;
        next={version:1,accountKey:snapshot.accountKey,collectionId:c.id,name:c.name,tag,seen:uniq(snapshot.apiIds),pending:[],updatedAt:Date.now()};
        if(!validCollectionRule(next))throw Error('Invalid rule or observation limit reached.');
      }
      await withNativeQueueLock(async()=>{if(!enabled()||coverage!==snapshot||JSON.stringify(await get(COLLECTION_RULE))!==JSON.stringify(prior))throw Error('Collection rule or scan changed. Reopen and retry.');if(next)await save(COLLECTION_RULE,next);else await putChecked(COLLECTION_RULE,null,v=>v===null);});
      collectionRule=next;update(next?'Collection suggestion rule enabled. Next explicit scan checks for newly observed IDs.':'Automatic suggestions disabled. Existing queue unchanged.');
    }catch(e){update(e.message);}finally{busy=false;render();}
  }
  async function refreshCollectionRule(snapshot){
    await withNativeQueueLock(async()=>{
      const rule=await get(COLLECTION_RULE);if(!validCollectionRule(rule)||rule.accountKey!==snapshot.accountKey||snapshot.membershipScope!=='native-collection-read'||snapshot.partial)return;
      const dest=(snapshot.nativeCollections||[]).find(c=>c.id===rule.collectionId&&c.name===rule.name);if(!dest)return;
      const seen=new Set(uniq(rule.seen)),current=new Set(uniq(snapshot.apiIds)),members=new Set(uniq(dest.ids)),pending=new Set(uniq(rule.pending));
      for(const id of current){if(!seen.has(id))pending.add(id);seen.add(id);}
      for(const id of pending)if(members.has(id))pending.delete(id);
      // An ID absent from a bounded native list is not proof of an unfavorite.
      if(seen.size>150000||pending.size>150000)throw Error('Suggestion history safety bound reached; review or recreate rule.');
      const next={...rule,seen:[...seen],pending:[...pending],updatedAt:Date.now()};
      if(JSON.stringify(await get(COLLECTION_RULE))!==JSON.stringify(rule))return;
      await save(COLLECTION_RULE,next);collectionRule=next;
    });
  }
  function collectionRuleCandidates(rule,snapshot,dest){
    const current=new Set(uniq(snapshot.apiIds)),members=new Set(uniq(dest.ids));
    const result={ids:[],unknownTags:0,nonmatching:0,notCurrentlyObserved:0,alreadyAssigned:0};
    for(const id of uniq(rule.pending)){
      if(members.has(id)){result.alreadyAssigned++;continue;}
      if(!current.has(id)){result.notCurrentlyObserved++;continue;}
      const tags=rule.tag==='*'?[]:normalizeTags(localMetadata(id,snapshot.meta?.[id]).tags);
      if(rule.tag==='*'||tags.some(t=>t.toLowerCase()===rule.tag))result.ids.push(id);
      else if(!tags.length)result.unknownTags++;else result.nonmatching++;
    }
    return result;
  }
  async function reviewCollectionRule(){
    if(busy||!validCollectionRule(collectionRule)||coverage?.partial||coverage?.membershipScope!=='native-collection-read'||coverage.accountKey!==collectionRule.accountKey)return;
    const rule=collectionRule,snapshot=coverage,dest=(snapshot.nativeCollections||[]).find(c=>c.id===rule.collectionId&&c.name===rule.name);
    if(!dest){update('Rule destination no longer verified. Review native collections.');return;}
    busy=true;
    try{
      const result=collectionRuleCandidates(rule,snapshot,dest),ids=result.ids;
      const summary=`${ids.length} matching · ${result.unknownTags} unknown tags · ${result.nonmatching} other tags · ${result.notCurrentlyObserved} not observed in current scan · ${result.alreadyAssigned} already assigned.`;
      if(!ids.length){update('No matching candidates. '+summary+' Retained observations are not treated as unfavorited.');return;}
      if(!confirm(`Prepare ${ids.length} matching observed IDs for ${dest.name}?\n${summary}\nThese IDs may be older Favorites newly visible to QoL. Every native write pass still requires verification and confirmation.`))return;
      const job={version:1,createdAt:Date.now(),updatedAt:Date.now(),accountKey:rule.accountKey,collectionId:dest.id,name:dest.name,ids,confirmed:[],notCurrent:[]};
      await withNativeQueueLock(async()=>{if(!enabled()||coverage!==snapshot||JSON.stringify(await get(COLLECTION_RULE))!==JSON.stringify(rule))throw Error('Collection rule or scan changed. Reopen and retry.');if(await get(NATIVE_QUEUE))throw Error('Finish or dismiss the existing queue first.');await save(NATIVE_QUEUE,job);});
      nativeJob=job;update('Rule candidates saved to native queue. Review and run explicitly. '+summary);
    }catch(e){update(e.message);}finally{busy=false;render();}
  }
  function nativePending(job){const done=new Set([...(job.confirmed||[]),...(job.notCurrent||[])]);return uniq(job.ids).filter(id=>!done.has(id));}
  function nextSplitTarget(job){
    if(nativePending(job).length||!job.split?.remaining?.length)return null;
    const [next,...remaining]=job.split.remaining;
    return {...job,name:next.name,ids:next.ids,collectionId:'',confirmed:[],notCurrent:[],updatedAt:Date.now(),split:{...job.split,remaining,completed:[...job.split.completed,{name:job.name,collectionId:job.collectionId,ids:job.ids,confirmed:job.confirmed,notCurrent:job.notCurrent}]}};
  }
  async function withNativeQueueLock(fn){
    if(!navigator.locks?.request)throw Error('Native bulk migration requires browser Web Locks. Use the native collection picker on this browser.');
    return navigator.locks.request('dsq-favorites-native-collection-queue',{ifAvailable:true},async lock=>{if(!lock)throw Error('Another tab is processing the native collection queue.');return fn();});
  }
  async function prepareSplitJob(sourceIds=null,preferredName='Favorites'){
    if(busy||coverage?.partial||coverage?.membershipScope!=='native-collection-read'){update('Scan native Favorites & collections first.');return;}
    try{
      const source=sourceIds===null?observedUncollected(coverage):uniq(sourceIds);
      if(!source.length)throw Error('No observed Favorites to split.');
      let keep=0;
      if(sourceIds===null){const raw=prompt('Leave the first N observed uncollected Favorites in the main list. 0 sorts all observed IDs. The order is listing/API order, not verified favorite dates.','1800');if(raw===null)return;if(!/^\d+$/.test(raw.trim())||!Number.isSafeInteger(Number(raw))||Number(raw)<0)throw Error('Enter a nonnegative whole number.');keep=Number(raw);}
      const raw=prompt('Bots per new collection. Staff confirmed collections can display more than 2,000. This is your planning size, not a native maximum.','1800');if(raw===null)return;
      if(!/^\d+$/.test(raw.trim()))throw Error('Enter a whole number.');const size=Number(raw);
      const prefix=prompt('Name prefix for the numbered collections:',preferredName||'Favorites');if(prefix===null)return;
      const targets=buildSplitTargets(source.slice(keep),prefix,size,coverage.nativeCollections);
      const count=targets.reduce((n,t)=>n+t.ids.length,0);
      const preview=targets.slice(0,12).map(t=>`${t.name}: ${t.ids.length.toLocaleString()}`).join('\n')+(targets.length>12?`\n… ${targets.length-12} more collections`: '');
      if(!confirm(`Prepare ${count.toLocaleString()} IDs in ${targets.length} new collections?\n${preview}\n\n${keep?`Leave up to ${Math.min(keep,source.length)} observed IDs unassigned by this plan. `:''}Only currently verified native Favorites will be assigned. Existing collections are not deleted. Each run is confirmed separately. This does not guarantee coverage of hidden or unreturned IDs.`))return;
      if(!/^[a-f0-9]{64}$/.test(coverage.accountKey||''))throw Error('Native account scope not verified. Rescan first.');
      const [first,...remaining]=targets;
      const job={version:1,createdAt:Date.now(),accountKey:coverage.accountKey,collectionId:'',name:first.name,ids:first.ids,confirmed:[],notCurrent:[],updatedAt:Date.now(),split:{size,total:targets.length,remaining,completed:[]}};
      await withNativeQueueLock(async()=>{if(await get(NATIVE_QUEUE))throw Error('Finish or dismiss the existing native collection queue first.');await save(NATIVE_QUEUE,job);});
      nativeJob=job;update(`Saved split plan: ${targets.length} collections, ${count.toLocaleString()} observed IDs. Run the queue when ready.`);render();
    }catch(e){update(e.message);}
  }
  async function prepareNativeCollectionJob(sourceIds=null,preferredName=''){
    if(busy||coverage?.partial||coverage?.membershipScope!=='native-collection-read'){update('Scan native Favorites & collections first.');return;}
    try{
      if(await get(NATIVE_QUEUE))throw Error('Finish or dismiss the existing native collection queue first.');
      const current=new Set(coverage.ids||[]),matching=new Set(matches().map(m=>m.id));
      const requested=uniq(sourceIds||[...selected]);const ids=requested;
      if(!ids.length||(!sourceIds&&ids.some(id=>!matching.has(id))))throw Error('Select observed Favorites or a QoL folder.');
      if((sourceIds||ids.some(id=>!current.has(id)))&&!confirm(`All ${ids.length} selected IDs will be checked against native Favorites before assignment. ${ids.filter(id=>!current.has(id)).length} were outside the saved scan. Bots not verified as Favorites will be skipped, not automatically favorited. Continue?`))return;
      const collections=coverage.nativeCollections||[];
      const choice=prompt('Choose a native collection:\n'+collections.map((c,i)=>`${i+1}. ${c.name} (${c.itemCount})`).join('\n')+'\n0. Create a new collection\nS. Split into numbered collections','0');if(choice===null)return;
      if(choice.trim().toLowerCase()==='s'){await prepareSplitJob(ids,preferredName||'Favorites');return;}
      const target=choice.trim()==='0'?null:collections[Number(choice)-1];if(choice.trim()!=='0'&&!target)throw Error('Invalid collection selection.');
      const name=target?.name||prompt('Name for the new native collection:',preferredName);if(name===null)return;
      const cleanName=String(name||'').trim();if(!cleanName||cleanName.length>100||/[\x00-\x1f\x7f]/.test(cleanName))throw Error('Invalid collection name.');
      if(!confirm(`Prepare ${ids.length.toLocaleString()} native collection assignments to “${cleanName}”? No native changes are made until you run the queue.`))return;
      const job={version:1,createdAt:Date.now(),accountKey:coverage.accountKey,collectionId:target?.id||'',name:cleanName,ids,confirmed:[],notCurrent:[],updatedAt:Date.now()};
      if(!/^[a-f0-9]{64}$/.test(job.accountKey||''))throw Error('Native account scope not verified. Rescan first.');
      await withNativeQueueLock(async()=>{if(await get(NATIVE_QUEUE))throw Error('Finish or dismiss the existing native collection queue first.');await save(NATIVE_QUEUE,job);});nativeJob=job;update('Native collection queue saved. Run it when ready.');render();
    }catch(e){update(e.message);}
  }
  async function mergeNativeToQolFolder(){
    if(busy||coverage?.partial||coverage?.membershipScope!=='native-collection-read')return;
    try{
      const rows=coverage.nativeCollections||[];if(!rows.length)throw Error('No native collections in the saved scan.');
      const answer=prompt('Copy a native collection into an existing or new QoL folder:\n'+rows.map((c,i)=>`${i+1}. ${c.name} (${c.itemCount})`).join('\n'),'1');
      if(answer===null)return;const row=rows[Number(answer)-1];if(!row)throw Error('Invalid collection selection.');
      const ids=uniq(row.ids);if(!ids.length)throw Error('This collection has no observed bots.');
      const name=DS.promptLaterMigrationFolder?.(row.name);if(!name)return;
      if(!confirm(`Copy ${ids.length} bots from “${row.name}” to Later and QoL folder “${name}”? Both original collections are retained.`))return;
      busy=true;update(DS.describeLaterMigration(await saveLater(ids,name)));
    }catch(e){update(e.message);}finally{busy=false;render();}
  }
  async function mergeQolToNativeFolder(){
    if(busy||coverage?.partial||coverage?.membershipScope!=='native-collection-read')return;
    try{
      const org=await get(DS.BOT_ORGANIZER_KEY||'botOrganization');
      const folderNames=[...new Set([...(org?.collections||[]),...Object.values(org?.meta||{}).flatMap(m=>Array.isArray(m?.collections)?m.collections:[]),...String(DS.state?.settings?.botCollections||'').split(/[\n,]+/).map(n=>n.trim()).filter(Boolean)])];
      const rows=folderNames.filter(name=>org?.folderScopes?.[name]!=='chatbots').map(name=>({name,ids:uniq(Object.entries(org?.meta||{}).filter(([,m])=>Array.isArray(m?.collections)&&m.collections.includes(name)).map(([id])=>id))}));
      if(!rows.length)throw Error('No QoL Favorites/Later folders found.');
      const answer=prompt('Choose a QoL folder to merge into a native collection:\n'+rows.map((r,i)=>`${i+1}. ${r.name} (${r.ids.length})`).join('\n'),'1');
      if(answer===null)return;const row=rows[Number(answer)-1];if(!row)throw Error('Invalid folder selection.');
      await prepareNativeCollectionJob(row.ids,row.name);
    }catch(e){update(e.message);}
  }
  function validNativeCollectionQueue(job){
    if(job?.version!==1||!/^([a-f0-9]{64})$/.test(job.accountKey||'')||!Number.isSafeInteger(job.createdAt)||!Number.isSafeInteger(job.updatedAt)||typeof job.name!=='string'||!job.name.trim()||job.name.length>100||/[\x00-\x1f\x7f]/.test(job.name)||job.collectionId&&!UUID.test(job.collectionId))return false;
    if(![job.ids,job.confirmed,job.notCurrent].every(a=>Array.isArray(a)&&a.length<=150000&&uniq(a).length===a.length))return false;
    const ids=new Set(job.ids),done=new Set(job.confirmed);
    if(!job.ids.length||!job.confirmed.every(id=>ids.has(id))||!job.notCurrent.every(id=>ids.has(id)&&!done.has(id)))return false;
    const pass=job.pendingPass;
    if(pass!=null&&(!UUID.test(pass.id||'')||pass.version!==1||pass.accountKey!==job.accountKey||pass.collectionId!==job.collectionId||pass.name!==job.name||!Array.isArray(pass.ids)||!pass.ids.length||pass.ids.length>500||uniq(pass.ids).length!==pass.ids.length||pass.ids.some(id=>!ids.has(id)||done.has(id)||job.notCurrent.includes(id))))return false;
    if(job.split){const sp=job.split;if(!Number.isSafeInteger(sp.size)||sp.size<1||!Array.isArray(sp.remaining)||!Array.isArray(sp.completed)||sp.remaining.length+sp.completed.length+1!==sp.total)return false;const seen=new Set(ids);for(const entry of [...sp.remaining,...sp.completed]){if(typeof entry?.name!=='string'||!entry.name.trim()||entry.name.length>100||!Array.isArray(entry.ids)||!entry.ids.length||uniq(entry.ids).length!==entry.ids.length||entry.ids.some(id=>seen.has(id)))return false;entry.ids.forEach(id=>seen.add(id));if(seen.size>150000)return false;}for(const entry of sp.completed){if(![entry.confirmed,entry.notCurrent].every(a=>Array.isArray(a)&&uniq(a).length===a.length)||entry.collectionId&&!UUID.test(entry.collectionId))return false;const assigned=new Set(entry.ids),finished=[...entry.confirmed,...entry.notCurrent];if(new Set(finished).size!==entry.ids.length||finished.length!==entry.ids.length||finished.some(id=>!assigned.has(id)))return false;}}
    return true;
  }
  async function runNativeCollectionJob(){
    if(busy||!enabled()||document.hidden)return;
    try{await withNativeQueueLock(async()=>{
      let job=await get(NATIVE_QUEUE);if(!validNativeCollectionQueue(job))throw Error('No valid native collection queue. Existing queue retained.');
      if(DS.sharedRuntimeCapability?.('nativeCollectionWrite')!==true)throw Error('Native collection assignments are unavailable on this runtime.');
      if(nativeJob&&(nativeJob.createdAt!==job.createdAt||nativeJob.name!==job.name||nativeJob.updatedAt!==job.updatedAt))throw Error('Queue changed in another tab. Reload before running.');
      const next=nextSplitTarget(job);
      if(next){await save(NATIVE_QUEUE,next);job=next;nativeJob=next;}
      const pending=nativePending(job);
      if(!pending.length){update('Queue is finished. Review skipped IDs or dismiss it.');return;}
      // Persist exact intended pass before the native side can submit. A
      // disconnected reply leaves this pass intact; Resume reads native
      // membership again before attempting any missing assignments.
      const pass=job.pendingPass||{version:1,id:crypto.randomUUID(),accountKey:job.accountKey,collectionId:job.collectionId,name:job.name,ids:pending.slice(0,500)};
      if(!job.pendingPass){job={...job,pendingPass:pass,updatedAt:Date.now()};await save(NATIVE_QUEUE,job);nativeJob=job;}
      const group=pass.ids,requested=new Set(group);
      nativeWriteRunning=true;busy=true;stop=false;render();update(`Native collection queue: ${job.name} · ${job.confirmed.length}/${job.ids.length} confirmed. Checking next ${group.length}…`);
      try{
        const result=await auth('collection-write','',{transactionVersion:1,transactionId:pass.id,accountKey:job.accountKey,collectionId:job.collectionId,name:job.name,ids:group,...(job.split?{maxItems:job.split.size}:{})});
        const latest=await get(NATIVE_QUEUE);if(latest?.createdAt!==job.createdAt||latest.name!==job.name||latest.updatedAt!==job.updatedAt)throw Error('Saved queue changed; resume to reconcile native membership.');
        if(result?.transactionVersion!==1||result.transactionId!==pass.id||result.accountKey!==job.accountKey||!Array.isArray(result.verified)||!Array.isArray(result.notCurrent))throw Error((result?.status||'Native result unconfirmed')+'; saved pass retained for verification on Resume.');
        const verified=uniq(result.verified),notCurrent=uniq(result.notCurrent),vset=new Set(verified);
        if(verified.length!==result.verified.length||notCurrent.length!==result.notCurrent.length||[...verified,...notCurrent].some(id=>!requested.has(id))||notCurrent.some(id=>vset.has(id))||verified.length&&!result.collectionId)throw Error('Unexpected native queue result; resume to reconcile.');
        if(result.ok===true&&verified.length+notCurrent.length!==group.length)throw Error('Incomplete native success acknowledgement; resume to reconcile.');
        if(result?.collectionId){if(!UUID.test(result.collectionId)||latest.collectionId&&latest.collectionId!==result.collectionId)throw Error('Target changed.');latest.collectionId=result.collectionId;}
        latest.confirmed=uniq([...latest.confirmed,...verified]);const done=new Set(latest.confirmed);latest.notCurrent=uniq([...latest.notCurrent,...notCurrent]).filter(id=>!done.has(id));latest.updatedAt=Date.now();latest.lastStatus=String(result?.status||'unknown').slice(0,160);
        delete latest.pendingPass;
        await save(NATIVE_QUEUE,latest);nativeJob=latest;
        const more=latest.split?.remaining?.length||0;
        update(`${latest.name}: ${latest.confirmed.length}/${latest.ids.length} confirmed; ${latest.notCurrent.length} not verified Favorites. ${result?.ok?'Pass finished.':'Paused: '+(result?.status||'unknown')+'.'} ${more?`${more} more planned collections. `:''}Run the next pass explicitly; already assigned IDs are rechecked.`);
      }finally{busy=false;nativeWriteRunning=false;stop=false;render();}
    });}catch(e){update('Native queue stopped: '+e.message);}
  }
  function stopNativeCollectionJob(){
    stop=true;window.dispatchEvent(new CustomEvent('ds-qol-favorites-account-request-v1',{detail:JSON.stringify({requestId:'dsfav-stop-'+Date.now(),action:'stop-collection-write'})}));update('Stopping native migration after the current verification…');
  }
  async function prepare(kind){
    if(busy)return;
    if(scopedCoverage()&&kind!=='later'&&kind!=='folder'){update('Legacy unfavorite queues are paused on native collections.');return;}
    let folder=null;if(kind==='folder'){try{folder=DS.promptLaterMigrationFolder?.();if(!folder)return;kind='later';}catch(e){update(e.message);return;}}
    const allowed=new Set(matches().map(bot=>bot.id));
    const allSelected=uniq([...selected]);
    if(allSelected.some(id=>!allowed.has(id))){update('Selection changed with the filters. Review the visible bots again before continuing.');selected.clear();render();return;}
    const current=new Set(coverage?.ids||[]);
    const history=new Set(unifiedIds(coverage));
    const ids=allSelected.filter(id=>kind==='later'?(current.has(id)||history.has(id)):current.has(id));
    if(ids.length!==allSelected.length&&kind!=='later'){update('Selected Favorite History-only bots cannot be unfavorited; select current account favorites instead.');return;}
    if(!ids.length){update('Select relevant favorites first.');return;}
    if(kind==='later'){
      if(!confirm(`Copy ${ids.length} selected bots to Later${folder?' and QoL folder “'+folder+'”':''}? Saved history and observed IDs do not establish current native membership.`))return;
      busy=true;try{update(DS.describeLaterMigration(await saveLater(ids,folder)));}catch(e){update(e.message);}finally{busy=false;render();}return;
    }
    if(await get(QUEUE)){update('An existing Favorites cleanup queue is still saved. Finish or dismiss it first.');return;}
    if(!confirm(`${kind==='move'?'Save to Later, verify, then unfavorite':'Unfavorite'} ${ids.length} selected current Favorites? You must separately confirm before starting the write queue. Favorite History will remain intact.`))return;
    busy=true;try{
      if(kind==='move')await saveLater(ids);
      const job={version:1,mode:'api',ids,confirmed:[],pending:[],skipped:[],requireLater:kind==='move',createdAt:Date.now(),updatedAt:Date.now()};
      await save(QUEUE,job);cleanupQueue=job;update(`Prepared ${ids.length} account-verified removals. Start the cleanup queue to apply changes.`);
    }catch(e){update('No cleanup queued: '+e.message);}finally{busy=false;render();}
  }
  async function confirmFormer(id){
    const key=DS.FAVORITE_BOTS_KEY||'favoriteBots',old=await get(key)||DS.state.favoriteBots||{ids:[],meta:{}};
    const next={ids:[...new Set([...(old.ids||[]),id])],meta:{...(old.meta||{})}};
    next.meta[id]={...(next.meta[id]||{}),id,favoriteMembership:'former',removedAt:Date.now(),removedReason:'account-verified-unfavorite'};
    await save(key,next);DS.state.favoriteBots=next;
  }
  DS.stopFavoriteApiCleanupJob=()=>{stop=true;update('Stopping after current verification…');};
  DS.runFavoriteApiCleanupJob=async job=>{
    if(busy||!enabled()||!job||job.mode!=='api')return;
    if(scopedCoverage()){update('Legacy removal queue paused: native collections are present. Saved queue retained.');return;}
    const queued=await get(QUEUE);if(!queued||queued.createdAt!==job.createdAt)return;
    const pending=uniq(job.ids).filter(id=>!job.confirmed.includes(id)&&!job.skipped.includes(id));
    if(!pending.length){update('No unattempted removals. Retry failures or dismiss the finished queue.');return;}
    if(!confirm(`Unfavorite ${pending.length} selected bots using SpicyChat's observed PATCH /v2/users/settings? Every removal will be verified against a fresh GET /users/settings. Stop is available between requests.`))return;
    busy=true;stop=false;render();
    try{
      for(const id of pending){
        if(stop||!enabled()||scopedCoverage()||document.visibilityState==='hidden')break;
        const latest=await get(QUEUE);if(!latest||latest.createdAt!==job.createdAt)throw Error('Cleanup queue changed.');cleanupQueue=latest;
        if(latest.confirmed.includes(id)||latest.skipped.includes(id))continue;
        const before=await account(true);
        if(!before.includes(id)){
          latest.confirmed=uniq([...latest.confirmed,id]);latest.pending=(latest.pending||[]).filter(x=>x!==id);
          latest.updatedAt=Date.now();await save(QUEUE,latest);await confirmFormer(id);selected.delete(id);continue;
        }
        if(latest.requireLater){const saved=await get(DS.LATER_BOTS_KEY||'laterBots');if(!saved?.ids?.includes(id))throw Error('Bot '+id+' is no longer in verified Later storage.');}
        // Mark pending BEFORE the write; an interrupted readback must never issue a duplicate write blindly.
        latest.pending=uniq([...(latest.pending||[]),id]);latest.updatedAt=Date.now();await save(QUEUE,latest);
        update(`Unfavoriting ${latest.confirmed.length}/${latest.ids.length} · verification in progress`);
        if(scopedCoverage())throw Error('Native collection layout detected; no removal issued.');
        const response=await auth('unfavorite',id);
        if(!response.ok && response.status==='write-auth-not-ready'){
          update('Unfavorite unavailable: browser has not exposed a verified write credential. Queue kept; no PATCH sent.');
          throw Error('authenticated write not ready');
        }
        // Fresh authoritative membership, even after an uncertain write result.
        const after=await account(true);
        if(!after.includes(id)){
          latest.confirmed=uniq([...latest.confirmed,id]);latest.pending=latest.pending.filter(x=>x!==id);
          await confirmFormer(id);selected.delete(id);if(coverage){coverage.ids=coverage.ids.filter(x=>x!==id);coverage.accountCount=coverage.ids.length;await saveCoverage(coverage);}
        }else{
          latest.pending=latest.pending.filter(x=>x!==id);latest.skipped=uniq([...(latest.skipped||[]),id]);
          update(`Removal not verified for ${id}: ${response?.status||'still favorited'}.`);
        }
        latest.updatedAt=Date.now();await save(QUEUE,latest);cleanupQueue=latest;await sleep(500);
      }
      update(stop?'Cleanup stopped. Resume from the saved queue.':'Cleanup pass finished. Check failures before dismissing.');
    }catch(e){update('Cleanup paused safely: '+e.message+' · Pending write is NOT retried automatically.');}
    finally{busy=false;stop=false;cleanupQueue=await get(QUEUE).catch(()=>cleanupQueue);render();}
  };
  function css(){if(document.getElementById(STYLE))return;
    const st=make('style');st.id=STYLE;st.textContent=`
      /* Keep SpicyChat's real tab bar visible, even in QoL's separate view.
         Never hide native results unless the replacement panel is attached and visible. */
      html[data-ds-full-favorites-active="1"]:has(#${PANEL}:not([hidden])) [data-ds-favorites-native-controls="1"],
      html[data-ds-full-favorites-active="1"]:has(#${PANEL}:not([hidden])) [data-ds-favorites-native-results="1"]{display:none!important}
      html[data-ds-full-favorites-active="1"]:has(#${PANEL}:not([hidden])) .ds-later-native-pagination{display:none!important}
      #${PANEL}{padding:12px 0 40px;color:inherit} #${PANEL}[hidden]{display:none!important}
      #${PANEL} *{box-sizing:border-box}#${PANEL} .ds-full-tools{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:10px 0}
      #${PANEL} input,#${PANEL} select,#${PANEL} .ds-full-btn{font:12px system-ui;padding:8px;border:1px solid #575b66;border-radius:7px;background:#22242a;color:inherit}
      #${PANEL} .ds-full-btn{cursor:pointer}#${PANEL} .ds-full-btn:disabled{opacity:.45;cursor:default}
      /* Match the native Favorites grid and card proportions. Keep QoL's own
         selectors so native selection and card scanning don't adopt our cards. */
      #${PANEL} .ds-full-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(160px,100%),1fr));gap:12px;align-items:stretch}
      #${PANEL} .ds-full-card{min-width:0;position:relative;background:var(--gray-3,#171719);border:1px solid var(--gray-6,#343438);border-radius:12px;overflow:hidden;display:flex;flex-direction:column}
      html.light #${PANEL} .ds-full-card{background:var(--gray-3,#f4f4f5);border-color:var(--gray-6,#d4d4d8)}
      #${PANEL} .ds-full-card:hover{background:var(--gray-4,#222226)}
      html.light #${PANEL} .ds-full-card:hover{background:var(--gray-4,#e9e9eb)}
      #${PANEL} .ds-full-picture{position:relative;display:block;aspect-ratio:1/1;width:100%;overflow:hidden;background:var(--gray-4,#292929)}
      #${PANEL} .ds-full-picture>a{display:grid;place-items:center;width:100%;height:100%;font-size:12px}
      #${PANEL} .ds-full-picture img,#${PANEL} .ds-full-picture canvas{display:block;width:100%;height:100%;object-fit:cover}
      #${PANEL} input.ds-full-select{position:absolute;top:8px;left:8px;width:20px;height:20px;margin:0;padding:0;accent-color:#a855f7;cursor:pointer;z-index:2}
      #${PANEL} .ds-full-card:has(.ds-full-select:checked){outline:2px solid #a855f7;outline-offset:-2px}
      #${PANEL} .ds-full-card-main{padding:12px 8px;display:flex;flex-direction:column;height:180px;min-height:180px;gap:6px;min-width:0;overflow-wrap:anywhere}
      #${PANEL} .ds-full-card-header{display:flex;flex-direction:column;justify-content:space-between;height:40px;flex:none;min-width:0}
      #${PANEL} .ds-full-card-name{font-size:14px;line-height:1.3;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block;min-width:0}
      @media(min-width:768px){#${PANEL} .ds-full-card-name{font-size:18px}}
      #${PANEL} .ds-full-card-creator{font-size:12px;color:var(--blue-10,#82baff);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block;line-height:16px}
      #${PANEL} .ds-full-copy{flex:1 1 0;min-height:0;overflow-y:auto;scrollbar-width:thin;overflow-wrap:anywhere}
      #${PANEL} .ds-full-card-subtitle,#${PANEL} .ds-full-card-description{font:inherit;font-size:14px;line-height:1.4;display:block;margin:0;white-space:normal;overflow-wrap:anywhere}
      #${PANEL} .ds-full-card-description{opacity:.87}
      #${PANEL} .ds-full-card-subtitle+.ds-full-card-description{margin-top:3px}
      #${PANEL} .ds-full-tags{display:flex;gap:4px;flex-wrap:wrap;align-content:flex-start;flex:0 0 34px;min-height:0;overflow-y:auto;scrollbar-width:thin}
      #${PANEL} .ds-full-tags span{background:var(--gray-6,#38383d);border-radius:3px;padding:0 4px;font-size:11px;line-height:15px;font-weight:400;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      html.light #${PANEL} .ds-full-tags span{background:var(--gray-6,#e1e1e4)}
      #${PANEL} .ds-full-card-actions{margin-top:auto;display:flex;gap:4px;flex:none;align-items:center;white-space:nowrap;overflow-x:auto;scrollbar-width:thin}
      #${PANEL} .ds-full-opened{opacity:.75}
      #${PANEL} .ds-full-card a{color:inherit;text-decoration:none}#${PANEL} .ds-full-card a:hover{text-decoration:underline}
      #${PANEL} .ds-full-card-actions a,#${PANEL} .ds-full-card-actions button{flex:none;padding:3px 5px;border:1px solid var(--gray-6,#555);border-radius:6px;background:transparent;color:inherit;font-size:11px;line-height:16px;cursor:pointer}
      #${PANEL} .ds-full-copy:focus-visible,#${PANEL} .ds-full-tags:focus-visible{outline:1px solid currentColor;outline-offset:-1px}
      #${PANEL} .ds-full-pager{display:flex;flex-wrap:wrap;justify-content:center;gap:6px;margin-top:22px}
      #${PANEL} [data-current="1"]{border-color:#438af2;background:#163c73}
      #${PANEL} .ds-full-advanced{border:1px solid #343438;border-radius:8px;padding:8px 11px;margin:0 0 14px;color:inherit;font-size:12px}
      #${PANEL} .ds-full-advanced summary{cursor:pointer;opacity:.82}
      #${TAB}{padding:0 10px;white-space:nowrap}
      :is([data-testid="SearchClientCharacterListing"],[data-testid="SearchClientCharacterListingBody"]) [role="tablist"]:has(#${TAB}){max-width:100%;min-width:0;overflow-x:auto;}
      :is([data-testid="SearchClientCharacterListing"],[data-testid="SearchClientCharacterListingBody"]) [role="tablist"]:has(#${TAB}) + [data-testid="AppliedFiltersBarView"]{flex-shrink:0;min-width:140px}
      #${PANEL} .ds-full-tools > span{line-height:1.4;flex:1 1 250px}

    `;document.head.append(st);
  }
  function pagerHost(native){
    // The native paginator is React-owned, but a sibling of the native listing.
    for(const sib of [...native.parentElement.children]){
      if(sib===native||sib.id===PANEL||sib.dataset?.dsLaterNativePager==='1')continue;
      if(sib.querySelector?.('.ds-pagination-qol-layout') || (sib.classList.contains('justify-center')&&sib.querySelectorAll('button').length>=2)){
        sib.classList.add('ds-later-native-pagination');
      }
    }
  }
  function render(){
    const el=document.getElementById(PANEL);if(!el||!active||!enabled())return;
    const renderStartedAt=performance.now();
    const renderToken=DS.diagOperationStart?.('favorites-recovery','render-panel',{mode:viewMode});
    const finishRender=(cards=0,phase='complete')=>{
      DS.diagOperationEnd?.(renderToken,{
        outcome:phase,counts:{scanned:cards,changed:cards,skipped:0,errors:0},
        extra:{mode:viewMode,cardCount:cards,elapsedMs:Math.round((performance.now()-renderStartedAt)*100)/100}
      });
    };
    lastRenderedLater=DS.state?.laterBots;lastRenderedHistory=DS.state?.favoriteBots;
    el.replaceChildren();
    const head=make('div');head.className='ds-full-tools';const h=make('h2',scopedCoverage()?'Unified Favorites & recovery (QoL)':'Recovered Favorites (QoL)');h.style.cssText='font-size:23px;margin:0 auto 0 0';
    // State labels looked like action labels. Make the next action explicit:
    // clicking this button must never masquerade as a navigation back to native.
    const changeMode=button(viewMode==='supplement'?'Show Recovered only':'Show with native Favorites',()=>{
      viewMode=viewMode==='supplement'?'separate':'supplement';selected.clear();
      applyMode();render();
      // In "with native" mode, 48+ native cards come before this QoL panel.
      // Keep the view controls visible instead of apparently losing the panel.
      document.getElementById(PANEL)?.scrollIntoView({block:'start',behavior:'instant'});
    });
    changeMode.title=viewMode==='supplement'?'Hide native Favorites cards again':'Show recovered cards beneath native Favorites cards';
    // A real link remains usable if the extension's handler ever fails.
    const back=make('a','Back to Favorites','ds-full-btn');
    back.href='/favorite-bots';back.style.textDecoration='none';
    back.addEventListener('click',e=>{
      if(e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
      e.preventDefault();setActive(false);
      document.querySelector(':is([data-testid="SearchClientCharacterListing"],[data-testid="SearchClientCharacterListingBody"]) [role="tablist"]')?.scrollIntoView({block:'start',behavior:'instant'});
    });
    const laterLink=button('Open Later',()=>DS.openLaterFavoritesTab?.());
    head.append(h,changeMode,back,laterLink);el.append(head);
    const toolbar=make('div');toolbar.className='ds-full-tools';
    const recover=button(busy?'Stop after current request':collectionEra()?'Scan native Favorites & collections':'Scan / recover favorites',()=>{if(busy){if(nativeWriteRunning)stopNativeCollectionJob();else{stop=true;window.dispatchEvent(new CustomEvent('ds-qol-favorites-account-request-v1',{detail:JSON.stringify({requestId:'dsfav-stop-'+Date.now(),action:'stop-collection-read'})}));update('Stopping after current request…');}}else void refreshCoverage();});recover.id='ds-favorites-full-recover';toolbar.append(recover);
    const all=button('Refresh missing metadata',()=>void refreshMissingMetadata());all.disabled=busy||!coverage;
    const more=make('details');more.className='ds-full-advanced';more.append(make('summary','Backup & advanced tools'));
    const extra=make('div');extra.className='ds-full-tools';
    const missingCount=coverage?.ids?.filter(id=>coverage.meta?.[id]?.recovered===true&&coverage.meta?.[id]?.found===false).length||0;
    if(missingCount&&!scopedCoverage()){const recheck=button(`Recheck unresolved (${missingCount})`,()=>void recheckUnresolved());recheck.disabled=busy;extra.append(recheck);}
    extra.append(button('Export saved Favorites IDs',()=>void exportIdBackup()),button('Export account-verified idle Favorites backup',()=>void exportIdleIdBackup()),button('Copy saved ID snapshot to Later…',()=>void copyBackupSnapshot()),button('Import Favorites ID backup to Later…',importBackupSnapshot));
    more.append(extra);
    if(nativeRefreshNeeded&&!busy){extra.append(button('Reload once & scan',()=>{
      if(!confirm('Reload this Favorites page once to capture SpicyChat’s own authenticated account settings response, then resume the read-only recovery scan?'))return;
      try{sessionStorage.setItem(RESUME_NATIVE, '1');location.reload();}
      catch{update('Could not request reload. Reload Favorites manually and press Scan again.');}
    }));}
    extra.append(all);
    if(coverage?.membershipScope==='native-collection-read'&&!coverage.partial){
      extra.append(button('Native collection → QoL folder…',()=>void mergeNativeToQolFolder()),button('QoL folder → native collection…',()=>void mergeQolToNativeFolder()),button('Split uncollected Favorites into collections…',()=>void prepareSplitJob()),button('Suggest collections from saved tags…',()=>void suggestTagCollections()),button('Configure new-observation collection rule…',()=>void configureCollectionRule()));
      if(collectionRule?.accountKey===coverage.accountKey)extra.append(button(`Review retained rule observations (${collectionRule.pending?.length||0})…`,()=>void reviewCollectionRule()));
      extra.append(button('Copy Favorites beyond a chosen count to Later…',async()=>{
        if(busy)return;
        const raw=prompt('Keep the first N IDs in the saved listing/API order. Copy the rest (excluding collection members) to Later. This order is not a verified favorite date.','2000');if(raw===null)return;
        const n=Number(raw);if(!/^\d+$/.test(raw.trim())||!Number.isSafeInteger(n)||n<0){update('Enter a nonnegative whole number.');return;}
        const ids=observedUncollected(coverage).slice(n);
        if(!ids.length){update('No returned uncollected IDs beyond that count. Try a saved backup for older IDs.');return;}
        if(!confirm(`Copy ${ids.length.toLocaleString()} IDs to Later? No native Favorites will change. This is based on the saved listing/API order, not a date or proof of overflow.`))return;
        let folder=null;if(confirm('Also assign to a private QoL folder?')){folder=DS.promptLaterMigrationFolder?.();if(!folder)return;}
        busy=true;try{update(DS.describeLaterMigration(await saveLater(ids,folder)));}catch(e){update(e.message);}finally{busy=false;render();}
      }));
      extra.append(button('Copy favorites outside collections to Later…',async()=>{
        if(busy)return;const ids=observedUncollected(coverage);
        if(!ids.length){update('No uncollected IDs in this saved scan.');return;}
        if(!confirm(`Copy ${ids.length.toLocaleString()} observed uncollected Favorites to Later? This does not unfavorite anything or assume original favorite dates.`))return;
        busy=true;try{update(DS.describeLaterMigration(await saveLater(ids)));}catch(e){update(e.message);}finally{busy=false;render();}
      }));
    }
    if(historySyncPending&&coverage&&!coverage.partial&&!scopedCoverage()){
      const retryHistory=button('Retry Favorite History sync (no scan)',()=>void retryHistorySync());
      retryHistory.disabled=busy;
      extra.append(retryHistory);
    }
    const enrich=button('Load next 12 missing titles/tags',()=>void loadVisibleTitles());
    enrich.disabled=busy||!coverage;
    extra.append(enrich);
    if(failedTitles.size){const retry=button(`Retry failed public details (${failedTitles.size})`,()=>void loadVisibleTitles(false,true));retry.disabled=busy;extra.append(retry);}
    const autoLabel=make('label');autoLabel.style.cssText='display:inline-flex;align-items:center;gap:6px;font-size:12px;cursor:pointer';
    const autoCheck=make('input');autoCheck.type='checkbox';autoCheck.checked=autoTitles;
    autoCheck.addEventListener('change',async()=>{autoTitles=autoCheck.checked;
      try{await DS.storageSet?.({[AUTO_TITLES]:autoTitles},{immediate:true});}catch{}
      // Re-enable one bounded pass when a user switches it on deliberately.
      if(autoTitles){scheduledTitlePages.clear();render();}
    });
    autoLabel.append(autoCheck,make('span','Load up to 12 missing titles on each Recovered page'));if(!scopedCoverage())extra.append(autoLabel);
    const summary=make('span',scopedCoverage()?(coverage?`Unified IDs: ${unifiedIds(coverage).length.toLocaleString()} · ${coverage.membershipScope==='native-collection-read'?`${coverage.nativeCollections?.length||0}/${coverage.nativeCollectionsTotal??coverage.nativeCollections?.length??0} native collections verified; ${coverage.apiIds?.length??coverage.ids.length} API IDs; total account coverage unverified`:'native collection membership unverified'}`:'Scan observed IDs or copy an earlier saved backup.'):coverage?`Native listing ${coverage.listingVerified?coverage.listingCount:'unverified'} · Found outside listing ${coverage.ids.filter(id=>coverage.meta[id]?.recovered&&coverage.meta[id]?.found).length} · Not returned by search ${coverage.ids.filter(id=>coverage.meta[id]?.recovered&&coverage.meta[id]?.found===false).length} · Account ${coverage.ids.length}${coverage.partial?' · partial scan':''}`:'Scan to find bots missing from native Favorites');toolbar.append(summary);el.append(toolbar,more);
    if(coverage?.membershipScope==='native-collection-read'&&!coverage.partial){
      const count=observedUncollected(coverage).length;
      if(count>2000){const notice=make('div',`Saved scan: ${count.toLocaleString()} observed uncollected Favorites. The 2,000 main-list limit is display-only; collections can exceed 2,000. Prepare a plan if desired. `,'ds-full-tools');const plan=button('Prepare overflow collections…',()=>void prepareSplitJob());plan.disabled=busy||!!nativeJob;notice.append(plan);el.append(notice);}
    }
    if(scopedCoverage()&&coverage){const collections=coverage.nativeCollections||[],largest=collections.reduce((n,c)=>Math.max(n,Number(c.itemCount)||0),0);const evidence=make('small',`Main Favorites: 2,000 display limit announced; collection maximum and collection-count maximum unknown. Saved evidence: ${collections.length} verified collections${largest?`; largest ${largest.toLocaleString()} bots`:''}. Counts establish observed coverage, not a maximum.`);el.append(evidence);}
    const stat=make('p',status);stat.id='ds-full-status';stat.style.opacity='.8';el.append(stat);
    if(!coverage){finishRender(0,'no-coverage');return;}
    if(coverage.listingVerified!==true&&!scopedCoverage()){el.append(make('p','Native listing has not been fully verified yet. Run Scan Favorites first so QoL does not accidentally label every account favorite as recovered.'));finishRender(0,'unverified-listing');return;}
    const controls=make('div');controls.className='ds-full-tools';
    const field=(kind,value,placeholder,cb)=>{const x=make(kind);if(kind==='input'){x.type='search';x.placeholder=placeholder;x.value=value;x.style.minWidth='170px';x.addEventListener('input',()=>{
          cb(x.value);selected.clear();page=1;
          // Rebuilding all cards on every keystroke repeatedly decodes images
          // and stalls longer lists. Keep the input alive until typing settles.
          clearTimeout(filterRenderTimer);
          const cursor=x.selectionStart;
          filterRenderTimer=setTimeout(()=>{
            if(!active||!enabled()||!el.isConnected)return;
            render();
            const again=[...el.querySelectorAll('input')].find(input=>input.placeholder===placeholder);
            if(again){again.focus({preventScroll:true});try{again.setSelectionRange(cursor,cursor);}catch{}}
          },220);
        });}else {for(const [v,label] of placeholder){const o=make('option',label);o.value=v;x.append(o);}x.value=value;x.addEventListener('change',()=>{cb(x.value);selected.clear();page=1;render();});}controls.append(x);return x;};
    field('input',search,'Search recovered favorites',v=>search=v);
    field('input',tag,'Filter by tag',v=>tag=v);
    if(scopedCoverage()&&['all','recovered'].includes(filter))filter='account';
    field('select',filter,[...(scopedCoverage()?[['account','Unified: native + saved recovery'],['native-confirmed','Confirmed by last native API scan'],['local-only','Locally saved / listing-only (unverified)']]:[['all','Recovered favorites'],['recovered','Recovered only'],['account','All account favorites (advanced)']]),['later','Already in Later'],['chatted','Confirmed chatted'],['indexed','Conversation indexed (availability unverified)'],['opened-no-chat','Opened without confirmed chat'],['opened','Opened (not necessarily chatted)'],['unopened','Not opened'],['blocked','Blocked'],['missing-tags','Missing tags'],['unavailable','Not returned by search'],['history',scopedCoverage()?'Saved history outside observed list (membership unknown)':'Favorite History only (not current)'],['excluded','Excluded from suggestions'],['suggest','Cleanup candidates']],v=>filter=v);
    if(scopedCoverage()){const choices=[['','All native collections'],['none','No collection membership observed (not proof of absence)'],...(coverage.nativeCollections||[]).map(c=>[c.id,`${c.name} (${c.itemCount})`])];if(!choices.some(([id])=>id===collectionFilter))collectionFilter='';field('select',collectionFilter,choices,v=>collectionFilter=v);}
    field('select',sort,[['name','Name A-Z'],['creator','Creator'],
      ['added-new','Recently added to Favorites (observed)'],['added-old','Oldest observed additions'],
      ['recent','Reverse account order (not a date)']],v=>sort=v);
    if(sort==='added-new'||sort==='added-old'){
      const note=make('small',`QoL has observed ${coverage.ids.filter(id=>Number(observedAdditions[id])>0).length} actual addition(s) since tracking started. Older favorite dates are unknown.`);
      note.style.opacity='.75';note.style.flexBasis='100%';controls.append(note);
    }
    el.append(controls);
    const result=matches(),count=Math.max(1,Math.ceil(result.length/48));page=Math.min(page,count);
    const shown=result.slice((page-1)*48,page*48);
    const actions=make('div');actions.className='ds-full-tools';
    actions.append(button(`Select page (${shown.length})`,()=>{shown.forEach(m=>selected.add(m.id));render();}),button(`Select all ${result.length.toLocaleString()} matching`,()=>{if(confirm(`Select ${result.length.toLocaleString()} matching saved IDs?`)){selected=new Set(result.map(m=>m.id));render();}}),button('Clear selection',()=>{selected.clear();render();}));
    const selectedLabel=make('span',String(selected.size));selectedLabel.dataset.dsRecoveredSelectedCount='1';selectedLabel.title='Selected recovered bots';actions.append(make('span','Selected: '),selectedLabel);
    const limit=make('select');for(const n of [100,300,500]){const o=make('option',`Review ${n} bots`);o.value=n;limit.append(o);}limit.value=String(target);limit.addEventListener('change',()=>{target=+limit.value;});actions.append(limit);
    actions.append(button('Select suggested up to target',()=>{
      const all=matches().filter(m=>!m.excluded),seen=new Set();
      const candidates=[...all.filter(m=>m.inLater),...all.filter(m=>m.confirmedChat),...all.filter(m=>m.opened&&!m.confirmedChat)]
        .filter(m=>{if(seen.has(m.id))return false;seen.add(m.id);return true;});
      candidates.slice(0,target).forEach(m=>selected.add(m.id));render();
    }));
    actions.append(button('Exclude selected from suggestions',async()=>{
      for(const id of selected)exclusions.add(id);await DS.storageSet?.({[EXCLUSIONS]:[...exclusions]},{immediate:true});selected.clear();render();
    }));
    actions.append(button('Include selected again',async()=>{
      for(const id of selected)exclusions.delete(id);await DS.storageSet?.({[EXCLUSIONS]:[...exclusions]},{immediate:true});selected.clear();render();
    }));
    actions.append(button('Export selected history JSON',()=>{
      const ids=uniq([...selected]);if(!ids.length){update('Select some bots first.');return;}
      const payload={format:'dsq-favorite-history-recovery',version:1,exportedAt:new Date().toISOString(),
        bots:ids.map(id=>({id,wasLoaded:false,...(DS.state?.favoriteBots?.meta?.[id]||coverage?.meta?.[id]||{})}))};
      DS.downloadTextFile?.(JSON.stringify(payload,null,2),`favorites-recovery-${Date.now()}.json`,'application/json;charset=utf-8',{requestPermission:true});
    }));
    actions.append(button(`Copy to Later (${selected.size})`,()=>void prepare('later')),button('Copy to Later + QoL folder…',()=>void prepare('folder')));
    if(!scopedCoverage())actions.append(button('Unfavorite selected',()=>void prepare('unfavorite')),button('Move to Later + Unfavorite',()=>void prepare('move')));
    else {actions.append(button('Review visible selection in native collections…',()=>void DS.reviewFavoriteCollectionSelection?.(uniq([...selected])).catch(e=>update(e.message))));actions.append(make('small','QoL copies leave native Favorites unchanged. Native collection assignments require a fresh scan and explicit confirmation.'));}
    if(coverage?.membershipScope==='native-collection-read'&&!coverage.partial)actions.append(button('Queue selected for native collection…',()=>void prepareNativeCollectionJob()));
    if(nativeJob?.ids?.length){
      const remaining=nativePending(nativeJob).length;
      const split=nativeJob.split;
      const nextCount=split?.remaining?.[0]?.ids?.length||0;
      if(split){const finished=split.completed||[];actions.append(make('span',`Split plan · collection ${finished.length+1}/${split.total} · ${finished.reduce((n,t)=>n+t.confirmed.length,0)+nativeJob.confirmed.length} verified total · ${finished.reduce((n,t)=>n+t.notCurrent.length,0)+nativeJob.notCurrent.length} skipped total`));}
      actions.append(make('span',`Native queue → ${nativeJob.name}: ${nativeJob.confirmed.length}/${nativeJob.ids.length} verified · ${nativeJob.notCurrent.length} skipped`));
      if(nativeJob.pendingPass)actions.append(make('small','Interrupted or awaiting native pass verification. Resume rechecks membership before assigning.'));
      if(nativeJob.lastStatus&&nativeJob.lastStatus!=='success')actions.append(make('small','Last native result: '+nativeJob.lastStatus+' (not a confirmed capacity limit)'));
      const run=button(nativeWriteRunning?'Stop native migration':remaining?`Run next ${Math.min(500,remaining)} native assignments`:nextCount?`Start next collection (${split.remaining[0].name})`:'Queue finished',()=>{if(nativeWriteRunning)stopNativeCollectionJob();else void runNativeCollectionJob();});run.disabled=busy&&!nativeWriteRunning||!nativeWriteRunning&&!remaining&&!nextCount;actions.append(run);
      if(!busy&&split){const skipped=uniq([...(split.completed||[]).flatMap(t=>t.notCurrent||[]),...nativeJob.notCurrent]);if(skipped.length)actions.append(button(`Copy all skipped IDs to Later (${skipped.length})`,async()=>{if(busy||!confirm(`Copy ${skipped.length} unverified IDs to Later? No native Favorites will change.`))return;busy=true;try{update(DS.describeLaterMigration(await saveLater(skipped)));}catch(e){update(e.message);}finally{busy=false;render();}}));}
      if(!busy&&nativeJob.notCurrent.length)actions.append(button('Recheck skipped IDs',async()=>{try{await withNativeQueueLock(async()=>{const latest=await get(NATIVE_QUEUE);if(latest?.createdAt!==nativeJob.createdAt||latest.name!==nativeJob.name||latest.updatedAt!==nativeJob.updatedAt)throw Error('Queue changed. Reload first.');latest.notCurrent=[];latest.updatedAt=Date.now();await save(NATIVE_QUEUE,latest);nativeJob=latest;});render();}catch(e){update(e.message);}}));
      if(!busy)actions.append(button('Dismiss native queue',async()=>{if(!confirm('Dismiss the saved queue? Native collection assignments already made will remain.'))return;try{await withNativeQueueLock(async()=>{const latest=await get(NATIVE_QUEUE);if(latest?.createdAt!==nativeJob.createdAt||latest.name!==nativeJob.name||latest.updatedAt!==nativeJob.updatedAt)throw Error('Queue changed. Reload first.');if(await DS.storageSet?.({[NATIVE_QUEUE]:null},{immediate:true})!==true)throw Error('Could not clear queue.');if(await get(NATIVE_QUEUE))throw Error('Queue not cleared.');nativeJob=null;});render();}catch(e){update(e.message);}}));
    }
    if(cleanupQueue?.mode==='api'&&cleanupQueue.ids?.length){
      const job=cleanupQueue;
      const verified=job.confirmed?.length||0,failed=job.skipped?.length||0,pending=job.pending?.length||0;
      const remaining=job.ids.filter(id=>!job.confirmed.includes(id)&&!job.skipped.includes(id)).length;
      const statusText=make('span',`Cleanup queue: ${verified}/${job.ids.length} verified, ${failed} failed, ${pending} uncertain, ${remaining} to check.`);
      actions.append(statusText);
      const start=button(busy?'Stop cleanup after current bot':`Run queued removals (${remaining})`,()=>{
        if(busy){DS.stopFavoriteApiCleanupJob?.();return;}
        void DS.runFavoriteApiCleanupJob?.(job);
      });start.disabled=scopedCoverage()||(!busy&&!remaining);actions.append(start);
      if(!busy&&failed)actions.append(button('Retry failed',async()=>{
        const latest=await get(QUEUE);if(!latest||latest.createdAt!==job.createdAt)return;
        latest.skipped=[];latest.updatedAt=Date.now();await save(QUEUE,latest);cleanupQueue=latest;render();
      }));
      if(!busy)actions.append(button('Dismiss cleanup queue',async()=>{
        if(!confirm('Dismiss saved cleanup queue? Previously verified removals and Favorite History are kept.'))return;
        await DS.storageSet?.({[QUEUE]:null},{immediate:true});
        if(await get(QUEUE)!=null){update('Could not dismiss queue.');return;}
        cleanupQueue=null;render();
      }));
    }
    for(const b of actions.querySelectorAll('button'))if(b.textContent!=='Clear selection'&&busy&&!b.textContent.startsWith('Stop cleanup')&&!(nativeWriteRunning&&b.textContent==='Stop native migration'))b.disabled=true;
    const manage=make('details');manage.className='ds-full-advanced';manage.open=cleanupExpanded;
    const manageTitle=make('summary',`${scopedCoverage()?'Migration & bulk actions':'Cleanup & bulk actions'} · ${selected.size} selected`);
    manageTitle.addEventListener('click',event=>{event.preventDefault();cleanupExpanded=!cleanupExpanded;manage.open=cleanupExpanded;});
    manage.append(manageTitle,actions);if(scopedCoverage()&&!busy)manage.open=true;
    el.append(manage,make('p',`${result.length} matching ${filter==='history'?'history records':scopedCoverage()?'saved / observed IDs':filter==='account'?'account favorites':'favorites missing from the native listing'} · Page ${page}/${count} · ${selected.size} selected. Opened does not imply a chat exists.`));
    const grid=make('div');grid.className='ds-full-grid';
    for(const m of shown){const card=make('article');card.className='ds-full-card';card.dataset.dsBotId=m.id;
      const picture=make('div','','ds-full-picture');const imgLink=make('a');imgLink.href=m.chatUrl;imgLink.setAttribute('aria-label','Chat with '+m.name);
      if(m.image){const img=make('img');img.src=m.image;img.alt='';img.loading='lazy';img.decoding='async';imgLink.append(img);}else imgLink.textContent='Image unavailable';
      const check=make('input','','ds-full-select');check.type='checkbox';check.checked=selected.has(m.id);check.setAttribute('aria-label','Select '+m.name);check.addEventListener('change',()=>{check.checked?selected.add(m.id):selected.delete(m.id);const label=el.querySelector('[data-ds-recovered-selected-count]');if(label)label.textContent=String(selected.size);});picture.append(imgLink,check);card.append(picture);
      const body=make('div');body.className='ds-full-card-main';const header=make('div','','ds-full-card-header');const name=make('a',m.name,'ds-full-card-name');name.href=m.chatUrl;name.title=m.name;header.append(name);
      if(m.creator){const creator=make('span','@'+m.creator.replace(/^@/ ,''),'ds-full-card-creator');creator.title=creator.textContent;header.append(creator);}body.append(header);
      const copy=make('div','','ds-full-copy');copy.tabIndex=0;copy.setAttribute('aria-label','Bot title and description');
      if(m.title){const subtitle=make('p',m.title,'ds-full-card-subtitle');subtitle.title=m.title;copy.append(subtitle);}
      if(m.description && m.description.trim().toLowerCase()!==String(m.title||'').trim().toLowerCase()){
        const desc=make('p',m.description,'ds-full-card-description');desc.title=m.description;copy.append(desc);
      }body.append(copy);
      const badges=make('div');badges.className='ds-full-tags';
      if(!m.tags.length){const missing=make('span','Tags not available');missing.dataset.tagUnknown='1';badges.append(missing);}
      const evidence=m.nativeConfirmed?'Native confirmed at saved scan':m.historyOnly?'Local history; membership unknown':m.listingEvidenceOnly?'Saved listing; membership unverified':'Membership unverified';
      card.dataset.dsFavoriteEvidence=evidence;
      if(scopedCoverage()){const marker=make('span',evidence);marker.title=evidence;marker.style.fontWeight='600';badges.append(marker);for(const c of m.nativeMemberships){const chip=make('span','Collection: '+c.name);chip.title='Verified at saved scan';badges.append(chip);}}
      for(const t of [...m.tags.slice(0,15),...(m.inLater?['In Later']:[]),...(m.confirmedChat?['Chatted (confirmed)']:[]),...(m.indexedConversation?['Indexed chat']:[]),...(m.excluded?['Excluded']:[]),...(m.historyOnly?[scopedCoverage()?'Saved history; membership unknown':'Favorite History only']:[]),...(m.listingEvidenceOnly?['Saved listing; current membership unverified']:[]),...m.folders.map(f=>'Folder: '+f),...(m.unavailable?['Not returned by search']:[]),...(m.metadataUnknown?['Metadata not checked']:[])])badges.append(make('span',t));
      if(m.opened)badges.append(make('span','Opened','ds-full-opened'));
      for(const badge of badges.children)badge.title=badge.textContent;
      if(badges.childElementCount){badges.tabIndex=0;badges.setAttribute('aria-label','Tags and saved status');}body.append(badges);
      const links=make('div');links.className='ds-full-card-actions';for(const [txt,url] of [['Chat',m.chatUrl],['Profile',m.profileUrl]]){const a=make('a',txt);a.href=url;links.append(a);}
      if(!m.inLater){const laterBtn=button('Add Later',async()=>{
        laterBtn.disabled=true;
        try{await saveLater([m.id]);update(`Saved and verified in Later: ${m.name}`);render();}
        catch(error){update(`Later save failed: ${error.message}`);laterBtn.disabled=false;}
      });links.append(laterBtn);}
      body.append(links);card.append(body);grid.append(card);
    }el.append(grid);
    const paging=make('div');paging.className='ds-full-pager';const go=n=>{page=Math.max(1,Math.min(count,n));render();el.scrollIntoView({block:'start',behavior:'instant'});};
    paging.append(button('‹',()=>go(page-1)));for(let n=1;n<=count;n++)if(n===1||n===count||Math.abs(n-page)<=4){const b=button(String(n),()=>go(n));b.dataset.current=n===page?'1':'0';paging.append(b);}else if(n===2&&page>6||n===page+5&&page<count-5)paging.append(make('span','…'));paging.append(button('›',()=>go(page+1)));el.append(paging);
    finishRender(shown.length);
    void hydrateVisibleArchive(shown);
    if(!scopedCoverage() && autoTitles && !busy && active && viewMode==='separate' && autoTitleRequests<TITLE_AUTO_LIMIT){
      const key=[page,filter,sort,search,tag].join('~');
      if(!scheduledTitlePages.has(key) && shown.some(m=>m.found&&!m.title&&!attemptedTitles.has(m.id))){
        scheduledTitlePages.add(key);
        setTimeout(()=>{
          if(active&&enabled()&&!busy&&document.visibilityState==='visible'&&[page,filter,sort,search,tag].join('~')===key)void loadVisibleTitles(true);
        },1100);
      }
    }
  }
  function applyMode(){
    const hideNative=active&&viewMode==='separate';
    if(active){
      if(!originalTitle)originalTitle=document.title;
      document.title='Recovered Favorites (QoL) | SpicyChat';
    }else if(originalTitle){
      document.title=originalTitle;originalTitle='';
    }
    const tab=document.getElementById(TAB);
    if(tab){const label=active?'Recovered (QoL) · Open':'Recovered (QoL)';
      if(tab.textContent!==label)tab.textContent=label;
      const selected=active?'true':'false';
      if(tab.getAttribute('aria-selected')!==selected)tab.setAttribute('aria-selected',selected);
    }
    const root=document.documentElement;
    if(hideNative)root.dataset.dsFullFavoritesActive='1';
    else root.removeAttribute('data-ds-full-favorites-active');
    // Repair stale Later/Recovered style flags only if their view is not open.
    // A previous tab remount could otherwise leave native cards hidden forever.
    if(!active && !DS.isLaterFavoritesTabActive?.())root.removeAttribute('data-ds-later-active');
  }
  function setActive(next, navigate=true){
    const wasActive=active;
    active=!!next&&enabled();
    if(active&&!wasActive)viewMode='separate'; // Opening the tab never silently restores Below native.
    if(navigate&&isPage()){
      const desired=active?'#recovered':(location.hash==='#recovered'?'':location.hash);
      if(location.hash!==desired)history.pushState(history.state,'',location.pathname+location.search+desired);
    }
    if(active&&DS.isLaterFavoritesTabActive?.())DS.closeLaterFavoritesTab?.();
    let panel=document.getElementById(PANEL);
    if(active&&!panel?.isConnected){mount();panel=document.getElementById(PANEL);}
    if(active&&!panel?.isConnected){active=false;} // Never hide SpicyChat before the replacement exists.
    if(panel&&panel.hidden===active)panel.hidden=!active;
    applyMode();
    if(active)render();
    else {
      clearTimeout(filterRenderTimer);filterRenderTimer=null;
      // Restore native controls/cards immediately, even after a view-mode switch.
      const root=document.documentElement;
      root.removeAttribute('data-ds-full-favorites-active');
      if(!DS.isLaterFavoritesTabActive?.())root.removeAttribute('data-ds-later-active');
    }
  }
  function mount(){
    if(!enabled()){setActive(false,false);document.getElementById(TAB)?.remove();document.getElementById(PANEL)?.remove();return;}
    if(!recoveryInitialized){void hydrateRecoveryWhenNeeded();return;}
    if(location.hash==='#recovered'&&!active){active=true;viewMode='separate';}
    // SPA navigation can use pushState without firing a hashchange event.
    // Do not keep the recovery stylesheet active on native Favorites URLs.
    else if(location.hash!=='#recovered'&&active){active=false;viewMode='separate';}
    const native=DS.getFavoritesCollectionHost?.()?.native || document.querySelector('[data-testid="SearchClientCharacterListingBody"],[data-testid="SearchClientCharacterListing"]');
    if(!native?.isConnected||!native.parentElement){
      // React may not have mounted Favorites yet. Keep #recovered for a new-tab
      // deep link and let the normal Favorites refresh attach the view later.
      document.documentElement.removeAttribute('data-ds-full-favorites-active');
      return;
    }
    css();pagerHost(native);
    // Mark native results, not the entire React listing. Its tab bar stays usable.
    if(DS.markFavoritesCollectionNativeSections)DS.markFavoritesCollectionNativeSections(native);
    else {const rows=native.firstElementChild;
    if(rows?.children?.length>=3){
      const controls=rows.children[0],results=rows.children[rows.children.length-1];
      if(controls.dataset.dsFavoritesNativeControls!=='1')controls.dataset.dsFavoritesNativeControls='1';
      if(results.dataset.dsFavoritesNativeResults!=='1')results.dataset.dsFavoritesNativeResults='1';
    }}
    // One launch surface beside SpicyChat's own Chatbots/Lorebooks/Groups
    // and QoL Later. Avoid a second floating button above the native controls.
    const tabs=DS.getFavoritesQoLNavigation?.(native)||native.querySelector('[role="tablist"]');
    let launch=document.getElementById(TAB);
    if(tabs&&(!launch||launch.parentElement!==tabs)){
      launch?.remove();launch=make('a','Recovered (QoL)');
      launch.href='/favorite-bots#recovered';
      launch.addEventListener('click',e=>{if(e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();setActive(true);});
      launch.id=TAB;launch.setAttribute('role','tab');launch.className='relative cursor-pointer bg-transparent gap-sm flex flex-shrink-0 items-center justify-center transition-colors duration-200 min-w-10 text-gray-11 no-underline';
      tabs.append(launch);
    }else if(!tabs&&!launch){
      launch=make('a','Recovered (QoL)');launch.href='/favorite-bots#recovered';
      launch.addEventListener('click',e=>{if(e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();setActive(true);});
      launch.id=TAB;native.insertAdjacentElement('beforebegin',launch);
    }
    if(launch){
      const label=active?'Recovered (QoL) · Open':'Recovered (QoL)';
      if(launch.textContent!==label)launch.textContent=label;
      const selected=active?'true':'false';
      if(launch.getAttribute('aria-selected')!==selected)launch.setAttribute('aria-selected',selected);
    }
    let panel=document.getElementById(PANEL);
    if(!panel||panel.parentElement!==native.parentElement){
      panel?.remove();panel=make('section');panel.id=PANEL;panel.setAttribute('aria-label','Recovered Favorites QoL view');panel.dataset.dsOwned='1';
      native.insertAdjacentElement('afterend',panel);panel.hidden=!active;
    }
    if(active&&panel.hidden){panel.hidden=false;}
    if(!active&&!panel.hidden){panel.hidden=true;applyMode();}
    if(active&&(!panel.childElementCount||lastRenderedLater!==DS.state?.laterBots||lastRenderedHistory!==DS.state?.favoriteBots))render();
    // Keep the style flag in sync with the actual mounted panel.
    if(active&&panel.hidden===false&&document.documentElement.dataset.dsFullFavoritesActive!=='1'&&viewMode==='separate')applyMode();
  }
  DS.applyFavoritesRecovery=mount;
  document.addEventListener('click',e=>{
    if(!active)return;
    const tab=e.target?.closest?.(':is([data-testid="SearchClientCharacterListing"],[data-testid="SearchClientCharacterListingBody"]) [role="tablist"] [role="tab"]');
    if((tab&&tab.id!==TAB&&tab.id!=='ds-favorites-later-tab')||e.target?.closest?.('[data-testid="FavoriteCollectionsPanelSection-AllFavorites-Button"],[data-testid="FavoriteCollectionsPanelSection-Collection-Button"]'))setActive(false);
  },true);
  window.addEventListener('ds-qol-favorites-native-observed-v1',()=>{if(isPage()&&DS.state?.settings?.passiveFavoritesIdBackup===true)setTimeout(()=>void capturePassive(),150);});
  DS.openFullFavorites=()=>{if(!recoveryInitialized){void hydrateRecoveryWhenNeeded().then(ok=>{if(ok&&enabled())setActive(true);});return;}mount();setActive(true);};
  DS.isFullFavoritesActive=()=>active&&enabled();
  DS.closeFullFavorites=()=>setActive(false);
  const onRoute=()=>{if(!isPage())return;const wanted=location.hash==='#recovered';if(wanted!==active)setActive(wanted,false);else mount();};
  window.addEventListener('popstate',onRoute);
  window.addEventListener('hashchange',onRoute);
  let recoveryInitialized = false;
  let recoveryHydration = null;
  function hydrateRecoveryWhenNeeded() {
    if (recoveryInitialized) return Promise.resolve(true);
    if (recoveryHydration) return recoveryHydration;
    if (!enabled()) return Promise.resolve(false);
    recoveryHydration = Promise.all([readCoverage(),get(QUEUE),get('dsQolChatIndexV1'),get(EXCLUSIONS),get(VIEW_MODE),get(AUTO_TITLES),get(HISTORY_STATUS),get(OBSERVED_ADDED),get(NATIVE_QUEUE),get('dsFavoritesNativeMembershipV1'),get(COLLECTION_RULE),get('dsFavoritesNativeMembershipPartialV1')]).then(([saved,queued,chatIndex,excluded,mode,autoPref,historySync,additions,nativeQueued,fullMembership,rule,partialMembership]) => {
      const membership=[fullMembership,partialMembership].filter(m=>m&&typeof m.membershipComplete==='boolean').sort((a,b)=>Number(b.observedAt||0)-Number(a.observedAt||0))[0];
      collectionRule=validCollectionRule(rule)?rule:null;
      observedAdditions=additions?.at&&typeof additions.at==='object'?additions.at:{};
      DS.state.favoriteObservedAdditions=observedAdditions;
      autoTitles=autoPref!==false;
      viewMode='separate';
      exclusions=new Set(uniq(excluded));indexedBots=new Map();
      for(const row of Object.values(chatIndex?.entries||{})){
        if(UUID.test(String(row?.botId||'')))indexedBots.set(row.botId.toLowerCase(),true);
      }
      if(collectionEra())filter='account';
      if((saved?.version===1||saved?.version===2)&&Array.isArray(saved.ids)){
        coverage={...saved,listingVerified:saved.listingVerified===true||(Array.isArray(saved.listingIds)&&saved.listingIds.length>0&&Number(saved.listingCount)===saved.listingIds.length)};
        status=`Saved coverage from ${new Date(saved.checkedAt).toLocaleString()}${saved.metadataIncomplete?' (some card metadata missing)':''}. Refresh for current membership.`;
      }
      if(collectionEra()&&membership&&/^[a-f0-9]{64}$/.test(membership.accountKey||'')&&Array.isArray(membership.ids)&&uniq(membership.ids).length===membership.ids.length&&Number(membership.observedAt)>Number(coverage?.nativeObservedAt||coverage?.checkedAt||0)){
        const apiIds=uniq(membership.ids),listing=uniq(membership.verifiedListingIds),ids=uniq([...apiIds,...listing]),current=new Set(ids),same=coverage?.accountKey===membership.accountKey;
        const old=same?coverage:null;
        coverage={...old,version:1,ids,localRecoveredIds:retainedIds(old).filter(id=>!current.has(id)),meta:old?.meta||{},accountKey:membership.accountKey,apiIds,nativeListIds:uniq(membership.listIds),nativeCollections:membership.collections||[],nativeCollectionsTotal:membership.collectionsTotal??membership.collections?.length??0,verifiedListingIds:listing,listingEvidenceAt:membership.listingObservedAt||0,nativeObservedAt:membership.observedAt,checkedAt:membership.observedAt,apiListComplete:membership.listComplete===true,membershipScope:membership.membershipComplete?'native-collection-read':'collection-era-observed',partial:false};
        status=`Using ${membership.membershipComplete?"a saved":"a partial"} native scan from ${new Date(membership.observedAt).toLocaleString()}. Current account coverage is not guaranteed; refresh to verify.`;
      }
      historySyncPending=historySync?.state==='pending'&&historySync?.checkedAt===coverage?.checkedAt;
      cleanupQueue=queued?.mode==='api'?queued:null;
      nativeJob=nativeQueued?.version===1&&Array.isArray(nativeQueued.ids)&&Array.isArray(nativeQueued.confirmed)&&Array.isArray(nativeQueued.notCurrent)?nativeQueued:null;
      recoveryInitialized=true;
      if(enabled()) mount();
      // Keep one-shot recovery behavior, but only on the page where it applies.
      let resume=false;
      try{resume=sessionStorage.getItem(RESUME_NATIVE)==='1';sessionStorage.removeItem(RESUME_NATIVE);}catch{}
      if(resume&&enabled())setTimeout(()=>{setActive(true);void refreshCoverage(false,true);},2500);
      if(isPage())setTimeout(()=>void capturePassive(),900);
      return true;
    }).catch(error => {
      recoveryHydration=null;
      console.warn('[SpicyChat QoL] Favorites recovery could not read local state',error);
      return false;
    });
    return recoveryHydration;
  }
  // Direct navigation to Favorites must still mount the recovery tab. All
  // other routes defer the heavy storage read until navigation or user action.
  if (enabled() && isPage()) void hydrateRecoveryWhenNeeded();
})();
