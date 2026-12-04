(() => {
  'use strict';
  const api = globalThis.chrome || globalThis.browser;
  const links = {chrome:'https://chromewebstore.google.com/detail/dragonscript-spicychat-qo/jdbhnaohfjnmkfpfddnjilmpaemkmabh',firefox:'https://addons.mozilla.org/en-US/firefox/addon/dragonscript-spicychat-qol-dev/'};
  const reminder=document.getElementById('communityFeedbackReminder');
  const status=document.getElementById('communityFeedbackStatus');
  const enable=document.getElementById('communityFeedbackAutomatic');
  const reset=document.getElementById('communityFeedbackReset');
  const manual=document.getElementById('communityFeedbackOpen');
  const cardStatus=()=>document.querySelector('[data-community-reminder-status]');
  const rateButtons=[...document.querySelectorAll('[data-community-rate]')];
  const popup=document.getElementById('communityFeedbackPopup');
  if(!reminder&&!popup)return;
  let state=null, automaticToken=null, busy=false;
  function request(action,fields={}) {
    return new Promise((resolve,reject)=>{
      let done=false;
      const finish=(v,e)=>{if(done)return;done=true;clearTimeout(timer);if(e||!v?.ok)reject(Error(String(e||'Local feedback controls unavailable')));else resolve(v);};
      const timer=setTimeout(()=>finish(null,'Local feedback controls unavailable'),8000);
      try{let p;try{p=api.runtime.sendMessage({type:'DSQ_COMMUNITY_FEEDBACK',action,...fields},v=>finish(v,api.runtime.lastError?.message));}catch{p=api.runtime.sendMessage({type:'DSQ_COMMUNITY_FEEDBACK',action,...fields});}if(p?.then)p.then(v=>finish(v),e=>finish(null,e));}catch(e){finish(null,e);}
    });
  }
  function closeReminder(){if(reminder)reminder.hidden=true;automaticToken=null;}
  function render(v){
    state=v;
    if(automaticToken&&(!v.enabled||v.dismissed||v.rateOpened||v.token!==automaticToken))closeReminder();
    for(const b of rateButtons)b.hidden=!links[v.platform];
    for(const el of document.querySelectorAll('[data-community-rate-copy]'))el.hidden=!links[v.platform];
    if(enable){enable.disabled=false;enable.checked=v.enabled;}
    if(reset)reset.disabled=false;
    if(status)status.textContent=v.dismissed?'Automatic reminders permanently dismissed.':v.rateOpened?'Review link selected; automatic reminders suppressed.':!v.enabled?'Automatic reminders disabled.':v.count>=3?'Automatic reminder limit reached.':`${v.days}/5 active usage days · ${v.count}/3 automatic appearances.`;
  }
  function safePage(){return reminder&&!document.hidden&&document.hasFocus()&&document.querySelector('.tab-page[data-page="general"].active')&&!document.querySelector('dialog[open], [role="dialog"][aria-modal="true"], [aria-busy="true"]')&&!new URLSearchParams(location.search).has('scanWorkspace');}
  function unavailable(){if(status)status.textContent='Local reminder scheduling is unavailable in this build. Manual community links remain available.';if(enable)enable.disabled=true;if(reset)reset.disabled=true;}
  async function refresh(){try{render(await request('get'));}catch{unavailable();}}
  function show(token=null){automaticToken=token;if(reminder)reminder.hidden=false;}
  async function auto(){if(!safePage()||!state?.eligible||busy)return;busy=true;try{const v=await request('claim');render(v);if(v.claimed&&safePage())show(v.token);}catch{}finally{busy=false;}}
  async function action(name,fields={}){if(busy)return false;busy=true;try{const v=await request(name,fields);render(v);return !v.stale;}catch(e){if(cardStatus())cardStatus().textContent='Could not save reminder preferences. Please try again.';if(status)status.textContent='Could not save reminder preferences. Please try again.';return false;}finally{busy=false;}}
  if(manual)manual.addEventListener('click',()=>{if(typeof setActiveTab==='function')setActiveTab('general');else document.querySelector('[data-tab="general"]')?.click();show();reminder?.scrollIntoView({block:'nearest'});});
  if(enable)enable.addEventListener('change',async()=>{const checked=enable.checked;if(!await action('enabled',{enabled:checked})&&state)enable.checked=state.enabled;if(!checked)closeReminder();});
  if(reset)reset.addEventListener('click',async()=>{if(await action('reset'))closeReminder();});
  for(const b of document.querySelectorAll('[data-community-action]'))b.addEventListener('click',async()=>{if(!state){closeReminder();return;}if(await action(b.dataset.communityAction,automaticToken?{token:automaticToken}:{}))closeReminder();});
  for(const a of document.querySelectorAll('[data-community-survey]'))a.addEventListener('click',()=>{if(automaticToken){const token=automaticToken;void action('survey',{token}).then(ok=>{if(ok)closeReminder();});}});
  for(const b of rateButtons)b.addEventListener('click',async()=>{
    const url=links[state?.platform];if(!url)return;
    if(!await action('rate',automaticToken?{token:automaticToken}:{}))return;
    closeReminder();
    try{const p=api.tabs.create({url});if(p?.catch)p.catch(()=>{});}catch{window.open(url,'_blank','noopener,noreferrer');}
  });
  // A single open-time check; never a periodic timer or a chat-site popup.
  const start=async()=>{await refresh();if(reminder&&safePage())await auto();};
  if(document.readyState==='complete')void start();else window.addEventListener('load',start,{once:true});
  try{api.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&changes.dsqCommunityFeedbackLocalV1){const v=changes.dsqCommunityFeedbackLocalV1.newValue;if(automaticToken&&(!v||v.token!==automaticToken||v.dismissed||v.rateOpened||!v.enabled))closeReminder();void refresh();}});}catch{}
})();
