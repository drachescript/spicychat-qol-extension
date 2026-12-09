/* Local-only action evidence and on-demand model comparisons. Separate from quota accounting. */
'use strict';
const dsqStatsModel=v=>typeof v==='string'&&/^[a-z0-9][a-z0-9 ._:/+()\-]{0,79}$/i.test(v)?v:null;
const dsqStatsKey=k=>typeof k==='string'&&/^[a-f0-9]{64}$/.test(k);
let dsqStatsActionDb=null;
function dsqStatsOpen(){if(!dsqStatsActionDb)dsqStatsActionDb=new Promise((resolve,reject)=>{const r=indexedDB.open('dsq-stats-action-evidence-v1',1);r.onupgradeneeded=()=>{const s=r.result.createObjectStore('events',{keyPath:['scope','id']});s.createIndex('scopeAt',['scope','at']);};r.onsuccess=()=>{const db=r.result;db.onversionchange=()=>{db.close();dsqStatsActionDb=null;};resolve(db);};r.onerror=r.onblocked=()=>reject(Error('Action database unavailable'));}).catch(e=>{dsqStatsActionDb=null;throw e;});return dsqStatsActionDb;}
const dsqStatsReq=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
function dsqStatsCursor(index,range,fn){return new Promise((resolve,reject)=>{const r=index.openCursor(range);r.onerror=()=>reject(r.error);r.onsuccess=()=>{const c=r.result;if(!c){resolve();return;}try{fn(c.value);c.continue();}catch(e){reject(e);}};});}

// Explicit normal Research Export: account-scoped retained local evidence.
// Pagination order is scope, observation time, stable local observation ID.
// The internal cursor carries scope; archived rows never include account/bearer scope,
// pending requests, credentials or bodies.
const dsqResearchEventFields=['id','at','startedAt','status','outcome','code','restriction','kind','reason','source','tier','tierEvidence','requestedModel','actualModel','responseEngine','responseWords','limit','recoveryCandidate','conversationKey','requestKey','responseKey'];
const dsqResearchNetworkFields=['at','startedAt','status','outcome','reason','code','tier','tierEvidence','requestedModel','actualModel','responseEngine'];
function dsqResearchPick(row,fields){const out={};for(const k of fields){const v=row?.[k];if(v===null||typeof v==='string'||typeof v==='boolean'||Number.isFinite(v))out[k]=v;}return out;}
function dsqResearchEvent(row){
 const out=dsqResearchPick(row,dsqResearchEventFields);
 for(const k of ['networkEvidence','previousNetworkEvidence','lateNetworkEvidence'])if(row[k])out[k]=dsqResearchPick(row[k],dsqResearchNetworkFields);
 if(row.historyEvidence)out.historyEvidence=dsqResearchPick(row.historyEvidence,['at','match']);
 if(row.headers)out.headers=dsqResearchPick(row.headers,['retry-after','ratelimit-limit','ratelimit-remaining','ratelimit-reset','x-ratelimit-limit','x-ratelimit-remaining','x-ratelimit-reset']);
 return out;
}
async function dsqStatsResearchPage(m,s){
 const u=new URL(s.url||'');
 if(s.id!==chrome.runtime.id||s.frameId!==0||u.protocol!=='https:'||!['spicychat.ai','www.spicychat.ai'].includes(u.hostname)||u.pathname!=='/chats'||u.searchParams.get('ds-research-export')!=='1'||m.mode!=='normal'||typeof m.nativeId!=='string'||!m.nativeId||m.nativeId.length>160||/[\s\x00-\x1f\x7f]/.test(m.nativeId)||!['generations','actions','models'].includes(m.collection)||!Number.isSafeInteger(m.until)||m.until<0||m.until>Date.now()+60000)throw Error('Invalid research evidence request');
 const hash=async prefix=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(prefix+m.nativeId))),b=>b.toString(16).padStart(2,'0')).join('');
 if(await hash('dsq-research-resume-v1:')!==m.resumeScope)throw Error('Research account scope mismatch');
 const canonical=await hash('dsq-quota-account-v1:');
 const quota=await dsqQuotaOpen();const gen=m.collection==='generations';
 const scopes=[canonical];
 if(!gen){const aliases=[];await dsqStatsCursor(quota.transaction('accounts').objectStore('accounts'),null,row=>{if(row.aliasTarget===canonical&&row.account!==canonical&&dsqStatsKey(row.account))aliases.push(row.account);});scopes.push(...[...new Set(aliases)].sort());}
 const cur=m.cursor??null;
 if(m.collection==='models'){
  if(cur&&(!scopes.includes(cur.scope)||!(cur.after===null||Array.isArray(cur.after))))throw Error('Invalid model evidence cursor');
  const scope=cur?.scope||scopes[0],page=await DSQYourStatsStorage.modelEvidencePage(scope,cur?.after||null),index=scopes.indexOf(scope);
  return {ok:true,rows:page.rows,verifiedScope:scope,next:page.next?{scope,after:page.next}:index+1<scopes.length?{scope:scopes[index+1],after:null}:null};
 }
 if(cur&&(!dsqStatsKey(cur.scope)||!scopes.includes(cur.scope)||!Number.isSafeInteger(cur.at)||cur.at<0||cur.at>m.until||typeof cur.id!=='string'||(cur.id!==''&&!dsqRecoveryId(cur.id))))throw Error('Invalid research evidence cursor');
 const scope=cur?.scope||scopes[0],index= scopes.indexOf(scope),db=gen?quota:await dsqStatsOpen();
 const rows=[];let next=null;
 await new Promise((resolve,reject)=>{
  const tx=db.transaction('events'),ix=tx.objectStore('events').index(gen?'accountAt':'scopeAt');
  const r=ix.openCursor(IDBKeyRange.bound([scope,cur?.at??0],[scope,m.until]));
  r.onerror=()=>reject(r.error||Error('Research evidence read failed'));
  r.onsuccess=()=>{const c=r.result;if(!c){next=index+1<scopes.length?{scope:scopes[index+1],at:0,id:''}:null;return;}
   const row=c.value;
   if(cur&&row.at===cur.at&&String(row.id)<=cur.id){c.continue();return;}
   if(rows.length>=500){const last=rows.at(-1);next={scope,at:last.at,id:last.id};return;}
   rows.push(gen?dsqResearchEvent(row):dsqResearchPick(row,['id','at','kind']));c.continue();
  };tx.oncomplete=resolve;tx.onerror=tx.onabort=()=>reject(tx.error||Error('Research evidence read failed'));
 });
 return {ok:true,rows,next};
}

