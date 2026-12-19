/* Shared scanner: account-pinned, read-only, bounded work and durable checkpoints. */
(()=>{'use strict';
const ALARM='dsq-idle-read-v1',CONFIG='dsqIdleReadConfigV1',STATUS='dsqIdleReadStatusV1',COMMAND='dsqSharedScannerCommandV2',JOB='dsqSharedScannerJobV2',RECEIPT='dsqScannerVerifiedSessionV1';
const DEVICE_ROLE='dsqScannerSyncConfigV1';
const TASKS=['inventory','favorites','collections','local','metadata','history'], LIGHT=TASKS.slice(0,5);
const valid=k=>typeof k==='string'&&/^[a-f0-9]{64}$/.test(k),uuid=k=>typeof k==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(k),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const get=async k=>(await chrome.storage.local.get(k))[k],put=(k,v)=>chrome.storage.local.set({[k]:v}), scoped=(name,key)=>name+':'+key;
let running=false,interrupt=false,researchAt=0,researchActive=false,nextTimer=null;
const mode=c=>['disabled','manual','idle','background','custom'].includes(c?.mode)?c.mode:c?.enabled?'idle':'disabled';
const automatic=c=>['idle','background','custom'].includes(mode(c));
function selected(c){return TASKS.filter(t=>!c?.mode||t==='history'?c?.[t]===true:c?.[t]!==false);}
const native=(tab,action,extra={})=>chrome.tabs.sendMessage(tab,{type:'DSQ_YOUR_STATS_IDLE_NATIVE',action,...extra},{frameId:0});
const eligible=t=>!t.discarded&&t.status!=='loading'&&!dsqResearchTabProtected(t)&&!/dsQol|ds-research-export|dsQuick/i.test(t.url||'');
async function candidates(key){const receipt=await get(RECEIPT);return (await chrome.tabs.query({url:['https://spicychat.ai/*','https://www.spicychat.ai/*']})).filter(eligible).sort((a,b)=>Number(receipt?.key===key&&b.id===receipt.tab)-Number(receipt?.key===key&&a.id===receipt.tab)||Number(/\/chats\/?(?:[?#]|$)/.test(b.url||''))-Number(/\/chats\/?(?:[?#]|$)/.test(a.url||''))||Number(b.active)-Number(a.active)||(b.lastAccessed||0)-(a.lastAccessed||0));}
async function researchBusy(){if(Date.now()-researchAt<5000)return researchActive;researchAt=Date.now();researchActive=false;const tabs=await tabsQuery({url:['https://spicychat.ai/*','https://www.spicychat.ai/*']});for(const t of tabs.filter(t=>!t.discarded&&dsqResearchTabProtected(t))){const r=await tabsSendMessageWithTimeout(t.id,{type:'DSQ_RESEARCH_BUSY_QUERY'},1500);if(r?.ok!==true||r.busy!==false){researchActive=true;break;}}return researchActive;}
const receiverOnly=async()=>['receiver','off'].includes((await get(DEVICE_ROLE))?.role);
const waiting=(message,code='paused')=>Object.assign(Error(message),{scanPause:true,code});
async function allowed(c,manual){
 if(interrupt||await receiverOnly())return false;if(manual)return true;
 if(!automatic(c)||!await chrome.permissions.contains({permissions:['idle']}))return false;
 if(mode(c)==='background')return (await chrome.idle.queryState(60))!=='locked';
 const seconds=mode(c)==='custom'?Math.max(60,Math.min(3600,Number(c.idleMinutes||30)*60)):1800;
 return await chrome.idle.queryState(seconds)==='idle';
}
async function configure(){
 if(await receiverOnly()){if(nextTimer!==null){clearTimeout(nextTimer);nextTimer=null;}await chrome.alarms.clear(ALARM);return;}
 const c=await get(CONFIG),j=await get(JOB),active=j&&['queued','running','waiting'].includes(j.phase);
 if(automatic(c)||active){const period=active?1:5;const alarm=await chrome.alarms.get?.(ALARM);if(!alarm||alarm.periodInMinutes!==period)await chrome.alarms.create(ALARM,{periodInMinutes:period,delayInMinutes:1});}
 else await chrome.alarms.clear(ALARM);
 if(nextTimer!==null){clearTimeout(nextTimer);nextTimer=null;}
 if(active&&j.manual&&!running){const delay=Math.max(j.retryAt-Date.now()||0,j.nextSliceAt-Date.now()||0,1500);if(delay<=60000)nextTimer=setTimeout(()=>{nextTimer=null;void tick();},delay);}
}
function describe(j,state,message,extra={}){return {version:2,key:j?.key||null,jobId:j?.id||null,state,message,at:Date.now(),tasks:j?.tasks||{},requests:j?.requests||0,...extra};}
async function report(j,state,message,extra){await put(STATUS,describe(j,state,message,extra));try{qolBackgroundTrace('shared-scanner-'+state,'shared-scanner',{requests:j?.requests||0,completed:Object.values(j?.tasks||{}).filter(t=>t.state==='complete').length,pending:Object.values(j?.tasks||{}).filter(t=>['pending','running'].includes(t.state)).length});}catch{}}
function job(key,tasks,manual){return {version:2,id:crypto.randomUUID(),key,manual,phase:'queued',createdAt:Date.now(),requests:0,tasks:Object.fromEntries(tasks.map(t=>[t,{state:'pending',done:0,total:null}]))};}
async function persist(j,replace=false){const current=await get(JOB);if(current&&current.id!==j.id&&!replace)throw waiting('Another account or scan replaced this job.');if(current?.id===j.id&&['paused','cancelled'].includes(current.phase)&&j.phase==='running')throw waiting('Scan interrupted by user.');await put(JOB,j);}
function setTask(j,t,patch){Object.assign(j.tasks[t],patch);}
async function progress(j,t,patch){setTask(j,t,patch);await persist(j);await report(j,'running','Scanning '+t.replace('local','local reviews and blocking evidence')+'…',{task:t});}
function idsOf(ids,limit=150000){if(!Array.isArray(ids)||ids.length>limit||ids.some(x=>!uuid(x)))throw Error('Unverified ID list');const out=ids.map(x=>x.toLowerCase());if(new Set(out).size!==out.length)throw Error('Duplicate native IDs');return out;}
async function qualify(tab,c,j,guard){
 const receipt=await get(RECEIPT);
 const r=await tabsSendMessageWithTimeout(tab.id,{type:'DSQ_YOUR_STATS_IDLE_NATIVE',action:'ready',manual:j.manual===true},2000);
 if(!r?.ready&&!(receipt?.key===c.key&&receipt.tab===tab.id&&Date.now()-receipt.checkedAt<600000))return null;
 await guard();j.requests++;const a=await native(tab.id,'account',{manual:j.manual===true});if(!a?.ok)return null;const key=await DSQYourStatsResearch.accountKey(a.id);
 return {key,id:a.id,label:String(a.username||'SpicyChat account').slice(0,80),tab:tab.id,readerVersion:r?.scannerVersion||0};
}
async function selectAccount(c,j,guard){
 const tabs=await candidates(c.key);if(!tabs.length)throw waiting('No eligible SpicyChat tab is open.','no-tab');
 const observations={ready:0,unavailable:0,mismatch:0,oldReader:0};
 for(const t of tabs){await guard();try{const a=await qualify(t,c,j,guard);if(!a){observations.unavailable++;continue;}observations.ready++;if(!c.key||a.key===c.key){await put(RECEIPT,{key:a.key,tab:a.tab,label:a.label,checkedAt:Date.now()});if(a.readerVersion!==2&&Object.keys(j.tasks||{}).some(t=>['inventory','favorites','collections'].includes(t))){observations.oldReader++;continue;}return a;}observations.mismatch++;}catch(e){if(e.scanPause||/HTTP (429|5\d\d)/i.test(e.message))throw e;observations.unavailable++;}}
 throw Object.assign(waiting(observations.oldReader?'Account verified; the matching native tab still has an older scanner reader. Reload one SpicyChat tab after installing the update.':observations.mismatch?'Open tabs were verified, but none match the enrolled account.':'Scan is waiting for an eligible native reader (a tab may be busy, paused, or have an outdated bridge). Account connection is checked separately.','reader-unavailable'),{observations});
}
async function inventory(j,read,guard){
 const k=scoped('dsqScannerInventoryV2',j.key),old=await get(k);let s=old?.jobId===j.id?old:{version:2,jobId:j.id,outer:'',seeds:null,i:0,inner:'',outerSeen:[],innerSeen:[],bots:{},conversations:{},visited:0,finished:false};
 // Persist only compact identities, timestamps and counters. No message text.
 const normalize=(r,b)=>{const id=String(r?.id||'').toLowerCase(),bot=String(r?.character_id||b||'').toLowerCase();if(!uuid(id)||!uuid(bot)||(b&&b!==bot))throw Error('Invalid conversation identity');return {...r,id,character_id:bot};};
 const setting=await chrome.storage.local.get(['settings','dsSettingV1:enablePersonaChatHistory']);
 const collectPersona=(setting['dsSettingV1:enablePersonaChatHistory']??setting.settings?.enablePersonaChatHistory)===true;
 // Keep previously confirmed associations even if a new run is interrupted.
 if(collectPersona&&!s.personaRows)s.personaRows=old?.personaRows&&typeof old.personaRows==='object'?old.personaRows:{};
 if(!collectPersona&&old?.personaRows&&!s.personaRows)s.personaRows=old.personaRows;
 let personaRowCount=Object.keys(s.personaRows||{}).length;
 const save=async()=>{s.checkedAt=Date.now();await put(k,s);await progress(j,'inventory',{done:s.visited,bots:Object.keys(s.bots).length,note:s.finished?'Native inventory complete':'Conversation identities discovered; message contents not read'});};
 const pageBudget=j.manual?12:5;let slicePages=0;while(!s.finished&&slicePages<pageBudget){await guard();
  if(!s.seeds){slicePages++;const r=await read('list',{cursor:s.outer});if(!Array.isArray(r.rows)||r.rows.length>100)throw Error('Invalid conversation inventory page');s.seeds=r.rows.map(r=>normalize(r));s.i=0;if(!s.seeds.length){s.finished=true;break;}await save();}
  if(s.i>=s.seeds.length){if(s.seeds.length<100){s.finished=true;break;}const next=s.seeds.at(-1).character_id;if(next===s.outer||s.outerSeen.includes(next))throw Error('Conversation inventory cursor repeated');s.outerSeen.push(next);s.outer=next;s.seeds=null;await save();continue;}
  const seed=s.seeds[s.i],bot=seed.character_id;
  if(s.bots[bot]?.complete){s.i++;s.inner='';s.innerSeen=[];await save();continue;}
  let entry=s.bots[bot]||{id:bot,conversationCount:0,userMessageCount:0,userCountKnown:0,confirmedUse:0,name:seed.botName||'',title:seed.botTitle||'',avatar:seed.botAvatar||'',complete:false};
  if(slicePages>=pageBudget)break;slicePages++;const r=await read('list',{botId:bot,cursor:s.inner});if(!Array.isArray(r.rows)||r.rows.length>100)throw Error('Invalid per-chatbot conversation list');
  for(const raw of r.rows){const row=normalize(raw,bot);if(s.conversations[row.id]&&s.conversations[row.id]!==bot)throw Error('Conversation identity conflict');if(collectPersona){
      const at=Date.now(),oldRow=s.personaRows[row.id],pid=uuid(row.user_persona_id)?row.user_persona_id.toLowerCase():null;
      if((!oldRow||oldRow.bot===bot)&&(oldRow||personaRowCount<50000)){
        const obs=new Map((oldRow?.observedPersonas||[]).filter(v=>uuid(v?.id)&&Number.isSafeInteger(v.at)).map(v=>[v.id,v.at]));
        if(pid)obs.set(pid,at);
        const observedPersonas=[...obs].map(([id,at])=>({id,at})).sort((a,b)=>b.at-a.at||a.id.localeCompare(b.id)).slice(0,32);
        const count=row.num_messages??row.message_count;const n=count!==null&&count!==undefined&&count!==''&&Number.isSafeInteger(Number(count))&&Number(count)>=0?Number(count):null;
        if(!oldRow)personaRowCount++;
        s.personaRows[row.id]={bot,conversation:row.id,at,persona:pid,observedPersonas,latestConfirmed:observedPersonas[0]&&observedPersonas[0].at!==observedPersonas[1]?.at?observedPersonas[0]:null,source:'native-list',name:row.botName||oldRow?.name||'',title:row.botTitle||oldRow?.title||'',lastAt:row.updatedAt||oldRow?.lastAt||null,messageCount:n??oldRow?.messageCount??null};
      }
    }
    if(s.conversations[row.id])continue;
    if(s.visited>=50000)throw Error('Inventory safety cap reached (50,000 conversation IDs)');s.conversations[row.id]=bot;s.visited++;entry.conversationCount++;
    if(Number.isSafeInteger(row.userMessageCount)&&row.userMessageCount>=0){entry.userCountKnown++;entry.userMessageCount=Math.max(entry.userMessageCount,row.userMessageCount);if(row.userMessageCount>0)entry.confirmedUse++;}
    else if(row.hasConfirmedUserMessage===true){entry.confirmedUse++;entry.userMessageCount=Math.max(entry.userMessageCount,1);}
    if(uuid(row.user_persona_id)){
      const id=row.user_persona_id.toLowerCase(),n=Number.isSafeInteger(row.userMessageCount)&&row.userMessageCount>0?row.userMessageCount:row.hasConfirmedUserMessage===true?1:0;
      if(n>0){entry.personaUse||={};if(Object.hasOwn(entry.personaUse,id)||Object.keys(entry.personaUse).length<100)entry.personaUse[id]=Math.max(entry.personaUse[id]||0,n);}
    }
    entry.name||=row.botName||'';entry.title||=row.botTitle||'';entry.avatar||=row.botAvatar||'';if(row.updatedAt&&String(row.updatedAt)>String(entry.lastActivity||''))entry.lastActivity=String(row.updatedAt).slice(0,80);
  }
  s.bots[bot]=entry;
  if(r.rows.length<100){if(s.conversations[seed.id]!==bot)throw Error('Known conversation missing from native per-chatbot list');entry.complete=true;s.i++;s.inner='';s.innerSeen=[];}
  else {const next=normalize(r.rows.at(-1),bot).id;if(next===s.inner||s.innerSeen.includes(next))throw Error('Conversation cursor repeated');s.innerSeen.push(next);s.inner=next;}
  await save();
 }
 await save();setTask(j,'inventory',{state:s.finished?'complete':'pending',done:s.visited,total:s.finished?s.visited:null,bots:Object.keys(s.bots).length,note:s.finished?'Verified conversation inventory; user counts only where native evidence exists.':'Inventory checkpoint saved; more pages pending.'});return s;
}
async function favorites(j,read,guard){
 const k=scoped('dsqScannerFavoritesWorkV2',j.key);let s=await get(k);if(s?.jobId!==j.id)s={jobId:j.id,ids:[],cursor:'',seen:[]};
 for(let pages=0;pages<3;pages++){await guard();const r=await read('favoritePage',{cursor:s.cursor});const page=idsOf(r.ids,2000),seen=new Set(s.ids);if(page.some(id=>seen.has(id)))throw Error('Favorites pagination repeated');s.ids.push(...page);if(s.ids.length>150000)throw Error('Favorites safety cap reached');
   if(r.terminal===true){const target=scoped('dsqIdleFavoritesV1',j.key),prior=await get(target),ids=s.ids.sort();await put(target,{version:1,ids,checkedAt:Date.now(),previous:prior?.ids?.join(',')===ids.join(',')?prior.previous||[]:prior?.ids?[{ids:prior.ids,checkedAt:prior.checkedAt},...(prior.previous||[])].slice(0,2):[]});setTask(j,'favorites',{state:'complete',done:ids.length,total:ids.length});return;}
   if(!r.cursorAvailable||typeof r.cursor!=='string'||!r.cursor||s.seen.includes(r.cursor)){await put(k,s);setTask(j,'favorites',{state:'partial',done:s.ids.length,note:'Native continuation encoding unavailable; previous verified snapshot preserved.'});return;}
   s.seen.push(r.cursor);s.cursor=r.cursor;await put(k,s);await progress(j,'favorites',{done:s.ids.length});
 }
 setTask(j,'favorites',{state:'pending',done:s.ids.length,note:'Favorites pagination checkpointed.'});
}
async function collections(j,read,guard){
 const k=scoped('dsqScannerCollectionsV2',j.key),work=scoped('dsqScannerCollectionsWorkV2',j.key);let s=await get(work);
 if(s?.jobId!==j.id){const r=await read('collections');if(!Array.isArray(r.rows)||r.rows.some(x=>!uuid(x.id)||!Number.isSafeInteger(x.itemCount)||x.itemCount<0))throw Error('Invalid collection list');s={version:2,jobId:j.id,rows:r.rows,index:0};await put(work,s);}
 let pages=0;while(s.index<s.rows.length&&pages++<4){await guard();const c=s.rows[s.index];try{const r=await read('collectionMembers',{collectionId:c.id});const ids=idsOf(r.ids);if(ids.length===c.itemCount){c.ids=ids;c.verified=true;}else c.verified=false;}catch(e){if(e.scanPause||/HTTP (401|403|429|5\d\d)/i.test(e.message))throw e;c.verified=false;c.note='Membership unavailable';}
  s.index++;await put(work,s);await progress(j,'collections',{done:s.index,total:s.rows.length,verified:s.rows.filter(c=>c.verified).length});
 }
 if(s.index<s.rows.length){setTask(j,'collections',{state:'pending',done:s.index,total:s.rows.length,note:'Collection membership checkpointed.'});return;}
 const complete=s.rows.every(c=>c.verified),prior=await get(k);if(complete||!prior?.complete)await put(k,{version:2,checkedAt:Date.now(),complete,rows:s.rows});setTask(j,'collections',{state:complete?'complete':'partial',done:s.rows.filter(c=>c.verified).length,total:s.rows.length,note:complete?'Verified memberships':'Some memberships could not be verified; prior complete snapshot retained.'});
}
async function local(j,guard){
 await guard();const reviewKey=scoped('dsqPrivateReviewsV1',j.key),data=await chrome.storage.local.get([reviewKey,'blockedBots','openedChatMeta','laterBots','favoriteBots']);
 const reviews=Object.values(data[reviewKey]?.records||{}).filter(r=>r?.kind==='chatbot'&&uuid(r.id)),blocks=data.blockedBots,ids=Array.isArray(blocks)?blocks:Array.isArray(blocks?.ids)?blocks.ids:[];
 const explicit=ids.filter(id=>blocks?.meta?.[id]?.manualBlocked===true).length;
 const localCounts={reviews:reviews.length,blockedBrowserWide:ids.length,explicitManualBlocks:explicit,laterBrowserWide:Array.isArray(data.laterBots?.ids)?data.laterBots.ids.length:0,openedBrowserWide:Object.keys(data.openedChatMeta||{}).length};
 await put(scoped('dsqScannerLocalEvidenceV2',j.key),{version:2,checkedAt:Date.now(),...localCounts});setTask(j,'local',{state:'complete',done:reviews.length,note:reviews.length+' private chatbot reviews; '+ids.length+' browser-wide blocked IDs ('+explicit+' explicitly manual). No unrelated negative learning.'});
}
async function metadata(j,guard,request){
 const k=scoped('dsqScannerMetadataV2',j.key),inv=await get(scoped('dsqScannerInventoryV2',j.key)),fav=await get(scoped('dsqIdleFavoritesV1',j.key)),coll=await get(scoped('dsqScannerCollectionsV2',j.key)),reviews=await get(scoped('dsqPrivateReviewsV1',j.key));
 let s=await get(k);if(!s||s.version!==2)s={version:2,rows:{},unavailable:{}};
 if(s.jobId!==j.id){s.jobId=j.id;s.index=0;s.ids=[...new Set([...Object.keys(inv?.bots||{}),...Object.values(reviews?.records||{}).filter(r=>r?.kind==='chatbot').map(r=>r.id),...(fav?.ids||[]),...(coll?.rows||[]).flatMap(c=>c.verified?c.ids:[])].filter(uuid).map(id=>id.toLowerCase()))];s.ids.sort((a,b)=>Number(!!s.rows[a]&&Date.now()-s.rows[a].nativeVerifiedAt<7*86400000||Date.now()-(s.unavailable[a]||0)<86400000)-Number(!!s.rows[b]&&Date.now()-s.rows[b].nativeVerifiedAt<7*86400000||Date.now()-(s.unavailable[b]||0)<86400000));s.cacheHits=0;s.found=0;}
 const cap=s.ids.length;
 let batches=0;while(s.index<cap&&batches++<3){await guard();const batch=s.ids.slice(s.index,Math.min(s.index+20,cap)),missing=batch.filter(id=>(!s.rows[id]||Date.now()-s.rows[id].nativeVerifiedAt>=7*86400000)&&Date.now()-(s.unavailable[id]||0)>=86400000);s.cacheHits+=batch.length-missing.length;
   if(missing.length){const rows=await request(()=>dsqArchiveRecommendNativeVerify(missing));const matches=new Set(rows.map(r=>r.id));for(const row of rows)s.rows[row.id]=row;for(const id of missing)if(!matches.has(id))s.unavailable[id]=Date.now();s.found+=rows.length;}
   s.index+=batch.length;s.checkedAt=Date.now();await put(k,s);await progress(j,'metadata',{done:s.index,total:s.ids.length,cacheHits:s.cacheHits,found:s.found});
 }
 s.checkedAt=Date.now();await put(k,s);if(s.index<cap){setTask(j,'metadata',{state:'pending',done:s.index,total:s.ids.length,note:'Metadata checkpoint saved.'});return;}setTask(j,'metadata',{state:cap===s.ids.length?'complete':'partial',done:cap,total:s.ids.length,note:'Public metadata checked; missing/private rows remain unknown.',cacheHits:s.cacheHits,found:s.found});
}
function mergePersonaUse(a,b){const out={};for(const source of [a,b])for(const [id,n] of Object.entries(source||{}))if(uuid(id)&&Number.isSafeInteger(n)&&n>0&&(Object.hasOwn(out,id)||Object.keys(out).length<100))out[id]=Math.max(out[id]||0,n);return out;}
async function publishInventoryUsage(key){
 const inv=await get(scoped('dsqScannerInventoryV2',key));if(!inv)return;
 const meta=await get(scoped('dsqScannerMetadataV2',key)),usageKey=scoped('dsqForYouUsageV1',key),prior=await get(usageKey);if(prior?.inventoryCheckedAt===inv.checkedAt&&prior?.metadataCheckedAt===(meta?.checkedAt||0))return;const map=new Map((prior?.bots||[]).filter(r=>uuid(r.id)).map(r=>[r.id,r]));
 for(const r of Object.values(inv.bots||{})){const old=map.get(r.id)||{},m=meta?.rows?.[r.id]||{};map.set(r.id,{...old,id:r.id,name:m.name||r.name||old.name,title:m.title||r.title||old.title,creator:m.creator||old.creator,tags:m.tags||old.tags,userMessageCount:Math.max(old.userMessageCount||0,r.userMessageCount||0),conversationCount:r.conversationCount,confirmedUse:r.confirmedUse,personaUse:mergePersonaUse(old.personaUse,r.personaUse),usageEvidence:'native inventory lower bound'});}
 await put(usageKey,{version:1,checkedAt:Date.now(),complete:inv.finished===true,inventoryCheckedAt:inv.checkedAt,metadataCheckedAt:meta?.checkedAt||0,rows:inv.visited||0,bots:[...map.values()]});
}
async function publishUsage(key,guard){
 const inv=await get(scoped('dsqScannerInventoryV2',key)),metadata=await get(scoped('dsqScannerMetadataV2',key)),usageKey=scoped('dsqForYouUsageV1',key),old=await get(usageKey),map=new Map();
 for(const r of old?.bots||[])if(uuid(r.id))map.set(r.id,r);
 for(const r of Object.values(inv?.bots||{})){if(!uuid(r.id))continue;const meta=metadata?.rows?.[r.id]||{},prior=map.get(r.id)||{};map.set(r.id,{...prior,id:r.id,name:meta.name||r.name||prior.name,title:meta.title||r.title||prior.title,tags:meta.tags||prior.tags||[],creator:meta.creator||prior.creator||'',userMessageCount:Math.max(prior.userMessageCount||0,r.userMessageCount||0),conversationCount:r.conversationCount,confirmedUse:r.confirmedUse,personaUse:mergePersonaUse(prior.personaUse,r.personaUse),usageEvidence:'native-inventory lower bound'});}
 let store;try{store=await DSQYourStatsStorage.open({enabled:true,accountKey:key});let after=null;for(let i=0;i<100;i++){await guard();const page=await store.page({after,limit:64});for(const row of page.rows){const snap=row.complete;if(!snap||snap.attribution!=='verified-native'||!uuid(snap.botId))continue;const prev=map.get(snap.botId)||{id:snap.botId},n=Number(snap.totals?.user);if(!Number.isSafeInteger(n)||n<0)continue;map.set(snap.botId,{...prev,name:snap.botName||prev.name,title:snap.botTitle||prev.title,userMessageCount:Math.max(prev.userMessageCount||0,n)});}after=page.next;if(!after)break;}}catch(e){if(e.scanPause)throw e;}finally{store?.close();}
 await guard();await put(usageKey,{version:1,checkedAt:Date.now(),complete:inv?.finished===true,rows:inv?.visited||0,bots:[...map.values()]});
}
async function history(j,read,guard){
 const k=scoped('dsqIdleScanV1',j.key);let s=await get(k);if(!s||s.finished)s=DSQYourStatsScan.initial();
 const store=await DSQYourStatsStorage.open({enabled:true,accountKey:j.key});
 try{await DSQYourStatsScan.scan({state:s,read,store,storage:DSQYourStatsStorage,check:()=>{if(interrupt)throw waiting('Scan paused');},maxBots:3,checkpoint:async state=>{if(state.finished)state.finishedAt=Date.now();await put(k,state);await progress(j,'history',{done:state.visited,bots:state.bots,stored:state.stored,skipped:state.skipped});}});}
 finally{store.close();}
 if(s.finished)setTask(j,'history',{state:'complete',done:s.visited,total:s.visited,note:'Verified full histories recovered'});
 else throw waiting('History slice checkpointed; continuing next scheduled slice.','slice');
}
async function tick(){
 if(running)return;running=true;interrupt=false;let j=null,tab=null;
 try{
  if(await receiverOnly())return;
  let c=await get(CONFIG);j=await get(JOB);
  if(c&&automatic(c)&&!valid(c.key)&&await allowed(c,false)){
   const receipt=await get(RECEIPT),tabs=await candidates(receipt?.key),active=tabs.filter(t=>t.active);
   // A verified scope from Home need not contain a tab ID. Confirm it against live readers.
   // Without a verified scope, never guess between multiple active accounts.
   const choices=valid(receipt?.key)?tabs.slice(0,4):active.length===1?active:tabs.length===1?tabs:[];
   for(const candidate of choices){const probe={requests:0};const a=await qualify(candidate,{...c,key:receipt?.key},probe,async()=>{if(!await allowed(c,false)||await researchBusy())throw waiting('Account enrollment deferred.');}).catch(e=>{if(e.scanPause||/HTTP (429|5\d\d)/i.test(e.message))throw e;return null;});if(a&&(!valid(receipt?.key)||a.key===receipt.key)){const current=await get(CONFIG);if(current&&!valid(current.key)&&automatic(current)){c={...current,key:a.key};await put(CONFIG,c);await put(RECEIPT,{key:a.key,tab:a.tab,label:a.label,checkedAt:Date.now()});return;}}}
  }
  if(j&&valid(c?.key)&&j.key!==c.key)j=null;
  if(j&&['paused','cancelled'].includes(j.phase))return;
  if(!j||['finished','failed'].includes(j.phase)){
    if(!automatic(c)||!valid(c?.key)||!await allowed(c,false)||j?.completedAt&&Date.now()-j.completedAt<6*3600000)return;
    j=job(c.key,selected(c),false);await persist(j,true);
  }
  if(!valid(j.key)){await report(j,'waiting','Choose or detect a verified account.');return;}
  if(j.retryAt>Date.now()||j.nextSliceAt>Date.now())return;
  if(j.tasks.favorites?.state==='partial'&&/continuation encoding unavailable/i.test(j.tasks.favorites.note||'')&&!j.favoriteRepairV3){j.favoriteRepairV3=true;await put(scoped('dsqScannerFavoritesWorkV2',j.key),null);setTask(j,'favorites',{state:'pending',done:0,note:'Retrying Favorites with corrected native pagination'});await persist(j);}
  if(!await allowed(c,j.manual)){j.phase='waiting';await persist(j);await report(j,'waiting',automatic(c)?'Waiting for the configured idle/resource window.':'Automatic scanning disabled.');return;}
  const started=Date.now(),maxRequests=mode(c)==='custom'?Math.max(4,Math.min(24,Number(c.requestBudget)||12)):mode(c)==='background'&&!j.manual?6:24;let requests=0;
  const guard=async()=>{const latest=await get(CONFIG),current=await get(JOB);if(current?.id!==j.id||['paused','cancelled'].includes(current.phase)||latest?.key!==j.key||!await allowed(latest,j.manual))throw waiting('Scan paused or account/configuration changed.');if(Date.now()-started>85000||requests>=maxRequests)throw waiting('Slice budget reached; checkpoint saved.','slice');if(await researchBusy())throw waiting('Research Export is active; scanner deferred.','busy');};
  const request=async fn=>{await guard();if(requests)await sleep(j.manual?1000:1800);await guard();requests++;j.requests++;return fn();};
  if(!navigator.locks?.request)throw waiting('Shared account lock unavailable.');
  await navigator.locks.request('dsq-your-stats:'+j.key,{ifAvailable:true},async lock=>{
    if(!lock)throw waiting('Your Stats or another scan is using this account.','busy');
    j.phase='running';await persist(j);j.nextSliceAt=0;await report(j,'running','Verifying scanner reader…');
    const a=await selectAccount({...c,key:j.key},j,guard);tab=a.tab;dsqIdleStatsProtectedTabs.add(tab);
    const read=async(action,extra={})=>{const r=await request(()=>native(tab,action,{...extra,accountId:a.id,manual:j.manual===true}));if(!r?.ok){const error=r?.error||'Native read unavailable';if(/generation|foreground|paused|busy|already running|Research Export|session|account changed|bridge not ready/i.test(error))throw waiting(error,'reader');throw Error(error);}return r;};
    const handlers={inventory:()=>inventory(j,read,guard),favorites:()=>favorites(j,read,guard),collections:()=>collections(j,read,guard),local:()=>local(j,guard),metadata:()=>metadata(j,guard,request),history:()=>history(j,read,guard)};
    for(const t of ['local','favorites','collections','inventory','metadata','history']){if(!j.tasks[t]||['complete','partial','error'].includes(j.tasks[t].state))continue;
      if(t==='metadata'&&['inventory','favorites','collections'].some(k=>j.tasks[k]&&['pending','running'].includes(j.tasks[k].state)))continue;
      if(t==='history'&&LIGHT.some(k=>j.tasks[k]&&['pending','running'].includes(j.tasks[k].state)))continue;
      await progress(j,t,{state:'running'});
      try{await handlers[t]();await persist(j);if(t==='history')await publishUsage(j.key,guard);}
      catch(e){if(e.scanPause||/HTTP (401|403|429|5\d\d)/i.test(e.message))throw e;setTask(j,t,{state:'error',note:String(e.message||e).slice(0,160)});await persist(j);}
    }
    if(Object.values(j.tasks).some(t=>['pending','running'].includes(t.state))){j.phase='waiting';j.nextSliceAt=Date.now()+(j.manual?1500:60000);await persist(j);await report(j,'waiting',j.manual?'Checkpoint saved; continuing automatically in a moment.':'Checkpoint saved; next background slice scheduled.',{nextSliceAt:j.nextSliceAt});return;}
    j.phase='finished';j.completedAt=Date.now();await persist(j);const incomplete=Object.values(j.tasks).some(t=>t.state!=='complete');await report(j,'finished',incomplete?'Scan finished with partial/unavailable tasks. See details.':'All selected scan tasks completed.');
  });
 }catch(e){if(j){const latest=await get(JOB);if(latest?.id===j.id&&!['paused','cancelled'].includes(latest.phase)){j.phase='waiting';const throttled=/HTTP (429|5\d\d)/.test(e.message);j.retryCount=throttled?Math.min(6,(j.retryCount||0)+1):0;j.retryAt=throttled?Date.now()+Math.min(3600000,60000*2**(j.retryCount-1)):/HTTP (401|403)/.test(e.message)?Date.now()+120000:0;j.nextSliceAt=Date.now()+(e.code==='slice'?1500:10000);await persist(j);await report(j,'waiting',String(e.message||e).slice(0,200),{reason:e.code||'read-error',observations:e.observations||null,retryAt:j.retryAt});}}}
 finally{if(tab!==null)dsqIdleStatsProtectedTabs.delete(tab);if(j?.key&&valid(j.key)&&(j.tasks?.inventory||j.tasks?.metadata)&&!interrupt){const cfg=await get(CONFIG).catch(()=>null);if(cfg?.key===j.key)await publishInventoryUsage(j.key).catch(()=>{});}running=false;await configure().catch(()=>{});}
}
async function command(cmd){
 if(!cmd||typeof cmd.id!=='string'||!valid(cmd.key))return;
 if(['run','resume'].includes(cmd.type)&&await receiverOnly()){const current=await get(JOB);await report(current||{key:cmd.key},'paused','This device is receive-only or disabled. Change its preset in Account & Sync to scan.');return;}const c=await get(CONFIG);if(c?.key!==cmd.key)return;
 const prior=await get(JOB);
 if(cmd.type==='run'){
  const tasks=TASKS.filter(t=>Array.isArray(cmd.tasks)&&cmd.tasks.includes(t));if(!tasks.length)return;
  if(prior?.key===cmd.key&&['running','queued','waiting','paused'].includes(prior.phase)){if(!prior.manual&&['queued','waiting'].includes(prior.phase)){prior.manual=true;for(const t of tasks)prior.tasks[t]||={state:'pending',done:0,total:null};prior.phase='queued';await persist(prior);await report(prior,'queued','Existing automatic scan promoted to a manual run.');await configure();void tick();return;}await report(prior,prior.phase,'A scan already exists. Resume or cancel it before starting another.');return;}
  const j=job(cmd.key,tasks,true);await persist(j,true);await report(j,'queued','Manual scan queued.');await configure();void tick();return;
 }
 if(!prior||prior.key!==cmd.key)return;
 if(cmd.type==='pause'){interrupt=true;prior.phase='paused';await persist(prior);await report(prior,'paused','Scan paused. Checkpoints retained.');}
 if(cmd.type==='cancel'){interrupt=true;prior.phase='cancelled';await persist(prior);await report(prior,'cancelled','Scan cancelled. Completed data retained.');}
 if(cmd.type==='resume'&&['paused','waiting','cancelled'].includes(prior.phase)){prior.phase='queued';prior.retryAt=0;prior.nextSliceAt=0;await persist(prior);await report(prior,'queued','Scan resumed.');}
 await configure();if(cmd.type==='resume')void tick();
}
chrome.storage.onChanged.addListener((changes,area)=>{if(area!=='local')return;if(changes[DEVICE_ROLE]){const role=changes[DEVICE_ROLE].newValue?.role;interrupt=['receiver','off'].includes(role);void configure().then(()=>{if(!interrupt)void tick();}).catch(()=>{});}if(changes[CONFIG]){if(changes[CONFIG].oldValue?.key!==changes[CONFIG].newValue?.key)interrupt=true;void configure().catch(()=>{});}if(changes[COMMAND]?.newValue)void command(changes[COMMAND].newValue).catch(()=>{});});
chrome.runtime.onStartup.addListener(()=>void configure().then(tick).catch(()=>{}));chrome.runtime.onInstalled.addListener(()=>void configure().then(tick).catch(()=>{}));
chrome.permissions.onRemoved.addListener(p=>{if(p.permissions?.includes('idle')){interrupt=true;void configure().catch(()=>{});}});
if(chrome.idle?.onStateChanged)chrome.idle.onStateChanged.addListener(s=>{if(s==='idle')void tick();});
chrome.alarms.onAlarm.addListener(a=>{if(a.name===ALARM)void tick();});
void configure().catch(()=>{});
})();
