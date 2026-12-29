/* Shared scanner: account-pinned, read-only, bounded work and durable checkpoints. */
(()=>{'use strict';
const ALARM='dsq-idle-read-v1',CONFIG='dsqIdleReadConfigV1',STATUS='dsqIdleReadStatusV1',COMMAND='dsqSharedScannerCommandV2',JOB='dsqSharedScannerJobV2',RECEIPT='dsqScannerVerifiedSessionV1';
const DEVICE_ROLE='dsqScannerSyncConfigV1';
const TASKS=['inventory','favorites','collections','local','metadata','history'], LIGHT=TASKS.slice(0,5),QUICK=['local','favorites'];
const done=t=>!t||['complete','partial','error'].includes(t.state);
const taskLabel=t=>({local:'reviews',history:'deep-history'}[t]||t);
let runOrdinal=0,traceJob=null,traceSlice=0,traceRequest=0,traceStart=0;
const diag=(type,meta={})=>{try{qolBackgroundTrace(type,'shared-scanner',{scannerSchema:1,runOrdinal,...meta});}catch{}};
const safeAttempt=x=>({endpointClass:['inventory','favorites','collections','history','account','other'].includes(x?.endpointClass)?x.endpointClass:'other',outcome:['ok','failed','retry'].includes(x?.outcome)?x.outcome:'unavailable',status:Number.isInteger(x?.status)&&x.status>=0&&x.status<=599?x.status:0,requestMs:Math.max(0,Number(x?.requestMs)||0),bytes:Math.max(0,Number(x?.bytes)||0)});
const counts=j=>({requests:j?.requests||0,completed:Object.values(j?.tasks||{}).filter(t=>t.state==='complete').length,pending:Object.values(j?.tasks||{}).filter(t=>!done(t)).length});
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
async function allowed(c,manual,deviceRole){
 if(interrupt)return false;
 const receiveOnly=deviceRole===undefined?await receiverOnly():['receiver','off'].includes(deviceRole);
 if(interrupt||receiveOnly)return false;if(manual)return true;
 if(!automatic(c)||!await chrome.permissions.contains({permissions:['idle']}))return false;
 if(mode(c)==='background')return (await chrome.idle.queryState(60))!=='locked';
 const seconds=mode(c)==='custom'?Math.max(60,Math.min(3600,Number(c.idleMinutes||30)*60)):1800;
 return await chrome.idle.queryState(seconds)==='idle';
}
async function configure(){
 if(await receiverOnly()){if(nextTimer!==null){clearTimeout(nextTimer);nextTimer=null;}await chrome.alarms.clear(ALARM);return;}
 const snapshot=await chrome.storage.local.get([CONFIG,JOB]),c=snapshot[CONFIG],j=snapshot[JOB],active=j&&['queued','running','waiting'].includes(j.phase);
 if(automatic(c)||active){const period=active?1:5;const alarm=await chrome.alarms.get?.(ALARM);if(!alarm||alarm.periodInMinutes!==period)await chrome.alarms.create(ALARM,{periodInMinutes:period,delayInMinutes:1});}
 else await chrome.alarms.clear(ALARM);
 if(nextTimer!==null){clearTimeout(nextTimer);nextTimer=null;}
 if(active&&j.manual&&!running){const delay=Math.max(j.retryAt-Date.now()||0,j.nextSliceAt-Date.now()||0,1500);if(delay<=60000)nextTimer=setTimeout(()=>{nextTimer=null;void tick();},delay);}
}
function describe(j,state,message,extra={}){return {version:2,key:j?.key||null,jobId:j?.id||null,state,message,at:Date.now(),tasks:j?.tasks||{},requests:j?.requests||0,...extra};}
async function report(j,state,message,extra){await put(STATUS,describe(j,state,message,extra));try{qolBackgroundTrace('shared-scanner-'+state,'shared-scanner',{requests:j?.requests||0,completed:Object.values(j?.tasks||{}).filter(t=>t.state==='complete').length,pending:Object.values(j?.tasks||{}).filter(t=>['pending','running'].includes(t.state)).length});}catch{}}
function job(key,tasks,manual,plan='selected'){return {version:2,id:crypto.randomUUID(),key,manual,plan,phase:'queued',createdAt:Date.now(),requests:0,tasks:Object.fromEntries(tasks.map(t=>[t,{state:'pending',done:0,total:null}]))};}
async function persist(j,replace=false){const current=await get(JOB);if(current&&current.id!==j.id&&!replace)throw waiting('Another account or scan replaced this job.');if(current?.id===j.id&&['paused','cancelled'].includes(current.phase)&&j.phase==='running')throw waiting('Scan interrupted by user.');j.updatedAt=Date.now();await put(JOB,j);}
function setTask(j,t,patch){Object.assign(j.tasks[t],patch);}
async function progress(j,t,patch){const at=Date.now();setTask(j,t,patch);await persist(j);diag('scanner-checkpoint-end',{task:taskLabel(t),outcome:'ok',checkpointMs:Date.now()-at});await report(j,'running','Scanning '+t.replace('local','local reviews and blocking evidence')+'…',{task:t});}
function idsOf(ids,limit=150000){if(!Array.isArray(ids)||ids.length>limit||ids.some(x=>!uuid(x)))throw Error('Unverified ID list');const out=ids.map(x=>x.toLowerCase());if(new Set(out).size!==out.length)throw Error('Duplicate native IDs');return out;}
async function qualify(tab,c,j,guard){
 const receipt=await get(RECEIPT);
 const r=await tabsSendMessageWithTimeout(tab.id,{type:'DSQ_YOUR_STATS_IDLE_NATIVE',action:'ready',manual:j.manual===true},2000);
 if(!r?.ready&&!(receipt?.key===c.key&&receipt.tab===tab.id&&Date.now()-receipt.checkedAt<600000))return null;
 await guard();const cached=await native(tab.id,'cachedAccount',{manual:j.manual===true}).catch(()=>null);let a=cached;diag('scanner-account-evidence',{outcome:cached?.ok?'cached':'native-verification-required'});if(!a?.ok){j.requests++;a=await native(tab.id,'account',{manual:j.manual===true});for(const x of a?.scannerAttempts||[])diag('scanner-request-end',{sliceOrdinal:traceSlice,requestOrdinal:++traceRequest,task:'account-verification',endpointClass:'account',...safeAttempt(x)});}if(!a?.ok)return null;const key=await DSQYourStatsResearch.accountKey(a.id);
 return {key,id:a.id,label:String(a.username||'SpicyChat account').slice(0,80),tab:tab.id,readerVersion:r?.scannerVersion||0};
}
async function selectAccount(c,j,guard){
 const tabs=await candidates(c.key);if(!tabs.length)throw waiting('No eligible SpicyChat tab is open.','no-tab');
 const observations={ready:0,unavailable:0,mismatch:0,oldReader:0};
 for(const t of tabs){await guard();try{const a=await qualify(t,c,j,guard);if(!a){observations.unavailable++;continue;}observations.ready++;if(!c.key||a.key===c.key){await put(RECEIPT,{key:a.key,tab:a.tab,label:a.label,checkedAt:Date.now()});if(a.readerVersion!==2&&Object.keys(j.tasks||{}).some(t=>['inventory','favorites','collections'].includes(t))){observations.oldReader++;continue;}return a;}observations.mismatch++;}catch(e){if(e.scanPause||/HTTP (429|5\d\d)/i.test(e.message))throw e;observations.unavailable++;}}
 throw Object.assign(waiting(observations.oldReader?'Account verified; the matching native tab still has an older scanner reader. Reload one SpicyChat tab after installing the update.':observations.mismatch?'Open tabs were verified, but none match the enrolled account.':'Scan is waiting for an eligible native reader (a tab may be busy, paused, or have an outdated bridge). Account connection is checked separately.','reader-unavailable'),{observations});
}
async function inventory(j,read,guard,pageBudget=12){
 const k=scoped('dsqScannerInventoryV2',j.key),old=await get(k);let s=old?.jobId===j.id?old:{version:2,jobId:j.id,outer:'',seeds:null,i:0,inner:'',outerSeen:[],innerSeen:[],bots:{},conversations:{},visited:0,finished:false};
 // On a new inventory pass, retain recently verified per-bot lists only
 // when the outer seed's explicit head, activity, count and Persona match.
 // A full per-bot refresh is forced after the freshness window even if its
 // latest conversation did not change. Hidden older changes can lag until then.
 const signature=r=>{const count=r.num_messages??r.message_count;
   return uuid(r.last_message_id)&&typeof r.updatedAt==='string'&&r.updatedAt&&count!==null&&count!==undefined&&count!==''&&Number.isSafeInteger(Number(count))&&Number(count)>=0&&(r.user_persona_id===null||uuid(r.user_persona_id))?JSON.stringify([r.id,r.last_message_id,r.updatedAt,Number(count),r.user_persona_id||null]):null;};
 if(old?.jobId!==j.id&&old?.finished===true){
   const cached={},ttl=j.manual?15*60000:24*3600000,dirty=(await get(scoped('dsqHistoryInvalidationsV1',j.key)))?.rows||{},dirtyBots=new Map();for(const r of Object.values(dirty))if(uuid(r.bot))dirtyBots.set(r.bot,Math.max(dirtyBots.get(r.bot)||0,r.at||0));
   for(const [id,entry] of Object.entries(old.bots||{}))if(entry.complete&&entry.seedSignature&&Number.isFinite(entry.verifiedAt)&&Date.now()-entry.verifiedAt<ttl&&(dirtyBots.get(id)||0)<=entry.verifiedAt)cached[id]={entry,ids:[]};
   for(const [id,bot] of Object.entries(old.conversations||{}))if(cached[bot]&&uuid(id))cached[bot].ids.push(id);
   s.reuse=Object.fromEntries(Object.entries(cached).filter(([,r])=>r.ids.length===r.entry.conversationCount));
   s.historyRows=Object.fromEntries(Object.entries(old.historyRows||{}).filter(([id,r])=>s.reuse[r.character_id]&&old.conversations?.[id]===r.character_id).slice(0,15000));
 }
 s.reusedBots||=0;s.reusedRows||=0;s.historyRows||={};let historyRowCount=Object.keys(s.historyRows).length;
 // Persist only compact identities, timestamps and counters. No message text.
 const normalize=(r,b)=>{const id=String(r?.id||'').toLowerCase(),bot=String(r?.character_id||b||'').toLowerCase();if(!uuid(id)||!uuid(bot)||(b&&b!==bot))throw Error('Invalid conversation identity');return {...r,id,character_id:bot};};
 const setting=await chrome.storage.local.get(['settings','dsSettingV1:enablePersonaChatHistory']);
 const collectPersona=(setting['dsSettingV1:enablePersonaChatHistory']??setting.settings?.enablePersonaChatHistory)===true;
 // Keep previously confirmed associations even if a new run is interrupted.
 if(collectPersona&&!s.personaRows)s.personaRows=old?.personaRows&&typeof old.personaRows==='object'?old.personaRows:{};
 if(!collectPersona&&old?.personaRows&&!s.personaRows)s.personaRows=old.personaRows;
 let personaRowCount=Object.keys(s.personaRows||{}).length;
 let sinceSave=0,lastSave=Date.now(),lastSavedRows=s.visited;
 const save=async(force=false)=>{if(!force&&++sinceSave<3&&Date.now()-lastSave<2000)return;sinceSave=0;lastSave=Date.now();s.checkedAt=lastSave;const at=Date.now();await put(k,s);diag('scanner-checkpoint-end',{task:'inventory',outcome:'ok',checkpointMs:Date.now()-at,changedRecords:Math.max(0,s.visited-lastSavedRows)});lastSavedRows=s.visited;await progress(j,'inventory',{done:s.visited,bots:Object.keys(s.bots).length,reusedBots:s.reusedBots,reusedRows:s.reusedRows,note:s.finished?'Native inventory traversal complete (recent verified lists may be reused)':'Conversation identities discovered; message contents not read'});};
 let slicePages=0;while(!s.finished&&slicePages<pageBudget){try{await guard();}catch(e){if(sinceSave)await save(true);throw e;}
  if(!s.seeds){slicePages++;let r;try{r=await read('list',{cursor:s.outer});}catch(e){if(sinceSave)await save(true);throw e;}if(!Array.isArray(r.rows)||r.rows.length>100)throw Error('Invalid conversation inventory page');s.seeds=r.rows.map(r=>normalize(r));s.i=0;if(!s.seeds.length){s.finished=true;break;}await save();}
  if(s.i>=s.seeds.length){if(s.seeds.length<100){s.finished=true;break;}const next=s.seeds.at(-1).character_id;if(next===s.outer||s.outerSeen.includes(next))throw Error('Conversation inventory cursor repeated');s.outerSeen.push(next);s.outer=next;s.seeds=null;await save();continue;}
  const seed=s.seeds[s.i],bot=seed.character_id;
  if(s.bots[bot]?.complete){s.i++;s.inner='';s.innerSeen=[];continue;}
  const cached=s.reuse?.[bot],seedSignature=signature(seed);
  if(cached&&Date.now()-cached.entry.verifiedAt<(j.manual?15*60000:24*3600000)&&!s.inner&&seedSignature&&cached.entry.seedSignature===seedSignature&&cached.ids.includes(seed.id)&&cached.ids.every(id=>!s.conversations[id])&&s.visited+cached.ids.length<=50000&&(!collectPersona||cached.ids.every(id=>s.personaRows?.[id]?.bot===bot))){
    s.bots[bot]={...cached.entry};for(const id of cached.ids){s.conversations[id]=bot;const r=old?.historyRows?.[id];if(r?.character_id===bot&&historyRowCount<15000&&!s.historyRows[id]){s.historyRows[id]=r;historyRowCount++;}}
    s.visited+=cached.ids.length;s.reusedBots++;s.reusedRows+=cached.ids.length;delete s.reuse[bot];s.i++;s.inner='';s.innerSeen=[];
    diag('scanner-cache-end',{task:'inventory',cacheHits:1,reused:cached.ids.length,cacheMisses:0});await save();continue;
  }
  if(cached)delete s.reuse[bot];
  let entry=s.bots[bot]||{id:bot,conversationCount:0,userMessageCount:0,userCountKnown:0,confirmedUse:0,name:seed.botName||'',title:seed.botTitle||'',avatar:seed.botAvatar||'',complete:false};
  if(slicePages>=pageBudget)break;slicePages++;let r;try{r=await read('list',{botId:bot,cursor:s.inner});}catch(e){if(sinceSave)await save(true);throw e;}if(!Array.isArray(r.rows)||r.rows.length>100)throw Error('Invalid per-chatbot conversation list');
  if(!s.inner){const first=r.rows[0];entry.seedMatches=!!seedSignature&&!!first&&signature(normalize(first,bot))===seedSignature;}
  let duplicates=0;for(const raw of r.rows){const row=normalize(raw,bot);if(s.conversations[row.id]&&s.conversations[row.id]!==bot)throw Error('Conversation identity conflict');if(collectPersona){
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
    if(s.conversations[row.id]){duplicates++;continue;}
    if(s.visited>=50000)throw Error('Inventory safety cap reached (50,000 conversation IDs)');s.conversations[row.id]=bot;s.visited++;entry.conversationCount++;
    if(historyRowCount<15000||s.historyRows[row.id]){if(!s.historyRows[row.id])historyRowCount++;s.historyRows[row.id]={id:row.id,character_id:bot,last_message_id:uuid(row.last_message_id)?row.last_message_id:null,updatedAt:typeof row.updatedAt==='string'?row.updatedAt.slice(0,80):null,num_messages:row.num_messages??row.message_count??null,user_persona_id:uuid(row.user_persona_id)?row.user_persona_id:null,botName:String(row.botName||'').slice(0,200),botTitle:String(row.botTitle||'').slice(0,200)};}

    if(Number.isSafeInteger(row.userMessageCount)&&row.userMessageCount>=0){entry.userCountKnown++;entry.userMessageCount=Math.max(entry.userMessageCount,row.userMessageCount);if(row.userMessageCount>0)entry.confirmedUse++;}
    else if(row.hasConfirmedUserMessage===true){entry.confirmedUse++;entry.userMessageCount=Math.max(entry.userMessageCount,1);}
    if(uuid(row.user_persona_id)){
      const id=row.user_persona_id.toLowerCase(),n=Number.isSafeInteger(row.userMessageCount)&&row.userMessageCount>0?row.userMessageCount:row.hasConfirmedUserMessage===true?1:0;
      if(n>0){entry.personaUse||={};if(Object.hasOwn(entry.personaUse,id)||Object.keys(entry.personaUse).length<100)entry.personaUse[id]=Math.max(entry.personaUse[id]||0,n);}
    }
    entry.name||=row.botName||'';entry.title||=row.botTitle||'';entry.avatar||=row.botAvatar||'';if(row.updatedAt&&String(row.updatedAt)>String(entry.lastActivity||''))entry.lastActivity=String(row.updatedAt).slice(0,80);
  }
  s.bots[bot]=entry;
  if(r.rows.length<100){if(s.conversations[seed.id]!==bot)throw Error('Known conversation missing from native per-chatbot list');entry.complete=true;entry.seedSignature=entry.seedMatches?seedSignature:null;delete entry.seedMatches;entry.verifiedAt=Date.now();s.i++;s.inner='';s.innerSeen=[];}
  else {const next=normalize(r.rows.at(-1),bot).id;if(next===s.inner||s.innerSeen.includes(next))throw Error('Conversation cursor repeated');s.innerSeen.push(next);s.inner=next;}
  if(duplicates)diag('scanner-cache-end',{task:'inventory',duplicates});
  await save();
 }
 if(s.finished)delete s.reuse;await save(true);setTask(j,'inventory',{state:s.finished?'complete':'pending',done:s.visited,total:s.finished?s.visited:null,bots:Object.keys(s.bots).length,reusedBots:s.reusedBots,reusedRows:s.reusedRows,note:s.finished?'Inventory traversal complete; recent matching lists may be reused. User counts only where native evidence exists.':'Inventory checkpoint saved; more pages pending.'});return s;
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
 if(s.jobId!==j.id){s.jobId=j.id;s.index=0;s.ids=[...new Set([...Object.values(reviews?.records||{}).filter(r=>r?.kind==='chatbot').sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0)).map(r=>r.id),...(fav?.ids||[]),...Object.values(inv?.bots||{}).sort((a,b)=>String(b.lastActivity||'').localeCompare(String(a.lastActivity||''))).map(r=>r.id),...(coll?.rows||[]).flatMap(c=>c.verified?c.ids:[])].filter(uuid).map(id=>id.toLowerCase()))];s.ids.sort((a,b)=>Number(!!s.rows[a]&&Date.now()-s.rows[a].nativeVerifiedAt<7*86400000||Date.now()-(s.unavailable[a]||0)<86400000)-Number(!!s.rows[b]&&Date.now()-s.rows[b].nativeVerifiedAt<7*86400000||Date.now()-(s.unavailable[b]||0)<86400000));s.cacheHits=0;s.found=0;}
 const cap=j.plan==='quick'?Math.min(20,s.ids.length):s.ids.length;
 let batches=0;while(s.index<cap&&batches++<(j.metadataEarly?1:3)){await guard();const batch=s.ids.slice(s.index,Math.min(s.index+20,cap)),missing=batch.filter(id=>(!s.rows[id]||Date.now()-s.rows[id].nativeVerifiedAt>=7*86400000)&&Date.now()-(s.unavailable[id]||0)>=86400000);s.cacheHits+=batch.length-missing.length;if(batch.length>missing.length)diag('scanner-cache-end',{task:'metadata',cacheHits:batch.length-missing.length,reused:batch.length-missing.length,cacheMisses:0});
   if(missing.length){const rows=await request(()=>dsqArchiveRecommendNativeVerify(missing), 'metadata', 'public-metadata');const matches=new Set(rows.map(r=>r.id));for(const row of rows)s.rows[row.id]=row;for(const id of missing)if(!matches.has(id))s.unavailable[id]=Date.now();s.found+=rows.length;}
   s.index+=batch.length;s.checkedAt=Date.now();await put(k,s);await progress(j,'metadata',{done:s.index,total:s.ids.length,cacheHits:s.cacheHits,found:s.found});
 }
 s.checkedAt=Date.now();await put(k,s);if(s.index<cap){setTask(j,'metadata',{state:'pending',done:s.index,total:s.ids.length,note:'Metadata checkpoint saved.'});return;}setTask(j,'metadata',{state:j.plan==='quick'||cap===s.ids.length?'complete':'partial',done:cap,total:j.plan==='quick'?cap:s.ids.length,note:j.plan==='quick'?'Quick onboarding: bounded first public metadata batch; deeper enrichment optional.':'Public metadata checked; missing/private rows remain unknown.',cacheHits:s.cacheHits,found:s.found});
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
 let store;try{store=await DSQYourStatsStorage.open({enabled:true,accountKey:key});let after=null;for(let i=0;i<100;i++){await guard();const page=await store.page({after,limit:64});for(const row of page.rows){const snap=row.complete;if(!snap||snap.attribution!=='verified-native'||!uuid(snap.botId))continue;const prev=map.get(snap.botId)||{id:snap.botId},n=Number(snap.totals?.user);if(!Number.isSafeInteger(n)||n<0)continue;map.set(snap.botId,{...prev,name:snap.botName||prev.name,title:snap.botTitle||prev.title,userMessageCount:Math.max(prev.userMessageCount||0,n),personaUse:mergePersonaUse(prev.personaUse,snap.nativeFeatures?.personas)});}after=page.next;if(!after)break;}}catch(e){if(e.scanPause)throw e;}finally{store?.close();}
 await guard();await put(usageKey,{version:1,checkedAt:Date.now(),complete:inv?.finished===true,rows:inv?.visited||0,bots:[...map.values()]});
}
let deepHistoryResume={jobId:null,value:{}};
async function history(j,read,guard){
 const k=scoped('dsqIdleScanV1',j.key);let s=await get(k);
 if(deepHistoryResume.jobId!==j.id)deepHistoryResume={jobId:j.id,value:{}};
 if(s?.finished&&s.jobId===j.id){setTask(j,'history',{state:s.partial?'partial':'complete',done:s.visited,total:s.visited,note:'History traversal finished'+(s.partial?' · '+s.partial+' partial histories':'')});return;}
 if(!s||s.finished){s=DSQYourStatsScan.initial();if(j.targetedRows?.length){s.targeted=true;s.seeds=j.targetedRows;}}s.jobId=j.id;
 const inv=await get(scoped('dsqScannerInventoryV2',j.key)),estimate=inv?.finished&&Number.isSafeInteger(inv.visited)?inv.visited:null;
 const store=await DSQYourStatsStorage.open({enabled:true,accountKey:j.key});
 const inventoryRows=new Map(),inventorySeeds=[];
 if(!j.targetedRows&&inv?.finished&&inv.jobId===j.id&&Date.now()-inv.checkedAt<24*3600000){
   for(const r of Object.values(inv.historyRows||{})){if(!uuid(r.id)||!uuid(r.character_id)||inv.conversations?.[r.id]!==r.character_id)continue;const rows=inventoryRows.get(r.character_id)||[];rows.push(r);inventoryRows.set(r.character_id,rows);}
   for(const [id,entry] of Object.entries(inv.bots||{})){const rows=inventoryRows.get(id);if(!entry.complete||!rows?.length||rows.length!==entry.conversationCount||Date.now()-entry.verifiedAt>24*3600000){inventoryRows.delete(id);continue;}inventorySeeds.push(rows[0]);}
   if(!s.seeds&&s.bots===0&&inventorySeeds.length===Object.keys(inv.bots||{}).length&&inventorySeeds.length){s.inventoryPlan=true;s.seeds=inventorySeeds;}
 }
 const completedUsage=new Map();const cloneIdentities=new Set(),ancestry=await get(scoped('dsqCloneAncestryV1',j.key));if(ancestry?.version===1)for(const r of Object.values(ancestry.rows||{})){if(r.sourceEvidence==='explicit-native-clone-receipt'&&uuid(r.source)&&uuid(r.destination)&&uuid(r.bot)&&cloneIdentities.size<1000){cloneIdentities.add(r.source);cloneIdentities.add(r.destination);}}
 const invalidations=(await get(scoped('dsqHistoryInvalidationsV1',j.key)))?.rows||{};for(const r of Object.values(invalidations))if(r.at>(inv?.bots?.[r.bot]?.verifiedAt||0))inventoryRows.delete(r.bot);
 try{await DSQYourStatsScan.scan({state:s,read,store,rpAccount:j.key,rpMode:j.manual?"manual":"idle",rpDiagnostic:m=>{try{qolBackgroundTrace("your-stats-rp-analysis","your-stats",m);}catch{}},storage:DSQYourStatsStorage,check:()=>{if(interrupt)throw waiting('Scan paused');},maxBots:j.manual?24:6,resume:deepHistoryResume.value,checkpointLane:'shared',deferBrokenHistory:true,historyFailure:info=>diag('scanner-history-deferred',{task:'deep-history',outcome:'partial',reason:info.reason,attempts:info.attempts}),invalidations,inventoryRows,cloneIdentities,inventoryProgress:rows=>diag('scanner-cache-end',{task:'deep-history',rows,cacheHits:1,reused:rows,outcome:'ok'}),completeProgress:snap=>{if(snap.complete&&snap.attribution==='verified-native'){const prior=completedUsage.get(snap.botId)||{user:0,personaUse:{}};prior.user=Math.max(prior.user,snap.totals.user||0);for(const [id,n] of Object.entries(snap.nativeFeatures?.personas||{}))if(uuid(id)&&Number.isSafeInteger(n)&&n>0&&(Object.hasOwn(prior.personaUse,id)||Object.keys(prior.personaUse).length<100))prior.personaUse[id]=Math.max(prior.personaUse[id]||0,n);completedUsage.set(snap.botId,prior);}},pageProgress:info=>{setTask(j,'history',{done:s.visited,note:(estimate!==null?'Inventory reference: '+estimate+' conversations · ':'')+s.stored+' stored · '+(s.enriched||0)+' enriched · '+s.skipped+' reused · current history: '+info.records+' records / '+info.pages+' saved pages'});if(info.restored)diag('scanner-cache-end',{task:'deep-history',rows:info.records,cacheHits:info.pages,outcome:'ok'});else diag('scanner-checkpoint-end',{task:'deep-history',rows:info.records,checkpointMs:info.checkpointMs,outcome:'ok'});},checkpoint:async state=>{if(state.finished)state.finishedAt=Date.now();await put(k,state);await progress(j,'history',{done:state.visited,bots:state.bots,stored:state.stored,skipped:state.skipped,note:(estimate!==null?'Inventory reference: '+estimate+' conversations · ':'')+state.stored+' stored · '+(state.enriched||0)+' enriched · '+state.skipped+' reused'});}});}
 finally{store.close();if(completedUsage.size){const k=scoped('dsqForYouUsageV1',j.key),prior=await get(k),map=new Map((prior?.bots||[]).map(r=>[r.id,r]));for(const [id,n] of completedUsage){const old=map.get(id)||{id},personaUse={...(old.personaUse||{})};for(const [p,count] of Object.entries(n.personaUse))if(Object.hasOwn(personaUse,p)||Object.keys(personaUse).length<100)personaUse[p]=Math.max(personaUse[p]||0,count);map.set(id,{...old,userMessageCount:Math.max(old.userMessageCount||0,n.user),personaUse,usageEvidence:'verified native history lower bound'});}await put(k,{...prior,version:1,checkedAt:Date.now(),bots:[...map.values()]});}}
 if(s.finished)setTask(j,'history',{state:s.partial?'partial':'complete',done:s.visited,total:s.visited,note:'History traversal finished · '+(s.partial?s.partial+' partial · ':'')+(s.deferredHistory?s.deferredHistory+' unavailable histories deferred · ':'')+s.stored+' stored · '+(s.enriched||0)+' enriched · '+s.skipped+' reused'});
 else throw waiting('History slice checkpointed; continuing next scheduled slice.','slice');
}
async function tick(){
 if(running)return;running=true;interrupt=false;let j=null,tab=null;
 try{
  if(await receiverOnly())return;
  const initial=await chrome.storage.local.get([CONFIG,JOB]);let c=initial[CONFIG];j=initial[JOB];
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
    if(!automatic(c)||!valid(c?.key)||!await allowed(c,false))return;
    const fullAt=j?.targetedRows?j.fullCompletedAt:j?.completedAt;
    const recentFull=fullAt&&Date.now()-fullAt<6*3600000;
    if(recentFull){
      if(c.history!==true||j.phase!=='finished'||Date.now()-j.completedAt<300000)return;const historyState=await get(scoped('dsqIdleScanV1',c.key));if(historyState&&!historyState.finished)return;
      const dirty=(await get(scoped('dsqHistoryInvalidationsV1',c.key)))?.rows||{},since=j.mutationThrough||j.createdAt||fullAt,lastId=j.mutationLastId||'';
      const eligible=Object.entries(dirty).filter(([id,r])=>uuid(id)&&uuid(r.bot)&&Number.isSafeInteger(r.at)&&(r.at>since||r.at===since&&id>lastId)&&Date.now()-r.at>30000).sort((a,b)=>a[1].at-b[1].at||a[0].localeCompare(b[0])).slice(0,20);
      if(!eligible.length)return;
      const prior=j;j=job(c.key,['history'],false);j.fullCompletedAt=fullAt;j.mutationThrough=eligible.at(-1)[1].at;j.mutationLastId=eligible.at(-1)[0];j.targetedRows=eligible.map(([id,r])=>({id,character_id:r.bot}));j.previousCompletedAt=prior.completedAt;
    }else{j=job(c.key,selected(c),false);j.mutationThrough=Date.now();}
    await persist(j,true);
  }
  if(!valid(j.key)){await report(j,'waiting','Choose or detect a verified account.');return;}
  if(j.retryAt>Date.now()||j.nextSliceAt>Date.now())return;
  if(j.tasks.favorites?.state==='partial'&&/continuation encoding unavailable/i.test(j.tasks.favorites.note||'')&&!j.favoriteRepairV3){j.favoriteRepairV3=true;await put(scoped('dsqScannerFavoritesWorkV2',j.key),null);setTask(j,'favorites',{state:'pending',done:0,note:'Retrying Favorites with corrected native pagination'});await persist(j);}
  if(!await allowed(c,j.manual)){j.phase='waiting';await persist(j);await report(j,'waiting',automatic(c)?'Waiting for the configured idle/resource window.':'Automatic scanning disabled.');return;}
  if(traceJob!==j.id){traceJob=j.id;runOrdinal++;traceSlice=0;traceRequest=0;traceStart=Date.now();diag('scanner-run-start',{mode:j.plan==='quick'?'quick':j.plan==='staged'?'complete':j.manual?'manual':mode(c)});}traceSlice++;
  if(j.waitStartedAt){diag('scanner-wait',{reason:j.waitReason||'scheduler',actualWaitMs:Math.max(0,Date.now()-j.waitStartedAt)});delete j.waitStartedAt;delete j.waitReason;}
  const started=Date.now(),maxRequests=mode(c)==='custom'?Math.max(4,Math.min(24,Number(c.requestBudget)||12)):mode(c)==='background'&&!j.manual?6:24;let requests=0;
  const guard=async()=>{const snapshot=await chrome.storage.local.get([CONFIG,JOB,DEVICE_ROLE]),latest=snapshot[CONFIG],current=snapshot[JOB];
    if(interrupt||current?.id!==j.id||['paused','cancelled'].includes(current.phase)||latest?.key!==j.key)throw waiting('Scan paused or account/configuration changed.','configuration');
    if(!await allowed(latest,j.manual,snapshot[DEVICE_ROLE]?.role??null))throw waiting('Scan paused by device, idle or permissions policy.','idle-policy');
    if(interrupt)throw waiting('Scan interrupted by user.','configuration');
    if(Date.now()-started>85000||requests>=maxRequests)throw waiting('Slice budget reached; checkpoint saved.','slice');
    if(await researchBusy())throw waiting('Research Export is active; scanner deferred.','research');
    if(interrupt)throw waiting('Scan interrupted by user.','configuration');
  };
  let lastLatency=0,lastStart=0,pacingPlanned=0,pacingActual=0;const request=async(fn,task,endpointClass)=>{const queuedAt=Date.now();await guard();const initialGuardMs=Date.now()-queuedAt;let pacingMs=0;
    const gap=j.manual?Math.max(250,Math.min(1500,Math.round(lastLatency*1.25))):1800;
    const delay=lastStart?Math.max(0,lastStart+gap-Date.now()):0;
    if(delay){const waitAt=Date.now();await sleep(delay);pacingPlanned+=delay;pacingMs=Date.now()-waitAt;pacingActual+=pacingMs;await guard();}
    requests++;j.requests++;const at=Date.now();lastStart=at;let result;
    try{result=await fn();return result;}finally{lastLatency=Date.now()-at;
      if(endpointClass==='public-metadata')diag('scanner-request-end',{sliceOrdinal:traceSlice,requestOrdinal:++traceRequest,task,endpointClass,outcome:result?'ok':'failed',requestMs:lastLatency,queueMs:at-queuedAt,plannedPacingMs:delay,queueReason:delay?"intentional-pacing-and-guard":"guard",pacingMs,guardMs:Math.max(initialGuardMs,at-queuedAt-pacingMs),...(Array.isArray(result)?{rows:result.length}:{})});
      else{const attempts=result?.scannerAttempts||[];for(let i=0;i<attempts.length;i++){const x=attempts[i];diag('scanner-request-end',{sliceOrdinal:traceSlice,requestOrdinal:++traceRequest,task:x.endpointClass==='account'?'account-verification':task,queueMs:i===0?at-queuedAt:0,plannedPacingMs:i===0?delay:0,queueReason:i===0?(delay?"intentional-pacing-and-guard":"guard"):"same-native-operation",pacingMs:i===0?pacingMs:0,guardMs:i===0?Math.max(initialGuardMs,at-queuedAt-pacingMs):0,...safeAttempt(x),...(i===attempts.length-1&&x.outcome==='ok'?(Array.isArray(result.rows)?{rows:result.rows.length}:Array.isArray(result.ids)?{rows:result.ids.length}:{}):{})});}}}
  };
  if(!navigator.locks?.request)throw waiting('Shared account lock unavailable.');
  await navigator.locks.request('dsq-your-stats:'+j.key,{ifAvailable:true},async lock=>{
    if(!lock)throw waiting('Your Stats or another scan is using this account.','account-lock');
    j.phase='running';await persist(j);j.nextSliceAt=0;await report(j,'running','Verifying scanner reader…');
    const a=await selectAccount({...c,key:j.key},j,guard);tab=a.tab;dsqIdleStatsProtectedTabs.add(tab);
    let activeTask='inventory';const read=async(action,extra={})=>{const r=await request(()=>native(tab,action,{...extra,accountId:a.id,manual:j.manual===true}),taskLabel(activeTask));if(!r?.ok){const error=r?.error||'Native read unavailable';if(/generation|foreground|paused|busy|already running|Research Export|session|account changed|bridge not ready/i.test(error))throw waiting(error,'reader');throw Error(error);}return r;};
    const handlers={inventory:()=>inventory(j,read,guard,Math.max(0,maxRequests-requests)),favorites:()=>favorites(j,read,guard),collections:()=>collections(j,read,guard),local:()=>local(j,guard),metadata:()=>metadata(j,guard,request),history:()=>history(j,read,guard)};
    for(const t of ['local','favorites','collections','inventory','metadata','history']){
      if(requests>=maxRequests)break;
      activeTask=t;
      if(j.plan==='staged'&&!QUICK.includes(t)&&QUICK.some(k=>!done(j.tasks[k])))continue;
      if(j.plan!=='quick'&&j.tasks.metadata&&!done(j.tasks.metadata)&&(j.metadataEarlySlices||0)<3&&t==='collections'&&QUICK.every(k=>done(j.tasks[k]))){j.metadataEarly=true;try{await handlers.metadata();j.metadataEarlySlices=(j.metadataEarlySlices||0)+1;}catch(e){if(e.scanPause||/HTTP (401|403|429|5\d\d)/i.test(e.message))throw e;j.metadataEarlySlices=3;}finally{j.metadataEarly=false;setTask(j,'metadata',{state:'pending'});const mkey=scoped('dsqScannerMetadataV2',j.key),m=await get(mkey);if(m?.jobId===j.id&&j.metadataEarlySlices>=3)await put(mkey,{...m,jobId:null});await persist(j);}}if(!j.tasks[t]||['complete','partial','error'].includes(j.tasks[t].state))continue;
      if(t==='metadata'&&['inventory','favorites','collections'].some(k=>j.tasks[k]&&['pending','running'].includes(j.tasks[k].state)))continue;
      if(t==='metadata'&&!j.metadataFinalStarted&&(j.metadataEarlySlices||0)>0){
        const mkey=scoped('dsqScannerMetadataV2',j.key),m=await get(mkey);
        if(m?.jobId===j.id)await put(mkey,{...m,jobId:null});
        j.metadataFinalStarted=true;await persist(j);
      }
      if(t==='history'&&LIGHT.some(k=>j.tasks[k]&&['pending','running'].includes(j.tasks[k].state)))continue;
      const taskAt=Date.now();await progress(j,t,{state:'running'});
      try{await handlers[t]();await persist(j);if(t==='history')await publishUsage(j.key,guard);}
      catch(e){if(e.scanPause||/HTTP (401|403|429|5\d\d)/i.test(e.message))throw e;setTask(j,t,{state:'error',note:String(e.message||e).slice(0,160)});await persist(j);}
      if(done(j.tasks[t]))diag('scanner-task-end',{task:taskLabel(t),outcome:j.tasks[t].state==='complete'?'completed':j.tasks[t].state==='error'?'failed':'partial',durationMs:Date.now()-taskAt,rows:j.tasks[t].done||0});
    }
    if(pacingPlanned)diag('scanner-wait',{reason:'scheduler',plannedWaitMs:pacingPlanned,actualWaitMs:pacingActual});
    diag('scanner-slice-end',{sliceOrdinal:traceSlice,durationMs:Date.now()-started,requestBudget:maxRequests,...counts(j),requests});
    if(Object.values(j.tasks).some(t=>['pending','running'].includes(t.state))){j.phase='waiting';j.nextSliceAt=Date.now()+(j.manual?1500:60000);j.waitStartedAt=Date.now();j.waitReason='slice-budget';await persist(j);diag('scanner-wait',{reason:j.waitReason,plannedWaitMs:j.nextSliceAt-j.waitStartedAt});await report(j,'waiting',j.manual?'Checkpoint saved; continuing automatically in a moment.':'Checkpoint saved; next background slice scheduled.',{nextSliceAt:j.nextSliceAt});return;}
    j.phase='finished';j.completedAt=Date.now();await persist(j);const incomplete=Object.values(j.tasks).some(t=>t.state!=='complete');diag('scanner-run-end',{outcome:incomplete?'partial':'completed',elapsedMs:Date.now()-traceStart,...counts(j)});await report(j,'finished',incomplete?'Scan finished with partial/unavailable tasks. See details.':'All selected scan tasks completed.');
  });
 }catch(e){if(j){const latest=await get(JOB);if(latest?.id===j.id&&!['paused','cancelled'].includes(latest.phase)){j.phase='waiting';const throttled=/HTTP (429|5\d\d)/.test(e.message);j.retryCount=throttled?Math.min(6,(j.retryCount||0)+1):0;j.retryAt=throttled?Date.now()+Math.min(3600000,60000*2**(j.retryCount-1)):/HTTP (401|403)/.test(e.message)?Date.now()+120000:0;j.nextSliceAt=Date.now()+(e.code==='slice'?1500:10000);j.waitStartedAt=Date.now();j.waitReason=throttled?'rate-limit':e.code==='slice'?'slice-budget':e.code==='history-retry'?'history-retry':e.code==='research'?'research-export':e.code==='account-lock'?'account-lock':e.code==='configuration'?'configuration':e.code==='idle-policy'?'idle-policy':e.code==='reader'?'resource-pressure':'unknown';await persist(j);diag('scanner-wait',{reason:j.waitReason,plannedWaitMs:Math.max(j.nextSliceAt,j.retryAt)-j.waitStartedAt});await report(j,'waiting',String(e.message||e).slice(0,200),{reason:e.code||'read-error',observations:e.observations||null,retryAt:j.retryAt});}}}
 finally{if(tab!==null)dsqIdleStatsProtectedTabs.delete(tab);if(j?.key&&valid(j.key)&&(j.tasks?.inventory||j.tasks?.metadata)&&!interrupt){const cfg=await get(CONFIG).catch(()=>null);if(cfg?.key===j.key)await publishInventoryUsage(j.key).catch(()=>{});}running=false;await configure().catch(()=>{});}
}
async function command(cmd){
 if(!cmd||typeof cmd.id!=='string'||!valid(cmd.key))return;
 if(['run','resume'].includes(cmd.type)&&await receiverOnly()){const current=await get(JOB);await report(current||{key:cmd.key},'paused','This device is receive-only or disabled. Change its preset in Account & Sync to scan.');return;}const c=await get(CONFIG);if(c?.key!==cmd.key)return;
 const prior=await get(JOB);
 if(cmd.type==='run'){
  const tasks=TASKS.filter(t=>Array.isArray(cmd.tasks)&&cmd.tasks.includes(t));if(!tasks.length)return;
  if(prior?.key===cmd.key&&['running','queued','waiting','paused'].includes(prior.phase)){if(!prior.manual&&['queued','waiting'].includes(prior.phase)){prior.manual=true;for(const t of tasks)prior.tasks[t]||={state:'pending',done:0,total:null};prior.phase='queued';await persist(prior);await report(prior,'queued','Existing automatic scan promoted to a manual run.');await configure();void tick();return;}await report(prior,prior.phase,'A scan already exists. Resume or cancel it before starting another.');return;}
  const j=job(cmd.key,tasks,true,['quick','staged'].includes(cmd.plan)?cmd.plan:'selected');await persist(j,true);await report(j,'queued','Manual scan queued.');await configure();void tick();return;
 }
 if(!prior||prior.key!==cmd.key)return;
 if(cmd.type==='pause'){interrupt=true;prior.phase='paused';await persist(prior);await report(prior,'paused','Scan paused. Checkpoints retained.');}
 if(cmd.type==='cancel'){interrupt=true;prior.phase='cancelled';await persist(prior);await report(prior,'cancelled','Scan cancelled. Completed data retained.');}
 if(cmd.type==='resume'&&['paused','waiting','cancelled'].includes(prior.phase)){prior.phase='queued';prior.nextSliceAt=0;await persist(prior);await report(prior,'queued','Scan resumed.');}
 await configure();if(cmd.type==='resume')void tick();
}
chrome.storage.onChanged.addListener((changes,area)=>{if(area!=='local')return;if(changes[DEVICE_ROLE]){const role=changes[DEVICE_ROLE].newValue?.role;interrupt=['receiver','off'].includes(role);void configure().then(()=>{if(!interrupt)void tick();}).catch(()=>{});}if(changes[CONFIG]){if(changes[CONFIG].oldValue?.key!==changes[CONFIG].newValue?.key)interrupt=true;void configure().catch(()=>{});}if(changes[COMMAND]?.newValue)void command(changes[COMMAND].newValue).catch(()=>{});});
chrome.runtime.onStartup.addListener(()=>void configure().then(tick).catch(()=>{}));chrome.runtime.onInstalled.addListener(()=>void configure().then(tick).catch(()=>{}));
chrome.permissions.onRemoved.addListener(p=>{if(p.permissions?.includes('idle')){interrupt=true;void configure().catch(()=>{});}});
if(chrome.idle?.onStateChanged)chrome.idle.onStateChanged.addListener(s=>{if(s==='idle')void tick();});
chrome.alarms.onAlarm.addListener(a=>{if(a.name===ALARM)void tick();});
void configure().catch(()=>{});
})();