async function dsqStatsActionMessage(m,s){
 if(s.id!==chrome.runtime.id)throw Error('Invalid sender');
 if(m.action==='research-page')return dsqStatsResearchPage(m,s);
 if(m.action==='record'){
  const u=new URL(s.url||s.tab?.url||'');const r=m.row,now=Date.now();if(s.frameId!==0||u.protocol!=='https:'||!['spicychat.ai','www.spicychat.ai'].includes(u.hostname)||/dsQol|ds-research-export/i.test(u.search)||!dsqStatsKey(r?.key)||!DSQStatsActions.kinds.has(r.kind)||!dsqRecoveryId(r.id)||!Number.isSafeInteger(r.at)||Math.abs(now-r.at)>120000)throw Error('Invalid local action observation');
  const settings=await chrome.storage.local.get(['settings','dsSettingV1:dailyMessageLimitTrackerEnabled']);if(settings.settings?.enabled===false||(settings['dsSettingV1:dailyMessageLimitTrackerEnabled']??settings.settings?.dailyMessageLimitTrackerEnabled??true)!==true)return {ok:false};
  const db=await dsqStatsOpen();return new Promise((resolve,reject)=>{const tx=db.transaction('events','readwrite'),store=tx.objectStore('events');let inserted=false;const req=store.get([r.key,r.id]);req.onsuccess=()=>{if(!req.result){store.add({scope:r.key,id:r.id,at:r.at,kind:r.kind});inserted=true;}};tx.oncomplete=()=>{if(inserted)try{qolBackgroundTrace('your-stats-action','your-stats',{kind:r.kind,count:1});}catch{}resolve({ok:true,inserted});};tx.onabort=tx.onerror=()=>reject(tx.error||Error('Action write failed'));});
 }
 if(s.url!==chrome.runtime.getURL('your-stats.html')||m.action!=='summary'||!dsqStatsKey(m.statsKey))throw Error('Invalid dashboard request');
 const saved=(await chrome.storage.local.get('dsq-your-stats-saved-v1'))['dsq-your-stats-saved-v1'];const entry=Array.isArray(saved)?saved.find(a=>a.key===m.statsKey):null;if(!dsqStatsKey(entry?.quotaKey))throw Error('Reconnect once to link statistics to the native account.');
 const quota=await dsqQuotaOpen(),qAccounts=quota.transaction('accounts').objectStore('accounts');const canonical=entry.quotaKey,scopes=new Set([canonical]);await dsqStatsCursor(qAccounts,null,row=>{if(row.aliasTarget===canonical&&dsqStatsKey(row.account))scopes.add(row.account);});
 const from=Number.isSafeInteger(m.from)?Math.max(0,m.from):0,to=Number.isSafeInteger(m.to)?Math.min(Date.now()+60000,m.to):Date.now()+60000;if(from>to)throw Error('Invalid period');
 const db=await dsqStatsOpen();let actions={},earliest=null;for(const scope of scopes){const ix=db.transaction('events').objectStore('events').index('scopeAt');await dsqStatsCursor(ix,IDBKeyRange.bound([scope,from],[scope,to]),r=>{actions[r.kind]=(actions[r.kind]||0)+1;earliest=earliest===null?r.at:Math.min(earliest,r.at);});}
 const models=new Map();let generation={success:0,failed:0,unconfirmed:0,normal:0,regeneration:0,continuation:0,unknown:0,historyRecovered:0,networkConfirmed:0,dualEvidence:0,interruptedNetwork:0,unknownTier:0,observedDurationMs:0,durationSamples:0,waitingMs:0,waitingSamples:0,restrictions:0};
 const index=quota.transaction('events').objectStore('events').index('accountAt');await dsqStatsCursor(index,IDBKeyRange.bound([canonical,from],[canonical,to]),r=>{if(r.outcome==='notice')return;if(!['success','failed','unconfirmed'].includes(r.outcome))return;generation[r.outcome]++;if(!r.tier)generation.unknownTier++;const network=r.source==='network'?r:r.networkEvidence;const late=r.lateNetworkEvidence;const interrupted=[network,late,r.previousNetworkEvidence].some(e=>e&&(e.outcome==='unconfirmed'||e.status===0));if(interrupted)generation.interruptedNetwork++;if(r.outcome==='success'&&(r.source==='network'||late?.outcome==='success'))generation.networkConfirmed++;if(r.source==='history-recovered'&&late?.outcome==='success')generation.dualEvidence++;if(r.restriction==='yes')generation.restrictions++;const elapsed=r.source==='network'&&Number.isSafeInteger(r.startedAt)&&r.at>=r.startedAt&&r.at-r.startedAt<=3600000?r.at-r.startedAt:null;if(elapsed!==null){generation.waitingMs+=elapsed;generation.waitingSamples++;}if(r.outcome==='success'){generation[['normal','regeneration','continuation'].includes(r.kind)?r.kind:'unknown']++;if(r.source==='history-recovered')generation.historyRecovered++;if(elapsed!==null){generation.durationSamples++;generation.observedDurationMs+=elapsed;}}let {model,type,attribution,key}=DSQYourStatsStorage.modelAttribution(r);if(!models.has(key)&&models.size>=100&&type!=='unknown'){model='Other model labels';type='overflow';key='overflow';attribution=null;}const v=models.get(key)||{model,type,attribution,success:0,failed:0,unconfirmed:0,regeneration:0,normal:0,continuation:0,durationMs:0,durationSamples:0,words:0,wordSamples:0};v[r.outcome]++;if(r.outcome==='success'){if(['normal','regeneration','continuation'].includes(r.kind))v[r.kind]++;if(elapsed!==null){v.durationSamples++;v.durationMs+=elapsed;}if(Number.isSafeInteger(r.responseWords)){v.words+=r.responseWords;v.wordSamples++;}}models.set(key,v);});
 const cached=(await chrome.storage.local.get('messageGenerationMetadata').catch(()=>({}))).messageGenerationMetadata||{};
 const liveMessageEvidence=Object.values(cached).filter(v=>v?.role==='bot'&&v.modelResponseObserved===true&&scopes.has(v.accountScope)).map(({accountScope,...v})=>v);
 return {ok:true,actions,earliest,generation,liveMessageEvidence,modelScopes:[...scopes],models:[...models.values()].sort((a,b)=>b.success-a.success),coverage:'local observed operations only'};
}

dsqRegisterBackgroundMessageHandler("DSQ_STATS_ACTION", "daily-message-limit", (message,sender,sendResponse) => {
  dsqStatsActionMessage(message,sender).then(sendResponse,e=>sendResponse({ok:false,error:String(e?.message||e)}));
  return true;
});
