/* Shared, opt-in idle read scheduler. No tabs opened, no native mutations. */
(()=>{'use strict';
const ALARM='dsq-idle-read-v1', CONFIG='dsqIdleReadConfigV1',STATUS='dsqIdleReadStatusV1';
const favoritesEnabled=s=>s?.enabled!==false&&(s?.trackFavoriteBots===true||s?.enableFavoritesRecovery===true||s?.passiveFavoritesIdBackup===true);
const valid=k=>typeof k==='string'&&/^[a-f0-9]{64}$/.test(k), sleep=ms=>new Promise(r=>setTimeout(r,ms));
const get=async k=>(await chrome.storage.local.get(k))[k], put=(k,v)=>chrome.storage.local.set({[k]:v});
let running=false,interrupt=false;
async function configure(){const c=await get(CONFIG);if(c?.enabled&&valid(c.key)&&await chrome.permissions.contains({permissions:['idle']})){chrome.idle.setDetectionInterval(1800);await chrome.alarms.create(ALARM,{periodInMinutes:5,delayInMinutes:1});}else await chrome.alarms.clear(ALARM);}
chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&changes[CONFIG]){interrupt=true;void configure().catch(()=>{});}});
chrome.runtime.onStartup.addListener(()=>void configure().catch(()=>{}));chrome.runtime.onInstalled.addListener(()=>void configure().catch(()=>{}));
chrome.permissions.onRemoved.addListener(p=>{if(p.permissions?.includes('idle')){interrupt=true;void chrome.alarms.clear(ALARM);}});
// Register only if granted; queryState also gates each request, including after worker suspension.
if(chrome.idle?.onStateChanged)chrome.idle.onStateChanged.addListener(s=>{if(s!=='idle')interrupt=true;});
async function idle(){return !interrupt&&await chrome.permissions.contains({permissions:['idle']})&&await chrome.idle.queryState(1800)==='idle';}
const native=(tab,action,extra={})=>chrome.tabs.sendMessage(tab,{type:'DSQ_YOUR_STATS_IDLE_NATIVE',action,...extra},{frameId:0});
function snapshot(ids){const re=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;if(!Array.isArray(ids)||ids.length>50000||ids.some(x=>typeof x!=='string'||!re.test(x)))throw Error('Unverified favorites response');return [...new Set(ids.map(x=>x.toLowerCase()))].sort();}
async function researchBusy(){
 const tabs=await tabsQuery({url:['https://spicychat.ai/*','https://www.spicychat.ai/*']});
 for(const tab of tabs.filter(t=>!t.discarded&&dsqResearchTabProtected(t))){
  const r=await tabsSendMessageWithTimeout(tab.id,{type:'DSQ_RESEARCH_BUSY_QUERY'},1500);
  if(r?.ok!==true||r.busy!==false)return true;
 }
 return false;
}
// Do not verify a native account or probe protected tabs just to discover that
// every enrolled task is already current. Recheck after acquiring the existing
// account lock; the native account gate remains mandatory before any actual work.
async function idleWorkDue(c){
 if(!c?.favorites&&!c?.history)return false;
 const keys=[];if(c.favorites)keys.push('dsqIdleFavoritesV1:'+c.key,'settings');if(c.history)keys.push('dsqIdleScanV1:'+c.key);
 const data=await chrome.storage.local.get(keys), t=Date.now();
 const prior=data['dsqIdleFavoritesV1:'+c.key], state=data['dsqIdleScanV1:'+c.key];
 return !!(c.favorites&&favoritesEnabled(data.settings)&&(!prior||t-Number(prior.checkedAt||0)>=86400000)||c.history&&(!state||!state.finished||t-Number(state.finishedAt||0)>=86400000));
}
async function tick(){if(running)return;running=true;interrupt=false;let store,protectedTab=null;try{
 const c=await get(CONFIG);if(!c?.enabled||!valid(c.key)||!await idle())return;
 const status=await get(STATUS);if(status?.key===c.key&&status.retryAt>Date.now())return;
 if(!await idleWorkDue(c))return;
 if(await researchBusy()){await put(STATUS,{key:c.key,message:"Idle scanning deferred while Research Export is active or unavailable to check.",at:Date.now()});return;}
 const tabs=(await chrome.tabs.query({url:['https://spicychat.ai/*','https://www.spicychat.ai/*']})).filter(t=>!t.discarded&&t.status==='complete'&&!/dsQol|ds-research-export/i.test(t.url||'')).sort((a,b)=>Number(/\/chats\/?(?:[?#]|$)/.test(b.url||''))-Number(/\/chats\/?(?:[?#]|$)/.test(a.url||'')));
 if(!tabs.length){await put(STATUS,{key:c.key,message:'Waiting for an open, authenticated SpicyChat tab.',at:Date.now()});return;}
 if(!navigator.locks?.request)throw Error('Shared account lock unavailable');
 await navigator.locks.request('dsq-your-stats:'+c.key,{ifAvailable:true},async lock=>{if(!lock||!await idleWorkDue(c))return;let requests=0;const started=Date.now();let tab=null;
 const guard=async()=>{const current=await get(CONFIG);if(!current?.enabled||current.key!==c.key||!await idle())throw Error('Idle work paused');if(Date.now()-started>90000||requests>=24)throw Error('Idle slice completed; resume on next idle check');if(await researchBusy())throw Error('Idle work paused for Research Export');if(!await idle())throw Error('Idle work paused');};
 const read=async(action,extra={})=>{await guard();if(requests)await sleep(1500);await guard();requests++;const r=await native(tab,action,extra);if(!r?.ok)throw Error(r?.error||'Native read failed');return r;};
 let a=null;for(const t of tabs.slice(0,3)){if(protectedTab!==null)dsqIdleStatsProtectedTabs.delete(protectedTab);tab=t.id;protectedTab=tab;dsqIdleStatsProtectedTabs.add(tab);try{a=await read('account');break;}catch(e){if(!/receiving end|could not establish connection|message port closed|message channel closed|session not captured|session unavailable|bridge not ready|paused or disabled/i.test(e.message))throw e;}}if(!a)throw Error('Waiting for a current authenticated QoL tab; reload one tab after updating.');if(await DSQYourStatsResearch.accountKey(a.id)!==c.key)throw Error('Account changed; enroll the current account explicitly');
 const k='dsqIdleFavoritesV1:'+c.key, prior=await get(k);
 if(c.favorites&&favoritesEnabled(await get('settings'))&&(!prior||Date.now()-prior.checkedAt>=86400000)){const r=await read('favorites',{accountId:a.id});const ids=snapshot(r.ids);await guard();if(!favoritesEnabled(await get('settings')))throw Error('Favorites feature disabled; previous snapshot retained');const previous=prior?.ids?.join(',')===ids.join(',')?prior.previous:prior?.ids?[{ids:prior.ids,checkedAt:prior.checkedAt},...(prior.previous||[])].slice(0,2):[];await put(k,{version:1,ids,checkedAt:Date.now(),previous});}
 if(c.history){const cp='dsqIdleScanV1:'+c.key;let state=await get(cp);if(!state||state.finished&&Date.now()-(state.finishedAt||0)>=86400000)state=DSQYourStatsScan.initial();if(!state.finished){store=await DSQYourStatsStorage.open({enabled:true,accountKey:c.key});await DSQYourStatsScan.scan({state,read:(action,extra)=>read(action,{...extra,accountId:a.id}),store,storage:DSQYourStatsStorage,check:()=>{if(interrupt)throw Error('Idle work paused');},maxBots:3,checkpoint:async s=>{if(s.finished)s.finishedAt=Date.now();await put(cp,s);}});}}
 await put(STATUS,{key:c.key,message:'Idle read slice finished.',at:Date.now()});
 });
 }catch(e){const c=await get(CONFIG);if(c?.key)await put(STATUS,{key:c.key,message:String(e.message||e).slice(0,220),at:Date.now(),retryAt:/HTTP|Native read failed|account changed/i.test(e.message)?Date.now()+3600000:0});}finally{if(protectedTab!==null)dsqIdleStatsProtectedTabs.delete(protectedTab);store?.close();running=false;}}
chrome.alarms.onAlarm.addListener(a=>{if(a.name===ALARM)void tick();});
})();
