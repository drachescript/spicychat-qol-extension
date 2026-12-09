"use strict";
// Device-local, bounded reminder state. No remote requests, account identifiers,
// message contents, sync keys, alarms or automatic external navigation.
const DSQCommunityFeedback = (() => {
  const KEY = "dsqCommunityFeedbackLocalV1";
  const DAY = 86400000, WAIT = 30 * DAY;
  const CHROME = "jdbhnaohfjnmkfpfddnjilmpaemkmabh";
  const FIREFOX = "spicychat-qol-dev@drache.uk";
  const date = (at, now) => Number.isSafeInteger(at) && at > 0 && at <= now ? at : null;
  const day = at => Math.floor(at / DAY);
  function normalize(raw, now) {
    raw = raw && typeof raw === "object" ? raw : {};
    const days = [...new Set((Array.isArray(raw.days) ? raw.days : []).filter(d => Number.isSafeInteger(d) && d >= 0 && d <= day(now)))].sort((a,b)=>a-b).slice(0,5);
    return {schema:1, installedAt:date(raw.installedAt,now), firstEvidenceAt:date(raw.firstEvidenceAt,now), days,
      enabled:raw.enabled !== false, dismissed:raw.dismissed === true, rateOpened:raw.rateOpened === true,
      count:Math.min(3,Math.max(0,Number.isSafeInteger(raw.count)?raw.count:0)),
      nextAt:Number.isSafeInteger(raw.nextAt)&&raw.nextAt>=0?raw.nextAt:0,
      token:typeof raw.token==='string'&&raw.token.length<=80?raw.token:null,
      migrated:raw.migrated===true};
  }
  function evidence(s, at, now) {
    at = date(at,now); if (!at || (s.installedAt && at < s.installedAt)) return;
    s.firstEvidenceAt = Math.min(s.firstEvidenceAt || at,at);
    s.days = [...new Set([...s.days,day(at)])].sort((a,b)=>a-b).slice(0,5);
  }
  function due(s, now) {
    const since = s.installedAt || s.firstEvidenceAt;
    return !!since && now-since>=7*DAY && s.days.length>=5 && s.enabled && !s.dismissed && !s.rateOpened && s.count<3 && now>=s.nextAt;
  }
  function apply(s, action, now, token, enabled, storePlatform) {
    switch(action) {
      case 'claim': if(!due(s,now))return false; s.count++;s.token=token;s.nextAt=now+WAIT;return true;
      case 'later': case 'survey': s.nextAt=Math.max(s.nextAt,now+WAIT);s.token=null;break;
      case 'dismiss': s.dismissed=true;s.token=null;break;
      case 'rate': if(!storePlatform)return false;s.rateOpened=true;s.token=null;break;
      case 'enabled': if(typeof enabled!=='boolean')return false;s.enabled=enabled;if(!enabled)s.token=null;break;
      case 'reset': s.enabled=true;s.dismissed=false;s.rateOpened=false;s.count=0;s.nextAt=0;s.token=null;break;
      default:return false;
    }
    return true;
  }
  function platform(info,id,full) {
    if(!full || info?.installType!=='normal' || info.id!==id)return null;
    return id===CHROME?'chrome':id===FIREFOX?'firefox':null;
  }
  let serial=Promise.resolve(), platformPromise;
  function queue(task) { const next=serial.then(task,task);serial=next.catch(()=>{});return next; }
  function call(owner,method,...args) {
    return new Promise((resolve,reject)=>{
      let settled=false;const finish=(v,e)=>{if(settled)return;settled=true;clearTimeout(timer);e?reject(Error(String(e))):resolve(v);};
      const timer=setTimeout(()=>finish(null,'Local feedback service timed out'),5000);
      try {
        if(typeof owner?.[method]!=='function')return finish(null,'Local API unavailable');
        let p;try{p=owner[method](...args,v=>finish(v,chrome.runtime?.lastError?.message));}catch{p=owner[method](...args);}
        if(p?.then)p.then(v=>finish(v),e=>finish(null,e));
      }catch(e){finish(null,e);}
    });
  }
  const get = keys => call(chrome.storage.local,'get',keys);
  const save = s => call(chrome.storage.local,'set',{[KEY]:s});
  async function storePlatform() {
    if(!platformPromise)platformPromise=call(chrome.management,'getSelf').then(info=>platform(info,chrome.runtime.id,DSQ_BACKGROUND_BUILD_PROFILE.id==='full'),()=>null);
    return platformPromise;
  }
  // Migrate only locally acknowledged operations, not imported chat dates or
  // passive runtime samples. Bounded metadata read; never create a missing DB.
  async function priorEvidence(s, now) {
    if(s.migrated)return;
    if(!s.installedAt && typeof globalThis.indexedDB?.databases==='function') {
      try {
        const existing=new Set((await indexedDB.databases()).map(d=>d.name));
        for(const name of ['dsq-stats-action-evidence-v1','dsq-generation-observations-v1']) {
          if(!existing.has(name))continue;
          await new Promise(resolve=>{
            let db,tx,done=false;const finish=()=>{if(done)return;done=true;clearTimeout(timer);try{tx?.abort();}catch{}try{db?.close();}catch{}resolve();};
            const timer=setTimeout(finish,800);
            const req=indexedDB.open(name);req.onupgradeneeded=()=>{try{req.transaction.abort();}catch{}finish();};req.onerror=req.onblocked=finish;
            req.onsuccess=()=>{db=req.result;if(done){db.close();return;}try{
              tx=db.transaction('events','readonly');let seen=0;const cur=tx.objectStore('events').openCursor();cur.onerror=finish;
              cur.onsuccess=()=>{if(done)return;const c=cur.result;if(!c||++seen>5000)return finish();const r=c.value;
                if(name==='dsq-stats-action-evidence-v1' ? typeof r.kind==='string'&&!!r.kind : r.source==='network'&&r.outcome==='success'&&['normal','regeneration','continuation'].includes(r.kind))evidence(s,r.at,now);
                if(s.days.length>=5&&s.firstEvidenceAt&&now-s.firstEvidenceAt>=7*DAY)return finish();c.continue();};
            }catch{finish();}};
          });
        }
      }catch{} // unavailable prior evidence is never invented
    }
    s.migrated=true;
  }
  async function load(now, migrate=false) {
    const raw=await get([KEY,'dsReleaseNotice','settings','dsSettingV1:enabled']);
    const s=normalize(raw[KEY],now);
    const notice=raw.dsReleaseNotice;
    if(!s.installedAt && !s.migrated && notice) {
      const at=date(notice.at,now);
      if(at&&notice.reason==='install')s.installedAt=at;
      else if(at&&notice.reason==='update')s.firstEvidenceAt=Math.min(s.firstEvidenceAt||at,at);
    }
    if(migrate&&!s.migrated){await priorEvidence(s,now);await save(s);}
    return {s,globalEnabled:(raw['dsSettingV1:enabled']??raw.settings?.enabled)!==false};
  }
  function source(sender) {
    if(sender?.id!==chrome.runtime.id)return '';
    const url=String(sender.url||sender.documentUrl||'');
    if(url.split(/[?#]/)[0]===chrome.runtime.getURL('options.html'))return 'options';
    if(url.split(/[?#]/)[0]===chrome.runtime.getURL('popup.html'))return 'popup';
    try {const u=new URL(url);if(sender.frameId===0&&sender.tab?.id&&sender.tab.active&&u.protocol==='https:'&&['spicychat.ai','www.spicychat.ai'].includes(u.hostname)&&!(/dsQol|ds-research-export|dsQuick/i.test(u.search))&&!isDedicatedWorkerTab(sender.tab))return 'site';}catch{}
    return '';
  }
  async function safeSettings(sender) {
    if(sender.tab&&!sender.tab.active)return false;
    try {
      // This is browser metadata, not a website/API call. Fail closed if busy.
      const tabs=await call(chrome.tabs,'query',{});
      if(!Array.isArray(tabs))return false;
      return !tabs.some(t=>isSpicyChatUrl(t.url||t.pendingUrl)&&(
        isDedicatedWorkerTab(t)||dsqReadWorkProtected(t)||dsqChatExportTabProtected(t)||
        (typeof dsqLorebookImportTabProtected==='function'&&dsqLorebookImportTabProtected(t))));
    }catch{return false;}
  }
  function view(s,now,store,globalEnabled) {return {ok:true,enabled:s.enabled,dismissed:s.dismissed,rateOpened:s.rateOpened,count:s.count,days:s.days.length,nextAt:s.nextAt,eligible:globalEnabled&&due(s,now),token:s.token,platform:store};}
  async function request(message,sender) {
    const from=source(sender), action=message?.action;
    if(action==='activity'?from!=='site':!['options','popup'].includes(from))return {ok:false};
    if(action==='claim'&&from!=='options')return {ok:false};
    if(['enabled','reset','dismiss','later','survey'].includes(action)&&from!=='options')return {ok:false};
    const now=Date.now();const {s,globalEnabled}=await load(now,action!=='activity');
    if(action==='activity'){
      if(!globalEnabled)return {ok:false};if(s.days.length>=5||s.dismissed||s.rateOpened||!s.enabled||s.count>=3)return {ok:true};const old=JSON.stringify(s);evidence(s,now,now);if(JSON.stringify(s)!==old)await save(s);return {ok:true};
    }
    const store=await storePlatform();
    if(action==='get')return view(s,now,store,globalEnabled);
    if(action==='claim'){
      if(!globalEnabled||!due(s,now)||!await safeSettings(sender))return {...view(s,now,store,globalEnabled),claimed:false};
      if(!apply(s,'claim',now,crypto.randomUUID()))return {ok:false};await save(s);return {...view(s,now,store,globalEnabled),claimed:true};
    }
    // A stale automatic card may not undo a newer reset/dismissal.
    if(message.token&&message.token!==s.token)return {...view(s,now,store,globalEnabled),stale:true};
    if(!apply(s,action,now,null,message.enabled,store))return {ok:false};
    await save(s);return view(s,now,store,globalEnabled);
  }
  function installed(details) {
      if(details?.reason!=='install')return;
      queue(async()=>{const now=Date.now(),{s}=await load(now);if(!s.installedAt){s.installedAt=now;s.firstEvidenceAt=null;s.days=[];s.migrated=true;await save(s);}}).catch(()=>{});
  }
  function message(m,s,r){queue(()=>request(m,s)).then(r,()=>r({ok:false}));return true;}
  return Object.freeze({KEY,DAY,normalize,evidence,due,apply,platform,request,queue,installed,message});
})();
