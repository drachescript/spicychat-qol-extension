// recommendation-helpers: feature-owned Settings panel and persistence. Omitted packages do not mount this panel.
(() => {
  "use strict";
  const profile = window.__DSQ_BUILD_PROFILE__;
  if (profile?.generated && Array.isArray(profile.features) && !profile.features.includes("recommendation-helpers")) return;
  const host = document.getElementById("ds-feature-panel-recommendation-helpers");
  if (!host) return;
  const make = entry => {
    if (typeof entry === 'string') return document.createTextNode(entry);
    const [tag, attrs, ...children] = entry;
    const element = document.createElement(tag);
    for (const [name, value] of Object.entries(attrs)) element.setAttribute(name, value);
    for (const child of children) element.appendChild(make(child));
    return element;
  };
  const panel = make(["section",{"class":"card"},"\n",["h2",{},"Recommendation helpers"],"\n",["label",{"class":"row"},["input",{"id":"enableRecommendationHelpers","type":"checkbox"}],["span",{},"Enable Recommendation helpers"]],"\n",["div",{"class":"sub-card"},"\n",["label",{"class":"row"},["input",{"id":"recommendationHideFavoriteBots","type":"checkbox"}],["span",{},"Hide bots already in Favorites"]],"\n",["label",{"class":"row"},["input",{"id":"recommendationHideOwnBots","type":"checkbox"}],["span",{},"Hide my own bots"]],"\n",["label",{"class":"row"},["input",{"id":"recommendationOnlyUnopened","type":"checkbox"}],["span",{},"Only show unopened bots"]],"\n",["label",{"class":"row"},["input",{"id":"recommendationOnlyLorebook","type":"checkbox"}],["span",{},"Only show bots with a Lorebook"]],"\n",["label",{"class":"row"},["input",{"id":"recommendationSessionHideButtons","type":"checkbox"}],["span",{},"Add a temporary hide button to recommendation cards"]],"\n",["label",{"class":"row"},["input",{"id":"recommendationRandomButton","type":"checkbox"}],["span",{},"Add Random visible bot on Recommendations"]],"\n",["label",{"class":"row"},["input",{"id":"recommendationHideLaterBots","type":"checkbox"}],["span",{},"Hide bots already saved to Later"]],"\n",["label",{"class":"row"},["input",{"id":"recommendationHideNotInterested","type":"checkbox"}],["span",{},"Hide bots already marked Not Interested"]],"\n",["label",{"class":"row"},["input",{"id":"recommendationPreferFavoriteCreators","type":"checkbox"}],["span",{},"Move bots from favorite creators toward the top"]],"\n",["label",{"class":"row"},["input",{"id":"recommendationShowReasonBadges","type":"checkbox"}],["span",{},"Show why QoL preferred a recommendation"]],"\n",["label",{},"Prefer these tags",["textarea",{"id":"recommendationPreferredTags","rows":"3","spellcheck":"false","placeholder":"Fantasy\nMultiple Characters"}]],"\n",["label",{},"Avoid these tags",["textarea",{"id":"recommendationAvoidTags","rows":"3","spellcheck":"false","placeholder":"Cheating\nNTR"}]],"\n",["label",{},"Hide recommendations containing these words or names",["textarea",{"id":"recommendationAvoidWords","rows":"3","spellcheck":"false","placeholder":"Simon Ghost Riley\nMILF\nDILF"}]],"\n",["p",{"class":"hint"},"Hide recommendations containing these words in titles or descriptions. This does not block, rate or change bots."],"\n"],"\n",["p",{"class":"hint"},"Applies to Home and Recommendations. Temporary hides reset when the tab closes."],"\n"]);
  host.replaceWith(panel);
  const row = make(["label", {"class":"row"}, ["span",{},"QoL For You placement"], ["select",{"id":"personalForYouPlacement"}, ["option",{"value":"native"},"Native only"], ["option",{"value":"both"},"Native + QoL on Home and Recommendations"], ["option",{"value":"home"},"QoL cards on Home only"], ["option",{"value":"recommendations"},"QoL cards on Recommendations only"]]]);
  const personalPanel=make(["div",{}]);
  document.getElementById("ds-personal-for-you-settings")?.append(personalPanel);
  personalPanel.append(row,make(["p",{"class":"muted"},"Shows QoL recommendations as chatbot cards directly on the selected listing pages. Native recommendations remain accessible. A bounded public sample loads automatically, with manual refresh available; the shared scanner remains separately opt-in. Open QoL For You Preferences to edit profiles, Persona association, exploration, diversity, learning weights, preference corrections, private reviews, exclusions and optional encrypted private sync."]));
  personalPanel.append(make(["label",{"class":"row"},["input",{"id":"personalForYouArchiveEnabled","type":"checkbox"}],["span",{},"Allow Archive public candidate refresh (QoL For You)"]]),make(["p",{"class":"muted"},"Off by default. Explicit public topics and pools go to Archive only when requested. Your profile, ratings, Favorites and conversations remain local. Native discovery always remains available."]));
  const scan=id=>document.getElementById(id);
  const taskIds={inventory:'dsScanInventory',favorites:'dsScanFavorites',collections:'dsScanCollections',local:'dsScanLocal',metadata:'dsScanMetadata',history:'dsScanHistory'};
  const labels={inventory:'Conversation inventory / usage',favorites:'Favorites IDs',collections:'Collections',local:'Reviews / blocking evidence',metadata:'Public metadata',history:'Deep history recovery'};
  const LIGHT=Object.keys(taskIds).filter(k=>k!=='history');
  const keyValid=k=>typeof k==='string'&&/^[a-f0-9]{64}$/.test(k);
  const fields=['dsScanMode','dsScanIdleMinutes','dsScanBudget',...Object.values(taskIds)];
  let account=null,busy=false,detecting=false,lastProbe=0,configured=null,revision=0,job=null,deviceRole="local";
  const connection=message=>{scan('dsScanConnection').textContent=message;};
  const status=message=>{scan('dsScanStatus').textContent=message;};
  const activeJob=()=>job&&job.key===configured?.key&&['running','waiting','queued','paused'].includes(job.phase);
  const localScanDisabled=()=>['receiver','off'].includes(deviceRole);
  const controls=()=>{
    const roleLine=scan('dsScanDeviceRole');if(roleLine)roleLine.textContent=deviceRole==='receiver'?'Receive-only device: scanner runs are disabled. To change this, open Account & Sync → Private scanner sync.':deviceRole==='off'?'Scanner disabled by this device’s sync preset. Change it in Account & Sync.':deviceRole==='producer'||deviceRole==='both'?'This device scans and automatically shares encrypted results through QoL Cloud Sync.':'Local scanning; automatic sharing is configured in Account & Sync.';
    for(const id of fields)scan(id).disabled=busy||localScanDisabled();
    scan('dsScanConnect').disabled=busy||detecting;
    for(const id of ['dsScanSelected','dsScanComplete','dsScanQuick','dsScanStaged'])scan(id).disabled=busy||localScanDisabled()||!keyValid(account?.key||configured?.key)||!!(activeJob()&&(job.manual||!['waiting','queued'].includes(job.phase)));
    scan('dsScanPause').disabled=busy||!activeJob()||job.phase==='paused';
    scan('dsScanResume').disabled=busy||localScanDisabled()||!job||job.key!==configured?.key||!['paused','waiting','cancelled'].includes(job.phase);
    scan('dsScanCancel').disabled=busy||!activeJob();
    scan('dsScanCustom').hidden=scan('dsScanMode').value!=='custom';
  };
  function paint(c){
    scan('dsScanMode').value=['disabled','manual','idle','background','custom'].includes(c?.mode)?c.mode:c?.enabled?'idle':'disabled';
    scan('dsScanIdleMinutes').value=c?.idleMinutes||30;scan('dsScanBudget').value=c?.requestBudget||12;
    for(const [k,id] of Object.entries(taskIds))scan(id).checked=k==='history'||c&&!c.mode?c?.[k]===true:c?.[k]!==false;
    scan('dsScanQuick').textContent=scan('dsScanHistory').checked?'Quick + queued message activity':'Quick onboarding';
    controls();
  }
  function showProgress(s,j){
    job=j||null;
    const scoped=j?.key===configured?.key&&keyValid(j?.key),fresh=s?.version===2&&s.key===configured?.key;
    if(fresh)status(s.message+(s.at?' · '+new Date(s.at).toLocaleString():''));
    else status(configured&&['idle','background','custom'].includes(configured.mode|| (configured.enabled?'idle':'disabled'))?'Automatic scanner enabled; waiting for its next scheduled slice.':'No current scanner run. Choose a manual scan or an operating mode.');
    const box=scan('dsScanProgress');box.replaceChildren();
    if(scoped){
      const heading=make(['p',{'class':'hint'},'Run: '+(j.plan==='staged'?(j.tasks.history?.state==='running'?'Deep history · ':['local','favorites'].some(k=>['pending','running'].includes(j.tasks[k]?.state))?'Quick onboarding · ':'Lightweight enrichment / queued deep history · '):j.plan==='quick'?'Quick onboarding · ':'')+j.phase+' · '+(j.requests||0)+' bounded reader requests'+(j.phase==='waiting'&&Math.max(j.nextSliceAt||0,j.retryAt||0)>Date.now()?' · Next attempt '+new Date(Math.max(j.nextSliceAt||0,j.retryAt||0)).toLocaleTimeString():'')+(j.completedAt?' · Last finished '+new Date(j.completedAt).toLocaleString():'')]);box.append(heading);
      for(const [k,t] of Object.entries(j.tasks||{})){const line=make(['div',{'class':'row'},['strong',{},labels[k]||k],['span',{},t.state+' · '+(t.done||0)+(Number.isFinite(t.total)?' / '+t.total:'')+(t.note?' · '+t.note:'')]]);box.append(line);}
    }
    controls();
  }
  async function verify(tab){
    const r=await chrome.tabs.sendMessage(tab,{type:'DSQ_YOUR_STATS_NATIVE',action:'account'},{frameId:0});
    if(!r?.ok||typeof r.id!=='string'||!r.id||r.id.length>160||/[\s\x00-\x1f\x7f]/.test(r.id))throw Error(r?.error||'Account unavailable');
    const id=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(r.id)?r.id.toLowerCase():r.id;
    const key=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('dsq-your-stats-native-account-v1:'+id))),b=>b.toString(16).padStart(2,'0')).join('');
    return {key,tab,label:String(r.username||'SpicyChat account').slice(0,80),live:true,checkedAt:Date.now()};
  }
  const eligible=t=>!t.discarded&&t.status!=='loading'&&!/dsQol|ds-research-export|dsQuick/i.test(t.url||'');
  const timed=(promise,ms)=>new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Tab did not respond')),ms);Promise.resolve(promise).then(v=>{clearTimeout(timer);resolve(v);},e=>{clearTimeout(timer);reject(e);});});
  async function detect(force=false){
    if(busy||detecting||(!force&&document.hidden)||(!force&&Date.now()-lastProbe<30000))return;
    detecting=true;lastProbe=Date.now();const epoch=revision;controls();
    try{
      const data=await chrome.storage.local.get(['dsqIdleReadConfigV1','dsqIdleReadStatusV1','dsq-your-stats-saved-v1','dsqScannerVerifiedSessionV1','dsqSharedScannerJobV2','dsqScannerSyncConfigV1']);
      if(busy||epoch!==revision)return;
      const c=data.dsqIdleReadConfigV1,receipt=data.dsqScannerVerifiedSessionV1,pinned=keyValid(c?.key)?c.key:null;
      configured=c||null;deviceRole=data.dsqScannerSyncConfigV1?.role||'local';const saved=(Array.isArray(data['dsq-your-stats-saved-v1'])?data['dsq-your-stats-saved-v1']:[]).filter(a=>keyValid(a?.key));
      const known=pinned?{key:pinned,label:(receipt?.key===pinned?receipt.label:null)||saved.find(a=>a.key===pinned)?.label||'Saved account'}:keyValid(receipt?.key)?receipt:saved.length===1?saved[0]:null;
      account=known?{...known,live:false}:null;paint(c);showProgress(data.dsqIdleReadStatusV1,data.dsqSharedScannerJobV2);
      if(known)connection('Saved verified account: '+known.label+' · checking current reader…');
      const tabs=(await chrome.tabs.query({url:['https://spicychat.ai/*','https://www.spicychat.ai/*']})).filter(eligible).sort((a,b)=>Number(b.id===receipt?.tab)-Number(a.id===receipt?.tab)||Number(/\/chats\/?(?:[?#]|$)/.test(b.url||''))-Number(/\/chats\/?(?:[?#]|$)/.test(a.url||''))||Number(b.active)-Number(a.active)||(b.lastAccessed||0)-(a.lastAccessed||0));
      let match=null;
      for(const t of tabs){
        if(busy||epoch!==revision)break;
        try{
          // The last verified Stats tab uses exactly the same account request as Your Stats.
          if(t.id!==receipt?.tab){const r=await timed(chrome.tabs.sendMessage(t.id,{type:'DSQ_YOUR_STATS_NATIVE',action:'ready'},{frameId:0}),1600);if(!r?.ready)continue;}
          const x=await timed(verify(t.id),30000);if(!pinned||x.key===pinned){match=x;break;}
        }catch{}
      }
      if(busy||epoch!==revision)return;
      if(match){
        account=match;await chrome.storage.local.set({dsqScannerVerifiedSessionV1:{key:match.key,tab:match.tab,label:match.label,checkedAt:match.checkedAt}});
        if(!pinned){const latest=(await chrome.storage.local.get('dsqIdleReadConfigV1')).dsqIdleReadConfigV1;if(!keyValid(latest?.key)&&epoch===revision&&!busy){configured={...(latest||{mode:'disabled',enabled:false,inventory:true,favorites:true,collections:true,local:true,metadata:true,history:false}),key:match.key};await chrome.storage.local.set({dsqIdleReadConfigV1:configured});}}
        connection('Connected: '+match.label+' · live native account verified');
      }else if(known)connection('Saved verified account: '+known.label+' · current reader waiting (not a sign-out).');
      else connection(tabs.length?'SpicyChat tabs found; waiting for native reader readiness.':'Waiting for an open SpicyChat tab.');
      paint(configured);
    }catch(e){connection('Account detection unavailable: '+e.message);}finally{detecting=false;controls();}
  }
  function draft(old){const m=scan('dsScanMode').value;return {...old,key:keyValid(old?.key)?old.key:account?.key||null,mode:m,enabled:['idle','background','custom'].includes(m),idleMinutes:Math.max(1,Math.min(60,Number(scan('dsScanIdleMinutes').value)||30)),requestBudget:Math.max(4,Math.min(24,Number(scan('dsScanBudget').value)||12)),...Object.fromEntries(Object.entries(taskIds).map(([k,id])=>[k,scan(id).checked]))};}
  async function save(){
    if(busy||localScanDisabled())return;busy=true;revision++;controls();
    try{
      const next=draft(configured);
      if(next.enabled&&!Object.keys(taskIds).some(k=>next[k]))throw Error('Select at least one scan task.');
      if(next.enabled&&!await chrome.permissions.request({permissions:['idle']}))throw Error('Idle permission not granted.');
      const old=(await chrome.storage.local.get('dsqIdleReadConfigV1')).dsqIdleReadConfigV1;
      if(keyValid(old?.key)&&next.key!==old.key)throw Error('Scanner is enrolled to another account.');
      configured={...old,...next};await chrome.storage.local.set({dsqIdleReadConfigV1:configured});status('Settings saved automatically.');
    }catch(e){status(e.message);paint(configured);}finally{busy=false;controls();}
  }
  async function command(type,tasks=[],plan='selected'){
    if(busy||localScanDisabled()&&['run','resume'].includes(type))return;const key=configured?.key||account?.key;if(!keyValid(key)){status('Waiting for account verification.');return;}
    busy=true;controls();
    try{
      if(!configured?.key){configured={...draft(configured),key};await chrome.storage.local.set({dsqIdleReadConfigV1:configured});}
      if(type==='run'&&!tasks.length)throw Error('Select at least one scan task.');
      await chrome.storage.local.set({dsqSharedScannerCommandV2:{id:crypto.randomUUID(),type,key,tasks:tasks||[],plan,at:Date.now()}});
      status(type==='run'?'Scan queued…':'Requested '+type+'…');
    }catch(e){status(e.message);}finally{busy=false;controls();}
  }
  scan('dsScanConnect').onclick=()=>void detect(true);
  for(const id of fields)scan(id).addEventListener('change',()=>void save());
  scan('dsScanSelected').onclick=()=>void command('run',Object.keys(taskIds).filter(k=>scan(taskIds[k]).checked));
  scan('dsScanComplete').onclick=()=>void command('run',scan('dsScanHistory').checked?[...LIGHT,'history']:LIGHT);
  scan('dsScanQuick').onclick=()=>void command('run',['local','favorites','metadata',...(scan('dsScanHistory').checked?['history']:[])],'quick');
  const updateQuickLabel=()=>{scan('dsScanQuick').textContent=scan('dsScanHistory').checked?'Quick + queued message activity':'Quick onboarding';};
  scan('dsScanHistory').addEventListener('change',updateQuickLabel);
  updateQuickLabel();
  scan('dsScanStaged').onclick=()=>void command('run',[...LIGHT,'history'],'staged');
  scan('dsScanPause').onclick=()=>void command('pause');
  scan('dsScanResume').onclick=()=>void command('resume');
  scan('dsScanCancel').onclick=()=>void command('cancel');
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area!=='local')return;
    if(changes.dsqScannerSyncConfigV1){deviceRole=changes.dsqScannerSyncConfigV1.newValue?.role||'local';controls();}
    if(changes.dsqIdleReadConfigV1){configured=changes.dsqIdleReadConfigV1.newValue;if(!busy)paint(configured);}
    if(changes.dsqScannerVerifiedSessionV1&&changes.dsqScannerVerifiedSessionV1.newValue?.key===configured?.key&&!account?.live)void detect();
    if(changes.dsqIdleReadStatusV1||changes.dsqSharedScannerJobV2)void chrome.storage.local.get(['dsqIdleReadStatusV1','dsqSharedScannerJobV2']).then(d=>showProgress(d.dsqIdleReadStatusV1,d.dsqSharedScannerJobV2));
  });
  const interval=setInterval(()=>{if(!account?.live||Date.now()-lastProbe>=120000)void detect();},30000);
  window.addEventListener('pagehide',()=>clearInterval(interval),{once:true});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)void detect(true);});
  chrome.tabs.onActivated?.addListener(()=>{if(!document.hidden)void detect();});
  controls();void detect(true);
  const readers = window.__DSQ_FEATURE_SETTINGS_READERS__ ||= Object.create(null);
  const loaders = window.__DSQ_FEATURE_SETTINGS_LOADERS__ ||= Object.create(null);
  readers["personalForYouArchiveEnabled"] = () => checked("personalForYouArchiveEnabled");
  loaders["personalForYouArchiveEnabled"] = settings => setChecked("personalForYouArchiveEnabled", settings.personalForYouArchiveEnabled === true);
  readers["personalForYouPlacement"] = () => value("personalForYouPlacement", "native");
  loaders["personalForYouPlacement"] = settings => setValue("personalForYouPlacement", settings.personalForYouPlacement || "native");
  readers["enableRecommendationHelpers"] = () => checked("enableRecommendationHelpers");
  loaders["enableRecommendationHelpers"] = settings => { setChecked("enableRecommendationHelpers", !!settings.enableRecommendationHelpers); };
  readers["recommendationHideFavoriteBots"] = () => checked("recommendationHideFavoriteBots");
  loaders["recommendationHideFavoriteBots"] = settings => { setChecked("recommendationHideFavoriteBots", !!settings.recommendationHideFavoriteBots); };
  readers["recommendationHideOwnBots"] = () => checked("recommendationHideOwnBots");
  loaders["recommendationHideOwnBots"] = settings => { setChecked("recommendationHideOwnBots", !!settings.recommendationHideOwnBots); };
  readers["recommendationOnlyUnopened"] = () => checked("recommendationOnlyUnopened");
  loaders["recommendationOnlyUnopened"] = settings => { setChecked("recommendationOnlyUnopened", !!settings.recommendationOnlyUnopened); };
  readers["recommendationOnlyLorebook"] = () => checked("recommendationOnlyLorebook");
  loaders["recommendationOnlyLorebook"] = settings => { setChecked("recommendationOnlyLorebook", !!settings.recommendationOnlyLorebook); };
  readers["recommendationSessionHideButtons"] = () => checked("recommendationSessionHideButtons");
  loaders["recommendationSessionHideButtons"] = settings => { setChecked("recommendationSessionHideButtons", !!settings.recommendationSessionHideButtons); };
  readers["recommendationRandomButton"] = () => checked("recommendationRandomButton");
  loaders["recommendationRandomButton"] = settings => { setChecked("recommendationRandomButton", !!settings.recommendationRandomButton); };
  readers["recommendationHideLaterBots"] = () => checked("recommendationHideLaterBots");
  loaders["recommendationHideLaterBots"] = settings => { setChecked("recommendationHideLaterBots", !!settings.recommendationHideLaterBots); };
  readers["recommendationHideNotInterested"] = () => checked("recommendationHideNotInterested");
  loaders["recommendationHideNotInterested"] = settings => { setChecked("recommendationHideNotInterested", !!settings.recommendationHideNotInterested); };
  readers["recommendationPreferFavoriteCreators"] = () => checked("recommendationPreferFavoriteCreators");
  loaders["recommendationPreferFavoriteCreators"] = settings => { setChecked("recommendationPreferFavoriteCreators", !!settings.recommendationPreferFavoriteCreators); };
  readers["recommendationShowReasonBadges"] = () => checked("recommendationShowReasonBadges");
  loaders["recommendationShowReasonBadges"] = settings => { setChecked("recommendationShowReasonBadges", !!settings.recommendationShowReasonBadges); };
  readers["recommendationPreferredTags"] = () => value("recommendationPreferredTags");
  loaders["recommendationPreferredTags"] = settings => { setValue("recommendationPreferredTags", settings.recommendationPreferredTags || ""); };
  readers["recommendationAvoidTags"] = () => value("recommendationAvoidTags");
  loaders["recommendationAvoidTags"] = settings => { setValue("recommendationAvoidTags", settings.recommendationAvoidTags || ""); };
  readers["recommendationAvoidWords"] = () => value("recommendationAvoidWords");
  loaders["recommendationAvoidWords"] = settings => { setValue("recommendationAvoidWords", settings.recommendationAvoidWords || ""); };
})();
