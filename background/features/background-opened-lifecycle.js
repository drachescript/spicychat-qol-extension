"use strict";
// Browser-owned tab membership. Rebuild from native tab URLs on restart and
// after relevant lifecycle events. Never persist temporary membership as history.
const DSQ_TEMP_OPENED_KEY = 'dsqTemporaryOpenedV1';
const dsqOpenedUUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
function dsqOpenedRoute(value) {
  try {
    const u = new URL(value);
    if (u.protocol !== 'https:' || !['spicychat.ai','www.spicychat.ai'].includes(u.hostname) || /dsQol|ds-research-export|dsQuick/i.test(u.search)) return '';
    return u.pathname.match(/^\/(?:[a-z]{2}\/)?chat\/([0-9a-f-]{36})(?:\/[0-9a-f-]{36})?\/?$/i)?.[1]?.toLowerCase() || '';
  } catch { return ''; }
}
let dsqOpenedTempTail = Promise.resolve(), dsqOpenedTempTimer = null, dsqOpenedTempKnown = null;
let dsqOpenedTempTabs = new Set();
const dsqOpenedCounts = {temporaryAdded:0, temporaryRemoved:0, promoted:0, preserved:0, unresolved:0};
function dsqOpenedCount(key,n=1){dsqOpenedCounts[key]=Math.min(1000000,dsqOpenedCounts[key]+n);}
async function dsqOpenedSettings(){
  const raw=await new Promise((resolve,reject)=>chrome.storage.local.get(['settings','dsSettingV1:enabled','dsSettingV1:trackOpenedChats'],r=>chrome.runtime.lastError?reject(Error('Settings unavailable')):resolve(r||{})));
  return {enabled:(raw['dsSettingV1:enabled']??raw.settings?.enabled)!==false,track:(raw['dsSettingV1:trackOpenedChats']??raw.settings?.trackOpenedChats)===true};
}
function dsqOpenedTempRefresh(){
  const run=dsqOpenedTempTail.catch(()=>{}).then(async()=>{
    const s=await dsqOpenedSettings(); let ids=[]; const owners=new Set();
    if(s.enabled&&s.track){
      const tabs=await new Promise((resolve,reject)=>chrome.tabs.query({},r=>chrome.runtime.lastError||!Array.isArray(r)?reject(Error('Tab inventory unavailable')):resolve(r)));
      const seen=new Set();
      for(const t of tabs){if(typeof isDedicatedWorkerTab==='function'&&isDedicatedWorkerTab(t))continue;const id=dsqOpenedRoute(t.pendingUrl||t.url);if(dsqOpenedUUID.test(id)){seen.add(id);owners.add(t.id);}}
      ids=[...seen].sort();
    }
    dsqOpenedTempTabs=owners;
    if(dsqOpenedTempKnown===null){const r=await new Promise((resolve,reject)=>chrome.storage.local.get(DSQ_TEMP_OPENED_KEY,v=>chrome.runtime.lastError?reject(Error('Temporary state unavailable')):resolve(v||{})));dsqOpenedTempKnown=Array.isArray(r[DSQ_TEMP_OPENED_KEY])?r[DSQ_TEMP_OPENED_KEY]:[];}
    if(JSON.stringify(ids)!==JSON.stringify(dsqOpenedTempKnown)){
      const prior=new Set(dsqOpenedTempKnown),next=new Set(ids);
      await new Promise((resolve,reject)=>chrome.storage.local.set({[DSQ_TEMP_OPENED_KEY]:ids},()=>chrome.runtime.lastError?reject(Error('Temporary state write failed')):resolve()));
      dsqOpenedCount('temporaryAdded',ids.filter(id=>!prior.has(id)).length);dsqOpenedCount('temporaryRemoved',[...prior].filter(id=>!next.has(id)).length);dsqOpenedTempKnown=ids;
    }
    return {ok:true,ids};
  });dsqOpenedTempTail=run;return run;
}
function dsqOpenedTempSchedule(){if(dsqOpenedTempTimer!==null)return;dsqOpenedTempTimer=setTimeout(()=>{dsqOpenedTempTimer=null;void dsqOpenedTempRefresh().catch(()=>{});},90);}
let dsqOpenedPromotionTail=Promise.resolve();
function dsqOpenedPromote(message,sender){
  let url;try{url=new URL(sender?.url||sender?.tab?.url||'');}catch{return Promise.resolve({ok:false});}
  const dashboard=url.href===chrome.runtime.getURL('your-stats.html');
  const site=url.protocol==='https:'&&['spicychat.ai','www.spicychat.ai'].includes(url.hostname)&&!/dsQol|ds-research-export|dsQuick/i.test(url.search);
  const current=dsqOpenedRoute(url.href), list=/^\/(?:[a-z]{2}\/)?chats?\/?$/i.test(url.pathname);
  if(!dashboard&&!site)return Promise.resolve({ok:false});
  const rows=Array.isArray(message.rows)?message.rows:[];
  if(!rows.length||rows.length>1000||rows.some(r=>!dsqOpenedUUID.test(r?.id||'')||!['user-message','history','manual','greeting-save','stats'].includes(r.evidence)||(!dashboard&&r.evidence==='stats')||(dashboard&&r.evidence!=='stats')||(!dashboard&&!list&&r.id.toLowerCase()!==current)||(!dashboard&&list&&r.evidence!=='history')))return Promise.resolve({ok:false});
  const job=dsqOpenedPromotionTail.catch(()=>{}).then(async()=>{
    const s=await dsqOpenedSettings();if(!s.enabled||!s.track)return {ok:false,error:'Opened tracking disabled'};
    const raw=await new Promise((resolve,reject)=>chrome.storage.local.get(['openedChats','openedChatMeta','blockedBots','botStatusIgnoredIdsV1'],r=>chrome.runtime.lastError?reject(Error('Opened history unavailable')):resolve(r||{})));
    const ids=new Set(Array.isArray(raw.openedChats)?raw.openedChats:[]), meta=raw.openedChatMeta&&typeof raw.openedChatMeta==='object'&&!Array.isArray(raw.openedChatMeta)?raw.openedChatMeta:{};
    const blocked=new Set((Array.isArray(raw.blockedBots)?raw.blockedBots:Array.isArray(raw.blockedBots?.ids)?raw.blockedBots.ids:[]).map(v=>String(typeof v==='object'?v?.id:v).toLowerCase())),ignored=new Set((Array.isArray(raw.botStatusIgnoredIdsV1)?raw.botStatusIgnoredIdsV1:[]).map(v=>String(v).toLowerCase()));
    let added=0,updated=0;const accepted=[];
    for(const row of rows){const id=row.id.toLowerCase();if(blocked.has(id)||ignored.has(id))continue;const prior=meta[id]||{}, existed=ids.has(id);
      const next={...prior,id};const incoming=row.meta&&typeof row.meta==='object'?row.meta:{};
      for(const field of ['name','image','creator','description','chatUrl','profileUrl'])if(!next[field]&&typeof incoming[field]==='string'&&incoming[field].length<=4000)next[field]=incoming[field];
      if(!next.savedAt)next.savedAt=Date.now();
      if(!next.openedConfirmedAt)next.openedConfirmedAt=Date.now();
      if(!next.openedEvidence)next.openedEvidence=row.evidence;
      if(['user-message','history','stats'].includes(row.evidence))next.hasConfirmedUserMessage=true;
      if(row.evidence==='greeting-save'){next.hasConfirmedGreetingSave=true;if(!next.greetingSavedAt)next.greetingSavedAt=Date.now();}
      if(Number.isSafeInteger(incoming.userMessageCount)&&incoming.userMessageCount>0)next.userMessageCount=Math.max(Number(prior.userMessageCount)||0,incoming.userMessageCount);
      if(!existed){ids.add(id);added++;}else if(JSON.stringify(next)!==JSON.stringify(prior))dsqOpenedCount('preserved');
      if(JSON.stringify(next)!==JSON.stringify(prior)){meta[id]=next;updated++;}
      accepted.push(id);
    }
    const payload={};if(added)payload.openedChats=[...ids];if(updated)payload.openedChatMeta=meta;
    if(Object.keys(payload).length)await new Promise((resolve,reject)=>chrome.storage.local.set(payload,()=>chrome.runtime.lastError?reject(Error('Opened history write failed')):resolve()));
    dsqOpenedCount('promoted',added);return {ok:true,added,updated,accepted};
  });dsqOpenedPromotionTail=job;return job;
}
function registerDsqOpenedLifecycle(){
  if(!dsqBackgroundHasFeature('opened-chats'))return;
  if(!chrome.tabs?.query)return;
  chrome.tabs.onCreated?.addListener(t=>{if(dsqOpenedRoute(t.pendingUrl||t.url))dsqOpenedTempSchedule();});
  chrome.tabs.onUpdated?.addListener((id,change,t)=>{if(change.url||change.status==='complete'){if(dsqOpenedTempKnown===null||dsqOpenedTempTabs.has(id)||dsqOpenedRoute(t.pendingUrl||t.url))dsqOpenedTempSchedule();}});
  chrome.tabs.onRemoved?.addListener(id=>{if(dsqOpenedTempKnown===null||dsqOpenedTempTabs.has(id))dsqOpenedTempSchedule();});
  chrome.tabs.onReplaced?.addListener(()=>dsqOpenedTempSchedule());
  chrome.runtime.onStartup?.addListener(()=>dsqOpenedTempSchedule());
  chrome.storage.onChanged.addListener((c,area)=>{if(area==='local'&&(c.settings||c['dsSettingV1:enabled']||c['dsSettingV1:trackOpenedChats']))dsqOpenedTempSchedule();});
  // A content request also refreshes on worker wake, including restored tabs.
}
registerDsqOpenedLifecycle();
